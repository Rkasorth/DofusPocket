// Only the smoke executable on the hosted Windows runner uses this form.
// Validate the notifications Windows actually sends, not just Cursor.Position.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DofusPocket
{
    internal sealed partial class Widget
    {
        internal async Task TestHoverMovement(){
            if(Environment.GetEnvironmentVariable("GITHUB_ACTIONS")!="true" ||
               Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT")!="github-hosted") return;
            using(var form=new Form {
                Text="Survol-Test - Eniripsa - 3.8.4.9 - Release",
                StartPosition=FormStartPosition.Manual,Location=new Point(30,40),
                TopMost=true,ClientSize=new Size(520,320)
            }){
                var events=new HashSet<Point>();
                bool hovered=false;
                form.MouseMove+=(o,e)=>events.Add(form.PointToScreen(e.Location));
                form.MouseHover+=(o,e)=>hovered=true;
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
                    events.Clear();hovered=false;
                    await EnterSlot(h);
                    await Task.Delay(Math.Max(700,SystemInformation.MouseHoverTime+300));
                    if(!Guard(h) || events.Count<2 || !events.Contains(center) || !hovered)
                        throw new Exception("Windows hover failed: moves="+events.Count+", hover="+hovered);
                    Console.WriteLine("Windows hover OK: two mouse moves and MouseHover received on test form.");
                }finally{
                    StopHover(null,true);
                    RotationSmoke.Handles.Remove(handle);
                    form.Close();
                }
            }
        }
    }
}
