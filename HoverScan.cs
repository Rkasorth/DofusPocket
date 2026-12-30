using System;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DofusPocket
{
    // One explicitly armed scan. A fresh grid is required after every wheel tick.
    internal sealed partial class Widget
    {
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
        [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
        // x64 INPUT with MOUSEINPUT. This path never generates a button or key event.
        [StructLayout(LayoutKind.Sequential)]
        internal struct MouseInput {
            public uint type;
            public int padding,x,y,delta;
            public uint flags,time;
            public UIntPtr extra;
        }
        [DllImport("user32.dll")] static extern uint SendInput(uint count, ref MouseInput input, int size);

        // Map the centre of a physical pixel across every monitor, including
        // displays to the left of the primary. Windows uses 16-bit coordinates.
        internal static Point AbsolutePoint(Point p,Rectangle screen){
            if(!screen.Contains(p)) throw new ArgumentOutOfRangeException(nameof(p));
            int Scale(int n,int span) => (int)(((long)n*65536+32768)/span);
            return new Point(Scale(p.X-screen.Left,screen.Width),Scale(p.Y-screen.Top,screen.Height));
        }
        internal static MouseInput MouseMoveAt(Point p,Rectangle screen){
            var q=AbsolutePoint(p,screen);
            const uint move=0x0001, noCoalesce=0x2000, virtualDesk=0x4000, absolute=0x8000;
            return new MouseInput{x=q.X,y=q.Y,flags=move|noCoalesce|virtualDesk|absolute};
        }
        sealed class HoverSession : IDisposable
        {
            public int seq,step,slots,scrolls;
            public IntPtr window;
            public string name;
            public Rectangle area,slot;
            public Point original,expected,park;
            public Point? arriving;
            public Bitmap baseline;
            public bool running,busy;
            public int attempt;
            public DateTime deadline;
            public readonly SpellHint badge=new SpellHint();
            public void Show(string text){
                badge.Display(new Point(area.Left+area.Width/2,area.Top+38),0,
                    text+"   ·   Échap pour arrêter",Color.FromArgb(218,191,255));
            }
            public readonly Timer watch=new Timer{Interval=35};
            public void Dispose(){watch.Dispose();badge.Dispose();baseline?.Dispose();baseline=null;}
        }
        HoverSession hover;

        static bool Pressed(int key) => (GetAsyncKeyState(key)&0x8000)!=0;
        static bool Interrupted() => Pressed(27) || Pressed(1) || Pressed(2) || Pressed(4) ||
            Pressed(5) || Pressed(6) || Pressed(16) || Pressed(17) || Pressed(18);
        static bool Guard(HoverSession h) => !Interrupted() &&
            Game.ClientArea(h.window,out var area) && area==h.area && AtExpectedPoint(h);
        static bool AtExpectedPoint(HoverSession h){
            var position=Cursor.Position;
            return position==h.expected || position==h.arriving;
        }
        static bool Target(HoverSession h){
            var players=Game.Windows().Where(w=>string.Equals(h.name,w.name,StringComparison.OrdinalIgnoreCase)).ToArray();
            return players.Length==1 && players[0].Handle==h.window;
        }
        internal static bool HoverCell(RegionBox box,Rectangle area,out Rectangle slot){
            slot=Rectangle.Empty;
            if(box==null || !box.Valid()) return false;
            slot=box.At(area);
            return slot.Width>=25 && slot.Width<=260 && Math.Abs(slot.Width-slot.Height)<=3 &&
                slot.Width*5<area.Width && slot.Height*3<area.Height;
        }

        // Compare the actual artwork with the pre-hover snapshot. Ignore a
        // uniform selection tint, count digits and the link badge.
        internal static bool StillHere(Bitmap page,Rectangle cell,Bitmap live){
            int changed=0,contrast=0;
            var a=page.GetPixel(cell.Left+cell.Width/12,cell.Top+cell.Height*10/12);
            var b=live.GetPixel(cell.Width/12,cell.Height*10/12);
            for(int y=2;y<=9;y++) for(int x=2;x<=9;x++){
                int u=x*cell.Width/11,v=y*cell.Height/11;
                var p=page.GetPixel(cell.X+u,cell.Y+v);
                var q=live.GetPixel(u,v);
                int d=Math.Abs(p.R-q.R)+Math.Abs(p.G-q.G)+Math.Abs(p.B-q.B);
                int tint=Math.Abs(p.R-q.R-a.R+b.R)+Math.Abs(p.G-q.G-a.G+b.G)+Math.Abs(p.B-q.B-a.B+b.B);
                if(Math.Min(d,tint)>96) changed++;
                if(Math.Abs(p.R-a.R)+Math.Abs(p.G-a.G)+Math.Abs(p.B-a.B)>48) contrast++;
            }
            return contrast>=3 && changed<=Math.Max(7,contrast/2);
        }
        static bool SameCell(HoverSession h){
            var local=h.slot;
            local.Offset(-h.area.X,-h.area.Y);
            using(var live=Game.Copy(h.window,h.slot))
                return StillHere(h.baseline,local,live);
        }
        void StopHover(string reason=null,bool restore=false){
            var h=hover;
            if(h==null) return;
            hover=null;
            h.Dispose();
            if(restore && h.running && Guard(h) && h.area.Contains(h.original) &&
                WindowFromPoint(h.original)==h.window) SetCursorPos(h.original.X,h.original.Y);
            if(reason!=null) Send(new {type="hoverFrame",seq=h.seq,error=reason});
        }
        void RequireHover(HoverSession h){
            if(hover!=h || !Guard(h) || !Target(h) || pending!=null) throw new OperationCanceledException();
        }
        async Task MoveHover(HoverSession h,Point p){
            RequireHover(h);
            var screen=SystemInformation.VirtualScreen;
            if(!h.area.Contains(p) || !screen.Contains(p) || WindowFromPoint(p)!=h.window || !Guard(h))
                throw new OperationCanceledException();
            // Moving the system pointer alone can leave the in-game hover
            // target unchanged. Deliver an actual Windows mouse move event.
            var input=MouseMoveAt(p,screen);
            h.arriving=p;
            if(SendInput(1,ref input,Marshal.SizeOf(typeof(MouseInput)))!=1){
                StopHover("Mouvement de souris refusé par Windows.");
                throw new OperationCanceledException();
            }
            // Input delivery can lag SendInput. Only tolerate the old position
            // while waiting, never chase a pointer that the user has moved.
            for(int i=0;i<6;i++){
                if(hover!=h) throw new OperationCanceledException();
                var pos=Cursor.Position;
                if(pos==p){
                    h.expected=p;h.arriving=null;
                    if(!Guard(h) || WindowFromPoint(p)!=h.window) throw new OperationCanceledException();
                    return;
                }
                if(pos!=h.expected || !Guard(h)) break;
                await Task.Delay(10);
            }
            throw new OperationCanceledException();
        }
        async Task EnterSlot(HoverSession h){
            var r=h.slot;
            var center=new Point(r.Left+r.Width/2,r.Top+r.Height/2);
            int side=h.expected.X<center.X ? -1 : 1;
            await MoveHover(h,new Point(center.X+side*r.Width/4,center.Y));
            await Task.Delay(75);
            await MoveHover(h,center);
        }
        static Point ParkingPoint(HoverSession h,RegionBox box){
            if(!HoverCell(box,h.area,out var first) || Math.Abs(first.Left-h.slot.Left)>5.1*h.slot.Width ||
               first.Top>h.slot.Top+3 || h.slot.Top-first.Top>9.6*h.slot.Height)
                throw new OperationCanceledException();
            return new Point(first.Left+first.Width/2,first.Top-first.Height);
        }
        async Task ScrollHover(HoverSession h,Point park,bool up){
            // Leave the previous item before checking the wheel target.
            // Its tooltip can be over the middle of the grid.
            await MoveHover(h,park);
            await Task.Delay(260);
            RequireHover(h);
            if(!SameCell(h)) throw new OperationCanceledException();
            await EnterSlot(h);
            await Task.Delay(155);
            RequireHover(h);
            if(WindowFromPoint(h.expected)!=h.window || !SameCell(h) || !Guard(h))
                throw new OperationCanceledException();
            var wheel=new MouseInput{delta=up?120:-120,flags=0x0800};
            if(SendInput(1,ref wheel,Marshal.SizeOf(typeof(MouseInput)))!=1){
                StopHover("Molette refusée par Windows.");
                throw new OperationCanceledException();
            }
            // Keep the pointer over the panel while the client handles the
            // wheel. Then let the scroll animation and the tooltip settle.
            await Task.Delay(380);
            await MoveHover(h,park);
            h.slot=Rectangle.Empty;
            await Task.Delay(430);
            RequireHover(h);
        }
        async Task HoverPage(HoverSession h){
            RequireHover(h);
            h.baseline?.Dispose();
            h.baseline=Game.Copy(h.window,h.area,Covers());
            h.slots=0;h.attempt=0;
            // Encode a separate copy so cancellation can dispose the session immediately.
            string inv;
            using(var image=(Bitmap)h.baseline.Clone()) inv=await Task.Run(()=>Game.Equipment(image));
            RequireHover(h);
            Send(new {type="hoverFrame",seq=h.seq,step=h.step,game=h.window.ToInt64().ToString(),inv});
        }
        async Task HoverStart(HoverSession h){
            var end=DateTime.UtcNow.AddSeconds(25);
            while(hover==h && DateTime.UtcNow<end){
                await Task.Delay(120);
                if(hover!=h) return;
                if(Pressed(27)) throw new OperationCanceledException();
                if(!Game.Active(out h.window,out h.area) || !Target(h) || Interrupted()) continue;
                h.expected=h.original=Cursor.Position;
                h.running=true;
                h.watch.Tick+=(s,e)=>{
                    if(hover!=h) return;
                    if(!Guard(h)) StopHover("Survol interrompu. La souris est libre.");
                    else if(DateTime.UtcNow>h.deadline) StopHover("Délai de lecture dépassé.",true);
                };
                h.watch.Start();
                h.Show("Survol imminent");
                await Task.Delay(850);
                await HoverPage(h);
                return;
            }
            if(hover==h) StopHover("Fenêtre du personnage introuvable ou nom en double.");
        }
        async Task HoverCommand(Command cmd){
            var h=hover;
            if(cmd.arg=="start"){
                if(h!=null || cmd.seq>=0 || string.IsNullOrWhiteSpace(cmd.target)) return;
                hover=h=new HoverSession{seq=cmd.seq,name=cmd.target};
            }else if(h==null || h.seq!=cmd.seq) return;
            if(cmd.arg=="stop" || cmd.arg=="finish"){StopHover(null,cmd.arg=="finish");return;}
            if(h.busy || cmd.step!=h.step+1){StopHover("Séquence interrompue.");return;}
            h.busy=true;h.step=cmd.step;h.deadline=DateTime.UtcNow.AddSeconds(45);
            try {
                if(cmd.arg=="start"){await HoverStart(h);return;}
                RequireHover(h);
                if(!h.running || h.baseline==null) throw new OperationCanceledException();
                if(cmd.arg=="refresh"){
                    await Task.Delay(550);
                    RequireHover(h);
                    await HoverPage(h);
                    return;
                }
                string cleared=null;
                if(cmd.arg=="wait" || cmd.arg=="retry"){
                    if(h.slot.IsEmpty || h.attempt!=(cmd.arg=="wait"?1:2))
                        throw new OperationCanceledException();
                    h.attempt++;
                    if(cmd.arg=="retry"){
                        h.Show("Nouvel essai");
                        // Re-enter from the filter strip, outside the grid.
                        await MoveHover(h,h.park);
                        await Task.Delay(300);
                        RequireHover(h);
                        if(!SameCell(h)) throw new OperationCanceledException();
                        // The initial frame may itself contain an old tooltip.
                        using(var clean=Game.Copy(h.window,h.area,Covers()))
                            cleared=await Task.Run(()=>Game.Equipment(clean));
                        await EnterSlot(h);
                    }
                }else{
                    if(!HoverCell(cmd.i,h.area,out h.slot)) throw new OperationCanceledException();
                    var center=new Point(h.slot.X+h.slot.Width/2,h.slot.Y+h.slot.Height/2);
                    string panel=cmd.target=="bank"?"Banque":"Sac";
                    if(cmd.arg=="wheel"){
                        h.Show(panel+(cmd.up?" · Remontée":" · Défilement"));
                        // Up to 2 000 wheel events per direction and panel.
                        if(++h.scrolls>8000) throw new OperationCanceledException();
                        await ScrollHover(h,ParkingPoint(h,cmd.d),cmd.up);
                        await HoverPage(h);
                        return;
                    }
                    if(cmd.arg!="slot" || ++h.slots>90) throw new OperationCanceledException();
                    h.Show(panel+" · Case "+(cmd.index+1));
                    h.attempt=1;
                    h.park=ParkingPoint(h,cmd.a);
                    await EnterSlot(h);
                }
                // The second check keeps the mouse completely still. Only
                // retry the entry after the first two seconds have elapsed.
                await Task.Delay(h.attempt==1?580:h.attempt==2?1450:2250);
                RequireHover(h);
                if(WindowFromPoint(h.expected)!=h.window || !SameCell(h)){
                    StopHover("La case a changé. Vérifie la grille et relance le survol.",true);return;
                }
                // Reuse the last tooltip location. A full frame is requested
                // again if the panel swaps sides or its title is slow to appear.
                bool crop=h.attempt==1 && cmd.d!=null && cmd.d.Valid() && cmd.d.w*h.area.Width<9*h.slot.Width &&
                    cmd.d.h*h.area.Height<2.6*h.slot.Height;
                var region=crop?cmd.d.At(h.area):h.area;
                using(var shot=Game.Copy(h.window,region,Covers())){
                    var tip=await Task.Run(()=>crop?Game.Encode(shot):Game.Equipment(shot));
                    RequireHover(h);
                    Send(new {type="hoverFrame",seq=h.seq,step=h.step,game=h.window.ToInt64().ToString(),tip,crop,cleared});
                }
            }catch(OperationCanceledException){
                if(hover==h) StopHover("Survol interrompu. Vérifie le personnage, la fenêtre et la grille.");
            }catch(Exception){
                if(hover==h) StopHover("Survol indisponible. Vérifie la fenêtre de DOFUS.",true);
            }finally{h.busy=false;}
        }
    }
}
