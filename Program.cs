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
            if(UpdateAgent.StartNewer()) return;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool restart;
            using (var guard = new Mutex(true,@"Local\DofusPocket.v1",out var first)) {
                if (!first) {
                    MessageBox.Show("DofusPocket est déjà ouvert dans ta barre des tâches.", "DofusPocket");
                    return;
                }
                var widget=new Widget();
                Application.Run(widget);
                restart=widget.RestartForUpdate;
                guard.ReleaseMutex();
            }
            // Launch only on an explicit click, after releasing the instance lock.
            if(restart && !UpdateAgent.StartNewer())
                MessageBox.Show("Impossible de démarrer la mise à jour. Rouvre DofusPocket avec ton raccourci habituel.","DofusPocket");
        }
    }

    public sealed class Command
    {
        public string type { get; set; }
        public string arg { get; set; }
        public int seq { get; set; }
        public int step { get; set; }
        public int index { get; set; }
        public bool up { get; set; }
        public int[] keys { get; set; }
        public string target { get; set; }
        public bool resetStock { get; set; }
        public bool armed { get; set; }
        public bool playing { get; set; }
        public bool aim { get; set; }
        public int turns { get; set; }
        public RegionBox h { get; set; }
        public RegionBox t { get; set; }
        public int previous { get; set; }
        public int next { get; set; }
        public bool enabled { get; set; }
        public RegionBox d { get; set; }
        public RegionBox q { get; set; }
        public RegionBox a { get; set; }
        public RegionBox i { get; set; }
        public RegionBox c { get; set; }
    }

    internal sealed partial class Widget : Form
    {
        const string Origin = "https://pocket.local/";
        readonly string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DofusPocket");
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength=50000000 };
        readonly WebView2 web = new WebView2();
        readonly ArchiSound archiSound = new ArchiSound();
        readonly System.Windows.Forms.Timer pickerTimer = new System.Windows.Forms.Timer { Interval=200 };
        string pending;
        Character styleTarget;
        DateTime until;
        bool busy, combatBusy, wide, refreshingHuz;
        Rectangle compact;
        BookWindow book;
        IntPtr activeWindow;
        bool watching;
        Rotation rotation;
        CancellationTokenSource updating=null;
        internal bool RestartForUpdate { get; private set; }
        readonly System.Windows.Forms.Timer foreground = new System.Windows.Forms.Timer { Interval=160 };
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int key, ref int value, int size);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr param, IntPtr extra);

        public Widget(string profile=null)
        {
            if(profile!=null) home=profile;
            Text="DofusPocket";
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            FormBorderStyle=FormBorderStyle.None;
            MaximizeBox=false;
            AutoScaleMode=AutoScaleMode.None;
            StartPosition=FormStartPosition.Manual;
            BackColor=Color.FromArgb(23,17,40);
            web.DefaultBackgroundColor=BackColor;
            web.Dock=DockStyle.Fill;
            Controls.Add(web);
            pickerTimer.Tick += PickWhenReady;
            spellTimer.Tick += HoverSpell;
            foreground.Tick += (s,e) => {
                rotation?.Refresh(false);
                if(!watching || (WindowState==FormWindowState.Minimized && panes.Count==0) || Game.GetForegroundWindow()==activeWindow) return;
                if(Game.Active(out var win,out _)) {
                    activeWindow=win;
                    Send(new {type="active",game=win.ToInt64().ToString()});
                }
            };
            Load += Init;
            FormClosing += (s,e) => {
                heldKey.Dispose();
                mobile?.Dispose(); mobile=null;
                StopHover();
                pickerTimer.Stop();
                StopHint(true);hint?.Dispose();spellTimer.Dispose();
                foreground.Stop();
                updating?.Cancel();
                rotation?.Dispose();
                book?.Close();
                foreach(var f in panes.Values.ToArray()) f.Close();
                try {
                    var r = wide || mini ? compact : WindowState==FormWindowState.Normal ? Bounds : RestoreBounds;
                    File.WriteAllText(Path.Combine(home,"position.txt"),string.Join(",",r.X,r.Y,r.Width,r.Height));
                } catch (Exception) { /* A read-only profile must not prevent closing. */ }
            };
            FormClosed += (s,e)=>{pickerTimer.Dispose(); foreground.Dispose(); archiSound.Dispose();};
        }

        protected override void WndProc(ref Message m)
        {
            if(m.Msg==0x0312 && rotation!=null) { // WM_HOTKEY
                long packed=m.LParam.ToInt64();
                int chord=(int)((packed>>16)&255) | ((int)(packed&7)<<8);
                rotation.HotKey(m.WParam.ToInt32(),chord);
                return;
            }
            base.WndProc(ref m);
        }

        void PositionWindow()
        {
            var work=Screen.FromPoint(Cursor.Position).WorkingArea;
            Location=new Point(work.Right-320,work.Top+40);
            double scale=GetDpiForWindow(Handle)/96.0;
            MinimumSize=new Size((int)Math.Round(400*scale),(int)Math.Round(410*scale));
            MaximumSize=new Size((int)Math.Round(540*scale),(int)Math.Round(960*scale));
            int w=(int)Math.Round(424*scale), h=(int)Math.Round(554*scale);
            var rect=new Rectangle(work.Right-w-24,work.Top+Math.Max(0,(work.Height-h)/2),w,h);
            try {
                int[] a=File.ReadAllText(Path.Combine(home,"position.txt")).Split(',').Select(Int32.Parse).ToArray();
                if (a.Length==4 && a[2]>0 && a[3]>0) {
                    int extra=a[2]<MinimumSize.Width ? w-a[2] : 0;
                    var saved=new Rectangle(a[0]-extra,a[1],a[2]+extra,a[3]);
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

        void SetLayout(string layout)
        {
            bool expand=layout=="wide",tiny=layout=="mini";
            if(wide==expand && mini==tiny) return;
            var work=Screen.FromRectangle(Bounds).WorkingArea;
            double dpi=GetDpiForWindow(Handle)/96.0;
            Size Sized(int w,int h) => new Size(Math.Min(work.Width,(int)Math.Round(w*dpi)),
                                               Math.Min(work.Height,(int)Math.Round(h*dpi)));
            var old=Bounds;
            if(!wide && !mini) compact=old;
            bool right=old.Left+old.Width/2 > work.Left+work.Width/2;
            wide=expand; mini=tiny;
            MinimumSize=MaximumSize=Size.Empty;
            MaximumSize=mini ? Sized(318,114) : wide ? Sized(1300,1300) : Sized(540,960);
            MinimumSize=mini ? Sized(318,114) : wide ? Sized(590,490) : Sized(400,410);
            Size=mini ? Sized(318,114) : wide ? Sized(802,Math.Max(900,(int)(old.Height/dpi))) : compact.Size;
            int x=right ? old.Right-Width : old.Left;
            int y=old.Top+(old.Height-Height)/2;
            Location=new Point(Math.Max(work.Left,Math.Min(x,work.Right-Width)),
                               Math.Max(work.Top,Math.Min(y,work.Bottom-Height)));
            if(!wide && !mini && work.Contains(compact) && old.Contains(new Point(compact.Left+compact.Width/2,compact.Top+compact.Height/2)))
                Location=compact.Location;
        }

        async Task RefreshHuz()
        {
            if(refreshingHuz) return;
            refreshingHuz=true;
            const string url="https://huzounet.fr/api/equipments?where%5Bmode%5D%5Bequals%5D=pvm&limit=1500&depth=0&sort=id";
            string content=null;
            try {
                using(var handler=new System.Net.Http.HttpClientHandler { AllowAutoRedirect=false,UseCookies=false })
                using(var client=new System.Net.Http.HttpClient(handler) {
                    Timeout=TimeSpan.FromSeconds(35), MaxResponseContentBufferSize=8*1024*1024 }) {
                    var bytes=await client.GetByteArrayAsync(url);
                    content=System.Text.Encoding.UTF8.GetString(bytes);
                }
            } catch(Exception) { /* The offline catalogue stays available. */ }
            finally { refreshingHuz=false; }
            Send(new {type="huz",content});
        }

        async Task ReadRequirements(Command cmd)
        {
            // Only the selected public guide path leaves the widget.
            var seq=cmd.seq;
            string section=null;
            if(cmd.arg!=null && Regex.IsMatch(cmd.arg,@"\A[a-z0-9_-]{1,230}\.html\z")) {
                try {
                    using(var handler=new System.Net.Http.HttpClientHandler { AllowAutoRedirect=false,UseCookies=false })
                    using(var client=new System.Net.Http.HttpClient(handler) {
                        Timeout=TimeSpan.FromSeconds(9),MaxResponseContentBufferSize=3*1024*1024 }) {
                        var bytes=await client.GetByteArrayAsync("https://www.dofuspourlesnoobs.com/"+cmd.arg);
                        var text=System.Text.Encoding.UTF8.GetString(bytes);
                        var marker=Regex.Match(text,@"(?:[àa]|&agrave;)\s+pr(?:é|&eacute;)voir\s*:?",RegexOptions.IgnoreCase);
                        if(marker.Success) {
                            int length=Math.Min(50000,text.Length-marker.Index);
                            section=System.Net.WebUtility.HtmlDecode(text.Substring(marker.Index,length));
                        }
                    }
                } catch(Exception) { /* Keep the bundled objectives available offline. */ }
            }
            Send(new {type="requirements",seq,section});
        }

        void ImportBook(string url)
        {
            if(!BookWindow.Valid(url)) {Send(new {type="bookError"});return;}
            book?.Close();
            var page=new BookWindow(home,url,Send);
            book=page;
            page.FormClosed+=(s,e)=>{if(book==page) book=null;};
            page.Show(this);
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
                Configure(core);
                web.AllowExternalDrop=false;
                core.NewWindowRequested+=OpenPane;
                core.NavigationStarting+=(s,args)=>args.Cancel=args.Uri!=Origin+"index.html";
                core.WebMessageReceived+=Receive;
                // This folder is independent of the extracted ZIP and WebView cache.
                foreach(var file in new[]{"accounts.json","accounts.bak"}) {
                    try {
                        var path=Path.Combine(home,file);
                        if(!File.Exists(path)) continue;
                        var raw=File.ReadAllText(path);
                        json.DeserializeObject(raw);
                        await core.AddScriptToExecuteOnDocumentCreatedAsync("window.pocketArchive="+json.Serialize(raw)+";");
                        break;
                    } catch(IOException) {} catch(ArgumentException) {} catch(InvalidOperationException) {}
                }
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

        async Task Updates(string mode)
        {
            void Report(string phase,string text,Version next=null)
                => Send(new {type="updateState",phase,text,version=next?.ToString(3),automatic=mode=="auto"});
#if POCKET_SMOKE
            Report("current","Vérification désactivée pour les tests Windows.");
            await Task.CompletedTask;
#else
            if(mode=="off"){
                updating?.Cancel();
                updating=null;
                UpdateAgent.CancelPending();
                Report("idle","Mise à jour automatique désactivée.");
                return;
            }
            if(mode=="restart" && updating==null){
                try{
                    if(UpdateAgent.Ready()!=null){
                        RestartForUpdate=true;
                        Close();
                        return;
                    }
                }catch(Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is BadImageFormatException){ }
                Report("error","Mise à jour indisponible. Relance la vérification.");
                return;
            }
            if(updating!=null || !(mode=="auto" || mode=="manual" || mode=="install")) return;
            using(var cancel=new CancellationTokenSource()){
                updating=cancel;
                try{
                    await UpdateAgent.Check(mode,(phase,text,next)=>{
                        if(!cancel.IsCancellationRequested) Report(phase,text,next);
                    },cancel.Token);
                }catch(InvalidDataException){if(!cancel.IsCancellationRequested) Report("error","Archive refusée. Version actuelle conservée.");}
                catch(Exception){if(!cancel.IsCancellationRequested) Report("error","Vérification impossible. Réessaie plus tard.");}
                finally{if(updating==cancel) updating=null;}
            }
#endif
        }

        async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e)
        {
            if(e.Source!=Origin+"index.html") return;
            try {
                var msg=json.Deserialize<Command>(e.WebMessageAsJson);
                switch(msg.type) {
                    case "updates": await Updates(msg.arg); break;
                    case "pin":
                        TopMost=msg.arg=="on";
                        foreach(var f in panes.Values) f.TopMost=TopMost;
                        break;
                    case "opacity":
                        if(int.TryParse(msg.arg,out int opacity)){
                            Opacity=Math.Max(.30,Math.Min(1,opacity/100.0));
                            foreach(var f in panes.Values) f.Opacity=Opacity;
                        }
                        break;
                    case "raise":
                        if(msg.arg=="main") {if(WindowState==FormWindowState.Minimized) WindowState=FormWindowState.Normal;Activate();}
                        else if(panes.TryGetValue(msg.arg,out var pane)){
                            if(pane.WindowState==FormWindowState.Minimized) pane.WindowState=FormWindowState.Normal;
                            pane.Activate();
                        }
                        break;
                    case "sizePane":
                        if(panes.TryGetValue(msg.arg,out var window)) ResizeFromGrip(window);
                        break;
                    case "chime":
                        if(int.TryParse(msg.arg,out int volume)){
                            try { archiSound.Play(volume); }
                            catch(Exception) { Send(new {type="error",text="Impossible de jouer le son de l’archimonstre."}); }
                        }
                        break;
                    case "layout": SetLayout(msg.arg); break;
                    case "saveAccounts":
                        try {
                            var file=Path.Combine(home,"accounts.json");
                            var temp=Path.Combine(home,"accounts.tmp");
                            if(msg.arg==null || msg.arg.Length>6000000) throw new IOException();
                            json.DeserializeObject(msg.arg);
                            File.WriteAllText(temp,msg.arg);
                            if(File.Exists(file)) File.Replace(temp,file,Path.Combine(home,"accounts.bak"));
                            else File.Move(temp,file);
                            // The recovery copy must not resurrect cleared inventories.
                            if(msg.resetStock) File.Copy(file,Path.Combine(home,"accounts.bak"),true);
                        } catch(Exception) {
                            Send(new {type="error",text="Copie de sauvegarde impossible. Vérifie le dossier DofusPocket dans AppData."});
                        }
                        break;
                    case "hare": SetHint(msg); break;
                    case "watch": watching=msg.arg=="on"; if(!watching) StopHint(true); break;
                    case "party":
                        rotation?.Dispose();
                        rotation=new Rotation(this,home,Send);
                        rotation.Refresh(true);
                        foreground.Start(); break;
                    case "mobile": MobileConfigure(msg); break;
                    case "mobileKeys":
                        if(mobile!=null && ValidKeys(msg.keys)) {
                            heldKey.Stop();
                            mobileConfig.keys=msg.keys;
                            phone.Issue("keys changed");
                        }
                        break;
                    case "clearSpellIcons": ClearSpellIcons(); break;
                    case "move": rotation?.Move(msg.arg,msg.target); break;
                    case "focus": rotation?.Select(msg.arg); break;
                    case "closeGames": rotation?.CloseGames(msg.seq); break;
                    case "ko": rotation?.SetKo(msg.arg,msg.target,msg.enabled); break;
                    case "finishFight": rotation?.FinishFight(); break;
                    case "binding": rotation?.Binding(msg.arg=="on"); break;
                    case "keys": rotation?.Configure(msg.previous,msg.next,msg.enabled); break;
                    case "refreshHuz": await RefreshHuz(); break;
                    case "requirements": await ReadRequirements(msg); break;
                    case "visitHuz":
                        Process.Start(new ProcessStartInfo("https://huzounet.fr/equipments") { UseShellExecute=true });
                        break;
                    case "visitBook":
                        if(BookWindow.Valid(msg.arg))
                            Process.Start(new ProcessStartInfo(msg.arg) { UseShellExecute=true });
                        break;
                    case "book": ImportBook(msg.arg); break;
                    case "bookDone": book?.Finish(); break;
                    case "min": WindowState=FormWindowState.Minimized; break;
                    case "close": Close(); break;
                    case "resize":
                        if(!mini) ResizeFromGrip(this);
                        break;
                    case "open":
                        if (msg.arg!=null && Regex.IsMatch(msg.arg,@"\A[a-z0-9_-]{1,230}\.html\z")) {
                            Process.Start(new ProcessStartInfo("https://www.dofuspourlesnoobs.com/"+msg.arg) {UseShellExecute=true});
                        }
                        break;
                    case "pick":
                        if(msg.arg!="d" && msg.arg!="q" && msg.arg!="i" && msg.arg!="a" && msg.arg!="c" &&
                            msg.arg!="s" && msg.arg!="v" && msg.arg!="h" && msg.arg!="t") return;
                        styleTarget=null;
                        if(msg.arg=="s" && !string.IsNullOrEmpty(msg.target)) {
                            styleTarget=Game.Windows().Find(c=>c.id==msg.target);
                            if(IconOwner(styleTarget)==null) {
                                Send(new {type="picked",kind="s",note="Fenêtre indisponible. Relance la sélection."});
                                break;
                            }
                            Game.Focus(styleTarget.Handle);
                        }
                        pending=msg.arg; until=DateTime.UtcNow.AddSeconds(30);
                        pickerTimer.Start(); break;
                    case "cancel": pickerTimer.Stop(); pending=null; break;
                    case "scan": await CaptureGame(msg); break;
                    case "hover": await HoverCommand(msg); break;
                    case "archiScan": await CaptureArchi(msg); break;
                    case "combatScan": await CaptureCombat(msg); break;
                    case "marketScan": await CaptureMarket(msg); break;
                    case "hareScan": await CaptureTurn(msg); break;
                }
            } catch (Exception) {
                if(!IsDisposed) Send(new {type="error",text="Action indisponible. Vérifie la fenêtre du jeu ou ton navigateur."});
            }
        }

        // A short combat message may scroll off while a guide is still being read.
        // Capture independently of the current tab, only on the active game.
        async Task CaptureCombat(Command cmd)
        {
            var seq=cmd.seq;
            var idle=new {type="combatFrame",seq};
            if(!watching || combatBusy || pending!=null || (WindowState==FormWindowState.Minimized && panes.Count==0) ||
               !Game.Active(out var handle,out var area)) {
                Send(idle);return;
            }
            combatBusy=true;
            try {
                var mask=Covers();
                var game=handle.ToInt64().ToString();
                using(var panel=Game.Copy(handle,Game.CombatPanel(area),mask))
                using(var custom=cmd.c!=null && cmd.c.Valid() ? Game.Copy(handle,cmd.c.At(area),mask) : null)
                using(var result=cmd.enabled ? Game.Copy(handle,Game.CombatResult(area),mask) : null) {
                    var packet=await Task.Run(()=>new {type="combatFrame",seq,game,
                        panel=Game.Encode(panel),log=custom==null?null:Game.Encode(custom),
                        checkEnd=cmd.enabled,result=Game.MayShowResult(result)?Game.Encode(result):null});
                    if(watching && pending==null && Game.GetForegroundWindow()==handle) Send(packet);
                    else Send(idle);
                }
            } catch(Exception) { Send(idle); }
            finally { combatBusy=false; }
        }

        async Task CaptureGame(Command cmd)
        {
            var seq=cmd.seq;
            if(busy || pending!=null || (WindowState==FormWindowState.Minimized && panes.Count==0) ||
               !Game.Active(out var handle,out var area)) {
                Send(new {type="idle",seq}); return;
            }
            busy=true;
            try {
                var mask=Covers();
                activeWindow=handle;
                var game=handle.ToInt64().ToString();
                object packet;
                if(cmd.arg=="collection") {
                    using(var image=Game.Copy(handle,area,mask))
                        packet=await Task.Run(()=>new {type="collectionFrame",seq,game,inv=Game.Equipment(image)});
                    var name=Game.Windows().SingleOrDefault(w=>w.id==game)?.name;
                    if(string.IsNullOrEmpty(name) || !string.Equals(name,cmd.target,StringComparison.OrdinalIgnoreCase)) {
                        Send(new {type="idle",seq});return;
                    }
                } else if(cmd.arg=="stuff") {
                    var inventory=cmd.i!=null && cmd.i.Valid() ? cmd.i.At(area) : area;
                    using(var image=Game.Copy(handle,inventory,mask))
                        packet=await Task.Run(()=>new {type="frame",seq,game,inv=Game.Equipment(image)});
                } else {
                    using(var d=Game.Copy(handle,Game.Target(area,cmd.d,true),mask))
                    using(var q=Game.Copy(handle,Game.Target(area,cmd.q,false),mask))
                    using(var j=Game.Copy(handle,Game.Journal(area),mask))
                    using(var a=cmd.a!=null && cmd.a.Valid()?Game.Copy(handle,cmd.a.At(area),mask):null) {
                        packet=await Task.Run(()=>new {type="frame",seq,game,d=Game.Encode(d),q=Game.Encode(q),
                            j=Game.Encode(j),a=a==null?null:Game.Encode(a)});
                    }
                }
                if(handle==activeWindow && Game.GetForegroundWindow()==handle) Send(packet);
                else Send(new {type="idle",seq});
            } catch (Exception) { Send(new {type="idle",seq}); }
            finally { busy=false; }
        }

        void PickWhenReady(object sender,EventArgs args)
        {
            if (DateTime.UtcNow>until) {
                var expired=pending;pickerTimer.Stop(); pending=null;
                Send(new {type="picked",kind=expired,reason="timeout"}); return;
            }
            if(!Game.Active(out var hwnd,out var area)) return;
            pickerTimer.Stop();
            string kind=pending;
            var expected=styleTarget;styleTarget=null;
            bool pinned=TopMost;
            RegionBox region=null;
            Bitmap bar=null;
            Character character=null;
            string note="Sélection annulée. Apparence inchangée.";
            try {
                TopMost=false;
                if(kind=="s"){
                    character=Game.Windows().Find(c=>c.Handle==hwnd);
                    if(expected!=null && (expected.Handle!=hwnd || IconOwner(expected)!=IconOwner(character) ||
                        expected.ProcessId!=character.ProcessId)) {
                        note="Mauvaise fenêtre. Relance la sélection pour "+expected.name+".";
                        throw new InvalidOperationException();
                    }
                }
                using(var shot=Game.Copy(hwnd,area,kind=="s"?Covers():Array.Empty<Rectangle>()))
                using(var overlay=new RegionPicker(shot,area,kind)) {
                    if(overlay.ShowDialog()==DialogResult.OK)region=overlay.Selection;
                    if(kind=="s" && region!=null){
                        var r=region.At(new Rectangle(Point.Empty,shot.Size));
                        if(IconOwner(character)==null || !Game.Windows().Any(c=>c.Handle==hwnd &&
                            c.ProcessId==character.ProcessId && IconOwner(c)==IconOwner(character)))
                            note="Sélectionne une fenêtre avec un personnage connecté.";
                        else if(r.Width<144 || r.Height<24 || r.Width<4.8*r.Height || r.Width>7.3*r.Height)
                            note="Encadre uniquement les 12 × 2 cases de sorts. Apparence inchangée.";
                        else {
                            bar=shot.Clone(r,shot.PixelFormat);
                            note=character.name+" · Identification des sorts…";
                        }
                    }
                }
            } catch (Exception) { }
            finally { TopMost=pinned; pending=null; }
            if (!IsDisposed) {
                Activate();
                Send(new {type="picked",kind,region,note});
                if(bar!=null)BuildStyle(character,bar);
            } else {
                bar?.Dispose();
            }
        }
    }
}
