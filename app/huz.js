'use strict';
const Huz=(()=>{
  const {classes,elements,budgets,filter,convert,address}=HuzData;
  const cache='DofusPocket.huz.v1';
  let db,rows,loading,select,refreshing=false;
  const list=group=>Array.from($(group).querySelectorAll('input:checked'),node=>node.value);
  function menus(active){
    for(const [id,box] of [['huzClasses','classOptions'],['huzElements','elementOptions']]){
      $(box).hidden=id!==active;
      $(id).setAttribute('aria-expanded',String(id===active));
    }
  }
  function options(id,box,entries,avatars){
    const button=$(id),text=button.querySelector('span'),placeholder=text.textContent;
    const allLabel=el('button','',placeholder);
    allLabel.onclick=()=>{
      for(const input of $(box).querySelectorAll('input')) input.checked=false;
      menus();render();
    };
    $(box).append(allLabel);
    for(const [value,name] of entries){
      const item=el('label'),check=el('input');
      check.type='checkbox';check.value=value;
      check.onchange=render;
      if(avatars) item.append(symbol(value));
      item.append(el('span','',name),check);
      $(box).append(item);
    }
    button.onclick=()=>menus($(box).hidden?id:null);
    return ()=>{
      const values=list(box);
      text.textContent=!values.length?placeholder:values.length===1?
        (avatars?classes:elements)[values[0]]:values.length+(avatars?' classes':' éléments');
      button.classList.toggle('filtered',!!values.length);
    };
  }
  function symbol(breed){
    const img=el('img');
    img.alt='';img.src='classes/'+breed+'.png';
    return img;
  }
  const labels=[];
  function init(choose){
    select=choose;
    $('visitHuz').onclick=e=>{
      if(!host) return;
      e.preventDefault();
      send('visitHuz');
    };
    labels.push(options('huzClasses','classOptions',Object.entries(classes).filter(([,name])=>name)
      .sort((a,b)=>a[1].localeCompare(b[1],'fr')),true));
    labels.push(options('huzElements','elementOptions',Object.entries(elements),false));
    $('huz').addEventListener('pointerdown',e=>{
      if(!e.target.closest('.huzOptions,#huzClasses,#huzElements')) menus();
    });
    $('huz').addEventListener('keydown',e=>{
      if(e.key==='Escape' && (!$('classOptions').hidden || !$('elementOptions').hidden)){
        e.preventDefault();menus();
      }
    });
    $('huz').onclose=()=>menus();
    $('closeHuz').onclick=()=>$('huz').close();
    $('resetHuz').onclick=()=>{
      for(const input of all('.huzOptions input')) input.checked=false;
      $('huzLevel').value=$('huzSearch').value='';
      $('huzBudget').value=0;
      menus();render();$('huzLevel').focus();
    };
    $('huzLevel').onchange=$('huzSearch').oninput=$('huzBudget').oninput=render;
    $('huzSearch').onkeydown=e=>{if(e.key==='Enter') $('huzResults').querySelector('button')?.click();};
    budgets.forEach((label,i)=>{
      const button=el('button','',label);
      button.onclick=()=>{$('huzBudget').value=i;render();};
      $('tiers').append(button);
    });
    $('huzRefresh').onclick=()=>{
      if(!host || refreshing) return;
      refreshing=true;$('huzRefresh').disabled=true;
      $('huzState').textContent='Mise à jour depuis Huzounet…';
      send('refreshHuz');
    };
  }
  function install(data){
    rows=data.sort((a,b)=>classes[a[1]].localeCompare(classes[b[1]],'fr') || a[4].localeCompare(b[4],'fr'));
    const current=$('huzLevel').value;
    const levels=Array.from(new Set(rows.map(r=>r[0]))).sort((a,b)=>a-b);
    $('huzLevel').replaceChildren(new Option('Choisir…',''),...levels.map(n=>new Option('Niveau '+n,n)));
    $('huzLevel').value=levels.includes(+current)?current:'';
    $('huzState').textContent=fmt(rows.length)+' builds PvM · Huzounet';
    render();
  }
  async function open(database){
    db=database;
    $('huz').showModal();
    if(rows){render();return;}
    $('huzState').textContent='Chargement du catalogue…';
    $('huzRefresh').disabled=true;
    try{
      let saved;
      try{saved=JSON.parse(localStorage.getItem(cache));}catch{}
      loading ||=fetch('huz.json').then(r=>r.json());
      const bundled=await loading;
      const valid=Array.isArray(saved) && saved.length>=bundled.length && saved.every(row=>Array.isArray(row)
        && classes[row[1]] && /^[a-zA-Z0-9_-]+$/.test(row[5]) && row[6]?.length===16 &&
        row[6].every((id,i)=>id==null||db.byId.get(id)?.kind===Inventory.slots[i][0]));
      install(valid?saved:bundled);
    }catch{
      loading=null;$('huzState').textContent='Catalogue indisponible. Essaie Actualiser.';
    }finally{$('huzRefresh').disabled=refreshing;}
  }
  function handle(msg){
    if(msg.type!=='huz') return false;
    refreshing=false;$('huzRefresh').disabled=false;
    try{
      const next=convert(JSON.parse(msg.content),db);
      install(next);
      try{localStorage.setItem(cache,JSON.stringify(next));}
      catch{$('huzState').textContent='Mise à jour disponible pour cette session.';}
    }catch{$('huzState').textContent='Mise à jour impossible. Catalogue local conservé.';}
    return true;
  }
  function render(){
    if(!rows) return;
    for(const update of labels) update();
    const level=Number($('huzLevel').value),budget=Number($('huzBudget').value);
    const panel=$('wealth');
    panel.hidden=level!==200;panel.dataset.tier=budget;
    panel.style.setProperty('--fill',budget*100/3+'%');
    $('huzBudget').setAttribute('aria-valuetext',budgets[budget]);
    $('budgetName').textContent=budgets[budget];
    Array.from($('tiers').children).forEach((e,i)=>e.setAttribute('aria-pressed',String(i===budget)));
    const results=$('huzResults');
    results.replaceChildren();results.scrollTop=0;
    const found=filter(rows,level,list('classOptions').map(Number),list('elementOptions'),budget,$('huzSearch').value);
    $('huzSearchBar').hidden=!level;
    $('huzTotal').textContent=plural(found.length,'stuff');
    if(!found.length){
      const empty=el('div','huzEmpty');
      empty.innerHTML=icon(level?'search':'stuff');
      empty.append(el('b','',level?'Aucun stuff pour ces filtres':'Choisis d’abord un niveau'),
        el('span','',level?'Essaie un autre élément, une autre classe ou un autre budget.':'La classe et les éléments sont facultatifs.'));
      results.append(empty);return;
    }
    const fragment=document.createDocumentFragment();
    for(const [,breed,tags,,name,code,goal] of found){
      const button=el('button','huzResult');
      const label=name.split(/PVM\s+/i).pop().replace(/\b(ABORDABLE|CONFORT|PRESTIGE|ULTIME)\b/i,'')
        .trim().toLowerCase().replace(/\s+/g,' ').replace(/\bpp\b/g,'PP');
      const title=el('span','',classes[breed]);
      title.append(el('small','',label.charAt(0).toUpperCase()+label.slice(1)));
      button.append(symbol(breed),title);
      const tagsBox=el('span','huzTags');
      for(const tag of tags) tagsBox.append(el('span',tag,tag==='pp'?'PP':elements[tag]));
      button.append(tagsBox);
      button.insertAdjacentHTML('beforeend',icon('arrow'));
      accessible(button,name);
      button.onclick=()=>{
        const url=Gear.link(address+code);
        if(!url) return;
        select(goal.slice(),url,name);
        $('huz').close();
      };
      fragment.append(button);
    }
    results.append(fragment);
  }
  return {init,open,handle};
})();
