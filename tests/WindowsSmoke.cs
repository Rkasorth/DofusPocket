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
            Application.SetCompatibleTextRenderingDefault(false);
            var result=1;
            var widget=new Widget();
            var limit=new System.Threading.Timer(_=>{
                Console.Error.WriteLine("Timeout waiting for WebView2 or OCR.");
                Environment.Exit(2);
            },null,65000,System.Threading.Timeout.Infinite);
            widget.Shown += async (s,e)=>{
                try {
                    var web=widget.Controls.OfType<WebView2>().Single();
                    await Wait(web,"typeof guides !== 'undefined' && guides.length>1500 && document.querySelector('#toggle svg')!==null");
                    if(!widget.TopMost) throw new Exception("Initial topmost message was not received.");
                    await web.ExecuteScriptAsync("document.querySelector('#pin').click()");
                    for(int k=0;k<20 && widget.TopMost;k++) await Task.Delay(100);
                    if(widget.TopMost) throw new Exception("Pin toggle did not reach Windows.");
                    var game = new Rectangle(-1600,20,1440,900);
                    var crop = RegionBox.From(new Rectangle(300,90,450,180),game.Size).At(game);
                    if(crop != new Rectangle(-1300,110,450,180)) throw new Exception("Bad client crop.");
                    // Synthetic pixels only, sent over the same WebView2 bridge as game frames.
                    await web.ExecuteScriptAsync("cancelScan(); cycle=61; inFlight=true;");
                    var message=new {type="frame", seq=61,game="test",d=Sample("Cour du Bouftou Royal"),q=Sample("Le tour du monde")};
                    web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(message));
                    await Wait(web,"document.getElementById('dungeonTitle').textContent==='Cour du Bouftou Royal' && document.querySelector('#questList span')?.textContent==='Le tour du monde'");
                    Console.WriteLine("Windows widget, bridge, topmost, geometry and offline OCR OK.");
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
        static async Task Wait(WebView2 web,string expression)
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
