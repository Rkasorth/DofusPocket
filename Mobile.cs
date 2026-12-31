using System;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace DofusPocket
{
    internal sealed partial class Widget
    {
        MobileServer mobile;
        MobileSession phone;
        Command mobileConfig;

        void MobileConfigure(Command cfg)
        {
            if(cfg.arg=="pair" && mobile!=null) {
                Send(new {type="mobile",running=true,code=phone.PairCode(),note="Code valable deux minutes · cinq essais"});
                return;
            }
            mobile?.Dispose();
            mobile=null;
            phone=null;
            if(!cfg.enabled) {
                Send(new {type="mobile",running=false,note="Serveur arrêté"});
                return;
            }
            string note="Vérifie le domaine, l’adresse Access et les touches.";
            if(Regex.IsMatch(cfg.target??"",@"^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$") &&
                Regex.IsMatch(cfg.arg??"",@"^[^\s@]+@[^\s@]+\.[^\s@]+$") && cfg.keys?.Length==25 &&
                cfg.keys.All(k=>k==0 || k==32 || k>=48 && k<=57 || k>=65 && k<=90 || k>=112 && k<=123)) {
                try {
                    mobileConfig=cfg;
                    phone=new MobileSession();
                    mobile=new MobileServer(cfg.target,cfg.arg,(path,secret,ticket)=>{
                        var arrival=DateTime.UtcNow;
                        return Invoke(new Func<object>(()=>mobileConfig==cfg && mobile!=null &&
                            (DateTime.UtcNow-arrival).TotalSeconds<2 ? PhoneRequest(path,secret,ticket) : null));
                    });
                    note="Serveur local actif · téléphone à associer";
                } catch(System.Net.Sockets.SocketException) {note="Port local 17861 indisponible.";}
            }
            Send(new {type="mobile",running=mobile!=null,note});
        }

        string Preview(RegionBox box,IntPtr window,Rectangle area,double maxWidth)
        {
            if(box==null || !box.Valid() || box.w>maxWidth || box.h>.22) return null;
            var crop=box.At(area);
            if((long)crop.Width*crop.Height>800000) return null;
            try {
                using(var image=Game.Copy(window,crop,Covers()))
                using(var small=new Bitmap(image,Math.Min(900,image.Width),Math.Min(210,image.Height)))
                    return Game.Encode(small);
            } catch(InvalidOperationException) {return null;}
        }

        object PhoneRequest(string path,string secret,string ticket)
        {
            if(path=="/pair") {
                var token=phone.Pair(secret);
                if(token==null) return null;
                Send(new {type="mobile",running=true,note="Téléphone associé"});
                return new {token};
            }
            if(!phone.Authorized(secret) || rotation==null) return null;
            bool state=path=="/state";
            rotation.Refresh(!state);
            var members=rotation.Team.Members;
            var fg=Game.GetForegroundWindow();
            var active=members.Find(c=>c.Handle==fg);
            var context=rotation.Version+"|"+fg+"|"+string.Join(",",members.Select(c=>c.id+":"+c.ko));
            if(state) {
                string bar=null,life=null;
                if(active!=null && pending==null && hover==null && Game.Active(out var hwnd,out var area) && hwnd==fg) {
                    bar=Preview(mobileConfig.i,fg,area,.60);
                    life=Preview(mobileConfig.h,fg,area,.22);
                }
                return new {members,active=active?.id,keys=mobileConfig.keys,bar,life,ticket=phone.Issue(context)};
            }
            if(!phone.Consume(ticket,context)) return new {error="Équipe ou fenêtre modifiée. Réessaie."};
            if(hover!=null || pending!=null || Interrupted() || Pressed(91) || Pressed(92))
                return new {error="Scan ou saisie en cours sur le PC."};
            if(path.StartsWith("/slot/")) {
                int index=int.Parse(path.Substring(6));
                int key=index<25?mobileConfig.keys[index]:0;
                if(key==0 || rotation.Reserved(key) || Pressed(key) || active==null || active.ko ||
                    string.IsNullOrEmpty(active.name) || !Game.Active(out var hwnd,out _) || hwnd!=fg || !Tap(fg,key))
                    return new {error="Touche indisponible ou DOFUS inactif."};
                return new {ok=true};
            }
            Character target=null;
            if(path=="/next" || path=="/prev") target=rotation.Step(path=="/next"?1:-1);
            else if(path.StartsWith("/focus/")) {
                target=members.Find(c=>c.id==path.Substring(7));
                if(target!=null) rotation.Select(target.id);
            }
            if(target==null || Game.GetForegroundWindow()!=target.Handle)
                return new {error="Fenêtre indisponible. Active DOFUS sur le PC."};
            return new {ok=true};
        }

        [StructLayout(LayoutKind.Explicit,Size=40)]
        struct Stroke
        {
            [FieldOffset(0)] public uint type;
            [FieldOffset(8)] public ushort key;
            [FieldOffset(10)] public ushort scan;
            [FieldOffset(12)] public uint flags;
        }
        [DllImport("user32.dll",EntryPoint="SendInput")]
        static extern uint SendStrokes(uint count,Stroke[] data,int size);
        [DllImport("user32.dll",EntryPoint="MapVirtualKeyW")]
        static extern uint ScanCode(uint key,uint mode);
        static bool Tap(IntPtr game,int key)
        {
            var down=new Stroke{type=1,key=(ushort)key,scan=(ushort)ScanCode((uint)key,0)};
            var up=down;up.flags=2;
            if(Game.GetForegroundWindow()!=game) return false;
            var sent=SendStrokes(2,new[]{down,up},40);
            if(sent==1) SendStrokes(1,new[]{up},40);
            return sent==2;
        }
    }
}
