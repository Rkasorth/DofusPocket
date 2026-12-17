const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const C=require('../app/core.js');
const A=require('../app/adventure.js');
const I=require('../app/inventory.js');
const Gear=require('../app/gear.js');
const rows=require('../app/equipment.json');
const guides=C.catalogue(require('../app/guides.json')).concat(A.eggs);
const places=new Set(require('../app/places.json').map(C.norm));
const db=Gear.index(rows);
const names=a=>a.map(i=>db.byId.get(i)?.name);
const get=str=>db.names.get(C.norm(str)).id;

test('la fiche fournit le lien sans deviner une sélection dans la grille',()=>{
  const page=A.detail("SUGGESTIONS\nGUIDE\nDofus Turquoise\nPrérequis\nMais où sont les Dofus ?\nÉtapes\nBleu turquoise");
  assert.equal(page.path,'quecirctes-du-dofus-turquoise.html');
  assert.equal(A.detail("Aventure / Guide\nSUGGESTIONS\n100 - 200\nDofus Turquoise\nDofus Ocre\nDofus Ébène"),null);
  assert.equal(A.detail("Dofus Turquoise"),null);
  for(const item of A.eggs) {
    assert.equal(A.detail(item.name,true)?.path,item.path,item.name);
    assert.equal(A.detail(item.name+'\nÉtapes\nDofus Cawotte')?.path,item.path,item.name);
    assert.ok(C.search(guides,C.norm(item.name)).includes(item));
    assert.match(item.path,/^[a-z0-9_-]+\.html$/);
  }
});
test('seule une nouvelle localisation certaine modifie le dernier donjon',()=>{
  const read=(old,text)=>A.dungeon(old,guides,text,places);
  const prev=read(null,'Cour du Bouftou Royal - Salle 2');
  assert.equal(prev.name,'Cour du Bouftou Royal');
  for(const text of ['', '  ', 'bruit illisible', '[1, -20]', 'Donjon inconnu\nAstrub', 'Salle 2']) assert.equal(read(prev,text),prev);
  assert.equal(read(prev,'CruPte de Kardorim').name,'Crypte de Kardorim');
  assert.equal(read(prev,"Astrub (Cité d'Astrub) [4,-19]"),null);
  assert.equal(read(prev,'[4, -19] Bonta'),null);
  assert.equal(read(prev,'Amakna (lieu à confirmer)'),prev);
});
test('le suivi et le journal conservent les liens jusqu’à une lecture concluante',()=>{
  const before=C.match(guides,"Naissance d'une vocation\nLe tour du monde",'q');
  const next=C.match(guides,"L'éternelle moisson",'q');
  assert.equal(before.length,2);
  assert.equal(next.length,1);
  let result=before;
  for(const raw of ['', '  ', '???', '', 'Objectifs', 'Aucune quête trouvée', 'Aucune quête en cours dans cette zone']) {
    result=A.quests(result,[],raw);
    assert.equal(result,before);
  }
  assert.equal(A.quests(result,next,''),next);
  assert.equal(A.quests(result,next,'Aucune quête suivie'),next);
  assert.deepEqual(A.quests(next,[],'Suivi de quêtes\nAucune quête suivie.'),[]);
  assert.deepEqual(A.quests(next,[],'','Vous n’avez aucune quête en cours !'),[]);
  assert.deepEqual(A.quests([],[],'',''),[]);
});
test('liens de partage longs et courts et rejet des domaines trompeurs',()=>{
  const link='https://www.dofusbook.net/desktop/fr/equipement/12345-db/objets';
  assert.equal(Gear.link(link+'?tracking=1#part'),link);
  assert.equal(Gear.link(' d-bk.net/fr/d/aB42 '),'https://d-bk.net/fr/d/aB42');
  for(const bad of ['file:///temp','https://dofusbook.net.evil.test/fr/equipement/1','https://d-bk.net@evil.test/fr/d/abc',
    'javascript:void(0)','https://d-bk.net:444/fr/d/abc','https://dofusbook.net/fr/login','https://evil.test@d-bk.net/fr/d/x']) {
    assert.equal(Gear.link(bad),null,bad);
  }
});
test('les cellules DofusBook sont réparties par type indépendamment de l’ordre du site',()=>{
  const icons=[1217,82513,9260,10344,11227,16166,6719,9047,17207,97067,151254,151072,151171,151096,151204,23001];
  const values=Gear.fromPage(db,icons.map(icon=>({icon,name:''})));
  assert.equal(values.filter(Boolean).length,16);
  values.forEach((id,i)=>assert.equal(db.byId.get(id).kind,I.slots[i][0]));
  assert.equal(names(values)[4],'Gelano');
  assert.equal(names(values)[15],'Dofus Pourpre');
  const parsed=Gear.fromNames(db,['1 x Gelano.','Dofus emeraude', 'Bottes du Meulou - Niv. 131', 'Anneau 2 : Alliance Aerdala','zzz']);
  assert.deepEqual(names(parsed).filter(Boolean),['Gelano','Alliance Aerdala','Bottes du Meulou','Dofus Émeraude']);
});
test('anneaux et trophées interchangeables, doublons, cases manquantes et vides',()=>{
  const live=Gear.fromNames(db,['Dofus Ocre','Dofus Pourpre','Gelano','Alliance Aerdala']);
  const goal=Gear.fromNames(db,['Dofus Pourpre','Dofus Ocre','Alliance Aerdala','Gelano']);
  const compare=()=>Gear.compare(db,live,goal);
  assert.equal(compare().matched.size,4);
  assert.equal(compare().changes.length,0);
  goal[3]=get('Gelano');
  goal[11]=get('Dofus Turquoise');
  goal[0]=get('Coiffe du Chêne Mou');
  assert.deepEqual(compare().changes.map(r=>[r.from.name,r.to.name]),[['Alliance Aerdala','Gelano'],['Dofus Ocre','Dofus Turquoise']]);
  assert.equal(compare().unknown[0].slot,0);
  live[0]=0;
  assert.equal(compare().changes.length,3);
  assert.equal(compare().unknown.length,0);
});
test('index visuel complet et lecture d’une icône synthétique',()=>{
  const bytes=fs.readFileSync(require.resolve('../app/features.bin'));
  const index=I.database(rows,bytes);
  assert.equal(bytes.length,(Math.max(...rows.map(r=>r[5]))+1)*288);
  assert.ok(rows.length>=3800);
  assert.ok(rows.every(r=>r[5]>=0));
  const item=index.byId.get(get('Gelano'));
  const bg=[56,70,86],image=new Float32Array(432);
  for(let i=0;i<144;i++) {
    const j=item.idx*576+4*i,opacity=index.colors[j+3]/255;
    for(let c=0;c<3;c++) image[i*3+c]=index.colors[j+c]*opacity+bg[c]*(1-opacity);
  }
  const result=I.rank(index,'ring',{samples:[image,image,image],bg,power:1000});
  assert.equal(result[0].item.name,'Gelano');
  assert.equal(I.locate({data:new Uint8Array(800*600*4),width:800,height:600}),null);
});
