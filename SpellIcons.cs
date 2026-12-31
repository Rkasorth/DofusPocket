using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace DofusPocket
{
    internal sealed class SpellStyles
    {
        readonly string directory;
        readonly Dictionary<string,string[]> profiles=new Dictionary<string,string[]>();
        readonly Dictionary<int,string> images=new Dictionary<int,string>();
        public SpellStyles(string directory){this.directory=directory;}
        string ImagePath(int icon)=>Path.Combine(directory,"hd-"+icon+".png");
        internal string Cached(int icon)
        {
            if(icon<=0)return null;
            if(images.TryGetValue(icon,out var image))return image;
            var file=new FileInfo(ImagePath(icon));
            if(!file.Exists || file.Length<24 || file.Length>48000)return null;
            return images[icon]=Convert.ToBase64String(File.ReadAllBytes(file.FullName));
        }

        static void Write(string path,byte[] bytes)
        {
            File.WriteAllBytes(path+".tmp",bytes);
            if(File.Exists(path))File.Replace(path+".tmp",path,null);
            else File.Move(path+".tmp",path);
        }

        internal void Save(string owner,int[] styles,Dictionary<int,string> fetched)
        {
            if(styles.Length!=24)throw new ArgumentException(nameof(styles));
            Directory.CreateDirectory(directory);
            foreach(var pair in fetched){
                Write(ImagePath(pair.Key),Convert.FromBase64String(pair.Value));
                images[pair.Key]=pair.Value;
            }
            var json=new JavaScriptSerializer().Serialize(styles);
            Write(Path.Combine(directory,owner+".slots"),System.Text.Encoding.UTF8.GetBytes(json));
            profiles.Remove(owner);
        }

        internal string[] Read(string owner,int breed)
        {
            if(profiles.TryGetValue(owner,out var profile))return profile;
            var file=new FileInfo(Path.Combine(directory,owner+".slots"));
            var serializer=new JavaScriptSerializer();
            if(file.Exists){
                if(file.Length>1024)return null;
                var codes=serializer.Deserialize<int[]>(File.ReadAllText(file.FullName));
                if(codes?.Length!=24)return null;
                profile=codes.Select(n=>Cached(SpellMatcher.Icon(breed,n))).ToArray();
            } else {
                // Retain the old HD appearance until the user explicitly scans.
                var old=new FileInfo(Path.Combine(directory,owner+".style"));
                if(old.Exists && old.Length<=1700000)
                    profile=serializer.Deserialize<string[]>(File.ReadAllText(old.FullName));
            }
            return profiles[owner]=profile?.Length==24?profile:null;
        }

        internal void Clear()
        {
            profiles.Clear();images.Clear();
            if(!Directory.Exists(directory))return;
            foreach(var file in Directory.GetFiles(directory))
                if(file.EndsWith(".png") || file.EndsWith(".style") || file.EndsWith(".slots") || file.EndsWith(".slots.tmp") || file.EndsWith(".png.tmp"))
                    File.Delete(file);
        }
    }

    internal sealed partial class Widget
    {
        string iconOwner,iconRevision;
        string[] savedIcons;
        int styleGeneration;
        readonly Dictionary<string,int> styleJobs=new Dictionary<string,int>();
        SpellStyles styleStore;
        SpellStyles Styles=>styleStore??(styleStore=new SpellStyles(Path.Combine(home,"SpellIcons")));

        internal static int[] Recognize(Bitmap bar,int breed)
        {
            using(var scaled=new Bitmap(SpellMatcher.Width,SpellMatcher.Height)){
                using(var g=Graphics.FromImage(scaled)){
                    g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;
                    g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.Half;
                    g.DrawImage(bar,new Rectangle(0,0,scaled.Width,scaled.Height));
                }
                var rgb=new byte[scaled.Width*scaled.Height*3];
                int i=0;
                for(int y=0;y<scaled.Height;y++)for(int x=0;x<scaled.Width;x++){
                    var c=scaled.GetPixel(x,y);
                    rgb[i++]=c.R;rgb[i++]=c.G;rgb[i++]=c.B;
                }
                return SpellMatcher.Match(rgb,breed,(double)bar.Width/bar.Height);
            }
        }
        static readonly HttpClient spellClient=new HttpClient {Timeout=TimeSpan.FromSeconds(10),MaxResponseContentBufferSize=200000};
        static readonly SemaphoreSlim spellRequests=new SemaphoreSlim(4);
        internal static string IconOwner(Character c)
        {
            if(c==null || !Regex.IsMatch(c.name??"",@"^\p{L}[\p{L}\p{M}\d'’_-]{0,63}$")) return null;
            return c.breed+"-"+c.name.Normalize().ToUpperInvariant();
        }

        static async Task<string> DownloadSpell(int id)
        {
            await spellRequests.WaitAsync();
            try {
                var bytes=await spellClient.GetByteArrayAsync("https://api.dofusdb.fr/img/spells/"+SpellMatcher.Asset(id)+".png");
                if(bytes.Length>48000 || bytes.Length<24 || bytes[0]!=137 || bytes[1]!=80)return null;
                using(var stream=new MemoryStream(bytes))
                using(var img=new Bitmap(stream)){
                    if(img.Width!=96 || img.Height!=96 || img.RawFormat.Guid!=ImageFormat.Png.Guid)return null;
                    return Convert.ToBase64String(bytes);
                }
            } catch(Exception) {return null;}
            finally {spellRequests.Release();}
        }

        void ClearSpellIcons()
        {
            styleJobs.Clear();
            iconOwner=null; savedIcons=null;iconRevision=null;
            try {Styles.Clear();} catch(Exception) {Send(new {type="styleNote",note="Certaines icônes n’ont pas pu être effacées."});}
        }

        async void BuildStyle(Character character,Bitmap bar)
        {
            var owner=IconOwner(character);
            int generation=++styleGeneration;
            styleJobs[owner]=generation;
            string note;
            try {
                int[] styles;
                using(bar)styles=await Task.Run(()=>Recognize(bar,character.breed));
                if(IsDisposed || !styleJobs.TryGetValue(owner,out var running) || generation!=running)return;
                var missing=styles.Select(n=>SpellMatcher.Icon(character.breed,n)).Distinct()
                    .Where(id=>id>0 && Styles.Cached(id)==null).ToDictionary(id=>id,id=>DownloadSpell(id));
                await Task.WhenAll(missing.Values);
                if(IsDisposed || !styleJobs.TryGetValue(owner,out running) || generation!=running)return;
                int found=styles.Count(n=>n>0);
                if(character.breed==0)note="Classe inconnue. Apparence inchangée.";
                else if(found==0)note="Aucun sort reconnu. Recadre les 12 × 2 cases.";
                else if(missing.Any(pair=>pair.Value.Result==null))
                    note="Icônes HD indisponibles. Apparence inchangée. Réessaie plus tard.";
                else {
                    Styles.Save(owner,styles,missing.ToDictionary(pair=>pair.Key,pair=>pair.Value.Result));
                    if(iconOwner==owner){iconOwner=null;savedIcons=null;iconRevision=null;}
                    note=character.name+" · "+character.label+" · "+found+"/24 · Styles enregistrés\n"+
                        string.Join(" ",styles.Take(12))+"\n"+string.Join(" ",styles.Skip(12));
                }
            } catch(Exception) {note="Impossible de créer l’apparence. Vérifie le cadrage et le dossier du profil.";}
            if(styleJobs.TryGetValue(owner,out var job) && job==generation)styleJobs.Remove(owner);
            if(!IsDisposed && generation==styleGeneration)Send(new {type="styleNote",note});
        }

        void LoadStyle(Character active)
        {
            string owner=IconOwner(active);
            if(owner==iconOwner)return;
            iconOwner=owner; savedIcons=null;iconRevision=null;
            if(owner==null)return;
            try {
                savedIcons=Styles.Read(owner,active.breed);
                if(savedIcons!=null)iconRevision=Guid.NewGuid().ToString("N");
            } catch(Exception) {savedIcons=null;}
        }
    }
}
