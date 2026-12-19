"""Normalize CLI events into pointer hints. No transcript, command or path is forwarded."""
import json
import math
import threading


def _hint(name, args):
    name=str(name).lower()
    pos=()
    if any(k in name for k in ("click","drag","mouse","computer","pointer","cua")):
        action="point"
        if isinstance(args,dict):
            # Most x,y fields refer to a screenshot, DOM node or window. Only desktop
            # pixel coordinates with an explicit reference frame may target the screen.
            x,y=args.get("screen_x"),args.get("screen_y")
            if args.get("coordinate_space") in ("screen_pixels","desktop_pixels"):
                x,y=args.get("x"),args.get("y")
            if all(type(v) in (int,float) and -100000<v<100000 and math.isfinite(v) for v in (x,y)):
                pos=(round(x),round(y))
    elif any(k in name for k in ("patch","edit","write","replace","file_change","create_file")):
        action="edit"
    elif any(k in name for k in ("search","find","grep","glob","list","browse")):
        action="find"
    elif any(k in name for k in ("read","view","open_file")):
        action="read"
    elif any(k in name for k in ("exec","command","shell","bash","terminal")):
        action="run"
    else:
        action="tool"
    return (action,*pos)


class ToolStream:
    def __init__(self, name, report):
        self.name=name
        self.report=report
        self.previous=None
        self.final=b""

    def consume(self, line):
        try:
            obj=json.loads(line)
            if not isinstance(obj,dict): return
            event=obj.get("type")
            if self.name=="codex":
                if event not in ("item.started","item.completed"): return
                item=obj["item"]
                kind=item.get("type")
                if kind not in ("tool_call","command_execution","file_change","mcp_tool_call","web_search","computer_call","dynamic_tool_call"): return
                tool=item.get("tool") or kind
                args=item.get("arguments") or item.get("input") or item.get("action")
                key=item.get("id")
            elif self.name=="antigravity":
                if obj.get("event")=="result":
                    self.final=line
                    return
                if obj.get("event")!="step_update": return
                step=obj["step_update"]
                info=step.get("tool_info") or {}
                tool=step.get("tool_name") or info.get("name")
                args=info.get("parameters")
                key=step.get("step_index")
            else:
                if event=="final":
                    self.final=line
                    return
                if event!="tool_call": return
                tool=obj.get("tool")
                args=obj.get("input")
                key=obj.get("callId")
            if not tool: return
            action=_hint(tool,args)
            if key is not None and (key,action)==self.previous: return
            self.previous=(key,action)
            self.report(*action)
        except (ValueError,KeyError,TypeError,AttributeError,RecursionError,OverflowError):
            return

    def start(self, pipe):
        def drain():
            with pipe:
                for line in pipe:
                    try:
                        self.consume(line)
                    except Exception:
                        # A failed visualization must never block CLI output.
                        continue
        reader=threading.Thread(target=drain,daemon=True)
        reader.start()
        return reader

