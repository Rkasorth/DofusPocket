using System;
using System.IO;
using System.Linq;

namespace DofusPocket
{
    internal static class SpellMatcher
    {
        // The number is stable within one class. Zero always means an empty
        // or uncertain slot, never a request to search another class.
        sealed class Reference
        {
            public int Style,Icon,Light;
            public byte[] RGB;
        }
        static readonly int[] pixels=Enumerable.Range(0,64).Where(i=>{
            int x=i%8,y=i/8;
            return (x>=2 && x<=5) || (y>=2 && y<=5);
        }).Select(i=>3*i).ToArray();
        static int Light(byte[] rgb)=>pixels.Sum(k=>rgb[k]+rgb[k+1]+rgb[k+2]);
        static readonly Lazy<ILookup<int,Reference>> catalog=new Lazy<ILookup<int,Reference>>(()=>
            File.ReadLines(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","spells.idx"))
            .Select(line=>line.Split(' ')).ToLookup(p=>int.Parse(p[0]),p=>{
                var rgb=Convert.FromBase64String(p[3]);
                return new Reference{Style=int.Parse(p[1]),Icon=int.Parse(p[2]),RGB=rgb,Light=Light(rgb)};
            }));

        internal static int Icon(int breed,int style)=>style<=0?0:
            catalog.Value[breed].FirstOrDefault(r=>r.Style==style)?.Icon??0;

        internal const int Width=480,Height=80;
        // Average 8 x 8 regions of one cell. Ignore the shortcut labels at
        // the corners and allow for small differences in padding and framing.
        static byte[] Sample(byte[] bar,int slot,int size,int dx,int dy)
        {
            int left=slot%12*40,top=slot/12*40;
            var rgb=new byte[192];
            foreach(int k in pixels){
                int x0=(40-size)/2+k/3%8*size/8+dx,y0=(40-size)/2+k/24*size/8+dy;
                int r=0,g=0,b=0;
                for(int y=0;y<4;y++)for(int x=0;x<4;x++){
                    int i=3*((top+Math.Max(0,Math.Min(39,y0+y)))*Width+left+Math.Max(0,Math.Min(39,x0+x)));
                    r+=bar[i];g+=bar[i+1];b+=bar[i+2];
                }
                rgb[k]=(byte)(r/16);rgb[k+1]=(byte)(g/16);rgb[k+2]=(byte)(b/16);
            }
            return rgb;
        }

        static int Distance(byte[] sample,int light,Reference r)
        {
            // Compare at the same brightness even when the game dims a spell.
            int gain=Math.Max(170,Math.Min(540,256*r.Light/light)),sum=0;
            foreach(int k in pixels){
                int error=0;
                for(int c=k;c<k+3;c++)error+=Math.Abs((sample[c]*gain>>8)-r.RGB[c]);
                sum+=Math.Min(225,error);
            }
            return sum;
        }

        internal static int[] Match(byte[] bar,int breed)
        {
            var pool=catalog.Value[breed].ToArray();
            var result=new int[24];
            if(pool.Length==0)return result;
            for(int slot=0;slot<24;slot++){
                var scores=Enumerable.Repeat(int.MaxValue,pool.Length).ToArray();
                for(int size=32;size<=40;size+=4)
                for(int dx=-2;dx<=2;dx+=2)
                for(int dy=-2;dy<=2;dy+=2){
                    var sample=Sample(bar,slot,size,dx,dy);
                    int light=Light(sample);
                    if(light<15*pixels.Length*3)continue;
                    int spread=0;
                    foreach(int k in pixels)spread+=Math.Abs(sample[k]+sample[k+1]+sample[k+2]-light/pixels.Length);
                    if(spread<24*pixels.Length)continue;
                    for(int j=0;j<pool.Length;j++)scores[j]=Math.Min(scores[j],Distance(sample,light,pool[j]));
                }
                var order=Enumerable.Range(0,pool.Length).OrderBy(j=>scores[j]).ToArray();
                int best=scores[order[0]];
                if(best<32*pixels.Length*3 && (order.Length==1 || best<.88*scores[order[1]]))
                    result[slot]=pool[order[0]].Style;
            }
            return result;
        }
    }
}
