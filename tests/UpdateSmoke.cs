using System;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;

namespace DofusPocket
{
    internal static class UpdateSmoke
    {
        static void Reject(Action operation){
            try{operation();}catch(InvalidDataException){return;}
            throw new Exception("Invalid package accepted.");
        }
        static byte[] Zip(string name){
            using(var buffer=new MemoryStream()){
                using(var archive=new ZipArchive(buffer,ZipArchiveMode.Create,true)){
                    using(var file=archive.CreateEntry(name).Open()) file.WriteByte(42);
                }
                return buffer.ToArray();
            }
        }
        internal static void Run(string profile){
            string name="DofusPocket-1.11-Windows-x64.zip";
            var bytes=Zip("DofusPocket/app/index.html");
            string sha;
            using(var hash=SHA256.Create()) sha=BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
            var asset=new UpdateAgent.Asset{name=name,size=bytes.Length,digest="sha256:"+sha,
                browser_download_url="https://github.com/Rkasorth/DofusPocket/releases/download/v1.11.0/"+name};
            var release=new UpdateAgent.Release{tag_name="v1.11.0",assets=new[]{asset}};
            var current=new Version(1,10,0,0);
            if(UpdateAgent.Select(release,current,out var next)!=asset || next!=new Version(1,11,0,0) ||
                UpdateAgent.Select(release,next,out _)!=null) throw new Exception("Incorrect version comparison.");
            release.prerelease=true;
            if(UpdateAgent.Select(release,current,out _)!=null) throw new Exception("Preview accepted.");
            release.prerelease=false;
            asset.browser_download_url=asset.browser_download_url.Replace("github.com","github.com.invalid");
            if(UpdateAgent.Select(release,current,out _)!=null) throw new Exception("External package accepted.");
            UpdateAgent.Verify(bytes,asset);
            string folder=Path.Combine(profile,"test-update");
            UpdateAgent.Unpack(bytes,folder);
            if(!File.Exists(Path.Combine(folder,"app","index.html"))) throw new Exception("Unexpected ZIP layout.");
            bytes[21]^=1;
            Reject(()=>UpdateAgent.Verify(bytes,asset));
            foreach(var invalid in new[]{"../escape","DofusPocket/..\\file","/absolute","app/a:stream","C:/file","CON.txt"})
                Reject(()=>UpdateAgent.Unpack(Zip(invalid),folder));
        }
    }
}
