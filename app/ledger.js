// A single fight is shared by the team's windows. Wall time and time spent with
// a particular window in front are deliberately separate measurements.
(function(root){
  'use strict';
  const key='DofusPocket.sessions.v1',maxAge=24*3600*1000;
  function duration(ms,tenths=false){
    const s=Math.floor(Math.max(0,ms)/1000),pad=v=>String(v).padStart(2,'0');
    return (s>=3600?pad(Math.floor(s/3600))+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60)+
      (tenths?'.'+Math.floor(ms%1000/100):'');
  }
  function room(text){
    const m=text.match(/\bsalle\s*(?:n[°o]?\s*)?(\d{1,2})\b/i);
    return m?String(+m[1]):/\b(?:salle du boss|salle finale)\b/i.test(text)?'boss':'';
  }
  function clock(text){
    const m=text.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)$/);
    if(!m || m[1] && +m[2]>59) return 0;
    return ((+m[1]||0)*3600+60*m[2]+ +m[3])*1000;
  }
  const fresh=now=>({start:now,last:now,play:0,players:{},fights:[],rewards:[],quests:0,transfers:0});
  const rewards=s=>(s.rewards||[]).filter(r=>!r.ignored);
  const hasKamas=s=>[...s.fights,...rewards(s)].some(f=>f.kamas!=null);
  function total(session){
    const fights=session.fights;
    const gains=[...fights,...rewards(session)];
    const sum=field=>gains.reduce((n,f)=>n+(f[field]||0),0);
    const wins=fights.filter(f=>f.outcome==='win').length,losses=fights.filter(f=>f.outcome==='loss').length;
    return {wins,losses,unknown:fights.length-wins-losses,count:fights.length,battle:sum('ms'),
      xp:sum('xp'),kamas:sum('kamas'),reports:gains.filter(f=>f.xp!=null).length,
      dungeons:new Set(fights.map(f=>f.path).filter(Boolean)).size};
  }
  const group=f=>f.path+'|'+f.room;
  function scores(sessions,older={}){
    const best={...older};
    for(const session of sessions) for(const f of session.fights){
      if(!f.path || f.outcome!=='win' || f.ms<=0) continue;
      const k=group(f);
      if(!best[k]||best[k].ms>f.ms) best[k]=f;
    }
    return best;
  }
  function create(raw,now=Date.now()){
    const db=raw?JSON.parse(raw):{history:[],older:{},current:null};
    if(!Array.isArray(db.history)||!db.older) throw Error('Historique illisible');
    let pending=null,live=null,missing=0,pulse=null,lastEnd=0,ignored=false;
    function next(now){
      const s=db.current;
      if(s && (s.play>=10000||s.fights.length||s.quests||s.transfers||s.rewards?.length)) db.history.unshift(s);
      if(db.history.length>30) db.older=scores(db.history.splice(30),db.older);
      db.current=fresh(now);
      pulse=pending=live=null;missing=lastEnd=0;ignored=false;
    }
    next(now);
    function credit(name,entries,at){
      let changed=false;
      for(const entry of entries||[]){
        const same=r=>r.key===entry.key && r.name.toLowerCase()===name.toLowerCase() &&
          (entry.type==='achievement'||new Date(r.at).toDateString()===new Date(at).toDateString());
        let row=db.current.rewards.find(same);
        if(!row){
          if(db.history.some(s=>s.rewards?.some(same))) continue;
          row={name,at,type:entry.type,key:entry.key};
          db.current.rewards.push(row);
        }
        for(const key of ['xp','kamas']){
          if(row[key]==null && Number.isSafeInteger(entry[key]) && entry[key]>0){
            row[key]=entry[key];changed=true;
          }
        }
      }
      if(changed) db.current.last=at;
      return changed;
    }
    function focus(name,now){
      const s=db.current;
      if(name){
        s.last=now;
        const k='p-'+name.toLowerCase();
        const p=s.players[k] ||= {name,ms:0};
        if(pulse && now>pulse.now && now-pulse.now<5000){
          const elapsed=now-pulse.now;
          s.play+=elapsed;
          p.ms+=elapsed;
        }
      }
      pulse=name?{now}:null;
    }
    function start(now,place={},manual=false){
      if(live) return;
      pending=null;missing=0;ignored=false;
      live={at:now,manual,path:place.path||'',room:place.room||'',participants:[]};
    }
    function cancel(now,ignore=false){live=pending=null;lastEnd=now;missing=0;ignored=ignore;}
    function finish(now,report={}){
      const f=live;
      cancel(now);
      if(!f || now<=f.at || now-f.at>maxAge) return;
      const measured=now-f.at;
      // The widget may have been opened in the middle of a fight.
      const gameTime=report.ms>0 && report.ms<maxAge;
      const outcome=report.outcome||'unknown';
      Object.assign(f,{outcome,ms:gameTime?report.ms:measured,gameTime});
      if(report.xp!=null) f.xp=report.xp;
      if(report.kamas!=null) f.kamas=report.kamas;
      db.current.last=now;
      db.current.fights.push(f);
      return f;
    }
    function observe(frame,name,place,now){
      if(!frame || !name || live?.manual) return;
      if(ignored){
        if(frame.ended || !frame.fighting) ignored=false;
        return;
      }
      if(frame.ended){
        if(!live && pending && now-pending.at<6500 && frame.report?.ms){
          const first=pending.name;
          start(pending.at,pending.place);
          live.participants.push(first);
        }
        pending=null;
        return live?finish(now,frame.report):undefined;
      }
      if(frame.fighting){
        missing=0;
        if(!live){
          if(now-lastEnd<1300 && lastEnd) return;
          if(!pending||now-pending.at>6500){pending={at:now,place,name};return;}
          const first=pending.name;
          start(pending.at,pending.place);
          live.participants.push(first);
        }
        if(!live.path && place.path) Object.assign(live,place);
        if(live.path===place.path && !live.room) live.room=place.room;
        if(!live.participants.includes(name)) live.participants.push(name);
      }else{
        pending=null;
        // Never end a fight just because the user focused another application
        // or a character who did not take part.
        if(live && live.participants.includes(name)){
          missing ||= now;
          if(now-missing>=4500) return finish(missing);
        }
      }
    }
    const records=()=>scores([db.current,...db.history],db.older);
    return {db,next,start,finish,cancel,focus,observe,credit,records,get live(){return live;},
      get pending(){return pending;}};
  }
  const api={create,total,clock,room,duration,key,group,rewards,hasKamas};
  if(typeof module==='object') module.exports=api;else root.Ledger=api;
})(globalThis);
