'use strict';
const Mobile=(()=>{
  let timer,editing=null;
  const inputs=()=>Array.from($('phoneKeys').querySelectorAll('button'));
  function clear(){
    clearTimeout(timer);
    $('phonePair').hidden=true;
    $('phonePair').querySelector('img').removeAttribute('src');
    $('phonePair').querySelector('strong').textContent='';
  }
  function apply(enabled){
    clear();
    const domain=$('phoneHost').value.trim().toLowerCase(),email=$('phoneEmail').value.trim();
    if(enabled && (!/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(domain)||!email||!$('phoneEmail').checkValidity())){
      $('phoneNote').textContent='Vérifie le domaine et ton e-mail Access.';return;
    }
    settings.mobileHost=domain;settings.mobileEmail=email;
    settings.mobileKeys=inputs().map(i=>Number(i.value));
    settings.mobileOn=enabled;save();
    send('mobile',email,{enabled,target:domain,keys:settings.mobileKeys,h:settings.v});
  }
  function status(msg){
    clear();
    $('phoneNote').textContent=msg.note;
    $('phoneBadge').textContent=msg.running?'Actif':'›';
    $('phoneStart').textContent=msg.running?'Réappliquer':'Activer';
    $('phoneQR').hidden=$('phoneStop').hidden=!msg.running;
    if(!msg.running && settings.mobileOn){settings.mobileOn=false;save();}
    if(msg.code && $('phoneBox').open){
      const qr=qrcode(0,'M');
      qr.addData('https://'+settings.mobileHost+'/#'+msg.code);qr.make();
      $('phonePair').querySelector('img').src=qr.createDataURL(5);
      $('phonePair').querySelector('strong').textContent=msg.code.match(/.{4}/g).join(' ');
      $('phonePair').hidden=false;
      timer=setTimeout(()=>{clear();$('phoneNote').textContent='Code expiré. Clique sur Associer.';},120000);
    }
  }
  // A dead key may have keyCode 0 or 229. Preserve its physical position
  // and its displayed symbol separately from the Windows modifier bits.
  const positions={Minus:12,Equal:13,BracketLeft:26,BracketRight:27,Semicolon:39,
    Quote:40,Backquote:41,Backslash:43,Comma:51,Period:52,Slash:53,IntlBackslash:86};
  function keyName(value){
    const symbol=value&4096?'^':value&2048?"'":null;
    return symbol?[value&512?'Ctrl':'',value&256?'Alt':'',value&1024?'Maj':'',symbol].filter(Boolean).join(' + '):Team.keyLabel(value);
  }
  function draw(b){
    b.lastChild.textContent=+b.value?keyName(+b.value):'—';
    b.classList.remove('listening');
  }
  function cancel(){
    if(!editing)return;
    draw(editing);editing=null;
    $('phoneKeyNote').textContent='';
    send('binding','off');
  }
  function capture(e){
    if(!editing)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.repeat)return;
    if(e.key==='Escape'){cancel();return;}
    if(['Control','Shift','Alt','AltGraph'].includes(e.key))return;
    const key=e.keyCode,mods=(e.altKey?256:0)|(e.ctrlKey?512:0)|(e.shiftKey?1024:0);
    const scan=positions[e.code];
    const symbol=e.key==="'"||e.key==='’'?2048:e.key==='^'||e.key==='Dead'?4096:0;
    const physical=scan && symbol;
    const chord=physical?symbol|scan|mods:key===46&&!mods?0:key|mods;
    const note=$('phoneKeyNote');
    if(e.metaKey || (chord && !physical && !(key===32 || key>=48&&key<=57 || key>=65&&key<=90 ||
       key>=96&&key<=105 || key>=112&&key<=123)) || (e.altKey&&key===115)){
      note.textContent='Touche indisponible. Essaie une autre combinaison.';return;
    }
    if(chord && Team.reserved(physical?key|mods:chord)){note.textContent='Raccourci réservé à la rotation.';return;}
    if(chord && inputs().some(b=>b!==editing && +b.value===chord)){
      note.textContent='Déjà attribué à un autre emplacement.';return;
    }
    editing.value=chord;
    settings.mobileKeys=inputs().map(b=>Number(b.value));save();
    if(settings.mobileOn)send('mobileKeys',null,{keys:settings.mobileKeys});
    cancel();
    note.textContent=chord?'Enregistré · '+keyName(chord):'Raccourci effacé';
  }
  function party(msg){
    const list=$('stylePlayer'),prev=list.value;
    const choices=msg.windows.filter(w=>w.name);
    const signature=JSON.stringify(choices.map(w=>[w.id,w.name]));
    if(list.dataset.signature===signature)return;
    list.dataset.signature=signature;
    list.replaceChildren(new Option('Choisir la fenêtre en cliquant',''));
    for(const c of choices)list.add(new Option(c.name+' · '+c.label,c.id));
    if(choices.some(c=>c.id===prev))list.value=prev;
  }
  function init(){
    $('phoneHost').value=settings.mobileHost;$('phoneEmail').value=settings.mobileEmail;
    for(let i=0;i<26;i++){
      const b=el('button');
      b.type='button';
      b.append(el('small','',i===25?'Quêtes':i===24?'Fin de tour':String(i+1)),el('span'));
      b.value=settings.mobileKeys[i]??(i<10?'1234567890'.charCodeAt(i):i===25?81:0);
      b.onclick=()=>{
        cancel();
        editing=b;
        send('binding','on');
        b.classList.add('listening');
        b.lastChild.textContent='…';
        b.focus();
        $('phoneKeyNote').textContent='Tape le raccourci · Échap pour annuler';
      };
      b.onblur=()=>{if(editing===b)cancel();};
      draw(b);
      $('phoneKeys').append(b);
    }
    document.addEventListener('keydown',capture,true);
    window.addEventListener('blur',cancel);
    $('phoneBox').onclose=()=>{cancel();clear();};
    $('phoneOpen').onclick=()=>$('phoneBox').showModal();
    $('phoneClose').onclick=()=>$('phoneBox').close();
    $('phoneStart').onclick=()=>apply(true);
    $('phoneStop').onclick=()=>apply(false);
    $('phoneQR').onclick=()=>send('mobile','pair');
    for(const [id,key] of [['phoneBar','s'],['phoneLife','v']]) $(id).onclick=()=>{
      if(host){$('phoneBox').close();calibrate(key);}
    };
    $('phoneClear').onclick=()=>{settings.v=null;save();if(settings.mobileOn)apply(true);};
    $('forgetStyles').onclick=()=>{
      if(!confirm('Effacer les apparences de tous les personnages ?'))return;
      send('clearSpellIcons');$('styleNote').textContent='Apparences effacées.';
    };
    if(settings.mobileOn)apply(true);
  }
  function afterPick(msg){
    $('phoneBox').showModal();
    if(msg.kind==='s'){
      $('styleNote').style.whiteSpace='pre-line';
      $('styleNote').textContent=msg.note||'Sélection expirée. Apparence inchangée.';
      return;
    }
    if(settings.mobileOn)apply(true);
  }
  return {init,status,afterPick,party};
})();
