'use strict';
const $=id=>document.getElementById(id);
const main=document.querySelector('main');
let token=sessionStorage.getItem('pocket'),ticket='',busy=false,timer,notice=0,roster='',layout='',current='',confirmUntil=0;
const fragment=location.hash.slice(1);
history.replaceState(null,'','/');
function message(text){$('status').textContent=text;notice=Date.now()+2700;}
async function request(path,secret,proof=''){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),4200);
  try{
    const response=await fetch('/'+path,{method:'POST',headers:{'X-Pocket':secret,'X-Ticket':proof},
      redirect:'error',cache:'no-store',signal:controller.signal});
    if(response.status===401)return null;
    if(!response.ok)throw Error();
    return await response.json();
  }finally{clearTimeout(timeout);}
}
function lock(){
  clearTimeout(timer);ticket='';
  main.hidden=true;
  for(const id of ['life','bar'])$(id).removeAttribute('src');
}
function leave(){
  lock();token=null;sessionStorage.removeItem('pocket');
  $('login').hidden=false;$('leave').hidden=true;message('Association requise');
}
function button(container,label,path){
  const b=document.createElement('button');
  b.textContent=label;b.onclick=()=>act(path);container.append(b);return b;
}
function shortcut(chord){
  const k=chord&255;
  const key=k===32?'Esp':k>=112?'F'+(k-111):k>=96?'Pavé '+(k-96):String.fromCharCode(k);
  return [chord&512?'Ctrl':'',chord&256?'Alt':'',chord&1024?'Maj':'',key].filter(Boolean).join('+');
}
function render(s){
  const signature=JSON.stringify(s.members);
  if(signature!==roster){
    roster=signature;$('team').replaceChildren();
    for(const c of s.members){
      const b=button($('team'),(c.ko?'KO · ':'')+(c.name||'DOFUS'),'focus/'+c.id);
      b.dataset.id=c.id;
      if(c.breed){const img=new Image();img.alt=c.label;img.src='/classes/'+c.breed+'.png';b.prepend(img);}
    }
  }
  for(const b of $('team').children)b.setAttribute('aria-pressed',String(b.dataset.id===s.active));
  const a=s.members.find(c=>c.id===s.active),inactive=!a?.name||a.ko;
  if(current!==s.active){current=s.active;confirmUntil=0;}
  $('name').textContent=a?.name || (s.members.length?'Choisis un personnage':'Ouvre DOFUS sur le PC');
  for(const id of ['life','bar']){
    $(id).hidden=!s[id];
    if(s[id])$(id).src='data:image/png;base64,'+s[id];
    else $(id).removeAttribute('src');
  }
  if(layout!==String(s.keys)){
    layout=String(s.keys);$('slots').replaceChildren();
    s.keys.slice(0,24).forEach((k,i)=>{
      if(!k)return;
      const b=button($('slots'),'','slot/'+i);
      const img=new Image();img.alt='';img.hidden=true;
      img.style.left=(-100*(i%12))+'%';img.style.top=(-100*Math.floor(i/12))+'%';
      const key=document.createElement('span');key.textContent=shortcut(k);
      b.setAttribute('aria-label','Sort '+(i+1)+' · '+shortcut(k));
      b.append(img,key);
      const n=document.createElement('small');n.textContent='Sort '+(i+1);b.prepend(n);
    });
  }
  for(const b of $('slots').children){
    b.disabled=inactive;
    const img=b.querySelector('img');
    img.hidden=!a?.name || !s.icons;
    if(img.hidden)img.removeAttribute('src');
    else if(img.src!=='data:image/png;base64,'+s.icons)img.src='data:image/png;base64,'+s.icons;
    b.classList.toggle('illustrated',!img.hidden);
  }
  $('iconTools').hidden=!a?.name;
  $('remember').hidden=!s.canStore;
  $('remember').textContent=s.stored?'Actualiser':'Mémoriser';
  $('iconNote').textContent=s.stored?'Icônes mémorisées':s.canStore?'Barre en direct':'Cadre les 12 × 2 sorts sur le PC';

  $('next').disabled=$('prev').disabled=!s.members.length;
  $('end').hidden=!s.keys[24];$('end').disabled=inactive;
  $('end').textContent=Date.now()<confirmUntil?'Confirmer la fin du tour':'Fin de tour';
  $('login').hidden=true;main.hidden=$('leave').hidden=false;
  if(Date.now()>notice)$('status').textContent='● Connecté au PC';
  ticket=s.ticket;
}
async function sync(action){
  if(!token||busy||document.hidden)return;
  clearTimeout(timer);busy=true;
  try{
    if(action){
      const proof=ticket;ticket='';confirmUntil=0;
      const result=await request(action,token,proof);
      if(!result)return leave();
      message(result.error|| (action==='icons'?'Icônes enregistrées':action.startsWith('slot/')?'Touche envoyée':'Fenêtre activée'));
    }
    const state=await request('state',token);
    if(!state)return leave();
    if(!document.hidden)render(state);
  }catch{
    lock();message('Connexion interrompue. Vérifie le PC ou recharge pour te reconnecter à Access.');
  }finally{
    busy=false;
    if(token&&!document.hidden)timer=setTimeout(()=>sync(),ticket?700:2400);
  }
}
function act(action){
  if(!ticket||busy){message('Actualisation en cours. Réessaie.');return;}
  sync(action);
}
$('join').onclick=async()=>{
  const code=$('pin').value.replace(/\s/g,'');
  if(!/^\d{12}$/.test(code))return message('Entre les 12 chiffres.');
  $('join').disabled=true;
  try{
    const result=await request('pair',code);
    if(!result)return message('Code incorrect ou expiré. Réessaie depuis le PC.');
    token=result.token;sessionStorage.setItem('pocket',token);$('pin').value='';notice=0;
    await sync();
  }catch{message('Connexion impossible. Vérifie le tunnel et ton accès.');}
  finally{$('join').disabled=false;}
};
$('leave').onclick=()=>{leave();location.reload();};
$('remember').onclick=()=>act('icons');
$('prev').onclick=()=>act('prev');$('next').onclick=()=>act('next');
$('end').onclick=()=>{
  if(Date.now()<confirmUntil)act('slot/24');
  else{confirmUntil=Date.now()+3000;$('end').textContent='Confirmer la fin du tour';}
};
document.addEventListener('visibilitychange',()=>{lock();confirmUntil=0;if(!document.hidden)sync();});
if(/^\d{12}$/.test(fragment)){$('pin').value=fragment;$('join').click();}
else if(token){$('login').hidden=true;sync();}
else leave();
