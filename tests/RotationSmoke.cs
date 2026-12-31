// The smoke build uses four ordinary WinForms windows and a disposable profile.
// Only WM_HOTKEY delivery is simulated. It never sends input to the desktop.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

namespace DofusPocket
{
    internal static class RotationSmoke
    {
        internal static readonly HashSet<IntPtr> Handles=new HashSet<IntPtr>();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr id,IntPtr data);
        static void Check(bool value,string failure)
        {
            if(!value) throw new Exception("Rotation: "+failure);
        }
        static void Model()
        {
            var a=new Character((IntPtr)1,"Mon-Perso - Eniripsa - 3..8.4.9 - release");
            var b=new Character((IntPtr)2,"Tirets-Dans-Le-Nom - Cra - 3.8");
            var c=new Character((IntPtr)3,"DOFUS - Luna - Xélor - beta");
            var d=new Character((IntPtr)4,"Quatre - Bellaphone - release");
            Check(a.name=="Mon-Perso" && a.breed==7 && a.label=="Eniripsa","hyphenated name");
            Check(b.name=="Tirets-Dans-Le-Nom" && b.label=="Crâ" && c.breed==5 && d.breed==21,"breed");
            var plain=new Character((IntPtr)7,"DOFUS - 3.8.4.9 - release");
            Check(plain.name=="" && plain.breed==0,"login title");
            var p=new Party(null);
            p.Update(new[]{a,b,c,d,plain});
            Check(p.Remembered.Length==4,"temporary windows saved");
            p.Update(new[]{d,c,b,a});
            Check(p.Step((IntPtr)1,-1)==d && p.Step((IntPtr)4,1)==a,"wrap");
            Check(p.Step(IntPtr.Zero,1)==null && !p.Move("1","100000"),"foreign handle");
            p.SetKo(b.id,b.name,true);
            p.SetKo(c.id,c.name,true);
            Check(p.Step(a.Handle,1)==d && p.Step(d.Handle,-1)==a && p.Step(c.Handle,1)==d,"skip KO");
            p.SetKo(a.id,a.name,true);
            Check(p.Step(d.Handle,1)==null && p.Step(d.Handle,-1,true)==d,"only survivor");
            Check(p.Step(IntPtr.Zero,1,true)==d && p.Step(IntPtr.Zero,-1,true)==d,"outside without history");
            p.SetKo(d.id,d.name,true);
            Check(p.Step(c.Handle,1)==null && p.Step(c.Handle,-1,true)==null,"team wiped");
            p.FinishFight();
            Check(p.Step(a.Handle,1)==b && p.Step(b.Handle,-1)==a,"all back in order");
            var change=new Party(null);
            change.Update(new[]{b});
            change.SetKo(b.id,b.name,true);
            change.Update(new[]{new Character(b.Handle,b.name+" - Cra - 3.8")});
            Check(change.Members.Single().ko,"rescan lost KO");
            change.Update(new[]{new Character(b.Handle,"Replacement - Cra - 3.8")});
            change.SetKo(b.id,b.name,true);
            Check(!change.Members.Single().ko,"stale KO");
            p.Update(new[]{a,c,d});
            Check(p.Step(a.Handle,1)==c && p.Move(d.id,a.id),"skipping absent member");
            var again=new Party(p.Remembered);
            var reopened=new Character((IntPtr)5,"Tirets-Dans-Le-Nom - Crâ - 4.0");
            again.Update(new[]{c,a,d,reopened});
            Check(again.Members.SequenceEqual(new[]{d,reopened,a,c}),"returning character lost its slot");
            var copy=new Character((IntPtr)6,"Mon-Perso - Pandawa - release");
            again.Update(new[]{copy,a});
            again.Update(new[]{a,copy});
            Check(again.Members.Count==2 && again.Members[0]==a,"same nickname");
            again.Update(new[]{copy});
            Check(again.Step(copy.Handle,1)==null,"single window");
        }
        static Form Open(string title)
        {
            var f=new Form { Text=title+" - 3..8.4.9 - release", ClientSize=new Size(530,330) };
            Handles.Add(f.Handle);
            f.FormClosed+=(s,e)=>Handles.Remove(f.Handle);
            f.Show();
            return f;
        }
        static void Key(Widget widget,bool next,int virtualKey)
        {
            SendMessage(widget.Handle,0x0312,(IntPtr)(next?0x5042:0x5041),(IntPtr)(virtualKey<<16));
        }
        // Exercise the embedded WebView with external drops disabled, as in production.
        static async Task DragFirstRow(WebView2 web)
        {
            var json=new JavaScriptSerializer();
            var pos=json.Deserialize<double[][]>(await web.ExecuteScriptAsync(
                "Array.from(document.querySelectorAll('.member .identity'),b=>{let r=b.getBoundingClientRect();return [r.left+36,r.top+r.height/2]})"));
            async Task Mouse(string type,double y,bool down)
            {
                var payload=new {type,x=pos[0][0],y,button="left",buttons=down?1:0,clickCount=1};
                await web.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json.Serialize(payload));
            }
            await Mouse("mousePressed",pos[0][1],true);
            for(int step=1;step<=5;step++)
                await Mouse("mouseMoved",pos[0][1]+(pos[1][1]-pos[0][1])*step/5,true);
            await Mouse("mouseReleased",pos[1][1],false);
        }

        static Task Active(WebView2 web,string id)
        {
            return WindowsSmoke.Wait(web,"document.querySelector('.face[aria-current=true]')?.dataset.member==='"+id+"'");
        }
        internal static async Task Run(Widget widget,WebView2 web,string profile)
        {
            Model();
            await web.ExecuteScriptAsync("toggleAuto(false); $('tabParty').click()");
            var json=new JavaScriptSerializer();
            var path=Path.Combine(profile,"rotation.json");
            RotationSettings Read() => json.Deserialize<RotationSettings>(File.ReadAllText(path));
            using(var a=Open("Mon-Perso - Eniripsa"))
            using(var b=Open("Deux - Iop"))
            using(var c=Open("Trois - Pandawa"))
            using(var d=Open("Quatre - Crâ")) {
                await WindowsSmoke.Wait(web,"document.querySelectorAll('.face').length===4 && $('roster').textContent.includes('Mon-Perso')");
                var panda=Game.Windows().Single(m=>m.Handle==c.Handle);
                var initialForeground=Game.GetForegroundWindow();
                await Widget.ActivatePhoneWindow(panda,initialForeground,()=>false);
                Check(Game.GetForegroundWindow()==initialForeground,"cancelled mobile focus");
                c.WindowState=FormWindowState.Minimized;
                await Task.Delay(80);
                var response=await Widget.ActivatePhoneWindow(panda,Game.GetForegroundWindow(),()=>true);
                Check(Game.Ready(panda) && json.Serialize(response).Contains(panda.id),"mobile restore and focus");
                var accounts=Path.Combine(profile,"accounts.json");
                await web.ExecuteScriptAsync("Vault.update(d=>Accounts.change(d.people['p-mon-perso'],'bank',23,105))");
                for(int i=0;i<40 && (!File.Exists(accounts) || !File.ReadAllText(accounts).Contains("\"23\":105"));i++)
                    await Task.Delay(50);
                Check(File.Exists(accounts) && File.ReadAllText(accounts).Contains("\"23\":105"),"saved inventory");
                Check(File.Exists(Path.Combine(profile,"accounts.bak")),"previous inventory");
                var order=json.Deserialize<string[]>(await web.ExecuteScriptAsync("Array.from(document.querySelectorAll('.face'),x=>x.dataset.member)"));
                await web.ExecuteScriptAsync("document.querySelector('.face').click()");
                await Active(web,order[0]);
                foreach(int i in new[]{1,2,3,0}) {
                    Key(widget,true,119);
                    await Active(web,order[i]);
                }
                Key(widget,false,118);
                await Active(web,order[3]);
                Check(Game.GetForegroundWindow().ToInt64().ToString()==order[3],"foreground");
                await web.ExecuteScriptAsync("document.querySelector('.koToggle').click()");
                await WindowsSmoke.Wait(web,"document.querySelector('.face').classList.contains('ko')");
                Key(widget,true,119);
                await Active(web,order[1]);
                Key(widget,false,118);
                await Active(web,order[3]);
                await web.ExecuteScriptAsync("document.querySelector('.face.ko').click()");
                await Active(web,order[0]);
                Key(widget,false,118);
                await Active(web,order[3]);
                using(var outside=new Form {Text="Other app"}) {
                    outside.Show();
                    await WindowsSmoke.Wait(web,"!document.querySelector('.face[aria-current=true]')");
                    Key(widget,true,119);
                    await Active(web,order[1]);
                    await web.ExecuteScriptAsync("$('finishFight').click()");
                    await WindowsSmoke.Wait(web,"!document.querySelector('.face.ko')");
                    Key(widget,false,118);
                    await Active(web,order[0]);
                    outside.Activate();
                    await WindowsSmoke.Wait(web,"!document.querySelector('.face[aria-current=true]')");
                    Key(widget,false,118);
                    await Active(web,order[3]);
                }
                var before=Read().names;
                widget.Activate();
                await Task.Delay(200);
                await DragFirstRow(web);
                await WindowsSmoke.Wait(web,"document.querySelector('.face').dataset.member==='"+order[1]+"'");
                var after=Read().names;
                Check(after.SequenceEqual(new[]{before[1],before[0],before[2],before[3]}),"persisted order");
                b.Close();
                await WindowsSmoke.Wait(web,"document.querySelectorAll('.face').length===3 && !$('roster').textContent.includes('Deux')");
                using(var reopened=Open("Deux - Iop")) {
                    await WindowsSmoke.Wait(web,"document.querySelectorAll('.face').length===4");
                    await web.ExecuteScriptAsync("send('keys',null,{next:120,previous:118,enabled:true})");
                    await WindowsSmoke.Wait(web,"$('keyNext').textContent==='F9'");
                    Check(Read().next==120,"persisted key");
                    await web.ExecuteScriptAsync("send('party')");
                    await WindowsSmoke.Wait(web,"$('keyNext').textContent==='F9' && Array.from(document.querySelectorAll('.member b'),x=>x.textContent).join('|')==='"+string.Join("|",after)+"'");
                    await Active(web,reopened.Handle.ToInt64().ToString());
                    int index=(Array.IndexOf(after,"Deux")+1)%4;
                    string expected=await web.ExecuteScriptAsync("Number(document.querySelectorAll('.face')["+index+"].dataset.member)");
                    Key(widget,true,120);
                    await Active(web,expected);
                    Check(Game.GetForegroundWindow()!=reopened.Handle,"new key");
                    // Use only our own test forms. A matching caption on a
                    // non-game window must not make it a closing target.
                    using(var other=new Form {Text="DOFUS - Launcher"}) {
                        other.Show();
                        a.WindowState=FormWindowState.Minimized;
                        await web.ExecuteScriptAsync("document.querySelector('.koToggle').click()");
                        await WindowsSmoke.Wait(web,"!!document.querySelector('.face.ko')");
                        await web.ExecuteScriptAsync("$('closeGames').click();$('cancelCloseGames').click();send('closeGames',null,{seq:-1})");
                        await WindowsSmoke.Wait(web,"$('toast').textContent.includes('Aucune fermeture')");
                        Check(Handles.Count==4 && other.Visible,"cancelled or stale close");
                        await web.ExecuteScriptAsync("$('closeGames').click()");
                        await WindowsSmoke.Wait(web,"$('closeGamesDialog').open && $('closeGamesTitle').textContent.includes('4 fenêtres')");
                        await web.ExecuteScriptAsync("$('confirmCloseGames').click()");
                        await WindowsSmoke.Wait(web,"$('closeGames').hidden && $('partyEmpty').offsetHeight>0");
                        Check(Handles.Count==0 && other.Visible && !widget.IsDisposed,"close only all game clients");
                        Check(Read().names.SequenceEqual(after),"closing lost saved order");
                    }
                }
            }
            await WindowsSmoke.Wait(web,"$('partyStrip').hidden && !$('partyEmpty').hidden");
            Console.WriteLine("Rotation OK: 4 windows, KO skip, manual focus, fight end, global shortcuts, wrap, reverse, pointer drag, close, reopen, saved hotkey, close all.");
        }
    }
}
