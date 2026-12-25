using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DofusPocket
{
    internal sealed partial class Widget
    {
        readonly Dictionary<string,Form> panes=new Dictionary<string,Form>();
        bool mini;
        Rectangle[] Covers() => panes.Values.Append(this)
            .Where(f=>f.TopMost && f.Visible && f.WindowState!=FormWindowState.Minimized)
            .Select(f=>f.Bounds).ToArray();

        static void ResizeFromGrip(Form form)
        {
            ReleaseCapture();
            SendMessage(form.Handle,0x0112,(IntPtr)0xF008,IntPtr.Zero);
        }

        void PlacePane(Form form,string key)
        {
            var work=Screen.FromRectangle(Bounds).WorkingArea;
            var wide=key=="progress" || key=="stuff" || key=="bank" || key=="stats";
            double dpi=GetDpiForWindow(Handle)/96.0;
            Size Sized(int w,int h) => new Size(Math.Min(work.Width,(int)(w*dpi)),Math.Min(work.Height,(int)(h*dpi)));
            form.MinimumSize=wide?Sized(590,470):Sized(350,240);
            var size=wide?Sized(795,820):Sized(396,480);
            var bounds=new Rectangle(Left-size.Width-10>=work.Left ? Left-size.Width-10 : Right+10,Top+panes.Count*25,size.Width,size.Height);
            string file=Path.Combine(home,"panel-"+key+".txt");
            try {
                var values=File.ReadAllText(file).Split(',').Select(int.Parse).ToArray();
                var saved=new Rectangle(values[0],values[1],values[2],values[3]);
                if(saved.Width>0 && saved.Height>0 && Screen.FromRectangle(saved).WorkingArea.IntersectsWith(saved)){
                    bounds=saved;
                    work=Screen.FromRectangle(saved).WorkingArea;
                }
            } catch(Exception) {}
            form.Size=new Size(Math.Min(work.Width,bounds.Width),Math.Min(work.Height,bounds.Height));
            form.Location=new Point(Math.Max(work.Left,Math.Min(bounds.X,work.Right-form.Width)),
                                    Math.Max(work.Top,Math.Min(bounds.Y,work.Bottom-form.Height)));
            form.FormClosing+=(s,e)=>{
                var r=form.WindowState==FormWindowState.Normal?form.Bounds:form.RestoreBounds;
                try{File.WriteAllText(file,string.Join(",",r.X,r.Y,r.Width,r.Height));}catch(Exception){}
            };
        }

        async void OpenPane(object sender,CoreWebView2NewWindowRequestedEventArgs args)
        {
            args.Handled=true;
            const string prefix=Origin+"panel.html?";
            if(!args.Uri.StartsWith(prefix,StringComparison.Ordinal)) return;
            var target=args.Uri;
            string key=target.Substring(prefix.Length);
            if(!Regex.IsMatch(key,@"\A(guides|list|stuff|progress|bank|party|stats|alerts)\z") || panes.ContainsKey(key)) return;
            using(var defer=args.GetDeferral()){
                var form=new Form {Text="DofusPocket",Icon=Icon,ShowInTaskbar=true,StartPosition=FormStartPosition.Manual,
                    FormBorderStyle=FormBorderStyle.None,AutoScaleMode=AutoScaleMode.None,TopMost=TopMost,Opacity=Opacity,BackColor=BackColor};
                try {
                    PlacePane(form,key);
                    panes.Add(key,form);
                    form.FormClosed+=(s,e)=>panes.Remove(key);
                    var child=new WebView2 {Dock=DockStyle.Fill,DefaultBackgroundColor=BackColor,AllowExternalDrop=false};
                    form.Controls.Add(child);
                    form.Show();
                    int rounded=2;
                    DwmSetWindowAttribute(form.Handle,33,ref rounded,sizeof(int));
                    await child.EnsureCoreWebView2Async(web.CoreWebView2.Environment);
                    if(form.IsDisposed || IsDisposed) return;
                    var core=child.CoreWebView2;
                    Configure(core);
                    core.NavigationStarting+=(s,e)=>e.Cancel=e.Uri!=target;
                    core.NewWindowRequested+=(s,e)=>e.Handled=true;
                    core.WindowCloseRequested+=(s,e)=>form.BeginInvoke(new Action(form.Close));
                    core.DocumentTitleChanged+=(s,e)=>form.Text=core.DocumentTitle;
                    args.NewWindow=core;
                } catch(Exception) {
                    panes.Remove(key);
                    form.Dispose();
                    Send(new {type="error",text="Impossible de détacher l’onglet."});
                }
            }
        }

        static void Configure(CoreWebView2 core)
        {
            var dir=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app");
            core.SetVirtualHostNameToFolderMapping("pocket.local",dir,CoreWebView2HostResourceAccessKind.Deny);
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.IsNonClientRegionSupportEnabled=true;
            core.Settings.AreHostObjectsAllowed=false;
        }
    }
}
