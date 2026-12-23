const {test}=require('node:test');
const assert=require('node:assert/strict');
const Ledger=require('../app/ledger.js');
const Errands=require('../app/errands.js');
const place={path:'cour-du-bouftou-royal.html',room:'2'};
const fighting={fighting:true};

test('French chat credits quest and achievement rewards exactly once per character, separately from combat',()=>{
  const {parse}=require('../app/rewards');
  const lines=['[11:24] (Info) Quête terminée : [Bien débuter]',
    "[11:24] Vous avez gagné 12 045 points d’expérience.",
    'Vous avez gagné 1 000 kamas.', 'Succès déverrouillé : [Voyage]',
    'Vous avez gagné 10 000 points', "d'expérience.",'Vous avez gagné 30 kamas.'];
  const credits=parse(lines);
  assert.equal(credits.length,2);
  assert.equal(credits[0].type,'quest');
  assert.equal(credits[1].type,'achievement');
  assert.deepEqual(parse(['Vous avez gagné 32 kamas.','Combat terminé']),[]);
  assert.deepEqual(parse(['Quête terminée : X','Vous avez gagné 1 200 XP.','Combat terminé']),[]);
  assert.deepEqual(parse(['Quête terminée : X','Votre guilde a gagné 20 XP.','Moi : Vous avez gagné 100 kamas.','Vous avez gagné 12 12 XP.']),[]);
  const t=Ledger.create(null,1000);
  t.start(1200,place);t.finish(4000,{outcome:'win',xp:1500,kamas:20});
  assert.equal(t.credit('A',parse(lines.slice(0,2)),6000),true);
  assert.equal(t.credit('A',credits,7000),true);
  assert.equal(t.credit('A',credits,9000),false);
  assert.equal(t.credit('B',credits,12000),true);
  const sum=Ledger.total(t.db.current);
  assert.equal(sum.xp,45590);assert.equal(sum.kamas,2080);
  assert.equal(sum.count,1);assert.equal(t.db.current.rewards.length,4);
  assert.ok(!JSON.stringify(t.db).includes('Bien débuter'));
  t.db.current.rewards[0].ignored=true;
  assert.equal(Ledger.total(t.db.current).kamas,1080);
  const restored=Ledger.create(JSON.stringify(t.db),14000);
  assert.equal(restored.credit('A',credits,15000),false);
  assert.equal(Ledger.total(restored.db.current).xp,0);
});

test('One timer follows multiple windows and uses the duration of the result panel',()=>{
  const t=Ledger.create(null,0);
  t.observe(fighting,'Un',place,1000);
  assert.equal(t.live,null);
  t.observe(fighting,'Deux',place,1550);
  assert.deepEqual(t.live.participants,['Un','Deux']);
  t.observe({},'Autre',{},3000);
  t.observe({},'Autre',{},9000);
  t.observe({},'Un',{},10000);
  t.observe(fighting,'Deux',place,12000);
  const end={ended:true,report:{outcome:'win',ms:57000,xp:70705,kamas:188}};
  const f=t.observe(end,'Un',place,13000);
  t.observe(end,'Deux',place,14000);
  assert.equal(t.live,null);
  assert.equal(f.at,1000);
  assert.equal(t.records()[Ledger.group(place)],f);
  assert.deepEqual(Ledger.total(t.db.current),{wins:1,losses:0,unknown:0,count:1,
    battle:57000,xp:70705,kamas:188,reports:1,dungeons:1});
});

test('Short fights need a result or two timeline frames, ignored fights stay ignored',()=>{
  const t=Ledger.create(null,0);
  t.observe(fighting,'Un',place,1000);
  t.observe({ended:true},'Un',place,1600);
  assert.equal(t.db.current.fights.length,0);
  t.observe(fighting,'Un',place,3000);
  t.observe({ended:true,report:{ms:1000}},'Un',place,3500);
  assert.equal(t.db.current.fights.length,1);
  t.observe(fighting,'Un',place,6000);
  t.observe(fighting,'Deux',place,6600);
  t.cancel(6800,true);
  t.observe(fighting,'Un',place,10000);
  t.observe(fighting,'Deux',place,11000);
  assert.equal(t.live,null);
  t.observe({ended:true},'Deux',place,12000);
  t.observe(fighting,'Un',place,13000);
  t.observe(fighting,'Deux',place,13500);
  t.observe({},'Un',place,20000);
  const f=t.observe({},'Un',place,24700);
  assert.equal(f.ms,7000);
  assert.equal(f.outcome,'unknown');
  assert.deepEqual(t.records(),{});
});

test('Records only count wins, support corrections, separate rooms and survive archived sessions',()=>{
  const t=Ledger.create(null,0);
  let now=1000;
  function add(ms,outcome='win',where=place){
    t.start(now,where,true);
    t.observe({ended:true},'Un',place,now+10);
    return t.finish(now+=ms,{outcome});
  }
  const best=add(40000);
  add(2000,'loss');add(3000,'unknown');add(1000,'win',{});
  add(21000,'win',{...place,room:'boss'});
  const wrong=add(39000);
  assert.equal(t.records()[Ledger.group(place)],wrong);
  wrong.outcome='loss';
  assert.equal(t.records()[Ledger.group(place)],best);
  for(let i=0;i<31;i++){t.next(++now);add(42000);}
  const other=Ledger.create(JSON.stringify(t.db),++now);
  assert.equal(other.db.history.length,30);
  assert.equal(Object.keys(other.records()).length,2);
  assert.equal(other.records()[Ledger.group(place)].ms,40000);
  assert.equal(other.db.current.fights.length,0);
});

test('Inactive windows, sleep and idle applications do not extend play time',()=>{
  const t=Ledger.create(null,0);
  for(const [name,time] of [['Un',1000],['Un',1500],['Deux',2000],[null,3000],['Un',3500],['Un',144000]]) t.focus(name,time);
  assert.equal(t.db.current.play,1000);
  assert.deepEqual(Object.values(t.db.current.players).map(p=>p.ms),[500,500]);
  assert.equal(Ledger.clock('01:02:03'),3723000);
  assert.equal(Ledger.duration(3723189,true),'01:02:03.1');
  assert.equal(Ledger.clock('00:78'),0);
  assert.equal(Ledger.room('Cour du Bouftou Royal - Salle n° 2'),'2');
  assert.equal(Ledger.room('Salle du boss'),'boss');
  assert.equal(Ledger.room('Niveau 90'),'');
});

test('Only unambiguous, quantified provisions can be added from a public guide',()=>{
  const index=Errands.index([[1,'Tête de mort'],[2,'Tige de Bambouto'],[3,'Autre'],[4,'Autre']]);
  const list='<ul><li>1 x Tête de mort.</li><li>2 x <b>Tige de Bambouto</b>.</li>'+
    '<li>1 × Tete de mort</li><li>4 x Autre</li><li>2 x Combat</li></ul>';
  const more=Errands.parse('À prévoir :</strong>&nbsp;'+list+'Récompenses :<ul><li>5 x Tête de mort.</li></ul>',index);
  assert.deepEqual(more,[[1,2],[2,2]]);
  assert.deepEqual(Errands.combine([[1,5]],more),[[1,5],[2,2]]);
  assert.deepEqual(Errands.parse('Récompenses :'+list,index),[]);
  assert.deepEqual(Errands.parse('À prévoir : Rien. Récompenses :'+list,index),[]);
});

test('Team shopping respects existing quantities, counts stored items at most once and supports manual stock',()=>{
  const before=[{name:'Tête de mort',need:3,have:2,before:2}];
  const list=[{name:'Tête de mort',n:2,have:5},{name:'Tige de Bambouto',n:1,have:40}];
  const after=Errands.append(before,list,4,true);
  assert.deepEqual(after.map(i=>[i.need,i.have]),[[11,5],[4,4]]);
  assert.deepEqual(Errands.append(after,list,1,true).map(i=>[i.need,i.have]),[[13,5],[5,5]]);
  assert.deepEqual(Errands.append(before,list,4,false).map(i=>[i.need,i.have]),[[11,2],[4,0]]);
  assert.equal(before[0].need,3);
});

test('Offline provisions, known dungeons, quest ids and craft ingredients reference the same game catalogue',()=>{
  const {links,lists,levels}=require('../app/errands.json');
  const {quests}=require('../app/journal.json');
  const items=new Map([...require('../app/supplies.json'),...require('../app/equipment.json')]);
  assert.equal(links[place.path][2006],'boss');
  assert.equal(links[place.path][439],'soul');
  assert.ok(Object.values(links).filter(g=>Object.keys(g).length).length>=130);
  for(const [,path] of require('../app/guides.json').d){
    for(const q of Object.keys(links[path])) assert.ok(quests[q] && levels[q]);
  }
  for(const [q,rows] of Object.entries(lists)){
    assert.ok(quests[q]);
    assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
    for(const [id,n] of rows) assert.ok(items.has(id) && Number.isInteger(n) && n>0);
  }
  assert.equal(items.get(lists[1525][0][0]),'Tige de Bambouto');
  assert.equal(new Map(lists[1651]).get(289),4);
  assert.ok(!lists[1651].some(([id])=>items.get(id)==='Le Floude'));
});
