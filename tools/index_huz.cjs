// Rebuild the bundled public PvM snapshot. No DofusBook pages are requested.
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const Gear=require('../app/gear.js');
const Huz=require('../app/huz-data.js');
const db=Gear.index(require('../app/equipment.json'));
const url='https://huzounet.fr/api/equipments?where%5Bmode%5D%5Bequals%5D=pvm&limit=1500&depth=0&sort=id';
const data=JSON.parse(process.argv[2]?fs.readFileSync(process.argv[2]):
  execFileSync('curl',['-fsS','--max-time','60',url],{maxBuffer:8*1024*1024}));
const rows=Huz.convert(data,db);
console.log(rows.length,'builds PvM,',rows.reduce((n,r)=>n+r[6].filter(Boolean).length,0),'objets.');
fs.writeFileSync(require('node:path').join(__dirname,'../app/huz.json'),'[\n'+rows.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
