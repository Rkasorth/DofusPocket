using System;
using System.Drawing;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace DofusPocket
{
    internal sealed partial class Widget
    {
        readonly MobileHold heldKey=new MobileHold(Game.GetForegroundWindow,(key,down)=>{
            var stroke=Sequence(key)[down?0:1];
            return SendStrokes(1,new[]{stroke},40)==1;
        });
        MobileServer mobile;
        MobileSession phone;
        Command mobileConfig;

        void MobileConfigure(Command cfg)
        {
            heldKey.Stop();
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
                Regex.IsMatch(cfg.arg??"",@"^[^\s@]+@[^\s@]+\.[^\s@]+$") && ValidKeys(cfg.keys)) {
                try {
                    mobileConfig=cfg;
                    phone=new MobileSession();
                    mobile=new MobileServer(cfg.target,cfg.arg,(path,secret,ticket)=>{
                        var arrival=DateTime.UtcNow;
                        // Only the HTTP worker waits. Leave the window message loop free
                        // to process restore and foreground events during activation.
                        var result=Invoke(new Func<object>(()=>{
                            if(mobileConfig!=cfg || mobile==null)return null;
                            if((DateTime.UtcNow-arrival).TotalSeconds>=2)
                                throw new TimeoutException();
                            return PhoneRequest(path,secret,ticket);
                        }));
                        return result is Task<object> activation ? activation.GetAwaiter().GetResult() : result;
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
                {
                    var scale=Math.Min(1.0,Math.Min(900.0/image.Width,210.0/image.Height));
                    if(scale==1.0)return Game.Encode(image);
                    using(var small=new Bitmap(image,Math.Max(1,(int)(scale*image.Width)),Math.Max(1,(int)(scale*image.Height))))
                        return Game.Encode(small);
                }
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
            if(path=="/hold/up"){
                // A release may reach the PC before its key-down request.
                phone.Cancel(ticket);
                return new {ok=heldKey.Release(ticket)};
            }
            if(path=="/hold/keep")
                return new {ok=heldKey.Renew(ticket,c=>pending==null && hover==null && Game.Ready(c))};
            bool state=path=="/state";
            rotation.Refresh(!state);
            var members=rotation.Team.Members;
            var fg=Game.GetForegroundWindow();
            var active=members.Find(c=>c.Handle==fg);
            var context=rotation.Version+"|"+fg+"|"+string.Join(",",members.Select(c=>c.id+":"+c.ko));
            if(state) {
                string life=null;
                if(active!=null && pending==null && hover==null && Game.Active(out var hwnd,out var area) && hwnd==fg)
                    life=Preview(mobileConfig.h,fg,area,.22);
                LoadStyle(active);
                return new {members,active=active?.id,keys=mobileConfig.keys,life,
                    icons=ticket==iconRevision?null:savedIcons,revision=iconRevision,ticket=phone.Issue(context)};
            }
            if(!phone.Consume(ticket,context)) return new {error="Équipe ou fenêtre modifiée. Réessaie."};
            if(!heldKey.Stop())return new {error="Relâchement en cours."};
            if(hover!=null || pending!=null || Interrupted() || Pressed(91) || Pressed(92))
                return new {error="Scan ou saisie en cours sur le PC."};
            if(path=="/hold/w" || path=="/hold/z"){
                int vk=PhoneKey(path.Substring(5),mobileConfig.keys);
                if(active==null || string.IsNullOrEmpty(active.name) || rotation.Reserved(vk) ||
                    Pressed(vk) || !Game.Ready(active) || !heldKey.Start(active,vk,ticket))
                    return new {error="Maintien indisponible."};
                return new {ok=true};
            }
            bool menu=path=="/quests" || path=="/escape" || path=="/paste" || path=="/copy" || path=="/enter" || path=="/w" || path=="/z";
            if(menu || path.StartsWith("/slot/")) {
                int key=PhoneKey(path,mobileConfig.keys);
                if(key==0 || rotation.Reserved((key&1792)|VirtualKey(key)) || Pressed(VirtualKey(key)) || active==null || (!menu && active.ko) ||
                    string.IsNullOrEmpty(active.name) || !Game.Ready(active) || !Tap(fg,key))
                    return new {error="Touche indisponible ou DOFUS inactif."};
                return new {ok=true};
            }
            // Resolve once against the exact roster validated by the ticket.
            // Never advance a second time if Windows is still restoring the target.
            Character target=null;
            if(path=="/next" || path=="/prev")target=rotation.StepTarget(fg,path=="/next"?1:-1);
            else if(path.StartsWith("/focus/"))target=members.Find(c=>c.id==path.Substring(7));
            if(target==null)return new {error="Aucune autre fenêtre disponible."};
            var session=phone;
            return ActivatePhoneWindow(target,fg,()=>!IsDisposed && mobile!=null && session==phone &&
                pending==null && hover==null && !Interrupted() && !Pressed(91) && !Pressed(92));
        }

        internal static async Task<object> ActivatePhoneWindow(Character target,IntPtr origin,Func<bool> allowed)
        {
            var start=System.Diagnostics.Stopwatch.StartNew();
            int attempts=0;
            while(start.ElapsedMilliseconds<550 && allowed()){
                var foreground=Game.GetForegroundWindow();
                if(foreground!=origin && foreground!=target.Handle && foreground!=IntPtr.Zero)break;
                if(foreground==target.Handle && Game.Ready(target))
                    return new {ok=true,active=target.id};
                if(attempts<3 && start.ElapsedMilliseconds>=attempts*100){
                    if(!Game.SameClient(target))break;
                    Game.Focus(target.Handle);
                    attempts++;
                }
                await Task.Delay(25);
            }
            return new {error="Changement non confirmé. Vérifie la fenêtre DOFUS sur le PC."};
        }

        [StructLayout(LayoutKind.Explicit,Size=40)]
        internal struct Stroke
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
        static int VirtualKey(int chord)=>chord>=2048?(int)ScanCode((uint)(chord&255),3):chord&255;
        internal static bool ValidChord(int chord)
        {
            var key=chord&255;
            if(chord>=2048 && chord<6144)
                return key==12 || key==13 || key==26 || key==27 || key==39 || key==40 ||
                    key==41 || key==43 || key==51 || key==52 || key==53 || key==86;
            return chord>=0 && chord<2048 && !((chord&256)!=0 && key==115) &&
                (key==32 || key>=48 && key<=57 || key>=65 && key<=90 ||
                 key>=96 && key<=105 || key>=112 && key<=123);
        }
        internal static int PhoneKey(string path,int[] keys)
        {
            // These shortcuts only inject keystrokes. No clipboard data crosses the network.
            if(path=="/paste")return 512|86;
            if(path=="/copy")return 512|67;
            if(path=="/enter")return 13;
            if(path=="/w")return 87;
            if(path=="/z")return 90;
            if(path=="/escape")return 27;
            if(path=="/quests")return keys.Length==26?keys[25]:81;
            return path.StartsWith("/slot/") && int.TryParse(path.Substring(6),out int index) &&
                index>=0 && index<25 ? keys[index] : 0;
        }

        static bool ValidKeys(int[] keys)=>keys?.Length==26 && keys.All(k=>k==0 || ValidChord(k));

        internal static Stroke[] Sequence(int chord)
        {
            // Enter and Escape are fixed menu actions, never saved chords.
            if(chord!=27 && chord!=13 && !ValidChord(chord)) return Array.Empty<Stroke>();
            var keys=new List<int>();
            if((chord&512)!=0) keys.Add(17);
            if((chord&256)!=0) keys.Add(18);
            if((chord&1024)!=0) keys.Add(16);
            keys.Add(chord&255);
            var down=keys.Select(key=>new Stroke{type=1,key=(ushort)key,scan=(ushort)ScanCode((uint)key,0)}).ToArray();
            if(chord>=2048)down[down.Length-1]=new Stroke{type=1,scan=(ushort)(chord&255),flags=8};
            return down.Concat(down.Reverse().Select(x=>{x.flags|=2;return x;})).ToArray();
        }
        static bool Tap(IntPtr game,int key)
        {
            var seq=Sequence(key);
            if(seq.Length==0 || Interrupted() || Game.GetForegroundWindow()!=game) return false;
            int sent=(int)SendStrokes((uint)seq.Length,seq,40);
            if(sent==seq.Length)return true;
            // Release only the keys whose down events were actually delivered.
            int held=Math.Min(sent,seq.Length-sent);
            if(held>0) SendStrokes((uint)held,seq.Skip(seq.Length-held).ToArray(),40);
            return false;
        }
    }
}
