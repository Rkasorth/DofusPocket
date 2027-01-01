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
        static void TestHold()
        {
            // Record transitions without sending any keyboard events to Windows.
            var actor=new Character((IntPtr)42,"Test - Pandawa - 3.8");
            var events=new System.Collections.Concurrent.ConcurrentQueue<int>();
            int active=42;
            using(var hold=new MobileHold(()=>new IntPtr(System.Threading.Volatile.Read(ref active)),
                (key,down)=>{events.Enqueue(down?key:-key);return true;},300)){
                Check(!hold.Start(actor,65,"bad"));
                Check(hold.Start(actor,87,"first"));
                Check(hold.Renew("first",c=>c==actor) && !hold.Release("other"));
                Check(hold.Release("first") && !hold.Renew("first",c=>true));
                Check(hold.Start(actor,90,"second") && !hold.Release("first"));
                System.Threading.Volatile.Write(ref active,43);
                Check(System.Threading.SpinWait.SpinUntil(()=>events.Count==4,2000));
                System.Threading.Volatile.Write(ref active,42);
                Check(hold.Start(actor,87,"third"));
                Check(System.Threading.SpinWait.SpinUntil(()=>events.Count==6,2000));
                Check(!hold.Renew("third",c=>true));
                Check(hold.Start(actor,90,"fourth"));
            }
            Check(events.SequenceEqual(new[]{87,-87,90,-90,87,-87,90,-90}));
        }

        internal static void Run()
        {
            TestHold();
            var keys=new int[26];
            keys[25]=512+74;
            Check(!Widget.ValidChord(13));
            foreach(var letter in new[]{'W','Z'}){
                int key=Widget.PhoneKey("/"+char.ToLowerInvariant(letter),keys);
                Check(key==letter);
                var pair=Widget.Sequence(key);
                Check(pair.Length==2 && pair[0].key==letter && pair[1].key==letter &&
                    pair[0].flags==0 && pair[1].flags==2);
            }
            foreach(var action in new[]{"/paste","/copy","/enter"}){
                var strokes=Widget.Sequence(Widget.PhoneKey(action,keys));
                int vk=action=="/paste"?86:action=="/copy"?67:13;
                Check(strokes.Select(x=>(int)x.key).SequenceEqual(vk==13?new[]{13,13}:new[]{17,vk,vk,17}));
                Check(strokes.Select(x=>(int)x.flags).SequenceEqual(vk==13?new[]{0,2}:new[]{0,0,2,2}));
            }
            Check(Widget.PhoneKey("/quests",keys)==512+74 && Widget.PhoneKey("/escape",keys)==27);
            Check(Widget.PhoneKey("/slot/25",keys)==0);
            Check(Widget.Sequence(27).Select(k=>(int)k.key).SequenceEqual(new[]{27,27}));
            Check(Widget.Sequence(27).Select(k=>(int)k.flags).SequenceEqual(new[]{0,2}));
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
            var panda=new Character((IntPtr)10,"Un-Perso - Pandawa - 3.8 - Release");
            Check(panda.breed==12 && Widget.IconOwner(panda)!=first);
            var expected=new[]{2,6,3,14,21,0,0,0,0,0,0,0,0,14,0,0,0,0,0,0,0,0,0,6};
            using(var grid=new Bitmap(480,80)) {
                var file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","spells.idx");
                var rows=File.ReadLines(file).Where(l=>l.StartsWith("12 ")).Select(l=>l.Split(' '))
                    .ToDictionary(p=>int.Parse(p[1]),p=>Convert.FromBase64String(p[3]));
                using(var g=Graphics.FromImage(grid)) {
                    g.Clear(Color.Black);
                    for(int i=0;i<24;i++){
                        if(expected[i]==0)continue;
                        var rgb=rows[expected[i]];
                        for(int k=0;k<64;k++)
                            using(var brush=new SolidBrush(Color.FromArgb(rgb[k*3],rgb[k*3+1],rgb[k*3+2])))
                                g.FillRectangle(brush,i%12*40+k%8*5,i/12*40+k/8*5,5,5);
                    }
                }
                Check(Widget.Recognize(grid,panda.breed).SequenceEqual(expected));
                Check(Widget.Recognize(grid,0).All(n=>n==0));
                Check(SpellMatcher.Icon(12,2)!=SpellMatcher.Icon(7,2));
            }
            Check(SpellMatcher.Asset(SpellMatcher.Icon(21,204))=="weapon_5");
            Check(SpellMatcher.Asset(SpellMatcher.Icon(12,101))=="sort_0");
            Check(SpellMatcher.Icon(21,56)==15715 && SpellMatcher.Icon(12,56)==0);
            Check(SpellMatcher.Icon(21,114)==11763 && SpellMatcher.Icon(12,114)==11763);
            // Bellaphone, two rows with uneven margins, daggers and a common spell.
            using(var grid=new Bitmap(576,108)){
                var file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","spells.idx");
                var rows=File.ReadLines(file).Select(l=>l.Split(' ')).Where(p=>p[0]=="21" || p[0]=="0")
                    .ToDictionary(p=>int.Parse(p[1]),p=>Convert.FromBase64String(p[3]));
                var styles=new[]{8,10,7,11,9,12,40,37,39,42,14,13,56,31,33,29,26,25,27,20,21,19,204,114};
                using(var g=Graphics.FromImage(grid)){
                    g.Clear(Color.FromArgb(45,45,62));
                    for(int i=0;i<24;i++){
                        var rgb=rows[styles[i]];
                        for(int k=0;k<64;k++)
                            using(var brush=new SolidBrush(Color.FromArgb(rgb[k*3],rgb[k*3+1],rgb[k*3+2])))
                                g.FillRectangle(brush,12+i%12*46+k%8*5,11+i/12*46+k/8*5,5,5);
                    }
                }
                Check(Widget.Recognize(grid,21).SequenceEqual(styles));
            }
            var folder=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"));
            try {
                var owner=Widget.IconOwner(panda);
                var data=expected.Where(n=>n>0).Distinct().ToDictionary(n=>SpellMatcher.Icon(12,n),
                    n=>Convert.ToBase64String(Enumerable.Repeat((byte)n,32).ToArray()));
                new SpellStyles(folder).Save(owner,expected,data);
                var store=new SpellStyles(folder);
                var loaded=store.Read(owner,12);
                Check(store.Read(first,7)==null && ReferenceEquals(loaded,store.Read(owner,12)));
                Check(loaded.Select(x=>x==null?0:(int)Convert.FromBase64String(x)[0]).SequenceEqual(expected));
                store.Clear();
                Check(store.Read(owner,12)==null && !Directory.EnumerateFiles(folder).Any());
            } finally {if(Directory.Exists(folder))Directory.Delete(folder,true);}
            var s=new MobileSession();
            Check(s.Pair(s.PairCode(-1))==null);
            var code=s.PairCode();
            for(int i=0;i<5;i++) Check(s.Pair("invalid")==null);
            Check(s.Pair(code)==null);
            code=s.PairCode();
            string token=s.Pair(code);
            Check(token!=null && s.Authorized(token) && !s.Authorized("bad") && s.Pair(code)==null);
            var early=s.Issue("early");
            s.Cancel(early);
            Check(!s.Consume(early,"early"));
            var t=s.Issue("one");
            Check(!s.Consume(t,"two") && !s.Consume(t,"one"));
            t=s.Issue("two");
            Check(s.Consume(t,"two") && !s.Consume(t,"two"));
            s.PairCode();
            Check(!s.Authorized(token));
            using(var server=new MobileServer("dofus.example.org","me@example.org",(path,secret,ticket)=>new {ok=true})) {
                Check(Request("/state").Contains("200 OK"));
                Check(Request("/quests").Contains("200 OK") && Request("/escape").Contains("200 OK"));
                foreach(var path in new[]{"/paste","/copy","/enter","/w","/z","/hold/w","/hold/z","/hold/up","/hold/keep"}){
                    Check(Request(path).Contains("200 OK"));
                    Check(Request(path+"/1").Contains("404 Denied"));
                }
                Check(Request("/escape/1").Contains("404 Denied"));
                Check(Request("/icons").Contains("404 Denied"));
                Check(Request("/state","https://other.example.org").Contains("403 Denied"));
                Check(Request("/state",email:"other@example.org").Contains("403 Denied"));
                Check(Request("/hold/a").Contains("404 Denied"));
                Check(Request("/keyboard").Contains("404 Denied"));
            }
            Console.WriteLine("Mobile pairing, replay protection, origin and route checks OK");
        }
    }
}
