using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DofusPocket
{
    // Coordinates are relative to the game client. A DOFUS cell is twice
    // as wide as it is tall. Undo the projection before rotating the spell.
    internal static class SpellGrid
    {
        internal static Point Project(Point origin,Point hover,double width,int turns)
        {
            double x=(hover.X-origin.X)/width, y=2.0*(hover.Y-origin.Y)/width;
            double row=Math.Round(y+x), col=Math.Round(y-x);
            double dx=(row-col)*width/2, dy=(row+col)*width/4;
            for(int i=0;i<turns;i++){double old=dx;dx=-2*dy;dy=old/2;}
            return new Point(origin.X+(int)Math.Round(dx),origin.Y+(int)Math.Round(dy));
        }

        internal static double Calibrate(Point origin,Point neighbour,double fallback,int height)
        {
            int x=Math.Abs(origin.X-neighbour.X),y=Math.Abs(origin.Y-neighbour.Y);
            if(x<height*.014 || x>height*.12 || Math.Abs(x-2*y)>x*.38) return fallback;
            return 2.0*x;
        }

        internal static Rectangle Crop(Rectangle game,RegionBox custom,bool heart)
        {
            if(custom!=null && custom.Valid()) return custom.At(game);
            int h=game.Height;
            int cx=game.Left+game.Width/2+(int)Math.Round((heart ? -.279 : .30)*h);
            int cy=game.Bottom-(int)Math.Round((heart ? .074 : .05)*h);
            int w=(int)Math.Round((heart ? .026 : .054)*h);
            int half=(int)Math.Round((heart ? .018 : .014)*h);
            return Rectangle.Intersect(game,new Rectangle(cx-w,cy-half,2*w,2*half));
        }
    }

    // A small, non-activating colour-keyed window. Never draw into the game
    // or intercept its mouse input. Only the overlay polls the two modifiers.
    internal sealed class SpellHint : Form
    {
        const int WS_EX_TRANSPARENT=0x20, WS_EX_TOOLWINDOW=0x80,
            WS_EX_LAYERED=0x80000, WS_EX_NOACTIVATE=0x08000000;
        const uint NoActivate=0x0010, ShowWindow=0x0040, HideWindow=0x0080,
            NoMove=0x0002, NoSize=0x0001, NoZOrder=0x0004;
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,
            int x,int y,int width,int height,uint flags);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        internal bool Displayed=>IsHandleCreated && IsWindowVisible(Handle);
        internal void Dismiss()
        {
            if(Displayed) SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,NoActivate|HideWindow|NoZOrder|NoMove|NoSize);
        }
        protected override CreateParams CreateParams {
            get {
                var p=base.CreateParams;
                p.ExStyle|=WS_EX_TRANSPARENT|WS_EX_TOOLWINDOW|WS_EX_LAYERED|WS_EX_NOACTIVATE;
                return p;
            }
        }
        protected override bool ShowWithoutActivation=>true;
        protected override void WndProc(ref Message m)
        {
            if(m.Msg==0x84){m.Result=(IntPtr)(-1);return;} // HTTRANSPARENT
            base.WndProc(ref m);
        }
        string label;
        int half;
        Color accent;
        internal SpellHint()
        {
            FormBorderStyle=FormBorderStyle.None;
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            AutoScaleMode=AutoScaleMode.None;
            BackColor=TransparencyKey=Color.Magenta;
            DoubleBuffered=true;
        }
        internal void Display(Point center,int width,string text,Color color)
        {
            int r=width/2;
            var size=new Size(Math.Max(262,width+12),40+r);
            var pos=new Point(center.X-size.Width/2,center.Y-32-r/2);
            // Do not use Form.Show: WinForms may select a top level form
            // in the same thread. All shows, resizes and moves are passive.
            if(!Displayed || Location!=pos || Size!=size)
                SetWindowPos(Handle,new IntPtr(-1),pos.X,pos.Y,size.Width,size.Height,NoActivate|ShowWindow);
            if(label!=text || r!=half || accent!=color){
                label=text;half=r;accent=color;Invalidate();
            }
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            if(label==null) return;
            var g=e.Graphics;
            int x=Width/2,y=32+half/2;
            if(half>0){
                var path=new[]{new Point(x-half,y),new Point(x,y-half/2),
                               new Point(x+half,y),new Point(x,y+half/2)};
                using(var shadow=new Pen(Color.FromArgb(19,12,34),6))
                using(var pen=new Pen(accent,3)){
                    shadow.LineJoin=pen.LineJoin=LineJoin.Round;
                    g.DrawPolygon(shadow,path);g.DrawPolygon(pen,path);
                    g.FillEllipse(Brushes.Black,x-4,y-4,8,8);
                    g.DrawEllipse(pen,x-3,y-3,6,6);
                }
            }
            using(var font=new Font("Segoe UI",13,FontStyle.Bold,GraphicsUnit.Pixel)){
                int w=Math.Min(Width,TextRenderer.MeasureText(label,font).Width+14);
                var box=new Rectangle(x-w/2,1,w,23);
                using(var bg=new SolidBrush(Color.FromArgb(36,23,59))) g.FillRectangle(bg,box);
                TextRenderer.DrawText(g,label,font,box,accent,
                    TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPrefix);
            }
        }
    }

    internal sealed partial class Widget
    {
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        readonly Timer spellTimer=new Timer {Interval=20};
        bool turnBusy,showProjection;

        // The turn button changes independently of the combat log. Only
        // reuse timeline evidence for the same recently checked game.
        async Task CaptureTurn(Command cmd)
        {
            var seq=cmd.seq;
            var idle=new {type="hareFrame",seq};
            if(turnBusy){Send(new {type="hareFrame",seq,retry=true});return;}
            if(!watching || pending!=null || (WindowState==FormWindowState.Minimized && panes.Count==0) ||
               !Game.Active(out var handle,out var area)){
                Send(idle);return;
            }
            turnBusy=true;
            try {
                var mask=Covers();
                var game=handle.ToInt64().ToString();
                bool refresh=cmd.target!=game;
                var packet=await Task.Run(()=>{
                    using(var turn=Game.Copy(handle,SpellGrid.Crop(area,cmd.t,false),mask))
                    using(var heart=refresh || cmd.enabled ? Game.Copy(handle,SpellGrid.Crop(area,cmd.h,true),mask) : null)
                    using(var panel=refresh ? Game.Copy(handle,Game.CombatPanel(area),mask) : null)
                        return new {type="hareFrame",seq,game,turn=Game.Encode(turn),
                            heart=heart==null?null:Game.Encode(heart),panel=panel==null?null:Game.Encode(panel)};
                });
                if(watching && pending==null && Game.GetForegroundWindow()==handle){
                    capturedGame=handle;
                    Send(packet);
                }else Send(idle);
            }catch(Exception){Send(idle);}
            finally { turnBusy=false; }
        }
        internal sealed class OriginCell
        {
            public Size size;
            public Point? center;
            public double width;
            public int turn;
            public bool playing;
            public DateTime pressedAt;

            public void Begin(int token,bool nowPlaying,DateTime now)
            {
                // Accept a shortcut pressed just before the first active
                // sample. Never carry an old turn's origin into a new one.
                bool recent=!playing && nowPlaying && now>=pressedAt && now-pressedAt<TimeSpan.FromSeconds(2);
                if(!recent) center=null;
                turn=token;playing=nowPlaying;
            }
        }
        readonly Dictionary<IntPtr,OriginCell> spellOrigins=new Dictionary<IntPtr,OriginCell>();
        IntPtr spellWindow, capturedGame;
        SpellHint hint;
        int quarters;
        bool calibrating,aim;
        DateTime validUntil;

        void StopHint(bool clear=false)
        {
            spellTimer.Stop();hint?.Dismiss();calibrating=false;spellWindow=IntPtr.Zero;
            if(clear) spellOrigins.Clear();
        }

        void SetHint(Command msg)
        {
            if(!msg.armed || !watching || pending!=null || msg.turns<0 || msg.turns>3 ||
               capturedGame==IntPtr.Zero || msg.arg!=capturedGame.ToInt64().ToString() ||
               Game.GetForegroundWindow()!=capturedGame){
                StopHint(string.IsNullOrEmpty(msg.arg));return;
            }
            if(spellWindow!=capturedGame) StopHint();
            spellWindow=capturedGame;
            quarters=msg.turns;aim=msg.aim;
            if(!spellOrigins.TryGetValue(spellWindow,out var cell)){
                cell=new OriginCell();spellOrigins.Add(spellWindow,cell);
            }
            if(cell.turn!=msg.seq){
                cell.Begin(msg.seq,msg.playing,DateTime.UtcNow);
                if(!cell.center.HasValue) calibrating=false;
            }
            showProjection=msg.enabled;
            validUntil=DateTime.UtcNow.AddSeconds(3);
            spellTimer.Start();
            HoverSpell(null,EventArgs.Empty);
        }

        void HoverSpell(object sender,EventArgs e)
        {
            if(DateTime.UtcNow>=validUntil || !watching || pending!=null ||
               Game.GetForegroundWindow()!=spellWindow ||
               !Game.ClientArea(spellWindow,out var game) ||
               !spellOrigins.TryGetValue(spellWindow,out var cell)){
                StopHint();return;
            }
            var mouse=Cursor.Position;
            if(!game.Contains(mouse)){hint?.Dismiss();calibrating=false;return;}
            var local=new Point(mouse.X-game.X,mouse.Y-game.Y);
            if(cell.size!=game.Size){
                cell.size=game.Size;cell.center=null;cell.width=game.Height*.079;
                calibrating=false;
            }
            bool pressed=(GetAsyncKeyState(0x11)&0x8000)!=0 && (GetAsyncKeyState(0xA4)&0x8000)!=0;
            if(pressed && !calibrating){
                cell.center=local;cell.pressedAt=DateTime.UtcNow;
            }
            if(!pressed && calibrating && cell.center.HasValue)
                cell.width=SpellGrid.Calibrate(cell.center.Value,local,cell.width,game.Height);
            calibrating=pressed;
            if(!showProjection && !pressed){hint?.Dismiss();return;}
            if(hint==null) hint=new SpellHint();
            var lavender=Color.FromArgb(221,186,255);
            if(!cell.center.HasValue){
                hint.Display(new Point(game.Left+game.Width/2,game.Top+94),0,"Ctrl + Alt gauche sur ta case",lavender);
                return;
            }
            var origin=cell.center.Value;
            var point=pressed?origin:SpellGrid.Project(origin,local,cell.width,quarters);
            var marker=new Point(point.X+game.X,point.Y+game.Y);
            if(!game.Contains(marker) || local.Y>game.Height*.91 || local.Y<game.Height*.035){
                hint.Dismiss();return;
            }
            string label=pressed || point==origin?"Ta case":aim?"Viser ici":"Impact ici";
            if(!pressed && point!=origin)
                label+=quarters==1?"  ·  90° horaire":quarters==3?"  ·  90° antihoraire":
                    quarters==2?"  ·  180°":"  ·  0°";
            hint.Display(marker,(int)Math.Round(cell.width),label,
                pressed || point==origin?Color.White:aim?lavender:Color.FromArgb(255,205,98));
        }
    }
}
