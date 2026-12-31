'use strict';
const $ = id => document.getElementById(id)||Panels.lookup(id);
const all = selector => Panels.query(selector);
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
const settings={hare:false,hareAction:'aim',h:null,t:null,mini:false,transparent:false,opacity:80,autoUpdate:true,detectArchi:true,sound:true,soundVolume:70,pinned:true,auto:true,detectKo:true,d:null,q:null,a:null,i:null,c:null,list:[],goal:Gear.blank(),bookUrl:"",huzName:""};
Object.assign(settings,{mobileOn:false,mobileHost:"",mobileEmail:"",mobileKeys:[],s:null,v:null,monitorTrade:true,monitorRecipe:true,monitorLoot:true});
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
let places=new Set(),egg=null;
let view='guides', previous=view, guides=[], detected={d:[],q:[]}, lastRead='', game=null, checked=false;
let picking=false, cycle=0, inFlight=false, timer, watchdog, mode={d:0,q:0};

function show(next) {
  if(Panels.focus(next)) return;
  if(settings.mini && document.body.classList.contains('tiny')) Panels.miniature(false);
  if(next==='config' && view!=='config') previous=view;
  const wide=tab=>['stuff','bank','progress','stats'].includes(tab);
  const resize=wide(next)!==wide(view),changingStuff=!Panels.has('stuff') && (next==='stuff')!==(view==='stuff');
  view=next;
  if(resize) Panels.layout();
  if(changingStuff) {
    cancelScan();
    if(view==='stuff') {Vision.stop(); Stuff.open();}
    else Stuff.stop();
    later(150);
  }
  for(const page of ['guides','list','config','stuff','party','progress','bank','stats','alerts']) $(page).hidden=next!==page && !Panels.has(page);
  Panels.paint();
  $('sessionLink').setAttribute('aria-pressed',view==='stats');
  if(view==='stats') Session.draw();
  $('tabBank').setAttribute('aria-pressed',view==='bank');
  $('tabProgress').setAttribute('aria-pressed',view==='progress');
  Vault.draw();
  $('tabGuides').setAttribute('aria-pressed',view==='guides');
  $('tabParty').setAttribute('aria-pressed',view==='party');
  $('tabStuff').setAttribute('aria-pressed',view==='stuff');
  $('tabList').setAttribute('aria-pressed',view==='list');
  $('settings').setAttribute('aria-pressed',view==='config');
  if(view==='config') drawSettings();
  if(view==='list' && !settings.list.length) $('paste').focus();
}
$('tabParty').onclick=()=>show('party');
$('tabBank').onclick=()=>show('bank');
$('tabProgress').onclick=()=>show('progress');
$('tabStuff').onclick=()=>show('stuff');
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
  btn.title=(guide.kind==='d'?'Donjon':guide.kind==='egg'?'Dofus':'Quête')+' · Ouvrir sur Dofus pour les Noobs';
  return Errands.wrap(guide,btn);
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
  const card=$('eggGuide');
  card.hidden=!egg;
  if(egg && card.dataset.path!==egg.path) {
    card.replaceChildren(guideButton(egg));card.dataset.path=egg.path;
    $('live').scrollTop=0;
  }
  if(!egg) card.dataset.path='';
  $('dungeonTitle').textContent=title?.name || (!settings.auto?'Lecture en pause':checked?'Aucun donjon détecté':'En attente du jeu');
  $('miniGuide').textContent=$('dungeonTitle').textContent;
  $('miniGuide').title=title?'Ouvrir le guide · '+title.name:'Afficher les guides';
  $('dungeonLink').hidden=!title;
  $('linkedQuests').hidden=!title;
  $('linkedQuests').onclick=()=>{if(title) Errands.related(title);};
  $('pickD').hidden=!!title;
  $('hareEnable').hidden=settings.hare || title?.path!=='donjon-du-comte-harebourg.html';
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
  tick.setAttribute('aria-label','Cocher '+item.name);
  const label=el('button','copyItem',item.name);
  label.insertAdjacentHTML('beforeend',icon('copy'));
  accessible(label,'Copier le nom · '+item.name);
  label.onclick=async()=>{
    try{await Panels.copy(item.name);toast('Nom copié · '+item.name);}
    catch{toast('Copie impossible. Vérifie le presse-papiers.');}
  };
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
    label.title='Copier '+item.name+' · '+need.title.toLowerCase();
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
  try {await Panels.copy(text);toast('Ressources manquantes copiées.');}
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
  $('detectKo').checked=settings.detectKo;
  const titles={d:'En haut à gauche',q:'Suivi + journal',a:'Aventure / Guide',i:'Automatique',c:'En bas à gauche',h:'Automatique',t:'Automatique'};
  for(const [key,label] of Object.entries(titles)) {
    $('set'+key.toUpperCase()).innerHTML=icon('target')+(settings[key]?'Personnalisée':label);
  }
  $('reset').disabled=!Object.keys(titles).some(k=>settings[k]);
}
function cancelScan() {
  ++cycle; clearTimeout(timer);clearTimeout(watchdog);
  if(inFlight) Stuff.stop();
  inFlight=false;
}
function later(ms) {
  clearTimeout(timer);
  if(settings.auto && !picking && host) timer=setTimeout(scan,ms);
}
let scanStuff=false;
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
  scanStuff=(view==='stuff' && !Panels.has('guides')) || ((view==='stuff'||Panels.has('stuff')) && !scanStuff);
  send('scan',scanStuff?'stuff':null,{seq,d:settings.d,q:settings.q,a:settings.a,i:settings.i});
}
function toggleAuto(auto) {
  settings.auto=auto;
  if(!auto || settings.hare) Harebourg.stop();
  send('watch',auto?'on':'off');
  Alerts.restart();
  Combat.restart();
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
  if(view==='stats') Session.draw();
}
$('toggle').onclick=()=>{toggleAuto(!settings.auto);save();};
$('detect').onchange=e=>{toggleAuto(e.target.checked);save();};
$('detectKo').onchange=e=>{
  settings.detectKo=e.target.checked;save();
  if(!settings.detectKo) Combat.finish();
  Combat.restart();
};

let pickKind;
function calibrate(key) {
  pickKind=key;
  if(!host) {toast('Disponible dans l’application Windows.'); return;}
  picking=true;Alerts.restart();Harebourg.stop();
  Combat.restart();
  cancelScan();
  $('chooseText').textContent='Clique dans le jeu, puis encadre '+
    ({s:'les deux rangées de 12 sorts, sans le titre ni les boutons de page.',v:'le cœur avec les PA et PM.',d:'le nom du donjon, sans les coordonnées.',q:'les titres du suivi ou le titre du journal de quêtes.',
      h:'les chiffres du cœur, pourcentage ou les deux lignes de PV, sans le contour.',
      t:'l’intérieur jaune du bouton Fin de tour, texte compris.',
      c:'les lignes du journal de combat, du début des pseudos à la fin des messages.',
      a:'uniquement le titre à droite de l’œuf sur la fiche ouverte.',i:'tout l’inventaire, avec les objets équipés à gauche et la grille du sac à droite.'}[key]);
  $('choose').showModal();
  send('pick',key,key==='s'?{target:$('stylePlayer').value}:{});
}
function finishPick(msg) {
  if(!picking) return;
  $('choose').close();
  picking=false;Alerts.restart();
  if(msg.region && msg.kind!=='s') {
    settings[msg.kind]=msg.region;
    if(msg.kind==='i') Stuff.clear();
    else if(msg.kind==='a') egg=null;
    else mode[msg.kind]=0;
    save();
    toast(settings.auto?'Zone enregistrée. Reviens dans le jeu.':'Zone enregistrée. Détection en pause.');
  } else if (msg.reason==='timeout') toast('DOFUS n’a pas été activé dans les 30 secondes.');
  drawSettings();drawLive();later(350);Combat.restart();
  if(['s','v'].includes(msg.kind)) Mobile.afterPick(msg);
}
for(const btn of all('[data-pick]')) btn.onclick=()=>calibrate(btn.dataset.pick);
$('cancelPick').onclick=()=>{send('cancel');finishPick({kind:pickKind});};
$('choose').oncancel=()=>{send('cancel');finishPick({});};
$('reset').onclick=()=>{
  Harebourg.stop();
  settings.d=settings.q=settings.a=settings.i=settings.c=settings.h=settings.t=null;save();drawSettings();Combat.restart();
  cancelScan();later(120);toast('Cadrage par défaut rétabli.');
};
function switchGame(next) {
  if(!next || game===next) return false;
  game=next;egg=null;mode={q:0,d:0};
  // Keep both guide lists until the new window supplies positive evidence.
  Stuff.clear();drawLive();
  return true;
}
async function onHost(msg) {
  if(msg.type==='styleNote'){$('styleNote').textContent=msg.note;return;}
  if(msg.type==='mobile') return Mobile.status(msg);
  if(msg.type==='updateState') return Panels.updateState(msg);
  if(msg.type==='archiFrame') return Alerts.frame(msg);
  if(msg.type==='requirements') return Errands.received(msg);
  if(msg.type==='party'){Mobile.party(msg);Vault.party(msg);}
  if(msg.type==="hoverFrame") return Recorder.hover(msg);
  if(msg.type==='collectionFrame'||msg.type==='idle'&&msg.seq<0) return Recorder.frame(msg);
  if(msg.type==='combatFrame'){Combat.frame(msg);return;}
  if(msg.type==='marketFrame'){MarketWatch.receive(msg);return;}
  if(msg.type==='hareFrame'){Harebourg.receive(msg);return;}
  if(Team.handle(msg) || Huz.handle(msg)) return;
  if(msg.type==='picked') {finishPick(msg);return;}
  if(msg.type==='book' || msg.type==='bookError'){Stuff.bookMessage(msg);return;}
  if(msg.type==='error') {toast(msg.text);return;}
  if(msg.type==='active') {
    Harebourg.focus(msg.game);
    if(settings.auto && switchGame(msg.game)) {
      if(inFlight) Vision.stop();
      cancelScan();later(60);
    }
    return;
  }
  if(!inFlight || !settings.auto || msg.seq!==cycle) return;
  if(msg.type==='idle') {
    clearTimeout(watchdog);inFlight=false;
    status('idle',lastRead?'Dernière lecture à '+lastRead:'En attente de DOFUS');
    later(view==='stuff'?600:1250);return;
  }
  if(msg.type!=='frame') return;
  switchGame(msg.game);
  status('active','Lecture de DOFUS…');
  try {
    if(msg.inv!=null || scanStuff && !msg.d) {
      const items=await Stuff.analyse(msg.inv,msg.seq);
      if(msg.seq!==cycle) return;
      Stuff.accept(items);
      lastRead=clock();
      status('active',items?'Équipement lu · '+lastRead:'DOFUS actif · Inventaire non visible');
      return;
    }
    let raw=await Vision.heading(msg.d,!!settings.d);
    if(msg.seq!==cycle) return;
    if(!Pocket.match(guides,raw,'d').length){
      const whole=await Vision.recognize(msg.d,'d',mode.d);
      raw=[whole,raw].filter(Boolean).join('\n');
    }
    if(msg.seq!==cycle) return;
    const title=Adventure.dungeon(detected.d[0],guides,raw,places);
    Session.placeRead(title,raw,title?!!Pocket.match(guides,raw,'d').length:Adventure.outside(raw,places));
    detected.d=title?[title]:[];
    mode.d=1-mode.d;
    checked=true;drawLive();
    const debug=['Donjon\n'+(raw.slice(0,700)||'Aucun texte lu.')];
    let selected=[],journal='';
    if(msg.j || msg.a) {
      journal=msg.j?await Vision.recognize(msg.j,'q',0):'';
      if(msg.seq!==cycle) return;
      const heading=msg.a?await Vision.recognize(msg.a,'q',0):journal;
      if(msg.seq!==cycle) return;
      egg=Adventure.detail(heading,!!msg.a);
      if(msg.a) debug.push('Fiche Dofus\n'+heading.slice(0,130));
      debug.push('Journal\n'+(journal.slice(0,500)||'Aucun texte lu.'));
      if(!egg && !settings.q) {
        selected=Pocket.match(guides,journal,'q').filter(i=>i.compact[0].length>=8 || /quêtes|objectifs/i.test(journal));
      }
      drawLive();
    }
    const quests=await Vision.recognize(msg.q,'q',mode.q);
    if(msg.seq!==cycle) return;
    debug.push('Quêtes\n'+(quests.slice(0,700)||'Aucun texte lu.'));
    const tracked=Pocket.match(guides,quests,'q');
    if(tracked.length && /quetes? suivies?/.test(Pocket.norm(quests))) Vault.track(msg.game,tracked);
    const found=[...new Set([...selected,...tracked])].slice(0,10);
    detected.q=Adventure.quests(detected.q,found,quests,egg || settings.q ? '' : journal);
    if(!found.length) mode.q=1-mode.q;
    drawLive();
    $('readback').textContent=debug.join('\n\n');
    lastRead=clock();
    status('active', (egg || detected.d.length || detected.q.length)?'Détection active · '+lastRead:'DOFUS actif · Aucun titre reconnu');
  } catch {
    if(msg.seq!==cycle) return;
    Vision.stop();Stuff.stop();
    status('error','Lecture impossible · Vérifie le dossier app');
  } finally {
    if(msg.seq===cycle) {clearTimeout(watchdog);inFlight=false;later(view==='stuff'?850:2100);}
  }
}
function clock(){
  return new Date().toLocaleTimeString('fr-CH',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')) return;
  if(e.key==='Escape') {
    if(view==='config') show(previous);
    else if(view==='guides' && $('query').value) $('clear').click();
    else if(view==='list' && settings.list.length) importMode(false);
  }
  if(e.ctrlKey && e.key.toLowerCase()==='f') {
    e.preventDefault();
    if(view==='bank') ($('bankStock').hidden?$('estateBody').querySelector('input[type=search]'):$('stockQuery'))?.select();
    else if(view==='progress') $('questQuery').select();
    else {show('guides');$('query').select();}
  }
});
async function start() {
  Harebourg.init();Vault.init();Session.init();Errands.init();Stuff.init();show('guides'); pin(settings.pinned);drawSettings();drawList();
  if(host) host.addEventListener('message',e=>onHost(e.data));
  Team.init();Panels.init();Alerts.init();Mobile.init();
  try {
    const data=await (await fetch('guides.json')).json();
    guides=Pocket.catalogue(data).concat(Adventure.eggs);
    places=new Set((await (await fetch('places.json')).json()).map(Pocket.norm));
    $('about').textContent='DofusPocket '+PocketVersion+' · '+fmt(data.d.length)+' donjons et boss · '+fmt(data.q.length)+' quêtes · '+Adventure.eggs.length+' guides Dofus';
    drawSearch();toggleAuto(settings.auto);
  } catch {
    status('error','Catalogue introuvable · Extrais le ZIP complet');
    $('toggle').disabled=true;
  }
}
start();
