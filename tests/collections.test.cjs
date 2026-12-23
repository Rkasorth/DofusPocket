const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../app/accounts');
const scan=require('../app/collection-scan');
const {eggs}=require('../app/adventure');
const {rules,quests}=require('../app/journal.json');
const fs=require('node:fs');
const {norm}=require('../app/core');

test('Dofus : références, variantes et étapes à confirmer',()=>{
  const p=A.remember(A.blank(),'Mon-Perso');
  for(const {path} of eggs){
    assert.ok(rules[path]);
    for(const group of rules[path].steps) for(const q of group) assert.ok(quests[q]);
  }
  const check=path=>A.progress(p,path,rules[path]);
  const turquoise=eggs.find(e=>e.name==='Dofus Turquoise').path;
  const ids=rules[turquoise].steps.map(g=>g[0]);
  assert.equal(ids.length,10);
  assert.equal(check(turquoise).state,0);
  A.learn(p,ids.slice(0,1),1);
  assert.equal(check(turquoise).state,1);
  A.learn(p,ids,2);A.learn(p,ids,1);
  assert.equal(check(turquoise).state,2);
  assert.equal(check(turquoise).count,10);
  const silver=eggs.find(e=>e.name==='Dofus Argenté').path;
  assert.ok(rules[silver].steps.some(g=>g.length>1));
  A.learn(p,rules[silver].steps.map(g=>g.at(-1)),2);
  assert.equal(check(silver).pending,true);
  assert.equal(check(silver).state,1);
  p.eggs[silver]=2;
  assert.equal(check(silver).state,2);
  assert.equal(check('dofus-kaliptus.html').state,0);
  const tone=(...states)=>A.team(states.map(state=>({state}))).tone;
  assert.deepEqual([tone(),tone(0,0),tone(1,0),tone(2,0),tone(1,2),tone(2,2)],['none','none','some','some','all','done']);
});
test('Lecture du journal : la couleur et le texte doivent désigner le même onglet',()=>{
  const w=550,h=500,data=new Uint8ClampedArray(w*h*4),frame={data,width:w,height:h};
  const lime=[244,253,60],white=[250,250,250];
  const box=(x,y,b,l,color)=>{
    for(let i=y;i<y+l;i++) for(let j=x;j<x+b;j++) data.set(color,4*(i*w+j));
  };
  for(let current=0;current<3;current++){
    box(86,88,378,2,white);
    box(86+current*126,88,126,2,lime);
    for(let j=0;j<3;j++) box(104+j*126,69,76,7,current===j?lime:white);
    box(457,237,28,10,lime);
    assert.equal(scan.journal(frame,true).length,Number(current===1));
    assert.equal(scan.journal(frame,false).length,Number(current===0));
  }
  assert.deepEqual(scan.questMatches({1:'Quête double',2:'Quête double'},'Quete double'),[]);
  assert.deepEqual(scan.questMatches(quests,'Le tour du monde\nLe tour du monde\nHors sujet\nUn sage parmi les sages'),[2005,2193]);
});
test('Stock global, recherches et changement de jour, de fenêtre et de version',()=>{
  const data=A.blank(),p=A.remember(data,'Un-Pseudo',7),b=A.remember(data,'Deux');
  const catalog=new Map([[23,{name:'Tête de mort',kind:'resource'}],[24,{name:'Arc',kind:'gear'}]]);
  const rows=[{item:23,place:'bank',n:105},{item:23,place:'bag',n:2}];
  A.applyStock(p,rows);A.applyStock(p,rows);
  A.change(b,'bag',23,11);A.change(b,'worn',24,1);
  b.include=false;
  let snapshot;
  A.transact(data,next=>A.remember(next,'UN-PSEUDO',9),{setItem(key,value){assert.equal(key,'DofusPocket.accounts.v1');snapshot=value;}});
  const stored=A.read(snapshot);
  assert.equal(Object.keys(stored.people).length,2);
  const found=A.stock(stored,catalog,{query:'mort tete'});
  assert.equal(found[0].total,118);
  assert.equal(found[0].locations.length,3);
  assert.equal(A.stock(stored,catalog,{place:'bank'})[0].total,105);
  assert.equal(A.stock(stored,catalog,{person:A.id('Deux'),kind:'gear'})[0].name,'Arc');
  A.applyStock(p,[{place:'bank',item:24,n:1}],true);
  assert.deepEqual(p.bank,{24:1});assert.deepEqual(p.bag,{23:2});
  assert.throws(()=>A.read('{"schema":2}'));
  assert.throws(()=>A.transact(data,next=>{next.people={};},{setItem(){throw Error('disk');}}));
  assert.ok(data.people[A.id('Deux')]);
});
test('Déplacer sans perte, bloquer découvert, doublon et quantité fractionnaire',()=>{
  const data=A.blank(),p=A.remember(data,'A'),q=A.remember(data,'B');
  A.change(p,'bag',4,20);A.change(q,'bank',4,6);
  const from={person:A.id('A'),place:'bag'},to={person:A.id('B'),place:'bank'};
  for(const bad of [0,-1,1.2,21,NaN])assert.throws(()=>A.move(data,from,to,4,bad));
  assert.throws(()=>A.move(data,from,from,4,1));
  assert.equal(data.moves.length,0);
  A.move(data,from,to,4,7);
  assert.equal(data.moves.length,1);
  assert.equal(p.bag[4],13);assert.equal(q.bank[4],13);
  A.move(data,from,{...from,place:'bank'},4,13);
  assert.equal(p.bag[4],undefined);assert.equal(p.bank[4],13);
  assert.throws(()=>A.applyStock(q,Array(2).fill({place:'bank',item:4,n:2})));
});
test('Ressources et consommables : identifiants uniques et index des icônes valide',()=>{
  const rows=require('../app/supplies.json');
  const all=rows.concat(require('../app/equipment.json'));
  assert.equal(new Set(all.map(r=>r[0])).size,all.length);
  assert.ok(rows.some(r=>norm(r[1])==='tige de bambouto'));
  assert.equal(fs.statSync(require.resolve('../app/supplies.bin')).size,(Math.max(...rows.map(r=>r[5]))+1)*288);
});
