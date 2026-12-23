/* The storage schema belongs to the player, independently of application releases. */
(function(root){
  'use strict';
  const core=typeof module==='object'?require('./core.js'):root.Pocket;
  const key='DofusPocket.accounts.v1';
  const places={bag:'Sac',bank:'Banque',worn:'Équipé'};
  const blank=()=>({schema:1,revision:0,people:{},moves:[],captures:{}});
  function capture(data,item,n){
    if(!Number.isSafeInteger(+item)||+item<=0 || !Number.isInteger(n)||n<0||n>core.MAX)
      throw Error('Nombre de captures invalide.');
    if(n) data.captures[item]=n;
    else delete data.captures[item];
  }
  const id=name=>'p-'+name.trim().normalize('NFC').toLowerCase();
  function remember(data,name,breed=0){
    name=name.trim();
    if(!name || name.length>64) throw Error('Nom de personnage invalide.');
    const p=data.people[id(name)] ||= {name,breed,include:true,quests:{},eggs:{},bag:{},bank:{},worn:{},dates:{}};
    if(breed) p.breed=breed;
    return p;
  }
  function read(raw){
    if(raw==null) return blank();
    const data=JSON.parse(raw);
    if(data.schema!==1 || !Number.isSafeInteger(data.revision) || !Array.isArray(data.moves) ||
        !data.people || Array.isArray(data.people) || typeof data.people!=='object') throw Error('Format de sauvegarde inconnu.');
    data.captures ??= {};
    if(typeof data.captures!=='object' || Array.isArray(data.captures)) throw Error('Captures illisibles.');
    for(const [k,n] of Object.entries(data.captures)) capture(data,k,n);
    for(const [k,p] of Object.entries(data.people)){
      if(id(p.name)!==k || !p.dates || !p.quests || !p.eggs) throw Error('Personnage illisible.');
      for(const place in places) for(const [item,n] of Object.entries(p[place])){
        if(!Number.isInteger(+item) || !Number.isInteger(n) || n<=0 || n>core.MAX) throw Error('Stock illisible.');
      }
    }
    return data;
  }
  function transact(data,action,storage){
    const next=structuredClone(data);
    action(next);
    next.revision++;
    storage.setItem(key,JSON.stringify(next));
    return next;
  }

  function learn(p,ids,state){
    if(![1,2].includes(state)) throw Error('État de quête inconnu.');
    for(const q of ids) p.quests[q]=Math.max(p.quests[q]||0,state);
  }
  function progress(p,path,rule){
    const states=rule.steps.map(group=>Math.max(...group.map(q=>p.quests[q]||0)));
    const count=states.filter(s=>s===2).length;
    const complete=states.length>0 && count===states.length;
    const pending=complete && rule.extra.length>0;
    const state=p.eggs[path]??(complete&&!pending?2:states.some(Boolean)?1:0);
    return {state,count,total:states.length,pending:pending && state!==2};
  }
  function team(values){
    const started=values.filter(v=>v.state>0).length,done=values.filter(v=>v.state===2).length;
    return {done,started,tone:!started?'none':done===values.length?'done':started===values.length?'all':'some'};
  }

  function change(p,place,item,quantity,now=Date.now()){
    if(!Object.hasOwn(places,place) || !Number.isSafeInteger(+item) || +item<=0 ||
       !Number.isInteger(quantity) || quantity<0 || quantity>core.MAX) throw Error('Quantité ou emplacement invalide.');
    if(quantity) p[place][item]=quantity;
    else delete p[place][item];
    p.dates[place]=now;
  }
  function move(data,from,to,item,n,now=Date.now()){
    const a=data.people[from.person],b=data.people[to.person];
    if(!a || !b || ![from.place,to.place].every(v=>v==='bank'||v==='bag') || a===b && from.place===to.place)
      throw Error('Choisis une destination différente.');
    const have=a[from.place][item]||0,after=(b[to.place][item]||0)+n;
    if(!Number.isInteger(n) || n<1 || n>have || after>core.MAX) throw Error('Quantité impossible pour ce transfert.');
    change(a,from.place,item,have-n,now);
    change(b,to.place,item,after,now);
    data.moves.unshift({from,to,item,n,now});
    data.moves.length=Math.min(100,data.moves.length);
  }
  function stock(data,catalog,{person='',place='',kind='',query=''}={}){
    const rows=new Map(),tokens=core.norm(query).split(' ');
    for(const [k,p] of Object.entries(data.people)){
      if(person && person!==k) continue;
      for(const location in places){
        if(place && place!==location) continue;
        for(const [item,n] of Object.entries(p[location])){
          const entry=catalog.get(+item)||{id:+item,name:'Objet #'+item,kind:'unknown'};
          if(kind && kind!==entry.kind || !tokens.every(t=>core.norm(entry.name).includes(t))) continue;
          if(!rows.has(item)) rows.set(item,{...entry,total:0,locations:[]});
          const row=rows.get(item);
          row.total+=n;
          row.locations.push({person:k,name:p.name,place:location,n,when:p.dates[location]});
        }
      }
    }
    return Array.from(rows.values()).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  }
  // Count separate physical pieces of gear on one screen, but keep one
  // observation per resource stack and per container across overlapping pages.
  function observeStock(seen,rows,isGear){
    const page=new Map();
    for(const row of rows){
      let key=row.place+'/'+row.item;
      if(!row.confident){
        // Keep distinct visible slots when the same artwork has several
        // names. A guessed ID is not proof they are the same stack.
        const base=key+'/check/'+row.n;
        let index=1;
        while(page.has(base+'/'+index)) index++;
        key=base+'/'+index;
      }
      const old=page.get(key);
      if(old && (row.place==='worn'||isGear(row.item))) old.n+=row.n;
      else if(!old || row.n>old.n) page.set(key,{...row});
    }
    for(const [key,row] of page){
      const old=seen.get(key);
      if(!old || row.n>old.n) seen.set(key,row);
    }
  }
  // Snapshots replace the previous quantity. Never add it to a past scan.
  function applyStock(p,rows,replace=false){
    const totals=new Map();
    for(const {place,item,n} of rows){
      if(!Number.isInteger(n)||n<1) throw Error('Vérifie les quantités proposées.');
      const k=place+'/'+item;
      if(!totals.has(k) || totals.get(k).n<n) totals.set(k,{place,item,n});
    }
    if(replace) for(const place of new Set(rows.map(r=>r.place))) p[place]={};
    for(const {place,item,n} of totals.values()) change(p,place,item,n);
  }
  const api={key,places,blank,id,remember,read,transact,learn,progress,team,change,move,stock,observeStock,applyStock,capture};
  if(typeof module==='object') module.exports=api;
  else root.Accounts=api;
})(globalThis);
