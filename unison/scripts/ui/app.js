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
let records=[],allHistory=false,archiveView=false,onlyFinal=false,postsCount=0,previousRev=0;
let archiveTimer=0;
let timer=0,routeTimer=0,started=0,closedWide=false;
let catalog={options:{},selected:{},defaults:{},busy:[],warnings:{}},modelFor="",family="";
let initialized=false;
const translations={"zh-TW": {"讨论导航": "討論導航", "收起侧栏": "收起側欄", "展开侧栏": "展開側欄", "新建讨论": "新建討論", "协作成员与模型": "協作成員與模型", "选择模型": "選擇模型", "返回协作成员": "返回協作成員", "刷新模型列表": "刷新模型列表", "筛选模型系列": "篩選模型系列", "全部": "全部", "可选模型": "可選模型", "最近讨论": "最近討論", "全部讨论": "全部討論", "收起": "收起", "尚无讨论记录": "尚無討論記錄", "打开记录目录": "打開記錄目錄", "切换外观": "切換外觀", "讨论室": "討論室", "准备就绪": "準備就緒", "重新讨论": "重新討論", "只看汇总": "只看匯總", "复制汇总": "復制匯總", "讨论记录": "討論記錄", "今天想一起做点什么？": "今天想一起做點什么？", "和三位助手聊聊想法，或交给他们一项任务。": "和三位助手聊聊想法，或交給他們一項任務。", "输入问题或任务…": "輸入問題或任務…", "输入消息": "輸入消息", "选择本条消息的处理方式": "選擇本條消息的處理方式", "自动判断": "自動判斷", "一起聊天": "一起聊天", "分工执行": "分工執行", "停止": "停止", "发送": "發送", "Ctrl + Enter 发送": "Ctrl + Enter 發送", "自动判断消息类型": "自動判斷消息類型", "你们觉得，未来的工作方式会有什么变化？": "你們覺得，未來的工作方式會有什么變化？", "为记账应用设计首页，梳理核心流程和验收用例": "為記賬應用設計首頁，梳理核心流程和驗收用例", "为一个记账应用设计首页，给出布局、核心流程和验收用例。": "為一個記賬應用設計首頁，給出布局、核心流程和驗收用例。", "消息由三方在线服务处理，会使用各自账号的额度。请勿发送敏感信息。": "消息由三方在線服務處理，會使用各自賬號的額度。請勿發送敏感信息。", "查看最新发言 ↓": "查看最新發言 ↓", "等待消息": "等待消息", "准备中": "準備中", "进行中": "進行中", "已完成": "已完成", "部分完成": "部分完成", "需要处理": "需要處理", "已停止": "已停止", "跟随系统": "跟隨系統", "浅色": "淺色", "深色": "深色", "外观 · ": "外觀 · ", "，切换至": "，切換至", "外观已切换为": "外觀已切換為", " 轮": " 輪", "客户端默认": "用戶端預設", "原模型已不在列表，请重新选择。": "原模型已不在列表，請重新選擇。", "正在刷新模型列表…": "正在刷新模型列表…", "本轮继续使用": "本輪繼續使用", "原模型": "原模型", "。新选择从下一轮生效。": "。新選擇從下一輪生效。", "选择会自动保存，仅用于 Unison。": "選擇會自動保存，僅用于 Unison。", "没有可用模型，请刷新列表。": "沒有可用模型，請刷新列表。", "切换 ": "切換 ", " 的模型 · ": " 的模型 · ", "下轮 · ": "下輪 · ", "协调人 · ": "協調人 · ", "已复制到剪贴板": "已復制到剪貼板", "请选中文字后按 Ctrl + C 复制": "請選中文字后按 Ctrl + C 復制", "本轮指定模型 · ": "本輪指定模型 · ", "复制这条发言": "復制這條發言", "聊天约 3 次调用，分工约 10 次": "聊天約 3 次調用，分工約 10 次", "本轮 ": "本輪 ", " 次调用 · 共 ": " 次調用 · 共 ", " 次": " 次", "随问 ": "隨問 ", " 回复中 · ": " 回復中 · ", "将停止本轮，按新要求重新分工": "將停止本輪，按新要求重新分工", "三方单独回复，当前工作继续": "三方單獨回復，當前工作繼續", "分工协作 · 通常调用 10 次": "分工協作 · 通常調用 10 次", "三方各自回答 · 通常调用 3 次": "三方各自回答 · 通常調用 3 次", "聊天": "聊天", "任务": "任務", "随问中": "隨問中", "重新回答": "重新回答", "复制回复": "復制回復", "全部发言": "全部發言", "随时提问，或补充新的任务要求…": "隨時提問，或補充新的任務要求…", "继续对话，或提出新任务…": "繼續對話，或提出新任務…", "重启分工": "重啟分工", "随问": "隨問", "，下轮生效": "，下輪生效", "待命": "待命", "已发言": "已發言", "未返回": "未返回", "等待": "等待", "回复中": "回復中", "提议中": "提議中", "协调中": "協調中", "执行中": "執行中", "评审中": "評審中", "汇总中": "匯總中", "认领任务": "認領任務", "协调分工": "協調分工", "并行执行": "并行執行", "交叉评审": "交叉評審", "汇总交付": "匯總交付", "你": "你", "系统": "系統", "插话": "插話", "回复": "回復", "提议": "提議", "分工": "分工", "成果": "成果", "评审": "評審", "汇总": "匯總", "随答 ": "隨答 ", "刷新失败，保留上次列表。": "刷新失敗，保留上次列表。", "未取得列表，请检查登录后刷新。": "未取得列表，請檢查登錄后刷新。", "无法保存该选择，请刷新列表后重试。": "無法保存該選擇，請刷新列表后重試。", "语言": "語言", "额度": "額度", "刷新额度": "刷新額度", "返回": "返回", "剩余额度": "剩余額度", "今日调用": "今日呼叫", "每日提醒": "每日提醒", "登录客户端查看余额": "登錄客戶端查看余額", "暂无数据，请检查登录": "暫無數據，請檢查登錄", "读取中…": "讀取中…", "本地时间": "本地時間", "重置": "重置", "即将刷新": "即將刷新", "每 5 分钟刷新。每日提醒只统计本机讨论室调用，含重试，午夜归零。0 表示关闭，不会中断任务。": "每 5 分鐘刷新。每日提醒只統計本機討論室調用，含重試，午夜歸零。0 表示關閉，不會中斷任務。", "保存提醒": "保存提醒", "提醒已保存": "提醒已保存", "请输入 0 到 99999 的整数": "請輸入 0 到 99999 的整數", "已达到每日提醒值": "已達到每日提醒值", "额度不足": "額度不足", "本轮语言保持不变，下轮使用新语言。": "本輪語言保持不變，下輪使用新語言。", "周": "週", "5 小时": "5 小時", "分钟": "分鐘", "更新于": "更新于", "服务额度或调用频率受限，请检查相应账号。": "服務額度或調用頻率受限，請檢查相應賬號。", "客户端等待超时。": "客戶端等待超時。", "网络连接失败或服务暂不可用。": "網絡連接失敗或服務暫不可用。", "本轮已完成。可以继续追问或提出修改。": "本輪已完成。可以繼續追問或提出修改。", "有成员未完成部分环节，已根据现有成果汇总。": "有成員未完成部分環節，已根據現有成果匯總。", "按已有要求重新讨论。": "按已有要求重新討論。", "重新回复上一条消息。": "重新回復上一條消息。", "已停止。可以补充要求后重开，或点击重新讨论。": "已停止。可以補充要求后重開，或點擊重新討論。", "已中断上一轮。旧回复仅供参考，迟到的结果将被丢弃。": "已中斷上一輪。舊回復僅供參考，遲到的結果將被丟棄。", "票数相同，按本轮议题确定顺序。": "票數相同，按本輪議題確定順序。", "根据成员推荐，": "根據成員推薦，", "请 ": "請 ", " 协调分工。": " 協調分工。", " 的回复格式需要调整，正在请求简体中文版本。": " 的回復格式需要調整，正在請求簡體中文版本。", "本次协调未成功，正在检查候补成员。": "本次協調未成功，正在檢查候補成員。", "本次无人成功回复，请检查客户端。": "本次無人成功回復，請檢查客戶端。", "少于两位成员成功回应，无法协商分工。请检查上面的提示后重试。": "少于兩位成員成功回應，無法協商分工。請檢查上面的提示后重試。", "未能形成有效分工。可补充要求后再试。": "未能形成有效分工。可補充要求后再試。", "本轮未收到可汇总的成果。请检查上面的提示。": "本輪未收到可匯總的成果。請檢查上面的提示。", "汇总失败，已收到的各方成果仍可查看。": "匯總失敗，已收到的各方成果仍可查看。", "所选模型不可用。请刷新模型列表，或选择其他模型。": "所選模型不可用。請刷新模型列表，或選擇其他模型。", "请在 DeepSeek Harness 桌面版登录后重试。": "請在 DeepSeek Harness 桌面版登錄后重試。", "请在本机使用 agy.exe login 完成登录后重试。": "請在本機使用 agy.exe login 完成登錄后重試。", "请在本机登录 Codex 后重试。": "請在本機登錄 Codex 后重試。", "请检查输入内容和本地记录。每场讨论最多输入 36000 字。": "請檢查輸入內容和本地記錄。每場討論最多輸入 36000 字。", "无法访问本地记录，请检查目录权限和磁盘空间。": "無法訪問本地記錄，請檢查目錄權限和磁盤空間。", "没有收到简体中文回复。": "沒有收到簡體中文回復。", "两次返回均不符合中文或分工格式要求。": "兩次返回均不符合中文或分工格式要求。", "调用异常，请检查客户端。": "調用異常，請檢查客戶端。", "软件": "軟體", "思考强度": "思考強度", "应用选择": "套用選擇", "运行设置": "執行設定", "选择工作区": "選擇工作區", "权限": "權限", "仅讨论": "僅討論", "工作区内工作": "工作區內工作", "完全接管": "完全接管", "GPT 速度": "GPT 速度", "GPT · 默认": "GPT · 預設", "GPT · 标准": "GPT · 標準", "GPT · 快速": "GPT · 快速", "DeepSeek 团队": "DeepSeek 團隊", "执行时允许 DeepSeek 使用智能体团队，可能增加用量": "執行時允許 DeepSeek 使用智能體團隊，可能增加用量", "允许本轮完全接管？": "允許本輪完全接管？", "三位助手可在当前用户权限下执行命令，读写工作区外的文件，操作不会逐个确认。只对可信项目和任务使用。": "三位助手可在目前使用者權限下執行命令、讀寫工作區外的檔案，操作不會逐一確認。僅用於可信任的專案和任務。", "取消": "取消", "仅本轮允许": "僅本輪允許", "默认": "預設", "关闭": "關閉", "最低": "最低", "低": "低", "中": "中", "高": "高", "超高": "超高", "最大": "最大", "极致": "極致", "持续": "持續", "仅在 Unison 中使用。": "僅在 Unison 中使用。", "可操作工作区外文件，执行前确认。": "可操作工作區外檔案，執行前確認。", "仅执行阶段允许写入项目。": "僅執行階段允許寫入專案。", "请重新选择工作区并确认权限。": "請重新選擇工作區並確認權限。", "团队已关闭": "團隊已關閉", "已更新 GPT 速度": "已更新 GPT 速度", "快速模式会增加额度消耗": "快速模式會增加額度消耗"}, "en": {"讨论导航": "Navigation", "收起侧栏": "Hide sidebar", "展开侧栏": "Show sidebar", "新建讨论": "New discussion", "协作成员与模型": "Team and models", "选择模型": "Choose model", "返回协作成员": "Back to team", "刷新模型列表": "Refresh models", "筛选模型系列": "Filter models", "全部": "All", "可选模型": "Available models", "最近讨论": "Recent", "全部讨论": "History", "收起": "Less", "尚无讨论记录": "No discussions yet", "打开记录目录": "Open records folder", "切换外观": "Change theme", "讨论室": "Workspace", "准备就绪": "Ready", "重新讨论": "Retry", "只看汇总": "Summary", "复制汇总": "Copy", "讨论记录": "Discussion", "今天想一起做点什么？": "What shall we work on?", "和三位助手聊聊想法，或交给他们一项任务。": "Talk through an idea or give the team a task.", "输入问题或任务…": "Ask a question or describe a task…", "输入消息": "Message", "选择本条消息的处理方式": "Message mode", "自动判断": "Auto", "一起聊天": "Chat", "分工执行": "Task", "停止": "Stop", "发送": "Send", "Ctrl + Enter 发送": "Ctrl + Enter to send", "自动判断消息类型": "Detect mode", "你们觉得，未来的工作方式会有什么变化？": "How do you think work will change in the future?", "为记账应用设计首页，梳理核心流程和验收用例": "Design the home screen and test cases for a budgeting app", "为一个记账应用设计首页，给出布局、核心流程和验收用例。": "Design a budgeting app home screen, user flows and acceptance tests.", "消息由三方在线服务处理，会使用各自账号的额度。请勿发送敏感信息。": "Messages use all three online services and count toward their quotas. Avoid sensitive information.", "查看最新发言 ↓": "Latest ↓", "等待消息": "Ready", "准备中": "Starting", "进行中": "Working", "已完成": "Done", "部分完成": "Partial", "需要处理": "Check errors", "已停止": "Stopped", "跟随系统": "System", "浅色": "Light", "深色": "Dark", "外观 · ": "Theme · ", "，切换至": " → ", "外观已切换为": "Theme · ", " 轮": " rounds", "客户端默认": "Client default", "原模型已不在列表，请重新选择。": "Model no longer listed. Choose another.", "正在刷新模型列表…": "Refreshing models…", "本轮继续使用": "This round uses ", "原模型": "the previous model", "。新选择从下一轮生效。": ". Changes apply next round.", "选择会自动保存，仅用于 Unison。": "Saved automatically for Unison only.", "没有可用模型，请刷新列表。": "No models found. Refresh the list.", "切换 ": "Change ", " 的模型 · ": " model · ", "下轮 · ": "Next · ", "协调人 · ": "Lead · ", "已复制到剪贴板": "Copied", "请选中文字后按 Ctrl + C 复制": "Select text and press Ctrl + C.", "本轮指定模型 · ": "Selected model · ", "复制这条发言": "Copy message", "聊天约 3 次调用，分工约 10 次": "About 3 calls per chat or 10 per task", "本轮 ": "This round · ", " 次调用 · 共 ": " calls · Total ", " 次": " calls", "随问 ": "Follow-up ", " 回复中 · ": " · Replying · ", "将停止本轮，按新要求重新分工": "Restart with the updated task", "三方单独回复，当前工作继续": "Everyone replies while work continues", "分工协作 · 通常调用 10 次": "Team task · About 10 calls", "三方各自回答 · 通常调用 3 次": "Three replies · About 3 calls", "聊天": "Chat", "任务": "Task", "随问中": "Follow-up", "重新回答": "Retry", "复制回复": "Copy", "全部发言": "All posts", "随时提问，或补充新的任务要求…": "Ask a follow-up or revise the task…", "继续对话，或提出新任务…": "Continue the discussion or start another task…", "重启分工": "Restart", "随问": "Ask", "，下轮生效": " · Next round", "待命": "Ready", "已发言": "Done", "未返回": "Failed", "等待": "Idle", "回复中": "Reply", "提议中": "Pitch", "协调中": "Plan", "执行中": "Work", "评审中": "Check", "汇总中": "Wrap", "认领任务": "Propose", "协调分工": "Assign", "并行执行": "Work", "交叉评审": "Review", "汇总交付": "Deliver", "你": "You", "系统": "System", "插话": "Revision", "回复": "Reply", "提议": "Proposal", "分工": "Plan", "成果": "Work", "评审": "Review", "汇总": "Summary", "随答 ": "Reply ", "刷新失败，保留上次列表。": "Refresh failed. Showing previous list.", "未取得列表，请检查登录后刷新。": "Check sign-in and refresh.", "无法保存该选择，请刷新列表后重试。": "Could not save. Refresh and retry.", "语言": "Language", "额度": "Usage", "刷新额度": "Refresh quotas", "返回": "Back", "剩余额度": "Quota left", "今日调用": "Calls today", "每日提醒": "Daily alert", "登录客户端查看余额": "Check the app for your balance", "暂无数据，请检查登录": "Unavailable. Check sign-in.", "读取中…": "Checking…", "本地时间": "Local time", "重置": "Resets", "即将刷新": "Refresh due", "每 5 分钟刷新。每日提醒只统计本机讨论室调用，含重试，午夜归零。0 表示关闭，不会中断任务。": "Updates every 5 min. Daily alerts count local discussion calls including retries. Resets at midnight. Set 0 to disable. Tasks continue.", "保存提醒": "Save alerts", "提醒已保存": "Alerts saved", "请输入 0 到 99999 的整数": "Enter an integer from 0 to 99999", "已达到每日提醒值": "Daily alert reached", "额度不足": "Low quota", "本轮语言保持不变，下轮使用新语言。": "Reply language changes next round.", "周": "Week", "5 小时": "5 hours", "分钟": "min", "更新于": "Updated", "服务额度或调用频率受限，请检查相应账号。": "Quota or rate limit reached. Check your account.", "客户端等待超时。": "Client timed out.", "网络连接失败或服务暂不可用。": "Network or service unavailable.", "本轮已完成。可以继续追问或提出修改。": "Round complete. Ask a follow-up or request changes.", "有成员未完成部分环节，已根据现有成果汇总。": "Some steps failed. Summary uses available work.", "按已有要求重新讨论。": "Retrying the task.", "重新回复上一条消息。": "Retrying the last message.", "已停止。可以补充要求后重开，或点击重新讨论。": "Stopped. Revise the task or retry.", "已中断上一轮。旧回复仅供参考，迟到的结果将被丢弃。": "Previous round interrupted. Late replies will be ignored.", "票数相同，按本轮议题确定顺序。": "Tied vote. Topic used to break the tie. ", "根据成员推荐，": "Team vote · ", "请 ": "Lead · ", " 协调分工。": "", " 的回复格式需要调整，正在请求简体中文版本。": " · Retrying the response format.", "本次协调未成功，正在检查候补成员。": "Trying another coordinator.", "本次无人成功回复，请检查客户端。": "No replies. Check the clients.", "少于两位成员成功回应，无法协商分工。请检查上面的提示后重试。": "At least two proposals are required. Check errors and retry.", "未能形成有效分工。可补充要求后再试。": "No valid plan. Revise your task and retry.", "本轮未收到可汇总的成果。请检查上面的提示。": "No results to summarize. Check errors.", "汇总失败，已收到的各方成果仍可查看。": "Summary failed. Individual results are still available.", "所选模型不可用。请刷新模型列表，或选择其他模型。": "Model unavailable. Refresh or choose another.", "请在 DeepSeek Harness 桌面版登录后重试。": "Sign in to DeepSeek Harness and retry.", "请在本机使用 agy.exe login 完成登录后重试。": "Run agy.exe login and retry.", "请在本机登录 Codex 后重试。": "Sign in to Codex and retry.", "请检查输入内容和本地记录。每场讨论最多输入 36000 字。": "Check input and records. Limit 36,000 characters per discussion.", "无法访问本地记录，请检查目录权限和磁盘空间。": "Check disk space and local file access.", "没有收到简体中文回复。": "No reply in the requested language.", "两次返回均不符合中文或分工格式要求。": "Invalid response format after two attempts.", "调用异常，请检查客户端。": "Call failed. Check the client.", "思考强度": "Reasoning", "应用选择": "Apply", "运行设置": "Run settings", "选择工作区": "Workspace", "权限": "Permissions", "仅讨论": "Discuss only", "工作区内工作": "Workspace write", "完全接管": "Full access", "GPT 速度": "GPT speed", "GPT · 默认": "GPT · Default", "GPT · 标准": "GPT · Standard", "GPT · 快速": "GPT · Fast", "DeepSeek 团队": "DeepSeek team", "执行时允许 DeepSeek 使用智能体团队，可能增加用量": "DeepSeek may use teammates during execution. This can increase usage.", "允许本轮完全接管？": "Allow full access for this round?", "三位助手可在当前用户权限下执行命令，读写工作区外的文件，操作不会逐个确认。只对可信项目和任务使用。": "All three assistants can run commands and change files outside the workspace as your user without individual approvals. Use only for trusted tasks and folders.", "取消": "Cancel", "仅本轮允许": "Allow once", "默认": "Default", "关闭": "Off", "最低": "Minimal", "低": "Low", "中": "Medium", "高": "High", "超高": "Extra high", "最大": "Max", "极致": "Ultra", "持续": "Persistent", "仅在 Unison 中使用。": "Only used in Unison.", "可操作工作区外文件，执行前确认。": "Access outside the folder. Confirm before each run.", "仅执行阶段允许写入项目。": "Project writes during execution only.", "请重新选择工作区并确认权限。": "Reselect the workspace and check permissions.", "团队已关闭": "DeepSeek team disabled", "已更新 GPT 速度": "GPT speed updated", "快速模式会增加额度消耗": "Fast mode increases usage"}};
Object.assign(translations.en,{"归档":"Archive","已归档":"Archived","恢复":"Restore","归档会话":"Archive discussion","恢复会话":"Restore discussion","暂无已归档会话":"No archived discussions","会话已归档":"Discussion archived","会话已恢复":"Discussion restored","无法更新归档，请刷新后重试。":"Could not update archive. Refresh and retry.","在副本中继续…":"Continue in a new copy…"});
Object.assign(translations["zh-TW"],{"归档":"封存","已归档":"已封存","恢复":"還原","归档会话":"封存對話","恢复会话":"還原對話","暂无已归档会话":"沒有已封存的對話","会话已归档":"對話已封存","会话已恢复":"對話已還原","无法更新归档，请刷新后重试。":"無法更新封存狀態，請重新整理後再試。","在副本中继续…":"在副本中繼續…"});
Object.assign(translations.en,{
  "助手光标":"Agent pointers","显示操作光标":"Show pointers","预览三方光标":"Preview all three",
  "执行任务时，每位助手调用工具都会显示自己的光标。没有屏幕坐标时，位置会标为示意。":"Each agent gets a pointer when it uses a tool during a task. Simulated positions are marked (sim).",
  "光标仅供查看，靠近你的鼠标时会自动隐藏。":"Pointers are visual only. They hide near your cursor.",
  "预览约 5 秒，不消耗模型额度。":"The 5-second preview uses no model quota."
});
Object.assign(translations["zh-TW"],{
  "助手光标":"助手游標","显示操作光标":"顯示操作游標","预览三方光标":"預覽三個游標",
  "执行任务时，每位助手调用工具都会显示自己的光标。没有屏幕坐标时，位置会标为示意。":"執行任務時，每位助手使用工具都會顯示自己的游標。沒有螢幕座標時，位置會標為示意。",
  "光标仅供查看，靠近你的鼠标时会自动隐藏。":"游標僅供查看，靠近你的滑鼠時會自動隱藏。",
  "预览约 5 秒，不消耗模型额度。":"預覽約 5 秒，不消耗模型額度。"
});
/*PHONE*/
const roundLabel=n=>locale==="en"?"Round "+n:"第 "+n+(locale==="zh-TW"?" 輪":" 轮");
let locale="zh-CN",usageState=null,editLimits=false;
function tr(key){return translations[locale]?.[key]??key}
function systemText(text){
  if(locale==="zh-CN")return text;
  if(text.endsWith(" 的回复格式需要调整，正在重试。")&&locale!=="zh-CN")
    return text.split(" 的回复")[0]+(locale==="en"?" · Retrying the response format.":" 的回覆格式需要調整，正在重試。");
  if(locale==="en")text=text.replace(/指定模型 (\S+) 调用失败。/g,"Model $1 failed. ").replace(/客户端未成功返回完整结果（退出码 (.*?)）。请在对应客户端检查登录和服务状态。/g,"Incomplete response (exit $1). Check sign-in and service status.");
  return text.replace(systemKeys,k=>tr(k));
}
const systemKeys=new RegExp(Object.keys(translations.en).filter(k=>k.length>=2).sort((a,b)=>b.length-a.length).map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"g");
const staticLabels=[];
for(const el of document.querySelectorAll("body *:not(script):not(option)")){
  for(const n of el.childNodes)if(n.nodeType===3&&Object.hasOwn(translations.en,n.data)){
    const original=n.data;staticLabels.push(()=>n.data=tr(original));
  }
  for(const key of ["aria-label","title","data-example"]){
    const original=el.getAttribute(key);
    if(original)staticLabels.push(()=>el.setAttribute(key,tr(original)));
  }
}
function language(next){
  const changed=next!==locale;
  locale=next;document.documentElement.lang=locale;$("lang").value=locale;
  for(const fn of staticLabels)fn();
  if(state&&changed){
    appearance();historyView();controls();render(true);showModels();
    if(state.active)feedback(tr("本轮语言保持不变，下轮使用新语言。"));
  }
}
function pointerControls(){
  $("pointerToggle").setAttribute("aria-checked",String(!!usageState?.pointers));
  $("pointerPreview").disabled=!usageState?.pointers||!!state?.active;
}
$("pointerOpen").onclick=()=>{
  $("rail").classList.add("pointing");$("pointerPanel").hidden=false;
  pointerControls();$("pointerBack").focus();
};
function closePointers(){
  $("rail").classList.remove("pointing");$("pointerPanel").hidden=true;$("pointerOpen").focus();
}
$("pointerBack").onclick=closePointers;
$("pointerToggle").onclick=()=>emit("pointers",{enabled:!usageState?.pointers});
$("pointerPreview").onclick=()=>emit("preview_pointers");
function openUsage(){
  $("rail").classList.add("checking");$("usagePanel").hidden=false;
  drawUsage();$("usageBack").focus();
}
function closeUsage(){
  $("rail").classList.remove("checking");$("usagePanel").hidden=true;
  $("usageOpen").focus();
}
$("usageOpen").onclick=openUsage;$("usageBack").onclick=closeUsage;
$("usageRefresh").onclick=()=>emit("refresh_usage");
$("lang").onchange=()=>emit("preference",{name:"lang",value:$("lang").value});
const names={codex:"Codex",antigravity:"Antigravity",deepseek:"DeepSeek Harness"};
const dateLabel=seconds=>new Date(seconds*1000).toLocaleString(locale,{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
function drawUsage(){
  const u=usageState;if(!u)return;
  const alerts=[];
  $("usageRefresh").disabled=!!u.busy.length;
  for(const [id,name] of Object.entries(names)){
    const stats=u.data[id],box=$("stats-"+id);
    box.replaceChildren();
    if(!stats?.rows.length){
      box.append(node("p",tr(id==="deepseek"?"登录客户端查看余额":u.busy.includes(id)?"读取中…":"暂无数据，请检查登录")));
    }else{
      let group=null;
      for(const [label,minutes,left,reset] of stats.rows){
        if(label&&label!==group){
          group=label;box.append(node("strong",label.replace("Claude and GPT models","Claude / GPT").replace("Gemini Models","Gemini")));
        }
        const expired=reset&&reset*1000<=Date.now();
        const low=!expired&&left<=10;
        const row=node("div","","quotaLine"+(low?" low":""));
        const period=minutes===300?tr("5 小时"):minutes===10080?(locale==="en"?"Weekly":"每"+tr("周")):minutes+" "+tr("分钟");
        const value=expired?tr("即将刷新"):left+"%";
        row.append(node("span",period),node("strong",value));box.append(row);
        if(!expired){
          const bar=node("progress");bar.value=left;bar.max=100;bar.setAttribute("aria-label",name+" "+label+" "+period);box.append(bar);
          if(reset)box.append(node("p",tr("重置")+" · "+dateLabel(reset)));
        }
        if(low)alerts.push(tr("额度不足")+" · "+name+" "+label.replace("Claude and GPT models","Claude/GPT").replace("Gemini Models","Gemini")+" "+period+" "+value);
      }
      box.append(node("p",tr("更新于")+" · "+dateLabel(stats.at)));
    }
    const count=u.totals===null?"—":u.totals[id]||0;
    const reached=u.limits[id]>0&&count>=u.limits[id];
    if(reached)alerts.push(name+" · "+tr("已达到每日提醒值"));
    const daily=node("p",tr("今日调用")+" · "+count+(reached?" · "+tr("已达到每日提醒值"):""));
    daily.classList.toggle("low",reached);box.append(daily);
    if(!editLimits)$("limit-"+id).value=u.limits[id]||0;
  }
  $("usageOpen").classList.toggle("low",alerts.length>0);
  $("usageOpen").title=alerts.join("\n")||tr("剩余额度");
  $("usageAlert").hidden=!alerts.length;
  $("usageAlert").textContent=alerts.join("  ·  ");
}
for(const [id,name] of Object.entries(names)){
  const section=node("section"),box=node("div"),label=node("label"),input=node("input");
  input.id="limit-"+id;box.id="stats-"+id;
  input.type="number";input.min=0;input.max=99999;input.required=true;
  input.setAttribute("aria-label",name+" · "+tr("每日提醒"));
  input.oninput=()=>{editLimits=true;$("saved").textContent=""};
  const span=node("span");staticLabels.push(()=>{span.textContent=tr("每日提醒");input.setAttribute("aria-label",name+" · "+span.textContent)});
  label.append(span,input);
  section.append(node("h3",name),box,label);$("usageRows").append(section);
}
$("saveLimits").onclick=()=>{
  const limits={};
  for(const id in names){
    const f=$("limit-"+id);
    if(!f.validity.valid){$("saved").textContent=tr("请输入 0 到 99999 的整数");f.focus();return}
    limits[id]=f.valueAsNumber;
  }
  emit("limits",{limits});
};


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
    const btn=$(id);btn.title=tr("外观 · ")+tr(themes[theme])+tr("，切换至")+tr(themes[next]);
    btn.setAttribute("aria-label",btn.title);
    btn.onclick=()=>{theme=next;emit("theme",{theme});appearance();feedback(tr("外观已切换为")+tr(themes[theme]))};
  }
}
mq.addEventListener("change",appearance);
function side(close,focus=false){
  if(close&&!$("pointerPanel").hidden)closePointers();
  if(close&&!$("usagePanel").hidden)closeUsage();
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
  allHistory=archiveView=false;
}
$("folder").onclick=()=>emit("folder");
$("new").onclick=()=>{fromNav();emit("new")};
function browseHistory(archive){
  if(!archiveView)allHistory=archive?allHistory:!allHistory;
  archiveView=archive;
  $("archiveNotice").hidden=true;
  historyView();$("historyList").scrollTop=0;emit("list");
  $("history").focus();
}
$("history").onclick=()=>browseHistory(false);
$("archiveList").onclick=()=>browseHistory(true);
function archiveButton(button,item,current=false){
  const restore=item.archived,action=tr(restore?"恢复会话":"归档会话");
  button.title=action;
  button.setAttribute("aria-label",current?action:action+" · "+item.title);
  button.classList.toggle("archived",restore);
  button.replaceChildren(icon(restore?"restore":"archive"));
  if(current)button.append(node("span",tr(restore?"恢复":"归档")));
  button.onclick=()=>emit("archive",{id:item.id,archived:!restore});
}
function currentArchive(){
  const item=records.find(i=>i.id===state?.folder),button=$("archiveCurrent");
  button.hidden=!item;
  if(item)archiveButton(button,item,true);
  if(item&&!state.active)$("input").placeholder=tr(item.archived?"在副本中继续…":"继续对话，或提出新任务…");
}
function archiveNotice(v){
  const notice=$("archiveNotice");
  const message=tr(v.archiveError?"无法更新归档，请刷新后重试。":v.archived?"会话已归档":"会话已恢复");
  if($("rail").inert||modelFor||!$("usagePanel").hidden){feedback(message,!!v.archiveError);return}
  clearTimeout(archiveTimer);notice.hidden=false;notice.textContent=message;
  notice.classList.toggle("warn",!!v.archiveError);
  archiveTimer=setTimeout(()=>notice.hidden=true,2500);
}
function historyView(){
  const list=$("historyList");
  const count=records.filter(i=>i.archived).length;
  const archivedLabel=tr("已归档")+(count?" "+count:"");
  $("pastTitle").textContent=archiveView?archivedLabel:allHistory?tr("全部讨论"):tr("最近讨论");
  $("archiveList").hidden=archiveView;
  $("archiveList").textContent=archivedLabel;
  $("history").firstChild.textContent=archiveView?tr("返回"):allHistory?tr("收起"):tr("全部");
  $("history").setAttribute("aria-expanded",archiveView||allHistory);
  $("members").hidden=archiveView||allHistory;
  const filtered=records.filter(i=>i.archived===archiveView);
  const scroll=list.scrollTop;
  const focusIndex=Array.from(list.children).findIndex(el=>el.contains(document.activeElement));
  const focusArchive=document.activeElement.classList.contains("archiveAction");
  list.replaceChildren();
  if(!filtered.length)list.append(node("p",tr(archiveView?"暂无已归档会话":"尚无讨论记录")));
  for(const item of filtered.slice(0,allHistory||archiveView?filtered.length:5)){
    const row=node("div","","historyRow"),action=node("button","","icon archiveAction");
    archiveButton(action,item);
    const b=node("button","","entry");
    b.title=item.title;b.append(node("span",item.title),node("small",item.date+"   ·   "+item.rev+(locale==="en"&&item.rev===1?" round":tr(" 轮"))));
    b.disabled=!!state?.active;
    if(item.id===state?.folder)b.setAttribute("aria-current","true");
    b.onclick=()=>{
      if(!archiveView)fromNav();else if(narrow.matches)side(true);
      emit("open",{id:item.id});
    };
    row.append(b,action);list.append(row);
  }
  list.scrollTop=scroll;
  if(focusIndex>=0){
    const row=list.children[Math.min(focusIndex,list.children.length-1)];
    (row?.querySelector(focusArchive?".archiveAction":".entry")||$("history")).focus({preventScroll:true});
  }
  currentArchive();
}
let workspace="",pendingRun=null,browsing=false;
let draftId="",draftEffort="";
const effortLabels={"":"默认",off:"关闭",minimal:"最低",low:"低",medium:"中",high:"高",xhigh:"超高",max:"最大",ultra:"极致",persistent:"持续"};
const levelText=id=>tr(effortLabels[id]||id);
function agyParts(id){
  const m=id.match(/^(.+)-(low|medium|high|xhigh|max|ultra)$/);
  return m?[m[1],m[2]]:[id,""];
}
function groups(key){
  const result=new Map();
  if(key!=="deepseek")result.set("",{label:tr("客户端默认"),variants:new Map()});
  for(const [id,label] of Object.entries(catalog.options[key]||{})){
    const [base,level]=key==="antigravity"?agyParts(id):[id,""];
    if(!result.has(base))result.set(base,{label:level?label.replace(/\s*\((?:low|medium|high|xhigh|max|ultra)\)$/i,""):label,variants:new Map()});
    if(level)result.get(base).variants.set(level,id);
  }
  return result;
}
function actualId(key){return catalog.selected[key]||(key==="deepseek"?"deepseek-flash":"")}
function selectedBase(key){return key==="antigravity"?agyParts(actualId(key))[0]:actualId(key)}
function selectedEffort(key){return key==="antigravity"?agyParts(actualId(key))[1]:catalog.tuning?.[key+"Effort"]||""}
function modelName(key){
  const id=selectedBase(key),level=selectedEffort(key);
  return (groups(key).get(id)?.label||id||tr("客户端默认"))+(level?" · "+levelText(level):"");
}
function chooseEffort(){
  const key=modelFor,entry=groups(key).get(draftId),field=$("effort");
  let levels=[""];
  if(key==="antigravity"&&entry?.variants.size)levels=Object.keys(effortLabels).filter(k=>entry.variants.has(k));
  if(key==="codex")levels.push(...(catalog.caps?.[draftId]?.levels||[]));
  if(key==="deepseek")levels.push(...catalog.deepLevels);
  if(!levels.includes(draftEffort))draftEffort=levels.includes("")?"":levels.includes("medium")?"medium":levels[0];
  field.replaceChildren();
  for(const value of levels)field.add(new Option(levelText(value),value));
  field.value=draftEffort;field.disabled=levels.length<2;
  $("applyModel").disabled=!entry||!!(family&&!draftId.startsWith(family));
}
$("effort").onchange=()=>{draftEffort=$("effort").value};
$("applyModel").onclick=()=>{
  const entry=groups(modelFor).get(draftId);
  if(!entry)return;
  const model=entry.variants.get(draftEffort)??draftId;
  emit("choose_model",{name:modelFor,model,effort:modelFor==="antigravity"?"":draftEffort});
};
function openModel(key){
  modelFor=key;family="";draftId=selectedBase(key);draftEffort=selectedEffort(key);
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
  const problem=tr(catalog.modelError)||tr(catalog.warnings[key])||(missing?tr("原模型已不在列表，请重新选择。"):"");
  note.classList.toggle("problem",!!problem);
  note.textContent=catalog.busy.includes(key)?tr("正在刷新模型列表…"):problem||
    (state.active?tr("本轮继续使用")+(tr(state.modelTitles[key])||tr("原模型"))+tr("。新选择从下一轮生效。"):tr("仅在 Unison 中使用。"));
}
function showModels(enter=false){
  const key=modelFor,list=$("modelList");
  if(!key)return;
  const focus=list.contains(document.activeElement)?document.activeElement.dataset.model:null;
  $("modelRefresh").disabled=catalog.busy.includes(key);
  for(const b of $("families").children)b.setAttribute("aria-pressed",b.dataset.family===family);
  list.replaceChildren();
  let target,selected;
  for(const [id,entry] of groups(key)){
    if(family&&!id.toLowerCase().startsWith(family))continue;
    const b=node("button","","modelOption");
    b.dataset.model=id;b.title=entry.label;
    b.setAttribute("aria-pressed",id===draftId);
    b.append(node("span",entry.label));
    if(id===draftId){b.append(icon("check"));selected=b}
    if(id===focus)target=b;
    b.onclick=()=>{
      draftId=id;draftEffort=id===selectedBase(key)?selectedEffort(key):"";
      showModels();
    };
    list.append(b);
  }
  if(!list.childElementCount)list.append(node("p",tr("没有可用模型，请刷新列表。")));
  chooseEffort();modelNote();
  if(enter||focus!==null)(target||selected||$("modelBack")).focus({preventScroll:true});
  if(enter){list.scrollTop=0;selected?.scrollIntoView({block:"nearest"})}
}
function runBar(){
  const speed=$("speed"),access=$("access"),settings=catalog.tuning||{};
  for(const el of [access,speed])for(const item of el.options){
    item.dataset.key??=item.textContent;item.textContent=tr(item.dataset.key);
  }
  speed.value=settings.speed||"";
  speed.options[2].disabled=!catalog.caps?.[actualId("codex")]?.fast;
  speed.classList.toggle("fast",speed.value==="priority");
  $("group").setAttribute("aria-checked",!!settings.team);
  $("projectName").textContent=workspace?workspace.split(/[\\/]/).filter(Boolean).at(-1)||workspace:tr("选择工作区");
  $("project").title=workspace||tr("选择工作区");
  access.dataset.mode=access.value;
  $("project").disabled=browsing;
  $("access").disabled=browsing;
  const hint=$("scopeHint");
  hint.classList.toggle("danger",access.value==="full");
  hint.hidden=access.value==="read";
  hint.textContent=(access.value==="full"?tr("可操作工作区外文件，执行前确认。"):tr("仅执行阶段允许写入项目。"))+" "+workspace;
}
$("speed").onchange=()=>emit("quick",{name:"speed",value:$("speed").value});
$("group").onclick=()=>emit("quick",{name:"team",value:!catalog.tuning?.team});
function browse(){
  if(browsing)return;
  browsing=true;runBar();buttonState();emit("browse");
}
$("project").onclick=browse;
$("access").onchange=()=>{
  runBar();
  if($("access").value!=="read"&&!workspace)browse();
};
function requestRun(action){
  if(!state||sending||browsing||pendingRun||listening)return;
  const retry=action==="retry",mode=retry?state.mode:route;
  if(!mode||(!retry&&!$("input").value.trim())||(retry&&state.active))return;
  const access=mode==="task"?$("access").value:"read";
  if(access!=="read"&&!workspace){browse();return}
  const data={access,workspace:access==="read"?"":workspace};
  if(!retry)Object.assign(data,{text:$("input").value,choice});
  if(access==="full"){
    pendingRun={action,data};$("confirmPath").textContent=workspace;
    $("confirmFull").returnValue="cancel";$("confirmFull").showModal();
  }else launchRun(action,data);
}
function launchRun(action,data){
  if(action==="send"){sending=true;$("input").readOnly=true;buttonState()}
  else onlyFinal=false;
  emit(action,data);
}
$("confirmFull").onclose=()=>{
  const run=pendingRun;pendingRun=null;
  if(run&&$("confirmFull").returnValue==="yes")launchRun(run.action,{...run.data,confirmed:true});
};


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
    box.title=tr("切换 ")+r.speakers[key]+tr(" 的模型 · ")+modelName(key);
    box.onclick=()=>openModel(key);
    const flag=node("small",tr(label),label.endsWith("中")?"busy":label==="未返回"?"error":"");
    const pick=node("span","","modelName");
    const changed=r.active&&(r.modelTitles[key]!==((catalog.options[key]||{})[actualId(key)]||actualId(key)||catalog.defaults[key])||
      (key!=="antigravity"&&(r.runtime?.[key+"Effort"]||"")!==selectedEffort(key)));
    pick.append(node("span",(changed?tr("下轮 · "):"")+modelName(key)),icon("next"));
    box.append(icon(key),node("strong",r.speakers[key]),flag,pick);$("agents").append(box);
    if(r.tasks[key]){
      const detail=node("p",(r.lead===key?tr("协调人 · "):"")+r.tasks[key],"detail");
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
  t.remove();if(focused)focused.focus({preventScroll:true});feedback(ok?tr("已复制到剪贴板"):tr("请选中文字后按 Ctrl + C 复制"),!ok);
}
function response(){
  return state.messages.filter(m=>m.rev===state.rev && state.people.includes(m.who) &&
    (state.mode==="chat"||m.kind==="汇总")).map(m=>state.mode==="chat"?state.speakers[m.who]+" · "+systemText(m.kind)+"\n"+m.text:m.text).join("\n\n");
}
$("copy").onclick=()=>copy(response());
$("retry").onclick=()=>requestRun("retry");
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
      if(m.rev>1&&!onlyFinal)list.append(node("div",roundLabel(m.rev),"round"));
    }
    const article=node("article","","post "+m.who);
    article.dataset.kind=m.kind;
    if(m.who!=="system"){
      const meta=node("div","","author");
      if(m.who!=="user")meta.append(icon(m.who));
      meta.append(node("strong",tr(r.speakers[m.who])),node("span",systemText(m.kind)));
      if(m.mobile)meta.append(node("span",tr("来自手机")));
      if(m.modelTitle){
        const metaBits=[tr(m.modelTitle)];
        if(m.effort)metaBits.push(levelText(m.effort));
        if(m.speed)metaBits.push(tr(m.speed==="priority"?"GPT · 快速":"GPT · 标准"));
        if(m.group)metaBits.push(tr("DeepSeek 团队"));
        const model=node("span",metaBits.join(" · "));
        model.title=tr("本轮指定模型 · ")+(m.model||tr(m.modelTitle));meta.append(model);
      }
      meta.append(node("time",m.time));
      const b=node("button","","copyOne");b.title=tr("复制这条发言");b.setAttribute("aria-label",b.title);
      b.append(icon("copy"));b.onclick=()=>copy(m.text);meta.append(b);article.append(meta);
    }
    if(m.scope){
      const permission=node("span",tr(m.scope==="full"?"完全接管":"工作区内工作")+" · "+m.workspace,"scopeRecord");
      article.append(permission);
    }
    const body=node("div","","body");
    if(r.people.includes(m.who))rich(body,m.text);else body.textContent=m.who==="system"?systemText(m.text):m.text;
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
  let txt=tr("聊天约 3 次调用，分工约 10 次");
  if(r.rev)txt=tr("本轮 ")+r.calls+tr(" 次调用 · 共 ")+r.total+tr(" 次");
  if(r.active){
    const t=Math.max(0,Math.floor((Date.now()-started)/1000));
    txt=(r.aside?tr("随问 ")+r.aside+tr(" 回复中 · "):"")+txt+" · "+Math.floor(t/60)+":"+String(t%60).padStart(2,"0");
  }
  if($("input").value.trim()&&route){
    if(r.active)txt=route==="task"?tr("将停止本轮，按新要求重新分工"):tr("三方单独回复，当前工作继续");
    else txt=route==="task"?tr("分工协作 · 通常调用 10 次"):tr("三方各自回答 · 通常调用 3 次");
  }
  $("meter").textContent=listening?tr("正在听写，点麦克风结束")+" · "+voiceLang:txt;
}
function controls(){
  pointerControls();
  const r=state,empty=!r.messages.length;
  $("workarea").classList.toggle("empty",empty);
  $("thread").hidden=empty;
  $("hero").hidden=$("suggestions").hidden=!empty;
  $("title").textContent=empty?tr("讨论室"):(r.mode==="chat"?tr("聊天"):tr("任务"))+" · "+roundLabel(r.rev);
  $("status").textContent=r.aside?tr("随问中"):tr(labels[r.state]);
  $("stop").hidden=!r.active;
  $("new").disabled=r.active;
  for(const item of document.querySelectorAll(".entry"))item.disabled=r.active;
  $("retry").hidden=empty||r.active;
  $("retryLabel").textContent=r.mode==="chat"?tr("重新回答"):tr("重新讨论");
  $("copy").hidden=!response();
  $("copyLabel").textContent=r.mode==="chat"?tr("复制回复"):tr("复制汇总");
  $("final").hidden=r.mode!=="task"||!response();
  $("final").textContent=onlyFinal?tr("全部发言"):tr("只看汇总");
  $("final").setAttribute("aria-pressed",String(onlyFinal));
  $("input").placeholder=r.active?tr("随时提问，或补充新的任务要求…"):empty?tr("输入问题或任务…"):tr("继续对话，或提出新任务…");
  currentArchive();
  const steps=$("steps");steps.hidden=r.mode!=="task"||empty;steps.replaceChildren();
  if(!steps.hidden)r.phases.forEach((p,i)=>{
    if(i)steps.append(node("i"));
    const s=node("span");
    if(i<r.phase||response())s.append(icon("check"));else s.append(String(i+1));
    s.append(tr(p));if(i===r.phase)s.setAttribute("aria-current","true");steps.append(s);
  });
  meter();members();runBar();buttonState();
}
function buttonState(){
  const v=$("input").value.trim();
  $("voice").disabled=sending||!state;
  $("send").disabled=listening||!v||sending||!state||!route||browsing;
  $("sendLabel").textContent=(!route||!v)?tr("发送"):route==="task"?(state.active?tr("重启分工"):tr("分工执行")):(state.active?tr("随问"):tr("一起聊天"));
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
function submit(){requestRun("send")}
$("input").oninput=preview;$("send").onclick=submit;
document.addEventListener("keydown",e=>{
  if(e.isComposing||pendingRun||$("mobile").open)return;
  if(listening&&e.key==="Escape"){cancelVoice();return}
  if(e.key==="Escape"){
    if(!$("pointerPanel").hidden)closePointers();
    else if(!$("usagePanel").hidden)closeUsage();
    else if(modelFor)closeModel();
    else if(narrow.matches&&!$("shell").classList.contains("closed"))side(true,true);
    else if(state?.active)emit("stop");
  }else if(e.ctrlKey&&e.key==="Enter"){e.preventDefault();submit()}
  else if(e.ctrlKey&&e.key.toLowerCase()==="n"){e.preventDefault();if(!state?.active)$("new").click()}
});
bridge.addEventListener("message",e=>{
  const v=e.data;
  if(v.type==="mobile"){mobileMessage(v);return}

  if(v.type==="voice"){voiceMessage(v);return}
  if(v.type==="usage"){
    usageState=v;
    pointerControls();
    if(v.saved){editLimits=false;$("saved").textContent=tr("提醒已保存")}
    if(!initialized||v.lang!==locale){initialized=true;language(v.lang)}
    drawUsage();return;
  }
  if(v.type==="route"){
    if(v.seq===seq){route=v.mode;buttonState()}return;
  }
  if(v.type==="history"){
    records=v.items;
    if(v.changed||v.archiveError)archiveNotice(v);
    historyView();return;
  }
  if(v.type==="workspace"){
    if(workspace!==v.path)$("mobileWrite").checked=false;
    browsing=false;workspace=v.path;
    if($("mobile").open)drawMobile();
    if(v.changed&&$("access").value==="read"){
      $("access").disabled=false;$("access").focus();
      feedback(locale==="en"?"Select permissions to enable project writes.":locale==="zh-TW"?"已選好工作區。需要寫入時請選擇權限。":"已选好工作区。需要写入时请选择权限。");
    }
    if(!workspace)$("access").value="read";
    if(v.failed)feedback(tr("请重新选择工作区并确认权限。"),true);
    runBar();buttonState();return;
  }
  if(v.type==="models"){
    catalog=v;members();runBar();
    if(v.quick){
      const message=v.quick==="team"?(v.tuning.team?"执行时允许 DeepSeek 使用智能体团队，可能增加用量":"团队已关闭"):
        (v.tuning.speed==="priority"?"快速模式会增加额度消耗":"已更新 GPT 速度");
      feedback(tr(message)+(state.active?tr("，下轮生效"):""));return;
    }
    if(v.modelError&&!modelFor)feedback(tr(v.modelError),true);
    if(v.chosen){
      if(modelFor===v.chosen)closeModel();
      feedback(state.speakers[v.chosen]+" · "+modelName(v.chosen)+(state.active?tr("，下轮生效"):""));
    }else showModels();
    return;
  }
  if(v.type==="error"){sending=false;$("input").readOnly=false;buttonState();if(!$("usagePanel").hidden)$("saved").textContent=tr(v.message);$("lang").value=locale;feedback(tr(v.message),true);return}
  if(v.type!=="state")return;
  const old=state;
  const reset=v.reset||v.accepted||old?.rev!==v.rev;
  state=v;started=Date.now()-v.elapsed*1000;
  if(archiveView&&v.active&&v.folder!==old?.folder)archiveView=false;
  if(v.reset){cancelVoice();workspace="";$("access").value="read"}
  if((v.accepted||v.rev!==old?.rev)&&v.runtime?.access==="full")$("access").value="read";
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
setInterval(drawUsage,30000);
select("auto");
emit("ready");
