# Unison

**Unison** 是一个面向 Windows 的多 Agent 协同工作台，让 **Codex**、**Antigravity** 和 **DeepSeek Harness** 能够一起讨论、认领任务、协调分工、并行执行、交叉评审与汇总交付。

## 界面预览

### 桌面讨论室
![Unison 桌面讨论室](docs/unison-desktop.png)

### 安装向导（自动检测本机 AI 客户端与运行环境）
<img src="docs/unison-installer.png" alt="Unison 安装向导" width="600" />

## 主要特性

- **桌面讨论室**：内置基于 WebView2 的现代桌面界面（无 WebView2 时自动回退经典界面），支持多轮讨论、随时插话修订、历史记录回溯与 **简体中文 / 繁體中文 / English** 三语切换。
- **实时额度监控与运行控制**：自动读取 Codex 与 Antigravity 剩余额度并本地统计每日调用次数；支持按助手调节推理深度（Reasoning Effort）、服务档位及只读 / 工作区可写 / 完全访问权限。
- **本地语音输入与动作指针可视化**：支持 Windows 本地离线语音听写输入；实时以指针/状态提示展示各 Agent 的阅读、编辑、搜索、执行等动作。
- **手机局域网加密直连**：内置加密 TCP 帧直连与 Windows DPAPI 配对密钥保护，支持手机在局域网内安全配对协同。
- **智能意图路由**：闲聊与普通问答直接并行回复；明确交付类任务自动进入分工、并行执行、交叉评审与汇总流程。
- **命令行协同调度（`ai-team` Skill）**：支持在 Codex、Antigravity 或 DeepSeek Harness 对话中由当前助手主持，向其余协作者并行派发独立子任务。
- **单文件图形化安装程序（`Unison-Setup.exe`）**：
  - 自动检测目标电脑已安装的 AI 客户端（Codex、Antigravity、DeepSeek Harness）
  - 自动检测 Python 3.10+ 与 WebView2 Runtime 运行环境
  - 一键安装桌面工作台并同步部署各客户端的 `ai-team` 协作技能
  - 内置诊断入口与 Windows 标准卸载支持（无需管理员权限）

## 快速安装

1. 前往本仓库的 [Releases](https://github.com/gaogao110217/unison/releases) 页面下载最新的 **`Unison-Setup.exe`**。
2. 双击运行安装向导：
   - 安装程序会自动扫描本机已安装的 **Codex**、**Antigravity**、**DeepSeek Harness** 以及 **Python 3.10+**。
   - 确认需要同步安装 Skill 的客户端与安装目录，点击 **开始安装**。
3. 安装完成后，可通过桌面快捷方式 **Unison** 启动桌面讨论室，或在对应 AI 客户端中直接通过 `ai-team` 技能发起多方协作。

### 运行环境要求

- Windows 10 / 11
- Python 3.10+（仅使用标准库，无需额外 pip 依赖）
- 至少安装并登录以下客户端之一（三方完整协作建议全部安装）：
  - [Codex](https://openai.com/)
  - [Antigravity](https://antigravity.google/)
  - DeepSeek Harness

## 目录结构

```text
.
├── unison/                 # Unison 本体与桌面讨论室源码
│   ├── SKILL.md            # ai-team 技能说明
│   ├── agents/             # Agent 元数据配置
│   └── scripts/            # 协同调度、桌面端与 WebView2 宿主
├── Installer.cs            # 单文件 Windows GUI 安装/卸载程序源码
├── build-installer.ps1     # 自动化打包与编译脚本（使用系统内置 csc.exe）
├── LICENSE                 # MIT 开源协议
└── README.md
```

## 自行编译安装程序

无需安装 Visual Studio 或第三方打包工具，直接使用 Windows 内置的 `.NET Framework 4.x` 编译器即可构建：

```powershell
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
```

构建产物将输出到 `dist\Unison-Setup.exe`。

## License

本项目基于 [MIT License](LICENSE) 开源。
