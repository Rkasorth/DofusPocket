using System;
using System.Drawing;

namespace DofusPocket
{
    // Relative positions measured on the in-game 25 x 32 marker. Search the
    // cyan cap first, then check the dark face, both eyes and the blue rim.
    // BGR24 input, no template files or capture retained.
    internal static class ArchiMarker
    {
        public static Rectangle Find(byte[] bgr,int width,int height,int stride)
        {
            bool Cyan(int i) => bgr[i]>=170 && bgr[i+1]>=151 && bgr[i]-bgr[i+2]>57
                && bgr[i+1]-bgr[i+2]>38 && bgr[i]+24>bgr[i+1];
            int first=0,limit=Math.Min(132,width/3);
            for(int y=4;y<height-7;y+=2) {
                for(int x=1;x<width-1;x++){
                    int i=y*stride+3*x;
                    if(!Cyan(i)) continue;
                    first=x;
                    while(x<width-1 && Cyan(y*stride+3*x)) x++;
                    int span=x-first;
                    if(span<6 || span>limit) continue;
                    int cx=(first+x)/2;
                    for(int h=Math.Max(15,(int)(span*1.23));h<=Math.Min(limit,span*2.6);h+=2){
                        int top=y-(int)Math.Round(h*.41),left=cx-(int)Math.Round(.39*h);
                        if(cx-h*.42<0 || cx+h*.42>=width || top<0 || top+h>=height) continue;
                        int Pos(int dx,int dy) => (top+(dy*h+16)/32)*stride+3*(cx+(int)Math.Round(dx*h/32.0));
                        bool Dark(int j) => bgr[j+2]<65 && bgr[j+1]<90 && bgr[j]<128;
                        bool Blue(int j) => bgr[j]>110 && bgr[j]-bgr[j+2]>60 && bgr[j]-bgr[j+1]>10 && bgr[j+1]>65;
                        if(!Dark(Pos(0,19)) || !Cyan(Pos(0,10))) continue;
                        int cap=0,face=0,rim=0;
                        for(int dx=-8;dx<=8;dx+=2){
                            if(Cyan(Pos(dx,14))) cap++;
                            if(Cyan(Pos(dx,11))) cap++;
                            if(Dark(Pos(dx,19))) face++;
                            if(Dark(Pos(dx,20))) face++;
                            if(Blue(Pos(dx,30-Math.Abs(dx)/3))) rim++;
                        }
                        if(cap<12 || face<12 || rim<4) continue;
                        int eyes=0;
                        foreach(int side in new[]{-1,1}){
                            int bright=0;
                            for(int k=21;k<=25;k++)
                                for(int t=2;t<=4;t++) bright=Math.Max(bright,(int)bgr[Pos(t*side,k)+1]);
                            if(bright>105 && bright>bgr[Pos(0,20)+1]+55 && Dark(Pos(side*6,22))) eyes++;
                        }
                        if(eyes==2 && (Cyan(Pos(-1,7)) || Cyan(Pos(0,6))) &&
                            !Cyan(Pos(-13,11)) && !Cyan(Pos(13,11)))
                            return new Rectangle(left,top,(int)Math.Round(h*.78),h);
                    }
                }
            }
            return Rectangle.Empty;
        }
    }
}
