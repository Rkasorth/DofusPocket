'use strict';
// Work only with known item IDs. Documentary text and rewards are never list entries.
const Errands=(()=>{
  const core=typeof module==='object'?require('./core.js'):Pocket;
  const norm=s=>core.norm(s).replaceAll(' ','');
  function parse(section,items){
    const clean=section.replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/&nbsp;|\xA0/gi,' ');
    const start=clean.match(/^\s*[aà]\s+prévoir\s*:?\s*/i);
    if(!start) return [];
    const part=clean.slice(start[0].length);
    const before=part.split(/<ul\b/i)[0];
    if(before.replace(/<[^>]*>/g,'').trim().length>4) return [];
    const list=part.slice(before.length).split(/<\/ul\s*>/i)[0];
    const found=new Map();
    for(const line of list.split(/<li\b[^>]*>/i).slice(1)){
      const text=line.split(/<\/li>/i)[0].replace(/<[^>]*>/g,'').trim();
      const m=text.match(/^(\d[\d ]*)\s*[x×]\s*(.+?)\s*$/i);
      if(!m) continue;
      const id=items.get(norm(m[2].split('(')[0])),qty=Number(m[1].replaceAll(' ',''));
      if(id && qty>0 && qty<=core.MAX) found.set(id,core.amount((found.get(id)||0)+qty));
    }
    return Array.from(found);
  }
  function combine(local,more){
    const out=new Map(local);
    for(const [id,n] of more) out.set(id,Math.max(out.get(id)||0,n));
    return Array.from(out);
  }
  function append(previous,items,multiplier,useStock){
    const merged=core.merge(previous,items.map(i=>({name:i.name,need:core.amount(i.n*multiplier),have:0,before:0})));
    if(useStock) for(const item of items){
      const row=merged.find(r=>core.norm(r.name)===core.norm(item.name));
      core.setAmount(row,Math.max(row.have,Math.min(row.need,item.have)));
    }
    return merged;
  }
  function index(entries){
    const result=new Map();
    for(const [id,name] of entries){
      const k=norm(name);
      result.set(k,result.has(k)?null:+id);
    }
    return result;
  }

  let data,pending,loading,seq=0,ids,objects;
  const cache=new Map();
  function init(){
    $('closeErrand').onclick=()=>$('errandBox').close();
    $('errandBox').onclose=()=>{pending=null;};
    loading=fetch('errands.json').then(r=>r.json()).then(db=>{data=db;}).catch(()=>{});
  }
  async function ready(){
    await loading;
    if(!Vault.journal||!data){toast('Catalogue indisponible. Vérifie le dossier app.');return false;}
    ids ||= index(Object.entries(Vault.journal.quests));
    objects ||= index(Array.from(Vault.catalog,([id,item])=>[id,item.name]));
    return true;
  }
  const close=()=>$('errandBox').close();
  function popup(title,actions){
    const body=$('errandBody');
    $('errandName').textContent=title;
    $('errandActions').replaceChildren(...actions);
    body.replaceChildren();body.scrollTop=0;
    if(!$('errandBox').open) $('errandBox').showModal();
    return body;
  }
  function cart(id,name,guide,back){
    const btn=Vault.button('',()=>shopping(id(),guide,back),'cart');
    btn.innerHTML=icon('bag');
    accessible(btn,'Créer les courses · '+name);
    return btn;
  }
  function wrap(guide,btn){
    if(guide.kind==='egg') return btn;
    const row=el('div','guide-actions');row.append(btn);
    if(guide.kind==='d'){
      const action=Vault.button('Quêtes',()=>related(guide),'related');
      accessible(action,'Quêtes liées · '+guide.name);row.append(action);
    }else row.append(cart(()=>ids?.get(norm(guide.name)),guide.name,guide));
    return row;
  }
  function guideFor(id){
    const key=norm(Vault.journal.quests[id]);
    return guides.find(g=>g.kind==='q' && norm(g.name)===key);
  }
  async function related(dungeon,lastFilter='',scroll=0){
    if(!await ready()) return;
    pending=null;
    const group=data.links[dungeon.path]||{};
    const who=Object.values(Vault.data.people).filter(p=>p.include);
    const filter=Vault.choose([['','Toutes les quêtes'],['active','En cours'],['left','À terminer']],lastFilter,'État de la quête');
    const body=popup(dungeon.name,[Vault.button('Guide du donjon ↗',()=>openGuide(dungeon)),Vault.button('Fermer',close)]);
    const rows=el('div'),head=el('div','vbar'),total=el('b','grow');
    head.append(total);if(who.length) head.append(filter);
    body.append(head,rows);
    function draw(){
      rows.replaceChildren();
      const list=Object.entries(group).map(([id,reason])=>{
        const [level,event]=data.levels[id]||[0,0];
        const done=who.filter(p=>p.quests[id]===2).length,active=who.filter(p=>p.quests[id]===1).length;
        return {id,reason,level,event,active,done};
      }).filter(r=>!filter.value||(filter.value==='active'?r.active:r.done<who.length))
        .sort((a,b)=>b.active-a.active||a.event-b.event||a.level-b.level);
      total.textContent=plural(list.length,'quête')+' liée'+(list.length>1?'s':'');
      for(const {id,reason,level,event,done,active} of list){
        const name=Vault.journal.quests[id],g=guideFor(id);
        const info=el('div','grow'),line=el('div','vline');
        const title=g?Vault.button(name+' ↗',()=>openGuide(g),'item-title'):el('b','',name);
        info.append(title,el('small','',[
          level?'Niv. '+level:'',event?'Événement':'',{boss:'Boss à vaincre',soul:'Âme du boss à rapporter',map:'Étape sur place',guide:'Guide DPLN'}[reason]
        ].filter(Boolean).join(' · ')));
        if(who.length) info.append(el('small',done===who.length?'state2':active?'state1':'',
          'Terminée sur '+done+'/'+who.length+' · En cours sur '+active));
        const btn=cart(()=>+id,name,g,()=>related(dungeon,filter.value,scroll));
        btn.addEventListener('click',()=>{scroll=body.scrollTop;});
        line.append(info,btn);rows.append(line);
      }
      if(!list.length){
        rows.append(el('p','',filter.value?'Aucune quête pour cet état.':'Aucun lien vérifié pour ce donjon. Consulte son guide pour en savoir plus.'));
        const variant=guides.find(g=>g.path===dungeon.path.replace('.html','-mode-aventure.html'));
        if(variant && !filter.value) rows.append(Vault.button('Quêtes du mode Aventure',()=>related(variant),'mini'));
      }
      else rows.append(el('p','','Le panier prépare les ressources de la quête. Vérifie les prérequis, les événements et les objectifs au choix dans le guide.'));
    }
    filter.onchange=draw;draw();body.scrollTop=scroll;
  }
  async function shopping(id,g,back){
    if(!await ready()) return;
    id ||= g && ids.get(norm(g.name));
    g ||= guideFor(id);
    const title=Vault.journal.quests[id]||g?.name;
    if(!title) return;
    const base=data.lists[id]||[];
    const known=data.checked.includes(+id);
    const fromGuide=g && cache.get(g.path);
    const token=++seq;
    pending=null;
    const render=(more,caption)=>{
      const list=combine(base,more),profile=Object.values(Vault.data.people);
      const items=list.map(([item,n])=>({item,n,name:Vault.catalog.get(item)?.name,
        have:profile.reduce((sum,p)=>sum+(p.bag[item]||0)+(p.bank[item]||0),0)})).filter(i=>i.name);
      const actions=back?[Vault.button('‹ Quêtes',back,'mini')]:[];
      if(g) actions.push(Vault.button('Voir le guide ↗',()=>openGuide(g),'mini'));
      const body=popup(title,actions);
      body.append(el('p','',caption));
      if(!items.length){
        body.append(el('p','vnote','Aucune ressource reconnue à prévoir. Le guide peut demander des combats, des kamas ou une récolte en jeu.'));
        $('errandActions').append(Vault.button('Coller une liste',()=>{close();show('list');importMode(true);$('paste').focus();}));
        return;
      }
      const multiplier=Vault.quantity(1,1);multiplier.max=99;
      multiplier.setAttribute('aria-label','Nombre de personnages');
      const row=el('div','vline');row.append(el('b','grow','Personnages'),multiplier);
      const count=profile.filter(p=>p.include).length;
      if(count>1) row.append(Vault.button('Équipe × '+count,()=>{multiplier.value=count;refresh();},'mini'));
      body.append(row);
      const stocks=el('input');stocks.type='checkbox';
      if(items.some(i=>i.have)){
        const label=el('label','vline');label.append(stocks,'Compter les stocks en sac et en banque de tous les personnages');
        body.append(label);
      }
      for(const i of items){
        const line=el('label','vline'),check=i.check=el('input');check.type='checkbox';check.checked=true;
        i.total=el('b','stock-count');
        const caption=el('div','grow',i.name);
        if(i.have) caption.append(el('small','',fmt(i.have)+' en stock'));
        line.append(check,caption,i.total);body.append(line);
        check.onchange=refresh;
      }
      const add=Vault.button(settings.list.length?'Ajouter aux courses':'Créer les courses',()=>{
        if(!multiplier.checkValidity()||!multiplier.value) return;
        settings.list=append(settings.list,items.filter(i=>i.check.checked),Number(multiplier.value),stocks.checked);
        save();drawList();close();show('list');toast('Courses ajoutées · '+title);
      },'primary');
      $('errandActions').append(add);
      function refresh(){
        for(const i of items) i.total.textContent='× '+fmt(core.amount(i.n*Number(multiplier.value)));
        add.disabled=!multiplier.value||!multiplier.checkValidity()||!items.some(i=>i.check.checked);
      }
      multiplier.oninput=refresh;refresh();
      body.append(el('p','',settings.list.length?'Les quantités seront ajoutées à ta liste existante. Décoche ce dont tu n’as pas besoin.':'Décoche les ressources facultatives ou déjà remises.'));
    };
    if(known||fromGuide||!g||!host) return render(fromGuide||[],known||fromGuide?'Objectifs et rubrique « À prévoir » du guide.':'Objectifs du jeu · relevé hors ligne.');
    const body=popup(title,[...(back?[Vault.button('‹ Quêtes',back,'mini')]:[]),Vault.button('Utiliser les données locales',()=>received({seq:token}))]);
    body.append(el('p','vnote','Recherche des ressources à prévoir sur Dofus pour les Noobs…'));
    pending={seq:token,path:g.path,render};
    send('requirements',g.path,{seq:token});
    setTimeout(()=>received({seq:token}),10500);
  }
  function received(msg){
    if(!pending||msg.seq!==pending.seq||!$('errandBox').open) return;
    const {render,path}=pending;pending=null;
    const more=msg.section?parse(msg.section,objects):[];
    if(msg.section) cache.set(path,more);
    render(more,msg.section?'Objectifs et rubrique « À prévoir » du guide.':'Guide indisponible · seuls les objectifs locaux sont proposés.');
  }
  return {init,wrap,related,cart,received,parse,combine,append,index};
})();
if(typeof module==='object') module.exports=Errands;
