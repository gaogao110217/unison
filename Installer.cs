using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace UnisonSetup
{
    internal sealed class ClientInfo
    {
        public string Id;
        public string DisplayName;
        public string ExePath;
        public string ConfigRoot;
        public string SkillDir;
        public bool ExeFound;
        public bool ConfigFound;
        public string StatusText;
        public CheckBox CheckBox;
        public Label BadgeLabel;
        public Label DetailLabel;
    }

    internal sealed class EnvReport
    {
        public List<ClientInfo> Clients = new List<ClientInfo>();
        public string PythonExe;
        public string PythonwExe;
        public string PythonVersion;
        public bool PythonOk;
        public bool WebView2Ok;
        public string WebView2Version;
    }

    internal static class Detector
    {
        public static string LocalAppData
        {
            get { return Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData); }
        }

        public static string UserProfile
        {
            get { return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile); }
        }

        public static string ProgramFilesDir
        {
            get
            {
                string pf = Environment.GetEnvironmentVariable("ProgramW6432");
                if (string.IsNullOrEmpty(pf))
                    pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                return pf;
            }
        }

        public static EnvReport Scan()
        {
            var report = new EnvReport();
            report.Clients.Add(DetectCodex());
            report.Clients.Add(DetectAntigravity());
            report.Clients.Add(DetectDeepSeek());
            DetectPython(report);
            DetectWebView2(report);
            return report;
        }

        private static string FindInPath(string exeName)
        {
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string cwd = "";
            try { cwd = Path.GetFullPath(Environment.CurrentDirectory).TrimEnd('\\'); } catch { }

            foreach (string rawDir in pathEnv.Split(';'))
            {
                string dir = rawDir.Trim().Trim('"');
                if (string.IsNullOrEmpty(dir)) continue;
                try
                {
                    string candidate = Path.Combine(dir, exeName);
                    if (File.Exists(candidate))
                    {
                        string fullDir = Path.GetFullPath(Path.GetDirectoryName(candidate)).TrimEnd('\\');
                        if (!string.Equals(fullDir, cwd, StringComparison.OrdinalIgnoreCase))
                            return Path.GetFullPath(candidate);
                    }
                }
                catch { }
            }
            return null;
        }

        private static ClientInfo DetectCodex()
        {
            var info = new ClientInfo
            {
                Id = "codex",
                DisplayName = "Codex",
                ConfigRoot = Path.Combine(UserProfile, ".codex"),
                SkillDir = Path.Combine(UserProfile, ".codex", "skills", "ai-team")
            };
            info.ConfigFound = Directory.Exists(info.ConfigRoot);

            string binRoot = Path.Combine(LocalAppData, "OpenAI", "Codex", "bin");
            string found = null;
            if (Directory.Exists(binRoot))
            {
                try
                {
                    var candidates = new List<FileInfo>();
                    foreach (string sub in Directory.GetDirectories(binRoot))
                    {
                        string p = Path.Combine(sub, "codex.exe");
                        if (File.Exists(p)) candidates.Add(new FileInfo(p));
                    }
                    string direct = Path.Combine(binRoot, "codex.exe");
                    if (File.Exists(direct)) candidates.Add(new FileInfo(direct));

                    if (candidates.Count > 0)
                    {
                        candidates.Sort((a, b) => b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc));
                        found = candidates[0].FullName;
                    }
                }
                catch { }
            }

            if (found == null)
                found = FindInPath("codex.exe");

            info.ExePath = found;
            info.ExeFound = !string.IsNullOrEmpty(found);
            info.StatusText = info.ExeFound
                ? found
                : (info.ConfigFound ? "发现配置目录 .codex，但未找到 codex.exe" : "未在本机检测到 Codex 客户端");
            return info;
        }

        private static ClientInfo DetectAntigravity()
        {
            var info = new ClientInfo
            {
                Id = "antigravity",
                DisplayName = "Antigravity",
                ConfigRoot = Path.Combine(UserProfile, ".gemini"),
                SkillDir = Path.Combine(UserProfile, ".gemini", "config", "skills", "ai-team")
            };
            info.ConfigFound = Directory.Exists(info.ConfigRoot);

            string[] options = new[]
            {
                Path.Combine(LocalAppData, "agy", "bin", "agy.exe"),
                Path.Combine(ProgramFilesDir, "Google", "antigravity-cli", "agy.exe")
            };

            string found = options.FirstOrDefault(File.Exists) ?? FindInPath("agy.exe");
            info.ExePath = found;
            info.ExeFound = !string.IsNullOrEmpty(found);
            info.StatusText = info.ExeFound
                ? found
                : (info.ConfigFound ? "发现配置目录 .gemini，但未找到 agy.exe" : "未在本机检测到 Antigravity 客户端");
            return info;
        }

        private static ClientInfo DetectDeepSeek()
        {
            var info = new ClientInfo
            {
                Id = "deepseek",
                DisplayName = "DeepSeek Harness",
                ConfigRoot = Path.Combine(UserProfile, ".dsh"),
                SkillDir = Path.Combine(UserProfile, ".dsh", "skills", "ai-team")
            };
            info.ConfigFound = Directory.Exists(info.ConfigRoot);

            string dshDir = Path.Combine(LocalAppData, "Programs", "DeepSeek Harness");
            string exe = Path.Combine(dshDir, "DeepSeek Harness.exe");
            string cli = Path.Combine(dshDir, "resources", "runtime", "cli", "bin", "dsh.cmd");

            if (File.Exists(exe) && File.Exists(cli))
            {
                info.ExePath = exe;
                info.ExeFound = true;
                info.StatusText = exe;
            }
            else if (File.Exists(exe))
            {
                info.ExePath = exe;
                info.ExeFound = false;
                info.StatusText = "找到主程序，但缺少内置 CLI (dsh.cmd)";
            }
            else
            {
                info.ExeFound = false;
                info.StatusText = info.ConfigFound
                    ? "发现配置目录 .dsh，但未找到 DeepSeek Harness"
                    : "未在本机检测到 DeepSeek Harness 客户端";
            }
            return info;
        }

        private static void DetectPython(EnvReport report)
        {
            var candidates = new List<string>();

            // 1. PATH
            string pathPy = FindInPath("python.exe");
            if (!string.IsNullOrEmpty(pathPy)) candidates.Add(pathPy);

            // 2. py launcher
            string pyLauncher = FindInPath("py.exe");
            if (!string.IsNullOrEmpty(pyLauncher))
            {
                string resolved = RunCapture(pyLauncher, "-3 -c \"import sys; print(sys.executable)\"", 4000);
                if (!string.IsNullOrEmpty(resolved) && File.Exists(resolved.Trim()))
                    candidates.Add(resolved.Trim());
            }

            // 3. Common install directories
            string[] roots = new[]
            {
                Path.Combine(LocalAppData, "Programs", "Python"),
                ProgramFilesDir,
                @"C:\"
            };
            foreach (string root in roots)
            {
                if (!Directory.Exists(root)) continue;
                try
                {
                    foreach (string dir in Directory.GetDirectories(root, "Python3*"))
                    {
                        string p = Path.Combine(dir, "python.exe");
                        if (File.Exists(p)) candidates.Add(p);
                    }
                }
                catch { }
            }

            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Version bestVer = null;
            string bestExe = null;
            string bestPyw = null;

            foreach (string raw in candidates)
            {
                string exe;
                try { exe = Path.GetFullPath(raw); } catch { continue; }
                if (!seen.Add(exe)) continue;
                // Ignore Microsoft Store alias stub if it doesn't return a version
                if (exe.IndexOf("WindowsApps", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    // Still test it, only skip if it fails
                }

                string verStr = RunCapture(exe, "-c \"import sys; print('%d.%d.%d' % sys.version_info[:3])\"", 4000);
                if (string.IsNullOrEmpty(verStr)) continue;
                var m = Regex.Match(verStr.Trim(), @"^(\d+)\.(\d+)\.(\d+)");
                if (!m.Success) continue;

                var v = new Version(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value));
                if (bestVer == null || v > bestVer)
                {
                    bestVer = v;
                    bestExe = exe;
                    string pyw = Path.Combine(Path.GetDirectoryName(exe), "pythonw.exe");
                    bestPyw = File.Exists(pyw) ? pyw : exe;
                }
            }

            if (bestVer != null)
            {
                report.PythonExe = bestExe;
                report.PythonwExe = bestPyw;
                report.PythonVersion = bestVer.ToString();
                report.PythonOk = (bestVer.Major > 3) || (bestVer.Major == 3 && bestVer.Minor >= 10);
            }
            else
            {
                report.PythonOk = false;
                report.PythonVersion = "";
            }
        }

        private static void DetectWebView2(EnvReport report)
        {
            const string clientGuid = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            string[] keys = new[]
            {
                @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\" + clientGuid,
                @"SOFTWARE\Microsoft\EdgeUpdate\Clients\" + clientGuid
            };

            foreach (RegistryKey hive in new[] { Registry.LocalMachine, Registry.CurrentUser })
            {
                foreach (string sub in keys)
                {
                    try
                    {
                        using (var k = hive.OpenSubKey(sub))
                        {
                            if (k != null)
                            {
                                string pv = k.GetValue("pv") as string;
                                if (!string.IsNullOrEmpty(pv) && pv != "0.0.0.0")
                                {
                                    report.WebView2Ok = true;
                                    report.WebView2Version = pv;
                                    return;
                                }
                            }
                        }
                    }
                    catch { }
                }
            }
            report.WebView2Ok = false;
        }

        public static string RunCapture(string fileName, string args, int timeoutMs, bool ignoreExitCode = false)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = fileName,
                    Arguments = args,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    StandardOutputEncoding = Encoding.UTF8
                };
                using (var proc = Process.Start(psi))
                {
                    string output = proc.StandardOutput.ReadToEnd();
                    if (!proc.WaitForExit(timeoutMs))
                    {
                        try { proc.Kill(); } catch { }
                        return null;
                    }
                    return (ignoreExitCode || proc.ExitCode == 0) ? output : null;
                }
            }
            catch
            {
                return null;
            }
        }
    }

    internal static class ShellHelper
    {
        public static void CreateShortcut(string shortcutPath, string targetPath, string arguments, string workingDir, string iconLocation, string description)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(shortcutPath));
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(shellType);
            try
            {
                object shortcut = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
                Type scType = shortcut.GetType();
                scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { targetPath });
                if (!string.IsNullOrEmpty(arguments))
                    scType.InvokeMember("Arguments", BindingFlags.SetProperty, null, shortcut, new object[] { arguments });
                if (!string.IsNullOrEmpty(workingDir))
                    scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
                if (!string.IsNullOrEmpty(iconLocation))
                    scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { iconLocation });
                if (!string.IsNullOrEmpty(description))
                    scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { description });
                scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
                Marshal.FinalReleaseComObject(shortcut);
            }
            finally
            {
                Marshal.FinalReleaseComObject(shell);
            }
        }
    }

    internal sealed class InstallManifest
    {
        public string InstallDir;
        public List<string> SkillDirs = new List<string>();
        public List<string> Shortcuts = new List<string>();
        public string InstalledAt;

        public void Save(string path)
        {
            var sb = new StringBuilder();
            sb.AppendLine("{");
            sb.AppendLine("  \"installDir\": " + JsonEscape(InstallDir) + ",");
            sb.AppendLine("  \"installedAt\": " + JsonEscape(InstalledAt) + ",");
            sb.AppendLine("  \"skillDirs\": [" + string.Join(", ", SkillDirs.Select(JsonEscape)) + "],");
            sb.AppendLine("  \"shortcuts\": [" + string.Join(", ", Shortcuts.Select(JsonEscape)) + "]");
            sb.AppendLine("}");
            File.WriteAllText(path, sb.ToString(), new UTF8Encoding(false));
        }

        public static InstallManifest Load(string path)
        {
            var m = new InstallManifest();
            if (!File.Exists(path)) return m;
            string text = File.ReadAllText(path, Encoding.UTF8);
            m.InstallDir = ExtractString(text, "installDir");
            m.InstalledAt = ExtractString(text, "installedAt");
            m.SkillDirs = ExtractArray(text, "skillDirs");
            m.Shortcuts = ExtractArray(text, "shortcuts");
            return m;
        }

        private static string JsonEscape(string s)
        {
            if (s == null) return "\"\"";
            return "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "\\n") + "\"";
        }

        private static string JsonUnescape(string s)
        {
            return s.Replace("\\\"", "\"").Replace("\\\\", "\\");
        }

        private static string ExtractString(string json, string key)
        {
            var m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            return m.Success ? JsonUnescape(m.Groups[1].Value) : "";
        }

        private static List<string> ExtractArray(string json, string key)
        {
            var result = new List<string>();
            var m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\\[(.*?)\\]", RegexOptions.Singleline);
            if (!m.Success) return result;
            foreach (Match item in Regex.Matches(m.Groups[1].Value, "\"((?:[^\"\\\\]|\\\\.)*)\""))
                result.Add(JsonUnescape(item.Groups[1].Value));
            return result;
        }
    }

    internal sealed class SetupForm : Form
    {
        private const string AppVersion = "1.1.0";
        private const string UninstallRegPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Unison";

        private EnvReport _report;
        private TextBox _installDirBox;
        private CheckBox _desktopShortcutChk;
        private CheckBox _startMenuShortcutChk;
        private Panel _clientsPanel;
        private Label _summaryBadge;
        private Label _pythonStatusLabel;
        private LinkLabel _pythonDownloadLink;
        private Label _webviewStatusLabel;
        private Button _rescanBtn;
        private Button _installBtn;
        private Button _launchBtn;
        private Button _doctorBtn;
        private Button _closeBtn;
        private ProgressBar _progressBar;
        private TextBox _logBox;

        private bool _installing;
        private bool _installed;
        private string _installedDir;

        public SetupForm()
        {
            Text = "Unison 安装向导";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            BackColor = Color.FromArgb(248, 250, 252);
            Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular);
            ClientSize = new Size(680, 670);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            }
            catch { }

            BuildUi();
            Shown += (s, e) => RunDetection();
        }

        private void BuildUi()
        {
            // Header banner
            var header = new Panel
            {
                Dock = DockStyle.Top,
                Height = 82,
                BackColor = Color.FromArgb(15, 23, 42),
                Padding = new Padding(24, 16, 24, 14)
            };
            var title = new Label
            {
                Text = "Unison · 多 Agent 协同工作台",
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei UI", 15f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(24, 15)
            };
            var subtitle = new Label
            {
                Text = "自动检测本机 AI 客户端与运行环境，一键安装桌面工作台与各客户端协作技能",
                ForeColor = Color.FromArgb(148, 163, 184),
                Font = new Font("Microsoft YaHei UI", 9f),
                AutoSize = true,
                Location = new Point(25, 48)
            };
            header.Controls.Add(title);
            header.Controls.Add(subtitle);
            Controls.Add(header);

            int y = 96;

            // Section 1: AI Clients Detection
            var clientHeader = new Label
            {
                Text = "1. 本机 AI 客户端检测（自动勾选已安装的客户端同步安装 Skill）",
                Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(30, 41, 59),
                AutoSize = true,
                Location = new Point(24, y)
            };
            Controls.Add(clientHeader);

            _summaryBadge = new Label
            {
                Text = "正在扫描...",
                AutoSize = false,
                Size = new Size(150, 20),
                TextAlign = ContentAlignment.MiddleRight,
                ForeColor = Color.FromArgb(37, 99, 235),
                Font = new Font("Microsoft YaHei UI", 8.5f, FontStyle.Bold),
                Location = new Point(422, y)
            };
            Controls.Add(_summaryBadge);

            _rescanBtn = new Button
            {
                Text = "重新检测",
                Size = new Size(76, 25),
                Location = new Point(580, y - 4),
                FlatStyle = FlatStyle.System
            };
            _rescanBtn.Click += (s, e) => RunDetection();
            Controls.Add(_rescanBtn);

            y += 26;

            _clientsPanel = new Panel
            {
                Location = new Point(24, y),
                Size = new Size(632, 174),
                BackColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(_clientsPanel);

            y += 186;

            // Section 2: Environment Detection
            var envHeader = new Label
            {
                Text = "2. 运行环境检测",
                Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(30, 41, 59),
                AutoSize = true,
                Location = new Point(24, y)
            };
            Controls.Add(envHeader);
            y += 24;

            var envPanel = new Panel
            {
                Location = new Point(24, y),
                Size = new Size(632, 66),
                BackColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };

            _pythonStatusLabel = new Label
            {
                Text = "Python 3.10+：正在检测...",
                AutoSize = false,
                AutoEllipsis = true,
                Size = new Size(492, 22),
                Location = new Point(12, 11),
                ForeColor = Color.FromArgb(51, 65, 85)
            };
            _pythonDownloadLink = new LinkLabel
            {
                Text = "下载 Python 3.12",
                AutoSize = true,
                Location = new Point(512, 11),
                Visible = false
            };
            _pythonDownloadLink.LinkClicked += (s, e) =>
            {
                try { Process.Start("https://www.python.org/downloads/windows/"); } catch { }
            };

            _webviewStatusLabel = new Label
            {
                Text = "WebView2 Runtime：正在检测...",
                AutoSize = true,
                Location = new Point(12, 37),
                ForeColor = Color.FromArgb(51, 65, 85)
            };

            envPanel.Controls.Add(_pythonStatusLabel);
            envPanel.Controls.Add(_pythonDownloadLink);
            envPanel.Controls.Add(_webviewStatusLabel);
            Controls.Add(envPanel);

            y += 78;

            // Section 3: Install Directory & Shortcuts
            var optHeader = new Label
            {
                Text = "3. 安装路径与快捷方式",
                Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(30, 41, 59),
                AutoSize = true,
                Location = new Point(24, y)
            };
            Controls.Add(optHeader);
            y += 25;

            _installDirBox = new TextBox
            {
                Text = Path.Combine(Detector.LocalAppData, "Unison"),
                Location = new Point(24, y),
                Size = new Size(544, 26)
            };
            var browseBtn = new Button
            {
                Text = "浏览...",
                Location = new Point(576, y - 1),
                Size = new Size(80, 27),
                FlatStyle = FlatStyle.System
            };
            browseBtn.Click += (s, e) =>
            {
                using (var dlg = new FolderBrowserDialog())
                {
                    dlg.Description = "选择 Unison 主程序安装目录";
                    dlg.SelectedPath = _installDirBox.Text;
                    if (dlg.ShowDialog(this) == DialogResult.OK)
                    {
                        string p = dlg.SelectedPath;
                        if (!p.EndsWith("Unison", StringComparison.OrdinalIgnoreCase))
                            p = Path.Combine(p, "Unison");
                        _installDirBox.Text = p;
                    }
                }
            };
            Controls.Add(_installDirBox);
            Controls.Add(browseBtn);
            y += 33;

            _desktopShortcutChk = new CheckBox
            {
                Text = "创建桌面快捷方式 (Unison)",
                Checked = true,
                AutoSize = true,
                Location = new Point(24, y)
            };
            _startMenuShortcutChk = new CheckBox
            {
                Text = "创建开始菜单快捷方式",
                Checked = true,
                AutoSize = true,
                Location = new Point(250, y)
            };
            Controls.Add(_desktopShortcutChk);
            Controls.Add(_startMenuShortcutChk);
            y += 30;

            // Progress and Log
            _progressBar = new ProgressBar
            {
                Location = new Point(24, y),
                Size = new Size(632, 16),
                Style = ProgressBarStyle.Continuous
            };
            Controls.Add(_progressBar);
            y += 22;

            _logBox = new TextBox
            {
                Location = new Point(24, y),
                Size = new Size(632, 102),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.FromArgb(241, 245, 249),
                ForeColor = Color.FromArgb(30, 41, 59),
                Font = new Font("Consolas", 8.5f),
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(_logBox);
            y += 112;

            // Action Buttons
            _doctorBtn = new Button
            {
                Text = "运行连接诊断",
                Location = new Point(24, y),
                Size = new Size(112, 34),
                Visible = false,
                FlatStyle = FlatStyle.System
            };
            _doctorBtn.Click += (s, e) => RunDoctor();

            _launchBtn = new Button
            {
                Text = "立即启动 Unison",
                Location = new Point(144, y),
                Size = new Size(132, 34),
                Visible = false,
                BackColor = Color.FromArgb(16, 185, 129),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            _launchBtn.FlatAppearance.BorderSize = 0;
            _launchBtn.Click += (s, e) => LaunchUnison();

            _installBtn = new Button
            {
                Text = "开始安装",
                Location = new Point(448, y),
                Size = new Size(116, 34),
                BackColor = Color.FromArgb(37, 99, 235),
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat
            };
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Click += (s, e) => StartInstall();

            _closeBtn = new Button
            {
                Text = "取消",
                Location = new Point(572, y),
                Size = new Size(84, 34),
                FlatStyle = FlatStyle.System
            };
            _closeBtn.Click += (s, e) => Close();

            Controls.Add(_doctorBtn);
            Controls.Add(_launchBtn);
            Controls.Add(_installBtn);
            Controls.Add(_closeBtn);
        }

        private void Log(string message)
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => Log(message)));
                return;
            }
            _logBox.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + message + Environment.NewLine);
        }

        private void RunDetection()
        {
            if (_installing) return;
            _rescanBtn.Enabled = false;
            _installBtn.Enabled = false;
            _summaryBadge.Text = "正在扫描本机客户端...";
            _summaryBadge.ForeColor = Color.FromArgb(37, 99, 235);

            ThreadPool.QueueUserWorkItem(_ =>
            {
                var report = Detector.Scan();
                BeginInvoke((Action)(() => RenderReport(report)));
            });
        }

        private void RenderReport(EnvReport report)
        {
            _report = report;
            _clientsPanel.Controls.Clear();

            int foundCount = report.Clients.Count(c => c.ExeFound);
            _summaryBadge.Text = string.Format("检测到 {0} / {1} 个客户端", foundCount, report.Clients.Count);
            _summaryBadge.ForeColor = foundCount > 0 ? Color.FromArgb(22, 163, 74) : Color.FromArgb(217, 119, 6);

            int rowY = 8;
            foreach (var c in report.Clients)
            {
                var row = new Panel
                {
                    Location = new Point(8, rowY),
                    Size = new Size(614, 50),
                    BackColor = c.ExeFound ? Color.FromArgb(240, 253, 244) : Color.FromArgb(248, 250, 252)
                };

                var chk = new CheckBox
                {
                    Text = c.DisplayName,
                    Checked = c.ExeFound || c.ConfigFound,
                    Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold),
                    AutoSize = true,
                    Location = new Point(10, 6),
                    ForeColor = Color.FromArgb(15, 23, 42)
                };

                var badge = new Label
                {
                    Text = c.ExeFound ? "● 已检测到" : (c.ConfigFound ? "▲ 仅发现配置目录" : "○ 未检测到"),
                    AutoSize = true,
                    Location = new Point(495, 7),
                    Font = new Font("Microsoft YaHei UI", 8.5f, FontStyle.Bold),
                    ForeColor = c.ExeFound
                        ? Color.FromArgb(22, 163, 74)
                        : (c.ConfigFound ? Color.FromArgb(217, 119, 6) : Color.FromArgb(100, 116, 139))
                };

                var detail = new Label
                {
                    Text = c.StatusText + "   →   " + c.SkillDir,
                    AutoSize = false,
                    AutoEllipsis = true,
                    Location = new Point(28, 28),
                    Size = new Size(576, 18),
                    Font = new Font("Microsoft YaHei UI", 8f),
                    ForeColor = Color.FromArgb(71, 85, 105)
                };

                c.CheckBox = chk;
                c.BadgeLabel = badge;
                c.DetailLabel = detail;

                row.Controls.Add(chk);
                row.Controls.Add(badge);
                row.Controls.Add(detail);
                _clientsPanel.Controls.Add(row);

                rowY += 54;
            }

            if (report.PythonOk)
            {
                _pythonStatusLabel.Text = string.Format("✓ Python {0} 已就绪 ({1})", report.PythonVersion, report.PythonwExe);
                _pythonStatusLabel.ForeColor = Color.FromArgb(22, 163, 74);
                _pythonDownloadLink.Visible = false;
            }
            else if (!string.IsNullOrEmpty(report.PythonVersion))
            {
                _pythonStatusLabel.Text = string.Format("⚠ 检测到 Python {0}，需要 Python 3.10 及以上版本", report.PythonVersion);
                _pythonStatusLabel.ForeColor = Color.FromArgb(217, 119, 6);
                _pythonDownloadLink.Visible = true;
            }
            else
            {
                _pythonStatusLabel.Text = "⚠ 未检测到 Python 3.10+（桌面端启动需要 Python）";
                _pythonStatusLabel.ForeColor = Color.FromArgb(220, 38, 38);
                _pythonDownloadLink.Visible = true;
            }

            if (report.WebView2Ok)
            {
                _webviewStatusLabel.Text = string.Format("✓ WebView2 Runtime {0} 已就绪（现代桌面界面）", report.WebView2Version);
                _webviewStatusLabel.ForeColor = Color.FromArgb(22, 163, 74);
            }
            else
            {
                _webviewStatusLabel.Text = "ℹ 未检测到 WebView2 Runtime（启动时将自动回退至经典界面）";
                _webviewStatusLabel.ForeColor = Color.FromArgb(100, 116, 139);
            }

            _rescanBtn.Enabled = true;
            _installBtn.Enabled = true;

            Log(string.Format("环境检测完成：检测到 {0}/{1} 个 AI 客户端，Python={2}，WebView2={3}",
                foundCount,
                report.Clients.Count,
                report.PythonOk ? report.PythonVersion : "未就绪",
                report.WebView2Ok ? report.WebView2Version : "未检测"));
        }

        private void StartInstall()
        {
            if (_installing || _report == null) return;

            string installDir = _installDirBox.Text.Trim();
            if (string.IsNullOrEmpty(installDir))
            {
                MessageBox.Show(this, "请指定安装目录。", "提示", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            var selectedClients = _report.Clients.Where(c => c.CheckBox != null && c.CheckBox.Checked).ToList();
            if (!_report.PythonOk)
            {
                var r = MessageBox.Show(
                    this,
                    "本机尚未检测到 Python 3.10+。仍可继续安装文件，但需在安装 Python 3.10+ 后才能启动 Unison。\n\n是否继续安装？",
                    "缺少 Python 3.10+",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning);
                if (r != DialogResult.Yes) return;
            }

            _installing = true;
            _installBtn.Enabled = false;
            _rescanBtn.Enabled = false;
            _closeBtn.Enabled = false;
            _progressBar.Value = 5;

            bool makeDesktop = _desktopShortcutChk.Checked;
            bool makeStartMenu = _startMenuShortcutChk.Checked;
            string pythonw = _report.PythonOk ? _report.PythonwExe : "pythonw.exe";

            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    PerformInstall(installDir, selectedClients, makeDesktop, makeStartMenu, pythonw);
                    BeginInvoke((Action)(() =>
                    {
                        _installing = false;
                        _installed = true;
                        _installedDir = installDir;
                        _progressBar.Value = 100;
                        _installBtn.Text = "重新安装";
                        _installBtn.Enabled = true;
                        _rescanBtn.Enabled = true;
                        _closeBtn.Text = "完成";
                        _closeBtn.Enabled = true;
                        _doctorBtn.Visible = _report.PythonOk;
                        _launchBtn.Visible = _report.PythonOk;
                        Log("安装全部完成！");
                    }));
                }
                catch (Exception ex)
                {
                    BeginInvoke((Action)(() =>
                    {
                        _installing = false;
                        _installBtn.Enabled = true;
                        _rescanBtn.Enabled = true;
                        _closeBtn.Enabled = true;
                        Log("安装失败：" + ex.Message);
                        MessageBox.Show(this, "安装过程中发生错误：\n" + ex.Message, "安装失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }));
                }
            });
        }

        private void SetProgress(int value)
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => SetProgress(value)));
                return;
            }
            _progressBar.Value = Math.Max(0, Math.Min(100, value));
        }

        private void PerformInstall(string installDir, List<ClientInfo> selectedClients, bool makeDesktop, bool makeStartMenu, string pythonw)
        {
            var manifest = new InstallManifest
            {
                InstallDir = Path.GetFullPath(installDir),
                InstalledAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")
            };

            Log("准备解压 Unison 核心文件到：" + manifest.InstallDir);
            ExtractPayloadTo(manifest.InstallDir);
            SetProgress(35);

            int totalTargets = Math.Max(1, selectedClients.Count);
            int idx = 0;
            foreach (var client in selectedClients)
            {
                Log(string.Format("同步安装 {0} 协作技能 -> {1}", client.DisplayName, client.SkillDir));
                ExtractPayloadTo(client.SkillDir);
                manifest.SkillDirs.Add(client.SkillDir);
                idx++;
                SetProgress(35 + (int)(40.0 * idx / totalTargets));
            }

            // Copy uninstaller
            string selfExe = Assembly.GetExecutingAssembly().Location;
            string uninstallerPath = Path.Combine(manifest.InstallDir, "Uninstall-Unison.exe");
            if (!string.Equals(Path.GetFullPath(selfExe), Path.GetFullPath(uninstallerPath), StringComparison.OrdinalIgnoreCase))
            {
                File.Copy(selfExe, uninstallerPath, true);
            }

            // Shortcuts
            string panelPath = Path.Combine(manifest.InstallDir, "scripts", "panel.pyw");
            string scriptsDir = Path.Combine(manifest.InstallDir, "scripts");
            string iconPath = Path.Combine(manifest.InstallDir, "scripts", "ui", "Unison.ico") + ",0";
            string args = string.Format("-B -X utf8 \"{0}\"", panelPath);
            string desc = "Unison · 让 Codex、Antigravity 和 DeepSeek Harness 一起讨论、分工与评审";

            if (makeDesktop)
            {
                string desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Unison.lnk");
                ShellHelper.CreateShortcut(desktopLnk, pythonw, args, scriptsDir, iconPath, desc);
                manifest.Shortcuts.Add(desktopLnk);
                Log("已创建桌面快捷方式：" + desktopLnk);
            }

            if (makeStartMenu)
            {
                string startMenuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Unison");
                string appLnk = Path.Combine(startMenuDir, "Unison.lnk");
                string uninstLnk = Path.Combine(startMenuDir, "卸载 Unison.lnk");
                ShellHelper.CreateShortcut(appLnk, pythonw, args, scriptsDir, iconPath, desc);
                ShellHelper.CreateShortcut(uninstLnk, uninstallerPath, "/uninstall", manifest.InstallDir, iconPath, "卸载 Unison");
                manifest.Shortcuts.Add(appLnk);
                manifest.Shortcuts.Add(uninstLnk);
                Log("已创建开始菜单快捷方式：" + startMenuDir);
            }

            SetProgress(88);

            // Save manifest
            string manifestPath = Path.Combine(manifest.InstallDir, "install-manifest.json");
            manifest.Save(manifestPath);

            // Register HKCU Uninstall entry (no admin needed)
            using (var key = Registry.CurrentUser.CreateSubKey(UninstallRegPath))
            {
                key.SetValue("DisplayName", "Unison");
                key.SetValue("DisplayVersion", AppVersion);
                key.SetValue("Publisher", "Unison");
                key.SetValue("InstallLocation", manifest.InstallDir);
                key.SetValue("DisplayIcon", Path.Combine(manifest.InstallDir, "scripts", "ui", "Unison.ico"));
                key.SetValue("UninstallString", "\"" + uninstallerPath + "\" /uninstall");
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            Log("已注册 Windows 卸载入口（无需管理员权限）。");
            SetProgress(95);
        }

        private static void ExtractPayloadTo(string targetDir)
        {
            Directory.CreateDirectory(targetDir);
            using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            {
                if (stream == null)
                    throw new InvalidOperationException("安装包内部缺少 payload.zip 资源，请重新构建安装程序。");

                using (var archive = new ZipArchive(stream, ZipArchiveMode.Read))
                {
                    foreach (var entry in archive.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string rel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                        string dest = Path.GetFullPath(Path.Combine(targetDir, rel));
                        if (!dest.StartsWith(Path.GetFullPath(targetDir), StringComparison.OrdinalIgnoreCase))
                            throw new InvalidOperationException("非法的压缩包路径：" + entry.FullName);

                        Directory.CreateDirectory(Path.GetDirectoryName(dest));
                        entry.ExtractToFile(dest, true);
                    }
                }
            }
        }

        private void LaunchUnison()
        {
            if (!_installed || _report == null || !_report.PythonOk) return;
            try
            {
                string panel = Path.Combine(_installedDir, "scripts", "panel.pyw");
                Process.Start(new ProcessStartInfo
                {
                    FileName = _report.PythonwExe,
                    Arguments = string.Format("-B -X utf8 \"{0}\"", panel),
                    WorkingDirectory = Path.Combine(_installedDir, "scripts"),
                    UseShellExecute = false
                });
                Close();
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "启动失败：" + ex.Message, "错误", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void RunDoctor()
        {
            if (!_installed || _report == null || !_report.PythonOk) return;
            string teamPy = Path.Combine(_installedDir, "scripts", "team.py");
            Log("正在运行 team.py doctor ...");
            ThreadPool.QueueUserWorkItem(_ =>
            {
                string output = Detector.RunCapture(_report.PythonExe, string.Format("-B -X utf8 \"{0}\" doctor", teamPy), 15000, true);
                BeginInvoke((Action)(() =>
                {
                    string text = string.IsNullOrWhiteSpace(output) ? "诊断命令已执行，但未返回输出（部分客户端可能未安装）。" : output.Trim();
                    Log("诊断结果：\r\n" + text);
                    MessageBox.Show(this, text, "Unison 客户端连接诊断", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }));
            });
        }
    }

    internal static class Uninstaller
    {
        private const string UninstallRegPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Unison";

        public static void Run()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string manifestPath = Path.Combine(baseDir, "install-manifest.json");
            if (!File.Exists(manifestPath))
            {
                using (var key = Registry.CurrentUser.OpenSubKey(UninstallRegPath))
                {
                    string loc = key != null ? key.GetValue("InstallLocation") as string : null;
                    if (!string.IsNullOrEmpty(loc))
                        manifestPath = Path.Combine(loc, "install-manifest.json");
                }
            }

            var manifest = InstallManifest.Load(manifestPath);
            string installDir = !string.IsNullOrEmpty(manifest.InstallDir) ? manifest.InstallDir : baseDir;

            var sb = new StringBuilder();
            sb.AppendLine("确定要卸载 Unison 吗？将移除以下内容：");
            sb.AppendLine("• 主程序目录：" + installDir);
            foreach (string s in manifest.SkillDirs)
                sb.AppendLine("• 客户端技能：" + s);
            if (manifest.Shortcuts.Count > 0)
                sb.AppendLine("• 桌面及开始菜单快捷方式");
            sb.AppendLine();
            sb.AppendLine("注：您在 %LOCALAPPDATA%\\AI-Team 中的历史讨论记录将被保留。");

            if (MessageBox.Show(sb.ToString(), "卸载 Unison", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
                return;

            foreach (string lnk in manifest.Shortcuts)
            {
                try { if (File.Exists(lnk)) File.Delete(lnk); } catch { }
            }

            try
            {
                string startMenuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Unison");
                if (Directory.Exists(startMenuDir) && Directory.GetFileSystemEntries(startMenuDir).Length == 0)
                    Directory.Delete(startMenuDir, false);
            }
            catch { }

            foreach (string s in manifest.SkillDirs)
            {
                try { if (Directory.Exists(s)) Directory.Delete(s, true); } catch { }
            }

            try { Registry.CurrentUser.DeleteSubKeyTree(UninstallRegPath, false); } catch { }

            // Schedule self-deletion of installDir via cmd.exe after exit
            try
            {
                if (Directory.Exists(installDir))
                {
                    string cmdArgs = string.Format("/c ping 127.0.0.1 -n 2 >nul & rmdir /s /q \"{0}\"", installDir.TrimEnd('\\'));
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = "cmd.exe",
                        Arguments = cmdArgs,
                        CreateNoWindow = true,
                        UseShellExecute = false
                    });
                }
            }
            catch { }

            MessageBox.Show("Unison 已成功卸载。", "卸载完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }

    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [STAThread]
        private static void Main(string[] args)
        {
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool uninstall = args.Any(a =>
                string.Equals(a, "/uninstall", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(a, "--uninstall", StringComparison.OrdinalIgnoreCase));

            if (uninstall)
            {
                Uninstaller.Run();
                return;
            }

            // Support CLI-only detection test: Unison-Setup.exe /detect
            if (args.Any(a => string.Equals(a, "/detect", StringComparison.OrdinalIgnoreCase)))
            {
                var report = Detector.Scan();
                var sb = new StringBuilder();
                foreach (var c in report.Clients)
                    sb.AppendLine(string.Format("{0}: found={1} path={2} skill={3}", c.DisplayName, c.ExeFound, c.ExePath ?? "NONE", c.SkillDir));
                sb.AppendLine(string.Format("Python: ok={0} version={1} exe={2}", report.PythonOk, report.PythonVersion, report.PythonwExe ?? "NONE"));
                sb.AppendLine(string.Format("WebView2: ok={0} version={1}", report.WebView2Ok, report.WebView2Version ?? "NONE"));
                File.WriteAllText(Path.Combine(Path.GetTempPath(), "unison-detect.txt"), sb.ToString(), Encoding.UTF8);
                return;
            }

            Application.Run(new SetupForm());
        }
    }
}
