'use strict';
const Stuff=(()=>{
  const {slots}=Inventory, count=list=>list.filter(Boolean).length;
  let db,loading,worker,request,readings=null,visible=false,edits=new Map(),editing,bookUrl,preview;
  const current=()=>slots.map((_,i)=>edits.has(i)?edits.get(i).id:(readings?.[i].id??null));
  function init(){
    $('loadBook').onclick=importBook;
    $('bookLink').value=settings.bookUrl;
    $('bookLink').onkeydown=e=>{if(e.key==='Enter') importBook();};
    $('manualBook').onclick=()=>{if(db){previewNames();$('pasteBook').showModal();$('bookNames').focus();}};
    $('bookNames').oninput=previewNames;
    $('cancelNames').onclick=()=>$('pasteBook').close();
    $('applyNames').onclick=()=>{
      if(!preview || !count(preview)) return;
      setGoal(preview,''); $('pasteBook').close();$('bookNames').value='';
    };
    $('clearGoal').onclick=()=>$('deleteGoal').showModal();
    $('cancelDelete').onclick=()=>$('deleteGoal').close();
    $('acceptDelete').onclick=()=>{setGoal(Gear.blank(),'');$('deleteGoal').close();};
    $('findItem').oninput=choices;
    $('findItem').onkeydown=e=>{if(e.key==='Enter') $('choices').querySelector('button')?.click();};
    $('removeItem').onclick=()=>choose(0);
    $('closeItem').onclick=()=>$('pickItem').close();
  }
  async function open(){
    loading ||= fetch('equipment.json').then(r=>r.json()).then(rows=>Gear.index(rows));
    try {
      db=await loading;
      if(!Array.isArray(settings.goal) || settings.goal.length!==slots.length) settings.goal=Gear.blank();
      settings.goal=settings.goal.map((id,i)=>db.byId.get(id)?.kind===slots[i][0]?id:null);
      render();
    } catch {loading=null;toast('Catalogue des objets absent. Extrais tout le ZIP.');}
  }
  function clear(){
    readings=null;edits.clear();visible=false;
    if(editing?.live && $('pickItem').open) $('pickItem').close();
    if(db) render();
  }
  function stop(){
    worker?.terminate(); worker=null;
    request?.resolve(null); request=null;
  }
  function analyse(base64,seq){
    if(!worker) {
      worker=new Worker('scan-worker.js');
      worker.onmessage=({data})=>{
        if(request?.seq!==data.seq) return;
        if(data.error) request.reject(Error('Lecture indisponible'));
        else request.resolve(data.readings);
        request=null;
      };
      worker.onerror=()=>{request?.reject(Error('Analyse indisponible'));stop();};
    }
    return new Promise((resolve,reject)=>{
      request={seq,resolve,reject}; worker.postMessage({base64,seq});
    });
  }
  function accept(next){
    visible=!!next;
    if(next) {
      readings=next;
      // Keep an explicit correction as long as the same icon remains in that slot.
      for(const [i,edit] of edits){
        const top=next[i].candidates[0]?.item.id;
        if(top!==edit.top && next[i].id!=null) edits.delete(i);
      }
    }
    if(db) render();
  }
  async function copy(obj){
    try{await navigator.clipboard.writeText(obj.name);toast('Copié · '+obj.name);}
    catch{toast('Presse-papiers indisponible.');}
  }
  function nameButton(obj) {
    const b=el('button','',obj.name);
    accessible(b,'Copier '+obj.name+' · Niv. '+obj.level);
    b.onclick=()=>copy(obj);
    return b;
  }
  function cell(i,id,live,match) {
    const obj=db.byId.get(id),box=el('div','piece'+(live?'':' target')+(match?' match':''));
    const edit=()=>pick(i,live);
    if(obj) box.append(nameButton(obj));
    else {
      const suggestion=live && id==null && readings?.[i].candidates[0]?.item;
      const empty=el('button',suggestion?'uncertain':'empty',suggestion?'À vérifier · '+suggestion.name:id===0?'Vide':'—');
      empty.onclick=edit;
      accessible(empty,(suggestion?'Vérifier '+suggestion.name+' · ':'Choisir · ')+slots[i][1]);box.append(empty);
    }
    const pen=el('button','pen');
    pen.innerHTML=icon(obj?'edit':'plus');pen.onclick=edit;
    accessible(pen,(live?'En jeu':'Cible')+' · Modifier · '+slots[i][1]);
    box.append(pen);
    return box;
  }
  let lastRender;
  function render(){
    if(!db) return;
    const live=current(), goal=settings.goal, n=count(live),t=count(goal),active=!!(readings||edits.size);
    const fingerprint=JSON.stringify([visible,active,live,goal,settings.bookUrl,readings?.map(x=>x.candidates[0]?.item.id)]);
    if(fingerprint===lastRender) return;
    lastRender=fingerprint;
    const diff=Gear.compare(db,live,goal);
    $('liveCount').textContent=n+' / 16';$('goalCount').textContent=t+' / 16';
    $('scanInfo').textContent=!active?'Ouvre ton inventaire dans DOFUS':visible?'Inventaire détecté':'Dernière lecture de cette fenêtre';
    $('goalInfo').textContent=!t?'Importe un lien ou choisis les objets':settings.bookUrl?'Build importé et sauvegardé':'Build personnalisé et sauvegardé';
    $('clearGoal').disabled=!t;
    const rows=slots.map(([kind,label],i)=>{
      const row=el('div','geargrid gearline');
      const title=el('span','slot',label);
      title.insertAdjacentHTML('afterbegin',icon(({shield:'stuff',relic:'egg'})[kind]||kind));
      row.append(title,cell(i,live[i],true,false),cell(i,goal[i],false,diff.matched.has(i)));
      return row;
    });
    $('equipped').replaceChildren(...rows);
    const target=$('differences');
    target.replaceChildren();
    $('delta').hidden=!t||!active;
    $('delta').textContent=diff.changes.length;
    if(!t||!active){
      target.append(el('p','',!t?'Ajoute un build cible pour voir les écarts.':'Ouvre ton inventaire pour comparer les équipements.'));
      return;
    }
    for(const {slot,from,to} of diff.changes) {
      const row=el('div','swap'), arrow=el('span');
      arrow.innerHTML=icon('arrow');
      row.append(el('span','slot',slots[slot][1]),from?nameButton(from):el('span','slot','Vide'),arrow,nameButton(to));
      target.append(row);
    }
    if(diff.unknown.length) {
      target.append(el('p','','Cases à vérifier avant de comparer · '+diff.unknown.map(row=>slots[row.slot][1]).join(', ')));
    } else if(!diff.changes.length) target.append(el('p','','Tous les objets de la cible sont déjà équipés.'));
  }
  function pick(i,live){
    editing={i,live};
    $('itemSide').textContent=live?'En jeu':'Build cible';
    $('itemSlot').textContent=slots[i][1]; $('findItem').value='';
    $('removeItem').textContent=live?'Marquer la case vide':'Retirer cet objet';
    choices();$('pickItem').showModal();$('findItem').focus();
  }
  function choices(){
    const {i,live}=editing,search=Pocket.norm($('findItem').value),out=$('choices');
    out.replaceChildren();
    const candidates=live && readings?.[i].candidates || [];
    const button=obj=>{
      const b=el('button','',obj.name);b.append(el('span','','Niv. '+obj.level));
      b.onclick=()=>choose(obj.id);out.append(b);
    };
    if(!search && candidates.length) {
      out.append(el('p','','Icônes proches'));
      candidates.forEach(c=>button(c.item));
      out.append(el('p','','Autres objets'));
    }
    const found=db.groups[slots[i][0]].filter(item=>search.split(' ').every(s=>item.key.includes(s)))
      .sort((a,b)=>Number(b.key.startsWith(search))-Number(a.key.startsWith(search))||b.level-a.level||a.name.localeCompare(b.name,'fr'));
    found.slice(0,80).forEach(button);
    if(!found.length) out.append(el('p','','Aucun objet de ce type.'));
    out.scrollTop=0;
  }
  function choose(id) {
    const {i,live}=editing;
    if(live) edits.set(i,{id,top:readings?.[i].candidates[0]?.item.id});
    else {settings.goal[i]=id||null;settings.bookUrl='';save();}
    $('pickItem').close();render();
  }
  function setGoal(build,url) {
    settings.goal=build;settings.bookUrl=url;$('bookLink').value=url;
    save();render();
  }
  function previewNames(){
    preview=Gear.fromNames(db,$('bookNames').value.split(/[\n\r;\t]+/));
    $('applyNames').disabled=!count(preview);
    $('bookPreview').textContent=count(preview)?plural(count(preview),'objet')+' · '+preview.filter(Boolean).map(id=>db.byId.get(id).name).join(', '):'Aucun nom reconnu.';
  }
  function importBook(){
    if(!db || bookUrl) return;
    const url=Gear.link($('bookLink').value);
    if(!url){toast('Colle le lien public d’un équipement DofusBook ou d-bk.net.');return;}
    if(!host){toast('L’import de liens est disponible dans la version Windows.');return;}
    bookUrl=url;
    $('loadBook').disabled=true;$('loadBook').textContent='Lecture…';
    send('book',url);
  }
  function bookMessage(msg){
    if(!bookUrl) return;
    if(msg.type==='book'){
      const target=Gear.fromPage(db,msg.page);
      const n=count(target);
      if(!n) return;
      setGoal(target,bookUrl);
      send('bookDone');
      toast(n+' / 16 objets importés'+(n<16?' · Vérifie les emplacements vides.':'.'));
    }else toast('Import interrompu ou page inaccessible. Tu peux coller les noms des objets.');
    bookUrl=null;
    $('loadBook').disabled=false;$('loadBook').textContent='Importer';
  }
  return {init,open,clear,stop,analyse,accept,bookMessage};
})();
