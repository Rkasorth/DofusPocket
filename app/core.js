/* Pure operations used both by the desktop UI and the tests. */
(function (root) {
  'use strict';
  function norm(value) {
    return String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  const MAX = 999999999;
  const amount = value => Math.min(MAX, Math.max(0, Math.trunc(Number(value) || 0)));
  function parseList(raw) {
    const items = [], ignored = [];
    for (let line of raw.split(/[\r\n;]+/)) {
      line = line.replace(/[\u00ad\u200b-\u200f\ufeff]/g, '')
        .replace(/^[\s•●◦∙\-–—*·▪‣☐"'“«]+/, '').replace(/[\s\\"”»]+$/, '')
        .replace(/^\[[ xX]?\]\s*/, '').replace(/\*{2}/g, '').trim();
      if (!line) continue;
      const m = /^(\d+(?:[\s'’.,]\d{3})*)\s*[x×✕*]\s*(.+)$/i.exec(line);
      const name = (m ? m[2] : line).replace(/[.\\\s]+$/, '').replace(/\s+/g, ' ').trim();
      const need = m ? Number(m[1].replace(/\D/g, '')) : 1;
      if ((!m && (/^\d/.test(line) || /[:：]$/.test(line))) || !norm(name) ||
          name.length > 180 || !need || need > MAX) {
        ignored.push(line);
        continue;
      }
      items.push({ name, need, have:0, before:0 });
    }
    return {items:merge([],items), ignored};
  }
  function merge(existing, added) {
    const group = new Map(existing.map(i => [norm(i.name), {...i}]));
    for (const item of added) {
      const key = norm(item.name), prev = group.get(key);
      if (prev) prev.need = amount(prev.need + item.need);
      else group.set(key, {...item});
    }
    return Array.from(group.values());
  }
  function setAmount(item, n) {
    item.have = amount(n);
    if (item.have < item.need) item.before = item.have;
  }
  function check(item, selected) {
    if (selected && item.have < item.need) {
      item.before = item.have;
      item.have = item.need;
    } else if (!selected && item.have >= item.need) {
      item.have = item.before < item.need ? item.before : 0;
    }
  }
  function tally(list) {
    return {
      done: list.filter(t => t.have >= t.need).length,
      left: list.reduce((n,t) => n + Math.max(0,t.need - t.have), 0),
      collected: list.reduce((n,t) => n + Math.min(t.need,t.have), 0),
      total: list.reduce((n,t) => n + t.need, 0)
    };
  }

  // Adjacent character substitutions, lost accents, apostrophes and OCR noise.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let row = Array.from({ length:b.length + 1 }, (_,i) => i);
    for (let i=1; i<=a.length; i++) {
      let diagonal = row[0], min = i;
      row[0] = i;
      for (let j=1; j<=b.length; j++) {
        const old = row[j];
        row[j] = Math.min(old+1, row[j-1]+1, diagonal + (a[i-1] === b[j-1] ? 0 : 1));
        min = Math.min(min,row[j]);
        diagonal = old;
      }
      if (min > max) return max + 1;
    }
    return row[b.length];
  }

  function catalogue(data) {
    const all = [];
    for (const kind of ['d','q']) {
      for (const [name,path,...aliases] of data[kind]) {
        if (!/^[a-z0-9_-]+\.html$/.test(path)) throw new Error('Chemin invalide ' + path);
        const keys = Array.from(new Set([name,...aliases].map(norm).filter(Boolean)));
        const id = all.length;
        all.push({id,kind,name,path,keys,compact:keys.map(k=>k.replaceAll(' ',''))});
      }
    }
    return all;
  }
  function search(all, value, kind = '') {
    const q = norm(value);
    if (!q) return [];
    const tokens = q.split(' ');
    let result = [];
    for (const item of all) {
      if (kind && item.kind !== kind) continue;
      let best = 0;
      item.keys.forEach((k,i) => {
        const score = k === q ? 10 : k.startsWith(q) ? 8 : k.includes(q) ? 7 :
          tokens.every(w => k.includes(w)) ? 5 : (q.length >= 5 && distance(q,k,2) <= 2 ? 3 : 0);
        if (score > 0) best = Math.max(best, score - i * .05 - k.length * .001);
      });
      if (best) result.push({item,best});
    }
    result.sort((a,b) => b.best-a.best || a.item.name.localeCompare(b.item.name,'fr'));
    return result.map(r=>r.item);
  }
  function match(all, text, kind) {
    // Keep the place name even when OCR joins “Salle2” to the title,
    // adds a zone in parentheses, or reads the room number as punctuation.
    const room=kind==='d' && /\bsa[l1i]{2}e\s*\d+/i.test(norm(text));
    if(kind==='d') {
      text=text.split(/\r?\n/).flatMap(line=>{
        const name=norm(line).replace(/\bmode aventure\b/,'aventure')
          .replace(/\s*sa[l1i]{2}[ec]?\s*(?:[0-9bis]+|du boss|finale)?\s*$/,'').trim();
        return [name,...line.split(/[()]|\s+[-–—]\s+/).slice(1).map(norm)
          .filter(part=>part.length>7 && !/^salle/.test(part))];
      }).join('\n');
    }
    const lines = text.split(/\r?\n/).map(line => norm(line)
      .replace(/^(?:quete(?:s)?(?: en cours)?|niveau \d+|niv \d+|nouvelle quete|suivi de quete)\s+/, '')
      .replace(/\s+(?:salle|niveau|niv|etape) \d+.*$/, '')
      .replace(/(?:^|\s)\d{1,3} \d{1,3}(?:$|\s)/g,' ').trim()).filter(t=>t.length>=2);
    const options = all.filter(i=>i.kind === kind);
    const result = new Map();
    function test(str, pair, index) {
      const compact = str.replaceAll(' ','');
      if (compact.length < 4 || compact.length > 140) return;
      let best, high = 0;
      for (const item of options) {
        for (let i=0; i<item.keys.length; i++) {
          const key = item.keys[i], target = item.compact[i];
          if (target.length < 4 || (pair && target.length<10)) continue;
          let score = 0;
          const diff = Math.abs(compact.length-target.length);
          if (compact === target) score = 1;
          else if (!pair && target.length >= (kind === 'd' ? 6 : 8) &&
            (' '+str+' ').includes(' '+key+' ') && (kind==='d' || diff<=9)) {
            score = .94 - Math.min(.11, diff*.003);
          } else if (target.length >= 7) {
            const max = kind==='d' && !i && target.length>=10
              ? Math.min(6,Math.floor(target.length*(room ? .30 : .235)))
              : Math.min(5,Math.floor(target.length*.155));
            if (diff<=max) {
              const edits = distance(compact,target,max);
              if (edits <= max) score = 1 - edits/Math.max(target.length,compact.length);
            }
          }
          if (score > 0) {
            score -= i ? .035 : 0;
            // Favor the full dungeon name over another boss in the same line.
            score += Math.min(.02, target.length * .0005);
            if (score > high) { high=score; best=item; }
          }
        }
      }
      if (best && (!result.has(best.id) || result.get(best.id).high < high))
        result.set(best.id, {item:best,high,index});
    }
    for (let n=0; n<Math.min(45,lines.length); n++) {
      test(lines[n],false,n);
      if (n && lines[n-1].length+lines[n].length<95) test(lines[n-1]+' '+lines[n],true,n-1);
    }
    const sorted = Array.from(result.values()).sort((a,b) => kind==='d' ? b.high-a.high : a.index-b.index || b.high-a.high);
    return sorted.slice(0,kind==='d'?1:10).map(m=>m.item);
  }
  const api = {norm,distance,amount,parseList,merge,setAmount,check,tally,catalogue,search,match,MAX};
  if (typeof module === 'object') module.exports = api;
  else root.Pocket = api;
})(globalThis);
