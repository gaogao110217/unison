"""Desktop view adapter. The same Room engine powers the discussion and previous history."""
import json
import usage
import os
import queue
from pathlib import Path
import subprocess as sp
import threading
import time
import sys
from roundtable import Room, BASE, NAMES, PEOPLE, PHASES, MAPPING, team, archived, set_archived
import model_choices as models

HERE = Path(__file__).resolve().parent
UI = HERE / "ui"
PREF = team.LOCAL / "AI-Team" / "appearance.txt"
THEMES = ("system", "light", "dark")

def choose_folder(initial, results):
    # A separate Tk event loop avoids blocking the discussion while the user browses.
    code="""import sys, tkinter as tk
from tkinter.filedialog import askdirectory
root=tk.Tk()
root.withdraw()
root.attributes("-topmost",True)
path=askdirectory(parent=root,initialdir=sys.argv[1],mustexist=True,title="Unison")
print(path or "")
root.destroy()
"""
    try:
        p=sp.run([sys.executable,"-I","-X","utf8","-c",code,initial or str(Path.home())],
                 capture_output=True,stdin=sp.DEVNULL,creationflags=team.NO_WINDOW,check=True)
        path=p.stdout.decode("utf-8").strip()
        results.put(str(Path(path).resolve(strict=True)) if path else "")
    except (OSError,ValueError,sp.SubprocessError):
        results.put(None)


def theme():
    try:
        t = PREF.read_text(encoding="utf-8").strip()
        if t in THEMES:
            return t
    except OSError:
        pass
    return "system"


class Desktop:
    def __init__(self, send, room=None, base=BASE):
        self.room = room or Room(base)
        self.base = base
        self.send = send
        self.begin = time.monotonic()
        self.due = None
        self.paths = {}
        self.ready = False
        self.threads = []
        self.last_history = None
        self.catalog = models.Catalog()
        self.monitor = usage.Monitor()
        self.workspace=""
        self.folders=queue.Queue()
        self.browsing=False

    def scope(self,data,mode):
        if mode!="task":
            return {}
        access=data.get("access","read")
        if access=="read": return {}
        if access not in ("workspace","full") or self.browsing or not self.workspace or data.get("workspace")!=self.workspace:
            raise ValueError()
        path=Path(self.workspace)
        if not path.is_dir() or path.resolve()!=path:
            raise ValueError()
        if access=="full" and data.get("confirmed") is not True:
            raise ValueError()
        return dict(workspace=self.workspace,access=access)

    def snapshot(self, **extra):
        r = self.room
        self.send(dict(type="state", rev=r.rev, calls=r.calls, total=r.total, mode=r.mode,
                       state=r.state, active=r.active, phase=r.phase, tasks=r.tasks,
                       flags=r.flags, lead=r.lead, messages=r.messages, phases=PHASES,
                       modelTitles=r.model_titles,runtime=r.runtime,
                       speakers=MAPPING, people=PEOPLE, folder=r.folder.name if r.folder else "",
                       aside=r.asides[0][0] if r.asides else None,
                       elapsed=int(time.monotonic()-self.begin), **extra))

    def history(self, **extra):
        items, self.paths = [], {}
        for path in self.base.glob("*/conversation.json"):
            try:
                if path.is_symlink() or path.parent.resolve().parent != self.base.resolve():
                    continue
                record = json.loads(path.read_text(encoding="utf-8"))
                title = next(m["text"] for m in record["messages"] if m["who"]=="user")
                stamp = path.stat().st_mtime
                items.append(dict(id=path.parent.name, title=" ".join(title.split())[:100],
                                  date=time.strftime("%m/%d  %H:%M",time.localtime(stamp)),
                                  rev=record["rev"], time=stamp, archived=archived(path.parent)))
                self.paths[path.parent.name]=path.parent
            except (OSError,ValueError,TypeError,StopIteration,KeyError,AttributeError):
                continue
        items.sort(key=lambda x:x["time"],reverse=True)
        self.send(dict(type="history",items=items,**extra))
        self.last_history=(self.room.folder,self.room.rev)

    def switch(self, room):
        self.threads=[t for t in self.threads+self.room.threads if t.is_alive()]
        self.room=room
        self.workspace=""
        self.due=None
        self.snapshot(reset=True)
        self.history()

    def command(self, data):
        action=data.get("action")
        r=self.room
        if action=="ready":
            self.ready=True
            self.monitor.refresh(team.executables())
            self.send(self.monitor.poll(True))
            self.snapshot(reset=True, theme=theme())
            self.history()
            self.catalog.refresh(team.executables())
            self.send(self.catalog.packet())
        elif action=="browse" and not self.browsing:
            self.browsing=True
            threading.Thread(target=choose_folder,args=(self.workspace,self.folders),daemon=True).start()
        elif action=="quick":
            try:
                if data["name"]=="speed" and data["value"]=="priority" and not self.catalog.caps.get(models.current().get("codex",""),{}).get("fast"):
                    raise ValueError()
                models.quick(data["name"],data["value"])
                self.send(dict(self.catalog.packet(),quick=data["name"]))
            except (OSError,ValueError):
                self.send(dict(self.catalog.packet(),modelError="无法保存该选择，请刷新列表后重试。"))
        elif action=="refresh_models" and data.get("name") in ("codex","antigravity"):
            self.catalog.refresh(team.executables(),data["name"])
            self.send(self.catalog.packet())
        elif action=="choose_model":
            try:
                self.catalog.prefs=models.select(data["name"],data["model"],self.catalog.options,data.get("effort",""),self.catalog.caps)
            except (ValueError,OSError):
                self.send(dict(self.catalog.packet(),modelError="无法保存该选择，请刷新列表后重试。"))
                return
            self.send(dict(self.catalog.packet(),chosen=data["name"]))
        elif action=="refresh_usage":
            self.monitor.refresh(team.executables())
            self.send(self.monitor.poll(True))
        elif action in ("preference","limits"):
            try:
                if action=="limits":
                    usage.setlimits(data["limits"])
                else:
                    usage.setpref("lang",data["value"])
                self.send(dict(self.monitor.poll(True),saved=action=="limits"))
            except OSError:
                self.send(dict(type="error",message="无法访问本地记录，请检查目录权限和磁盘空间。"))
        elif action=="route":
            self.send(dict(type="route", seq=data["seq"], mode=r.route(data["text"],data["choice"])))
        elif action=="send":
            try:
                r.next_scope=self.scope(data,r.route(data["text"],data["choice"]))
            except (ValueError,OSError):
                self.send(dict(type="error",message="请重新选择工作区并确认权限。"))
                return
            if r.submit(data["text"],data["choice"]):
                self.begin=time.monotonic()
                self.due=self.begin+.85
            self.snapshot(accepted=True)
        elif action=="stop":
            self.due=None
            r.cancel()
            self.snapshot()
        elif action=="retry" and not r.active and r.rev:
            try:
                r.next_scope=self.scope(data,r.mode)
            except (ValueError,OSError):
                self.send(dict(type="error",message="请重新选择工作区并确认权限。"))
                return
            r.retry()
            self.begin=time.monotonic()
            self.due=self.begin+.85
            self.snapshot()
        elif action=="new" and not r.active:
            self.switch(Room(self.base))
        elif action=="list":
            self.history()
        elif action=="archive":
            # Accept only known session IDs. A failed archive must never stop a live run.
            try:
                set_archived(self.base,self.paths[data["id"]],data["archived"])
            except (OSError,KeyError,TypeError,ValueError,RuntimeError):
                self.history(archiveError=True)
            else:
                self.history(changed=data["id"],archived=data["archived"])
        elif action=="open" and not r.active and data["id"] in self.paths:
            self.switch(Room.load(self.paths[data["id"]]))
        elif action=="folder":
            path=r.folder or self.base
            path.mkdir(parents=True,exist_ok=True)
            os.startfile(str(path))
        elif action=="theme" and data["theme"] in THEMES:
            PREF.parent.mkdir(parents=True, exist_ok=True)
            PREF.write_text(data["theme"],encoding="utf-8")
        if (r.folder,r.rev)!=self.last_history and self.room is r and self.ready:
            self.history()

    def tick(self):
        if self.browsing and not self.folders.empty():
            result=self.folders.get()
            self.browsing=False
            if result: self.workspace=result
            self.send(dict(type="workspace",path=self.workspace,failed=result is None,changed=bool(result)))
        if time.monotonic()>=self.monitor.next:
            self.monitor.refresh(team.executables())
        packet=self.monitor.poll()
        if packet:
            self.send(packet)
        if self.catalog.poll():
            self.send(self.catalog.packet())
        if self.due is not None and time.monotonic()>=self.due:
            self.due=None
            self.room.launch()
        if self.room.drain():
            self.snapshot()

    def close(self):
        self.room.stop.set()
        try:
            self.room.cancel()
        except OSError:
            pass
        for thread in self.threads+self.room.threads:
            thread.join(8)


def run():
    process=sp.Popen([str(UI/"Unison.exe")],cwd=UI,stdin=sp.PIPE,stdout=sp.PIPE,
                     stderr=sp.DEVNULL,creationflags=team.NO_WINDOW)
    received=queue.Queue()

    def read():
        try:
            for line in process.stdout:
                received.put(json.loads(line.decode("utf-8-sig")))
        finally:
            received.put(None)

    def send(data):
        process.stdin.write(json.dumps(data, ensure_ascii=True, separators=(",",":")).encode("ascii")+b"\n")
        process.stdin.flush()

    desktop=Desktop(send)
    threading.Thread(target=read,daemon=True).start()
    deadline=time.monotonic()+35
    try:
        while process.poll() is None:
            if not desktop.ready and time.monotonic()>deadline:
                break
            try:
                try:
                    data=received.get(timeout=.09)
                except queue.Empty:
                    data={}
                if data is None or data.get("action")=="error":
                    break
                if data:
                    desktop.command(data)
                if desktop.ready:
                    desktop.tick()
            except (BrokenPipeError,ConnectionResetError):
                break
            except (ValueError,KeyError,TypeError,IndexError,StopIteration):
                send(dict(type="error",message="请检查输入内容和本地记录。每场讨论最多输入 36000 字。"))
            except OSError:
                if desktop.room.active:
                    desktop.room.stop.set()
                    desktop.room.state="stopped"
                    desktop.room.asides.clear()
                    desktop.due=None
                    desktop.snapshot()
                send(dict(type="error",message="无法访问本地记录，请检查目录权限和磁盘空间。"))
    finally:
        try:
            process.stdin.close()
        except OSError:
            pass
        desktop.close()
        try:
            process.wait(timeout=3)
        except sp.TimeoutExpired:
            process.terminate()
    return desktop.ready


if __name__=="__main__":
    try:
        started=run()
    except OSError:
        started=False
    if not started:
        import runpy
        runpy.run_path(str(HERE/"classic.pyw"),run_name="__main__")

