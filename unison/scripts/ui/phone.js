for(const [cn,tw,en] of [
  ["来自手机","來自手機","From phone"],
  ["手机遥控","手機遙控","Phone remote"],["语音输入","語音輸入","Dictate"],["结束听写","結束聽寫","Finish dictation"],
  ["正在听写，点麦克风结束","正在聽寫，點麥克風結束","Listening · Tap to finish"],
  ["没有听清，请再试一次。","沒有聽清，請再試一次。","No speech detected. Try again."],
  ["输入内容过长。","輸入內容過長。","Your draft is too long."],
  ["请先安装 Windows 语音识别语言包。","請先安裝 Windows 語音辨識語言套件。","Install a Windows speech recognition language first."],
  ["无法听写，请检查麦克风和 Windows 语音设置。","無法聽寫，請檢查麥克風及 Windows 語音設定。","Check your microphone and Windows speech settings."],
  ["只共享当前讨论，可查看回复、发消息和停止任务。消息在两端加密。请保持电脑联网和唤醒。","只分享目前討論，可查看回覆、傳送訊息和停止任務。訊息在兩端加密。請保持電腦連線和喚醒。","Read replies, send messages and stop tasks in this discussion. Messages are encrypted between devices. Keep this computer awake and online."],
  ["连接线路","連線方式","Connection"],
  ["仅局域网","僅區域網路","Local network only"],
  ["局域网优先，允许跨网 P2P","區域網路優先，允許跨網路 P2P","Prefer local, allow internet P2P"],
  ["请连接同一个 Wi-Fi。此模式不会联系外部配对服务。","請連接同一個 Wi-Fi。此模式不會聯絡外部配對服務。","Use the same Wi-Fi. No external pairing services."],
  ["首次配对需同一 Wi-Fi。绑定后监听 TCP 48638，手机填家庭公网 IP。无第三方服务，不自动配置路由器。","首次配對需相同 Wi-Fi。綁定後監聽 TCP 48638，手機填家用公網 IP。無第三方服務，不會自動設定路由器。","Pair over Wi-Fi first. After pairing, TCP 48638 listens for direct connections. Enter your home public IP on the phone. No external service or router changes."],
  ["移除设备","移除裝置","Forget device"],["已绑定手机","已綁定手機","Paired phone"],
  ["手机直连默认关闭。","手機直連預設關閉。","Phone access is off by default."],
  ["使用 Unison 安卓 2.2 扫码，5 分钟内有效。请勿分享。","使用 Unison Android 2.2 掃碼，5 分鐘內有效。請勿分享。","Scan in Unison for Android 2.2 within 5 minutes. Keep this code private."],
  ["等待已绑定的手机连接。","等待已綁定的手機連線。","Waiting for the paired phone."],
  ["局域网已直连","區域網路已直連","Connected locally"],
  ["IP 已直连","IP 已直連","Connected over IP"],
  ["手机填写公网 IP","手機填寫公網 IP","Enter public IP on phone"],
  ["请先在局域网配对","請先在區域網路配對","Pair locally first"],
  ["跨网端口不可用","跨網路連接埠無法使用","Direct IP port unavailable"],
  ["需家庭公网 IPv4 和端口映射","需家用公網 IPv4 和連接埠映射","Requires public IPv4 and port forwarding"],
  ["局域网端口不可用，请检查是否已打开其他 Unison 窗口。","區域網路連接埠不可用，請檢查是否已開啟其他 Unison 視窗。","Local port unavailable. Check for another Unison window."],
  ["没有找到局域网地址，请检查 Wi-Fi 或有线网络。","找不到區域網路位址，請檢查 Wi-Fi 或有線網路。","No local network address. Check Wi-Fi or Ethernet."],
  ["设备记录无法保存或移除，请检查本机权限。","裝置記錄無法儲存或移除，請檢查本機權限。","Cannot update the paired device. Check local permissions."],
  ["移除后需要重新扫码。再次点击确认移除。","移除後需要重新掃碼。再次點選確認移除。","Click again to forget this device. Pairing will be required."],
  ["允许手机任务修改所选工作区","允許手機任務修改所選工作區","Allow edits in the selected workspace"],
  ["断开连接","中斷連線","Disconnect"],["开启远程连接","開啟遠端連線","Start remote access"],["确认配对","確認配對","Approve pairing"],
  ["未选择工作区，仅允许讨论。","未選擇工作區，僅允許討論。","No workspace selected. Discussion only."],
  ["请核对手机上的六位代码。仅在两端一致时确认。","請核對手機上的六位代碼。僅在兩端一致時確認。","Approve only if the six characters match your phone."],
  ["已确认，等待手机连接…","已確認，等待手機連線…","Approved. Waiting for your phone…"],
  ["远程连接失败，请检查网络后重试。","遠端連線失敗，請檢查網路後重試。","Connection failed. Check your network and try again."],
  ["连接已过期，请重新配对。","連線已過期，請重新配對。","Session expired. Pair again."],
]){translations.en[cn]=en;translations["zh-TW"][cn]=tw}
let listening=false,voiceLang="",mobileState={status:"off"},forget=false;
function voiceUI(on){
  listening=on;
  const mic=$("voice");
  mic.setAttribute("aria-pressed",String(on));
  mic.title=tr(on?"结束听写":"语音输入");
  mic.setAttribute("aria-label",mic.title);
  mic.replaceChildren(icon(on?"stop":"mic"));
  buttonState();
}
function cancelVoice(){
  if(!listening)return;
  bridge.postMessage("voice:cancel");
  voiceUI(false);
}
$("voice").onclick=()=>{
  if(listening){bridge.postMessage("voice:stop");return}
  voiceLang="";
  voiceUI(true);
  bridge.postMessage("voice:"+(locale==="en"?"en-US":locale));
};
function voiceMessage(v){
  if(!listening)return;
  if(v.status==="listening"){voiceLang=v.text;meter();return}
  voiceUI(false);
  if(v.status==="result"){
    const box=$("input"),end=box.selectionEnd;
    const text=(end&&locale==="en"?" ":"")+v.text;
    if(box.value.length+text.length>box.maxLength){feedback(tr("输入内容过长。"),true);return}
    box.setRangeText(text,end,end,"end");preview();box.focus();
  }else feedback(tr(v.status==="empty"?"没有听清，请再试一次。":v.status==="missing"?"请先安装 Windows 语音识别语言包。":"无法听写，请检查麦克风和 Windows 语音设置。"),true);
}
function drawQR(rows){
  const canvas=$("mobileQR"),n=rows.length;
  canvas.width=canvas.height=(n+8)*8;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="black";
  rows.forEach((row,y)=>Array.from(row,(bit,x)=>{if(bit==="1")ctx.fillRect((x+4)*8,(y+4)*8,8,8)}));
}
let forgetTimer;
function drawMobile(){
  const m=mobileState,s=m.status;
  const off=["off","expired","error"].includes(s),pair=s==="pairing";
  const label={
    off:"手机直连默认关闭。",pairing:"使用 Unison 安卓 2.2 扫码，5 分钟内有效。请勿分享。",
    pending:"请核对手机上的六位代码。仅在两端一致时确认。",
    approved:"已确认，等待手机连接…",waiting:"等待已绑定的手机连接。",
    connected:m.path==="ip"?"IP 已直连":"局域网已直连",
    error:m.detail==="network"?"没有找到局域网地址，请检查 Wi-Fi 或有线网络。":m.detail==="busy"?"局域网端口不可用，请检查是否已打开其他 Unison 窗口。":"远程连接失败，请检查网络后重试。",
    expired:"连接已过期，请重新配对。"
  };
  const sel=$("mobileRoute");
  sel.options[0].textContent=tr("仅局域网");
  sel.options[1].textContent=tr("局域网优先，允许跨网 P2P");
  $("mobileRouteInfo").textContent=tr(sel.value==="lan"?"请连接同一个 Wi-Fi。此模式不会联系外部配对服务。":"首次配对需同一 Wi-Fi。绑定后监听 TCP 48638，手机填家庭公网 IP。无第三方服务，不自动配置路由器。");
  $("mobileStatus").textContent=tr(m.detail==="storage"?"设备记录无法保存或移除，请检查本机权限。":label[s]);
  $("mobileOpen").classList.toggle("linked",!off);
  $("mobileOpen").title=tr("手机遥控")+" · "+tr(label[s]);
  $("mobileSetup").hidden=$("mobileStart").hidden=!off;
  $("mobileWrite").disabled=!workspace||browsing;
  if(!workspace||browsing)$("mobileWrite").checked=false;
  $("mobilePath").textContent=workspace||tr("未选择工作区，仅允许讨论。");
  $("mobileEnd").hidden=off;
  $("mobileAllow").hidden=s!=="pending";
  $("mobileCode").hidden=!["pending","approved"].includes(s);
  $("mobileCode").textContent=m.code||"";
  $("mobileScope").hidden=off;
  $("mobileScope").textContent=(m.write?tr("工作区内工作")+" · "+workspace:tr("仅讨论"))+(m.ip?" · "+m.ip:"");
  $("mobileQR").hidden=!pair;
  if(pair)drawQR(m.qr);else $("mobileQR").width=0;
  $("deviceLabel").hidden=$("mobileForget").hidden=!m.trusted;
  $("deviceLabel").textContent=forget?tr("移除后需要重新扫码。再次点击确认移除。"):tr("已绑定手机")+" · "+m.trusted;
  const info=$("directStatus");
  info.hidden=off||m.route!=="p2p";
  info.textContent=pair||s==="pending"||s==="approved"?tr("请先在局域网配对"):
    !m.external?.length?tr("跨网端口不可用"):
    "TCP 48638 · "+(m.v6?tr("手机填写公网 IP")+" "+m.v6:tr("需家庭公网 IPv4 和端口映射"));
}
$("mobileOpen").onclick=()=>{cancelVoice();forget=false;drawMobile();$("mobile").showModal()};
$("mobileHide").onclick=()=>$("mobile").close();
$("mobileRoute").onchange=drawMobile;
$("mobileStart").onclick=()=>{
  $("mobileStart").disabled=true;
  emit("mobile_start",{write:$("mobileWrite").checked,workspace,route:$("mobileRoute").value});
};
$("mobileEnd").onclick=()=>emit("mobile_close");
$("mobileAllow").onclick=()=>emit("mobile_allow");
$("mobileForget").onclick=()=>{
  clearTimeout(forgetTimer);
  if(forget){forget=false;emit("mobile_forget");return}
  forget=true;drawMobile();
  forgetTimer=setTimeout(()=>{forget=false;drawMobile()},4500);
};
function mobileMessage(v){
  if(["off","expired","error"].includes(v.status)){
    $("mobileWrite").checked=false;$("mobileRoute").value="lan";
  }
  $("mobileStart").disabled=false;
  mobileState=v;drawMobile();
  if(v.status==="pending"&&!$("mobile").open&&!pendingRun){
    cancelVoice();$("mobile").showModal();
  }
}
