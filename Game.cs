using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace DofusPocket
{
    // All rectangles are client-relative fractions until the last moment.
    public sealed class RegionBox
    {
        public double x { get; set; }
        public double y { get; set; }
        public double w { get; set; }
        public double h { get; set; }
        public bool Valid() => x >= 0 && y >= 0 && w > 0 && h > 0 &&
                               x + w <= 1.00001 && y + h <= 1.00001;

        public Rectangle At(Rectangle game) => Rectangle.Intersect(game, new Rectangle(
            game.X + (int)(x * game.Width), game.Y + (int)(y * game.Height),
            Math.Max(1, (int)(w * game.Width)), Math.Max(1, (int)(h * game.Height))));

        public static RegionBox From(Rectangle r, Size area) => new RegionBox {
            x = (double)r.X / area.Width, y = (double)r.Y / area.Height,
            w = (double)r.Width / area.Width, h = (double)r.Height / area.Height
        };
    }

    internal static class Game
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct Rect { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
        [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr hwnd, ref Point origin);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")] internal static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll", CharSet=CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hwnd, StringBuilder className, int size);

        delegate bool VisitWindow(IntPtr window,IntPtr state);
        [DllImport("user32.dll")] static extern bool EnumWindows(VisitWindow callback,IntPtr state);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window,uint type);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)]
        static extern int GetWindowText(IntPtr window,StringBuilder value,int length);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window,int command);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)]
        static extern bool PostMessage(IntPtr window,uint message,IntPtr wParam,IntPtr lParam);

        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]
        static extern bool QueryFullProcessImageName(IntPtr process,uint flags,StringBuilder name,ref int length);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

        internal static bool Client(IntPtr window)
        {
#if POCKET_SMOKE
            // The test executable sees only its own synthetic windows.
            return RotationSmoke.Handles.Contains(window);
#else
            if(window==IntPtr.Zero || GetWindowThreadProcessId(window,out var pid)==0) return false;
            // Query only the image name of this process. The .NET Framework
            // ProcessName getter can take a system-wide snapshot per window.
            var process=OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
            if(process==IntPtr.Zero) return false;
            try {
                int length=1024;
                var path=new StringBuilder(length);
                if(!QueryFullProcessImageName(process,0,path,ref length)) return false;
                string name=Path.GetFileNameWithoutExtension(path.ToString());
                if(Regex.IsMatch(name,@"^dofus([ _-]?(unity|3|beta|x64))*$",RegexOptions.IgnoreCase)) return true;
                if(!Regex.IsMatch(name,@"^dofus\b",RegexOptions.IgnoreCase)) return false;
                var wc=new StringBuilder(80);
                GetClassName(window,wc,wc.Capacity);
                return wc.ToString()=="UnityWndClass";
            } finally { CloseHandle(process); }
#endif
        }

        internal static List<Character> Windows()
        {
            var found=new List<Character>();
            EnumWindows((hwnd,state)=>{
                if(!IsWindowVisible(hwnd) || GetWindow(hwnd,4)!=IntPtr.Zero) return true; // GW_OWNER
                if(!IsIconic(hwnd) && (!GetClientRect(hwnd,out var r) || r.Right<400 || r.Bottom<260)) return true;
                if(!Client(hwnd) || GetWindowThreadProcessId(hwnd,out var pid)==0) return true;
                var title=new StringBuilder(512);
                GetWindowText(hwnd,title,title.Capacity);
                found.Add(new Character(hwnd,title.ToString(),pid));
                return true;
            },IntPtr.Zero);
            return found;
        }

        internal static bool RequestClose(Character member)
        {
            // Post to each game independently. A slow client or an in-game
            // confirmation must not block other windows or freeze the widget.
            const uint WM_CLOSE=0x0010;
            var window=member.Handle;
            return Client(window) && IsWindowVisible(window) && GetWindow(window,4)==IntPtr.Zero &&
                GetWindowThreadProcessId(window,out var pid)!=0 && pid==member.ProcessId &&
                PostMessage(window,WM_CLOSE,IntPtr.Zero,IntPtr.Zero);
        }

        internal static bool SameClient(Character member)
        {
            var window=member.Handle;
            if(!Client(window) || !IsWindowVisible(window) ||
               GetWindowThreadProcessId(window,out var pid)==0 || pid!=member.ProcessId)return false;
            var title=new StringBuilder(512);
            GetWindowText(window,title,title.Capacity);
            var current=new Character(window,title.ToString(),pid);
            return current.name==member.name && current.breed==member.breed;
        }

        internal static bool Ready(Character member)=>!IsIconic(member.Handle) &&
            SameClient(member) && ClientArea(member.Handle,out _);

        internal static bool Focus(IntPtr window)
        {
            if(!Client(window) || !IsWindowVisible(window)) return false;
            if(IsIconic(window)) ShowWindowAsync(window,9); // SW_RESTORE
            return GetForegroundWindow()==window || SetForegroundWindow(window);
        }

        public static bool Active(out IntPtr window, out Rectangle area)
        {
            window = GetForegroundWindow();
            area = Rectangle.Empty;
            return Client(window) && ClientArea(window,out area);
        }

        // Hover preview reuses the handle already verified by the combat scan.
        internal static bool ClientArea(IntPtr window,out Rectangle area)
        {
            area=Rectangle.Empty;
            try
            {
                var origin = new Point(0,0);
                if (!GetClientRect(window,out var r) || !ClientToScreen(window,ref origin)) return false;
                area = new Rectangle(origin.X,origin.Y,r.Right,r.Bottom);
                return area.Width >= 400 && area.Height >= 260 && GetForegroundWindow() == window;
            }
            catch (Exception e) when (e is ArgumentException || e is InvalidOperationException ||
                                      e is System.ComponentModel.Win32Exception) { return false; }
        }

        public static Rectangle Target(Rectangle game, RegionBox custom, bool dungeon)
        {
            if (custom != null && custom.Valid()) return custom.At(game);
            double scale = Math.Max(.8, Math.Min(2.3, game.Height / 1080.0));
            int w = Math.Min(game.Width, (int)((dungeon ? 690 : 465) * scale));
            int h = Math.Min(game.Height, (int)((dungeon ? 150 : 660) * scale));
            return new Rectangle(dungeon ? game.Left : game.Right-w, game.Top, w, h);
        }

        // The selected quest is near the top right of a centered journal,
        // independently of the tracker docked at the side of the screen.
        public static Rectangle Journal(Rectangle game)
        {
            int x=game.Left + game.Width/2 - (int)(.10*game.Height);
            return Rectangle.Intersect(game,new Rectangle(
                x, game.Top, (int)(.67*game.Height), (int)(.48*game.Height)));
        }

        internal static Rectangle CombatPanel(Rectangle game)
        {
            // Chat and the first timeline portraits share this corner.
            int width=Math.Min(game.Width,(int)(game.Height*.56)), height=(int)(game.Height*.29);
            return new Rectangle(game.Left,game.Bottom-height,width,height);
        }
        internal static Rectangle CombatResult(Rectangle game)
        {
            int width=Math.Min(game.Width,(int)(game.Height*1.02));
            return new Rectangle(game.Left+(game.Width-width)/2,game.Top+(int)(game.Height*.05),width,(int)(game.Height*.75));
        }

        // Skip encoding the large results region on ordinary fight frames.
        // The WebView still checks the complete title and reads it with OCR.
        internal static bool MayShowResult(Bitmap image)
        {
            if(image==null) return false;
            int span=Math.Min(image.Width/4,image.Height/8);
            int step=Math.Max(1,image.Height/160);
            for(int y=0;y<image.Height;y+=step) {
                int pale=0;
                for(int i=-5;i<=5;i++) {
                    var c=image.GetPixel(image.Width/2+span*i/5,y);
                    if(c.B>215 && c.R>135 && Math.Abs(c.R-c.G)<32 && c.B>=c.R-5) pale++;
                }
                if(pale>=4) return true;
            }
            return false;
        }

        internal static Bitmap Copy(IntPtr window, Rectangle area, params Rectangle[] covers)
        {
            if (GetForegroundWindow()!=window || area.Width < 2 || area.Height < 2 ||
                (long)area.Width*area.Height > 36000000) throw new InvalidOperationException();
            var image = new Bitmap(area.Width,area.Height,PixelFormat.Format24bppRgb);
            try {
                using (var g = Graphics.FromImage(image)) {
                    g.Clear(Color.Black);
                    var visible = Rectangle.Intersect(area,SystemInformation.VirtualScreen);
                    if (!visible.IsEmpty && visible.Width>0 && visible.Height>0)
                        g.CopyFromScreen(visible.Location,new Point(visible.X-area.X,visible.Y-area.Y),
                                         visible.Size, CopyPixelOperation.SourceCopy);
                    // Do not read names back from the widget if it covers a selected area.
                    foreach(var cover in covers){
                        var mask = Rectangle.Intersect(cover,area);
                        if (!mask.IsEmpty)
                            g.FillRectangle(Brushes.Black,mask.X-area.X,mask.Y-area.Y,mask.Width,mask.Height);
                    }
                }
                if (GetForegroundWindow()!=window) throw new InvalidOperationException();
                return image;
            } catch { image.Dispose(); throw; }
        }

        internal static string Equipment(Bitmap bitmap)
        {
            if ((long)bitmap.Width*bitmap.Height<1100000) return Encode(bitmap);
            // Limit the WebView message size for ultrawide displays.
            double scale=Math.Min(1,Math.Min(5120.0/bitmap.Width,1600.0/bitmap.Height));
            using(var resized=scale<1 ? new Bitmap(bitmap,(int)(bitmap.Width*scale),(int)(bitmap.Height*scale)) : null)
            using(var ms=new MemoryStream())
            using(var options=new EncoderParameters(1)) {
                options.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,96L);
                var codec=Array.Find(ImageCodecInfo.GetImageEncoders(),c=>c.FormatID==ImageFormat.Jpeg.Guid);
                (resized??bitmap).Save(ms,codec,options);
                return Convert.ToBase64String(ms.GetBuffer(),0,(int)ms.Length);
            }
        }

        internal static string Encode(Bitmap bitmap)
        {
            using (var ms = new MemoryStream()) {
                bitmap.Save(ms,ImageFormat.Png);
                return Convert.ToBase64String(ms.GetBuffer(),0,(int)ms.Length);
            }
        }
    }

    // A single, in-memory freeze frame is used only on explicit calibration.
    internal sealed class RegionPicker : Form
    {
        private readonly Bitmap screen;
        private readonly string instruction;
        private Point start;
        private Rectangle box;
        private bool dragging;
        public RegionBox Selection { get; private set; }

        public RegionPicker(Bitmap shot, Rectangle area, string kind)
        {
            screen=shot;
            instruction=(kind=="d" ? "Encadre le nom du donjon" :
                         kind=="s" ? "Encadre les 12 × 2 sorts sans titre ni boutons de page" :
                         kind=="v" ? "Encadre les PV, PA et PM" :
                         kind=="a" ? "Encadre le nom du Dofus sur la fiche" :
                         kind=="c" ? "Encadre les lignes du journal de combat" :
                         kind=="h" ? "Encadre le pourcentage ou les deux lignes de PV du cœur" :
                         kind=="t" ? "Encadre le fond jaune et le texte Fin de tour" :
                         kind=="i" ? "Encadre les deux colonnes et les six cases du bas avec une marge" :
                         "Encadre les titres des quêtes") +
                        "   •   Glisse pour sélectionner   •   Échap pour annuler";
            FormBorderStyle=FormBorderStyle.None;
            AutoScaleMode=AutoScaleMode.None;
            StartPosition=FormStartPosition.Manual;
            Bounds=area;
            Cursor=Cursors.Cross;
            DoubleBuffered=true;
            ShowInTaskbar=false;
            TopMost=true;
            KeyPreview=true;
            KeyDown+=(s,e)=> { if(e.KeyCode==Keys.Escape) Close(); };
            Shown+=(s,e)=> { Bounds=area; Activate(); };
            MouseDown+=(s,e)=> {
                if (e.Button!=MouseButtons.Left) { Close(); return; }
                dragging=true; Capture=true; start=e.Location; box=Rectangle.Empty;
            };
            MouseMove+=(s,e)=> { if(dragging) { UpdateBox(e.Location); Invalidate(); } };
            MouseUp+=(s,e)=> {
                if (!dragging) return;
                UpdateBox(e.Location);
                Capture=false; dragging=false;
                if (box.Width>=38 && box.Height>=10 && (long)box.Width*box.Height<=5000000) {
                    Selection=RegionBox.From(box,ClientSize);
                    DialogResult=DialogResult.OK;
                } else { box=Rectangle.Empty; Invalidate(); }
            };
        }
        private void UpdateBox(Point end)
        {
            box=Rectangle.Intersect(ClientRectangle,Rectangle.FromLTRB(
                Math.Min(start.X,end.X),Math.Min(start.Y,end.Y),
                Math.Max(start.X,end.X),Math.Max(start.Y,end.Y)));
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            g.DrawImageUnscaled(screen,0,0);
            using (var shade=new SolidBrush(Color.FromArgb(93,14,7,30))) g.FillRectangle(shade,ClientRectangle);
            if (box.Width>0 && box.Height>0) {
                g.DrawImage(screen,box,box,GraphicsUnit.Pixel);
                using(var pen=new Pen(Color.FromArgb(208,173,255),2)) g.DrawRectangle(pen,box);
            }
            using(var font=new Font("Segoe UI",11,FontStyle.Bold)) {
                var size=TextRenderer.MeasureText(instruction,font);
                var bar=new Rectangle((Width-size.Width)/2-14,Height-size.Height-45,size.Width+28,size.Height+20);
                using(var bg=new SolidBrush(Color.FromArgb(35,23,57))) g.FillRectangle(bg,bar);
                TextRenderer.DrawText(g,instruction,font,bar,Color.White,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
            }
        }
    }
}
