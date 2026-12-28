// Only the smoke executable on the hosted Windows runner uses this form.
// Validate the notifications Windows actually sends, not just Cursor.Position.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DofusPocket
{
    internal sealed partial class Widget
    {
        [StructLayout(LayoutKind.Sequential)]
        struct MouseTracking {
            public int size;
            public uint flags;
            public IntPtr window;
            public uint delay;
        }
        [DllImport("user32.dll",SetLastError=true)]
        static extern bool TrackMouseEvent(ref MouseTracking tracking);

        internal async Task TestHoverMovement(){
            if(Environment.GetEnvironmentVariable("GITHUB_ACTIONS")!="true" ||
               Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT")!="github-hosted") return;
            using(var form=new Form {
                Text="Survol-Test - Eniripsa - 3.8.4.9 - Release",
                StartPosition=FormStartPosition.Manual,Location=new Point(30,40),
                TopMost=true,ClientSize=new Size(520,320)
            }){
                var handle=form.Handle;
                RotationSmoke.Handles.Add(handle);
                try{
                    form.Show();form.Activate();
                    await Task.Delay(160);
                    if(!Game.ClientArea(handle,out var area)) throw new Exception("Hover test form lost focus.");
                    var start=Cursor.Position;
                    var slot=new Rectangle(area.X+(start.X<area.X+260?320:100),area.Y+140,60,60);
                    var center=new Point(slot.X+30,slot.Y+30);
                    if(WindowFromPoint(center)!=handle) throw new Exception("Hover test form covered.");
                    var h=hover=new HoverSession{window=handle,name="Survol-Test",area=area,
                        original=start,expected=start,slot=slot,running=true};
                    // WinForms may have already consumed the one-shot hover
                    // when this form appeared under the runner's pointer.
                    // Arm tracking on the test form only, on the actual centre move.
                    var events=new HashSet<Point>();
                    var entry=new Point(center.X+(start.X<center.X?-15:15),center.Y);
                    bool armed=false,hovered=false;
                    int trackingError=0;
                    var elapsed=new System.Diagnostics.Stopwatch();
                    form.MouseMove+=(o,e)=>{
                        var position=form.PointToScreen(e.Location);
                        events.Add(position);
                        if(position!=center || armed) return;
                        var tracking=new MouseTracking{
                            size=Marshal.SizeOf(typeof(MouseTracking)),flags=1, // TME_HOVER
                            window=handle,delay=(uint)SystemInformation.MouseHoverTime
                        };
                        armed=TrackMouseEvent(ref tracking);
                        if(!armed) trackingError=Marshal.GetLastWin32Error();
                    };
                    form.MouseHover+=(o,e)=>{
                        if(armed && Cursor.Position==center){
                            hovered=true;
                            Console.WriteLine("MouseHover received after "+elapsed.ElapsedMilliseconds+" ms.");
                        }
                    };
                    Console.WriteLine("System MouseHoverTime="+SystemInformation.MouseHoverTime+" ms.");
                    elapsed.Start();
                    await EnterSlot(h);
                    // The first Windows tracking interval may restart when
                    // the pointer travels from the entry point to the centre.
                    // Exercise the same stationary wait used by the scan.
                    for(int tick=0;tick<40 && !hovered;tick++) await Task.Delay(50);
                    if(!Guard(h) || !events.Contains(entry) || !events.Contains(center) || !hovered)
                        throw new Exception("Windows hover failed: moves="+events.Count+", hover="+hovered+
                            ", armed="+armed+", error="+trackingError);
                    Console.WriteLine("Windows hover OK: two mouse moves and MouseHover received on test form.");
                    // Run the same wheel path as the scanner on two separate
                    // drawn panels. The window must receive each tick over the
                    // intended slot, before the pointer leaves for the header.
                    var left=new Rectangle(70,140,60,60);
                    var right=new Rectangle(360,140,60,60);
                    form.Paint+=(o,e)=>{
                        e.Graphics.FillEllipse(Brushes.DarkBlue,left);
                        e.Graphics.FillEllipse(Brushes.DarkRed,right);
                    };
                    var ticks=new List<MouseEventArgs>();
                    form.MouseWheel+=(o,e)=>ticks.Add(e);
                    form.Refresh();
                    await Task.Delay(160);
                    h.baseline=Game.Copy(handle,area);
                    foreach(var panel in new[]{left,right}){
                        foreach(bool up in new[]{true,false,false}){
                            var park=form.PointToScreen(new Point(panel.X+30,80));
                            h.slot=form.RectangleToScreen(panel);
                            int before=ticks.Count;
                            await ScrollHover(h,park,up);
                            if(ticks.Count!=before+1 || !panel.Contains(ticks[before].Location) ||
                               ticks[before].Delta!=(up?120:-120) || Cursor.Position!=park)
                                throw new Exception("Wheel tick lost or delivered over the wrong panel.");
                        }
                    }
                    Console.WriteLine("Windows wheel OK: bank then bag, six wheel events received on the correct panel.");
                }finally{
                    StopHover(null,true);
                    RotationSmoke.Handles.Remove(handle);
                    form.Close();
                }
            }
        }
    }
}
