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
test('Déplacer sans perte, bloquer un découvert, dédupliquer les scans et refuser les fractions',()=>{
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
  A.applyStock(q,Array(2).fill({place:'bank',item:4,n:2}));
  assert.equal(q.bank[4],2);
});
test('Deux emplacements, pages répétées et icônes ambiguës traitées séparément',()=>{
  const p=A.remember(A.blank(),'Un'),seen=new Map(),gear=item=>item===5;
  const page=[{item:4,place:'bank',n:17},{item:4,place:'bag',n:20},
    {item:5,place:'bag',n:1},{item:5,place:'bag',n:1}].map(r=>({...r,confident:true}));
  A.observeStock(seen,page,gear);
  A.observeStock(seen,page,gear);
  A.observeStock(seen,[page[1],page[2]],gear);
  A.applyStock(p,[...seen.values()]);
  assert.equal(p.bag[5],2);
  assert.equal(p.bag[4],20);
  assert.equal(p.bank[4],17);
  assert.equal(A.stock({people:{p}},new Map(),{query:'4'})[0].total,37);
  const unclear=[{item:7,n:1,place:'bank',confident:false},{item:7,n:1,place:'bank',confident:false}];
  for(let i=0;i<2;i++) A.observeStock(seen,unclear,gear);
  assert.equal(seen.size,5);
  A.applyStock(p,[{item:4,n:2,place:'bank'}]);
  assert.equal(p.bank[4],2);
});
test('Une pile par emplacement malgré les changements de confiance, de quantité et de position',()=>{
  const seen=new Map(),p=A.remember(A.blank(),'Un');
  const pile={item:4,place:'bank',n:17,confident:true,countKnown:true,box:[20,30,50]};
  const read=(...rows)=>A.observeStock(seen,rows,()=>false);
  read({...pile,n:117,countKnown:false,confident:false});
  read(pile,{...pile,place:'bag',n:20});
  read({...pile,confident:false,box:[20,160,50]});
  assert.equal(seen.size,2);
  assert.equal(seen.get('bank/4').n,17);
  assert.equal(seen.get('bank/4').confident,true);
  read({...pile,n:7});
  assert.equal(seen.size,2);
  assert.equal(seen.get('bank/4').confident,false);
  assert.ok(seen.get('bank/4').conflict);
  read({...pile,n:47});
  assert.equal(seen.get('bank/4').n,17);
  A.applyStock(p,[...seen.values()]);
  assert.deepEqual([p.bank[4],p.bag[4]],[17,20]);
  assert.equal(JSON.stringify(p).includes('signature'),false);
});
test('Recoller les pages chevauchantes et retrouver une proposition après un aller-retour',()=>{
  const seen=new Map();
  function page(first,guess,scale=1){
    return Array.from({length:10},(_,i)=>{
      const slot=first+i,unclear=slot===2 || slot===5,item=unclear?guess:slot;
      return {item,place:'bank',n:slot,confident:!unclear,recognized:!unclear,
        options:unclear?[guess,100]:[slot],quality:guess===50 ? .23 : .15,
        signature:[slot*4,100,-slot*7],box:[(i%5)*56*scale,Math.floor(i/5)*56*scale,50*scale]};
    });
  }
  for(const rows of [page(1,50),page(6,50),page(6,50),page(1,51,1.25),page(1,50)]){
    A.observeStock(seen,rows,()=>false);
  }
  assert.equal(seen.size,15);
  assert.deepEqual([...seen.values()].map(r=>r.n),Array.from({length:15},(_,i)=>i+1));
  assert.deepEqual([...seen.values()].filter(r=>!r.confident).map(r=>r.item),[51,51]);
  const gear=new Map(),piece={place:'bag',item:7,n:1,confident:true,box:[0,0,50]};
  for(let i=0;i<5;i++) A.observeStock(gear,[piece,piece,{...piece,box:[56,0,50]}],()=>true);
  assert.equal(gear.get('bag/7').n,2);
});
test('Vider tous les stocks persiste pour tous les personnages sans effacer leur progression',()=>{
  const data=A.blank(),p=A.remember(data,'Un'),q=A.remember(data,'Deux');
  q.include=false;
  A.change(p,'bag',10,4);A.change(q,'worn',11,1);
  A.move(data,{person:A.id('Un'),place:'bag'},{person:A.id('Deux'),place:'bank'},10,2);
  A.capture(data,123,2);A.learn(p,[15],2);q.eggs.turquoise=1;
  let snapshot;
  A.transact(data,A.clearStocks,{setItem(k,v){snapshot=v;}});
  const stored=A.read(snapshot);
  assert.equal(A.stock(stored,new Map()).length,0);
  assert.equal(A.stock(data,new Map()).length,2);
  assert.deepEqual(stored.moves,data.moves);
  assert.deepEqual(stored.captures,data.captures);
  for(const [id,person] of Object.entries(stored.people)){
    assert.deepEqual(person,{...data.people[id],bag:{},bank:{},worn:{},dates:{}});
  }
});
test('Un décalage et les compteurs ne changent pas le nom proposé, une icône partagée reste à vérifier',()=>{
  const inventory=require('../app/inventory'),bag=require('../app/bag');
  const items=require('../app/equipment.json'),bytes=fs.readFileSync(require.resolve('../app/features.bin'));
  const db=inventory.database(items,bytes),item=db.byId.get(34577);
  const frame={width:60,height:60,data:new Uint8ClampedArray(60*60*4).fill(75)};
  for(let y=0;y<48;y++) for(let x=0;x<48;x++){
    const pos=item.idx*576+4*(12*Math.floor(y/4)+Math.floor(x/4)),a=db.colors[pos+3]/255;
    for(let c=0;c<3;c++) frame.data[4*((7+y)*60+5+x)+c]=a*db.colors[pos+c]+(1-a)*75;
  }
  for(let y=6;y<15;y++)for(const x of [8,9,16,17,45,46,47,48,49,50,51,52]){
    const p=4*(y*60+x);
    frame.data.fill(255,p,p+3);
  }
  const cell=inventory.sample(frame,30,30,60);
  const signature=bag.prepare(cell,17);
  assert.equal(signature.length,108);
  const reading=bag.identify(db,cell,true);
  assert.equal(reading.item,item.id);
  assert.ok(reading.confident);
  const duplicate=inventory.database([...items,[999999,'Autre nom',item.kind,1,item.icon,item.idx]],bytes);
  const shared=bag.identify(duplicate,cell,true);
  assert.equal(shared.confident,false);
  assert.ok(shared.options.includes(999999));
});
test('Banque et sac sans en-têtes lisibles, avec défilement et infobulle',()=>{
  const width=850,height=720,frame={width,height,data:Buffer.alloc(width*height*4,65)};
  function fill(x,y,w,h,v){
    for(let j=Math.max(0,y);j<Math.min(height,y+h);j++)
      frame.data.fill(v,4*(width*j+x),4*(width*j+x+w));
  }
  function panel(x,y){
    for(let i=0;i<45;i++){
      const l=x+i%5*68,t=y+Math.floor(i/5)*68;
      fill(l,t,60,60,190);
      fill(l+1,t+1,58,58,116);
    }
  }
  const visible=boxes=>boxes.filter(box=>scan.complete(frame,box)).length;
  panel(44,35);
  assert.equal(scan.bank(frame),null,'ne pas confondre un sac seul avec la banque');
  panel(468,54);
  let grid=scan.bank(frame);
  assert.equal(visible(grid.bank),45);assert.equal(visible(grid.bag),45);
  assert.ok(grid.bank[0][0]<grid.bag[0][0]);
  fill(305,11,100,162,30);
  grid=scan.bank(frame);
  assert.equal(visible(grid.bank),43);assert.equal(visible(grid.bag),45);
  frame.data.fill(48);
  panel(44,-25);panel(468,12);
  grid=scan.bank(frame);
  assert.equal(visible(grid.bank),40);assert.equal(visible(grid.bag),45);
});
test('Banque sombre partiellement remplie, sac plein et encart de prix sur des cases vides',()=>{
  const width=840,height=610,frame={width,height,data:new Uint8ClampedArray(4*width*height)};
  function fill(x,y,w,h,level,blue=16){
    for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++){
      const p=4*(j*width+i);
      frame.data[p]=frame.data[p+1]=level;frame.data[p+2]=level+blue;
    }
  }
  function panel(x,n){
    fill(x-15,5,330,580,21);
    for(const l of [x,x+146]) fill(l,20,138,20,77,28);
    for(let i=0;i<45;i++){
      const l=x+2+i%5*54,t=56+Math.floor(i/5)*54;
      fill(l,t,48,48,i<n?66:23);
      fill(l+1,t+1,46,46,i<n?45:14);
    }
  }
  panel(460,45);
  assert.equal(scan.bank(frame),null);
  for(const n of [0,1,4,8,22,45]){
    panel(45,n);
    if(n<44){
      fill(238,515,84,29,7,2);
      fill(244,521,36,4,240,0);
    }
    const grid=scan.bank(frame);
    assert.equal(grid.bank.length,n);
    assert.equal(grid.bag.length,45);
  }
  fill(80,75,20,33,14,3);
  assert.equal(scan.bank(frame).bank.length,44);
});
test('Les chiffres clairs du thème sombre gardent leurs dizaines et centaines',()=>{
  const width=64,frame={width,height:64,data:Buffer.alloc(64*64*4,47)};
  const box=[32,32,61];
  assert.deepEqual(scan.darkQuantity(frame,box),{n:1,unsure:false});
  const one=['  ## ',' ### ','  ## ','  ## ','  ## ','  ## ','  ## ','  ## ','  ## ',' ####'];
  const three=['######','######','   ## ','  ##  ',' #### ','#   ##','    ##','    ##','#   ##',' #### '];
  for(const [i,glyph] of [one,one,three].entries()){
    for(const [row,line] of glyph.entries()) for(let j=0;j<line.length;j++){
      if(line[j]==='#'){
        const p=4*((11+row)*width+8+i*9+j);
        frame.data.fill(row%2?185:145,p,p+3);
      }
    }
  }
  assert.equal(scan.darkQuantity(frame,box).n,113);
});
test('Une case couverte par une infobulle sombre ou coupée sort du scan, ses voisines restent lisibles',()=>{
  const width=150,height=72,data=new Uint8ClampedArray(4*width*height),frame={data,width,height};
  const box=(x,y,w,h,v)=>{
    for(let i=y;i<y+h;i++) for(let j=x;j<x+w;j++) data.fill(v,4*(i*width+j),4*(i*width+j)+3);
  };
  box(0,0,width,height,52);
  for(const start of [6,76]){
    box(start,4,60,60,162);box(start+1,5,58,58,110);
  }
  assert.ok(scan.complete(frame,[36,34,60]));
  assert.ok(!scan.complete(frame,[36,25,60]));
  box(55,25,21,41,38);box(58,46,7,3,250);
  assert.ok(!scan.complete(frame,[36,34,60]));
  assert.ok(scan.complete(frame,[106,34,60]));
});
test('Les visuels, les Veilleurs et les captures de la moisson fonctionnent sur un ancien profil',()=>{
  const art=require('../app/relics.json'),archis=require('../app/archis.json');
  for(const {path} of eggs){
    if(path==='six-sur-six.html') continue;
    assert.ok(art[path].startsWith('data:image/png;base64,iVBOR'));
  }
  const rule=rules['dofus-des-veilleurs.html'];
  assert.equal(rule.steps.length,15);
  const old=A.blank();delete old.captures;
  const db=A.read(JSON.stringify(old));
  assert.deepEqual(db.captures,{});
  assert.equal(new Set(archis.map(row=>row[0])).size,306);
  assert.equal(archis.filter(row=>row[3]).length,286);
  for(const [,name,base,stage,zones] of archis) assert.ok(name&&base&&zones.length&&(!stage||stage>=4&&stage<=18));
  const id=archis[0][0];
  A.capture(db,id,3);assert.equal(A.read(JSON.stringify(db)).captures[id],3);
  for(const n of [-1,1.4,NaN]) assert.throws(()=>A.capture(db,id,n));
  A.capture(db,id,0);assert.deepEqual(db.captures,{});
});
test('Ressources et consommables : identifiants uniques et index des icônes valide',()=>{
  const rows=require('../app/supplies.json');
  const all=rows.concat(require('../app/equipment.json'));
  assert.equal(new Set(all.map(r=>r[0])).size,all.length);
  assert.ok(rows.some(r=>norm(r[1])==='tige de bambouto'));
  assert.equal(fs.statSync(require.resolve('../app/supplies.bin')).size,(Math.max(...rows.map(r=>r[5]))+1)*288);
});
