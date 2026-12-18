"""Native discussion window. The Tk event loop never waits for model calls."""
import os
import time
from pathlib import Path
import tkinter as tk
from tkinter import ttk

from roundtable import Room, BASE, NAMES, PEOPLE, PHASES, MAPPING, shorten, archived, set_archived
from intent import MODES

WHITE = "#ffffff"
SLATE = "#132540"
MUTED = "#53657b"
TEAL = "#00695c"
MINT = "#d9f4e9"
LINE = "#dce4ed"
SIDE = "#f2f5fa"
WARN = "#ad4724"
FACE = "Microsoft YaHei UI"
HUES = {"codex":"#1066ae", "antigravity":"#7144bd", "deepseek":"#007873",
        "user":"#994017","system":MUTED}
INITIAL = {"codex":"C", "antigravity":"A", "deepseek":"D"}
SAMPLES = ("为一个记账应用设计首页，给出布局、核心流程和验收用例。",
           "给小型书店策划一场周末读书会，包含流程、预算和应急方案。")
STATES = dict(idle="等待任务", pending="准备中", running="讨论中", stopped="已停止",
              done="已完成", partial="部分完成", failed="需要处理")


def font(size=10, bold=False):
    return (FACE, size, "bold" if bold else "normal")


def label(parent, text="", size=10, fg=SLATE, bold=False, **kw):
    return tk.Label(parent, text=text, font=font(size,bold), fg=fg, bg=parent["bg"],
                    padx=0, pady=0, **kw)


def btn(parent, text, callback, mode="plain", width=0):
    bg, fg, hover = {"plain":(parent["bg"], MUTED, "#e4ebf3"),
                     "main":(TEAL, WHITE, "#00574e"),
                     "soft":("#e0eaeF",SLATE,"#d2e0eb"),
                     "stop":("#fff0e9",WARN,"#ffe3d7")}[mode]
    b = tk.Button(parent,text=text, command=callback, bg=bg, fg=fg, relief="flat",
                  cursor="hand2", disabledforeground="#8a9cae", activebackground=hover,
                  activeforeground=fg, bd=0, highlightthickness=0, width=width,
                  padx=10,pady=6, font=font(10,mode=="main"))
    b.bind("<Enter>",lambda e:b.configure(bg=hover) if b["state"]=="normal" else None)
    b.bind("<Leave>",lambda e:b.configure(bg=bg))
    return b


def emblem(parent, size):
    c = tk.Canvas(parent, width=size,height=size,bg=parent["bg"],highlightthickness=0)
    k = size/60
    c.create_line(*[v*k for v in (30,12,11,45,49,45,30,12)],fill=SLATE,width=max(2,3*k))
    for (x,y),n in zip(((30,12),(11,45),(49,45)),PEOPLE):
        c.create_oval((x-10)*k,(y-10)*k,(x+10)*k,(y+10)*k,fill=HUES[n],outline=parent["bg"],width=2)
    return c


class Panel:
    def __init__(self, root, room=None, base=BASE):
        self.root, self.room, self.base = root, room or Room(base), Path(base)
        self.pending = None
        self.closing = False
        self.focus_final = False
        self.rendered = 0
        self.started = time.monotonic()
        self.hidden_threads = []
        self.saving_warning = ""
        self.last_clock = None
        self.old_rev = 0
        root.title("Unison")
        root.configure(bg=WHITE)
        w, h = min(1140,root.winfo_screenwidth()-62), min(826, root.winfo_screenheight()-98)
        root.geometry(f"{max(w,880)}x{max(h,575)}+{max(0,(root.winfo_screenwidth()-w)//2-6)}+{max(0,(root.winfo_screenheight()-h-82)//2)}")
        root.minsize(870,570)
        root.protocol("WM_DELETE_WINDOW",self.close)
        root.bind("<Escape>",lambda e:self.stop())
        root.bind("<Control-n>",lambda e:self.new())
        root.option_add("*Font",font())
        root.iconbitmap(str(Path(__file__).resolve().parent / "ui" / "Unison.ico"))
        rail = tk.Frame(root,bg=SIDE,width=249)
        rail.pack(side="left",fill="y")
        rail.pack_propagate(False)
        tk.Frame(root,width=1,bg=LINE).pack(side="left",fill="y")
        side = tk.Frame(rail,bg=SIDE,padx=17,pady=16)
        side.pack(fill="both",expand=True)
        head = tk.Frame(side,bg=SIDE)
        head.pack(fill="x")
        emblem(head,35).pack(side="left")
        label(head,"Unison",16,SLATE,True).pack(side="left",padx=9)
        self.newbtn = btn(side,"＋   新建讨论",self.new,"main")
        self.newbtn.pack(fill="x",pady=(16,18))
        bottom = tk.Frame(side,bg=SIDE)
        bottom.pack(side="bottom",fill="x")
        self.historybtn = btn(bottom,"历史讨论",self.history,"soft")
        self.historybtn.pack(fill="x")
        self.folderbtn = btn(bottom,"打开记录目录",self.open_folder)
        self.folderbtn.pack(fill="x",pady=(4,0))
        self.count = label(bottom,"",9,MUTED)
        self.count.pack(pady=(4,0))
        label(side,"参与成员",10,MUTED,True).pack(anchor="w",pady=(0,2))
        self.people = {}
        for n in PEOPLE:
            item = tk.Frame(side,bg=SIDE)
            item.pack(fill="x",expand=True)
            row = tk.Frame(item,bg=SIDE)
            row.pack(fill="x")
            a = tk.Canvas(row,width=25,height=25,bg=SIDE,highlightthickness=0)
            a.pack(side="left")
            a.create_oval(0,0,24,24,fill=HUES[n],outline="")
            a.create_text(12,12,text=INITIAL[n],font=("Segoe UI",10,"bold"),fill=WHITE)
            label(row,NAMES[n],10,SLATE,True).pack(side="left",padx=(7,0))
            status = label(row,"待命",9,MUTED)
            status.pack(side="right")
            detail = label(item,"",9,MUTED,anchor="w",justify="left",wraplength=209)
            detail.pack(fill="x",pady=(5,0))
            self.people[n]=(status,detail)
        self.main = body = tk.Frame(root,bg=WHITE)
        body.pack(side="left",fill="both",expand=True)
        bar = tk.Frame(body,bg=WHITE,padx=22,pady=12)
        bar.pack(fill="x")
        self.title = label(bar,"讨论室",14,SLATE,True)
        self.title.pack(side="left")
        self.badge = label(bar,"",9,TEAL,True)
        self.badge.configure(bg=MINT,padx=9,pady=3)
        self.badge.pack(side="left",padx=10)
        self.copybtn=btn(bar,"复制汇总",self.copy)
        self.copybtn.pack(side="right")
        self.summarybtn=btn(bar,"只看汇总",self.toggle,"soft")
        self.summarybtn.pack(side="right")
        strip=tk.Frame(body,bg=WHITE,padx=22)
        strip.pack(fill="x",pady=(0,10))
        self.chat_hint=label(strip,"",9,MUTED)
        self.steps_row=steps=tk.Frame(strip,bg=WHITE)
        steps.pack(fill="x")
        self.steps=[]
        for i,title in enumerate(PHASES):
            if i:
                tk.Frame(steps,bg=LINE,height=1,width=8).pack(side="left",expand=True,fill="x",padx=6)
            x=label(steps,f"{i+1}  {title}",9,MUTED)
            x.pack(side="left")
            self.steps.append(x)
        tk.Frame(body,height=1,bg=LINE).pack(fill="x")
        dock = tk.Frame(body,bg=WHITE,padx=20,pady=9)
        dock.pack(side="bottom",fill="x")
        self.info=label(dock,"",9,MUTED,anchor="w")
        self.info.pack(fill="x",pady=(0,6))
        frame=tk.Frame(dock,bg=WHITE,highlightthickness=1,highlightbackground="#c1cfde")
        frame.pack(fill="x")
        self.input=box=tk.Text(frame,bg=WHITE,fg=SLATE,insertbackground=TEAL,bd=0,highlightthickness=0,
                                font=font(11),height=3,width=1,wrap="char",padx=12,pady=7,undo=True)
        box.pack(fill="x")
        self.placeholder=label(frame,"输入想完成的任务，三位助手将自行协商分工…",10,"#798a9f")
        self.placeholder.bind("<Button-1>",lambda e:box.focus_set())
        box.bind("<<Modified>>",self.typing)
        box.bind("<Control-Return>",self.send)
        box.bind("<Control-KP_Enter>",self.send)
        box.bind("<FocusIn>",lambda e:frame.configure(highlightbackground=TEAL))
        box.bind("<FocusOut>",lambda e:frame.configure(highlightbackground="#c1cfde"))
        controls=tk.Frame(frame,bg=WHITE,padx=9,pady=6)
        controls.pack(fill="x")
        self.go=btn(controls,"发送",self.send,"main",9)
        self.go.pack(side="right")
        self.pause=btn(controls,"停止",self.stop,"stop",5)
        self.retry=btn(controls,"重新讨论",self.retry_round,"soft")
        self.picker=ttk.Combobox(controls,state="readonly",values=list(MODES.values()),width=9,font=font())
        self.picker.current(0)
        self.picker.pack(side="left",padx=(2,10))
        self.picker.bind("<<ComboboxSelected>>",lambda e:self.typing())
        label(controls,"Ctrl + Enter 发送",9,MUTED).pack(side="left",padx=2)
        label(dock,"发言将共享给三方在线服务，使用各自账号额度。请勿输入密钥或敏感资料。",9,MUTED).pack(
            anchor="w",pady=(6,0))
        self.center=tk.Frame(body,bg=WHITE)
        self.center.pack(fill="both",expand=True)
        self.chat=tk.Text(self.center,bg=WHITE,fg=SLATE,bd=0,highlightthickness=0,
                          font=font(11),wrap="char",padx=24,pady=8,state="disabled",
                          selectbackground="#b6ddf3", selectforeground=SLATE, height=2,width=1,cursor="xterm")
        scroll=ttk.Scrollbar(self.center,orient="vertical",command=self.chat.yview)
        scroll.pack(side="right",fill="y")
        self.chat.configure(yscrollcommand=scroll.set)
        self.chat.pack(fill="both",expand=True)
        for name, hue in HUES.items():
            self.chat.tag_configure(name,foreground=hue,font=font(10,True),spacing1=11)
        self.chat.tag_configure("meta",foreground=MUTED,font=font(9),spacing1=11,spacing3=3)
        self.chat.tag_configure("body",spacing2=3,spacing3=4,lmargin1=3,lmargin2=3)
        self.chat.tag_configure("mine",spacing2=3,spacing3=5,lmargin1=3,lmargin2=3,background="#fff6ed")
        self.chat.tag_configure("sys",foreground=MUTED,font=font(9),spacing1=8,spacing3=4)
        self.chat.tag_configure("warn",foreground=WARN,font=font(10),spacing1=8,spacing3=4)
        self.chat.tag_configure("result",background="#e8f8f3",spacing2=3,spacing3=5,lmargin1=4,lmargin2=4)
        self.chat.tag_configure("round",foreground=TEAL,background="#e9f4f1",font=font(9,True),
                                spacing1=11,spacing3=6,justify="center")
        self.chat.tag_configure("bold",font=font(11,True))
        self.jump=btn(self.center,"↓  最新发言",self.latest,"soft")
        self.blank=tk.Frame(self.center,bg=WHITE)
        card=tk.Frame(self.blank,bg=WHITE)
        card.place(relx=.5,rely=.48,anchor="center")
        emblem(card,54).pack()
        label(card,"今天想聊聊，还是一起做点事？",16,SLATE,True).pack(pady=(8,6))
        label(card,"聊天时三位助手各自回答，执行任务时自动协商分工。",10,MUTED).pack(pady=(0,14))
        for task in ("你们觉得，未来的工作方式会有什么变化？", SAMPLES[0]):
            btn(card,task,lambda t=task:self.example(t),"soft").pack(fill="x",pady=3)
        self.refresh(True)
        box.focus_set()
        root.after(120,self.tick)

    def typing(self,event=None):
        text=self.input.get("1.0","end-1c")
        if not text:
            self.placeholder.place(x=12,y=8)
        else:
            self.placeholder.place_forget()
        if self.input.edit_modified():
            self.input.edit_modified(False)
        if not text.strip():
            self.go.configure(text="发送")
        elif self.room.route(text,self.choice())=="chat":
            self.go.configure(text="随问" if self.room.active else "一起聊天")
        else:
            self.go.configure(text="重启分工" if self.room.active else "分工执行")

    def choice(self):
        return tuple(MODES)[self.picker.current()]

    def example(self,text):
        if self.input.get("1.0","end-1c").strip():
            self.input.insert("end","\n")
        self.input.insert("end",text)
        self.input.focus_set()

    def clock(self):
        room=self.room
        duration=int(time.monotonic()-self.started)
        self.count.configure(text=f"本轮 {room.calls} 次调用   ·   共 {room.total} 次")
        if room.active:
            step="三方回复中" if room.mode=="chat" else (PHASES[room.phase] if room.phase>=0 else "准备分工")
            if room.asides:
                step = (step+" · " if room.state in ("pending","running") else "")+f"随问 {room.asides[0][0]} 回复中"
            text=f"{step}    {duration//60:02d}:{duration%60:02d}      随问不中断当前工作，重启分工会停止本轮。"
        elif room.state=="idle":
            text="发送按钮显示本条消息的处理方式。左下角可以手动切换，发送后恢复自动判断。"
        elif room.state in ("failed","partial","stopped"):
            text="可查看已收到的回复，补充要求或重新讨论。"
        elif room.mode=="chat":
            text="三方回复已保存。继续聊天，或提出具体任务让三方分工。"
        else:
            text="汇总已保存。发送追问可继续当前话题，新建讨论可清空上下文。"
        self.info.configure(text=self.saving_warning or text,fg=WARN if self.saving_warning else MUTED)

    def refresh(self,reset=False):
        r=self.room
        chatting=r.mode=="chat"
        self.title.configure(text=(("聊天" if chatting else "任务")+f" · 第 {r.rev} 轮") if r.rev else "讨论室")
        if r.mode!="task":
            self.steps_row.pack_forget()
            self.chat_hint.configure(text="三方并行回复    ·    每人直接回答一次" if chatting else "自动判断    ·    聊天通常调用 3 次，分工通常调用 10 次")
            self.chat_hint.pack(anchor="w")
        else:
            self.chat_hint.pack_forget()
            self.steps_row.pack(fill="x")
        warn=r.state in ("partial","failed")
        self.badge.configure(text="随问中" if r.asides else "回复中" if chatting and r.active else
                             "等待消息" if not r.rev else STATES[r.state],fg=WARN if warn else TEAL,bg="#fff0e9" if warn else MINT)
        self.placeholder.configure(text="随时提问或补充任务要求…" if r.active else "输入想聊的话题或需要完成的任务…")
        self.retry.configure(text="重新回答" if chatting else "重新讨论")
        self.pause.pack_forget()
        self.retry.pack_forget()
        if r.active:
            self.pause.pack(side="right",padx=7)
        elif r.rev:
            self.retry.pack(side="right",padx=7)
        for b in (self.historybtn,self.newbtn):
            b.configure(state="disabled" if r.active else "normal")
        self.folderbtn.configure(state="normal" if r.folder else "disabled")
        self.summarybtn.configure(state="normal" if r.summary() else "disabled")
        self.copybtn.configure(text="复制回复" if chatting else "复制汇总",state="normal" if self.copy_text() else "disabled")
        self.summarybtn.configure(text="全部发言" if self.focus_final else "只看汇总")
        for i,lbl in enumerate(self.steps):
            now=i==r.phase
            lbl.configure(fg=TEAL if i<=r.phase else MUTED,font=font(9,now),
                          text=("✓  " if i<r.phase or r.summary() else str(i+1)+"  ")+PHASES[i])
        for n,(status,detail) in self.people.items():
            flag=r.flags[n]
            status.configure(text=flag,fg=WARN if flag=="未返回" else TEAL if flag.endswith("中") else MUTED)
            task=r.tasks.get(n,"独立回答本轮问题" if chatting else "聊天或参与分工" if not r.active else "等待协商结果")
            hint=("协调人 · " if r.lead==n else "")+task.replace("\n"," ")
            cap=33 if self.root.winfo_height()<695 else 48
            detail.configure(text=hint if len(hint)<=cap else hint[:cap]+"…")
        self.clock()
        self.typing()
        if not r.messages:
            self.blank.place(x=0,y=0,relwidth=1,relheight=1)
        else:
            self.blank.place_forget()
        self.draw(reset)

    def draw(self,reset=False):
        chat=self.chat
        items=self.room.messages
        if not reset and len(items)==self.rendered:
            return
        stick=reset or chat.yview()[1]>.975 or (items and items[-1]["who"]=="user")
        chat.configure(state="normal")
        if reset:
            chat.delete("1.0","end")
            self.rendered=self.old_rev=0
        summary_start=None
        for m in items[self.rendered:]:
            if self.focus_final and (m["kind"]!="汇总" or m["rev"]!=self.room.rev):
                continue
            if m["rev"]!=self.old_rev:
                self.old_rev=m["rev"]
                if self.old_rev>1:
                    kind = "聊天" if m.get("mode")=="chat" else "新一轮"
                    chat.insert("end",f"第 {self.old_rev} 轮   ·   {kind}\n","round")
            who=m["who"]
            if who=="system":
                chat.insert("end",m["text"]+"\n","warn" if m["kind"]=="提示" else "sys")
                continue
            if m["kind"]=="汇总" and m["rev"]==self.room.rev:
                summary_start=chat.index("end-1c")
            chat.insert("end","●  "+MAPPING[who],who)
            chat.insert("end","    "+m["kind"]+"   ·   "+m["time"]+"\n","meta")
            style="mine" if who=="user" else "result" if m["kind"]=="汇总" else "body"
            if who!="user" and m["text"].count("**")%2==0 and chr(96)*3 not in m["text"]:
                for i,part in enumerate(m["text"].split("**")):
                    chat.insert("end",part,(style,"bold") if i%2 else style)
                chat.insert("end","\n",style)
            else:
                chat.insert("end",m["text"]+"\n",style)
        self.rendered=len(items)
        chat.configure(state="disabled")
        if self.focus_final:
            self.jump.place_forget()
            chat.yview_moveto(0)
        elif stick and summary_start:
            self.jump.place_forget()
            chat.yview(summary_start)
        elif stick:
            self.latest()
        else:
            self.jump.place(relx=.97,rely=.98,anchor="se")

    def latest(self):
        self.jump.place_forget()
        self.chat.see("end")

    def send(self,event=None):
        if self.closing:
            return "break"
        try:
            restart=self.room.submit(self.input.get("1.0","end-1c"),self.choice())
        except ValueError as exc:
            self.info.configure(text=str(exc),fg=WARN)
            return "break"
        except OSError:
            self.storage_error()
            return "break"
        self.input.delete("1.0","end")
        self.picker.current(0)
        self.input.edit_reset()
        self.input.focus_set()
        if restart:
            self.begin()
        else:
            self.focus_final=False
            self.refresh(True)
        return "break"

    def begin(self):
        if self.pending:
            self.root.after_cancel(self.pending)
        self.started=time.monotonic()
        self.saving_warning=""
        self.focus_final=False
        self.refresh(True)
        self.pending=self.root.after(850,self.launch)

    def launch(self):
        self.pending=None
        if not self.closing:
            self.room.launch()

    def stop(self):
        if self.pending:
            self.root.after_cancel(self.pending)
            self.pending=None
        try:
            self.room.cancel()
        except OSError:
            self.storage_error()
        self.refresh()

    def retry_round(self):
        if not self.room.active and self.room.rev:
            try:
                self.room.retry()
                self.begin()
            except OSError:
                self.storage_error()

    def storage_error(self):
        self.saving_warning="无法写入本机记录，已暂停。请检查磁盘空间和目录权限。"
        self.room.stop.set()
        self.room.state="stopped"
        self.refresh()

    def tick(self):
        if self.closing:
            return
        try:
            if self.room.drain():
                self.refresh()
            if self.room.active:
                now=int(time.monotonic())
                if self.last_clock!=now:
                    self.clock()
                    self.last_clock=now
        except OSError:
            self.storage_error()
        finally:
            self.root.after(120,self.tick)

    def toggle(self):
        self.focus_final=not self.focus_final
        self.refresh(True)

    def copy_text(self):
        if self.room.mode=="chat":
            return "\n\n".join(f"{NAMES[m['who']]} · {m['kind']}\n{m['text']}" for m in self.room.messages
                            if m["rev"]==self.room.rev and m["who"] in NAMES)
        return self.room.summary()

    def copy(self):
        text=self.copy_text()
        if text:
            self.root.clipboard_clear()
            self.root.clipboard_append(text)
            self.info.configure(text="本轮内容已复制。",fg=TEAL)

    def switch(self,room):
        if self.room.active:
            return
        self.hidden_threads=[t for t in self.hidden_threads+self.room.threads if t.is_alive()]
        self.room=room
        self.picker.current(0)
        self.focus_final=False
        self.saving_warning=""
        self.input.delete("1.0","end")
        self.input.edit_reset()
        self.refresh(True)
        self.input.focus_set()

    def new(self):
        if not self.room.active:
            self.switch(Room(self.base))

    def history(self):
        if self.room.active:
            return
        win=tk.Toplevel(self.root)
        win.title("历史讨论")
        win.configure(bg=WHITE)
        win.geometry("650x400")
        win.transient(self.root)
        win.grab_set()
        header=tk.Frame(win,bg=WHITE)
        header.pack(fill="x",padx=18,pady=12)
        heading=label(header,"选择一场讨论继续",13,SLATE,True)
        heading.pack(side="left")
        row=tk.Frame(win,bg=WHITE)
        row.pack(side="bottom",fill="x",pady=10,padx=18)
        entries=tk.Listbox(win,font=font(),relief="flat",bg=SIDE,fg=SLATE,bd=0,exportselection=False,
                           highlightthickness=0,selectbackground=TEAL,activestyle="none")
        entries.pack(fill="both",expand=True,padx=18)
        paths=[]
        show_archived=False
        def refresh():
            entries.delete(0,"end")
            paths.clear()
            heading.configure(text="已归档" if show_archived else "选择一场讨论继续")
            toggle.configure(text="返回" if show_archived else "已归档")
            for path in sorted(self.base.glob("*/conversation.json"),key=lambda p:p.stat().st_mtime,reverse=True):
                try:
                    if path.is_symlink() or path.parent.resolve().parent!=self.base.resolve() or archived(path.parent)!=show_archived:
                        continue
                    room=Room.load(path.parent)
                    goal=next(m["text"] for m in room.messages if m["who"]=="user")
                    t=time.strftime("%m/%d %H:%M",time.localtime(path.stat().st_mtime))
                    entries.insert("end",f"  {t}    {room.rev} 轮    {shorten(goal,35).replace(chr(10),' ')}")
                    paths.append(path.parent)
                except (OSError,ValueError,KeyError,StopIteration,TypeError):
                    continue
            change.configure(text="恢复会话" if show_archived else "归档会话",state="normal" if paths else "disabled")
            if paths:
                entries.selection_set(0)
            else:
                entries.insert("end","  暂无已归档会话。" if show_archived else "  还没有保存的讨论。")
        def switch_view():
            nonlocal show_archived
            show_archived=not show_archived
            refresh()
        def move():
            if entries.curselection() and paths:
                try:
                    set_archived(self.base,paths[entries.curselection()[0]],not show_archived)
                except (OSError,ValueError,RuntimeError):
                    heading.configure(text="无法更新归档，请重试。")
                    return
                refresh()
        def reopen(event=None):
            if entries.curselection() and paths:
                selected=Room.load(paths[entries.curselection()[0]])
                self.switch(selected)
                win.destroy()
        toggle=btn(header,"已归档",switch_view,"soft")
        toggle.pack(side="right")
        change=btn(row,"归档会话",move,"soft")
        change.pack(side="right",padx=8)
        refresh()
        entries.bind("<Double-Button-1>",reopen)
        entries.bind("<Return>",reopen)
        btn(row,"打开讨论",reopen,"main").pack(side="right")
        label(row,"继续时会另存新副本，保留原记录。",9,MUTED).pack(side="left")

    def open_folder(self):
        if self.room.folder and self.room.folder.is_dir():
            os.startfile(str(self.room.folder))

    def close(self):
        self.closing=True
        self.stop()
        self.root.withdraw()
        def finish():
            if any(t.is_alive() for t in self.room.threads+self.hidden_threads):
                self.root.after(120,finish)
            else:
                self.root.destroy()
        finish()


if __name__=="__main__":
    root=tk.Tk()
    Panel(root)
    root.mainloop()

