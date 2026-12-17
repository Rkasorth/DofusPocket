// Pure build operations shared with the UI and Node tests.
(function(root){
  'use strict';
  const {norm}=typeof module==='object'?require('./core.js'):root.Pocket;
  const {slots}=typeof module==='object'?require('./inventory.js'):root.Inventory;
  const blank=()=>Array(slots.length).fill(null);
  function index(rows) {
    const all=[], byId=new Map(), names=new Map(), icons=new Map(), groups={};
    for(const [id,name,kind,level,icon] of rows) {
      const key=norm(name),obj={id,name,kind,level,icon,key};
      byId.set(id,obj); all.push(obj);
      if(!names.has(key)) names.set(key,obj);
      if(!icons.has(icon)) icons.set(icon,obj);
      else if(icons.get(icon)?.name!==name) icons.set(icon,null);
      (groups[kind] ||= []).push(obj);
    }
    return {byId,names,icons,all,groups};
  }
  function link(value) {
    try {
      let text=value.trim();
      if(!text.includes('://')) text='https://'+text;
      const url=new URL(text);
      if(url.protocol!=='https:' || url.username || url.password || url.port || text.length>1100) return null;
      const ok=url.hostname==='d-bk.net' ? /^\/(?:[a-z]{2}\/)?d\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname) :
        ['www.dofusbook.net','dofusbook.net'].includes(url.hostname) &&
        /^\/(?:desktop\/|mobile\/)?[a-z]{2}\/(?:equipements?|equipment|equipamiento)\/\d+(?:-[^/]*)?(?:\/[^/]*)*$/.test(url.pathname);
      if(!ok) return null;
      url.hash=''; url.search='';
      return url.href;
    } catch {return null;}
  }
  function resolve(db,line) {
    const key=norm(line).replace(/^(?:\d+ x |niv(?:eau)? \d+ )/,'').replace(/ niv(?:eau)? \d+$/,'');
    return db.names.get(key) || db.names.get(key.replace(/^(?:coiffe|bottes|ceinture|arme|cape|amulette|anneau|bouclier|familier|monture|dofus|trophee) (?:[1-6] )?/,''));
  }
  function fromPage(db,rows) {
    const out=blank();
    for(const row of rows) {
      const item=resolve(db,row.name) || db.icons.get(row.icon);
      if(!item) continue;
      const i=slots.findIndex(([kind],i)=>kind===item.kind && out[i]===null);
      if(i>=0) out[i]=item.id;
    }
    return out;
  }
  function fromNames(db,lines) {
    return fromPage(db,lines.map(name=>({name})));
  }
  // Ring and trophy positions are exchangeable. Match equal names first,
  // once each, so swapping two slots never creates a shopping suggestion.
  function compare(db,live,goal) {
    const used=new Set(),matched=new Set(),pending=[],changes=[],unknown=[];
    const want=goal.map(id=>db.byId.get(id)), have=live.map(id=>db.byId.get(id));
    want.forEach((item,i)=>{
      if(!item) return;
      const j=have.findIndex((x,j)=>!used.has(j)&&x?.kind===item.kind && x.key===item.key);
      if(j<0) pending.push(i);
      else {used.add(j);matched.add(i);}
    });
    for(const i of pending) {
      const rest=slots.map((_,k)=>k).filter(k=>!used.has(k)&&slots[k][0]===want[i].kind);
      const j=rest.find(k=>live[k]!=null) ?? rest[0];
      used.add(j);
      const row={slot:j,from:have[j],to:want[i],targetIndex:i};
      if(live[j]==null) unknown.push(row);
      else changes.push(row);
    }
    return {used,matched,changes,unknown};
  }
  // Consecutive pages can overlap. Count at most the largest simultaneous
  // number of identical icons and never spend one item on two target slots.
  function rememberBag(seen,items){
    const page=new Map();
    for(const id of items) page.set(id,(page.get(id)||0)+1);
    for(const [id,n] of page) seen.set(id,Math.max(n,seen.get(id)||0));
  }
  function inBag(goal,matched,seen){
    const counts=new Map(seen),held=new Set();
    goal.forEach((id,i)=>{
      if(!id || matched.has(i) || !counts.get(id)) return;
      held.add(i);counts.set(id,counts.get(id)-1);
    });
    return held;
  }
  // A slot with no reading is still a shopping candidate. Subtract confirmed
  // copies per target slot before grouping duplicates for display.
  function shoppingList(db,goal,matched,held){
    const lines=new Map();
    goal.forEach((id,i)=>{
      const item=db.byId.get(id);
      if(!item || matched.has(i) || held.has(i)) return;
      if(!lines.has(id)) lines.set(id,{item,qty:0,slot:i});
      lines.get(id).qty++;
    });
    return [...lines.values()];
  }
  const api={blank,index,link,fromPage,fromNames,compare,rememberBag,inBag,shoppingList};
  if(typeof module==='object') module.exports=api; else root.Gear=api;
})(globalThis);
