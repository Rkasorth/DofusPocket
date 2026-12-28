'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../app/accounts'),E=require('../app/economy');
const recipes=require('../app/recipes.json');
const catalog=new Map([...require('../app/equipment.json'),...require('../app/supplies.json')].map(([id,name,kind])=>[id,{id,name,kind}]));
const from=A.id('Premier-Perso'),to=A.id('Second-Perso');
function initial(){
  const d=A.blank();
  A.remember(d,'Premier-Perso');A.remember(d,'Second-Perso');
  A.change(d.people[from],'bag',287,20);A.change(d.people[to],'bank',287,30);
  return d;
}
const offer={pair:[from,to],rows:[{from,to,item:287,n:3}]};
test('Patrimoine · prix absents, solde nul, filtre, persistance et très grandes valeurs',()=>{
  const d=initial(),p=d.people[from];
  E.balance(p,'bag',100);E.balance(p,'bank',0);A.change(p,'worn',44,1);
  assert.equal(E.wealth(d,catalog).unpriced,2);
  E.price(d,287,2000);
  const w=E.wealth(A.read(JSON.stringify(d)),catalog);
  assert.equal(w.known,2);assert.equal(w.total,100100n);assert.equal(w.unpriced,1);
  assert.equal(E.wealth(d,catalog,to).total,60000n);
  E.price(d,287,2000000000);A.change(p,'bag',287,999999999);
  assert.equal(E.wealth(d,catalog).total,2000000058000000100n);
  assert.throws(()=>E.balance(p,'bag',-1));
  assert.throws(()=>E.price(d,287,0.7));
});
test('Radar · chaque recette a des ingrédients référencés, les besoins excluent les objets portés',()=>{
  assert.equal(recipes.length,4768);
  for(const [,name,ingredients] of recipes){
    assert.ok(name && ingredients.length);
    for(const [id,n] of ingredients) assert.ok(catalog.has(id) && n>0);
  }
  assert.equal(E.unique('Bouclier Bontarien',recipes),19259);
  const d=initial();A.change(d.people[from],'worn',287,3);
  const [r]=E.radar(d,catalog,[{item:287,n:30}],2);
  assert.deepEqual([r.need,r.have,r.missing,r.locations.length],[60,50,10,2]);
  assert.equal(E.unique('Perso-Abcd',[['a','Perso-Abce'],['b','Perso-Abcf']]),undefined);
});
test('Échange · le vert, une ancienne ligne, un refus et une confirmation étrangère ne déclenchent rien',()=>{
  const t=E.trades(),old=['Échange effectué'];
  const step=(open,lines,person=from,now=100)=>t.observe({person,now,open,offer,lines});
  assert.equal(step(true,old),undefined);
  assert.equal(step(false,old),undefined);
  assert.equal(step(false,[...old,...old],to),undefined);
  assert.equal(step(false,[...old,'Échange annulé']),undefined);
  assert.equal(step(false,[...old,...old]),undefined);
  step(true,[]);
  assert.equal(step(false,['Joueur : Échange effectué']),undefined);
  assert.equal(step(false,old,from,12500),undefined);
  step(true,old);
  assert.deepEqual(step(false,[...old,'Echange ettectue']).rows,offer.rows);
  assert.equal(step(false,[...old,...old]),undefined);
});
test('Échange · dernière proposition entre les deux écrans, aller-retour et dédoublonnage après restauration',()=>{
  const t=E.trades(),d=initial();
  t.observe({open:true,lines:[],person:from,offer,now:100});
  t.observe({open:true,lines:[],person:to,offer:{...offer,pair:[to,from],rows:[{from,to,item:287,n:4}]},now:200});
  const result=t.observe({open:false,person:to,lines:['Échange effectué'],now:300});
  assert.ok(E.record(d,result));assert.equal(d.people[from].bag[287],16);
  assert.equal(d.people[to].bag[287],4);assert.equal(d.people[to].bank[287],30);
  const restored=A.read(JSON.stringify(d));
  assert.equal(E.record(restored,result),false);
  assert.equal(restored.moves.length,1);
  E.undo(restored,result.id);
  assert.equal(restored.people[from].bag[287],20);
  assert.equal(restored.people[to].bag[287],undefined);
  assert.equal(E.record(restored,result),false);
  assert.throws(()=>E.undo(restored,result.id));
});
test('Butin · deux comptes, une seule attribution et correction d’une icône douteuse',()=>{
  const d=initial();
  E.balance(d.people[from],'bag',32);
  const event={id:'loot-100',type:'loot',rows:[{to:from,item:287,n:1},{to,item:287,n:1},{to:from,item:0,n:10}],
    issues:[{to,item:289,n:1}]};
  assert.ok(E.record(d,event));assert.equal(E.record(d,event),false);
  assert.equal(d.people[from].bag[287],21);assert.equal(d.people[to].bag[287],1);
  assert.equal(d.people[from].money.bag,42);
  assert.equal(d.people[to].bag[289],undefined);
  E.correct(d,event.id,0,289,3);
  assert.equal(d.people[to].bag[289],3);
  assert.throws(()=>E.correct(d,event.id,0,289,3));
  A.change(d.people[from],'bag',287,28);
  assert.throws(()=>E.undo(d,event.id));
  assert.equal(d.people[to].bag[287],1);
  A.clearStocks(d);assert.throws(()=>E.undo(d,event.id));
});
test('Échange · un sac incomplet ne devient pas négatif, les stocks ne changent pas sur échec du stockage',()=>{
  const d=initial(),event={id:'trade-1',type:'trade',rows:[{from,to,item:287,n:24}]};
  assert.throws(()=>A.transact(d,next=>E.record(next,event),{setItem(){throw Error('Plein');}}));
  assert.equal(d.people[from].bag[287],20);
  E.record(d,event);assert.equal(d.people[from].bag[287],undefined);assert.equal(d.people[to].bag[287],24);
  assert.ok(d.activity[0].issues[0].applied);
});
