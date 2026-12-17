// The offline index and a manual refresh go through the same validation.
// Slot + name + icon distinguish e.g. the pet Nomoon from the weapon Nomoon.
(function(root){
  'use strict';
  const node=typeof module==='object';
  const {norm}=node?require('./core.js'):root.Pocket;
  const {slots}=node?require('./inventory.js'):root.Inventory;
  const classes=['','Féca','Osamodas','Enutrof','Sram','Xélor','Ecaflip','Eniripsa','Iop','Crâ',
    'Sadida','Sacrieur','Pandawa','Roublard','Zobal','Steamer','Eliotrope','Huppermage','Ouginak','','Forgelance','Bellaphone'];
  const budgets=['Abordable','Confort','Prestige','Ultime'];
  const elements={feu:'Feu',eau:'Eau',air:'Air',terre:'Terre',multi:'Multi',tank:'Tank',pp:'Prospection'};
  const columns=['ch','ca','am','a1','a2','ce','bo','ar','br','fa','d1','d2','d3','d4','d5','d6'];
  const address='https://d-bk.net/fr/d/';
  function convert(data,db) {
    if(!data.docs?.length || data.hasNextPage || data.totalDocs!==data.docs.length) throw Error('Catalogue incomplet');
    const byName=new Map();
    for(const item of db.all) byName.set([item.key,item.icon,item.kind].join('|'),item.id);
    const seen=new Set();
    return data.docs.map(doc=>{
      const {name,link,items,tags}=doc;
      const level=Number(doc.level),budget=['low','mid','high','legendary'].indexOf(doc.budget);
      const breed=classes.findIndex(label=>norm(label)===doc.classe);
      const code=link?.startsWith(address)?link.slice(address.length):'';
      if(doc.mode!=='pvm'||breed<=0||!name||name.length>180||!Number.isInteger(level)||level<1||level>200||
        (level===200)!==(budget>=0)||!tags.every(t=>Object.hasOwn(elements,t))||
        !/^[a-zA-Z0-9_-]+$/.test(code)||seen.has(code)) throw Error('Fiche invalide '+doc.id);
      seen.add(code);
      const goal=columns.map((col,i)=>{
        const part=items[col];
        if(!part?.name && !part?.image_url) return null;
        const icon=part.image_url?.match(/\/(\d+)\.png$/)?.[1];
        const id=byName.get([norm(part.name),icon,slots[i][0]].join('|'));
        if(!id) throw Error('Objet inconnu '+part.name+' · '+col+' · '+doc.id);
        return id;
      });
      if(!goal.some(Boolean)) throw Error('Build vide');
      return [level,breed,tags,budget,name,code,goal];
    });
  }
  function filter(rows,level,breeds,tags,budget,search) {
    if(!level) return [];
    const query=norm(search).split(' ').filter(Boolean);
    return rows.filter(([lvl,breed,elems,price,name])=>lvl===level && (level!==200||price===budget) &&
      (!breeds.length||breeds.includes(breed)) && tags.every(t=>elems.includes(t)) &&
      query.every(t=>norm(name).includes(t)));
  }
  const api={classes,elements,budgets,convert,filter,address};
  if(node) module.exports=api;else root.HuzData=api;
})(globalThis);
