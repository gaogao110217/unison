"""Desktop view adapter. The same Room engine powers the discussion and previous history."""
import json
import usage
from mobile import Mobile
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
        self.room.pointer_events=queue.SimpleQueue()
        self.base = base
        self.send = send
        self.mobile=Mobile(send,self.from_mobile)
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
        self.mobile.version+=1
        self.send(dict(type="state", rev=r.rev, calls=r.calls, total=r.total, mode=r.mode,
                       state=r.state, active=r.active, phase=r.phase, tasks=r.tasks,
                       flags=r.flags, lead=r.lead, messages=r.messages, phases=PHASES,
                       modelTitles=r.model_titles,runtime=r.runtime,
                       speakers=MAPPING, people=PEOPLE, folder=r.folder.name if r.folder else "",
                       aside=r.asides[0][0] if r.asides else None,
                       elapsed=int(time.monotonic()-self.begin), **extra))

    def from_mobile(self,obj,workspace):
        r=self.room
        op=obj["op"]
        error=""
        if op!="state" and (obj.get("rev")!=r.rev or obj.get("active")!=r.active):
            error="电脑上的任务状态已变化，请核对后再操作。"
        elif op=="stop" and r.active:
            self.command({"action":"stop"})
        elif op=="send":
            text=obj.get("text")
            choice=obj.get("choice")
            if not isinstance(text,str) or not 0<len(text.strip())<=8000 or choice not in ("auto","task","chat"):
                error="请输入 1 至 8000 字的消息。"
            elif r.active and choice=="auto":
                error="请明确选择随问或重启分工。"
            elif workspace and (self.workspace!=workspace or self.browsing):
                error="工作区已变化，请重新配对。"
            else:
                try:
                    r.next_scope=self.scope(dict(access="workspace" if workspace else "read",workspace=workspace),r.route(text,choice))
                    if r.submit(text,choice,mobile=True):
                        self.pointer()
                        self.begin=time.monotonic()
                        self.due=self.begin+.85
                    self.snapshot()
                except ValueError:
                    error="无法发送，请检查会话长度和工作区。"
        if obj.get("version")==self.mobile.version and not error:
            return dict(unchanged=True)
        rows=[]
        remaining=110000
        for m in reversed(r.messages[-150:]):
            if remaining<=0: break
            body=m["text"]
            if len(body)>remaining: body="…"+body[-remaining:]
            remaining-=len(body)
            rows.append(dict(who=MAPPING.get(m["who"],m["who"]),text=body,kind=m["kind"]))
        return dict(error=error,version=self.mobile.version,rev=r.rev,active=r.active,
                    state=r.state,phase=PHASES[r.phase] if r.mode=="task" and 0<=r.phase<len(PHASES) else "",
                    calls=r.calls,workspace=Path(workspace).name if workspace else "",
                    messages=rows[::-1],shortened=len(rows)<len(r.messages) or remaining<=0)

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

    def pointer(self,name="clear",hint=()):
        settings=self.monitor.last or {}
        lang=settings.get("lang","zh-CN")
        if name=="clear" or settings.get("pointers",False):
            self.send(dict(type="pointer",name=name,hint=hint,lang=lang if lang in usage.LANGS else "zh-CN"))

    def switch(self, room):
        if self.mobile.active: self.mobile.close()
        self.pointer()
        self.threads=[t for t in self.threads+self.room.threads if t.is_alive()]
        self.room=room
        room.pointer_events=queue.SimpleQueue()
        self.workspace=""
        self.due=None
        self.snapshot(reset=True)
        self.history()

    def command(self, data):
        action=data.get("action")
        r=self.room
        if action=="ready":
            self.ready=True
            self.mobile.publish(self.mobile.status)
            self.monitor.refresh(team.executables())
            self.send(self.monitor.poll(True))
            self.snapshot(reset=True, theme=theme())
            self.history()
            self.catalog.refresh(team.executables())
            self.send(self.catalog.packet())
        elif action=="mobile_start" and not self.mobile.active:
            workspace=""
            if data.get("write") is True:
                if not self.workspace or self.browsing or self.workspace!=data.get("workspace"):
                    self.mobile.publish("error")
                    return
                workspace=self.workspace
            self.mobile.open(workspace,data.get("route","lan"))
        elif action in ("mobile_close","mobile_allow","mobile_forget"):
            self.mobile.action(action)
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
        elif action=="preview_pointers" and not r.active:
            self.pointer("preview")
        elif action in ("preference","limits","pointers"):
            try:
                if action=="limits":
                    usage.setlimits(data["limits"])
                elif action=="pointers":
                    if type(data.get("enabled")) is not bool: raise ValueError()
                    usage.setpref("pointers",int(data["enabled"]))
                    if not data["enabled"]: self.pointer()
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
                self.pointer()
                self.begin=time.monotonic()
                self.due=self.begin+.85
            self.snapshot(accepted=True)
        elif action=="stop":
            self.pointer()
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
            self.pointer()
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
        self.mobile.tick()
        if self.browsing and not self.folders.empty():
            result=self.folders.get()
            self.browsing=False
            if result:
                if self.mobile.workspace and result!=self.mobile.workspace: self.mobile.close()
                self.workspace=result
            self.send(dict(type="workspace",path=self.workspace,failed=result is None,changed=bool(result)))
        if time.monotonic()>=self.monitor.next:
            self.monitor.refresh(team.executables())
        packet=self.monitor.poll()
        if packet:
            if not packet.get("pointers"): self.pointer()
            self.send(packet)
        if self.catalog.poll():
            self.send(self.catalog.packet())
        if self.due is not None and time.monotonic()>=self.due:
            self.due=None
            self.room.launch()
        if self.room.drain():
            self.snapshot()
        hints={}
        for _ in range(128):
            try:
                rev,name,hint=self.room.pointer_events.get_nowait()
            except queue.Empty:
                break
            if rev==self.room.rev and not self.room.stop.is_set() and name in PEOPLE:
                hints[name]=hint
        for name,hint in hints.items():
            self.pointer(name,hint)

    def close(self):
        self.mobile.close(False)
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
        if data.get("type")=="pointer":
            line=" ".join(("@pointer",data["name"],data["lang"],*map(str,data["hint"])))
        else:
            line=json.dumps(data, ensure_ascii=True, separators=(",",":"))
        process.stdin.write(line.encode("ascii")+b"\n")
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

