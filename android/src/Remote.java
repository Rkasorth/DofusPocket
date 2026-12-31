package ch.rkasorth.dofuspocket;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.IOException;

public final class Remote extends Activity {
    private static final String HOST=Endpoint.HOST, HOME="https://"+HOST+"/";
    private WebView web;
    private TextView orientation,error;
    private boolean landscape;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView label(String text, int size){
        TextView v=new TextView(this);
        v.setText(text);v.setTextSize(size);v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setTextColor(0xfff5efff);v.setGravity(Gravity.CENTER_VERTICAL);
        v.setSingleLine(true);
        return v;
    }
    private TextView action(LinearLayout bar,String text,View.OnClickListener tap){
        TextView v=label(text,13);
        v.setTextColor(0xffdfccff);v.setGravity(Gravity.CENTER);
        v.setPadding(dp(10),0,dp(10),0);
        v.setOnClickListener(tap);
        v.setBackgroundResource(android.R.drawable.list_selector_background);
        v.setFocusable(true);
        bar.addView(v,-2,-1);return v;
    }
    private void rotate(){
        setRequestedOrientation(landscape?ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE:
                ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        orientation.setText(landscape?"↻  Auto":"↻  Paysage");
        orientation.setContentDescription(landscape?"Activer la rotation automatique":"Forcer le paysage");
    }
    private static boolean trusted(Uri u){
        if(!"https".equals(u.getScheme()) || u.getUserInfo()!=null || u.getPort()!=-1)return false;
        String h=u.getHost();
        return HOST.equals(h) || (h!=null && h.endsWith(".cloudflareaccess.com"));
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        LinearLayout page=new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(0xff171128);
        page.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                         i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        LinearLayout bar=new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);bar.setBackgroundColor(0xff211735);
        bar.setPadding(dp(9),0,dp(4),0);
        ImageView icon=new ImageView(this);icon.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        bar.addView(icon,dp(28),dp(28));
        TextView title=label("  DofusPocket",15);
        bar.addView(title,new LinearLayout.LayoutParams(0,-1,1));
        orientation=action(bar,"",v->{
            landscape=!landscape;
            getPreferences(0).edit().putBoolean("landscape",landscape).apply();
            rotate();
        });
        action(bar,"Actualiser",v->web.loadUrl(HOME));
        page.addView(bar,-1,dp(42));
        FrameLayout content=new FrameLayout(this);
        web=new WebView(this);
        web.setBackgroundColor(0xff171128);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        content.addView(web,-1,-1);
        error=label("Télécommande inaccessible\n\nVérifie Internet, le tunnel et le widget PC.\nAppuie sur Actualiser pour réessayer.",15);
        error.setSingleLine(false);error.setGravity(Gravity.CENTER);
        error.setBackgroundColor(0xff171128);error.setVisibility(View.GONE);
        content.addView(error,-1,-1);
        page.addView(content,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(page);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                if(!r.isForMainFrame() || trusted(r.getUrl()))return false;
                Toast.makeText(Remote.this,"Utilise le code Cloudflare par e-mail.",Toast.LENGTH_LONG).show();
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                // Keep pairing, credentials and every command in the existing HTTPS session.
                if("GET".equals(r.getMethod()) && (HOME+"phone.css").equals(r.getUrl().toString())){
                    try{return new WebResourceResponse("text/css","UTF-8",getAssets().open("phone.css"));}
                    catch(IOException ignored){return null;}
                }
                return null;
            }
            @Override public void onPageStarted(WebView w,String url,Bitmap icon){
                error.setVisibility(View.GONE);
            }
            @Override public void onReceivedError(WebView w,WebResourceRequest r,WebResourceError e){
                if(r.isForMainFrame())error.setVisibility(View.VISIBLE);
            }
            @Override public void onReceivedHttpError(WebView w,WebResourceRequest r,WebResourceResponse e){
                if(r.isForMainFrame() && e.getStatusCode()>=500)error.setVisibility(View.VISIBLE);
            }
        });
        landscape=getPreferences(0).getBoolean("landscape",true);
        rotate();
        web.loadUrl(HOME);
    }
    @Override protected void onPause(){
        web.onPause();CookieManager.getInstance().flush();super.onPause();
    }
    @Override protected void onResume(){super.onResume();web.onResume();}
    @Override protected void onDestroy(){
        ((ViewGroup)web.getParent()).removeView(web);web.destroy();super.onDestroy();
    }
}
