'use strict';
// Soul stones can be traded between characters, so the collection is shared.
const Hunts=(()=>{
  let rows,zones,failed=false;
  function init(refresh){
    const zone=$('huntZone');
    zone.add(new Option('Toutes les zones',''));
    zone.add(new Option('Dofus Ocre','ocre'));
    zone.add(new Option('Vulkania','vulkania'));
    $('huntStatus').onchange=zone.onchange=()=>{refresh();$('questBody').scrollTop=0;};
    fetch('archis.json').then(r=>r.json()).then(list=>{
      const byZone=new Map(),order=new Intl.Collator('fr',{sensitivity:'base'});
      rows=list.map(([id,name,base,stage,areas])=>({id,name,base,stage,areas}));
      rows.sort((a,b)=>order.compare(a.name,b.name));
      for(const row of rows) for(const area of new Set(row.areas)){
        if(!byZone.has(area)) byZone.set(area,[]);
        byZone.get(area).push({...row,key:Pocket.norm([row.name,row.base,area].join(' '))});
      }
      zones=[...byZone].sort(([a],[b])=>order.compare(a,b));
      const group=el('optgroup');group.label='Zones d’apparition';
      for(const [area] of zones) group.append(new Option(area,area));
      zone.append(group);
      Alerts.names(rows);
      refresh();
    }).catch(()=>{failed=true;refresh();});
  }
  function summary(){
    let ocre=0,island=0,sum=0;
    for(const {id,stage} of rows){
      const n=Vault.data.captures[id]||0;
      if(n){sum+=n;if(stage) ocre++;else island++;}
    }
    const max=rows.filter(r=>r.stage).length;
    $('huntOcre').textContent=ocre+' / '+max;
    $('huntBar').max=max;$('huntBar').value=ocre;
    $('huntIsland').textContent=island+' / '+(rows.length-max);
    $('huntTotal').textContent=fmt(sum);
    $('huntExtras').textContent=fmt(sum-ocre-island);
  }
  function draw(body,query){
    if(!rows) return body.append(el('p','vnote',failed?'Catalogue indisponible. Vérifie le dossier app.':'Chargement des archimonstres…'));
    summary();
    const mode=$('huntStatus').value,zone=$('huntZone').value,words=query.split(' ');
    const matches=n=>!mode || (mode==='missing'?n===0:mode==='extra'?n>1:n>0);
    // One capture record can appear under several areas. Refresh every copy,
    // while totals and the search count always use unique monster IDs.
    const views=new Map();
    function count(){
      $('huntCount').textContent=plural(views.size,'archimonstre');
      if(!views.size) body.append(el('p','vempty','Aucun archimonstre pour ces filtres.'));
    }
    for(const [area,entries] of zones){
      if(zone && zone!=='ocre' && zone!=='vulkania' && zone!==area) continue;
      const visible=entries.filter(r=>(zone!=='ocre'||r.stage) && (zone!=='vulkania'||!r.stage) &&
        matches(Vault.data.captures[r.id]||0) && words.every(w=>r.key.includes(w)));
      if(!visible.length) continue;
      const section=el('div','hunt-zone'),head=el('h3'),total=el('span');
      head.append(area,total);section.append(head);body.append(section);
      function update(){
        const kept=visible.filter(r=>matches(Vault.data.captures[r.id]||0));
        if(!kept.length){section.remove();return;}
        total.textContent=kept.filter(r=>Vault.data.captures[r.id]).length+' / '+kept.length;
      }
      update();
      for(const r of visible) addRow(r,section,update);
    }
    count();
    function addRow({id,name,base,areas},section,update){
      const amount=()=>Vault.data.captures[id]||0;
      if(!views.has(id)) views.set(id,[]);
      const copies=views.get(id);
      const row=el('div','vline hunt-row'),check=el('input'),info=el('div','grow'),qty=Vault.quantity(amount());
      check.type='checkbox';accessible(check,'Capturé · '+name);
      const title=el('label','',name);row.dataset.monster=id;check.id='hunt-'+id+'-'+copies.length;title.htmlFor=check.id;
      info.append(title,el('small','',base));
      if(areas.length>1){
        const locations=el('span','hunt-tag',areas.length+' zones');
        locations.title=areas.join(' · ');info.append(locations);
      }
      const less=Vault.button('−',()=>save(amount()-1),'mini'),more=Vault.button('+',()=>save(amount()+1),'mini');
      accessible(less,'Retirer une capture · '+name);accessible(more,'Ajouter une capture · '+name);
      accessible(qty,'Captures · '+name);
      function paint(){
        const n=amount();
        check.checked=!!n;qty.value=n;less.disabled=!n;more.disabled=n>=Pocket.MAX;
        row.classList.toggle('caught',!!n);
      }
      function save(value){
        if(!Number.isInteger(value)||value<0||value>Pocket.MAX){paint();toast('Indique un nombre entier positif ou zéro.');return;}
        if(value!==amount() && Vault.update(next=>Accounts.capture(next,id,value),false)){
          summary();
          for(const refresh of copies) refresh();
          if(!matches(value)){views.delete(id);count();}
          return;
        }
        paint();
      }
      qty.onchange=()=>save(qty.valueAsNumber);
      qty.onkeydown=e=>{if(e.key==='Enter') qty.blur();};
      qty.onfocus=()=>qty.select();
      check.onchange=()=>save(check.checked?1:0);
      copies.push(()=>{if(matches(amount())) paint();else row.remove();update();});
      paint();row.append(check,info,less,qty,more);section.append(row);
    }
  }
  return {init,draw};
})();
