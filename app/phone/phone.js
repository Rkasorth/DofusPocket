'use strict';
const $=id=>document.getElementById(id);
const main=document.querySelector('main');
let icons=null,revision='';
const commands=[];
const editing=['paste','copy','enter'];
let running='',epoch=0,resume=false;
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
  clearTimeout(timer);ticket='';commands.length=0;confirmUntil=0;epoch++;
  main.hidden=true;$('editing').hidden=true;
  $('life').removeAttribute('src');
  icons=null;revision='';
  for(const img of $('slots').querySelectorAll('img'))img.removeAttribute('src');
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
  const key=chord&4096?'^':chord&2048?"'":k===32?'Esp':k>=112?'F'+(k-111):k>=96?'Pavé '+(k-96):String.fromCharCode(k);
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
  if(current!==s.active){current=s.active;confirmUntil=0;icons=null;revision='';}
  $('name').textContent=a?.name || (s.members.length?'Choisis un personnage':'Ouvre DOFUS sur le PC');
  $('life').hidden=!s.life;
  if(s.life)$('life').src='data:image/png;base64,'+s.life;
  else $('life').removeAttribute('src');
  if(s.revision!==revision || s.icons){
    icons=s.icons||null;revision=s.revision||'';
  }
  if(layout!==String(s.keys)){
    layout=String(s.keys);$('slots').replaceChildren();
    s.keys.slice(0,24).forEach((k,i)=>{
      if(!k)return;
      const b=button($('slots'),'','slot/'+i);
      const img=new Image();img.alt='';img.hidden=true;
      b.dataset.slot=i;
      const key=document.createElement('span');key.textContent=shortcut(k);
      b.setAttribute('aria-label','Sort '+(i+1)+' · '+shortcut(k));
      b.append(img,key);
      const n=document.createElement('small');n.textContent='Sort '+(i+1);b.prepend(n);
    });
  }
  for(const b of $('slots').children){
    b.disabled=inactive;
    const img=b.querySelector('img');
    const icon=a?.name && icons?.[b.dataset.slot];
    img.hidden=!icon;
    if(!icon)img.removeAttribute('src');
    else if(img.src!=='data:image/png;base64,'+icon)img.src='data:image/png;base64,'+icon;
    b.classList.toggle('illustrated',!!icon);
    b.querySelector('small').hidden=!!icon;
  }
  $('quests').disabled=!a?.name || s.keys[25]===0;
  $('escape').disabled=!a?.name;
  for(const id of editing)$(id).disabled=!a?.name;
  $('editing').hidden=false;
  $('next').disabled=$('prev').disabled=!s.members.length;
  $('end').hidden=!s.keys[24];$('end').disabled=inactive;
  $('end').textContent=Date.now()<confirmUntil?'Confirmer la fin du tour':'Fin de tour';
  const opening=main.hidden;
  $('login').hidden=true;main.hidden=$('leave').hidden=false;
  if(opening)menuLayout();
  if(Date.now()>notice)$('status').textContent='● Connecté au PC';
  ticket=s.ticket;
}
// A state refresh replaces the single-use ticket. Serialize commands behind
// it, without ever replaying a request whose outcome is unknown.
// Android 1.0 supplies its own bundled stylesheet. Adapt its existing
// control area too, without needing a new APK.
function menuLayout(){
  Object.assign($('switch').style,{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))'});
  const compact=getComputedStyle(main).display==='grid';
  // Use the space beside the status in landscape, leaving the spell grid intact.
  const tools=$('editing');
  if(compact)$('status').before(tools);
  else main.prepend(tools);
  Object.assign(tools.style,{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',
    gap:compact?'4px':'8px',cssFloat:compact?'left':'none',
    width:compact?'clamp(180px,33vw,310px)':'100%',margin:compact?'1px 10px 0 0':'0 0 10px'});
  for(const b of tools.children)Object.assign(b.style,{minHeight:compact?'40px':'48px',
    fontSize:compact?'13px':'15px',padding:'0 2px',borderRadius:'10px'});
  $('enter').style.background='#51357c';
  $('status').style.overflow=compact?'hidden':'';
  $('status').style.overflowWrap='anywhere';
  main.style.gridTemplateRows=compact?'auto minmax(44px,1fr) auto auto':'';
  $('team').style.maxHeight=compact?'max(46px,calc(100vh - 218px))':'';
  $('team').style.gridTemplateColumns=compact && innerHeight<307?'repeat(4,minmax(0,1fr))':'';
}
window.addEventListener('resize',menuLayout);
function keystroke(path){
  return editing.includes(path)||path==='quests'||path==='escape'||path.startsWith('slot/');
}
function switching(){
  return (running && !keystroke(running)) || commands.some(c=>!keystroke(c.path));
}
function valid(c){
  if(c.until<performance.now() || roster!==c.team)return false;
  if(!keystroke(c.path))return c.afterSwitch || c.owner===current;
  return c.owner===current && c.keys===layout && !!current;
}
async function sync(){
  if(!token||busy||document.hidden)return;
  clearTimeout(timer);busy=true;
  const generation=epoch;
  try{
    const command=commands.shift();
    let activated=null;
    if(command){
      if(!ticket || !valid(command)){
        commands.length=0;message('Commande annulée. Vérifie le personnage actif.');
      }else{
        running=command.path;
        const proof=ticket;ticket='';confirmUntil=0;
        const result=await request(running,token,proof);
        if(generation!==epoch)return;
        if(!result)return leave();
        if(result.error || !result.ok){
          running='refused';
          commands.length=0;message(result.error||'Commande non confirmée.');
        }else if(keystroke(running))message('Touche envoyée');
        else activated=result.active || (running.startsWith('focus/')?running.slice(6):true);
      }
    }
    const state=await request('state',token,revision);
    if(generation!==epoch || document.hidden)return;
    if(!state)return leave();
    if(activated){
      if(!state.active || (activated!==true && activated!==state.active)){
        commands.length=0;message('Fenêtre modifiée sur le PC. Vérifie le personnage.');
      }else message('Fenêtre activée');
    }
    render(state);
  }catch{
    if(generation===epoch){
      lock();message('Connexion interrompue. Vérifie le PC ou recharge pour te reconnecter à Access.');
    }
  }finally{
    busy=false;running='';
    if(token&&!document.hidden){
      if(commands.length)sync();
      else timer=setTimeout(sync,resume?0:ticket?700:2400);
      resume=false;
    }
  }
}
function act(path){
  if(!token || document.hidden || main.hidden)return;
  const spell=keystroke(path),afterSwitch=!!switching();
  // Allow a deliberate Enter after Paste even while its acknowledgement is
  // in flight. A failed paste, stale ticket or character change cancels it.
  const afterPaste=path==='enter' && !afterSwitch &&
    ((running==='paste' && !commands.length) || (!running && commands.length===1 && commands[0].path==='paste'));
  if(spell && !afterPaste && (afterSwitch || running || commands.length)){
    message('Attends la confirmation de la commande.');return;
  }
  if(commands.length>=4){message('Patiente un instant.');return;}
  confirmUntil=0;
  commands.push({path,owner:current,keys:layout,team:roster,afterSwitch,
    until:performance.now()+(spell?950:2200)});
  if(!spell)message('Changement de fenêtre…');
  sync();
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
for(const id of editing)$(id).onclick=()=>act(id);
$('quests').onclick=()=>act('quests');
$('escape').onclick=()=>act('escape');
$('prev').onclick=()=>act('prev');$('next').onclick=()=>act('next');
$('end').onclick=()=>{
  if(switching())return message('Attends la confirmation du personnage.');
  if(Date.now()<confirmUntil)act('slot/24');
  else{confirmUntil=Date.now()+3000;$('end').textContent='Confirmer la fin du tour';}
};
document.addEventListener('visibilitychange',()=>{lock();confirmUntil=0;if(!document.hidden){resume=busy;sync();}});
if(/^\d{12}$/.test(fragment)){$('pin').value=fragment;$('join').click();}
else if(token){$('login').hidden=true;sync();}
else leave();
