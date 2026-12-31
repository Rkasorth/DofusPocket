using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

namespace DofusPocket
{
    // One 12 × 2 atlas per character. Never persist the entire screen or the HUD.
    internal sealed partial class Widget
    {
        const int IconSide=40;
        string iconOwner,atlas,candidateOwner,candidate;
        string IconDirectory=>Path.Combine(home,"SpellIcons");
        internal static string IconOwner(Character c)
        {
            if(c==null || !Regex.IsMatch(c.name??"",@"^\p{L}[\p{L}\p{M}\d'’_-]{0,63}$")) return null;
            return c.breed+"-"+c.name.Normalize().ToUpperInvariant();
        }

        internal static Bitmap CropIcons(Bitmap source,out int colorful)
        {
            colorful=0;
            var result=new Bitmap(12*IconSide,2*IconSide,PixelFormat.Format24bppRgb);
            using(var g=Graphics.FromImage(result)) {
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                float w=source.Width/12f,h=source.Height/2f;
                for(int i=0;i<24;i++) {
                    int x=i%12,y=i/12;
                    var dst=new Rectangle(x*IconSide,y*IconSide,IconSide,IconSide);
                    g.DrawImage(source,dst,(x+.055f)*w,(y+.055f)*h,.89f*w,.89f*h,GraphicsUnit.Pixel);
                }
            }
            // Avoid automatically saving empty slots, dark overlays and the
            // mostly empty items bar. Manual refresh also works for sparse bars.
            for(int i=0;i<24;i++) {
                int bright=0,saturated=0;
                for(int y=5;y<37;y+=4) for(int x=5;x<37;x+=4) {
                    var p=result.GetPixel(i%12*IconSide+x,i/12*IconSide+y);
                    if(Math.Max(p.R,Math.Max(p.G,p.B))>=175)bright++;
                    if(p.GetSaturation()>.38f && p.GetBrightness()>.32f)saturated++;
                }
                if(bright>=6 && saturated>=5)colorful++;
            }
            return result;
        }

        void ClearSpellIcons()
        {
            iconOwner=atlas=candidate=candidateOwner=null;
            try {
                if(Directory.Exists(IconDirectory))
                    foreach(var file in Directory.GetFiles(IconDirectory,"*.png")) File.Delete(file);
            } catch(Exception) {Send(new {type="mobile",running=mobile!=null,note="Certaines icônes n’ont pas pu être effacées."});}
        }

        bool StoreIcons(string owner,string data)
        {
            if(owner==null || data==null || owner!=iconOwner) return false;
            try {
                Directory.CreateDirectory(IconDirectory);
                var path=Path.Combine(IconDirectory,owner+".png");
                var tmp=path+".tmp";
                File.WriteAllBytes(tmp,Convert.FromBase64String(data));
                if(File.Exists(path)) File.Replace(tmp,path,null);
                else File.Move(tmp,path);
                atlas=data;
                return true;
            } catch(IOException) {return false;}
              catch(UnauthorizedAccessException) {return false;}
        }

        string ReadIcons(Character active,string bar)
        {
            var owner=IconOwner(active);
            if(owner!=iconOwner) {
                iconOwner=owner;
                atlas=candidate=candidateOwner=null;
                if(owner!=null) {
                    var file=Path.Combine(IconDirectory,owner+".png");
                    try {
                        var info=new FileInfo(file);
                        if(info.Exists && info.Length>0 && info.Length<200000)
                            atlas=Convert.ToBase64String(File.ReadAllBytes(file));
                    } catch(IOException) {} catch(UnauthorizedAccessException) {}
                }
            }
            if(owner==null || bar==null) {candidate=candidateOwner=null;return atlas;}
            using(var bytes=new MemoryStream(Convert.FromBase64String(bar)))
            using(var bmp=new Bitmap(bytes)) {
                if(bmp.Width<144 || bmp.Height<24 || bmp.Width<4*bmp.Height || bmp.Width>8*bmp.Height) {
                    candidate=candidateOwner=null;
                    return atlas;
                }
                using(var image=CropIcons(bmp,out int filled)) {
                    var data=Game.Encode(image);
                    if(atlas==null && filled>=8 && candidateOwner==owner && candidate==data)StoreIcons(owner,data);
                    candidateOwner=owner;
                    candidate=data;
                    return atlas??candidate;
                }
            }
        }
    }
}
