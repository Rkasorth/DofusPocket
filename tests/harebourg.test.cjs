const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../app/harebourg');

test('Harebourg · seuils du tableau DPLN et sens opposé pour la case à viser',()=>{
  for(const [pv,angle,aim] of [[100,1,3],[90,1,3],[89.99,3,1],[75,3,1],[74.99,2,2],[45,2,2],
    [44.99,3,1],[30,3,1],[29.99,1,3],[1,1,3]]){
    const q=H.quarter(pv);
    assert.equal(q,angle);
    assert.equal(H.rotation(q,0,true),aim);
    assert.equal(H.rotation(q,0,false),angle);
  }
  for(const value of [0,-1,101,NaN,null,undefined]) assert.equal(H.quarter(value),null);
});
test('Harebourg · lire le cœur sans interpréter une ligne tronquée ou des PV impossibles',()=>{
  assert.equal(H.health('90 %'),90);
  assert.equal(H.health('3967\n3967'),100);
  assert.equal(H.health(' 3000 / 4000 '),75);
  assert.equal(H.quarter(H.health('2171\n3949')),2);
  for(const value of ['','81','200%','5 / 0','0 / 10','4001 / 4000','20 50','30% + 25%','10\n20\n30'])
    assert.equal(H.health(value),null);
});
test('Harebourg · le contact change la rotation à chaque ligne',()=>{
  assert.deepEqual([0,1,2,3,4].map(n=>H.rotation(1,n,false)),[1,0,3,2,1]);
  for(let q=0;q<4;q++) for(let n=0;n<=12;n++)
    assert.equal((H.rotation(q,n,true)+H.rotation(q,n,false))%4,0);
  assert.equal(H.rotation(null,2,true),null);
});
test('Harebourg · distinguer Fin de tour, le placement et un bouton inactif',()=>{
  function frame(bg,lines){
    const width=120,height=32,data=new Uint8ClampedArray(width*height*4);
    for(let x=0;x<width;x++) for(let y=0;y<height;y++)
      data.set(lines.some(k=>Math.abs(k-y)<4) && x>20 && x<100 && x%2?[245,245,245]:bg,4*(width*y+x));
    return {width,height,data};
  }
  assert.ok(H.turn(frame([240,215,30],[16])));
  assert.ok(!H.turn(frame([240,215,30],[8,24])));
  assert.ok(!H.turn(frame([110,110,115],[16])));
  assert.ok(!H.turn(frame([240,215,30],[])));
});
