const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/core.js');
const data=require('../app/guides.json');
const all=C.catalogue(data);
const first=(str,k='d')=>C.match(all,str,k)[0]?.path;

test('les deux lignes copiées avec les points et le retour Markdown',()=>{
  const {items,ignored}=C.parseList('"\n- 1 x Tige de Bambouto.\\\n- 1 x Tête de mort.\n"');
  assert.deepEqual(items.map(r=>[r.name,r.need]),[['Tige de Bambouto',1],['Tête de mort',1]]);
  assert.deepEqual(ignored,[]);
});
test('normalisation des doublons, quantités françaises, ajouts et ressources sans nombre',()=>{
  const a=C.parseList("À prévoir :\n• 1 200 × Eau.\r\n- 2x eau\n1'000 X Sève; 0 x Test.\nBois");
  assert.deepEqual(a.items.map(r=>r.need),[1202,1000,1]);
  assert.equal(a.ignored.length,2);
  const more=C.merge(a.items,C.parseList("2 x SEVE").items);
  assert.equal(more[1].need,1002);
  assert.equal(a.items[1].need,1000);
});
test('cocher, décocher, ajouter une quantité et garder le stock',()=>{
  const a=C.parseList('10 x Bois\n2 x Plume').items;
  C.setAmount(a[0],3);
  C.check(a[0],true);
  assert.equal(a[0].have,10);
  C.check(a[0],false);
  assert.equal(a[0].have,3);
  C.setAmount(a[1],4);
  assert.deepEqual(C.tally(a),{done:1,left:7,collected:5,total:12});
  assert.deepEqual(C.tally(C.merge(a,C.parseList('3x Plume').items)),{done:0,left:8,collected:7,total:15});
  C.setAmount(a[0],-1);
  assert.equal(a[0].have,0);
});
test('les titres et les chemins de guides restent distincts des URL externes',()=>{
  assert.ok(data.d.length>120 && data.q.length>1400);
  assert.throws(()=>C.catalogue({q:[],d:[['Test','https://bad.invalid/']]}));
  assert.throws(()=>C.catalogue({q:[],d:[['Test','../fichier.html']]}));
  for(const item of all) {
    assert.equal(C.match(all,item.name,item.kind)[0].id,item.id,item.name);
  }
});
test('accents, ligatures, boss, nom augmenté de la salle et erreur OCR',()=>{
  assert.equal(first('[-32, 23] Cour du Bouftou Royal — Salle 2'),'cour-du-bouftou-royal.html');
  assert.equal(first('Cour du Bouft0u RoyaI'),'cour-du-bouftou-royal.html');
  assert.equal(first('Glourséleste'),'antichambre-des-gloursons.html');
  assert.equal(C.search(all,'oeil de vortex')[0].name,'Œil de Vortex');
  assert.equal(C.search(all,'kardorim')[0].path,'crypte-de-kardorim.html');
  assert.equal(C.search(all,'premieres armes')[0].path,'premieres-armes.html');
  assert.equal(C.search(all,'maitre corbac')[0].name,'Bibliothèque du Maître Corbac');
});
test('plusieurs quêtes, titres coupés et mots ordinaires ignorés',()=>{
  assert.equal(first('L’éternelle\nmoisson','q'),'leacuteternelle-moisson.html');
  assert.deepEqual(C.match(all,"Le tour du monde\nObjectifs\nL'éternelle moisson\nLe tour du monde",'q')
    .map(i=>i.name),['Le tour du monde',"L'éternelle moisson"]);
  for(const k of ['d','q']) assert.deepEqual(C.match(all,'Astrub\nCarte du monde\nPasser son tour\nObjectifs\n[4, -3]',k),[]);
});
