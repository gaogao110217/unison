using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// The only input API used by this layer is a read of the user's cursor position.
sealed class PointerLayer : IDisposable
{
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action,uint unused,out int value,uint flags);
    static readonly string[] Ids={"codex","antigravity","deepseek"};
    static readonly string[] Names={"Codex","Antigravity","DeepSeek"};
    static readonly Color[] Colors={Color.FromArgb(33,93,202),Color.FromArgb(113,64,179),Color.FromArgb(0,112,104)};
    static readonly string[] Actions={"read","edit","run","find","point","tool","preview"};
    static readonly string[][] Labels={
        new[]{"读取","编辑","命令","查找","操作","工具","预览"},
        new[]{"讀取","編輯","指令","尋找","操作","工具","預覽"},
        new[]{"Read","Edit","Run","Search","Pointer","Tool","Preview"}
    };
    readonly Timer timer=new Timer {Interval=16};
    readonly Stopwatch clock=Stopwatch.StartNew();
    readonly Random random=new Random();
    readonly Motion[] tracks=new Motion[3];

    sealed class Motion
    {
        public Sprite sprite;
        public Rectangle area;
        public PointF start,end;
        public long born,since,until,next;
        public double duration,bend;
        public bool animate;
        public PointF At(long now)
        {
            if(!animate || now>=since+duration) return end;
            double t=Math.Max(0,(now-since)/duration);
            // Accelerate, glide, then settle after a short correction.
            double u=t*t*t*(10+t*(6*t-15))+.025*Math.Pow(Math.Sin(Math.PI*t),2)*t;
            double arc=4*u*(1-u)*bend;
            float x=end.X-start.X,y=end.Y-start.Y;
            return new PointF(start.X+(float)(x*u-y*arc),start.Y+(float)(y*u+x*arc));
        }
    }
    public PointerLayer()
    {
        timer.Tick+=(s,e)=>{try{Frame();}catch{Clear();}};
    }

    public void Accept(string line,Form owner)
    {
        try {
            string[] a=line.Split(' ');
            if(a[1]=="clear"){Clear();return;}
            bool demo=a[1]=="preview";
            if(demo) Clear();
            long now=clock.ElapsedMilliseconds;
            int animations;
            bool animate=SystemParametersInfo(0x1042,0,out animations,0) && animations!=0;
            float scale=Math.Max(1,GetDpiForWindow(owner.Handle)/96f);
            int lang=a[2]=="en"?2:a[2]=="zh-TW"?1:0;
            int action=Array.IndexOf(Actions,demo?"preview":a[3]);
            if(action<0) return;
            Rectangle area=Screen.FromHandle(owner.Handle).WorkingArea;
            int x,y;
            Point? exact=null;
            if(!demo && a.Length==6 && Int32.TryParse(a[4],out x) && Int32.TryParse(a[5],out y)){
                foreach(Screen screen in Screen.AllScreens)
                    if(screen.Bounds.Contains(x,y)){exact=new Point(x,y);area=screen.Bounds;break;}
            }
            for(int i=0;i<3;i++){
                if(!demo && a[1]!=Ids[i]) continue;
                Motion m=tracks[i];
                if(m==null) tracks[i]=m=new Motion{born=now};
                m.animate=animate;
                m.until=now+(demo?4900:2500);
                m.next=demo && animate ? now+1320+i*130 : 0;
                string label=Names[i]+" · "+Labels[lang][action];
                if(!demo && !exact.HasValue) label+=lang==2?" (sim)":"示意";
                bool flipX=exact.HasValue && area.Right-exact.Value.X<245*scale;
                bool flipY=exact.HasValue && area.Bottom-exact.Value.Y<54*scale;
                if(m.sprite==null || m.sprite.Label!=label || m.sprite.Scale!=scale ||
                    flipX!=m.sprite.FlipX || flipY!=m.sprite.FlipY){
                    if(m.sprite!=null) m.sprite.Dispose();
                    m.sprite=new Sprite(label,Colors[i],scale,flipX,flipY);
                }
                Fly(m,i,now,area,exact);
            }
            Frame();
            timer.Start();
        }catch{Clear();}
    }

    void Fly(Motion m,int i,long now,Rectangle area,Point? exact)
    {
        float w=area.Width,h=area.Height;
        float row=area.Top+h*(.22f+i*.25f);
        float left=area.Left+w*.12f,right=area.Right-m.sprite.Size.Width-w*.08f;
        PointF from=m.area==area?m.At(now):new PointF(i==1?right:left,row);
        double f=from.X<(left+right)/2?.56+random.NextDouble()*.42:.04+random.NextDouble()*.4;
        PointF target=new PointF(left+(right-left)*(float)f,row+h*(float)(random.NextDouble()-.5)*.12f);
        if(exact.HasValue) target=exact.Value;
        m.area=area;
        m.start=from;
        m.end=target;
        m.since=now;
        double distance=Math.Sqrt(Math.Pow(target.X-from.X,2)+Math.Pow(target.Y-from.Y,2));
        m.duration=Math.Min(940,245+Math.Sqrt(distance)*17+random.Next(80));
        m.bend=(random.Next(2)==0?1:-1)*Math.Min(.065+random.NextDouble()*.08,h*.085/Math.Max(1,distance));
    }

    void Frame()
    {
        long now=clock.ElapsedMilliseconds;
        Point user;
        bool visible=GetCursorPos(out user),any=false;
        for(int i=0;i<tracks.Length;i++){
            Motion m=tracks[i];
            if(m==null) continue;
            if(now>=m.until){m.sprite.Dispose();tracks[i]=null;continue;}
            any=true;
            if(m.next!=0 && now>=m.next){
                Fly(m,i,now,m.area,null);
                m.next=now+1500<m.until-650?now+1500:0;
            }
            Point p=Point.Round(m.At(now));
            int pad=(int)Math.Round(4*m.sprite.Scale);
            int x=p.X-(m.sprite.FlipX?m.sprite.Size.Width-pad:pad);
            int y=p.Y-(m.sprite.FlipY?m.sprite.Size.Height-pad:pad);
            Rectangle bounds=new Rectangle(new Point(x,y),m.sprite.Size);
            int margin=(int)(44*m.sprite.Scale);
            bounds.Inflate(margin,margin);
            double opacity=m.animate?Math.Min(1,Math.Min((now-m.born)/105.0,(m.until-now)/320.0)):1;
            m.sprite.Render(new Point(x,y),!visible || bounds.Contains(user)?(byte)0:(byte)(opacity*255));
        }
        if(!any) timer.Stop();
    }
    void Clear()
    {
        timer.Stop();
        for(int i=0;i<tracks.Length;i++){
            if(tracks[i]!=null && tracks[i].sprite!=null) tracks[i].sprite.Dispose();
            tracks[i]=null;
        }
    }
    public void Dispose(){Clear();timer.Dispose();}

    // Each sprite owns one small premultiplied bitmap, reused across frames.
    sealed class Sprite : NativeWindow, IDisposable
    {
        [StructLayout(LayoutKind.Sequential,Pack=1)]
        struct Blend { public byte op,flags,alpha,format; }
        [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr window,IntPtr dest,ref Point position,
            ref Size size,IntPtr source,ref Point origin,uint key,ref Blend blend,uint flags);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window,IntPtr after,int x,int y,int w,int h,uint flags);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window,int mode);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        public readonly float Scale;
        public readonly string Label;
        public Size Size {get;private set;}
        public readonly bool FlipX,FlipY;
        IntPtr dc,image,previous;
        byte lastAlpha;
        Point lastPoint;

        public Sprite(string label,Color color,float scale,bool flipX,bool flipY)
        {
            FlipX=flipX;
            FlipY=flipY;
            Scale=scale;
            Label=label;
            try {
                using(var font=new Font("Segoe UI",12,FontStyle.Bold,GraphicsUnit.Pixel)){
                    int width;
                    using(var temp=new Bitmap(1,1))
                    using(var measure=Graphics.FromImage(temp))
                        width=(int)Math.Ceiling(measure.MeasureString(label,font).Width)+20;
                    Size=new Size((int)Math.Ceiling((width+22)*scale),(int)Math.Ceiling(54*scale));
                    using(var bitmap=new Bitmap(Size.Width,Size.Height,PixelFormat.Format32bppPArgb))
                    using(var g=Graphics.FromImage(bitmap))
                    using(var fill=new SolidBrush(color))
                    using(var shade=new SolidBrush(Color.FromArgb(62,0,0,0)))
                    using(var outline=new Pen(Color.White,3){LineJoin=LineJoin.Round})
                    using(var pill=new GraphicsPath())
                    using(var center=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center}){
                        g.SmoothingMode=SmoothingMode.AntiAlias;
                        g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                        g.ScaleTransform(scale,scale);
                        var transform=g.Save();
                        g.TranslateTransform(flipX?-14:0,flipY?-18:0);
                        pill.AddArc(18,23,26,26,90,180);
                        pill.AddArc(18+width-26,23,26,26,270,180);
                        pill.CloseFigure();
                        g.TranslateTransform(0,2);
                        g.FillPath(shade,pill);
                        g.TranslateTransform(0,-2);
                        g.FillPath(fill,pill);
                        g.DrawString(label,font,Brushes.White,new RectangleF(18,23,width,26),center);
                        g.Restore(transform);
                        g.TranslateTransform(flipX?width+22:0,flipY?54:0);
                        g.ScaleTransform(flipX?-1:1,flipY?-1:1);
                        Point[] arrow={new Point(4,4),new Point(26,15),new Point(16,17),new Point(12,27)};
                        g.DrawPolygon(outline,arrow);
                        g.FillPolygon(fill,arrow);
                        g.Flush();
                        image=bitmap.GetHbitmap(Color.FromArgb(0));
                    }
                }
                dc=CreateCompatibleDC(IntPtr.Zero);
                previous=SelectObject(dc,image);
                // Layered + transparent, tool window, topmost and never activated.
                CreateHandle(new CreateParams{Caption="Unison "+label,Style=unchecked((int)0x80000000),
                    ExStyle=0x80000|0x20|0x80|0x8|0x08000000});
            } catch {Dispose();throw;}
        }
        protected override void WndProc(ref Message m)
        {
            if(m.Msg==0x84){m.Result=new IntPtr(-1);return;} // HTTRANSPARENT
            if(m.Msg==0x21){m.Result=new IntPtr(3);return;}  // MA_NOACTIVATE
            base.WndProc(ref m);
        }
        public void Render(Point pos,byte alpha)
        {
            if(alpha==0){
                if(lastAlpha!=0) ShowWindow(Handle,0);
            } else if(lastAlpha!=alpha || pos!=lastPoint){
                Point origin=Point.Empty;
                Blend blend=new Blend{alpha=alpha,format=1};
                Size size=Size;
                if(!UpdateLayeredWindow(Handle,IntPtr.Zero,ref pos,ref size,dc,ref origin,0,ref blend,2))
                    throw new InvalidOperationException();
                if(lastAlpha==0) SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x53);
                lastPoint=pos;
            }
            lastAlpha=alpha;
        }
        public void Dispose()
        {
            if(Handle!=IntPtr.Zero) DestroyHandle();
            if(dc!=IntPtr.Zero){
                if(previous!=IntPtr.Zero) SelectObject(dc,previous);
                DeleteDC(dc);dc=IntPtr.Zero;
            }
            if(image!=IntPtr.Zero){DeleteObject(image);image=IntPtr.Zero;}
        }
    }
}
