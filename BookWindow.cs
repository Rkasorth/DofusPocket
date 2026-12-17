using System;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DofusPocket
{
    // This browser is isolated from the local widget. Only read the equipment
    // already loaded by the public page, without requesting credentials.
    internal sealed class BookWindow : Form
    {
        readonly WebView2 browser = new WebView2 { Dock=DockStyle.Fill };
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength=4000000 };
        readonly Timer poll = new Timer { Interval=1000 };
        readonly Action<object> notify;
        readonly string url, profile;
        bool done,reading;
        int ticks;
        string script,previous;
        internal static bool Valid(string value)
        {
            if(string.IsNullOrEmpty(value) || value.Length>1100 ||
               !Uri.TryCreate(value,UriKind.Absolute,out var u) || u.Scheme!="https" ||
               !u.IsDefaultPort || u.UserInfo.Length>0) return false;
            if(u.Host=="d-bk.net") return Regex.IsMatch(u.AbsolutePath,@"^/(?:[a-z]{2}/)?d/[a-zA-Z0-9_-]+/?$");
            return (u.Host=="dofusbook.net" || u.Host=="www.dofusbook.net") &&
                   Regex.IsMatch(u.AbsolutePath,@"^/(?:desktop/|mobile/)?[a-z]{2}/(?:equipements?|equipment|equipamiento)/\d+(?:-[^/]*)?(?:/[^/]*)*/?$");
        }
        internal BookWindow(string home,string url,Action<object> notify)
        {
            this.url=url; this.notify=notify;
            profile=Path.Combine(home,"DofusBook");
            Text="DofusPocket  ·  Lecture du build public DofusBook";
            Size=new Size(1040,740);
            StartPosition=FormStartPosition.CenterScreen;
            BackColor=Color.FromArgb(15,24,28);
            Controls.Add(browser);
            Controls.Add(new Label {Text="  Lecture des équipements en cours…  Ferme cette fenêtre pour annuler.",
                ForeColor=Color.White,Height=36,Dock=DockStyle.Top,TextAlign=ContentAlignment.MiddleLeft});
            Shown+=Start;
            poll.Tick+=Check;
            FormClosed+=(s,e)=>{poll.Dispose(); if(!done) notify(new {type="bookError"}); done=true;};
        }
        internal void Finish() { done=true; Close(); }
        async void Start(object sender,EventArgs e)
        {
            try {
                script=File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","readbook.js"));
                browser.CreationProperties=new CoreWebView2CreationProperties {
                    UserDataFolder=profile,IsInPrivateModeEnabled=true
                };
                await browser.EnsureCoreWebView2Async();
                if(done) return;
                var core=browser.CoreWebView2;
                core.Settings.AreHostObjectsAllowed=false;
                core.Settings.IsWebMessageEnabled=false;
                core.Settings.IsPasswordAutosaveEnabled=false;
                core.Settings.IsGeneralAutofillEnabled=false;
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.AreDefaultScriptDialogsEnabled=false;
                browser.AllowExternalDrop=false;
                core.NavigationStarting+=(s,a)=>a.Cancel=!Valid(a.Uri);
                core.NewWindowRequested+=(s,a)=>a.Handled=true;
                core.DownloadStarting+=(s,a)=>a.Cancel=true;
                core.PermissionRequested+=(s,a)=>a.State=CoreWebView2PermissionState.Deny;
                core.IsMuted=true;
                core.Navigate(url);
                poll.Start();
            } catch(Exception) {if(!done) Close();}
        }

        async void Check(object sender,EventArgs e)
        {
            if(done) return;
            if(++ticks>=35) {Close(); return;}
            if(reading || ticks<2) return;
            try {
                if(!Valid(browser.Source.AbsoluteUri) || browser.Source.Host=="d-bk.net") return;
                reading=true;
                string data=await browser.ExecuteScriptAsync(script);
                if(done || data==null || data.Length>25000 || !Valid(browser.Source.AbsoluteUri)) return;
                if(data==previous && data!="null") {
                    var page=json.DeserializeObject(data);
                    notify(new {type="book",page});
                }
                previous=data;
            } catch(Exception) { /* Page transition, wait for next tick. */ }
            finally {reading=false;}
        }
    }
}
