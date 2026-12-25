using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace DofusPocket
{
    internal static class UpdateAgent
    {
        const string Repo="Rkasorth/DofusPocket";
        const int MaxZip=64*1024*1024;
        static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DofusPocket","versions");
        static readonly Version Current=Assembly.GetExecutingAssembly().GetName().Version;
        internal sealed class Release {
            public string tag_name {get;set;}
            public bool draft {get;set;}
            public bool prerelease {get;set;}
            public Asset[] assets {get;set;}
        }
        internal sealed class Asset {
            public string name {get;set;}
            public string browser_download_url {get;set;}
            public string digest {get;set;}
            public long size {get;set;}
        }

        static Version Parse(string text)
        {
            if(!Regex.IsMatch(text??"",@"\A\d{1,5}\.\d{1,5}(\.\d{1,5})?\z") || !Version.TryParse(text,out var v)) return null;
            return new Version(v.Major,v.Minor,Math.Max(0,v.Build),0);
        }

        internal static Asset Select(Release release,Version current,out Version next)
        {
            next=null;
            if(release==null || release.draft || release.prerelease) return null;
            var v=Parse((release.tag_name??"").TrimStart('v'));
            if(v==null || v<=current) return null;
            next=v;
            string prefix="https://github.com/"+Repo+"/releases/download/"+release.tag_name+"/";
            var valid=new[]{v.ToString(v.Build==0?2:3),v.ToString(3)}.Select(n=>"DofusPocket-"+n+"-Windows-x64.zip");
            return release.assets?.FirstOrDefault(a=>a!=null && valid.Contains(a.name) &&
                a.browser_download_url==prefix+a.name && a.size>0 && a.size<=MaxZip &&
                Regex.IsMatch(a.digest??"",@"\Asha256:[a-fA-F0-9]{64}\z"));
        }

        static async Task<byte[]> Get(string url,int max,CancellationToken token)
        {
            using(var handler=new HttpClientHandler {AllowAutoRedirect=false,UseCookies=false})
            using(var client=new HttpClient(handler){MaxResponseContentBufferSize=max,Timeout=TimeSpan.FromSeconds(45)}){
                client.DefaultRequestHeaders.UserAgent.ParseAdd("DofusPocket/"+Current.ToString(3));
                var uri=new Uri(url);
                for(int i=0;i<4;i++){
                    if(uri.Scheme!="https" || !uri.IsDefaultPort || uri.UserInfo.Length>0 ||
                       !new[]{"api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"}.Contains(uri.Host))
                        throw new InvalidDataException();
                    using(var response=await client.GetAsync(uri,token)){
                        if((int)response.StatusCode>=300 && (int)response.StatusCode<=399 && response.Headers.Location!=null){
                            uri=new Uri(uri,response.Headers.Location);
                            continue;
                        }
                        response.EnsureSuccessStatusCode();
                        return await response.Content.ReadAsByteArrayAsync();
                    }
                }
                throw new InvalidDataException();
            }
        }

        internal static void Verify(byte[] bytes,Asset asset)
        {
            using(var hash=SHA256.Create()){
                string digest="sha256:"+BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","");
                if(bytes.LongLength!=asset.size || !digest.Equals(asset.digest,StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("Empreinte différente.");
            }
        }

        internal static void Unpack(byte[] bytes,string destination)
        {
            string root=Path.GetFullPath(destination)+Path.DirectorySeparatorChar;
            long remain=192L*1024*1024;
            var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using(var zip=new ZipArchive(new MemoryStream(bytes),ZipArchiveMode.Read)){
                if(zip.Entries.Count>3500) throw new InvalidDataException();
                foreach(var e in zip.Entries){
                    var path=e.FullName.Replace('\\','/');
                    if(path.StartsWith("DofusPocket/",StringComparison.Ordinal)) path=path.Substring("DofusPocket/".Length);
                    if(path=="" || path.EndsWith("/")) continue;
                    if(path.Split('/').Any(p=>!Regex.IsMatch(p,@"\A[A-Za-z0-9_. -]+\z") || p.EndsWith(".") || p.EndsWith(" ") ||
                        Regex.IsMatch(p,@"^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)",RegexOptions.IgnoreCase))) throw new InvalidDataException();
                    var file=Path.GetFullPath(Path.Combine(root,path));
                    if(!file.StartsWith(root,StringComparison.OrdinalIgnoreCase) || !seen.Add(file) ||
                       e.Length<0 || e.Length>remain) throw new InvalidDataException();
                    Directory.CreateDirectory(Path.GetDirectoryName(file));
                    using(var input=e.Open())
                    using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write)){
                        var buffer=new byte[65536];
                        int count;
                        while((count=input.Read(buffer,0,buffer.Length))>0){
                            remain-=count;
                            if(remain<0 || output.Length+count>e.Length) throw new InvalidDataException();
                            output.Write(buffer,0,count);
                        }
                        if(output.Length!=e.Length) throw new InvalidDataException();
                    }
                }
            }
        }
        static bool Valid(string dir,Version version)
        {
            foreach(var f in new[]{"DofusPocket.exe","app/index.html","app/vendor/version.js","app/guides.json",
                "Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","runtimes/win-x64/native/WebView2Loader.dll"})
                if(!File.Exists(Path.Combine(dir,f))) return false;
            var identity=AssemblyName.GetAssemblyName(Path.Combine(dir,"DofusPocket.exe"));
            return identity.Name=="DofusPocket" && identity.Version==version;
        }

        static void Pointer(string key,Version v)
        {
            var file=Path.Combine(Root,key+".txt");
            var tmp=file+".tmp";
            File.WriteAllText(tmp,v.ToString(3));
            if(File.Exists(file)) File.Replace(tmp,file,null);else File.Move(tmp,file);
        }

        static Version Pointer(string key)
        {
            string file=Path.Combine(Root,key+".txt");
            return File.Exists(file)?Parse(File.ReadAllText(file)):null;
        }
        static bool Elevated() => new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);

        // Keep the user's shortcut, existing folder and local profile intact.
        // The new process takes the normal single-instance mutex itself.
        internal static bool StartNewer()
        {
            try{
                if(!Directory.Exists(Root) || Elevated()) return false;
                var active=Pointer("active");
                var pending=Pointer("pending");
                foreach(var v in new[]{pending,active}.Where(x=>x!=null && x>Current).Distinct().OrderByDescending(x=>x)){
                    var dir=Path.Combine(Root,v.ToString(3));
                    if(!Valid(dir,v)) continue;
                    var process=Process.Start(new ProcessStartInfo(Path.Combine(dir,"DofusPocket.exe")){
                        WorkingDirectory=dir,UseShellExecute=false});
                    if(process==null) continue;
                    process.Dispose();
                    try{Pointer("active",v);File.Delete(Path.Combine(Root,"pending.txt"));}catch(Exception){}
                    return true;
                }
            }catch(Exception){ /* The extracted copy must work offline and on a damaged cache. */ }
            return false;
        }
        internal static void CancelPending(){
            if(Directory.Exists(Root)) File.Delete(Path.Combine(Root,"pending.txt"));
        }

        static void Stage(byte[] bytes,Asset asset,Version version,CancellationToken token)
        {
            Verify(bytes,asset);
            Directory.CreateDirectory(Root);
            string ready=Path.Combine(Root,version.ToString(3)),tmp=Path.Combine(Root,Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tmp);
            try{
                Unpack(bytes,tmp);
                token.ThrowIfCancellationRequested();
                if(!Valid(tmp,version)) throw new InvalidDataException();
                if(Directory.Exists(ready)) Directory.Move(ready,tmp+"-old");
                Directory.Move(tmp,ready);
            }finally{
                if(Directory.Exists(tmp)) Directory.Delete(tmp,true);
            }
        }

        internal static Version Ready()
        {
            var pending=Pointer("pending");
            return pending!=null && pending>Current && Valid(Path.Combine(Root,pending.ToString(3)),pending)?pending:null;
        }
        internal static async Task Check(string mode,Action<string,string,Version> report,CancellationToken token)
        {
            if(Elevated()){report("error","Relance sans droits administrateur pour mettre à jour.",null);return;}
            var pending=Ready();
            if(pending!=null){
                report("ready","v"+pending.ToString(3)+" prête au prochain lancement.",pending);return;
            }
            report("checking","Vérification sur GitHub…",null);
            var raw=await Get("https://api.github.com/repos/"+Repo+"/releases/latest",1024*1024,token);
            var release=new JavaScriptSerializer().Deserialize<Release>(System.Text.Encoding.UTF8.GetString(raw));
            var asset=Select(release,Current,out var next);
            if(next==null){report("current","DofusPocket est à jour.",null);return;}
            if(asset==null){report("error","Archive Windows ou empreinte GitHub indisponible.",null);return;}
            if(mode=="manual"){report("available","v"+next.ToString(3)+" disponible.",next);return;}
            report("downloading","Téléchargement de la v"+next.ToString(3)+"…",next);
            var zip=await Get(asset.browser_download_url,MaxZip,token);
            await Task.Run(()=>Stage(zip,asset,next,token),token);
            token.ThrowIfCancellationRequested();
            Pointer("pending",next);
            report("ready","v"+next.ToString(3)+" prête au prochain lancement.",next);
        }
    }
}
