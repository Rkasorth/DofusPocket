'use strict';
const Mobile=(()=>{
  let timer;
  const inputs=()=>Array.from($('phoneKeys').querySelectorAll('select'));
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
  function init(){
    $('phoneHost').value=settings.mobileHost;$('phoneEmail').value=settings.mobileEmail;
    const options=[0,32,...Array.from('1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>c.charCodeAt(0)),...Array.from({length:12},(_,i)=>112+i)];
    for(let i=0;i<25;i++){
      const label=el('label','',i===24?'Fin de tour':String(i+1)),select=el('select');
      for(const k of options) select.add(new Option(!k?'—':k===32?'Espace':k>=112?'F'+(k-111):String.fromCharCode(k),k));
      select.value=settings.mobileKeys[i]??(i<10?'1234567890'.charCodeAt(i):0);
      label.append(select);$('phoneKeys').append(label);
    }
    $('phoneBox').onclose=clear;
    $('phoneOpen').onclick=()=>$('phoneBox').showModal();
    $('phoneClose').onclick=()=>$('phoneBox').close();
    $('phoneStart').onclick=()=>apply(true);
    $('phoneStop').onclick=()=>apply(false);
    $('phoneQR').onclick=()=>send('mobile','pair');
    for(const [id,key] of [['phoneBar','s'],['phoneLife','v']]) $(id).onclick=()=>{
      if(host){$('phoneBox').close();calibrate(key);}
    };
    $('phoneClear').onclick=()=>{settings.s=settings.v=null;save();if(settings.mobileOn)apply(true);};
    if(settings.mobileOn)apply(true);
  }
  function afterPick(){
    $('phoneBox').showModal();
    if(settings.mobileOn)apply(true);
  }
  return {init,status,afterPick};
})();
