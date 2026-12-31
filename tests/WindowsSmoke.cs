// Built only in the isolated Windows CI output, never in DofusPocket.exe.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

namespace DofusPocket
{
    internal static class WindowsSmoke
    {
        [STAThread]
        static int Main()
        {
            Application.EnableVisualStyles();
            MobileSmoke.Run();
            Application.SetCompatibleTextRenderingDefault(false);
            var result=1;
            var profile=System.IO.Path.Combine(System.IO.Path.GetTempPath(),Guid.NewGuid().ToString());
            var widget=new Widget(profile);
            var limit=new System.Threading.Timer(_=>{
                Console.Error.WriteLine("Timeout waiting for WebView2 or OCR.");
                Environment.Exit(2);
            },null,105000,System.Threading.Timeout.Infinite);
            widget.Shown += async (s,e)=>{
                try {
                    var web=widget.Controls.OfType<WebView2>().Single();
                    await Wait(web,"typeof guides !== 'undefined' && guides.length>1500 && document.querySelector('#toggle svg')!==null");
                    var version=typeof(Widget).Assembly.GetName().Version;
                    string label="v"+version.ToString(version.Build>0?3:2);
                    await Wait(web,"$('version').textContent==='"+label+"' && $('version').nextElementSibling.matches('.status')");
                    if(!widget.TopMost) throw new Exception("Initial topmost message was not received.");
                    await web.ExecuteScriptAsync("document.querySelector('#pin').click()");
                    for(int k=0;k<20 && widget.TopMost;k++) await Task.Delay(100);
                    if(widget.TopMost) throw new Exception("Pin toggle did not reach Windows.");
                    var game = new Rectangle(-1600,20,1440,900);
                    var crop = RegionBox.From(new Rectangle(300,90,450,180),game.Size).At(game);
                    if(crop != new Rectangle(-1300,110,450,180)) throw new Exception("Bad client crop.");
                    // Off-centre and negative monitor coordinates must round-trip.
                    var desktop=new Rectangle(-5120,-300,7680,1800);
                    foreach(var point in new[]{desktop.Location,new Point(-2805,170),new Point(0,0),new Point(2559,1499)}){
                        var mouse=Widget.MouseMoveAt(point,desktop);
                        var actual=new Point(desktop.Left+(int)((long)mouse.x*desktop.Width/65536),
                                             desktop.Top+(int)((long)mouse.y*desktop.Height/65536));
                        if(actual!=point || mouse.flags!=0xe001 || mouse.type!=0 || mouse.delta!=0 ||
                           System.Runtime.InteropServices.Marshal.SizeOf(mouse)!=40)
                            throw new Exception("Wrong virtual-desktop mouse event.");
                    }
                    var slot=new Rectangle(240,200,55,55);
                    if(!Widget.HoverCell(RegionBox.From(slot,game.Size),game,out var mapped) ||
                        mapped.Location!=new Point(-1360,220) ||
                        Widget.HoverCell(new RegionBox{x=.9,y=.9,w=.4,h=.4},game,out _) ||
                        Widget.HoverCell(new RegionBox{x=.2,y=.2,w=.1,h=.01},game,out _))
                        throw new Exception("Invalid pointer target.");
                    using(var page=new Bitmap(game.Width,game.Height))
                    using(var paint=Graphics.FromImage(page)){
                        paint.Clear(Color.DarkSlateBlue);
                        paint.FillEllipse(Brushes.Gold,248,209,35,35);
                        using(var live=page.Clone(slot,page.PixelFormat)){
                            if(!Widget.StillHere(page,slot,live)) throw new Exception("Stable slot rejected.");
                            using(var changed=Graphics.FromImage(live)) changed.Clear(Color.DarkSlateBlue);
                            if(Widget.StillHere(page,slot,live)) throw new Exception("Changed slot accepted.");
                        }
                    }
                    Console.WriteLine("Hover window mapping and slot checks OK.");
                    // Concrete DPLN diagram: hover above the player, aim left.
                    var origin=new Point(291,238);
                    var now=DateTime.UtcNow;
                    var early=new Widget.OriginCell {center=origin,pressedAt=now};
                    early.Begin(1,true,now.AddMilliseconds(200));
                    if(early.center!=origin) throw new Exception("Lost shortcut just before turn start.");
                    early.Begin(2,true,now.AddMilliseconds(400));
                    if(early.center!=null) throw new Exception("Reused previous turn position.");
                    early.Begin(3,false,now.AddSeconds(1));
                    early.center=origin;early.pressedAt=now.AddSeconds(2);
                    early.Begin(4,true,now.AddSeconds(5));
                    if(early.center!=null) throw new Exception("Reused stale shortcut.");
                    var above=new Point(291,150);
                    var left=new Point(115,238);
                    if(SpellGrid.Project(origin,above,88,3)!=left ||
                       SpellGrid.Project(origin,left,88,1)!=above ||
                       SpellGrid.Project(origin,above,88,2)!=new Point(291,326) ||
                       SpellGrid.Calibrate(origin,new Point(335,260),79,1100)!=88 ||
                       SpellGrid.Calibrate(origin,origin,79,1100)!=79)
                        throw new Exception("Wrong confusion or cell calibration.");
                    for(int i=0;i<4;i++) {
                        var target=new Point(247,304);
                        var aimed=SpellGrid.Project(origin,target,88,i);
                        if(SpellGrid.Project(origin,aimed,88,(4-i)%4)!=target)
                            throw new Exception("Non-axial cast did not round trip.");
                    }
                    using(var hint=new SpellHint()){
                        var beforeHint=Game.GetForegroundWindow();
                        hint.Display(new Point(240,270),88,"Viser ici",Color.LightGreen);
                        hint.Refresh();
                        if(!hint.Displayed) throw new Exception("Overlay not visible.");
                        if(Game.GetForegroundWindow()!=beforeHint) throw new Exception("Overlay stole focus.");
                        hint.Display(new Point(360,220),100,"Impact ici",Color.Yellow);
                        if(!hint.Displayed || Game.GetForegroundWindow()!=beforeHint)
                            throw new Exception("Overlay moved the focus.");
                        hint.Dismiss();
                        if(hint.Displayed || Game.GetForegroundWindow()!=beforeHint)
                            throw new Exception("Overlay did not hide cleanly.");
                    }
                    Console.WriteLine("Harebourg geometry, zoom and passive overlay OK.");
                    // Synthetic pixels only, sent over the same WebView2 bridge as game frames.
                    await web.ExecuteScriptAsync("cancelScan(); cycle=61; inFlight=true;");
                    var message=new {type="frame", seq=61,game="test",d=Sample("Cour du Bouftou Royal"),q=Sample("Le tour du monde")};
                    web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(message));
                    await Wait(web,"document.getElementById('dungeonTitle').textContent==='Cour du Bouftou Royal' && document.querySelector('#questList span')?.textContent==='Le tour du monde'");
                    var size=widget.Size;
                    web.CoreWebView2.PostWebMessageAsJson("{\"type\":\"active\",\"game\":\"second\"}");
                    await Wait(web,"game==='second' && $('dungeonTitle').textContent==='Cour du Bouftou Royal' && $('qtip').hidden && document.querySelector('#questList span')?.textContent==='Le tour du monde'");
                    // Repeated blank frames must not time out a usable guide.
                    for(int seq=65;seq<=66;seq++) {
                        await web.ExecuteScriptAsync($"cancelScan();cycle={seq};inFlight=true;");
                        var blank=new {type="frame",seq,game="second",d=Sample(""),q=Sample("")};
                        web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(blank));
                        await Wait(web,"!inFlight && $('qtip').hidden && document.querySelector('#questList span')?.textContent==='Le tour du monde'");
                    }
                    await web.ExecuteScriptAsync("cancelScan();cycle=67;inFlight=true;");
                    var updated=new {type="frame",seq=67,game="second",d=Sample(""),q=Sample("Naissance d'une vocation")};
                    web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(updated));
                    await Wait(web,"!inFlight && detected.q.length===1 && detected.q[0].path==='naissance-dune-vocation.html'");
                    await web.ExecuteScriptAsync("document.querySelector('#tabStuff').click()");
                    await Wait(web,"innerWidth>=575 && document.querySelectorAll('.piece').length===32");
                    if(widget.Width<=size.Width) throw new Exception("Stuff view did not expand.");
                    await web.ExecuteScriptAsync("cancelScan();cycle=79;inFlight=true;");
                    using(var inv=new Bitmap(1700,900)) {
                        using(var g=Graphics.FromImage(inv)) g.Clear(Color.DarkSlateGray);
                        var frame=new {type="frame",seq=79,game="second",inv=Game.Equipment(inv)};
                        web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(frame));
                    }
                    await Wait(web,"document.getElementById('state').textContent.includes('Inventaire non visible')");
                    await CheckBook(widget);
                    await web.ExecuteScriptAsync("$('pickHuz').click()");
                    await Wait(web,"$('huzLevel').options.length>=11 && !document.querySelector('.huzResult')");
                    await web.ExecuteScriptAsync("$('huzLevel').value='200';$('huzLevel').dispatchEvent(new Event('change'));document.querySelector('.huzResult').click()");
                    await Wait(web,"!$('huzSource').hidden && $('goalCount').textContent==='16 / 16'");
                    await Wait(web,"$('buyCount').textContent==='16' && $('buyPanel').open && !$('buyPanel').hidden");
                    await web.ExecuteScriptAsync("Stuff.accept({readings:Inventory.slots.map((_,i)=>({id:i===0?settings.goal[i]:null,candidates:[]})),bag:[settings.goal[1]]})");
                    await Wait(web,"$('buyCount').textContent==='14' && !$('clearLive').disabled");
                    await web.ExecuteScriptAsync("$('clearLive').click();$('acceptLive').click()");
                    await Wait(web,"$('buyCount').textContent==='16' && $('clearLive').disabled && $('clearBag').disabled && !$('huzSource').hidden");
                    if(!BookWindow.Valid(new JavaScriptSerializer().Deserialize<string>(await web.ExecuteScriptAsync("$('bookLink').value"))))
                        throw new Exception("Missing Huz DofusBook link.");
                    await web.ExecuteScriptAsync("document.getElementById('tabGuides').click()");
                    await Wait(web,"innerWidth<550 && view==='guides'");
                    if(widget.Size!=size) throw new Exception("Compact size was not restored.");
                    await Wait(web,"!!Vault.journal && Vault.catalog.size>1000");
                    await web.ExecuteScriptAsync("$('linkedQuests').click()");
                    await Wait(web,"$('errandBox').open && $('errandBody').textContent.includes('Revenons à nos bouftons')");
                    await web.ExecuteScriptAsync("$('closeErrand').click();$('query').value='regrets eternailes';drawSearch()");
                    await Wait(web,"!!document.querySelector('#results .cart')");
                    await web.ExecuteScriptAsync("document.querySelector('#results .cart').click()");
                    await Wait(web,"$('errandBox').open && $('errandBody').textContent.includes('Tige de Bambouto')");
                    await web.ExecuteScriptAsync("document.querySelector('#errandActions .primary').click()");
                    await Wait(web,"view==='list' && document.querySelector('#rows .copyItem')?.textContent==='Tige de Bambouto'");
                    await web.ExecuteScriptAsync("$('sessionLink').click()");
                    await Wait(web,"view==='stats' && innerWidth>=575");
                    await web.ExecuteScriptAsync(@"(()=>{
                        const now=Date.now();
                        Session.observe({fighting:true},'Premier',now-57000);
                        Session.observe({fighting:true},'Second',now-56000);
                        Session.observe({ended:true,report:{ms:57000,outcome:'win'}},'Premier',now);
                        document.querySelector('[data-stat=records]').click();
                    })()");
                    await Wait(web,"$('sessionLog').textContent.includes('00:57') && $('sessionLog').textContent.includes('Cour du Bouftou Royal')");
                    await web.ExecuteScriptAsync("$('tabProgress').click()");
                    await Wait(web,"Array.from(document.querySelectorAll('.egg-card')).some(b=>b.textContent.includes('Dofus des Veilleurs') && b.querySelector('img')?.naturalWidth>0)");
                    await web.ExecuteScriptAsync("$('huntsView').click()");
                    await Wait(web,@"document.querySelectorAll('.hunt-zone').length===119 &&
                        document.querySelectorAll('.hunt-row').length===491 &&
                        new Set(Array.from(document.querySelectorAll('.hunt-row'),row=>row.dataset.monster)).size===306");
                    await web.ExecuteScriptAsync("document.querySelector('.hunt-row[data-monster=\"2310\"] input').click()");
                    await Wait(web,@"$('huntOcre').textContent==='1 / 286' && $('huntTotal').textContent==='1' &&
                        document.querySelectorAll('.hunt-row input:checked').length===3");
                    await web.ExecuteScriptAsync("$('tabGuides').click();$('clear').click()");
                    await Wait(web,"innerWidth<550 && view==='guides'");
                    Console.WriteLine("Windows widget, OCR, focus, equipment, shopping, timer, records and isolated import OK.");
                    using(var full=ArchiSound.Clip(100))
                    using(var half=ArchiSound.Clip(50))
                    using(var sound=new System.Media.SoundPlayer(half)){
                        sound.Load();
                        var a=full.ToArray();
                        var b=half.ToArray();
                        if(!sound.IsLoadCompleted || a.Length!=b.Length || a.Length<64044 ||
                            !a.Take(44).SequenceEqual(b.Take(44))) throw new Exception("Invalid alert WAV.");
                        int peak=0;
                        for(int i=44;i<a.Length;i+=2){
                            int sample=BitConverter.ToInt16(a,i);
                            peak=Math.Max(peak,Math.Abs(sample));
                            if(BitConverter.ToInt16(b,i)!=sample/2) throw new Exception("Wrong volume.");
                        }
                        if(peak<3000 || peak>=32767) throw new Exception("Bad alert level.");
                        Console.WriteLine("Embedded archimonster chime and volume OK.");
                    }
                    UpdateSmoke.Run(profile);
                    await web.ExecuteScriptAsync("$('version').click()");
                    await Wait(web,"$('version').textContent==='À jour' && !$('version').disabled");
                    // Load both catalogues and the stock worker through the actual
                    // WebView2 virtual host, without sending any game screenshots.
                    await web.ExecuteScriptAsync(@"(()=>{
                        const w=new Worker('stock-worker.js');
                        w.onmessage=e=>{window.bankLoaded=e.data.rows===null;w.terminate();};
                        w.postMessage({frame:new ImageData(300,200),paired:true});
                    })()");
                    await Wait(web,"window.bankLoaded===true");
                    Console.WriteLine("Update button and stock worker loaded in WebView2.");
                    await web.ExecuteScriptAsync("$('mini').click()");
                    await Wait(web,"innerWidth<=325 && innerHeight<=120 && !document.getElementById('miniRow').hidden");
                    await web.ExecuteScriptAsync("$('mini').click();$('transparent').click()");
                    await Wait(web,"innerWidth>=390 && innerHeight>300");
                    if(Math.Abs(widget.Opacity-.8)>.02) throw new Exception("Opacity not applied.");
                    await web.ExecuteScriptAsync("$('transparent').click();$('tabList').click();$('detach').click()");
                    await Wait(web,"Panels.has('list') && $('list').ownerDocument!==document && view!=='list'");
                    await web.ExecuteScriptAsync("$('rows').querySelector('input').click();$('list').ownerDocument.getElementById('return').click()");
                    await Wait(web,"!Panels.has('list') && view==='list' && document.querySelector('#rows input').checked");
                    await web.ExecuteScriptAsync("$('tabGuides').click()");
                    Console.WriteLine("Update checks, mini mode, transparency, shared shopping pane OK.");
                    await RotationSmoke.Run(widget,web,profile);
                    await widget.TestHoverMovement();
                    result=0;
                } catch(Exception ex) {
                    Console.Error.WriteLine(ex);
                } finally {
                    widget.Close();
                }
            };
            Application.Run(widget);
            limit.Dispose();
            return result;
        }
        static async Task CheckBook(Widget widget)
        {
            if(BookWindow.Valid("https://dofusbook.net.example.com/fr/equipement/10") ||
               !BookWindow.Valid("https://d-bk.net/fr/d/abc") ||
               !BookWindow.Valid("https://www.dofusbook.net/desktop/fr/equipement/10-db/objets"))
               throw new Exception("Invalid public link handling.");
            const string url="https://www.dofusbook.net/desktop/fr/equipement/10-db/objets";
            var temp=System.IO.Path.Combine(System.IO.Path.GetTempPath(),Guid.NewGuid().ToString());
            string message=null;
            using(var book=new BookWindow(temp,url,m=>message=new JavaScriptSerializer().Serialize(m))) {
                var view=book.Controls.OfType<WebView2>().Single();
                // Supply a local page to the real WebView2 importer. No network dependency.
                view.CoreWebView2InitializationCompleted+=(sender,e)=>{
                    if(!e.IsSuccess) return;
                    var core=view.CoreWebView2;
                    core.AddWebResourceRequestedFilter("*",Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext.All);
                    core.WebResourceRequested+=(s,r)=>{
                        string page=r.Request.Uri==url?
                            "<div class='item'><img src='/static/dist/items/9047-70.webp' alt='Gelano'></div>":"";
                        var bytes=System.Text.Encoding.UTF8.GetBytes(page);
                        r.Response=core.Environment.CreateWebResourceResponse(new System.IO.MemoryStream(bytes),
                            200,"OK","Content-Type: text/html; charset=utf-8");
                    };
                };
                book.Show(widget);
                for(int k=0;k<80 && message==null;k++) await Task.Delay(200);
                if(message==null || !message.Contains("Gelano") || !message.Contains("9047"))
                    throw new Exception("No equipment returned by isolated WebView2: "+message);
                book.Finish();
            }
        }
        internal static async Task Wait(WebView2 web,string expression)
        {
            var sw=Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds<27000) {
                if (web.CoreWebView2!=null && await web.ExecuteScriptAsync(expression)=="true") return;
                await Task.Delay(250);
            }
            string state=web.CoreWebView2==null ? "no browser" : await web.ExecuteScriptAsync("document.body.innerText");
            throw new Exception("Unmet condition: "+expression+" / "+state);
        }
        static string Sample(string text)
        {
            using(var bitmap=new Bitmap(410,50))
            using(var g=Graphics.FromImage(bitmap))
            using(var font=new Font("Arial",15,FontStyle.Bold)) {
                g.Clear(Color.FromArgb(20,31,43));
                g.DrawString(text,font,Brushes.White,new PointF(14,11));
                return Game.Encode(bitmap);
            }
        }
    }
}
