"use strict";
const $=id=>document.getElementById(id), bridge=window.chrome.webview;
const emit=(action,data={})=>bridge.postMessage({action,...data});
const icon=name=>{const s=document.createElementNS("http://www.w3.org/2000/svg","svg");
  s.setAttribute("viewBox","0 0 24 24");s.setAttribute("aria-hidden","true");
  const use=document.createElementNS(s.namespaceURI,"use");use.setAttribute("href","#i-"+name);s.append(use);return s};
for(const item of document.querySelectorAll("[data-icon]")) item.append(icon(item.dataset.icon));
const node=(tag,text="",cl="")=>{const el=document.createElement(tag);el.className=cl;el.textContent=text;return el};
const mq=matchMedia("(prefers-color-scheme: dark)"), narrow=matchMedia("(max-width:960px)");
const labels={idle:"等待消息",pending:"准备中",running:"进行中",done:"已完成",partial:"部分完成",failed:"需要处理",stopped:"已停止"};
const themes={system:"跟随系统",light:"浅色",dark:"深色"};
let state=null,theme="system",choice="auto",route=null,seq=0,sending=false;
let records=[],allHistory=false,onlyFinal=false,postsCount=0,previousRev=0;
let timer=0,routeTimer=0,started=0,closedWide=false;
let catalog={options:{},selected:{},defaults:{},busy:[],warnings:{}},modelFor="",family="";
function feedback(text,warning=false){
  clearTimeout(timer);$("feedback").hidden=false;$("feedback").textContent=text;
  $("feedback").classList.toggle("warn",warning);
  timer=setTimeout(()=>$("feedback").hidden=true, warning?5000:2600);
}
function appearance(){
  const value=theme==="system"?(mq.matches?"dark":"light"):theme;
  document.documentElement.dataset.palette=value;bridge.postMessage(value);
  const next=({system:"light",light:"dark",dark:"system"})[theme];
  for (const id of ["theme","themeTop"]){
    const btn=$(id);btn.title="外观 · "+themes[theme]+"，切换至"+themes[next];
    btn.setAttribute("aria-label",btn.title);
    btn.onclick=()=>{theme=next;emit("theme",{theme});appearance();feedback("外观已切换为"+themes[theme])};
  }
}
mq.addEventListener("change",appearance);
function side(close,focus=false){
  if(close&&modelFor)closeModel(false);
  $("shell").classList.toggle("closed",close);
  $("rail").inert=close;
  document.querySelector("main").inert=narrow.matches&&!close;
  if(!narrow.matches) closedWide=close;
  if(focus)(close?$("expand"):$("collapse")).focus();
}
side(narrow.matches);
narrow.onchange=()=>side(narrow.matches||closedWide);
$("collapse").onclick=()=>side(true,true);$("expand").onclick=()=>side(false,true);
$("shell").onclick=e=>{if(e.target===$("shell")&&narrow.matches)side(true,true)};
function fromNav(){
  if(narrow.matches)side(true);
  allHistory=false;
}
$("folder").onclick=()=>emit("folder");
$("new").onclick=()=>{fromNav();emit("new")};
$("history").onclick=()=>{allHistory=!allHistory;historyView();emit("list")};
function historyView(){
  const list=$("historyList");
  $("pastTitle").textContent=allHistory?"全部讨论":"最近讨论";
  $("history").firstChild.textContent=allHistory?"收起":"全部";
  $("members").hidden=allHistory;
  list.replaceChildren();
  if(!records.length)list.append(node("p","尚无讨论记录"));
  for(const item of records.slice(0,allHistory?records.length:5)){
    const b=node("button","","entry");
    b.title=item.title;b.append(node("span",item.title),node("small",item.date+"   ·   "+item.rev+" 轮"));
    b.disabled=!!state?.active;
    if(item.id===state?.folder)b.setAttribute("aria-current","true");
    b.onclick=()=>{fromNav();emit("open",{id:item.id})};list.append(b);
  }
}
function modelName(key){
  const id=catalog.selected[key];
  return catalog.options[key]?.[id]||id||catalog.defaults[key]||"客户端默认";
}
function openModel(key){
  modelFor=key;family="";
  $("rail").classList.add("picking");$("modelPicker").hidden=false;
  $("modelAgent").textContent=state.speakers[key];
  $("families").hidden=key!=="antigravity";
  $("modelRefresh").hidden=key==="deepseek";
  showModels(true);
}
function closeModel(focus=true){
  const key=modelFor;modelFor="";
  $("modelPicker").hidden=true;$("rail").classList.remove("picking");
  if(focus)$("member-"+key)?.focus();
}
function modelNote(){
  const key=modelFor,id=catalog.selected[key],note=$("modelNote");
  const missing=id&&!catalog.options[key]?.[id];
  const problem=catalog.modelError||catalog.warnings[key]||(missing?"原模型已不在列表，请重新选择。":"");
  note.classList.toggle("problem",!!problem);
  note.textContent=catalog.busy.includes(key)?"正在刷新模型列表…":problem||
    (state.active?"本轮继续使用"+(state.modelTitles[key]||"原模型")+"。新选择从下一轮生效。":"选择会自动保存，仅用于 Unison。");
}
function showModels(enter=false){
  const key=modelFor,list=$("modelList");
  if(!key)return;
  const focus=list.contains(document.activeElement)?document.activeElement.dataset.model:null;
  $("modelRefresh").disabled=catalog.busy.includes(key);
  for(const b of $("families").children)b.setAttribute("aria-pressed",b.dataset.family===family);
  const names=Object.entries(catalog.options[key]||{});
  if(key==="antigravity"){
    const levels=["low","medium","high","xhigh"];
    const base=id=>id.replace(/-(?:low|medium|high|xhigh)$/,"");
    const groups=[...new Set(names.map(([id])=>base(id)))];
    const rank=id=>groups.indexOf(base(id))*8+levels.indexOf(id.split("-").pop());
    names.sort(([a],[b])=>rank(a)-rank(b));
  }
  if(key!=="deepseek")names.unshift(["",catalog.defaults[key]||"客户端默认"]);
  const current=catalog.selected[key]||(key==="deepseek"?"deepseek-flash":"");
  list.replaceChildren();
  let target,selected;
  for(const [id,label] of names){
    if(family&&!id.toLowerCase().startsWith(family))continue;
    const b=node("button","","modelOption");
    b.dataset.model=id;b.title=id||label;
    b.setAttribute("aria-pressed",id===current);
    b.append(node("span",label));
    if(id===current){b.append(icon("check"));selected=b}
    if(id===focus)target=b;
    b.onclick=()=>emit("choose_model",{name:key,model:id});
    list.append(b);
  }
  if(!list.childElementCount)list.append(node("p","没有可用模型，请刷新列表。"));
  modelNote();
  if(enter||focus!==null)(target||selected||$("modelBack")).focus();
  if(enter){list.scrollTop=0;selected?.scrollIntoView({block:"nearest"})}
}
$("modelBack").onclick=()=>closeModel();
$("modelRefresh").onclick=()=>emit("refresh_models",{name:modelFor});
for(const b of $("families").children)b.onclick=()=>{family=b.dataset.family;showModels();$("modelList").scrollTop=0};
function members(){
  const r=state;
  const focus=$("agents").contains(document.activeElement)?document.activeElement.id:"";
  $("agents").replaceChildren();
  for(const key of r.people){
    const box=node("button","","member"),label=r.flags[key];
    box.id="member-"+key;box.disabled=!catalog.options[key];
    box.title="切换 "+r.speakers[key]+" 的模型 · "+modelName(key);
    box.onclick=()=>openModel(key);
    const flag=node("small",label,label.endsWith("中")?"busy":label==="未返回"?"error":"");
    const pick=node("span","","modelName");
    const changed=r.active&&r.modelTitles[key]!==modelName(key);
    pick.append(node("span",(changed?"下轮 · ":"")+modelName(key)),icon("next"));
    box.append(icon(key),node("strong",r.speakers[key]),flag,pick);$("agents").append(box);
    if(r.tasks[key]){
      const detail=node("p",(r.lead===key?"协调人 · ":"")+r.tasks[key],"detail");
      detail.title=detail.textContent;$("agents").append(detail);
    }
  }
  if(focus)$(focus)?.focus({preventScroll:true});
  if(modelFor)modelNote();
}
function copy(text){
  const focused=document.activeElement;
  const t=node("textarea");t.value=text;t.style.position="fixed";t.style.top="-1000px";
  document.body.append(t);t.select();
  let ok=false;try{ok=document.execCommand("copy")}catch{}
  t.remove();if(focused)focused.focus({preventScroll:true});feedback(ok?"已复制到剪贴板":"请选中文字后按 Ctrl + C 复制",!ok);
}
function response(){
  return state.messages.filter(m=>m.rev===state.rev && state.people.includes(m.who) &&
    (state.mode==="chat"||m.kind==="汇总")).map(m=>state.mode==="chat"?state.speakers[m.who]+" · "+m.kind+"\n"+m.text:m.text).join("\n\n");
}
$("copy").onclick=()=>copy(response());
$("retry").onclick=()=>{onlyFinal=false;emit("retry")};
$("stop").onclick=()=>emit("stop");
$("final").onclick=()=>{onlyFinal=!onlyFinal;controls();render(true)};
const atEnd=()=>{const el=$("thread");return el.scrollHeight-el.scrollTop-el.clientHeight<48};
function latest(){$("thread").scrollTop=$("thread").scrollHeight;$("jump").hidden=true}
$("jump").onclick=latest;$("thread").onscroll=()=>{if(atEnd())$("jump").hidden=true};
// Treat all model text as data. Only code, strong and heading spans are formatted.
function rich(el,text){
  const sections=text.split(/\x60{3}/);
  sections.forEach((s,i)=>{
    if(i%2){el.append(node("pre",s.replace(/^[\w+.-]*\r?\n/,"").replace(/\r?\n$/,"")));return}
    for (const block of s.trim().split(/\r?\n\s*\r?\n|\r?\n(?=#{1,4} |> )/)){
      if(!block)continue;
      const heading=/^#{1,4} /.test(block),quote=/^> /.test(block);
      const dest=node(heading?"h3":quote?"blockquote":"p");
      const body=heading?block.replace(/^#+ /,""):quote?block.replace(/^> /gm,""):block;
      for(const p of body.split(/(\*\*[^*\n]+\*\*|\x60[^\n\x60]+\x60)/g)){
        if(/^\*\*[^*]+\*\*$/.test(p))dest.append(node("strong",p.slice(2,-2)));
        else if(/^\x60[^\x60]+\x60$/.test(p))dest.append(node("code",p.slice(1,-1)));
        else dest.append(document.createTextNode(p));
      }
      el.append(dest);
    }
  })
}
function render(reset=false){
  const r=state, list=$("posts"), thread=$("thread");
  if(!reset&&postsCount===r.messages.length)return;
  const stick=reset||atEnd();
  if(reset){postsCount=previousRev=0;list.replaceChildren();$("jump").hidden=true}
  let goal=null;
  for(const m of r.messages.slice(postsCount)){
    if(onlyFinal&&(m.rev!==r.rev||m.kind!=="汇总"))continue;
    if(m.rev!==previousRev){
      previousRev=m.rev;
      if(m.rev>1&&!onlyFinal)list.append(node("div","第 "+m.rev+" 轮","round"));
    }
    const article=node("article","","post "+m.who);
    article.dataset.kind=m.kind;
    if(m.who!=="system"){
      const meta=node("div","","author");
      if(m.who!=="user")meta.append(icon(m.who));
      meta.append(node("strong",r.speakers[m.who]),node("span",m.kind));
      if(m.modelTitle){
        const model=node("span",m.modelTitle);
        model.title="本轮指定模型 · "+(m.model||m.modelTitle);meta.append(model);
      }
      meta.append(node("time",m.time));
      const b=node("button","","copyOne");b.title="复制这条发言";b.setAttribute("aria-label",b.title);
      b.append(icon("copy"));b.onclick=()=>copy(m.text);meta.append(b);article.append(meta);
    }
    const body=node("div","","body");
    if(r.people.includes(m.who))rich(body,m.text);else body.textContent=m.text;
    article.append(body);list.append(article);
    if(m.rev===r.rev&&m.kind==="汇总")goal=article;
  }
  postsCount=r.messages.length;
  if(onlyFinal)thread.scrollTop=0;
  else if(stick&&goal)thread.scrollTop=Math.max(0,goal.offsetTop-list.offsetTop-12);
  else if(stick||r.messages.at(-1)?.who==="user")latest();
  else $("jump").hidden=false;
}
function meter(){
  if(!state)return;
  const r=state;
  let txt="聊天约 3 次调用，分工约 10 次";
  if(r.rev)txt="本轮 "+r.calls+" 次调用 · 共 "+r.total+" 次";
  if(r.active){
    const t=Math.max(0,Math.floor((Date.now()-started)/1000));
    txt=(r.aside?"随问 "+r.aside+" 回复中 · ":"")+txt+" · "+Math.floor(t/60)+":"+String(t%60).padStart(2,"0");
  }
  if($("input").value.trim()&&route){
    if(r.active)txt=route==="task"?"将停止本轮，按新要求重新分工":"三方单独回复，当前工作继续";
    else txt=route==="task"?"分工协作 · 通常调用 10 次":"三方各自回答 · 通常调用 3 次";
  }
  $("meter").textContent=txt;
}
function controls(){
  const r=state,empty=!r.messages.length;
  $("workarea").classList.toggle("empty",empty);
  $("thread").hidden=empty;
  $("hero").hidden=$("suggestions").hidden=!empty;
  $("title").textContent=empty?"讨论室":(r.mode==="chat"?"聊天":"任务")+" · 第 "+r.rev+" 轮";
  $("status").textContent=r.aside?"随问中":labels[r.state];
  $("stop").hidden=!r.active;
  $("new").disabled=r.active;
  for(const item of document.querySelectorAll(".entry"))item.disabled=r.active;
  $("retry").hidden=empty||r.active;
  $("retryLabel").textContent=r.mode==="chat"?"重新回答":"重新讨论";
  $("copy").hidden=!response();
  $("copyLabel").textContent=r.mode==="chat"?"复制回复":"复制汇总";
  $("final").hidden=r.mode!=="task"||!response();
  $("final").textContent=onlyFinal?"全部发言":"只看汇总";
  $("final").setAttribute("aria-pressed",String(onlyFinal));
  $("input").placeholder=r.active?"随时提问，或补充新的任务要求…":empty?"输入问题或任务…":"继续对话，或提出新任务…";
  const steps=$("steps");steps.hidden=r.mode!=="task"||empty;steps.replaceChildren();
  if(!steps.hidden)r.phases.forEach((p,i)=>{
    if(i)steps.append(node("i"));
    const s=node("span");
    if(i<r.phase||response())s.append(icon("check"));else s.append(String(i+1));
    s.append(p);if(i===r.phase)s.setAttribute("aria-current","true");steps.append(s);
  });
  meter();members();buttonState();
}
function buttonState(){
  const v=$("input").value.trim();
  $("send").disabled=!v||sending||!state||!route;
  $("sendLabel").textContent=(!route||!v)?"发送":route==="task"?(state.active?"重启分工":"分工执行"):(state.active?"随问":"一起聊天");
  meter();
}
function preview(){
  const box=$("input"), text=box.value;
  box.style.height="auto";box.style.height=Math.min(144,Math.max(64,box.scrollHeight))+"px";
  clearTimeout(routeTimer);seq++;
  route=text.trim()&&choice!=="auto"?choice:null;
  if(choice==="auto"&&text.trim())routeTimer=setTimeout(()=>emit("route",{text,choice,seq}),75);
  buttonState();
}
function select(mode){
  choice=mode;
  for(const b of document.querySelectorAll("[data-mode]")){
    b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
    b.firstElementChild.replaceChildren(icon(b.dataset.mode===mode?"check":b.firstElementChild.dataset.icon));
  }
  preview();
}
for(const b of document.querySelectorAll("[data-mode]"))b.onclick=()=>{select(b.dataset.mode);$("input").focus()};
for(const b of document.querySelectorAll("[data-example]"))b.onclick=()=>{
  const box=$("input");box.value+=(box.value?"\n":"")+b.dataset.example;preview();box.focus()
};
function submit(){
  const box=$("input");
  if(sending||!state||!box.value.trim())return;
  sending=true;box.readOnly=true;buttonState();
  emit("send",{text:box.value,choice});
}
$("input").oninput=preview;$("send").onclick=submit;
document.addEventListener("keydown",e=>{
  if(e.isComposing)return;
  if(e.key==="Escape"){
    if(modelFor)closeModel();
    else if(narrow.matches&&!$("shell").classList.contains("closed"))side(true,true);
    else if(state?.active)emit("stop");
  }else if(e.ctrlKey&&e.key==="Enter"){e.preventDefault();submit()}
  else if(e.ctrlKey&&e.key.toLowerCase()==="n"){e.preventDefault();if(!state?.active)$("new").click()}
});
bridge.addEventListener("message",e=>{
  const v=e.data;
  if(v.type==="route"){
    if(v.seq===seq){route=v.mode;buttonState()}return;
  }
  if(v.type==="history"){records=v.items;historyView();return}
  if(v.type==="models"){
    catalog=v;members();
    if(v.chosen){
      if(modelFor===v.chosen)closeModel();
      feedback(state.speakers[v.chosen]+" · "+modelName(v.chosen)+(state.active?"，下轮生效":""));
    }else showModels();
    return;
  }
  if(v.type==="error"){sending=false;$("input").readOnly=false;buttonState();feedback(v.message,true);return}
  if(v.type!=="state")return;
  const old=state;
  const reset=v.reset||v.accepted||old?.rev!==v.rev;
  state=v;started=Date.now()-v.elapsed*1000;
  if(v.theme){theme=v.theme;appearance()}
  if(reset){
    onlyFinal=false;
    if(v.reset||v.accepted){
      $("input").value="";$("input").readOnly=false;sending=false;select("auto");
    }
    $("feedback").hidden=true;
  }
  controls();render(reset);
  if(v.accepted||v.reset)$("input").focus({preventScroll:true});
});
setInterval(meter,1000);
select("auto");
emit("ready");

