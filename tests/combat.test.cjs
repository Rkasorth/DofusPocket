const {test}=require('node:test');
const assert=require('node:assert/strict');
const Combat=require('../app/combat.js');
const party=['Mon-Perso','Solo','Péridot','Sous-Mon-Perso'].map((name,i)=>({name,id:String(i+1)}));

test('Death notices match the whole nickname including accents and hyphens',()=>{
  for(const message of ['[20:01] Mon-Perso : -281 PV (☠ mort).','Mon-Perso -281 € PV (@ mort)',
    'Mon-Perso : -614 PV (428 + 186) (® mort).','Mon-Perso : -181 PV (@ mont).',
    'Mon-Perso -25 PV (® mor).','☠ Mon-Perso est morte !','Mon Perso est mort !']){
    assert.equal(Combat.victim(message,party),party[0]);
  }
  assert.equal(Combat.victim('Peridot : -10 PV (mort).',party),party[2]);
  assert.equal(Combat.victim('Sous-Mon-Perso : -10 PV (mort).',party),party[3]);
});

test('Similar names, chat, ordinary damage and ambiguous characters never remove a window',()=>{
  for(const message of ['Mon-Perso : -281 PV.','Mon-Perso lance Mort silencieuse.',
    'Pas-Mon-Perso : -1 PV (mort).','Un autre Mon-Perso est mort !','Solo : Je suis mort !',
    'Mon-Perso : état Mort (infini)','Mon-Perso : -181 PV (mont).','Mon-Perso est mortel','Solo est mort ce tour']){
    assert.equal(Combat.victim(message,party),undefined);
  }
  assert.equal(Combat.victim('Solo est mort !',[...party,{name:'Solo',id:'5'}]),undefined);
});

test('Fight end is distinct from the end of a turn or challenge',()=>{
  for(const text of ['Combat terminé','Combat terminé (ouvrir l’écran de Fin de','Combatiterminé'])
    assert.equal(Combat.endText(text),true);
  for(const text of ['Fin de tour','Choisir les challenges','Combat en cours','Terminé','Mon combat terminé'])
    assert.equal(Combat.endText(text),false);
});

test('The timeline requires multiple separate life bars',()=>{
  const image={width:600,height:300,data:new Uint8ClampedArray(600*300*4)};
  function addBar(x){
    for(let y=120;y<164;y++) for(let dx=0;dx<4;dx++)
      image.data.set([245,16,92,255],4*(600*y+x+dx));
  }
  assert.equal(Combat.timeline(image),false);
  addBar(410);
  assert.equal(Combat.timeline(image),false);
  addBar(470);
  assert.equal(Combat.timeline(image),true);
});
