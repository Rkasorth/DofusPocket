'use strict';
// Each pane owns the real section while detached. The opener alone reads
// the game, loads the catalogues and writes the user's profile.
window.Panels=(()=>{
  const tabs={guides:'Guides',list:'Courses',stuff:'Stuff',progress:'Avancée',bank:'Banque',party:'Équipe',stats:'Session',alerts:'Alertes'};
  const opened=new Map();
  const has=k=>opened.has(k);
  function lookup(id){
    for(const {node} of opened.values()){
      if(node.id===id) return node;
      const child=node.querySelector('#'+CSS.escape(id));
      if(child) return child;
    }
  }
  function query(selector){
    const nodes=[...document.querySelectorAll(selector)];
    for(const {node} of opened.values()) nodes.push(...node.querySelectorAll(selector));
    return nodes;
  }
  function copy(text){
    for(const {node} of opened.values()){
      const doc=node.ownerDocument;
      if(doc.hasFocus()) return doc.defaultView.navigator.clipboard.writeText(text);
    }
    return navigator.clipboard.writeText(text);
  }
  function paint(){
    $('detach').hidden=!tabs[view];
    accessible($('detach'),'Détacher '+(tabs[view]||'cet onglet'));
    $('dockAll').disabled=!opened.size;
    for(const [k,id] of Object.entries({guides:'tabGuides',list:'tabList',stuff:'tabStuff',progress:'tabProgress',
      bank:'tabBank',party:'tabParty',stats:'sessionLink',alerts:'alertTab'})){
      $(id).classList.toggle('separate',has(k));
    }
    $('alertTab').setAttribute('aria-pressed',view==='alerts');
  }
  function layout(){
    send('layout',settings.mini?'mini':['stuff','bank','progress','stats'].includes(view)?'wide':'compact');
  }
  function miniature(value){
    settings.mini=value;
    document.body.classList.toggle('tiny',value);
    $('miniRow').hidden=!value;
    $('mini').innerHTML=icon(value?'full':'mini');
    $('mini').setAttribute('aria-pressed',value);
    accessible($('mini'),value?'Restaurer le widget':'Miniaturiser le widget');
    layout();save();
  }
  function focus(k){
    const entry=opened.get(k);
    if(!entry) return false;
    if(entry.win.closed){dock(k);return false;}
    if(host) send('raise',k);else entry.win.focus();
    return true;
  }
  function dock(k){
    const entry=opened.get(k);
    if(!entry) return;
    opened.delete(k);
    const {node,win}=entry;
    document.querySelector('main').append(node);
    node.hidden=view!==k;
    if(!win.closed) win.close();
    if(k==='stuff' && view!==k){cancelScan();Stuff.stop();later(150);}
    paint();
  }
  function attach(k,win){
    const entry=opened.get(k);
    if(!entry || entry.win!==win) return;
    const {node}=entry,doc=win.document;
    doc.title='DofusPocket · '+tabs[k];
    doc.getElementById('caption').textContent=tabs[k];
    doc.body.prepend(document.querySelector('.sprites').cloneNode(true));
    doc.getElementById('return').onclick=()=>{dock(k);miniature(false);show(k);send('raise','main');};
    doc.getElementById('dismiss').onclick=()=>dock(k);
    doc.getElementById('grip').onpointerdown=()=>send('sizePane',k);
    doc.querySelector('main').append(node);
    node.hidden=false;
    win.addEventListener('pagehide',()=>{if(opened.get(k)===entry) dock(k);},{once:true});
    if(view===k) show(Object.keys(tabs).find(key=>!has(key))||'config');
    if(k==='stats') Session.draw();
    if(k==='bank'||k==='progress') Vault.draw();
    paint();
  }
  function detach(){
    const k=view;
    if(!tabs[k]||has(k)) return;
    const win=window.open('panel.html?'+k,'_blank','popup,width='+(['stuff','bank','progress','stats'].includes(k)?790:400)+',height=570');
    if(!win) return toast('Impossible de détacher cet onglet.');
    const entry={node:$(k),win};
    opened.set(k,entry);
    setTimeout(()=>{
      if(opened.get(k)===entry && entry.node.ownerDocument===document){
        dock(k);toast('Ouverture impossible. L’onglet reste disponible ici.');
      }
    },6000);
  }
  function opacity(){
    const value=Math.min(100,Math.max(30,Number(settings.opacity)||80));
    $('transparent').checked=settings.transparent;
    $('strength').hidden=!settings.transparent;
    $('opacity').value=value;$('percent').textContent=value+' %';
    send('opacity',String(settings.transparent?value:100));
  }
  function updateState(msg){
    $('updateState').textContent=msg.text;
    $('checkUpdate').disabled=!!msg.busy;
    $('checkUpdate').textContent=msg.install?'Installer':'Vérifier';
    $('checkUpdate').onclick=()=>send('updates',msg.install?'install':'manual');
  }
  function init(){
    $('detach').onclick=detach;
    $('dockAll').onclick=()=>Array.from(opened.keys()).forEach(dock);
    $('mini').onclick=()=>miniature(!settings.mini);
    $('makeMini').onclick=()=>{show(previous);miniature(true);};
    $('miniGuide').onclick=()=>{if(detected.d[0]) openGuide(detected.d[0]);else{miniature(false);show('guides');}};
    $('transparent').onchange=e=>{settings.transparent=e.target.checked;opacity();save();};
    $('opacity').oninput=e=>{settings.opacity=e.target.valueAsNumber;opacity();save();};
    $('autoUpdate').checked=settings.autoUpdate;
    $('autoUpdate').onchange=e=>{
      settings.autoUpdate=e.target.checked;save();
      send('updates',settings.autoUpdate?'auto':'off');
    };
    updateState({text:settings.autoUpdate?'Vérification au démarrage':'Vérification manuelle'});
    if(settings.autoUpdate) send('updates','auto');
    setInterval(()=>{if(settings.autoUpdate) send('updates','auto');},6*60*60*1000);
    for(const box of document.querySelectorAll('dialog')) box.addEventListener('beforetoggle',e=>{
      if(e.newState==='open'){
        if(settings.mini) miniature(false);
        if(opened.size) send('raise','main');
      }
    });
    setInterval(()=>{for(const [k,{win}] of opened) if(win.closed) dock(k);},1000);
    opacity();miniature(!!settings.mini);paint();
  }
  return {init,lookup,query,has,focus,copy,attach,paint,miniature,layout,updateState};
})();
