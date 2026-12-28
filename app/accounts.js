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
    const value=n=>Number.isSafeInteger(n) && n>=0 && n<=2000000000;
    if(data.prices && Object.values(data.prices).some(n=>!value(n))) throw Error('Prix illisible.');
    if(data.activity && (!Array.isArray(data.activity)||data.activity.some(e=>
      !Array.isArray(e.applied)||!Array.isArray(e.issues)))) throw Error('Opération illisible.');
    if(typeof data.captures!=='object' || Array.isArray(data.captures)) throw Error('Captures illisibles.');
    for(const [k,n] of Object.entries(data.captures)) capture(data,k,n);
    for(const [k,p] of Object.entries(data.people)){
      if(p.money && Object.values(p.money).some(n=>!value(n))) throw Error('Solde illisible.');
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
  function clearStocks(data){
    // A movement made before a wipe must never restore an old stock.
    if(data.activity) for(const event of data.activity) event.closed=true;
    for(const p of Object.values(data.people)){
      for(const place in places){
        p[place]={};
        delete p.dates[place];
      }
    }
  }
  // Recent grids belong to the scan session, never to the saved profile.
  // Match a moving row by its neighbours, not its absolute screen position.
  const previousPages=new WeakMap();
  function sameArtwork(a,b){
    if(!a.signature || !b.signature) return false;
    if(a.item!==b.item && (a.recognized && b.recognized ||
       !a.options?.some(id=>b.options?.includes(id)))) return false;
    let diff=0,power=0;
    for(let i=0;i<a.signature.length;i++){
      const x=a.signature[i],y=b.signature[i];
      diff+=(x-y)**2;power+=x*x+y*y;
    }
    return power>0 && diff<.065*power;
  }
  function positions(rows){
    const cells=rows.filter(r=>r.box && r.signature);
    const left=Math.min(...cells.map(r=>r.box[0])),top=Math.min(...cells.map(r=>r.box[1]));
    return cells.map(row=>{
      const [x,y,size]=row.box,step=size/.89;
      return {row,col:Math.round((x-left)/step),line:Math.round((y-top)/step)};
    });
  }
  function overlap(before,after){
    const shifts=new Map();
    for(const cell of after) for(const old of before){
      if(cell.col!==old.col || !sameArtwork(cell.row,old.row)) continue;
      const delta=cell.line-old.line;
      if(!shifts.has(delta)) shifts.set(delta,[]);
      shifts.get(delta).push([cell,old]);
    }
    const [first,second]=[...shifts.values()].sort((a,b)=>b.length-a.length);
    if(!first || first.length<3 || first.length===second?.length) return;
    return first;
  }
  function align(pages,cells){
    // A row can be temporarily hidden by a tooltip or by scrolling back.
    const matches=pages.map(page=>overlap(page,cells)).filter(Boolean)
      .sort((a,b)=>b.length-a.length);
    for(const pairs of matches) for(const [cell,old] of pairs) cell.key??=old.key;
  }
  function rememberGrid(pages,cells){
    const grid=cells.map(({row:{signature,item,options,recognized},col,line,key})=>
      ({row:{signature,item,options,recognized},col,line,key}));
    const last=pages[0];
    if(last?.length===grid.length && grid.every((cell,i)=>cell.key===last[i].key &&
       cell.col===last[i].col && cell.line===last[i].line)) pages.shift();
    pages.unshift(grid);
    if(pages.length>12) pages.pop();
  }

  // Across frames, vote on the stack size, never sum the readings. A weak
  // reading of 1 often just means that the counter could not be read.
  function reconcileCount(a,b){
    const votes=a.votes||new Map();
    function vote(row){
      const v=votes.get(row.n)||{n:row.n,score:0,known:false};
      const known=row.countKnown!==false;
      v.score+=known?2:row.n>1?1:0;
      v.known||=known;
      votes.set(row.n,v);
    }
    if(!a.votes) vote(a);
    vote(b);
    const [winner,...others]=[...votes.values()].sort((x,y)=>y.score-x.score || y.n-x.n);
    // A cropped digit can turn a repeated 81 into a deceptively clear 8.
    const conflict=others.some(v=>v.known || v.score>=2 && String(v.n).startsWith(String(winner.n)));
    return {votes,n:winner.n,countKnown:winner.known,conflict};
  }
  function bestReading(a,b,stack=false){
    if(!a) return {...b};
    const best=a.confident!==b.confident?(a.confident?a:b):
      (b.quality??1)<(a.quality??1)?b:a;
    const count=(a.countKnown!==false)!==(b.countKnown!==false)?
      (a.countKnown===false?b:a):(a.n>=b.n?a:b);
    const options=[...new Set([...(best.options||[]),...(a.options||[]),...(b.options||[])])];
    const tally=stack?reconcileCount(a,b):{n:count.n,countKnown:count.countKnown};
    return {...best,options,...tally,
      confident:!!best.confident && !tally.conflict && tally.countKnown!==false};
  }
  function observeStock(seen,rows,isGear){
    if(!previousPages.has(seen)) previousPages.set(seen,new Map());
    const previous=previousPages.get(seen),page=new Map();
    for(const place of new Set(rows.map(r=>r.place))){
      const group=rows.filter(r=>r.place===place);
      const cells=positions(group);
      const pages=previous.get(place)||[];
      align(pages,cells);
      const links=new Map(cells.map(c=>[c.row,c]));
      // Reserve already aligned slots before assigning new ones. Two
      // co-visible unknown items can legitimately share a catalogue icon.
      group.sort((a,b)=>Number(!!links.get(b)?.key)-Number(!!links.get(a)?.key));
      const visited=new Set();
      for(const row of group){
        if(row.box){
          const slot=row.box.slice(0,2).join(',');
          if(visited.has(slot)) continue;
          visited.add(slot);
        }
        const cell=links.get(row),base=place+'/'+row.item;
        let key=cell?.key||base;
        let old=page.get(key);
        const known=r=>r.recognized??r.confident;
        if(old && !cell?.key && (!known(row)||!known(old))){
          let index=1;
          while(page.has(base+'/'+index)) index++;
          key=base+'/'+index;
          old=null;
        }
        if(cell) cell.key=key;
        const gear=place==='worn'||isGear(row.item);
        if(old && gear){
          page.set(key,{...bestReading(old,row),n:old.n+row.n,
            confident:old.confident && row.confident,countKnown:old.countKnown!==false && row.countKnown!==false});
        }else page.set(key,bestReading(old,row));
      }
      if(cells.length){
        rememberGrid(pages,cells);
        previous.set(place,pages);
      }
    }
    for(const [key,row] of page) seen.set(key,bestReading(seen.get(key),row,row.place!=='worn' && !isGear(row.item)));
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
  const api={key,places,blank,id,remember,read,transact,learn,progress,team,change,move,stock,clearStocks,observeStock,applyStock,capture};
  if(typeof module==='object') module.exports=api;
  else root.Accounts=api;
})(globalThis);
