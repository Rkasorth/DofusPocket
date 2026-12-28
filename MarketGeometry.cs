using System;
using System.Drawing;

namespace DofusPocket
{
    // A solid strip separates the offer from its two names. In the recipe
    // browser the same strip is below the ingredients. Test the title,
    // margins and content too, since inventory windows use the same palette.
    internal static class MarketGeometry
    {
        internal static Rectangle Find(byte[] rgb,int w,int h,int stride,out bool trade)
        {
            trade=false;
            bool Strip(int x,int y) {
                if(x<0||y<0||x>=w||y>=h) return false;
                int p=y*stride+x*3,r=rgb[p+2],g=rgb[p+1],b=rgb[p];
                return r>=45 && r<=140 && Math.Abs(r-g)<13 && b-r>=17 && b-r<52;
            }
            for(int y=8;y<h-4;y+=5){
                int left=-1,last=-1;
                for(int x=0;x<=w+12;x+=2){
                    if(Strip(x,y)){if(left<0) left=x;last=x;continue;}
                    if(left<0 || x-last<10) continue;
                    int l=left,width=last+2-left;left=-1;
                    if(width<215||width>1750) continue;
                    // The unbroken lower edge of the names strip (or upper
                    // edge of the filter strip) anchors the scale estimate.
                    int Hits(int line){
                        int n=0;
                        for(int i=1;i<12;i++) if(Strip(l+width*i/12,line)) n++;
                        return n;
                    }
                    foreach(bool exchange in new[]{true,false}){
                        double scale=width/(exchange?732.0:488.0);
                        int dir=exchange?1:-1,edge=y;
                        if(Hits(y+dir*8)>5) continue;
                        while(dir*(edge-y)<10 && Hits(edge)>5) edge+=dir;
                        if(!exchange) edge++;
                        int top=edge-(int)Math.Round((exchange?116:149)*scale);
                        int height=(int)Math.Round((exchange?319:149)*scale);
                        if(top<0||top+height>h||l+width>w) continue;
                        int title=top+(int)Math.Round((exchange?16:19)*scale);
                        int ink=0;
                        for(int yy=title-(int)(scale*7);yy<=title+scale*7;yy++)
                            for(int xx=l+width/2-(int)(scale*43);xx<l+width/2+scale*43;xx++){
                                int p=yy*stride+3*xx;
                                if(rgb[p]>200 && rgb[p+1]>200 && rgb[p+2]>200) ink++;
                            }
                        if(ink<72*scale*scale || Hits(title)<7) continue;
                        int body=top+(int)((exchange?142:47)*scale);
                        if(Hits(body)>4 || (exchange && Hits(top+(int)(105*scale))<9)) continue;
                        if(exchange){
                            // Two separate gold coins precede the two balances.
                            int coins=0;
                            foreach(int cx in new[]{109,507}){
                                int px=l+(int)(cx*scale),py=top+(int)(82*scale);
                                for(int j=py-(int)(scale*6);j<=py+scale*6;j++)
                                    for(int i=px-(int)(scale*6);i<=px+scale*6;i++){
                                        int k=j*stride+3*i;
                                        if(rgb[k+2]>130 && rgb[k+1]>90 && rgb[k]+45<rgb[k+1]) coins++;
                                    }
                            }
                            if(coins<68*scale*scale) continue;
                        }else{
                            // Recipe names sit on a flat field. A combat row
                            // has a bright blue field and may also contain XP.
                            int dark=0;
                            for(int i=1;i<12;i++){
                                int p=(top+(int)(46*scale))*stride+3*(l+width*i/12);
                                if(rgb[p+2]<49 && rgb[p+1]<52 && rgb[p]<79) dark++;
                            }
                            if(dark<8 || Hits(top+(int)(137*scale))>4) continue;
                        }
                        trade=exchange;
                        return new Rectangle(l,top,width,height);
                    }
                }
            }
            return Rectangle.Empty;
        }
    }
}
