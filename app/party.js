'use strict';
const Team=(()=>{
  let team={windows:[],active:'',previous:118,next:119,enabled:true};
  let editing,choice,drag,rowsKey='';
  const special={8:'Retour',9:'Tab',13:'Entrée',32:'Espace',33:'Page ↑',34:'Page ↓',35:'Fin',36:'Début',
    37:'←',38:'↑',39:'→',40:'↓',45:'Insér.',46:'Suppr.',106:'Pavé *',107:'Pavé +',109:'Pavé −',110:'Pavé .',111:'Pavé /'};
  function keyLabel(chord){
    const vk=chord&255;
    let key=special[vk];
    if(!key && vk>=112 && vk<=135) key='F'+(vk-111);
    if(!key && vk>=96 && vk<=105) key='Pavé '+(vk-96);
    if(!key && (vk>=48 && vk<=57 || vk>=65 && vk<=90)) key=String.fromCharCode(vk);
    if(!key) key=localStorage.getItem('DofusPocket.key.'+vk) || 'Touche '+vk;
    return [chord&512?'Ctrl':'',chord&256?'Alt':'',chord&1024?'Maj':'',key].filter(Boolean).join(' + ');
  }
  function capture(e){
    if(!$('bindKey').open || e.key==='Escape' || e.repeat) return;
    if(e.target.closest('button') && (e.key==='Enter'||e.key===' ')) return;
    e.preventDefault();e.stopImmediatePropagation();
    const key=e.keyCode;
    if([16,17,18,91,92].includes(key)) return;
    const mod=(e.altKey?1:0)|(e.ctrlKey?2:0)|(e.shiftKey?4:0);
    choice=(mod<<8)|key;
    const error=$('bindError');
    const allowed=special[key] || (key>=48 && key<=57) || (key>=65 && key<=90) ||
      (key>=96 && key<=135) || (key>=186 && key<=192) || (key>=219 && key<=223) || key===226;
    if(key>=186 && allowed) {
      try { localStorage.setItem('DofusPocket.key.'+key,e.key.toUpperCase().slice(0,15)); } catch {}
    }
    error.textContent=!allowed || e.metaKey || key===123 || (e.altKey && key===115) ?
      'Touche indisponible. Essaie une autre combinaison.' :
      choice===team[editing==='next'?'previous':'next']?'Cette touche est déjà utilisée dans l’autre sens.':'';
    $('boundKey').textContent=keyLabel(choice);
    $('confirmKey').disabled=!!error.textContent;
  }
  function bind(direction){
    editing=direction;choice=null;
    $('bindTitle').textContent=direction==='next'?'Fenêtre suivante':'Fenêtre précédente';
    $('boundKey').textContent='En attente d’une touche…';
    $('bindError').textContent='';
    $('confirmKey').disabled=true;
    $('bindKey').showModal();
    $('boundKey').tabIndex=-1;$('boundKey').focus();
  }
  function configure(values){
    const {previous,next,enabled}={...team,...values};
    if(!host) {toast('Disponible dans l’application Windows.');return;}
    send('keys',null,{previous,next,enabled});
  }
  const nick=(w,i)=>w.name||'DOFUS '+(i+1);
  const describe=(w,i)=>nick(w,i)+(w.label?' · '+w.label:'');
  function symbol(w){
    const node=el('span','classIcon');
    if(w.breed){
      const img=el('img');img.alt='';img.draggable=false;
      img.src='classes/'+w.breed+'.png';
      img.onerror=()=>node.textContent=(w.label||w.name||'?').slice(0,2);
      node.append(img);
    } else node.textContent=(w.name||'?').slice(0,2);
    return node;
  }
  function switchButton(w,i,style){
    const btn=el('button',style);
    btn.dataset.member=w.id;
    accessible(btn,'Activer '+describe(w,i));
    btn.append(symbol(w));
    btn.onclick=()=>send('focus',w.id);
    return btn;
  }
  function face(w,i){
    const b=switchButton(w,i,'face');
    b.append(el('span','slotNumber',i+1));
    return b;
  }
  function orderRow(w,i){
    const row=el('div','member');
    row.dataset.member=w.id;
    row.setAttribute('role','listitem');
    row.draggable=true;
    const grip=el('span','handle');grip.innerHTML=icon('grab');
    row.append(grip,el('span','rank',String(i+1).padStart(2,'0')));
    const focus=switchButton(w,i,'identity'),info=el('span','memberInfo');
    info.append(el('b','',nick(w,i)),el('small','',w.label||(w.name?'Classe inconnue':'En attente du personnage')));
    focus.append(info);row.append(focus);
    for(const dir of [-1,1]){
      const dest=team.windows[i+dir],btn=el('button','bump');
      btn.innerHTML=icon(dir<0?'up':'down');
      accessible(btn,(dir<0?'Monter ':'Descendre ')+nick(w,i));
      btn.disabled=!dest;
      btn.onclick=()=>send('move',w.id,{target:dest.id});
      row.append(btn);
    }
    row.ondragstart=e=>{
      drag=w.id;e.dataTransfer.setData('text/plain',w.id);e.dataTransfer.effectAllowed='move';
      row.classList.add('dragged');
    };
    row.ondragover=e=>{
      if(!drag || w.id===drag) return;
      e.preventDefault();e.dataTransfer.dropEffect='move';
      row.dataset.drop=team.windows.findIndex(x=>x.id===drag)<i?'after':'before';
    };
    row.ondragleave=e=>{if(!row.contains(e.relatedTarget)) delete row.dataset.drop;};
    row.ondrop=e=>{
      e.preventDefault();delete row.dataset.drop;
      if(drag && drag!==w.id) send('move',drag,{target:w.id});
      drag=null;
    };
    row.ondragend=()=>{drag=null;row.classList.remove('dragged');for(const el of all('.member[data-drop]')) delete el.dataset.drop;};
    return row;
  }
  function revealActive(){
    const strip=$('faces'),btn=strip.querySelector('[aria-current=true]');
    if(btn && (btn.offsetLeft<strip.scrollLeft || btn.offsetLeft+btn.offsetWidth>strip.scrollLeft+strip.clientWidth))
      strip.scrollLeft=btn.offsetLeft-(strip.clientWidth-btn.offsetWidth)/2;
  }
  function draw(){
    const list=team.windows,n=list.length;
    const key=JSON.stringify(list);
    if(key!==rowsKey){
      rowsKey=key;drag=null;
      $('faces').replaceChildren(...list.map(face));
      $('roster').replaceChildren(...list.map(orderRow));
      $('partySize').textContent=plural(n,'fenêtre');
      $('partyStrip').hidden=$('roster').hidden=$('partyTip').hidden=!n;
      $('partyEmpty').hidden=!!n;
      $('partyStrip').classList.toggle('many',n>5);
    }
    for(const elem of all('.face,.member')){
      const current=elem.dataset.member===team.active;
      elem.setAttribute('aria-current',String(current));
    }
    const selected=list.findIndex(w=>w.id===team.active),box=$('activeName');
    box.replaceChildren();
    if(selected>=0){
      const w=list[selected];
      box.append(el('b','',nick(w,selected)),el('span','',w.label||'DOFUS'));
      revealActive();
    } else box.append(el('span','',plural(n,'fenêtre')));
    const prev=keyLabel(team.previous),next=keyLabel(team.next);
    $('keyPrev').textContent=prev;$('keyNext').textContent=next;
    $('prevHint').textContent=team.enabled?prev:'Désactivé';
    $('nextHint').textContent=team.enabled?next:'Désactivé';
    $('keysEnabled').checked=team.enabled;
    $('defaultKeys').disabled=team.previous===118 && team.next===119;
    for(const id of ['partyWarning','keyWarning']){
      $(id).hidden=!team.issue;$(id).textContent=team.issue||'';
    }
  }
  function handle(msg){
    if(msg.type==='party'){
      if(msg.issue && msg.issue!==team.issue) toast(msg.issue);
      team=msg;draw();return true;
    }
    if(msg.type==='keysSaved'){
      $('bindKey').close();toast('Raccourcis enregistrés.');return true;
    }
    if(msg.type==='error' && $('bindKey').open){
      $('bindError').textContent=msg.text;return true;
    }
    return false;
  }
  function init(){
    new ResizeObserver(revealActive).observe($('faces'));
    $('faces').onwheel=e=>{
      const strip=$('faces');
      if(strip.scrollWidth>strip.clientWidth){strip.scrollLeft+=e.deltaY||e.deltaX;e.preventDefault();}
    };
    $('keySettings').onclick=()=>{show('config');$('keysHeading').scrollIntoView({block:'nearest'});};
    $('keyNext').onclick=()=>bind('next');$('keyPrev').onclick=()=>bind('previous');
    $('keysEnabled').onchange=()=>{configure({enabled:$('keysEnabled').checked});$('keysEnabled').checked=team.enabled;};
    $('defaultKeys').onclick=()=>configure({previous:118,next:119});
    $('cancelKey').onclick=()=>$('bindKey').close();
    $('confirmKey').onclick=()=>configure({[editing]:choice});
    document.addEventListener('keydown',capture,true);
    draw();send('party');
  }
  return {init,handle};
})();
