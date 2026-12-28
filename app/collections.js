'use strict';
const Vault=(()=>{
  const A=Accounts;
  const tones={none:'Aucun début relevé',some:'Une partie de l’équipe',all:'Tous ont commencé',done:'Tous ont terminé'};
  const kinds={gear:'Équipement',resource:'Ressource',consumable:'Consommable'};
  const names=['Non relevée','En cours','Terminée'];
  let data=A.blank(),windows=[],active='',catalog=new Map(),journal,selected='',failed='',locked=false,relics={};
  const people=()=>Object.entries(data.people);
  const partyMembers=()=>people().filter(([,p])=>p.include);
  const button=(text,action,cls='')=>{
    const b=el('button',cls,text);b.onclick=action;return b;
  };
  function choose(options,current,label){
    const s=el('select');s.setAttribute('aria-label',label);
    for(const [value,name] of options) s.add(new Option(name,value));
    if([...s.options].some(o=>o.value===String(current))) s.value=current;
    return s;
  }
  function quantity(n,min=0){
    const input=el('input','quantity');input.type='number';input.min=min;
    input.max=Pocket.MAX;input.value=n;input.setAttribute('aria-label','Quantité');return input;
  }
  const label=(text,field)=>{
    const row=el('label','vfield',text);row.append(field);return row;
  };
  const stamp=when=>when?new Date(when).toLocaleString('fr-CH',{dateStyle:'short',timeStyle:'short'}):'Jamais scanné';
  const close=()=>$('vaultBox').close();
  function error(text){
    if(!$('vaultBox').open) return toast(text);
    $('vaultError').textContent=text;$('vaultError').hidden=false;
  }
  function modal(title,...actions){
    const box=$('vaultBox'),body=$('vaultContent');
    $('vaultHeading').textContent=title;$('vaultError').hidden=true;
    $('vaultActions').replaceChildren(...actions);
    body.replaceChildren();body.scrollTop=0;
    if(!box.open) box.showModal();
    return body;
  }
  function update(action,redraw=true){
    const before=data;
    try{
      if(locked) throw Error('Sauvegarde illisible. Écriture suspendue pour préserver tes données.');
      data=A.transact(data,action,localStorage);
    }catch(e){error(e.name==='QuotaExceededError'?'Espace de stockage insuffisant.':e.message);return false;}
    send('saveAccounts',JSON.stringify(data),{resetStock:action===A.clearStocks});
    let completed=0;
    for(const [k,p] of people()) for(const [q,v] of Object.entries(p.quests))
      if(v===2 && before.people[k]?.quests[q]!==2) completed++;
    const first=data.moves[0];
    Session.changes(completed,Number(!!first && first.now!==before.moves[0]?.now &&
      !before.moves.some(m=>m.now===first.now)));
    if(redraw) draw();
    return true;
  }
  function connected(handle){
    const window=windows.find(w=>String(w.id)===String(handle));
    if(!window?.name || windows.filter(w=>w.name && A.id(w.name)===A.id(window.name)).length!==1) return '';
    return A.id(window.name);
  }
  function party(msg){
    windows=msg.windows;active=msg.active||active;
    const changes=windows.filter(w=>w.name && (!data.people[A.id(w.name)] ||
      w.breed && data.people[A.id(w.name)].breed!==w.breed));
    if(changes.length && !locked) update(next=>changes.forEach(w=>A.remember(next,w.name,w.breed)));
  }
  function track(handle,tracked){
    const k=connected(handle);
    if(!journal||!data.people[k]) return;
    const ids=CollectionScan.questMatches(journal.quests,tracked.map(t=>t.name).join('\n'))
      .filter(q=>!data.people[k].quests[q]);
    if(ids.length) update(next=>A.learn(next.people[k],ids,1),(view==='progress' || Panels.has('progress')) && selected!=='hunts');
  }
  function personPicker(current=connected(active)){
    return choose(people().map(([k,p])=>[k,p.name]),current,'Personnage');
  }
  function characters(){
    const body=modal('Personnages',button('Fermer',close));
    body.append(el('p','','Les personnages détectés restent en mémoire. Coche ceux à comparer dans Avancée. La recherche des objets inclut aussi les personnages décochés.'));
    for(const [k,p] of people()){
      const row=el('label','vline'),check=el('input');
      check.type='checkbox';check.checked=p.include;
      check.onchange=()=>{if(!update(next=>next.people[k].include=check.checked)) check.checked=!check.checked;};
      row.append(check);
      if(p.breed){const face=el('img','portrait');face.src='classes/'+p.breed+'.png';face.alt='';row.append(face);}
      const text=el('div','grow');
      text.append(el('b','',p.name),el('small','','Sac · '+stamp(p.dates.bag)+'   /   Banque · '+stamp(p.dates.bank)));
      row.append(text,el('span','quiet',windows.some(w=>w.name&&A.id(w.name)===k)?'En ligne':'Hors ligne'));
      body.append(row);
    }
    const row=el('div','vbar'),name=el('input');name.placeholder='Nom du personnage';name.maxLength=64;
    const add=button('Ajouter',()=>{
      if(update(next=>A.remember(next,name.value).include=true)) characters();
    },'primary');
    name.onkeydown=e=>{if(e.key==='Enter') add.click();};
    row.append(name,add);body.append(row);
  }
  function ready(action){
    if(!people().length){characters();return;}
    if(!journal){toast(failed||'Chargement des catalogues…');return;}
    action();
  }
  function empty(body,text){
    const box=el('div','vempty');box.append(el('p','',text));
    if(!people().length || (view==='progress' || Panels.has('progress'))&&!partyMembers().length) box.append(button('Choisir mes personnages',characters));
    body.append(box);
  }

  function artwork(path){
    const art=el('span','relic-art');
    const group=path==='six-sur-six.html';
    if(group) art.classList.add('gathered');
    const paths=group?Adventure.eggs.filter(e=>['Dofus Ocre','Dofus Turquoise','Dofus Ivoire','Dofus Ébène',
      'Dofus Émeraude','Dofus Pourpre'].includes(e.name)).map(e=>e.path):[path];
    for(const key of paths) if(relics[key]){
      const image=el('img');image.alt='';image.src=relics[key];art.append(image);
    }
    return art;
  }
  function progress(previousOrder){
    const body=$('questBody'),profiles=partyMembers(),query=Pocket.norm($('questQuery').value);
    body.replaceChildren();
    const hunting=selected==='hunts';
    $('eggsView').setAttribute('aria-pressed',selected!=='journal'&&!hunting);
    $('journalView').setAttribute('aria-pressed',selected==='journal');
    $('huntsView').setAttribute('aria-pressed',hunting);
    $('huntPanel').hidden=!hunting;
    $('scanQuests').hidden=hunting;
    $('questQuery').placeholder=hunting?'Archi, monstre ou zone…':'Rechercher…';
    if(hunting) return Hunts.draw(body,query);
    if(!journal) return empty(body,failed||'Chargement…');
    if(!selected){
      const legend=el('div','legend');
      for(const [tone,title] of Object.entries(tones)) legend.append(el('span','tone '+tone,title));
      body.append(legend);
      if(!profiles.length) empty(body,'Ajoute ou sélectionne les personnages de l’équipe pour les comparer.');
      const grid=el('div','egg-grid');
      Adventure.eggs.forEach(({name,path})=>{
        if(!query.split(' ').every(word=>Pocket.norm(name).includes(word))) return;
        const values=profiles.map(([,p])=>A.progress(p,path,journal.rules[path]));
        const {tone,started,done}=A.team(values);
        const tile=button('',()=>switchPage(path),'egg-card '+tone);
        const gem=artwork(path);
        const line=el('span','egg-caption');
        line.append(el('b','',name),el('small','tone',profiles.length?
          done+' / '+profiles.length+' terminés'+(tone==='some'?' · '+(started-done)+' en cours':''):'Aucun suivi'));
        tile.append(gem,line);
        tile.title=tones[tone];grid.append(tile);
      });
      if(!grid.children.length) empty(body,'Aucun Dofus trouvé.');
      body.append(grid);return;
    }
    const egg=Adventure.eggs.find(e=>e.path===selected),rule=journal.rules[selected];
    const line=el('div','vbar');
    if(egg){
      line.append(button('‹ Dofus',()=>switchPage('')),artwork(egg.path),el('h2','',egg.name));
      if(egg.name==='Dofus Ocre') line.append(button('Archimonstres',()=>switchPage('hunts')));
      line.append(button('Voir le guide ↗',()=>openGuide(egg)));
      body.append(line);
      if(rule.extra.length || !rule.steps.length) body.append(el('p','vnote',rule.extra.length?
        'À confirmer après les quêtes · '+rule.extra.join(' · '):'Obtention à indiquer manuellement pour chaque personnage.'));
    }
    if(!profiles.length) return empty(body,'Aucun personnage sélectionné.');
    body.append(el('p','vnote','Clique sur une case pour changer son état.   —  Non relevée     •  En cours     ✓  Terminée'));
    const table=el('table','quest-matrix'),head=table.createTHead().insertRow();
    head.append(el('th','','Quête'));
    for(const [key,p] of profiles){
      const cell=el('th'),title=el('b','',p.name);cell.append(title);
      if(egg){
        const v=A.progress(p,selected,rule);
        const o=choose([['','Auto'],[0,'Non commencé'],[1,'En cours'],[2,'Obtenu']],p.eggs[selected]??'','Obtention · '+p.name);
        o.onchange=()=>update(next=>{
          const map=next.people[key].eggs;
          if(o.value==='') delete map[selected];else map[selected]=+o.value;
        });
        cell.append(el('small','state'+v.state,(v.total?v.count+'/'+v.total+' · ':'')+(v.pending?'À confirmer':['Non relevé','En cours','Terminé'][v.state])),o);
      }else{
        const values=Object.values(p.quests);
        cell.append(el('small','',values.filter(v=>v===2).length+' terminées'));
      }
      head.append(cell);
    }
    const rows=table.createTBody();
    const list=Array.isArray(previousOrder)?previousOrder:(rule?rule.steps:Object.keys(journal.quests).map(Number).sort((a,b)=>
      Number(profiles.some(([,p])=>p.quests[b]>0))-Number(profiles.some(([,p])=>p.quests[a]>0)) ||
      journal.quests[a].localeCompare(journal.quests[b],'fr')).map(q=>[q]))
      .filter(group=>group.some(q=>Pocket.norm(journal.quests[q]).includes(query)));
    let cursor=0;
    const more=button('Afficher la suite',page,'vmore');
    function page(){
      for(const group of list.slice(cursor,cursor+100)){
        const tr=rows.insertRow(),title=tr.insertCell();
        if(group.length>1) title.append(el('small','','Une des '+group.length+' quêtes de classe ou variantes'));
        const select=group.length>1?choose(group.map(q=>[q,journal.quests[q]]),group[0],'Quête à renseigner'):null;
        if(select) title.append(select);else title.append(el('span','',journal.quests[group[0]]));
        title.append(Errands.cart(()=>select?+select.value:group[0],journal.quests[group[0]]));
        for(const [key,p] of profiles){
          const state=Math.max(...group.map(q=>p.quests[q]||0)),cell=tr.insertCell();
          const btn=button(['—','•','✓'][state],()=>{
            const scroll=[body.scrollTop,body.scrollLeft],loaded=cursor;
            if(update(next=>{
              const qs=next.people[key].quests;
              if(state===2) group.forEach(q=>delete qs[q]);
              else qs[select?+select.value:group[0]]=state+1;
            },false)){
              progress(list);
              for(let i=100;i<loaded;i+=100) body.querySelector('.vmore:not([hidden])')?.click();
              body.scrollTo(scroll[1],scroll[0]);
            }
          },'quest-state state'+state);
          accessible(btn,p.name+' · '+names[state]+' → '+names[(state+1)%3]);
          cell.append(btn);
        }
      }
      cursor+=100;more.hidden=cursor>=list.length;
    }
    page();body.append(table,more);
    if(!list.length && query) empty(body,'Aucune quête trouvée.');
  }
  function switchPage(key){
    selected=key;$('questQuery').value='';$('questBody').scrollTo(0,0);progress();
  }

  function locations(selected,includeWorn=false){
    return choose(Object.entries(A.places).filter(([k])=>includeWorn||k!=='worn'),selected,'Emplacement');
  }
  function edit(item,position){
    const person=personPicker(position?.person),place=locations(position?.place,true),n=quantity(position?.n??1,position?0:1);
    person.disabled=place.disabled=!!position;
    const stock=()=>data.people[person.value][place.value][item]||0;
    const apply=button('Enregistrer',()=>{
      if(!n.checkValidity() || n.value==='') return error('Indique une quantité entière.');
      if(update(next=>A.change(next.people[person.value],place.value,item,+n.value+(position?0:stock())))) close();
    },'primary');
    const body=modal(catalog.get(+item)?.name||'Objet #'+item,button('Annuler',close),apply);
    const info=el('p','vnote');
    body.append(label('Personnage',person),label('Emplacement',place),label(position?'Quantité totale':'Quantité à ajouter',n),info);
    if(position) info.textContent='La quantité remplace celle de cet emplacement. Mets 0 pour supprimer la ligne.';
    else{
      const sync=()=>info.textContent=A.places[place.value]+' · '+fmt(stock())+' en stock → '+fmt(stock()+(+n.value||0))+' après ajout';
      person.onchange=place.onchange=n.oninput=sync;sync();
    }
  }
  function lookup(parent,accept,initial=''){
    const input=el('input','lookup'),results=el('div','lookups');
    input.type='search';input.placeholder='Nom de l’objet…';input.value=initial;
    input.oninput=()=>{
      results.replaceChildren();
      const tokens=Pocket.norm(input.value).split(' ').filter(Boolean);
      if(!tokens.length) return;
      for(const row of catalog.values()){
        if(!tokens.every(t=>row.key.includes(t))) continue;
        results.append(button(row.name+' · '+kinds[row.kind],()=>accept(row.id)));
        if(results.children.length===30) break;
      }
      if(!results.children.length) results.append(el('p','','Aucun objet trouvé.'));
    };
    parent.append(input,results);input.oninput();input.focus();
  }
  function transfer(row,from){
    const dest=personPicker(people().find(([k])=>k!==from.person)?.[0]||from.person);
    const target=locations(dest.value===from.person&&from.place==='bag'?'bank':'bag');
    const n=quantity(from.n,1);n.max=from.n;
    const apply=button('Confirmer le déplacement',()=>{
      const src={person:from.person,place:from.place},to={person:dest.value,place:target.value};
      if(update(next=>A.move(next,src,to,row.id,+n.value))){close();toast('Stocks mis à jour.');}
    },'primary');
    const body=modal(row.name,button('Annuler',close),apply);
    body.append(el('p','vnote',from.name+' · '+A.places[from.place]+' · '+fmt(from.n)+' disponibles'),
      label('Vers le personnage',dest),label('Destination',target),label('Quantité à déplacer',n),
      el('p','','Fais d’abord le transfert dans DOFUS. Ta confirmation met à jour les deux stocks dans DofusPocket.'));
  }
  function history(){
    const body=modal('Derniers transferts',button('Fermer',close));
    for(const {from,to,item,n,now} of data.moves){
      const name=pos=>data.people[pos.person].name+' ('+A.places[pos.place]+')';
      const line=el('div','vline'),caption=el('div','grow');
      caption.append(el('b','',fmt(n)+' × '+(catalog.get(+item)?.name||'#'+item)),el('small','',name(from)+' → '+name(to)));
      line.append(caption,el('small','',stamp(now)));body.append(line);
    }
    if(!data.moves.length) body.append(el('p','','Aucun transfert enregistré.'));
  }
  function confirmClearStocks(){
    const rows=A.stock(data,catalog);
    if(!rows.length) return;
    const owners=new Set(rows.flatMap(r=>r.locations.map(l=>l.person)));
    const units=rows.reduce((sum,r)=>sum+r.total,0);
    const cancel=button('Annuler',close);
    const wipe=button('Vider tous les stocks',()=>{
      if(!update(A.clearStocks)) return;
      close();
      $('clearStock').click();
      toast('Tous les stocks ont été vidés.');
    },'destructive');
    const body=modal('Vider tous les stocks ?',cancel,wipe);
    body.append(el('p','vnote',plural(owners.size,'personnage')+' · '+plural(rows.length,'référence')+' · '+plural(units,'unité')),
      el('p','','Tous les objets enregistrés dans les banques, les sacs et les équipements portés seront supprimés de DofusPocket, même ceux masqués par les filtres.'),
      el('p','vwarn','Cette action est irréversible. Les objets en jeu, les personnages, les quêtes, les builds et l’historique des transferts restent intacts.'));
    cancel.focus();
  }
  function bank(){
    if(Patrimoine.draw()) return;
    const filter=$('whose'),current=filter.value;
    filter.replaceChildren(new Option('Tous les personnages',''),...people().map(([k,p])=>new Option(p.name,k)));
    if(data.people[current]) filter.value=current;
    const body=$('stockBody'),rows=A.stock(data,catalog,{person:filter.value,kind:$('whatStock').value,
      place:$('whereStock').value,query:$('stockQuery').value});
    $('wipeStock').disabled=locked || !people().some(([,p])=>Object.keys(A.places).some(place=>Object.keys(p[place]).length));
    $('stockTotal').textContent=plural(rows.length,'référence')+' · '+fmt(rows.reduce((s,r)=>s+r.total,0))+' unités · '+plural(people().length,'personnage')+' en mémoire';
    body.replaceChildren();
    if(!journal) return empty(body,failed||'Chargement…');
    if(!rows.length) return empty(body,!people().length?'Connecte tes personnages ou ajoute-les manuellement.':
      'Aucun objet ici. Scanne une page, ajoute un objet ou vérifie tes filtres.');
    let cursor=0;
    const more=button('Afficher la suite',page,'vmore');
    function page(){
      for(const row of rows.slice(cursor,cursor+60)){
        const card=el('div','stock-card'),line=el('div','vline');
        const add=button(row.name,()=>edit(row.id),'item-title');
        add.title='Ajouter à un autre emplacement';
        line.append(add,el('small','',kinds[row.kind]||''),el('b','stock-count',fmt(row.total)),button('+ Ajouter',()=>edit(row.id),'mini'),
          button(data.prices?.[row.id]==null?'Prix':fmt(data.prices[row.id])+' K/u',()=>Patrimoine.setPrice(row),'mini'));card.append(line);
        for(const loc of row.locations){
          const entry=el('div','vline');
          const owner=el('span','grow',loc.name);owner.title='Dernière mise à jour · '+stamp(loc.when);
          entry.append(owner,el('span','location '+loc.place,A.places[loc.place]),el('b','loc-amount',fmt(loc.n)));
          const pencil=button('',()=>edit(row.id,loc),'mini');pencil.innerHTML=icon('edit');accessible(pencil,'Modifier le stock');
          entry.append(pencil);
          if(loc.place!=='worn') entry.append(button('Déplacer',()=>transfer(row,loc),'mini'));
          card.append(entry);
        }
        body.append(card);
      }
      cursor+=60;
      if(cursor<rows.length) body.append(more);else more.remove();
    }
    page();
  }
  function draw(){
    if((view==='bank' || Panels.has('bank'))) bank();
    if((view==='progress' || Panels.has('progress'))) progress();
  }
  function init(){
    let saved,archive;
    try{saved=A.read(localStorage.getItem(A.key));}catch{locked=true;}
    try{if(window.pocketArchive) archive=A.read(window.pocketArchive);}catch{toast('Copie de sauvegarde illisible.');}
    if(archive && (!saved||archive.revision>saved.revision)){
      data=archive;locked=false;
      try{localStorage.setItem(A.key,JSON.stringify(data));}catch{locked=true;}
    }else if(saved) data=saved;
    if(locked) toast('Sauvegarde illisible, écriture suspendue.');
    Patrimoine.init();
    $('rosterBank').onclick=$('rosterProgress').onclick=characters;
    $('closeVault').onclick=close;
    $('vaultBox').onclose=()=>{Recorder.cancel();$('vaultContent').replaceChildren();$('vaultActions').replaceChildren();};
    $('scanStock').onclick=()=>ready(()=>Recorder.open(false));
    $('scanQuests').onclick=()=>ready(()=>Recorder.open(true));
    $('historyBank').onclick=history;
    $('wipeStock').onclick=confirmClearStocks;
    $('addStock').onclick=()=>ready(()=>lookup(modal('Ajouter un objet'),edit,$('stockQuery').value));
    $('eggsView').onclick=()=>switchPage('');
    $('journalView').onclick=()=>switchPage('journal');
    $('huntsView').onclick=()=>switchPage('hunts');
    Hunts.init(()=>{if(selected==='hunts') progress();});
    fetch('relics.json').then(r=>r.json()).then(images=>{
      relics=images;if((view==='progress' || Panels.has('progress'))&&selected!=='hunts') progress();
    }).catch(()=>toast('Images des Dofus indisponibles. Vérifie le dossier app.'));
    $('questQuery').oninput=()=>{progress();$('questBody').scrollTo(0,0);};
    for(const key of ['whose','whereStock','whatStock','stockQuery']) $(key).oninput=()=>{bank();$('stockBody').scrollTop=0;};
    $('clearStock').onclick=()=>{
      for(const key of ['whose','whereStock','whatStock','stockQuery']) $(key).value='';
      bank();$('stockBody').scrollTop=0;
    };
    Promise.all(['equipment','supplies','journal'].map(name=>fetch(name+'.json').then(r=>r.json())))
      .then(([gear,supplies,rules])=>{
        for(const [id,name,kind] of gear.concat(supplies)) catalog.set(id,{id,name,key:Pocket.norm(name),kind:kinds[kind]?kind:'gear'});
        journal=rules;draw();
      }).catch(()=>{failed='Le catalogue est incomplet. Extrais le ZIP complet.';draw();});
  }
  return {init,party,draw,track,modal,close,button,error,update,personPicker,choose,quantity,lookup,connected,label,
    get journal(){return journal;},get catalog(){return catalog;},get data(){return data;}};
})();
