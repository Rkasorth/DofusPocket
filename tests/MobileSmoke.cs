using System;
using System.IO;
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
                Check(Request("/state","https://other.example.org").Contains("403 Denied"));
                Check(Request("/state",email:"other@example.org").Contains("403 Denied"));
                Check(Request("/keyboard").Contains("404 Denied"));
            }
            Console.WriteLine("Mobile pairing, replay protection, origin and route checks OK");
        }
    }
}
