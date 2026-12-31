using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Net.Sockets;
using System.Text;

namespace DofusPocket
{
    static class MobileSmoke
    {
        static void Check(bool ok,[System.Runtime.CompilerServices.CallerLineNumber] int line=0)
        {
            if(!ok) throw new Exception("Test de la télécommande échoué à la ligne "+line);
        }
        static string Request(string path,string origin="https://dofus.example.org",string email="me@example.org")
        {
            using(var client=new TcpClient("127.0.0.1",MobileServer.Port))
            using(var stream=client.GetStream()) {
                client.ReceiveTimeout=5000;
                var data=Encoding.ASCII.GetBytes("POST "+path+" HTTP/1.1\r\nHost: dofus.example.org\r\nOrigin: "+origin+
                    "\r\nCf-Access-Jwt-Assertion: validated-by-connector\r\nCf-Access-Authenticated-User-Email: "+email+
                    "\r\nX-Pocket: demo\r\nContent-Length: 0\r\n\r\n");
                stream.Write(data,0,data.Length);
                return new StreamReader(stream).ReadToEnd();
            }
        }
        internal static void Run()
        {
            var sequence=Widget.Sequence(512|49);
            Check(sequence.Select(x=>(int)x.key).SequenceEqual(new[]{17,49,49,17}));
            Check(sequence.Select(x=>(int)x.flags).SequenceEqual(new[]{0,0,2,2}));
            Check(!Widget.ValidChord(256|115) && !Widget.ValidChord(27) && !Widget.ValidChord(2048|49));
            Check(Widget.ValidChord(512|1024|50));
            var first=Widget.IconOwner(new Character((IntPtr)10,"Un-Perso - Eniripsa - 3.8 - Release"));
            Check(first!=null && first==Widget.IconOwner(new Character((IntPtr)18,"Un-Perso - Eniripsa - 3.9 - Release")));
            Check(first!=Widget.IconOwner(new Character((IntPtr)10,"Autre - Eniripsa - 3.8 - Release")));
            foreach(int key in new[]{2048|12,4096|13,2048|40,4096|26}) {
                var strokes=Widget.Sequence(key);
                Check(strokes.Length==2 && strokes[0].key==0 && strokes[0].scan==(key&255));
                Check(strokes[0].flags==8 && strokes[1].flags==10);
            }
            Check(Widget.Sequence(512|4096|13).Select(x=>(int)x.flags).SequenceEqual(new[]{0,8,10,2}));
            using(var grid=new Bitmap(576,96)) {
                var file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","spells.idx");
                var packed=Convert.FromBase64String(File.ReadLines(file).Single(l=>l.StartsWith("12309 ")).Split(' ')[2]);
                var rgb=packed.SelectMany(v=>new[]{(v>>4)*17,(v&15)*17}).ToArray();
                using(var g=Graphics.FromImage(grid)) {
                    g.Clear(Color.Black);
                    for(int k=0;k<36;k++)
                        using(var brush=new SolidBrush(Color.FromArgb(rgb[k*3],rgb[k*3+1],rgb[k*3+2])))
                            g.FillRectangle(brush,480+k%6*8,k/6*8,8,8);
                }
                var matches=SpellMatcher.Match(grid,6);
                Check(matches[10]==12309 && matches.Count(id=>id>0)==1);
            }
            var s=new MobileSession();
            Check(s.Pair(s.PairCode(-1))==null);
            var code=s.PairCode();
            for(int i=0;i<5;i++) Check(s.Pair("invalid")==null);
            Check(s.Pair(code)==null);
            code=s.PairCode();
            string token=s.Pair(code);
            Check(token!=null && s.Authorized(token) && !s.Authorized("bad") && s.Pair(code)==null);
            var t=s.Issue("one");
            Check(!s.Consume(t,"two") && !s.Consume(t,"one"));
            t=s.Issue("two");
            Check(s.Consume(t,"two") && !s.Consume(t,"two"));
            s.PairCode();
            Check(!s.Authorized(token));
            using(var server=new MobileServer("dofus.example.org","me@example.org",(path,secret,ticket)=>new {ok=true})) {
                Check(Request("/state").Contains("200 OK"));
                Check(Request("/icons").Contains("404 Denied"));
                Check(Request("/state","https://other.example.org").Contains("403 Denied"));
                Check(Request("/state",email:"other@example.org").Contains("403 Denied"));
                Check(Request("/keyboard").Contains("404 Denied"));
            }
            Console.WriteLine("Mobile pairing, replay protection, origin and route checks OK");
        }
    }
}
