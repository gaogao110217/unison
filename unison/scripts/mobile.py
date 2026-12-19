"""Unison direct links: encrypted TCP frames to numeric IP addresses. No HTTP server."""
import base64
import ctypes as ct
import ipaddress
import json
import os
from pathlib import Path
import queue
import re
import secrets
import socket
import socketserver
import struct
import sys
import threading
import time

HOME=Path(os.environ["LOCALAPPDATA"])/"Unison"/"Mobile-v1"
TRUST=HOME/"paired.dpapi"
PORT=48637
UP=b"Unison/3/mobile"
DOWN=b"Unison/3/desktop"
PRIVATE=tuple(ipaddress.ip_network(x) for x in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16"))

def b64(raw):
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")

def keybytes(text):
    raw=base64.urlsafe_b64decode(text+"=")
    if len(raw)!=32:raise ValueError()
    return raw

def dpapi(data,save):
    class Blob(ct.Structure):
        _fields_=[("size",ct.c_uint32),("ptr",ct.c_void_p)]
    buf=ct.create_string_buffer(data)
    src=Blob(len(data),ct.cast(buf,ct.c_void_p))
    dst=Blob()
    fn=ct.windll.crypt32.CryptProtectData if save else ct.windll.crypt32.CryptUnprotectData
    if not fn(ct.byref(src),None,None,None,None,1,ct.byref(dst)):raise ct.WinError()
    try:return ct.string_at(dst.ptr,dst.size)
    finally:ct.windll.kernel32.LocalFree(ct.c_void_p(dst.ptr))

def address():
    # Read the adapter table locally. Never probe a public address for discovery.
    api=ct.windll.iphlpapi
    n=ct.c_ulong()
    api.GetIpAddrTable(None,ct.byref(n),False)
    buf=ct.create_string_buffer(n.value)
    if api.GetIpAddrTable(buf,ct.byref(n),False):return None
    candidates=[]
    for offset in range(4,4+24*struct.unpack_from("<I",buf)[0],24):
        ip=ipaddress.IPv4Address(buf[offset:offset+4])
        if not any(ip in network for network in PRIVATE):continue
        mask=ipaddress.IPv4Address(buf[offset+8:offset+12])
        net=ipaddress.ip_network(f"{ip}/{mask}",strict=False)
        if net.prefixlen>30: continue
        info=ct.create_string_buffer(1024)
        struct.pack_into("<I",info,512,struct.unpack_from("<I",buf,offset+4)[0])
        if api.GetIfEntry(info):continue
        kind=struct.unpack_from("<I",info,516)[0]
        if kind not in (6,71):continue
        candidates.append((kind==71,str(ip),net))
    return max(candidates)[1:] if candidates else None

def public6():
    # Windows MIB_UNICASTIPADDRESS_TABLE, local adapter data only.
    api=ct.windll.iphlpapi
    ptr=ct.c_void_p()
    if api.GetUnicastIpAddressTable(socket.AF_INET6,ct.byref(ptr)):return ""
    try:
        for i in range(ct.c_uint32.from_address(ptr.value).value):
            row=ptr.value+8+i*80
            ip=ipaddress.IPv6Address(ct.string_at(row+8,16))
            if ip in ipaddress.ip_network("2000::/3") and ip.is_global and ct.c_uint32.from_address(row+64).value==4:
                return str(ip)
    finally:api.FreeMibTable(ptr)
    return ""

class Channel(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(5)
        size=struct.unpack(">I",self.rfile.read(4))[0]
        if not 28<size<50000:return
        data=self.rfile.read(size)
        if len(data)!=size:return
        reply=queue.Queue(1)
        self.server.pending.put_nowait((time.monotonic(),data,reply,self.server.path))
        body=reply.get(timeout=6)
        if body:self.wfile.write(struct.pack(">I",len(body))+body)

class Local(socketserver.ThreadingTCPServer):
    daemon_threads=True
    def __init__(self,local,pending,path="lan"):
        self.path=path
        ip,self.network=local
        if ":" in ip:self.address_family=socket.AF_INET6
        self.slots=threading.BoundedSemaphore(10)
        self.pending=pending
        super().__init__((ip,PORT+int(path=="ip")),Channel)
        threading.Thread(target=self.serve_forever,args=(.08,),daemon=True).start()
    def verify_request(self,request,addr):
        return (self.network is None or ipaddress.ip_address(addr[0]) in self.network) and self.slots.acquire(False)
    def process_request_thread(self,*args):
        try:super().process_request_thread(*args)
        finally:self.slots.release()
    def handle_error(self,*args):pass

class Mobile:
    def __init__(self,notify,execute):
        self.notify=notify
        self.execute=execute
        self.server=None
        self.external=[]
        self.v6=""
        self.status="off"
        self.route=self.workspace=self.peer=self.room=self.path=self.detail=""
        self.key=self.session=self.signal=None
        self.version=0
        self.pending=queue.Queue(16)
        self.trust_stamp=None
        self.load()

    def stamp(self):
        try:
            stat=TRUST.stat()
            return (stat.st_ino,stat.st_mtime_ns,stat.st_size)
        except OSError:return None

    def load(self):
        self.trust_stamp=self.stamp()
        self.trusted=None
        try:
            saved=json.loads(dpapi(TRUST.read_bytes(),False))
            if all(re.fullmatch("[a-f0-9]{32}",saved[k]) for k in ("id","room")):
                keybytes(saved["key"]);keybytes(saved["signal"])
                self.trusted=saved
        except (OSError,ValueError,KeyError,TypeError):pass

    @property
    def active(self):
        return self.status in ("pairing","waiting","pending","approved","connected")

    def enable_ip(self):
        if self.route!="p2p" or not self.trusted or self.external:return
        for ip in (self.ip,public6()):
            if not ip:continue
            try:self.external.append(Local((ip,None),self.pending,"ip"))
            except OSError:continue
            if ":" in ip:self.v6=ip
        if not self.external:self.detail="busy"

    def publish(self,status):
        self.status=status
        data=dict(type="mobile",v6=self.v6,external=[x.server_address[0] for x in self.external],status=status,route=self.route,detail=self.detail,path=self.path,
                  trusted=self.trusted["id"][:6].upper() if self.trusted else "",
                  write=bool(self.workspace),room=self.room,ip=getattr(self,"ip",""))
        if status=="pairing":
            import segno
            text=":".join(("unison","3",self.ip or "-",self.room,b64(self.signal),b64(self.key),
                           "0"))
            data["qr"]=["".join(map(str,row)) for row in segno.make(text,error="m",micro=False).matrix]
        if self.peer:data["code"]=self.peer[:6].upper()
        self.notify(data)

    def open(self,workspace,mode="lan"):
        self.close(False)
        self.load()
        if mode not in ("lan","p2p"):return self.publish("error")
        try:
            if str(HOME/"vendor") not in sys.path:sys.path.insert(0,str(HOME/"vendor"))
            from cryptography.hazmat.primitives.ciphers.aead import AESGCM
            self.aes=AESGCM
            self.route=mode
            self.workspace=workspace
            self.seq=0
            self.version=self.first_version=secrets.randbits(46)+1
            self.epoch=secrets.token_hex(16).encode()
            self.last=0
            self.ip=""
            local=address()
            if local:
                try:
                    self.server=Local(local,self.pending)
                    self.ip=local[0]
                except OSError:self.detail="busy"
            if not self.server and (mode=="lan" or not self.trusted):
                self.detail=self.detail or "network"
                return self.close(True,"error")
            if self.trusted:
                self.room=self.trusted["room"]
                self.peer=self.trusted["id"]
                self.session=keybytes(self.trusted["key"])
                self.signal=keybytes(self.trusted["signal"])
                self.enable_ip()
                if not self.external and not self.server:return self.close(True,"error")
                self.publish("waiting")
            else:
                self.room=secrets.token_hex(16)
                self.key=secrets.token_bytes(32)
                self.signal=secrets.token_bytes(32)
                self.deadline=time.monotonic()+300
                self.publish("pairing")
        except Exception:
            self.detail="local"
            self.close(True,"error")

    def action(self,action):
        if action=="mobile_close":self.close()
        if action=="mobile_forget":
            self.close(False)
            try:
                TRUST.unlink(missing_ok=True)
                self.trusted=None
                self.publish("off")
            except OSError:
                self.detail="storage"
                self.publish("error")
        if action=="mobile_allow" and self.status=="pending" and self.valid():
            self.session=secrets.token_bytes(32)
            self.publish("approved")

    def close(self,notify=True,status="off"):
        for listener in self.external:
            listener.shutdown();listener.server_close()
        self.external=[]
        self.v6=""
        if self.server:
            s,self.server=self.server,None
            s.shutdown()
            s.server_close()
        self.key=self.session=self.signal=None
        self.path=self.ip=self.route=self.peer=self.workspace=self.room=""
        if status=="off":self.detail=""
        self.status=status
        self.pending=queue.Queue(16)
        if notify:self.publish(status)

    def valid(self):
        if not self.active:return False
        if self.status in ("pairing","pending","approved") and time.monotonic()>=self.deadline:
            self.close(True,"expired")
            return False
        if self.stamp()!=self.trust_stamp:
            self.load()
            self.close()
            return False
        return True

    def tick(self):
        if not self.valid():return
        now=time.monotonic()
        if self.status=="connected" and now-self.last>24:
            self.path=""
            self.publish("waiting")
        for _ in range(8):
            try:at,data,reply,path=self.pending.get_nowait()
            except queue.Empty:break
            result=None
            if now-at<4:
                try:result=self.handle(data,path)
                except Exception:pass
            reply.put(result)

    def handle(self,raw,path):
        if not self.valid() or not 28<len(raw)<50000:return
        request=raw[:12]
        for key in (self.session,self.key):
            if not key:continue
            try:
                cipher=self.aes(key)
                plain=cipher.decrypt(request,raw[12:],UP)
                break
            except Exception:continue
        else:return
        def seal(payload):
            nonce=secrets.token_bytes(12)
            return nonce+cipher.encrypt(nonce,payload,DOWN+request)
        if plain==b"sync":return seal(self.epoch)
        if plain[:32]!=self.epoch:return
        obj=json.loads(plain[32:])
        if type(obj)!=dict:return
        seq,peer,op=obj.get("seq"),obj.get("id"),obj.get("op")
        if (type(seq)!=int or not self.seq<seq<2**53 or type(peer)!=str
            or not re.fullmatch("[a-f0-9]{32}",peer) or (self.peer and peer!=self.peer)):return
        if self.status=="pairing" and op=="hello":
            self.peer=peer
            self.publish("pending")
        if self.status in ("pending","approved") and key==self.key and op=="hello":
            result=dict(status=self.status)
            if self.status=="approved":result["session"]=b64(self.session)
        elif self.status in ("approved","waiting","connected") and key==self.session:
            if op not in ("state","stop","send","bye"):return
            if self.status!="connected" and op not in ("state","bye"):return
            if self.status=="approved" and op=="bye":return
            self.seq=seq
            if op=="bye":
                self.path=""
                self.publish("waiting")
                return seal(b'{"status":"off"}')
            if self.status=="approved":
                self.key=None
                saved=dict(id=self.peer,room=self.room,key=b64(self.session),signal=b64(self.signal))
                try:
                    temp=TRUST.with_suffix("."+secrets.token_hex(8)+".new")
                    temp.write_bytes(dpapi(json.dumps(saved).encode(),True))
                    temp.replace(TRUST)
                    self.trust_stamp=self.stamp()
                    self.trusted=saved
                    self.enable_ip()
                except OSError:self.detail="storage"
            self.last=time.monotonic()
            if self.status!="connected" or path!=self.path:
                self.path=path
                self.publish("connected")
            # Reconnecting may reread the transport epoch while the UI still
            # shows an old discussion. Authorize changes only from this view.
            v=obj.get("version")
            if op in ("stop","send") and (type(v)!=int or not self.first_version<=v<=self.version or
                    obj.get("sharing",self.first_version)!=self.first_version):
                result=dict(error="电脑已重新开启共享，请刷新讨论后再操作。")
            else:
                try:result=self.execute(obj,self.workspace)
                except Exception:result=dict(error="操作未完成，请在电脑上核对。")
            result["sharing"]=self.first_version
            result["status"]="connected"
        else:return
        self.seq=seq
        return seal(json.dumps(result,ensure_ascii=False,separators=(",",":")).encode())

