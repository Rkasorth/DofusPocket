// Persistent values are integer kamas. Unknown prices and balances stay unknown.
(function(root){
  'use strict';
  const node=typeof module==='object',A=node?require('./accounts'):root.Accounts;
  const P=node?require('./core'):root.Pocket;
  function amount(n,max=2000000000){
    if(!Number.isSafeInteger(n)||n<0||n>max) throw Error('Montant hors limites.');
    return n;
  }
  function balance(p,place,n){
    if(!['bank','bag'].includes(place)) throw Error('Emplacement invalide.');
    p.money ||= {};
    if(n==null) delete p.money[place];
    else p.money[place]=amount(n);
  }
  function price(data,id,n){
    if(!Number.isInteger(+id)||+id<=0) throw Error('Objet inconnu.');
    data.prices ||= {};
    if(n==null) delete data.prices[id];
    else data.prices[id]=amount(n);
  }
  function wealth(data,catalog,person=''){
    const people={},items=A.stock(data,catalog,{person});
    const categories={gear:0n,resource:0n,consumable:0n,other:0n};
    let cash=0n,total=0n,known=0,unpriced=0;
    for(const [id,p] of Object.entries(data.people)){
      if(person && person!==id) continue;
      const row=people[id]={name:p.name,cash:0n,objects:0n,missing:0};
      for(const place of ['bag','bank']){
        const v=p.money?.[place];
        if(v==null) continue;
        row.cash+=BigInt(amount(v));known++;
      }
      cash+=row.cash;
    }
    for(const item of items){
      const unit=data.prices?.[item.id];
      if(unit==null){
        unpriced++;
        for(const loc of item.locations) people[loc.person].missing++;
        continue;
      }
      item.unit=amount(unit);item.value=BigInt(unit)*BigInt(item.total);
      total+=item.value;
      categories[Object.hasOwn(categories,item.kind)?item.kind:'other']+=item.value;
      for(const loc of item.locations) people[loc.person].objects+=BigInt(unit)*BigInt(loc.n);
    }
    return {people,items,categories,cash,known,total:total+cash,unpriced,objects:total};
  }
  function radar(data,catalog,entries,multiplier=1){
    const available=new Map(A.stock(data,catalog).map(row=>[row.id,row]));
    return entries.map(({item,name,n})=>{
      const row=available.get(item);
      const locations=(row?.locations||[]).filter(loc=>loc.place!=='worn');
      const have=locations.reduce((sum,l)=>sum+l.n,0),need=amount(n*multiplier,P.MAX);
      return {item,name:catalog.get(item)?.name||name,locations,have,need,missing:Math.max(0,need-have)};
    });
  }
  function unique(text,choices){
    const key=P.norm(text).replaceAll(' ','');
    if(!key) return;
    const all=choices.map(([id,name])=>[id,P.norm(name).replaceAll(' ','')]);
    let matches=all.filter(([,n])=>n===key);
    if(!matches.length && key.length>=7)
      matches=all.filter(([,n])=>n.length>=7 && P.distance(n,key,1)<=1);
    if(matches.length===1) return matches[0][0];
  }
  // Never interpret a nickname, an offer label, or an earlier gold line as a receipt.
  function decision(lines){
    const codes=lines.map(line=>P.norm(line).replaceAll(' ','')).map(t=>
      /^echangee[ft][ft]ectue$/.test(t)?'yes':/^(echangeannule|lechange[na]+pasabouti|echangeimpossible)$/.test(t)?'no':'');
    return {last:codes.filter(Boolean).at(-1),yes:codes.filter(c=>c==='yes').length,no:codes.filter(c=>c==='no').length};
  }
  function trades(){
    let pending=null;
    function clear(){pending=null;}
    function observe({offer,open,person,lines,now}){
      if(pending && now-pending.last>12000) clear();
      const proof=decision(lines);
      if(open){
        if(!offer || !offer.pair.includes(person)){clear();return;}
        const pair=offer.pair.slice().sort().join('/');
        if(pending?.pair!==pair) pending={pair,id:'trade-'+now,baseline:{}};
        // A temporary chat occlusion must not turn an old receipt into
        // a new one. Preserve the largest count seen while still open.
        const previous=pending.baseline[person];
        pending.baseline[person]={...proof,yes:Math.max(previous?.yes||0,proof.yes)};
        pending.offer=offer;pending.last=now;
        return;
      }
      const before=pending?.baseline[person];
      if(!before) return;
      if(proof.no>before.no || proof.last==='no' && before.last!=='no'){clear();return;}
      if(proof.last!=='yes'||proof.yes<=before.yes) return;
      const event={id:pending.id,type:'trade',...pending.offer};
      clear();return event;
    }
    return {clear,observe,get waiting(){return !!pending;}};
  }
  // Compute all deltas on the copy supplied by Accounts.transact. Applied
  // receipts, their undo guard and the stocks share one storage write.
  function record(data,event,now=Date.now()){
    const history=data.activity ||= [];
    if(!event.id || history.some(e=>e.id===event.id)) return false;
    const trade=event.type==='trade';
    const changes=new Map(),moves=[],issues=[...(event.issues||[])];
    const change=(who,item,n)=>{
      const p=data.people[who],key=who+'/'+item;
      if(!p || !Number.isInteger(item) || item<0) throw Error('Destinataire ou objet inconnu.');
      if(!changes.has(key)){
        const before=item?p.bag[item]||0:p.money?.bag;
        changes.set(key,{who,item,before,after:before??0});
      }
      changes.get(key).after+=n;
    };
    for(const {from,to,item,n} of event.rows){
      if(!amount(n,item?P.MAX:2000000000)) continue;
      if(trade){
        if(!data.people[from]||!data.people[to]||from===to) throw Error('Échange invalide.');
        const stock=item?data.people[from].bag[item]:data.people[from].money?.bag;
        if(!item && (stock==null || stock<n || data.people[to].money?.bag==null)){
          issues.push({from,to,item,n,reason:'Solde ou stock de départ insuffisant'});continue;
        }
        // A confirmed trade proves receipt even if the giver had never
        // scanned this stack. A partial snapshot must never go negative.
        if(item && (stock||0)<n)
          issues.push({from,to,item,n,applied:true,reason:'Reçu enregistré, stock de départ incomplet. Rescanne le sac source.'});
        change(from,item,-Math.min(stock||0,n));
        if(item) moves.push({from:{person:from,place:'bag'},to:{person:to,place:'bag'},item,n,now,event:event.id});
      }else if(!item && data.people[to]?.money?.bag==null){
        issues.push({to,item,n,reason:'Solde initial inconnu'});continue;
      }
      change(to,item,n);
    }
    const applied=Array.from(changes.values()).filter(c=>c.before!==c.after);
    for(const {who,item,after} of applied){
      if(item) A.change(data.people[who],'bag',item,after,now);
      else balance(data.people[who],'bag',after);
    }
    data.moves.unshift(...moves);data.moves.length=Math.min(data.moves.length,100);
    history.unshift({id:event.id,type:event.type,now,applied,issues});
    history.length=Math.min(100,history.length);
    return true;
  }
  function correct(data,eventId,index,item,n,now=Date.now()){
    const event=data.activity?.find(e=>e.id===eventId),row=event?.issues[index];
    if(!row || row.applied || row.resolved || event.undone || event.closed || !item || !n)
      throw Error('Cette ligne ne peut plus être corrigée.');
    const id=eventId+'-'+index;
    if(record(data,{id,type:event.type,rows:[{from:row.from,to:row.to,item,n}]},now)) row.resolved=true;
  }
  function undo(data,id){
    const event=data.activity?.find(e=>e.id===id);
    if(!event || event.undone || event.closed || !event.applied.length) throw Error('Opération indisponible.');
    for(const {who,item,after} of event.applied){
      const p=data.people[who];
      if(!p || (item?p.bag[item]||0:p.money?.bag)!==after)
        throw Error('Ce stock a changé depuis. Corrige-le directement dans la banque.');
    }
    for(const {who,item,before} of event.applied){
      if(item) A.change(data.people[who],'bag',item,before);
      else balance(data.people[who],'bag',before);
    }
    data.moves=data.moves.filter(m=>m.event!==id);
    event.undone=true;
  }
  const api={balance,price,wealth,radar,unique,decision,trades,record,correct,undo};
  if(node) module.exports=api;else root.Economy=api;
})(globalThis);
