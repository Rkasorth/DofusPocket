using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace DofusPocket
{
    internal sealed class RotationSettings
    {
        public int previous {get;set;}=0x76; // F7
        public int next {get;set;}=0x77;     // F8
        public bool enabled {get;set;}=true;
        public string[] names {get;set;}=Array.Empty<string>();
    }

    internal sealed class Rotation : IDisposable
    {
        const int Previous=0x5041,Next=0x5042;
        const uint NoRepeat=0x4000;
        const uint ForegroundEvent=3;
        [DllImport("user32.dll",SetLastError=true)] static extern bool RegisterHotKey(IntPtr h,int id,uint modifiers,uint key);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
        delegate void WinEvent(IntPtr hook,uint evt,IntPtr window,int obj,int child,uint thread,uint time);
        [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint first,uint last,IntPtr module,WinEvent callback,uint process,uint thread,uint flags);
        [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);

        readonly Form owner;
        readonly IntPtr handle;
        readonly string file;
        readonly Action<object> send;
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        readonly RotationSettings settings;
        readonly Party party;
        readonly WinEvent onForeground;
        readonly IntPtr hook;
        IntPtr last=IntPtr.Zero;
        int rosterVersion;
        DateTime nextScan,retry;
        bool disposed,registered,binding;
        string previousState,issue="";

        internal Rotation(Form owner,string home,Action<object> send)
        {
            this.owner=owner;this.send=send;handle=owner.Handle;
            file=Path.Combine(home,"rotation.json");
            try { settings=json.Deserialize<RotationSettings>(File.ReadAllText(file)); }
            catch(Exception) { settings=null; }
            if(settings==null || !Valid(settings.previous) || !Valid(settings.next) || settings.previous==settings.next)
                settings=new RotationSettings();
            party=new Party(settings.names);
            // Keep the active portrait in sync even after leaving the game.
            onForeground=(h,e,w,o,c,t,s)=>{
                if(disposed || owner.IsDisposed || !owner.IsHandleCreated) return;
                try {owner.BeginInvoke((Action)(()=>Refresh(false)));} catch(InvalidOperationException) {}
            };
            hook=SetWinEventHook(ForegroundEvent,ForegroundEvent,IntPtr.Zero,onForeground,0,0,0);
        }
        static bool Valid(int value)
        {
            int key=value&255,mod=value>>8;
            if(mod<0 || mod>7 || key==0x7b || (key==0x73 && (mod&1)!=0)) return false;
            return key==8 || key==9 || key==13 || (key>=32 && key<=40) || key==45 || key==46 ||
                   (key>=48 && key<=57) || (key>=65 && key<=90) || (key>=96 && key<=135) ||
                   (key>=186 && key<=192) || (key>=219 && key<=223) || key==226;
        }
        bool Bind(int id,int chord) => RegisterHotKey(handle,id,(uint)(chord>>8)|NoRepeat,(uint)(chord&255));
        void Release()
        {
            if(!registered) return;
            UnregisterHotKey(handle,Previous);UnregisterHotKey(handle,Next);
            registered=false;
        }
        bool Acquire(int prev,int next)
        {
            if(!Bind(Previous,prev)) return false;
            if(!Bind(Next,next)) {UnregisterHotKey(handle,Previous);return false;}
            return registered=true;
        }
        void Save()
        {
            settings.names=party.Remembered;
            try {
                var temp=file+".tmp";
                File.WriteAllText(temp,json.Serialize(settings));
                if(File.Exists(file)) File.Replace(temp,file,null);
                else File.Move(temp,file);
            } catch(Exception) {Error("Impossible de sauvegarder la rotation dans le profil Windows.");}
        }
        void Error(string text) => send(new {type="error",text});
        void Scan()
        {
            nextScan=DateTime.UtcNow.AddMilliseconds(650);
            var members=Game.Windows();
            // Confirmation applies to the same clients even if focus, KO
            // status or order changes while the dialog is open.
            if(members.Count!=party.Members.Count || members.Any(c=>!party.Members.Any(
                x=>x.Handle==c.Handle && x.ProcessId==c.ProcessId && x.name==c.name && x.breed==c.breed)))
                rosterVersion++;
            // Ignore z-order. Switching a window must never reshuffle the team.
            party.Update(members.OrderBy(c=>c.Handle.ToInt64()));
            if(!party.Remembered.SequenceEqual(settings.names??Array.Empty<string>())) Save();
        }
        internal void Refresh(bool scan)
        {
            if(disposed) return;
            if(scan || DateTime.UtcNow>=nextScan) Scan();
            var foreground=Game.GetForegroundWindow();
            bool playing=party.Members.Any(c=>c.Handle==foreground);
            if(playing) last=foreground;
            if(!party.Members.Any(c=>c.Handle==last)) last=IntPtr.Zero;
            bool enabled=!binding && settings.enabled && party.Members.Count>0;
            if(!enabled) Release();
            if(enabled && !registered && (issue=="" || DateTime.UtcNow>=retry)) {
                if(Acquire(settings.previous,settings.next)) issue="";
                else {
                    retry=DateTime.UtcNow.AddSeconds(3);
                    issue="Raccourci indisponible. Choisis d’autres touches dans les réglages.";
                }
            }
            var active=playing || foreground==handle ? last.ToInt64().ToString() : "";
            var packet=new {type="party",windows=party.Members,rosterVersion,active,settings.previous,settings.next,settings.enabled,issue};
            var signature=json.Serialize(packet);
            if(signature!=previousState) {previousState=signature;send(packet);}
        }
        internal void Binding(bool active)
        {
            binding=active;
            Refresh(false);
        }
        internal void Configure(int previous,int next,bool enabled)
        {
            if(!Valid(previous) || !Valid(next) || previous==next) {
                Error("Choisis deux raccourcis différents et disponibles.");return;
            }
            Release();
            if(enabled && !Acquire(previous,next)) {
                Error("Raccourci déjà utilisé. Tes anciens réglages sont conservés.");
                Refresh(false);return;
            }
            Release();
            settings.previous=previous;settings.next=next;settings.enabled=enabled;
            issue="";previousState=null;Save();Refresh(false);
            send(new {type="keysSaved"});
        }
        internal void Move(string id,string target)
        {
            Scan();
            if(party.Move(id,target)) Save();
            Refresh(false);
        }
        internal void Select(string id)
        {
            Scan();Focus(party.Members.Find(c=>c.id==id));
        }
        internal void CloseGames(int confirmedVersion)
        {
            Refresh(true);
            if(confirmedVersion!=rosterVersion || party.Members.Count==0) {
                Error("La liste des fenêtres a changé. Aucune fermeture demandée.");
                return;
            }
            int requested=party.Members.Count(Game.RequestClose);
            send(new {type="closeGamesResult",requested,failed=party.Members.Count-requested});
        }
        internal void SetKo(string id,string name,bool value)
        {
            Scan();
            party.SetKo(id,name,value);
            Refresh(false);
        }
        internal void FinishFight()
        {
            party.FinishFight();
            Refresh(false);
        }
        internal void HotKey(int id,int chord)
        {
            if(disposed || !registered || !settings.enabled) return;
            int delta=id==Previous ? -1 : id==Next ? 1 : 0;
            if(delta==0 || chord!=(delta<0?settings.previous:settings.next)) return;
            Step(delta);
        }
        internal Party Team => party;
        internal int Version => rosterVersion;
        internal bool Reserved(int key) => settings.enabled && (key==settings.next || key==settings.previous);
        internal Character Step(int delta)
        {
            Scan();
            var target=StepTarget(Game.GetForegroundWindow(),delta);
            if(target!=null) Focus(target);
            else Refresh(false);
            return target;
        }

        internal Character StepTarget(IntPtr current,int delta)
        {
            // Outside DOFUS, step from the last active character. With no
            // history, enter the rotation from the requested end.
            bool playing=party.Members.Any(c=>c.Handle==current);
            var origin=playing?current:last;
            return party.Step(origin,delta,!playing);
        }
        void Focus(Character target)
        {
            if(target!=null && !Game.Focus(target.Handle)) Error("Windows n’a pas pu activer cette fenêtre DOFUS.");
            Refresh(false);
        }
        public void Dispose()
        {
            if(disposed) return;
            disposed=true;Release();
            if(hook!=IntPtr.Zero) UnhookWinEvent(hook);
        }
    }
}
