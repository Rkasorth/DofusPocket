using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace DofusPocket
{
    // Only cloudflared on this PC should reach the listener. Configure Access
    // JWT validation at the connector, before forwarding to this origin.
    internal sealed class MobileServer : IDisposable
    {
        internal const int Port=17861;
        readonly TcpListener listener=new TcpListener(IPAddress.Loopback,Port);
        readonly SemaphoreSlim slots=new SemaphoreSlim(8);
        readonly string host,email;
        readonly Func<string,string,string,object> dispatch;
        volatile bool stopped;
        internal MobileServer(string host,string email,Func<string,string,string,object> dispatch)
        {
            this.host=host; this.email=email; this.dispatch=dispatch;
            listener.ExclusiveAddressUse=true;
            listener.Start(8);
            _=Listen();
        }
        async Task Listen()
        {
            while(!stopped) {
                try {
                    var client=await listener.AcceptTcpClientAsync().ConfigureAwait(false);
                    if(!slots.Wait(0)) {client.Close();continue;}
                    _=Task.Run(()=>Serve(client));
                } catch(ObjectDisposedException) {return;}
                  catch(SocketException) {if(!stopped) await Task.Delay(250).ConfigureAwait(false);}
            }
        }
        public void Dispose() {stopped=true;listener.Stop();}
        static void Reply(NetworkStream stream,int status,string type="text/plain",byte[] bytes=null)
        {
            bytes=bytes??Array.Empty<byte>();
            var head=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+(status==200?" OK":" Denied")+"\r\nConnection: close\r\n"+
                "Content-Security-Policy: default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'\r\n"+
                "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nCache-Control: private, no-store\r\nContent-Type: "+type+"\r\nContent-Length: "+bytes.Length+"\r\n\r\n");
            stream.Write(head,0,head.Length);
            stream.Write(bytes,0,bytes.Length);
        }
        void Serve(TcpClient client)
        {
            try {
                using(client)
                using(var timeout=new Timer(_=>client.Close(),null,4500,Timeout.Infinite))
                using(var stream=client.GetStream()) {
                    var buf=new byte[16384];
                    int n=0;
                    string raw="";
                    while(!raw.Contains("\r\n\r\n")) {
                        int read=stream.Read(buf,n,buf.Length-n);
                        if(read==0) return;
                        n+=read;
                        raw=Encoding.ASCII.GetString(buf,0,n);
                    }
                    if(!raw.EndsWith("\r\n\r\n")) return;
                    var lines=raw.Split(new[]{"\r\n"},StringSplitOptions.RemoveEmptyEntries);
                    var req=lines[0].Split(' ');
                    var h=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                    for(int i=1;i<lines.Length;i++) {
                        int k=lines[i].IndexOf(':');
                        if(k<1) return;
                        h.Add(lines[i].Substring(0,k),lines[i].Substring(k+1).Trim());
                    }
                    string Header(string key)=>h.TryGetValue(key,out var v)?v:"";
                    if(stopped || (req[0]=="POST" && Header("Origin")!="https://"+host) || req.Length!=3 || req[2]!="HTTP/1.1" || !host.Equals(Header("Host"),StringComparison.OrdinalIgnoreCase) ||
                        Header("Cf-Access-Jwt-Assertion").Length==0 || !email.Equals(Header("Cf-Access-Authenticated-User-Email"),StringComparison.OrdinalIgnoreCase) ||
                        h.ContainsKey("Transfer-Encoding") || (h.ContainsKey("Content-Length") && Header("Content-Length")!="0")) {
                        Reply(stream,403);return;
                    }
                    string path=req[1];
                    if(req[0]=="GET") {
                        string file=null,type=null;
                        switch(path) {
                            case "/":file="phone/index.html";type="text/html; charset=utf-8";break;
                            case "/phone.js":file="phone/phone.js";type="text/javascript; charset=utf-8";break;
                            case "/phone.css":file="phone/phone.css";type="text/css";break;
                            default:
                                if(Regex.IsMatch(path,@"^/classes/[0-9]{1,2}\.png$")) {file=path.Substring(1);type="image/png";}
                                break;
                        }
                        if(file!=null) {
                            Reply(stream,200,type,File.ReadAllBytes(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app",file)));
                            return;
                        }
                    } else if(req[0]=="POST" && Header("X-Pocket").Length>0 &&
                              Regex.IsMatch(path,@"^/(pair|state|next|prev|quests|escape|paste|copy|enter|w|z|hold/(w|z|keep|up)|focus/[0-9]+|slot/[0-9]{1,2})$")) {
                        var result=dispatch(path,Header("X-Pocket"),Header("X-Ticket"));
                        if(result==null) Reply(stream,401);
                        else Reply(stream,200,"application/json",Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(result)));
                        return;
                    }
                    Reply(stream,404);
                }
            } catch(Exception) {client.Close();}
            finally {slots.Release();}
        }
    }

    // Access and mutation are serialized on the widget thread.
    internal sealed class MobileSession
    {
        string code,session,ticket,context;
        DateTime pairUntil,actionUntil,last;
        int failures;
        static byte[] RandomBytes(int n)
        {
            var bytes=new byte[n];
            using(var rng=RandomNumberGenerator.Create()) rng.GetBytes(bytes);
            return bytes;
        }
        static string Token()=>Convert.ToBase64String(RandomBytes(32));
        internal string PairCode(int seconds=120)
        {
            session=ticket=null;
            failures=0;
            pairUntil=DateTime.UtcNow.AddSeconds(seconds);
            return code=(BitConverter.ToUInt64(RandomBytes(8),0)%1000000000000UL).ToString("D12");
        }
        internal string Pair(string supplied)
        {
            if(code==null || DateTime.UtcNow>=pairUntil || failures>=5) return null;
            if(code!=supplied) {failures++;return null;}
            code=null;
            last=DateTime.UtcNow;
            return session=Token();
        }
        internal bool Authorized(string supplied)
        {
            if(session==null || session!=supplied || DateTime.UtcNow-last>TimeSpan.FromMinutes(30)) return false;
            last=DateTime.UtcNow;
            return true;
        }
        internal string Issue(string current)
        {
            actionUntil=DateTime.UtcNow.AddSeconds(3);
            context=current;
            return ticket=Token();
        }
        internal void Cancel(string supplied)
        {
            if(ticket==supplied)ticket=null;
        }
        internal bool Consume(string supplied,string current)
        {
            if(ticket==null || supplied!=ticket) return false;
            ticket=null;
            return current==context && DateTime.UtcNow<actionUntil;
        }
    }
}
