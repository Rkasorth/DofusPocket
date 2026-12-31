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
    send('mobile',email,{enabled,target:domain,keys:settings.mobileKeys,i:settings.s,h:settings.v});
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
  function draw(b){
    b.lastChild.textContent=+b.value?Team.keyLabel(+b.value):'—';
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
    const chord=key===46&&!mods?0:key|mods;
    const note=$('phoneKeyNote');
    if(e.metaKey || (chord && !(key===32 || key>=48&&key<=57 || key>=65&&key<=90 ||
       key>=96&&key<=105 || key>=112&&key<=123)) || (e.altKey&&key===115)){
      note.textContent='Touche indisponible. Essaie une autre combinaison.';return;
    }
    if(chord && Team.reserved(chord)){note.textContent='Raccourci réservé à la rotation.';return;}
    if(chord && inputs().some(b=>b!==editing && +b.value===chord)){
      note.textContent='Déjà attribué à un autre emplacement.';return;
    }
    editing.value=chord;
    settings.mobileKeys=inputs().map(b=>Number(b.value));save();
    if(settings.mobileOn)send('mobileKeys',null,{keys:settings.mobileKeys});
    cancel();
    note.textContent=chord?'Raccourci enregistré':'Raccourci effacé';
  }
  function init(){
    $('phoneHost').value=settings.mobileHost;$('phoneEmail').value=settings.mobileEmail;
    for(let i=0;i<25;i++){
      const b=el('button');
      b.type='button';
      b.append(el('small','',i===24?'Fin de tour':String(i+1)),el('span'));
      b.value=settings.mobileKeys[i]??(i<10?'1234567890'.charCodeAt(i):0);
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
    $('phoneClear').onclick=()=>{settings.s=settings.v=null;save();send('clearSpellIcons');if(settings.mobileOn)apply(true);};
    if(settings.mobileOn)apply(true);
  }
  function afterPick(){
    $('phoneBox').showModal();
    if(settings.mobileOn)apply(true);
  }
  return {init,status,afterPick};
})();
