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
        bool marketBusy;
        static Rectangle MarketPanel(Bitmap image,out bool trade)
        {
            var box=new Rectangle(0,0,image.Width,image.Height);
            var bits=image.LockBits(box,ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
            try {
                if(bits.Stride<=0){trade=false;return Rectangle.Empty;}
                var bytes=new byte[bits.Stride*bits.Height];
                Marshal.Copy(bits.Scan0,bytes,0,bytes.Length);
                return MarketGeometry.Find(bytes,image.Width,image.Height,bits.Stride,out trade);
            } finally {image.UnlockBits(bits);}
        }
        async Task CaptureMarket(Command cmd)
        {
            var seq=cmd.seq;
            var idle=new {type="marketFrame",seq};
            if(!watching || pending!=null || marketBusy || (WindowState==FormWindowState.Minimized && panes.Count==0) ||
                !Game.Active(out var handle,out var area)){Send(idle);return;}
            marketBusy=true;
            try {
                var game=handle.ToInt64().ToString();
                var mask=Covers();
                var packet=await Task.Run(()=>{
                    using(var frame=Game.Copy(handle,area,mask)){
                        var box=MarketPanel(frame,out var trade);
                        var kind=trade?"trade":box.IsEmpty?"":"recipe";
                        string picture=null,log=null;
                        if(!box.IsEmpty)
                            using(var part=frame.Clone(box,frame.PixelFormat)) picture=Game.Encode(part);
                        // Never confuse the green acceptance label with the chat receipt.
                        if(trade || cmd.enabled){
                            var custom=cmd.c!=null && cmd.c.Valid();
                            var chat=custom?cmd.c.At(area):Game.CombatPanel(area);
                            chat.Offset(-area.X,-area.Y);
                            if(!custom) chat.Width=(int)(chat.Width*.53);
                            using(var part=frame.Clone(chat,frame.PixelFormat)) log=Game.Encode(part);
                        }
                        return new {type="marketFrame",seq,game,kind,picture,log};
                    }
                });
                if(watching && pending==null && Game.GetForegroundWindow()==handle) Send(packet);
                else Send(idle);
            }catch(Exception){Send(idle);}
            finally{marketBusy=false;}
        }
    }
}
