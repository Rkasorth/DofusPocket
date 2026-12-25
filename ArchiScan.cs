using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DofusPocket
{
    internal sealed partial class Widget
    {
        bool archiBusy;
        static string Extract(Bitmap frame,Rectangle part)
        {
            var region=Rectangle.Intersect(new Rectangle(Point.Empty,frame.Size),part);
            if(region.Width<32 || region.Height<20) return null;
            using(var cut=frame.Clone(region,frame.PixelFormat)) return Game.Encode(cut);
        }

        static object Inspect(Bitmap frame,Point mouse,string id,int seq)
        {
            var bounds=new Rectangle(Point.Empty,frame.Size);
            var pixels=frame.LockBits(bounds,ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
            Rectangle logo;
            try {
                var bytes=new byte[pixels.Stride*frame.Height];
                Marshal.Copy(pixels.Scan0,bytes,0,bytes.Length);
                logo=ArchiMarker.Find(bytes,frame.Width,frame.Height,pixels.Stride);
            } finally { frame.UnlockBits(pixels); }

            bool hasLogo=!logo.IsEmpty;
            var center=hasLogo ? new Point(logo.Left+logo.Width/2,logo.Top) : mouse;
            int unit=hasLogo?logo.Height:Math.Max(24,Math.Min(62,(int)(frame.Height*.031)));
            // Most tooltips float just above the group. Include some room on
            // both sides and below the pointer when the tooltip hits a border.
            var box=new Rectangle(center.X-unit*12,center.Y-unit*14,unit*24,unit*(hasLogo?16:21));
            if(!hasLogo && (!bounds.Contains(center) || center.Y>frame.Height*.92 ||
                center.X<frame.Width*.18 && center.Y>frame.Height*.72)) return new {type="archiFrame",seq};
            if(!hasLogo && box.Left<frame.Width*.18 && box.Bottom>frame.Height*.72)
                box.Height=Math.Max(0,(int)(frame.Height*.72)-box.Top);
            var map=Game.Target(bounds,null,true);
            return new {type="archiFrame",seq,game=id,logo=hasLogo, x=center.X,y=center.Y,
                location=Extract(frame,map),group=Extract(frame,box)};
        }

        async Task CaptureArchi(Command cmd)
        {
            var idle=new {type="archiFrame",seq=cmd.seq};
            if(archiBusy || !watching || pending!=null || (WindowState==FormWindowState.Minimized && panes.Count==0)
                || !Game.Active(out var handle,out var area)){Send(idle);return;}
            archiBusy=true;
            try{
                var mouse=Cursor.Position;
                mouse.Offset(-area.X,-area.Y);
                using(var shot=Game.Copy(handle,area,Covers())){
                    var packet=await Task.Run(()=>Inspect(shot,mouse,handle.ToInt64().ToString(),cmd.seq));
                    if(watching && pending==null && Game.GetForegroundWindow()==handle) Send(packet);
                    else Send(idle);
                }
            }catch(Exception){Send(idle);}
            finally{archiBusy=false;}
        }
    }
}
