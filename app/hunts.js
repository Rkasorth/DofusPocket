'use strict';
// Soul stones can be traded between characters, so the collection is shared.
const Hunts=(()=>{
  let rows,failed=false;
  function init(refresh){
    const step=$('huntStep');
    step.add(new Option('Toutes les zones',''));
    step.add(new Option('Dofus Ocre','ocre'));
    for(let i=4;i<=18;i++) step.add(new Option('Ocre · Étape '+i,i));
    step.add(new Option('Vulkania','0'));
    $('huntStatus').onchange=step.onchange=()=>{refresh();$('questBody').scrollTop=0;};
    fetch('archis.json').then(r=>r.json()).then(list=>{
      rows=list.map(([id,name,base,stage,areas])=>({id,name,base,stage,areas,
        key:Pocket.norm([name,base,...areas].join(' '))}));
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
    const mode=$('huntStatus').value,step=$('huntStep').value;
    const matches=n=>!mode || (mode==='missing'?n===0:mode==='extra'?n>1:n>0);
    let size=0;
    function count(){
      $('huntCount').textContent=plural(size,'résultat');
      if(!size) body.append(el('p','vempty','Aucun archimonstre pour ces filtres.'));
    }
    const words=query.split(' ');
    for(const {id,name,base,stage,areas,key} of rows){
      const amount=()=>Vault.data.captures[id]||0;
      if(step && (step==='ocre'?!stage:step!==String(stage)) || !matches(amount()) || !words.every(w=>key.includes(w))) continue;
      size++;
      const row=el('div','vline hunt-row'),check=el('input'),info=el('div','grow'),qty=Vault.quantity(amount());
      check.type='checkbox';accessible(check,'Capturé · '+name);
      const title=el('label','',name);check.id='hunt-'+id;title.htmlFor=check.id;
      info.append(title,el('small','',base+' · '+areas.join(', ')));
      const stepName=el('span','hunt-tag',stage?'Étape '+stage:'Vulkania');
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
          if(!matches(value)){row.remove();size--;count();return;}
        }
        paint();
      }
      qty.onchange=()=>save(qty.valueAsNumber);
      qty.onkeydown=e=>{if(e.key==='Enter') qty.blur();};
      qty.onfocus=()=>qty.select();
      check.onchange=()=>save(check.checked?1:0);
      paint();row.append(check,info,stepName,less,qty,more);body.append(row);
    }
    count();
  }
  return {init,draw};
})();
