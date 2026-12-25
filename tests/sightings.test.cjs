const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../app/sightings.js');
const C=require('../app/core.js');
const rows=require('../app/archis.json').map(([,name])=>({name,key:C.norm(name).replaceAll(' ','')}));
const guides=C.catalogue(require('../app/guides.json')).filter(g=>g.kind==='d');

test('144 fiches sur la ligne de zone avec accents, salle accolée et noms composés',()=>{
  assert.equal(guides.length,144);
  for(const g of guides){
    for(const text of [C.norm(g.name)+' - Salle2',g.name+' — Salle 3\n-6, -2 • Niveau 90',g.name.replace(' (Aventure)',' (Mode Aventure)')]){
      assert.equal(C.match(guides,text,'d')[0],g,text);
    }
  }
  for(const text of ['Île d’Otomaï (Canopée du Kimbo) - Salle 1','Canopée du Kimb0 - SalIe2','La Canopée du Kimbo'])
    assert.equal(C.match(guides,text,'d')[0]?.name,'Canopée du Kimbo');
  for(const text of ['Île de Moon','Niveau 90','Enutrosor (Creuset des Fortunés)','Salle 2','Zone inconnue (Niveau 95)'])
    assert.equal(C.match(guides,text,'d').length,0,text);
});
test('les 306 noms entiers sont reconnus, les monstres ordinaires sont ignorés',()=>{
  for(const row of rows) assert.equal(A.identify(rows,row.name+' (36)'),row.name);
  const ordinary='Niveau 151\n87 299 XP\nBwork Mage (44)\nBwork Archer (37)\nGobet (34)';
  assert.equal(A.identify(rows,ordinary),'');
  assert.equal(A.identify(rows,ordinary+'\nChevaustine le Reconstmit (36)'),'Chevaustine le Reconstruit');
});
test('les signes des coordonnées sont conservés, les niveaux et les nombres isolés sont exclus',()=>{
  for(const s of ['[-6,-2]','-6, - 2 » Niveau 90','−6, –2 • Niveau 90']) assert.equal(A.coords(s),'[-6, -2]');
  assert.equal(A.coords('Zone [0, 15]'),'[0, 15]');
  for(const s of ['Niveau 86','-6','87 299 XP','[-355,-200]','Gobet (34)']) assert.equal(A.coords(s),'');
});
test('une alerte par carte, partagée entre comptes et enrichie sans prolonger les 30 minutes',()=>{
  const t=1000000;
  const first=A.add([],{name:'',map:'[-6, -2]',game:'a'},t);
  const named=A.add(first.list,{name:'Chevaustine le Reconstruit',map:'[-6, -2]',game:'b'},t+1440);
  assert.equal(first.fresh,true);assert.equal(named.fresh,false);assert.equal(named.list.length,1);
  assert.equal(named.list[0].name,'Chevaustine le Reconstruit');assert.equal(named.list[0].at,t);
  const next=A.add(named.list,{name:'',map:'[-6, -1]',game:'b'},t+5000);
  assert.equal(next.fresh,true);
  const saved=JSON.parse(JSON.stringify(next.list));
  assert.equal(A.recent(saved,t+1799999).length,2);
  assert.equal(A.recent(saved,t+1800000).length,1);
  assert.deepEqual(A.recent(saved,t+1805000),[]);
});
