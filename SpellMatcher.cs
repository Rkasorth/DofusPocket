using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;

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

        static IEnumerable<Reference> Styles(int breed)
        {
            var local=catalog.Value[breed];
            if(breed<=0 || !local.Any())return Enumerable.Empty<Reference>();
            return local.Concat(catalog.Value[0]);
        }

        internal static int Icon(int breed,int style)=>style<=0?0:
            Styles(breed).FirstOrDefault(r=>r.Style==style)?.Icon??0;

        internal static string Asset(int id)=>id>100000?"weapon_"+(id-100000):
            "sort_"+(id==100000?0:id);

        internal const int Width=480,Height=80;

        // Locate dark gutters shared by both rows. Fit all eleven internal
        // gaps together so that margins don't accumulate across the bar.
        static double Gap(double[] profile,int k)=>
            Math.Min(profile[k-3]+profile[k-2],profile[k+2]+profile[k+3])/2-profile[k];

        static void Align(byte[] bar,double aspect,out double start,out double step,
                          out double middle,out double row)
        {
            var x=new double[Width];
            var y=new double[Height];
            for(int i=0;i<bar.Length;i+=3){
                double light=(bar[i]+bar[i+1]+bar[i+2])/3.0;
                x[i/3%Width]+=light/Height;
                y[i/3/Width]+=light/Width;
            }
            start=0;step=40;middle=40;row=40;
            double best=0;
            for(int d=352;d<=405;d++)
            for(int left=-3;left<=Width-12*d/10.0+3;left++){
                double score=0;
                for(int n=1;n<12;n++)score+=Gap(x,(int)Math.Round(left+n*d/10.0));
                if(score>best){best=score;start=left;step=d/10.0;}
            }
            if(best<11*13){start=0;step=40;return;}
            row=Math.Max(29,Math.Min(42,step*aspect/6));
            double peak=10;
            for(int k=30;k<=49;k++){
                double score=Gap(y,k)-Math.Abs(k-39.5)*.75;
                if(score>peak){peak=score;middle=k+.5;}
            }
            if(peak==10)row=40;
            start+=.5;
        }

        // Compare one cell at several insets without crossing into its neighbours.
        static byte[] Sample(byte[] bar,double cx,double cy,double width,double height,int dx,int dy)
        {
            var rgb=new byte[192];
            foreach(int k in pixels){
                double x0=cx+(k/3%8/8.0-.5)*width+dx,y0=cy+(k/24/8.0-.5)*height+dy;
                int r=0,g=0,b=0;
                for(int y=0;y<4;y++)for(int x=0;x<4;x++){
                    int px=Math.Max(0,Math.Min(Width-1,(int)(x0+(x+.5)*width/32)));
                    int py=Math.Max(0,Math.Min(Height-1,(int)(y0+(y+.5)*height/32)));
                    int i=3*(py*Width+px);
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

        internal static int[] Match(byte[] bar,int breed,double aspect=6)
        {
            var pool=Styles(breed).ToArray();
            var result=new int[24];
            if(pool.Length==0)return result;
            Align(bar,aspect,out var start,out var step,out var middle,out var row);
            for(int slot=0;slot<24;slot++){
                double cx=start+(slot%12+.5)*step,cy=middle+(slot/12-.5)*row;
                // A neighbouring spell can bleed into the outside edge of an empty slot.
                var center=Sample(bar,cx,cy,step*.6,row*.6,0,0);
                int average=Light(center)/pixels.Length;
                if(pixels.Sum(k=>Math.Abs(center[k]+center[k+1]+center[k+2]-average))<12*pixels.Length)continue;
                var scores=Enumerable.Repeat(int.MaxValue,pool.Length).ToArray();
                for(int size=32;size<=40;size+=4)
                for(int dx=-2;dx<=2;dx+=2)
                for(int dy=-2;dy<=2;dy+=2){
                    var sample=Sample(bar,cx,cy,step*size/40,row*size/40,dx,dy);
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
