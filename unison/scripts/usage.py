"""Read provider status without inference. Local counters never store prompts."""
import datetime as dt
from contextlib import contextmanager, closing
import queue
import sqlite3
import subprocess
import tempfile
import threading
import time
import model_choices as models

DB=models.ROOT/"usage.sqlite"
LANGS={"zh-CN":"简体中文","zh-TW":"繁體中文","en":"English"}

def day():
    return dt.date.today().isoformat()

@contextmanager
def open_db():
    DB.parent.mkdir(parents=True,exist_ok=True)
    with closing(sqlite3.connect(DB, timeout=2)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS totals(day TEXT,name TEXT,n INTEGER,PRIMARY KEY(day,name))")
        db.execute("CREATE TABLE IF NOT EXISTS prefs(name TEXT PRIMARY KEY,value TEXT)")
        yield db

def record(name):
    try:
        with open_db() as db:
            db.execute("INSERT INTO totals VALUES(?,?,1) ON CONFLICT(day,name) DO UPDATE SET n=n+1",(day(),name))
    except (OSError,sqlite3.Error):
        return False
    return True

def setpref(name,value):
    if name=="lang":
        if value not in LANGS: raise ValueError()
    elif name=="pointers":
        if type(value)!=int or value not in (0,1): raise ValueError()
    elif name not in models.PEOPLE or type(value)!=int or not 0<=value<=99999:
        raise ValueError()
    try:
        with open_db() as db:
            db.execute("INSERT OR REPLACE INTO prefs VALUES(?,?)",(name,str(value)))
    except sqlite3.Error as exc:
        raise OSError() from exc

def local():
    try:
        with open_db() as db:
            prefs=dict(db.execute("SELECT name,value FROM prefs"))
            totals=dict(db.execute("SELECT name,n FROM totals WHERE day=?",(day(),)))
        return dict(lang=prefs.get("lang","zh-CN"),totals=totals,pointers=prefs.get("pointers","1")=="1",
                    limits={n:int(prefs.get(n,0)) for n in models.PEOPLE})
    except (sqlite3.Error,OSError,ValueError):
        return dict(lang="zh-CN",totals=None,limits={},pointers=False)

def setlimits(items):
    if not isinstance(items,dict) or set(items)!=set(models.PEOPLE) or any(
            type(v)!=int or not 0<=v<=99999 for v in items.values()):
        raise ValueError()
    try:
        with open_db() as db:
            db.executemany("INSERT OR REPLACE INTO prefs VALUES(?,?)",items.items())
    except sqlite3.Error as exc:
        raise OSError() from exc

def read_agy(exe,cwd):
    p=subprocess.run([exe,"usage"],cwd=cwd,stdin=subprocess.DEVNULL,capture_output=True,
                     creationflags=models.HIDDEN,timeout=22,check=True)
    rows=[]
    for line in (p.stdout+b"\n"+p.stderr).decode("utf8","replace").splitlines():
        parts=line.strip().split("\t")
        if len(parts)!=4: continue
        label,period,pct,stamp=parts
        mins={"Weekly Limit Remaining":10080,"Five Hour Limit Remaining":300}.get(period)
        if not mins or not pct.endswith("%") or len(label)>70: continue
        try:
            rows.append([label,mins,float(pct[:-1]),dt.datetime.fromisoformat(stamp.replace("Z","+00:00")).timestamp()])
        except ValueError: continue
    return rows

def read_codex(exe,cwd):
    info=models.codex_request(exe,cwd,"account/rateLimits/read",{})["rateLimits"]
    return [["",v["windowDurationMins"],100-v["usedPercent"],v.get("resetsAt")]
            for v in (info.get("primary"),info.get("secondary")) if v and v.get("windowDurationMins")]

class Monitor:
    def __init__(self):
        self.pending=queue.Queue()
        self.data={}
        self.busy=set()
        self.next=0
        self.check=0
        self.last=None

    def refresh(self,clients):
        if self.busy: return
        self.next=time.monotonic()+300
        for name,reader in (("codex",read_codex),("antigravity",read_agy)):
            self.busy.add(name)
            threading.Thread(target=self.fetch,args=(name,reader,clients.get(name)),daemon=True).start()

    def fetch(self,name,reader,exe):
        rows=[]
        try:
            if exe:
                with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as cwd:
                    rows=[r for r in reader(str(exe),cwd) if 0<=r[2]<=100]
        except Exception:
            pass
        self.pending.put((name,dict(rows=rows,at=time.time())))

    def poll(self,force=False):
        now=time.monotonic()
        if not force and self.pending.empty() and now<self.check: return
        self.check=now+3
        while not self.pending.empty():
            name,info=self.pending.get()
            self.data[name]=info
            self.busy.discard(name)
        packet=dict(type="usage",data=self.data.copy(),busy=sorted(self.busy),**local())
        if force or packet!=self.last:
            self.last=packet
            return packet

