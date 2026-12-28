const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../app/hover-reader');
const A=require('../app/accounts');
const supplies=require('../app/supplies.json');
const catalog=new Map(supplies.map(([id,name,kind])=>[id,{id,name,kind}]));
const rose=6903;
const slot=(i,place='bank',line=0)=>({item:rose,place,n:3,options:[rose],recognized:true,
  box:[100+i%5*68,100+line*68,61],signature:[i*16,210-i*17,20,30,90,100]});

test('Le titre est indépendant du niveau, du poids, du prix et du lot',()=>{
  const raw='Plume de Piou Rose\nNiveau 14 • Plume\nPOIDS 1 - LOT 3\nPRIX MOYEN 14\nLOT 42';
  assert.deepEqual(H.match(catalog,raw),{id:rose,exact:true});
  assert.equal(H.match(catalog,'Plume de\nPiou Rose\nNiveau 14').id,rose);
  assert.equal(H.match(catalog,'Plume de Pïou R0se',[rose]),null);
  assert.equal(H.match(catalog,'Plume de Pïou R0se'),null);
  assert.equal(H.match(catalog,'Niveau 14 • Plume\nPrix moyen 3'),null);
  const dup=new Map([[1,{id:1,name:'Œil'}],[2,{id:2,name:'Oeil'}]]);
  assert.equal(H.match(dup,'Œil'),null);
});

test('Une case sans titre fiable est exclue. Un chiffre ou une icône en conflit exige une validation',()=>{
  const count={known:true,n:3},item=slot(1),result={id:rose,exact:true};
  assert.equal(H.resolve(item,result,count).confident,true);
  assert.equal(H.resolve(item,{...result,id:100},count).confident,false);
  assert.equal(H.resolve(item,result,{...count,known:false}).confident,false);
  assert.equal(H.resolve(item,result,count,true),null);
  assert.equal(H.resolve(item,null,count),null);
  assert.equal(H.resolve(item,{id:rose,exact:false},count),null);
  assert.equal(H.match(catalog,'Plume de Piou Rose\nObjet différent\nNiveau 12'),null);
  const row=H.resolve({...item,item:null,recognized:false,options:[]},result,count);
  assert.equal(row.confident,true);
  assert.equal(row.item,rose);
});

test('Défilement partiel, cases coupées et détection du bas de chaque grille',()=>{
  const page=Array.from({length:15},(_,i)=>slot(i,'bank',Math.floor(i/5)));
  assert.equal(H.overlap([],page).queue.length,15);
  assert.equal(H.overlap(page,page).stationary,true);
  const next=Array.from({length:15},(_,i)=>slot(i+5,'bank',Math.floor(i/5)));
  next.splice(1,1);
  assert.deepEqual(H.overlap(page,next).queue,next.slice(-5));
  const shifted=page.map(r=>({...r,box:[r.box[0],r.box[1]-7,61]}));
  assert.equal(H.overlap(page,shifted).stationary,false);
  assert.equal(H.overlap(page,shifted).queue.length,0);
  assert.equal(H.overlap(page,page.map(r=>({...r,place:'bag'}))).matched,0);
  assert.equal(H.overlap(page,page.map(r=>({...r,signature:[0,0,0,0,0,0]}))).matched,0);
});

test('Relectures de piles sur deux panneaux puis enregistrement sans addition abusive',()=>{
  const seen=new Map(),p=A.remember(A.blank(),'Test');
  const resolve=r=>H.resolve(r,{id:rose,exact:true},{known:true,n:r.n});
  const bank=resolve(slot(1)),bag=resolve({...slot(2,'bag'),n:7});
  for(const page of [[bank],[bank],[bag],[bag]]) A.observeStock(seen,page,()=>false);
  assert.equal(seen.size,2);
  A.applyStock(p,[...seen.values()]);
  assert.equal(p.bank[rose],3);
  assert.equal(p.bag[rose],7);
});

test('Barre indépendante des objets, du fond de carte clair et des bords coupés',()=>{
  const {scrollTrack}=require('../app/collection-scan');
  const width=470,height=775,data=new Uint8ClampedArray(width*height*4);
  const panel={cx:100,cy:90,pitch:68};
  const read=(start,len)=>{
    data.fill(68);
    for(let y=0;y<height;y++){
      const paint=(x,w)=>data.fill(246,4*(x+width*y),4*(x+w+width*y));
      paint(439,30);
      if(y>=start && y<start+len) paint(426,7);
    }
    return scrollTrack({width,height,data},panel).thumb;
  };
  assert.equal(read(0,0),null);
  assert.equal(read(90,5),null);
  assert.equal(read(59,25).top,true);
  assert.equal(read(165,75).top,false);
  assert.equal(read(165,75).bottom,false);
  assert.equal(read(640,25).bottom,true);
});

test('Deux crans perdus en milieu de liste, puis une nouvelle rangée et le bas',()=>{
  const page=Array.from({length:15},(_,i)=>slot(i,'bank',Math.floor(i/5)));
  const last=Array.from({length:15},(_,i)=>slot(i+5,'bank',Math.floor(i/5)));
  const scan=H.traversal();
  const top={top:true,bottom:false,offset:0},end={top:false,bottom:true,offset:9};
  for(let i=0;i<2;i++) assert.ok(scan.observe(page,top).up);
  assert.deepEqual(scan.observe(page,top).queue,page);
  for(let i=1;i<=2;i++){
    const tick=scan.observe(page,top);
    assert.deepEqual(tick.queue,[]);
    assert.equal(tick.retry,i);
  }
  assert.deepEqual(scan.observe(last,end).queue,last.slice(-5));
  assert.equal(scan.observe(last,end).retry,1);
  assert.deepEqual(scan.observe(last,end),{done:true,warning:''});
});

test('La molette bloquée en milieu de liste ne valide pas une lecture complète',()=>{
  const scan=H.traversal(),rows=[slot(1)];
  const thumb={top:false,bottom:false,offset:12};
  for(let i=0;i<5;i++) assert.ok(scan.observe(rows,thumb).up);
  const partial=scan.observe(rows,thumb);
  assert.match(partial.warning,/Haut/);
  assert.deepEqual(partial.queue,rows);
  for(let i=0;i<4;i++) assert.deepEqual(scan.observe(rows,thumb).queue,[]);
  const result=scan.observe(rows,thumb);
  assert.ok(result.done);
  assert.match(result.warning,/bloqué/);
});

test('Une longue banque sans barre peut dépasser 300 crans sans épuiser le sac',()=>{
  for(const place of ['bank','bag']){
    const scan=H.traversal();
    const row=i=>({...slot(0,place),signature:[Number(i%2===0),Number(i%2!==0)]});
    for(let i=0;i<3;i++) assert.ok(scan.observe([row(0)]).up);
    for(let i=0;i<=350;i++) assert.equal(scan.observe([row(i)]).queue.length,1);
    for(let i=0;i<2;i++) assert.deepEqual(scan.observe([row(350)]).queue,[]);
    assert.equal(scan.observe([row(350)]).done,true);
  }
});

test('Une page entièrement nouvelle est inspectée au lieu de terminer la session',()=>{
  const scan=H.traversal(),page=Array.from({length:10},(_,i)=>slot(i,'bank',Math.floor(i/5)));
  for(let i=0;i<4;i++) scan.observe(page);
  const jump=page.map(r=>({...r,signature:[-100,-100,-100,-100,-100,-100]}));
  const result=scan.observe(jump);
  assert.deepEqual(result.queue,jump);
  assert.match(result.warning,/rangée commune/);
  assert.equal(H.traversal().observe([]).done,true);
});
