const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Gear=require('../app/gear.js');
const I=require('../app/inventory.js');
const Bag=require('../app/bag.js');
const Huz=require('../app/huz-data.js');
const rows=require('../app/huz.json');
const items=require('../app/equipment.json');
const db=Gear.index(items);
const visual=I.database(items,fs.readFileSync(require.resolve('../app/features.bin')));

test('toutes les fiches PvM ont un lien distinct et les bons emplacements',()=>{
  assert.ok(rows.length>=1158);
  const codes=new Set();
  for(const [level,breed,tags,budget,name,code,goal] of rows){
    assert.equal(goal.length,16);
    assert.ok(Huz.classes[breed] && tags.every(t=>Huz.elements[t]));
    assert.match(name,/PVM/i);
    assert.equal(budget>=0,level===200);
    assert.equal(Gear.link(Huz.address+code),Huz.address+code);
    codes.add(code);
    for(const [i,id] of goal.entries()) if(id) assert.equal(db.byId.get(id).kind,I.slots[i][0]);
  }
  assert.equal(codes.size,rows.length);
});
test('niveau obligatoire, budget seulement au niveau 200, filtres cumulables',()=>{
  assert.deepEqual(Huz.filter(rows,0,[],[],0,''),[]);
  assert.equal(new Set(rows.map(r=>r[0])).size,10);
  assert.equal(new Set(rows.map(r=>r[1])).size,20);
  assert.deepEqual(Huz.filter(rows,199,[],[],3,''),Huz.filter(rows,199,[],[],0,''));
  const panda=Huz.filter(rows,200,[12],['terre','tank'],3,'panda');
  assert.ok(panda.length && panda.every(r=>r[2].includes('tank')&&r[2].includes('terre')&&r[3]===3&&r[1]===12));
  for(let i=0;i<4;i++) assert.ok(Huz.filter(rows,200,[],[],i,'').length);
});
test('actualisation vérifiée avant remplacement du catalogue et homonyme Nomoon',()=>{
  const doc={name:'IOP 200 PVM EAU',link:Huz.address+'abc',mode:'pvm',classe:'iop',level:'200',tags:['eau'],
    budget:'low',items:{fa:{name:'Nomoon',image_url:'https://api.dofusdb.fr/img/items/18011.png'}}};
  const data={totalDocs:1,docs:[doc]};
  assert.equal(Huz.convert(data,db)[0][6][9],6716);
  assert.throws(()=>Huz.convert({...data,hasNextPage:true},db));
  for(const change of [{mode:'pvp'},{link:'https://example.org/'},{items:{fa:{name:'inconnu'}}}])
    assert.throws(()=>Huz.convert({...data,docs:[{...doc,...change}]},db));
});
test('le sac additionne les pages sans recompter et respecte les anneaux déjà équipés',()=>{
  const a=db.names.get('gelano').id,b=db.names.get('dofus ocre').id;
  const seen=new Map();
  Gear.rememberBag(seen,[a,b]);Gear.rememberBag(seen,[a]);
  assert.deepEqual([...Gear.inBag([a,a,b],new Set(),seen)],[0,2]);
  assert.deepEqual([...Gear.inBag([a,a,b],new Set([0]),seen)],[1,2]);
  Gear.rememberBag(seen,[a,a]);
  assert.deepEqual([...Gear.inBag([a,a,b],new Set(),seen)],[0,1,2]);
});
test('lecture de la grille du sac, absence de grille, icône vide ou partagée',()=>{
  const frame={width:920,height:790,data:new Uint8ClampedArray(920*790*4)},area={x:74,y:637,t:66.5};
  assert.equal(Bag.locate(frame,area),null);
  const paint=(x,y,w,h,v)=>{
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++) frame.data.set(typeof v==='number'?[v,v,v,255]:v,(j*920+i)*4);
  };
  for(let j=0;j<9;j++)for(let i=0;i<5;i++){
    const x=547+i*68,y=128+j*68;
    paint(x,y,61,61,162);paint(x+1,y+1,59,59,75);
  }
  const boxes=Bag.locate(frame,area);
  assert.equal(boxes.length,45);
  assert.deepEqual(Bag.scan(frame,area,visual),[]);
  const item=visual.byId.get(34577);
  for(let p=0;p<144;p++){
    const n=item.idx*576+4*p,a=visual.colors[n+3]/255;
    paint(554+(p%12)*4,135+Math.floor(p/12)*4,4,4,[0,1,2].map(c=>visual.colors[n+c]*a+75*(1-a)).concat(255));
  }
  assert.deepEqual(Bag.scan(frame,area,visual),[item.id]);
  const duplicate=I.database([...items,[999999,'Homonyme',item.kind,1,item.icon,item.idx]],fs.readFileSync(require.resolve('../app/features.bin')));
  assert.deepEqual(Bag.scan(frame,area,duplicate),[]);
});

test('achats avant lecture, équipement incomplet, doublons et objets en sac',()=>{
  const goal=Gear.fromNames(db,['Gelano','Gelano','Dofus Ocre','Dofus Pourpre']);
  const live=Gear.blank(),seen=new Map();
  const buy=()=>{
    const {matched}=Gear.compare(db,live,goal);
    return Gear.shoppingList(db,goal,matched,Gear.inBag(goal,matched,seen)).map(x=>[x.item.name,x.qty]);
  };
  assert.deepEqual(buy(),[['Gelano',2],['Dofus Ocre',1],['Dofus Pourpre',1]]);
  live[4]=goal[3];
  live[15]=goal[10];
  assert.deepEqual(buy(),[['Gelano',1],['Dofus Pourpre',1]]);
  Gear.rememberBag(seen,[goal[4],goal[11]]);
  assert.deepEqual(buy(),[]);
  seen.clear();
  assert.deepEqual(buy(),[['Gelano',1],['Dofus Pourpre',1]]);
});
