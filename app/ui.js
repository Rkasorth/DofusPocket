'use strict';
const $ = id => document.getElementById(id);
const all = selector => document.querySelectorAll(selector);
const host = window.chrome?.webview;
const Store = 'DofusPocket.v1';
const icon = name => '<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const send = (type, arg, data={}) => host?.postMessage({type,arg,...data});
const el=(tag,cl,txt)=> {
  const node=document.createElement(tag);
  if(cl) node.className=cl;
  if(txt!=null) node.textContent=txt;
  return node;
};
const fmt = n=>n.toLocaleString('fr-CH');
const plural = (n,name)=>fmt(n)+' '+name+(n>1?'s':'');
function accessible(btn,title) {
  btn.title=title;
  btn.setAttribute('aria-label',title);
}
let toastTimer;
function toast(text) {
  clearTimeout(toastTimer);
  $('toast').textContent=text;
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3100);
}
const settings={pinned:true,auto:true,d:null,q:null,list:[]};
try {
  const saved=JSON.parse(localStorage.getItem(Store));
  if(saved && Array.isArray(saved.list)) {
    for(const key of Object.keys(settings)) if(Object.hasOwn(saved,key)) settings[key]=saved[key];
  }
} catch { toast('Impossible de restaurer tes préférences.'); }
function save() {
  try { localStorage.setItem(Store,JSON.stringify(settings)); }
  catch { toast('Sauvegarde locale impossible. Vérifie ton espace disque.'); }
}
let view='guides', previous=view, guides=[], detected={d:[],q:[]}, lastRead='', game=null, checked=false;
let picking=false, cycle=0, inFlight=false, timer, watchdog, mode={d:0,q:0}, misses={d:0,q:0};

function show(next) {
  if(next==='config' && view!=='config') previous=view;
  view=next;
  for(const page of ['guides','list','config']) $(page).hidden=next!==page;
  $('tabGuides').setAttribute('aria-pressed',view==='guides');
  $('tabList').setAttribute('aria-pressed',view==='list');
  $('settings').setAttribute('aria-pressed',view==='config');
  if(view==='config') drawSettings();
  if(view==='list' && !settings.list.length) $('paste').focus();
}
$('tabGuides').onclick=()=>show('guides');
$('tabList').onclick=()=>show('list');
$('settings').onclick=()=>show(view==='config'?previous:'config');
$('back').onclick=()=>show(previous);
$('minimize').onclick=()=>send('min');
$('close').onclick=()=>send('close');
$('grip').onpointerdown=e=>{if(!e.button) send('resize');};
function pin(value) {
  settings.pinned=value;
  $('onTop').checked=value;
  $('pin').setAttribute('aria-pressed',value);
  send('pin',value?'on':'off');
}
$('pin').onclick=()=>{pin(!settings.pinned);save();};
$('onTop').onchange=e=>{pin(e.target.checked);save();};
function openGuide(guide) {
  if(host) send('open',guide.path);
  else window.open('https://www.dofuspourlesnoobs.com/'+guide.path,'_blank','noopener,noreferrer');
}
function guideButton(guide) {
  const btn=el('button','guide '+guide.kind);
  btn.innerHTML=icon(guide.kind);
  btn.append(el('span','',guide.name));
  btn.insertAdjacentHTML('beforeend',icon('open'));
  btn.onclick=()=>openGuide(guide);
  btn.title=(guide.kind==='d'?'Donjon':'Quête')+' · Ouvrir sur Dofus pour les Noobs';
  return btn;
}
function drawSearch() {
  const target=$('results'), term=$('query').value.trim();
  $('clear').hidden=target.hidden=!term;
  $('live').hidden=!!term;
  target.replaceChildren();
  if(!term) return;
  const found=Pocket.search(guides,term);
  target.append(el('p','',found.length?plural(found.length,'guide'):'Aucun guide trouvé. Essaie un autre nom.'));
  let count=0;
  const more=el('button','showmore','Voir la suite');
  function page() {
    more.remove();
    for(const g of found.slice(count,count+35)) target.append(guideButton(g));
    count+=35;
    if(count<found.length) target.append(more);
  }
  more.onclick=page;
  page();
  target.scrollTop=0;
}
$('query').oninput=drawSearch;
$('clear').onclick=()=>{$('query').value='';drawSearch();$('query').focus();};
$('query').onkeydown=e=>{if(e.key==='Enter') $('results').querySelector('.guide')?.click();};
function drawLive() {
  const title=detected.d[0];
  $('dungeonTitle').textContent=title?.name || (!settings.auto?'Lecture en pause':checked?'Aucun donjon détecté':'En attente du jeu');
  $('dungeonLink').hidden=!title;
  $('pickD').hidden=!!title;
  $('dungeonLink').onclick=()=>{if(title) openGuide(title);};
  $('qtip').hidden=!!detected.q.length;
  $('qcount').textContent=detected.q.length||'';
  const fingerprint=detected.q.map(q=>q.id).join(',');
  if($('questList').dataset.guides!==fingerprint) {
    $('questList').replaceChildren(...detected.q.map(guideButton));
    $('questList').dataset.guides=fingerprint;
  }
}

// Resource receipt. No pasted text is parsed as HTML.
function counts() {
  const {done,left,total,collected}=Pocket.tally(settings.list);
  $('done').textContent=done+' / '+settings.list.length+' cochées';
  $('left').textContent=left?fmt(left)+' à trouver':'Tout est prêt !';
  $('bar').style.width=(total?100*collected/total:0)+'%';
  $('badge').textContent=settings.list.length-done;
  $('badge').hidden=done===settings.list.length;
  $('copy').disabled=left===0;
}
function importMode(open) {
  const has=!!settings.list.length;
  $('import').hidden=!open;
  $('receipt').hidden=open;
  $('cancelAdd').hidden=!has;
  $('importTitle').textContent=has?'Ajouter des ressources':'Nouvelle liste';
  $('create').textContent=has?'Ajouter à la liste':'Créer ma liste';
  preview();
}
function preview() {
  const {items,ignored}=Pocket.parseList($('paste').value);
  $('create').disabled=!items.length;
  const msg=[];
  if(items.length) msg.push(plural(items.length,'ressource'));
  if(ignored.length) msg.push(plural(ignored.length,'ligne')+' ignorée'+(ignored.length>1?'s':''));
  $('preview').textContent=msg.join(' · ') || 'Les doublons seront additionnés.';
  $('preview').title=ignored.join('\n');
}
$('paste').oninput=preview;
$('paste').onkeydown=e=>{if(e.ctrlKey && e.key==='Enter') $('create').click();};
$('add').onclick=()=>{importMode(true);$('paste').focus();};
$('cancelAdd').onclick=()=>importMode(false);
$('create').onclick=()=>{
  const {items}=Pocket.parseList($('paste').value);
  if(!items.length) return;
  settings.list=Pocket.merge(settings.list,items);
  $('paste').value='';
  save(); drawList();
};
function itemRow(item,i) {
  const row=el('div','item');
  const tick=el('input'); tick.type='checkbox'; tick.id='check'+i;
  const label=el('label','',item.name); label.htmlFor=tick.id;
  const qty=el('div','qty');
  const n=el('input'); n.type='number'; n.inputMode='numeric'; n.min='0'; n.max=Pocket.MAX;
  n.value=item.have; n.setAttribute('aria-label','Quantité de '+item.name);
  n.title='Quantité en ta possession';
  const need=el('span','','/ '+fmt(item.need));
  qty.append(n,need);
  const del=el('button','remove');del.innerHTML=icon('close');accessible(del,'Retirer '+item.name);
  function update() {
    tick.checked=item.have>=item.need;
    row.classList.toggle('complete',tick.checked);
    n.style.width=Math.min(100,Math.max(44,String(item.have).length*9+14))+'px';
    need.title='Il te manque '+fmt(Math.max(0,item.need-item.have));
    label.title=item.name+' · '+need.title.toLowerCase();
  }
  tick.onchange=()=>{Pocket.check(item,tick.checked); n.value=item.have; update();counts();save();};
  n.onfocus=()=>n.select();
  n.oninput=()=>{Pocket.setAmount(item,n.value);update();counts();save();};
  n.onblur=()=>{n.value=item.have;};
  n.onkeydown=e=>{if(e.key==='Enter') n.blur();};
  del.onclick=()=>{settings.list.splice(i,1);save();drawList();};
  row.append(tick,label,qty,del);
  update();
  return row;
}
function drawList() {
  $('rows').replaceChildren(...settings.list.map(itemRow));
  counts();importMode(!settings.list.length);
}
$('copy').onclick=async()=>{
  const text=settings.list.filter(i=>i.have<i.need).map(i=>(i.need-i.have)+' x '+i.name+'.').join('\n');
  try {await navigator.clipboard.writeText(text);toast('Ressources manquantes copiées.');}
  catch {toast('Le presse-papiers est indisponible.');}
};
$('empty').onclick=()=>$('confirm').showModal();
$('cancelClear').onclick=()=>$('confirm').close();
$('yesClear').onclick=()=>{settings.list=[];save();drawList();$('confirm').close();$('paste').focus();};

// One scan at a time. Sequence numbers discard results after pause or recalibration.
function status(state,text) {
  document.querySelector('footer').dataset.state=state;
  $('state').textContent=text;
}
function drawSettings() {
  $('detect').checked=settings.auto;
  for(const key of ['d','q']) {
    $(key==='d'?'setD':'setQ').innerHTML=icon('target')+(settings[key]?'Personnalisée':key==='d'?'En haut à gauche':'Suivi + journal');
  }
  $('reset').disabled=!settings.q && !settings.d;
}
function cancelScan() {
  ++cycle; clearTimeout(timer);clearTimeout(watchdog);
  inFlight=false;
}
function later(ms) {
  clearTimeout(timer);
  if(settings.auto && !picking && host) timer=setTimeout(scan,ms);
}
function scan() {
  if(inFlight || !settings.auto || picking || !host) return;
  inFlight=true;
  const seq=++cycle;
  watchdog=setTimeout(()=>{
    if(seq!==cycle) return;
    cancelScan(); Vision.stop();
    status('error','Délai de lecture dépassé');
    later(5000);
  },30000);
  send('scan',null,{seq,d:settings.d,q:settings.q});
}
function toggleAuto(auto) {
  settings.auto=auto;
  cancelScan();
  $('toggle').innerHTML=icon(auto?'pause':'play');
  accessible($('toggle'),auto?'Mettre en pause':'Reprendre la détection');
  $('detect').checked=auto;
  if(auto) {
    status('idle',lastRead?'Dernière lecture à '+lastRead:'En attente de DOFUS');
    later(120);
  } else {
    Vision.stop();
    status('paused','Détection en pause');
  }
  drawLive();
}
$('toggle').onclick=()=>{toggleAuto(!settings.auto);save();};
$('detect').onchange=e=>{toggleAuto(e.target.checked);save();};

function calibrate(key) {
  if(!host) {toast('Disponible dans l’application Windows.'); return;}
  picking=true;
  cancelScan();
  $('chooseText').textContent='Clique dans le jeu, puis encadre '+
    (key==='d'?'le nom du donjon, sans les coordonnées.':'les titres du suivi ou le titre du journal de quêtes.');
  $('choose').showModal();
  send('pick',key);
}
function finishPick(msg) {
  if(!picking) return;
  $('choose').close();
  picking=false;
  if(msg.region) {
    settings[msg.kind]=msg.region;
    detected[msg.kind]=[]; misses[msg.kind]=0; mode[msg.kind]=0;
    save();
    toast(settings.auto?'Zone enregistrée. Reviens dans le jeu.':'Zone enregistrée. Détection en pause.');
  } else if (msg.reason==='timeout') toast('DOFUS n’a pas été activé dans les 30 secondes.');
  drawSettings();drawLive();later(350);
}
for(const btn of all('[data-pick]')) btn.onclick=()=>calibrate(btn.dataset.pick);
$('cancelPick').onclick=()=>{send('cancel');finishPick({});};
$('choose').oncancel=()=>{send('cancel');finishPick({});};
$('reset').onclick=()=>{
  settings.d=settings.q=null; save();drawSettings();
  cancelScan();later(120);toast('Cadrage par défaut rétabli.');
};
async function onHost(msg) {
  if(msg.type==='picked') {finishPick(msg);return;}
  if(msg.type==='error') {toast(msg.text);return;}
  if(!inFlight || !settings.auto || msg.seq!==cycle) return;
  if(msg.type==='idle') {
    clearTimeout(watchdog);inFlight=false;
    status('idle',lastRead?'Dernière lecture à '+lastRead:'En attente de DOFUS');
    later(1250);return;
  }
  if(msg.type!=='frame') return;
  if(game!==msg.game) {
    game=msg.game;
    detected={q:[],d:[]};misses={q:0,d:0};mode={q:0,d:0};drawLive();
  }
  status('active','Lecture de DOFUS…');
  try {
    let debug=[];
    for(const key of ['d','q']) {
      const raw=await Vision.recognize(msg[key],key,mode[key]);
      if(msg.seq!==cycle) return;
      debug.push((key==='d'?'Donjon':'Quêtes')+'\n'+(raw.slice(0,700)||'Aucun texte lu.'));
      let found=Pocket.match(guides,raw,key);
      if(key==='q' && msg.j) {
        const journal=await Vision.recognize(msg.j,'q',0);
        if(msg.seq!==cycle) return;
        debug.push('Journal\n'+(journal.slice(0,500)||'Aucun texte lu.'));
        const selected=Pocket.match(guides,journal,'q').filter(i=>i.compact[0].length>=8 || /quêtes|objectifs/i.test(journal));
        found=[...new Set([...selected,...found])].slice(0,10);
      }
      if(found.length) {detected[key]=found;misses[key]=0;}
      else {
        mode[key]=1-mode[key];
        if(++misses[key]>=2) detected[key]=[];
      }
      checked=true;drawLive();
    }
    $('readback').textContent=debug.join('\n\n');
    lastRead=new Date().toLocaleTimeString('fr-CH',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    status('active', (detected.d.length || detected.q.length)?'Détection active · '+lastRead:'DOFUS actif · Aucun titre reconnu');
  } catch {
    if(msg.seq!==cycle) return;
    Vision.stop();
    status('error','Lecture impossible · Vérifie le dossier app');
  } finally {
    if(msg.seq===cycle) {clearTimeout(watchdog);inFlight=false;later(2800);}
  }
}
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')) return;
  if(e.key==='Escape') {
    if(view==='config') show(previous);
    else if(view==='guides' && $('query').value) $('clear').click();
    else if(view==='list' && settings.list.length) importMode(false);
  }
  if(e.ctrlKey && e.key.toLowerCase()==='f') {e.preventDefault();show('guides');$('query').select();}
});
async function start() {
  show('guides'); pin(settings.pinned);drawSettings();drawList();
  if(host) host.addEventListener('message',e=>onHost(e.data));
  try {
    const data=await (await fetch('guides.json')).json();
    guides=Pocket.catalogue(data);
    $('about').textContent='DofusPocket 1.0 · '+fmt(data.d.length)+' donjons et boss · '+fmt(data.q.length)+' quêtes';
    drawSearch();toggleAuto(settings.auto);
  } catch {
    status('error','Catalogue introuvable · Extrais le ZIP complet');
    $('toggle').disabled=true;
  }
}
start();
