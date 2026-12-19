using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Threading;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Native messages use inherited pipes. Optional WebRTC uses local, bundled code.
sealed class Desk : Form
{
    readonly WebView2 browser = new WebView2();
    readonly PointerLayer pointers = new PointerLayer();
    readonly Dictation voice;
    readonly string here = AppDomain.CurrentDomain.BaseDirectory;
    readonly string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AI-Team","view");
    StreamWriter writer;
    bool initialized;
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr dpi);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int len);

    Desk()
    {
        voice=new Dictation(this,(status,text)=>{
            if(!IsDisposed && !browser.IsDisposed)
                browser.CoreWebView2.PostWebMessageAsJson(new System.Web.Script.Serialization.JavaScriptSerializer()
                    .Serialize(new{type="voice",status=status,text=text}));
        });
        FormClosed += (s,e)=>{pointers.Dispose();voice.Dispose();};
        Text = "Unison";
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        using(var g=CreateGraphics()) {
            double scale=g.DpiX/96.0;
            Rectangle area=Screen.FromControl(this).WorkingArea;
            MinimumSize = new Size(Math.Min(area.Width,(int)(664*scale)), Math.Min(area.Height,(int)(528*scale)));
            ClientSize = new Size(Math.Min(area.Width-48,(int)(1160*scale)),Math.Min(area.Height-64,(int)(792*scale)));
            Location = new Point(area.Left+Math.Max(0,(area.Width-Width)/2),area.Top+Math.Max(0,(area.Height-Height)/2));
        }
        if(File.Exists(Path.Combine(here,"Unison.ico"))) Icon = new Icon(Path.Combine(here,"Unison.ico"));
        BackColor = SystemColors.Window;
        browser.Dock=DockStyle.Fill;
        browser.Visible=false;
        Controls.Add(browser);
        Shown += Start;
    }

    async void Start(object sender,EventArgs e)
    {
        try {
            writer = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) {AutoFlush=true};
            var env=await CoreWebView2Environment.CreateAsync(null,home);
            await browser.EnsureCoreWebView2Async(env);
            var core=browser.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.NewWindowRequested += (a,b)=>{b.Handled=true;};
            core.PermissionRequested += (a,b)=>{b.State=CoreWebView2PermissionState.Deny;};
            core.NavigationStarting += (a,b)=>{if(initialized || !b.Uri.StartsWith("data:text/html;charset=utf-8;",StringComparison.OrdinalIgnoreCase)) b.Cancel=true;};
            core.ProcessFailed += (a,b)=>{ if(b.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) Close(); };
            core.WebMessageReceived += (a,b)=>{
                string data=b.WebMessageAsJson;
                if (b.Source!="about:blank") return;
                if (data=="\"voice:stop\""){voice.Stop();return;}
                if (data=="\"voice:cancel\""){voice.Cancel();return;}
                if (data=="\"voice:zh-CN\"" || data=="\"voice:zh-TW\"" || data=="\"voice:en-US\""){
                    voice.Start(data.Substring(7,5));return;
                }
                if (data=="\"dark\"" || data=="\"light\"") {
                    int mode=data=="\"dark\""?1:0;
                    try {DwmSetWindowAttribute(Handle,20,ref mode,4);} catch {}
                    return;
                }
                try {writer.WriteLine(data.Replace("\n"," ").Replace("\r"," "));} catch {Close();}
            };
            browser.NavigationCompleted += (a,b)=>{
                if(initialized) return;
                if(!b.IsSuccess){Close();return;}
                initialized=true;
                browser.Visible=true;
                browser.Focus();
                new Thread(Read){IsBackground=true}.Start();
            };
            string html=File.ReadAllText(Path.Combine(here,"index.html"))
                .Replace("/*THEME*/",File.ReadAllText(Path.Combine(here,"style.css")))
                .Replace("/*LOGIC*/",File.ReadAllText(Path.Combine(here,"app.js")).Replace("/*PHONE*/",
                    File.ReadAllText(Path.Combine(here,"direct.js"))+"\n"+File.ReadAllText(Path.Combine(here,"phone.js"))));
            browser.NavigateToString(html);
        }
        catch(Exception ex) {
            try {writer.WriteLine("{\"action\":\"error\",\"type\":\""+ex.GetType().Name+"\"}");} catch {}
            Close();
        }
    }
    void Read()
    {
        try {
            using (var reader=new StreamReader(Console.OpenStandardInput(),Encoding.UTF8)) {
                string line;
                while ((line=reader.ReadLine())!=null) {
                    var msg=line;
                    BeginInvoke((Action)(()=>{
                        if(IsDisposed || browser.IsDisposed) return;
                        if(msg.StartsWith("@pointer ",StringComparison.Ordinal)){
                            pointers.Accept(msg,this);
                        } else browser.CoreWebView2.PostWebMessageAsJson(msg);
                    }));
                }
            }
            BeginInvoke((Action)(()=>Close()));
        } catch {}
    }
    [STAThread] static void Main()
    {
        try {SetProcessDpiAwarenessContext(new IntPtr(-4));} catch {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Desk());
    }
}


