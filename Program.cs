using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DofusPocket
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var guard = new Mutex(true,@"Local\DofusPocket.v1",out var first)) {
                if (!first) {
                    MessageBox.Show("DofusPocket est déjà ouvert dans ta barre des tâches.", "DofusPocket");
                    return;
                }
                Application.Run(new Widget());
            }
        }
    }

    public sealed class Command
    {
        public string type { get; set; }
        public string arg { get; set; }
        public int seq { get; set; }
        public RegionBox d { get; set; }
        public RegionBox q { get; set; }
    }

    internal sealed class Widget : Form
    {
        const string Origin = "https://pocket.local/";
        readonly string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DofusPocket");
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength=50000000 };
        readonly WebView2 web = new WebView2();
        readonly System.Windows.Forms.Timer pickerTimer = new System.Windows.Forms.Timer { Interval=200 };
        string pending;
        DateTime until;
        bool busy;
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int key, ref int value, int size);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr param, IntPtr extra);

        public Widget()
        {
            Text="DofusPocket";
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            FormBorderStyle=FormBorderStyle.None;
            MaximizeBox=false;
            AutoScaleMode=AutoScaleMode.None;
            StartPosition=FormStartPosition.Manual;
            BackColor=Color.FromArgb(15,24,28);
            web.DefaultBackgroundColor=BackColor;
            web.Dock=DockStyle.Fill;
            Controls.Add(web);
            pickerTimer.Tick += PickWhenReady;
            Load += Init;
            FormClosing += (s,e) => {
                pickerTimer.Stop();
                try {
                    var r = WindowState==FormWindowState.Normal ? Bounds : RestoreBounds;
                    File.WriteAllText(Path.Combine(home,"position.txt"),string.Join(",",r.X,r.Y,r.Width,r.Height));
                } catch (Exception) { /* A read-only profile must not prevent closing. */ }
            };
            FormClosed += (s,e)=>pickerTimer.Dispose();
        }

        void PositionWindow()
        {
            var work=Screen.FromPoint(Cursor.Position).WorkingArea;
            Location=new Point(work.Right-320,work.Top+40);
            double scale=GetDpiForWindow(Handle)/96.0;
            MinimumSize=new Size((int)Math.Round(316*scale),(int)Math.Round(410*scale));
            MaximumSize=new Size((int)Math.Round(540*scale),(int)Math.Round(960*scale));
            int w=(int)Math.Round(356*scale), h=(int)Math.Round(554*scale);
            var rect=new Rectangle(work.Right-w-24,work.Top+Math.Max(0,(work.Height-h)/2),w,h);
            try {
                int[] a=File.ReadAllText(Path.Combine(home,"position.txt")).Split(',').Select(Int32.Parse).ToArray();
                if (a.Length==4 && a[2]>0 && a[3]>0) {
                    var saved=new Rectangle(a[0],a[1],a[2],a[3]);
                    var screen=Screen.FromRectangle(saved).WorkingArea;
                    if(screen.IntersectsWith(saved)) { rect=saved; work=screen; }
                }
            } catch (Exception) { }
            Size=new Size(Math.Min(work.Width,rect.Width),Math.Min(work.Height,rect.Height));
            Location=new Point(Math.Max(work.Left, Math.Min(rect.X,work.Right-Width)),
                               Math.Max(work.Top, Math.Min(rect.Y,work.Bottom-Height)));
            int rounded=2;
            DwmSetWindowAttribute(Handle,33,ref rounded,sizeof(int));
        }

        async void Init(object sender,EventArgs e)
        {
            try {
                Directory.CreateDirectory(home);
                PositionWindow();
                var dir=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app");
                if(!File.Exists(Path.Combine(dir,"index.html"))) throw new FileNotFoundException("Le dossier app est absent. Extrais toute l’archive ZIP.");
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(home,"WebView"));
                await web.EnsureCoreWebView2Async(env);
                var core=web.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping("pocket.local",dir,CoreWebView2HostResourceAccessKind.Deny);
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.AreBrowserAcceleratorKeysEnabled=false;
                core.Settings.IsNonClientRegionSupportEnabled=true;
                core.Settings.AreHostObjectsAllowed=false;
                web.AllowExternalDrop=false;
                core.NewWindowRequested+=(s,args)=>args.Handled=true;
                core.NavigationStarting+=(s,args)=>args.Cancel=args.Uri!=Origin+"index.html";
                core.WebMessageReceived+=Receive;
                core.Navigate(Origin+"index.html");
            } catch(Exception ex) {
                MessageBox.Show("Impossible de lancer DofusPocket. Extrais le ZIP complet et vérifie Microsoft Edge WebView2 Runtime.\n\n"+ex.Message,
                                Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        void Send(object msg)
        {
            if(!IsDisposed && !Disposing && !web.IsDisposed && web.CoreWebView2!=null)
                web.CoreWebView2.PostWebMessageAsJson(json.Serialize(msg));
        }

        async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e)
        {
            if(e.Source!=Origin+"index.html") return;
            try {
                var msg=json.Deserialize<Command>(e.WebMessageAsJson);
                switch(msg.type) {
                    case "pin": TopMost=msg.arg=="on"; break;
                    case "min": WindowState=FormWindowState.Minimized; break;
                    case "close": Close(); break;
                    case "resize":
                        ReleaseCapture();
                        SendMessage(Handle,0x0112,(IntPtr)0xF008,IntPtr.Zero);
                        break;
                    case "open":
                        if (msg.arg!=null && Regex.IsMatch(msg.arg,@"\A[a-z0-9_-]{1,230}\.html\z")) {
                            Process.Start(new ProcessStartInfo("https://www.dofuspourlesnoobs.com/"+msg.arg) {UseShellExecute=true});
                        }
                        break;
                    case "pick":
                        if(msg.arg!="d" && msg.arg!="q") return;
                        pending=msg.arg; until=DateTime.UtcNow.AddSeconds(30);
                        pickerTimer.Start(); break;
                    case "cancel": pickerTimer.Stop(); pending=null; break;
                    case "scan": await CaptureGame(msg); break;
                }
            } catch (Exception) {
                if(!IsDisposed) Send(new {type="error",text="Action indisponible. Vérifie la fenêtre du jeu ou ton navigateur."});
            }
        }

        async Task CaptureGame(Command cmd)
        {
            var seq=cmd.seq;
            if(busy || pending!=null || WindowState==FormWindowState.Minimized ||
               !Game.Active(out var handle,out var area)) {
                Send(new {type="idle",seq}); return;
            }
            busy=true;
            try {
                var mask=TopMost?Bounds:Rectangle.Empty;
                using(var d=Game.Copy(handle,Game.Target(area,cmd.d,true),mask))
                using(var q=Game.Copy(handle,Game.Target(area,cmd.q,false),mask))
                using(var j=cmd.q==null ? Game.Copy(handle,Game.Journal(area),mask) : null) {
                    var packet=await Task.Run(()=>new {type="frame",seq, d=Game.Encode(d),q=Game.Encode(q),
                        j=j==null?null:Game.Encode(j), game=handle.ToInt64().ToString()});
                    Send(packet);
                }
            } catch (Exception) { Send(new {type="idle",seq}); }
            finally { busy=false; }
        }

        void PickWhenReady(object sender,EventArgs args)
        {
            if (DateTime.UtcNow>until) {
                pickerTimer.Stop(); pending=null;
                Send(new {type="picked",reason="timeout"}); return;
            }
            if(!Game.Active(out var hwnd,out var area)) return;
            pickerTimer.Stop();
            string kind=pending;
            bool pinned=TopMost;
            RegionBox region=null;
            try {
                TopMost=false;
                using(var shot=Game.Copy(hwnd,area,Rectangle.Empty))
                using(var overlay=new RegionPicker(shot,area,kind=="d")) {
                    if(overlay.ShowDialog()==DialogResult.OK) region=overlay.Selection;
                }
            } catch (Exception) { }
            finally { TopMost=pinned; pending=null; }
            if (!IsDisposed) {
                Activate();
                Send(new {type="picked",kind,region});
            }
        }
    }
}
