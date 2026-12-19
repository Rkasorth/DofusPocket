using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace DofusPocket
{
    // Only the name and the class leave the title parser. An HWND is never
    // persisted and the version/build suffix is deliberately ignored.
    internal sealed class Character
    {
        static readonly string[] Classes={
            "", "Féca","Osamodas","Enutrof","Sram","Xélor","Ecaflip","Eniripsa","Iop","Crâ","Sadida",
            "Sacrieur","Pandawa","Roublard","Zobal","Steamer","Eliotrope","Huppermage","Ouginak",
            "","Forgelance","Bellaphone"
        };
        static readonly Regex Separator=new Regex(@"\s+[-–—]\s+",RegexOptions.Compiled);
        static readonly Regex ClientTitle=new Regex(@"^dofus(?:\s+(?:unity|beta|3|\d[\d.]*))*$",RegexOptions.IgnoreCase);
        static string Fold(string value)
        {
            var clean=value.ToLowerInvariant().Normalize(NormalizationForm.FormD);
            return new string(clean.Where(c=>CharUnicodeInfo.GetUnicodeCategory(c)!=UnicodeCategory.NonSpacingMark).ToArray());
        }
        static int ClassId(string value)
        {
            var word=Fold(value);
            switch(word) {
                case "sacrier":return 11;
                case "rogue":return 13;
                case "masqueraider":return 14;
                case "foggernaut":return 15;
            }
            for(int i=1;i<Classes.Length;i++)
                if(Classes[i]!="" && Fold(Classes[i])==word) return i;
            return 0;
        }
        internal readonly IntPtr Handle;
        internal readonly uint ProcessId;
        internal string Key;
        public string id => Handle.ToInt64().ToString(CultureInfo.InvariantCulture);
        public string name {get;}
        public int breed {get;}
        public string label => Classes[breed];
        public bool ko {get; internal set;}

        internal Character(IntPtr handle,string title,uint processId=0)
        {
            Handle=handle;
            ProcessId=processId;
            name="";
            var parts=Separator.Split((title??"").Trim());
            int start=parts.Length>0 && ClientTitle.IsMatch(parts[0]) ? 1 : 0;
            if(parts.Length<start+2) return;
            string candidate=parts[start];
            if(candidate.Length>64 || !Regex.IsMatch(candidate,@"^\p{L}[\p{L}\p{M}\d'’_-]*$")) return;
            if(ClientTitle.IsMatch(candidate) || Regex.IsMatch(candidate,@"^(release|beta|unity|login)$",RegexOptions.IgnoreCase)) return;
            breed=ClassId(parts[start+1]);
            // Keep names for new classes even before a new symbol is available.
            if(breed==0 && !Regex.IsMatch(parts[start+1],@"^\p{L}[\p{L}\p{M}]+$")) return;
            name=candidate;
        }
    }

    internal sealed class Party
    {
        readonly List<string> order;
        public List<Character> Members {get;private set;}=new List<Character>();
        public string[] Remembered => order.Where(x=>!x.StartsWith("@")).ToArray();
        internal Party(IEnumerable<string> saved)
        {
            order=(saved??Array.Empty<string>()).Where(s=>!string.IsNullOrWhiteSpace(s) && !s.StartsWith("@"))
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }
        int Position(string name) => order.FindIndex(s=>string.Equals(s,name,StringComparison.OrdinalIgnoreCase));
        internal void Update(IEnumerable<Character> windows)
        {
            var next=windows.ToList();
            var used=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            // Keep the two entries stable even when equal nicknames on different
            // servers swap z-order. Windows without a character are temporary.
            foreach(var c in next) {
                var old=Members.Find(x=>x.Handle==c.Handle && x.ProcessId==c.ProcessId && string.Equals(x.name,c.name,StringComparison.OrdinalIgnoreCase));
                c.ko=old!=null && old.ko;
                c.Key=old!=null && used.Add(old.Key) ? old.Key : null;
            }
            foreach(var c in next.Where(x=>x.Key==null)) {
                string key=c.name=="" ? "@"+c.id : c.name;
                for(int i=2;!used.Add(key);i++) key=c.name+"#"+i;
                c.Key=key;
                if(Position(key)>=0) continue;
                var old=Members.Find(x=>x.Handle==c.Handle && x.name=="");
                int temporary=old==null ? -1 : Position(old.Key);
                if(temporary>=0) order[temporary]=key;
                else order.Add(key);
            }
            order.RemoveAll(s=>s.StartsWith("@") && !used.Contains(s));
            Members=next.OrderBy(c=>Position(c.Key)).ToList();
        }
        internal void SetKo(string id,string name,bool value)
        {
            // A late reading must never affect a replacement character.
            var member=Members.Find(c=>c.id==id && c.name==name && c.name!="");
            if(member!=null) member.ko=value;
        }
        internal void FinishFight()
        {
            foreach(var member in Members) member.ko=false;
        }
        internal Character Step(IntPtr current,int delta,bool outside=false)
        {
            int pos=Members.FindIndex(c=>c.Handle==current);
            if((pos<0 && !outside) || (delta!=1 && delta!=-1)) return null;
            // Only an external shortcut may refocus the sole survivor.
            if(pos<0) pos=delta>0 ? -1 : 0;
            for(int n=outside?Members.Count:Members.Count-1;n>0;n--) {
                pos=(pos+delta+Members.Count)%Members.Count;
                if(!Members[pos].ko) return Members[pos];
            }
            return null;
        }
        internal bool Move(string id,string target)
        {
            int from=Members.FindIndex(x=>x.id==id),to=Members.FindIndex(x=>x.id==target);
            if(from<0 || to<0 || from==to) return false;
            // Keep saved positions of disconnected characters intact.
            int[] slots=Members.Select(c=>Position(c.Key)).ToArray();
            var entry=Members[from];
            Members.RemoveAt(from);
            Members.Insert(to,entry);
            for(int i=0;i<slots.Length;i++) order[slots[i]]=Members[i].Key;
            return true;
        }
    }
}
