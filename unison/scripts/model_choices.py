"""Model discovery and per-user settings. Only public model ids and labels are stored."""
from pathlib import Path
import json
import os
import re
import subprocess as sp
import tempfile
import threading
import time

ROOT = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData/Local")) / "AI-Team"
PREF = ROOT / "models.json"
CACHE = ROOT / "model-list.json"
PEOPLE = ("codex", "antigravity", "deepseek")
DEEP = {"deepseek-flash":"DeepSeek V4.1 Flash", "deepseek-v4-pro":"DeepSeek V4 Pro"}
DEFAULT = {"codex":"客户端默认", "antigravity":"客户端默认", "deepseek":DEEP["deepseek-flash"]}
LEVELS=("minimal","low","medium","high","xhigh","max","ultra","persistent")
DEEP_LEVELS=("off","low","high","max")
VALID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.:+/-]{0,119}")
HIDDEN = getattr(sp,"CREATE_NO_WINDOW",0)


def load(path):
    try:
        data=json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data,dict) else {}
    except (OSError,ValueError):
        return {}


def save(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile("w",encoding="utf-8",dir=path.parent,delete=False) as f:
        json.dump(data,f,ensure_ascii=False,indent=2)
    tmp=Path(f.name)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def clean(items):
    if not isinstance(items,dict):
        return {}
    return {k:v for k,v in items.items() if VALID.fullmatch(k) and
            isinstance(v,str) and 0<len(v)<=100 and v.isprintable()}


def current():
    raw=load(PREF)
    return {n:v for n,v in raw.items() if n in PEOPLE and isinstance(v,str)
            and VALID.fullmatch(v) and (n!="deepseek" or v in DEEP)}


def choices():
    cache=load(CACHE)
    return {"deepseek":dict(DEEP), **{n:clean(cache.get(n)) for n in PEOPLE[:2]}}


def label(n, model, options):
    return options.get(n,{}).get(model,model) if model else DEFAULT[n]


def tuning():
    raw=load(PREF)
    return dict(speed=raw.get("speed") if raw.get("speed") in ("default","priority") else "",
                team=raw.get("team") is True,
                codexEffort=raw.get("codexEffort") if raw.get("codexEffort") in LEVELS else "",
                deepseekEffort=raw.get("deepseekEffort") if raw.get("deepseekEffort") in DEEP_LEVELS else "")


def quick(name,value):
    if not ((name=="speed" and value in ("","default","priority")) or
            (name=="team" and type(value)==bool)):
        raise ValueError("无效设置")
    save(PREF,{**current(),**tuning(),name:value})


def select(n,model,options,effort="",caps=None):
    if n not in PEOPLE or not isinstance(model,str) or (model and model not in options[n]):
        raise ValueError("无效模型")
    settings=tuning()
    if n=="codex":
        levels=(caps or {}).get(model,{}).get("levels",[])
        if effort and (effort not in LEVELS or effort not in levels):
            raise ValueError("无效强度")
        settings["codexEffort"]=effort
        if settings["speed"]=="priority" and not (caps or {}).get(model,{}).get("fast",True):
            settings["speed"]=""
    elif n=="deepseek":
        if effort and effort not in DEEP_LEVELS:
            raise ValueError("无效强度")
        settings["deepseekEffort"]=effort
    prefs=current()
    if not model or (n=="deepseek" and model=="deepseek-flash"):
        prefs.pop(n,None)
    else:
        prefs[n]=model
    save(PREF,{**prefs,**settings})
    return prefs


def codex_request(exe,cwd,method,params):
    p=sp.Popen([str(exe),"app-server","--listen","stdio://"],stdin=sp.PIPE,
               stdout=sp.PIPE,stderr=sp.DEVNULL,cwd=cwd,creationflags=HIDDEN)
    timer=threading.Timer(20,p.kill)
    timer.daemon=True
    timer.start()
    def request(method,params,ident=None):
        obj=dict(method=method,params=params)
        if ident is not None:
            obj["id"]=ident
        p.stdin.write((json.dumps(obj)+"\n").encode())
        p.stdin.flush()
        if ident is None:
            return
        for line in p.stdout:
            data=json.loads(line)
            if data.get("id")==ident:
                return data["result"]
        raise OSError("model/list")
    try:
        request("initialize",{"clientInfo":{"name":"ai_team","version":"1.0.0"}},1)
        request("initialized",{})
        return request(method,params,2)
    finally:
        try:
            p.stdin.close()
            p.wait(timeout=2)
        except (OSError,sp.TimeoutExpired):
            p.kill()
            p.wait()
        timer.cancel()
        p.stdout.close()


def list_codex(exe,cwd):
    result=codex_request(exe,cwd,"model/list",{"limit":100,"includeHidden":False})
    options=clean({m["model"]:m["displayName"] for m in result["data"] if not m.get("hidden")})
    caps={}
    for m in result["data"]:
        if m["model"] not in options: continue
        levels=[i["reasoningEffort"] for i in m.get("supportedReasoningEfforts",[]) if i.get("reasoningEffort") in LEVELS]
        caps[m["model"]]=dict(levels=levels,fast="fast" in (m.get("additionalSpeedTiers") or []) or
                            any(t.get("id")=="priority" for t in m.get("serviceTiers") or []))
        if m.get("isDefault"):
            caps[""]=caps[m["model"]]
    return options,caps


def list_agy(exe,cwd):
    proc=sp.run([str(exe),"models"],capture_output=True,stdin=sp.DEVNULL,
                cwd=cwd,creationflags=HIDDEN,timeout=28,check=True)
    output=(proc.stdout+b"\n"+proc.stderr).decode("utf-8",errors="replace")
    options={}
    for line in output.splitlines():
        line=re.sub(r"\x1b\[[0-9;]*m","",line).strip()
        fields=re.split(r"\t+| {2,}",line,maxsplit=1)
        if len(fields)==2 and fields[0].lower().startswith(("gemini","claude")):
            options[fields[0]]=fields[1].strip()
    return clean(options)


class Catalog:
    def __init__(self):
        self.options=choices()
        self.caps=load(CACHE).get("caps",{})
        if not isinstance(self.caps,dict): self.caps={}
        self.prefs=current()
        self.busy=set()
        self.warnings={}
        self.pending={}
        self.lock=threading.Lock()
        self.updated=load(CACHE).get("updated",{})
        if not isinstance(self.updated,dict):
            self.updated={}

    def refresh(self, clients, name=None):
        for key,loader in [("codex",list_codex),("antigravity",list_agy)]:
            if key in self.busy or (name and key!=name):
                continue
            last=self.updated.get(key)
            if not name and (key!="codex" or self.caps) and self.options[key] and isinstance(last,(int,float)) and 0<=time.time()-last<43200:
                continue
            self.busy.add(key)
            self.warnings.pop(key,None)
            threading.Thread(target=self._read,args=(key,loader,clients[key]),daemon=True).start()

    def _read(self,n,loader,exe):
        data={}
        try:
            if exe:
                with tempfile.TemporaryDirectory(prefix="model-list-",ignore_cleanup_errors=True) as cwd:
                    data=loader(exe,cwd)
        except Exception:
            pass
        with self.lock:
            self.pending[n]=data

    def poll(self):
        with self.lock:
            changes,self.pending=self.pending,{}
        for n,items in changes.items():
            self.busy.discard(n)
            if n=="codex" and items:
                items,caps=items
                if items: self.caps=caps
            if items:
                self.options[n]=items
                self.updated[n]=time.time()
            else:
                self.warnings[n]="刷新失败，保留上次列表。" if self.options[n] else "未取得列表，请检查登录后刷新。"
        if changes:
            try:
                save(CACHE,dict(self.options,updated=self.updated,caps=self.caps))
            except OSError:
                pass
        return bool(changes)

    def packet(self):
        self.prefs=current()
        return dict(type="models",options=self.options,selected=self.prefs,caps=self.caps,
                    tuning=tuning(),deepLevels=DEEP_LEVELS,
                    busy=sorted(self.busy),warnings=self.warnings,defaults=DEFAULT)

