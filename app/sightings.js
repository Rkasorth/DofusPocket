(function(root){
  'use strict';
  const C=typeof module==='object'?require('./core.js'):root.Pocket;
  const ttl=30*60*1000;
  function coords(raw){
    const text=raw.replace(/[‐‑‒–—−]/g,'-');
    for(const line of text.split('\n')){
      const m=line.match(/(?:^|\[|\()\s*(-?\s*\d{1,3})\s*[,;:]\s*(-?\s*\d{1,3})(?!\d)/);
      if(!m) continue;
      const [x,y]=m.slice(1).map(v=>Number(v.replace(/\s/g,'')));
      if(Math.abs(x)<=200 && Math.abs(y)<=200) return '['+x+', '+y+']';
    }
    return '';
  }
  function identify(rows,raw){
    // Only full names, never the common monster, area or partial nickname.
    const lines=raw.split('\n').map(line=>C.norm(line.replace(/\s*[(\[]?\d+[\])]?\s*$/,''))).filter(Boolean);
    for(const line of lines){
      const words=line.replaceAll(' ','');
      let best=Infinity,hit=null;
      for(const {name,key} of rows){
        if(words===key) return name;
        const n=key.length>=16?2:key.length>=11?1:0;
        if(!n || Math.abs(words.length-key.length)>n) continue;
        const d=C.distance(words,key,n);
        if(d>n) continue;
        if(d===best) hit=null;
        if(d<best){best=d;hit=name;}
      }
      if(hit) return hit;
    }
    return '';
  }
  function recent(rows,now){
    return Array.isArray(rows)?rows.filter(r=>r && Number.isFinite(r.at) && r.at<=now && now-r.at<ttl &&
      typeof r.name==='string' && r.name.length<100 && typeof r.map==='string' && (!r.map || coords(r.map)===r.map)).slice(0,150):[];
  }
  function add(rows,{name,map,game},now){
    const list=recent(rows,now);
    // A second account may see the same group. Identifying a previously
    // anonymous flame enriches the first sighting without resetting its TTL.
    const existing=list.find(r=>r.map===map && (map || r.game===game) && (!name||r.name===name)) ||
      list.find(r=>r.map===map && !r.name && (map || r.game===game)) ||
      list.find(r=>r.game===game && (!r.map || !map) && now-r.at<12000 && (!r.name || !name || r.name===name));
    if(existing){
      if(!existing.map && map) existing.map=map;
      if(!existing.name && name) existing.name=name;
      return {list,fresh:false,row:existing};
    }
    const row={name,map,at:now,game};
    return {list:[row,...list].slice(0,150),fresh:true,row};
  }
  const api={coords,identify,recent,ttl,add};
  if(typeof module==='object') module.exports=api;
  else root.Sightings=api;
})(globalThis);
