// Only the French system messages used for quest and achievement payouts.
// The label becomes a local fingerprint. Never store raw chat or screenshots.
(function(root){
  'use strict';
  const {norm}=typeof module==='object'?require('./core.js'):root.Pocket;
  const validation=/^(quete terminee|succes (?:deverrouille|obtenu|valide)|recompenses? (?:du |de )?succes)\b/;
  const gain=/^vous avez gagne ((?:\d{1,3}(?: \d{3})+|\d{1,10})) (kamas?|points? d experience|xp)$/;
  function fingerprint(text){
    let h=2166136261;
    for(const c of text) h=Math.imul(h^c.charCodeAt(0),16777619);
    return (h>>>0).toString(36);
  }
  const clean=line=>norm(line.replace(/^\s*\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*/,'')
    .replace(/[\u200B-\u200D\uFEFF]/g,'')).replace(/^info /,'');
  const needsRetry=line=>clean(line).startsWith('vous avez gagne ') && (line.includes('/') || !gain.test(clean(line)));
  function parse(lines){
    const texts=lines.map(line=>line.includes('/') && needsRetry(line)?'':clean(line));
    const entries=[];
    let entry=null;
    for(let i=0;i<texts.length;i++){
      const t=texts[i],check=t.match(validation);
      if(check){
        const type=t.startsWith('quete')?'quest':'achievement';
        const label=t.slice(check[0].length).trim();
        entry={type,key:type+'-'+fingerprint(label),line:i};
        entries.push(entry);
        continue;
      }
      if(!entry || i-entry.line>5) continue;
      if(/^(?:combat|modificateur de combat|vous entrez|fin du combat|nouvelle quete)/.test(t)){
        entry=null;continue;
      }
      let m=t.match(gain);
      if(!m && t.startsWith('vous avez gagne ') && i+1<texts.length){
        m=(t+' '+texts[i+1]).match(gain);
        if(m) i++;
      }
      if(!m) continue;
      // Fight XP frequently appears just above "Combat terminé".
      if(/^combat termine/.test(texts[i+1]||'')) continue;
      const field=m[2].startsWith('kama')?'kamas':'xp',value=Number(m[1].replaceAll(' ',''));
      if(value>0 && entry[field]==null) entry[field]=value;
    }
    return entries.filter(e=>e.xp||e.kamas).map(({line,...rest})=>rest);
  }
  if(typeof module==='object') module.exports={parse,needsRetry};
  else root.ChatRewards={parse,needsRetry};
})(globalThis);
