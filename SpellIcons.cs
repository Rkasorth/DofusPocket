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
    // Match a single, explicitly selected 12 x 2 bar. Screenshots and
    // unrecognised cells are never used as button images.
    internal static class SpellMatcher
    {
        sealed class Reference
        {
            public int icon,breed;
            public byte[] rgb;
        }
        static readonly Lazy<Reference[]> catalog=new Lazy<Reference[]>(()=>File.ReadLines(
            Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","spells.idx")).Select(line=>{
                var parts=line.Split(' ');
                var rgb=Convert.FromBase64String(parts[2]).SelectMany(x=>new[]{
                    (byte)((x>>4)*17),(byte)((x&15)*17)}).ToArray();
                return new Reference{icon=int.Parse(parts[0]),breed=int.Parse(parts[1]),rgb=rgb};
            }).Where(r=>r.icon>0).ToArray());

        static int[] Sample(Bitmap bar,int slot,double size)
        {
            int[] rgb=new int[108];
            double w=bar.Width/12.0,h=bar.Height/2.0;
            for(int row=0;row<6;row++)for(int col=0;col<6;col++) {
                int k=(row*6+col)*3;
                for(int y=0;y<4;y++)for(int x=0;x<4;x++) {
                    int px=(int)((slot%12+.5+((col+(x+.5)/4)/6-.5)*size)*w);
                    int py=(int)((slot/12+.5+((row+(y+.5)/4)/6-.5)*size)*h);
                    var c=bar.GetPixel(px,py);
                    rgb[k]+=c.R;rgb[k+1]+=c.G;rgb[k+2]+=c.B;
                }
                for(int c=k;c<k+3;c++)rgb[c]/=16;
            }
            return rgb;
        }

        static int Distance(int[] sample,byte[] reference)
        {
            int sum=0;
            for(int i=0;i<108;i++){
                int x=i/3%6,y=i/18;
                // Ignore rounded corners and hotkey badges.
                if((x==0 || x==5) && (y==0 || y==5))continue;
                sum+=Math.Abs(sample[i]-reference[i]);
            }
            return sum;
        }
        internal static int[] Match(Bitmap bar,int breed)
        {
            var pool=catalog.Value.Where(r=>r.breed==breed || r.breed==0 || breed==0).ToArray();
            var result=new int[24];
            for(int i=0;i<24;i++) {
                var probes=new[]{Sample(bar,i,1),Sample(bar,i,.90),Sample(bar,i,.80)};
                if(probes[1].Max()-probes[1].Min()<45)continue;
                int best=int.MaxValue,second=int.MaxValue,id=0;
                foreach(var r in pool){
                    int score=int.MaxValue;
                    foreach(var probe in probes)score=Math.Min(score,Distance(probe,r.rgb));
                    if(breed!=0 && r.breed==0)score+=165;
                    if(score<best){second=best;best=score;id=r.icon;}
                    else if(score<second)second=score;
                }
                if(best<96*37 && best*100<second*(best<960?95:89))result[i]=id;
            }
            return result;
        }
    }

    internal sealed partial class Widget
    {
        string iconOwner,iconRevision;
        string[] savedIcons;
        int styleGeneration;
        readonly Dictionary<string,int> styleJobs=new Dictionary<string,int>();
        string IconDirectory=>Path.Combine(home,"SpellIcons");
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
                var bytes=await spellClient.GetByteArrayAsync("https://api.dofusdb.fr/img/spells/sort_"+id+".png");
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
            try {
                if(Directory.Exists(IconDirectory))
                    foreach(var file in Directory.GetFiles(IconDirectory))
                        if(file.EndsWith(".png") || file.EndsWith(".style")) File.Delete(file);
            } catch(Exception) {Send(new {type="styleNote",note="Certaines icônes n’ont pas pu être effacées."});}
        }

        async void BuildStyle(Character character,Bitmap bar)
        {
            var owner=IconOwner(character);
            int generation=++styleGeneration;
            styleJobs[owner]=generation;
            string note;
            try {
                int[] ids;
                using(bar)ids=await Task.Run(()=>SpellMatcher.Match(bar,character.breed));
                var unique=ids.Where(id=>id>0).Distinct().ToDictionary(id=>id,id=>DownloadSpell(id));
                await Task.WhenAll(unique.Values);
                if(IsDisposed || !styleJobs.TryGetValue(owner,out var running) || generation!=running)return;
                var icons=ids.Select(id=>id==0?null:unique[id].Result).ToArray();
                int found=icons.Count(i=>i!=null);
                if(found==0)note=unique.Count==0?"Aucun sort reconnu. Recadre les 12 × 2 cases.":"Icônes indisponibles sur DofusDB. Réessaie plus tard.";
                else {
                    Directory.CreateDirectory(IconDirectory);
                    var path=Path.Combine(IconDirectory,owner+".style");
                    File.WriteAllText(path+".tmp",new JavaScriptSerializer().Serialize(icons));
                    if(File.Exists(path))File.Replace(path+".tmp",path,null);
                    else File.Move(path+".tmp",path);
                    iconOwner=null;
                    note=character.name+" · "+found+" icône"+(found>1?"s":"")+" HD enregistrée"+(found>1?"s":"")+
                        ". Les autres boutons gardent leur numéro.";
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
                var file=new FileInfo(Path.Combine(IconDirectory,owner+".style"));
                if(!file.Exists || file.Length>1700000)return;
                var images=new JavaScriptSerializer().Deserialize<string[]>(File.ReadAllText(file.FullName));
                if(images?.Length!=24)return;
                savedIcons=images;iconRevision=Guid.NewGuid().ToString("N");
            } catch(Exception) {savedIcons=null;}
        }
    }
}
