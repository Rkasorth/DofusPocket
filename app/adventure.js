// DOFUS 3 • Aventure / Guide. Keep the official page slugs, including legacy spellings.
(function (root) {
  'use strict';
  const C=typeof module==='object'?require('./core.js'):root.Pocket;
  const eggs=[
    ['Dofawa','dofawa'],['Dofus Argenté','quetes-du-dofus-argente'],['Jyfus','jyfus'],
    ['Dofus de la Source','quetes-du-dofus-de-la-source'],['Dofus Cacao','quetes-du-dofus-cacao'],
    ['Dofus Cawotte','dofus-cawotte'],['Dokoko','quecirctes-du-dokoko'],['Dokille','dokille'],
    ['Dofus des Veilleurs','dofus-des-veilleurs'],['Dofus Émeraude','dofus-emeraude'],
    ['Dolmanax','dolmanax'],['Dofus Kaliptus','dofus-kaliptus'],
    ['Dofus Pourpre','quecirctes-du-dofus-pourpre'],['Dotruche','dotruche'],
    ['Domakuro','quetes-du-domakuro'],['Dorigami','quetes-du-dorigami'],
    ['Dofus Turquoise','quecirctes-du-dofus-turquoise'],['Dofus Ocre','dofus-ocre'],
    ['Dofoozbz','dofoozbz'],['Dofus des Glaces','dofus-des-glaces'],
    ['Dofus Nébuleux','quetes-du-dofus-nebuleux'],['Dofus Abyssal','quetes-du-dofus-abyssal'],
    ['Dofus Ivoire','quecirctes-du-dofus-ivoire'],['Dofus Ébène','quetes-du-dofus-ebene'],
    ['Dofus Argenté Scintillant','quete-du-dofus-argente-scintillant'],['Dofus Vulbis','quetes-du-dofus-vulbis'],
    ['Dofus Forgelave','quecirctes-du-dofus-forgelave'],['Dofus Tacheté','quetes-du-dofus-tachete'],
    ['Dofus du Cauchemar','quetes-du-dofus-du-cauchemar'],['Dom de Pin','dom-de-pin'],
    ['Dofus Sylvestre','quetes-du-dofus-sylvestre'],['Réunification','six-sur-six']
  ].map(([name,slug],i)=>({name,path:slug+'.html',kind:'egg',id:10000+i,keys:[C.norm(name)]}));
  function detail(raw,custom=false) {
    const lines=raw.split(/\n/).map(C.norm).filter(Boolean);
    const text=lines.join(' ');
    if(!custom && (raw.match(/\b\d{1,3}\s*[-–]\s*\d{1,3}\b/g)||[]).length>=3 && !/prerequis|etapes/.test(text)) return null;
    if(!custom && !/prerequis|etapes|objectifs|vous trouvez|realiser les|niv \d+/.test(text) &&
        !(text.includes('suggestions') && text.includes('guide') && text.split(' ').length>18)) return null;
    // The grid also shows many exact names. Never infer the active item from it.
    const limit=lines.findIndex(l=>/^(prerequis|etapes|objectifs)\b/.test(l));
    const headings=lines.slice(0,limit<0?lines.length:limit);
    const found=new Set();
    for(const g of eggs) {
      const key=g.keys[0];
      const exact=headings.some(l=>l===key || ((' '+l+' ').includes(' '+key+' ') && l.length<=key.length+5));
      if(exact) found.add(g);
    }
    return found.size===1?[...found][0]:null;
  }
  function outside(raw,places) {
    if (/\bsalle\b|\bdonjon\b/i.test(raw)) return false;
    const lines=raw.split(/\n/).map(l=>l.replace(/\[?\s*-?\d{1,3}\s*[,;:]\s*-?\d{1,3}\s*\]?/g,' ')
      .replace(/\b(?:niv(?:eau)?|zone)\.?\s*\d+.*/i,'').trim()).filter(Boolean);
    return lines.some(l=>{
      const parts=l.split(/\s+[-–—]\s+|[()]/).map(C.norm).filter(Boolean);
      return places.has(C.norm(l)) || (parts.length>0 && parts.every(k=>places.has(k)));
    });
  }
  function dungeon(previous,all,raw,places) {
    const match=C.match(all,raw,'d')[0];
    if(match) return match;
    return outside(raw,places)?null:previous;
  }
  // A hidden or loading tracker is not an explicit empty state.
  const emptyQuests=new Set([
    'aucune quete en cours','aucune quete suivie','aucune quete n est suivie',
    'vous ne suivez aucune quete','vous n avez aucune quete en cours',
    'vous n avez pas de quete en cours','vous n avez aucune quete suivie'
  ]);
  function quests(previous,found,tracker,journal='') {
    if(found.length) return found;
    const empty=[tracker,journal].some(raw=>raw.split(/\r?\n/).some(line=>emptyQuests.has(C.norm(line))));
    return empty?[]:previous;
  }
  const api={eggs,detail,dungeon,outside,quests};
  if(typeof module==='object') module.exports=api;
  else root.Adventure=api;
})(globalThis);
