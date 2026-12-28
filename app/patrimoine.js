'use strict';
const Patrimoine=(()=>{
  const E=Economy,A=Accounts;
  let page='stock',person='',query='',recipeQuery='',selection=null,recipes=[],times=1,latest,shopping=false;
  const btn=(...args)=>Vault.button(...args);
  const money=n=>fmt(n)+' K';
  const name=id=>Vault.catalog.get(id)?.name||'Objet #'+id;
  const player=id=>Vault.data.people[id]?.name||'Personnage inconnu';
  const field=(label,placeholder,value='')=>{
    const input=el('input');input.type='search';input.placeholder=placeholder;input.value=value;
    input.setAttribute('aria-label',label);return input;
  };
  function amount(n,label){
    const input=Vault.quantity(0);
    input.value=n??'';input.placeholder='Inconnu';input.max=2000000000;
    input.setAttribute('aria-label',label);return input;
  }
  function open(next){
    page=next;$('estateBody').scrollTop=0;
    if(view!=='bank'&&!Panels.has('bank')) show('bank');
    else Vault.draw();
  }
  function editBalances(id){
    const p=Vault.data.people[id],bag=amount(p.money?.bag,'Kamas en poche'),bank=amount(p.money?.bank,'Kamas en banque');
    const confirm=btn('Enregistrer',()=>{
      if(!bag.checkValidity()||!bank.checkValidity()) return Vault.error('Indique des nombres entiers positifs ou nuls.');
      if(Vault.update(next=>{
        for(const [place,f] of Object.entries({bag,bank})) E.balance(next.people[id],place,f.value===''?null:+f.value);
      })) Vault.close();
    },'primary');
    const body=Vault.modal('Kamas · '+p.name,btn('Annuler',Vault.close),confirm);
    body.append(Vault.label('En poche',bag),Vault.label('En banque',bank),
      el('p','vnote','Un champ vide reste inconnu. Si plusieurs personnages partagent une banque, renseigne son solde et son stock sur un seul personnage.'));
  }
  function setPrice(item){
    const value=amount(Vault.data.prices?.[item.id],'Prix unitaire');
    const confirm=btn('Enregistrer',()=>{
      if(!value.checkValidity()) return Vault.error('Vérifie ton prix unitaire.');
      if(Vault.update(next=>E.price(next,item.id,value.value===''?null:+value.value))) Vault.close();
    },'primary');
    const body=Vault.modal(item.name,btn('Annuler',Vault.close),confirm);
    body.append(Vault.label('Prix unitaire estimé en kamas',value),
      el('p','vnote','Ce prix vaut pour tous tes personnages. Laisse le champ vide pour retirer cette estimation.'));
    value.focus();value.select();value.onkeydown=e=>{if(e.key==='Enter') confirm.click();};
  }
  function summary(title,total,detail){
    const hero=el('div','estate-hero');
    hero.append(el('span','',title),el('strong','',total),el('small','',detail));
    return hero;
  }
  function portfolio(body){
    const data=Vault.data,profiles=Object.entries(data.people);
    if(!data.people[person]) person='';
    const filter=Vault.choose([['','Toute l’équipe'],...profiles.map(([id,p])=>[id,p.name])],person,'Patrimoine par personnage');
    filter.onchange=()=>{person=filter.value;draw();};
    const w=E.wealth(data,Vault.catalog,person),cashCount=Object.keys(w.people).length*2;
    const top=el('div','vbar');
    top.append(el('h2','','Patrimoine'),filter,btn('Personnages',()=>$('rosterBank').click(),'mini'));
    const missing=w.unpriced>0 || w.known<cashCount;
    body.append(top,summary(missing?'Estimation partielle':'Valeur estimée',money(w.total),
      w.known+' / '+cashCount+' soldes renseignés · '+w.unpriced+' références sans prix exclues'));
    const stats=el('div','estate-values');
    for(const [k,v] of [['Kamas',w.cash],['Équipements',w.categories.gear],['Ressources',w.categories.resource],['Consommables',w.categories.consumable]]){
      const cell=el('div');cell.append(el('small','',k),el('b','',money(v)));stats.append(cell);
    }
    body.append(stats);
    for(const [id,p] of Object.entries(w.people)){
      const row=el('div','vline'),text=el('div','grow'),q=data.people[id].money||{};
      const showAmount=n=>n==null?'—':money(n);
      text.append(el('b','',p.name),el('small','','Poche '+showAmount(q.bag)+' · Banque '+showAmount(q.bank)+' · Objets '+money(p.objects)));
      row.append(text,el('b','',money(p.cash+p.objects)),btn('Kamas',()=>editBalances(id),'mini'));
      body.append(row);
    }
    const search=field('Rechercher un prix','Rechercher un objet à estimer…',query),items=el('div');
    search.className='estate-search';
    body.append(search,items);
    const sorted=w.items.sort((a,b)=>a.value==null?b.value==null?0:1:b.value==null?-1:a.value>b.value?-1:a.value<b.value?1:0);
    function render(){
      query=search.value;
      const words=Pocket.norm(query).split(' ');
      const list=sorted.filter(r=>words.every(t=>Pocket.norm(r.name).includes(t)));
      items.replaceChildren();
      let cursor=0;
      const more=btn('Afficher la suite',next,'vmore');
      function next(){
        more.remove();
        for(const item of list.slice(cursor,cursor+50)){
          const row=el('div','vline'),info=el('div','grow');
          info.append(el('b','',item.name),el('small','',fmt(item.total)+' unités · '+(item.unit==null?'Prix inconnu':money(item.unit)+' / unité')));
          row.append(info,el('b','',item.unit==null?'—':money(item.value)),btn(item.unit==null?'Estimer':'Prix',()=>setPrice(item),'mini'));items.append(row);
        }
        cursor+=50;if(cursor<list.length) items.append(more);
      }
      next();
      if(!list.length) items.append(el('p','vnote',w.items.length?'Aucun résultat.':'Ajoute des objets ou scanne tes inventaires pour les valoriser.'));
    }
    search.oninput=render;render();
  }
  function chooseRecipe(r){
    selection=r;shopping=false;times=1;recipeQuery='';open('radar');
  }
  function detect(title){
    const id=E.unique(title,recipes),r=recipes.find(x=>x[0]===id);
    if(!r) return;
    latest=r;
    $('tabBank').classList.add('recipe-ready');
    if(page==='radar' && (view==='bank'||Panels.has('bank'))){
      if(!recipeQuery && selection?.[0]!==id) chooseRecipe(r);
    }else{
      const rows=E.radar(Vault.data,Vault.catalog,r[2].map(([item,n])=>({item,n})));
      toast('Radar · '+r[1]+' · '+rows.filter(it=>!it.missing).length+'/'+rows.length+' ingrédients disponibles');
    }
  }
  function radar(body){
    const top=el('div','vbar'),search=field('Nom de la recette','Chercher parmi '+fmt(recipes.length)+' recettes…',recipeQuery);
    const results=el('div','lookups');
    top.append(search,btn('Mes courses',()=>{shopping=true;selection=null;recipeQuery='';times=1;draw();},'mini'));
    if(latest) top.append(btn('Dernière recette',()=>chooseRecipe(latest),'mini'));
    body.append(top,results);
    search.oninput=()=>{
      recipeQuery=search.value;results.replaceChildren();
      if(!recipeQuery.trim()) return;
      const words=Pocket.norm(recipeQuery).split(' ');
      for(const r of recipes){
        if(words.every(t=>Pocket.norm(r[1]).includes(t))) results.append(btn(r[1],()=>chooseRecipe(r)));
        if(results.children.length>=10) break;
      }
      if(!results.children.length) results.append(el('small','','Aucune recette trouvée.'));
    };
    search.oninput();
    if(!shopping && !selection){
      body.append(el('p','vempty','Ouvre une fiche Recettes dans DOFUS, recherche un objet à fabriquer ou sélectionne tes courses.'));return;
    }
    const title=el('div','vbar');title.append(el('h2','',shopping?'Mes courses':selection[1]));
    const count=Vault.quantity(times,1);count.max=9999;count.setAttribute('aria-label','Nombre de fabrications');
    if(!shopping) title.append(el('span','quiet','Quantité'),count);
    const detail=el('div');body.append(title,detail);
    function render(){
      detail.replaceChildren();
      if(!count.checkValidity()||!count.value) return;
      times=+count.value;
      const index=shopping?[...Vault.catalog].map(([id,c])=>[id,c.name]):[];
      const items=shopping?settings.list.map(r=>({name:r.name,n:r.need,item:E.unique(r.name,index)})):
        selection[2].map(([item,n])=>({item,n}));
      if(!items.length){detail.append(el('p','vnote','Ta liste de courses est vide.'));return;}
      const rows=E.radar(Vault.data,Vault.catalog,items,times);
      const needed=rows.filter(r=>r.missing);
      const total=rows.reduce((sum,r)=>sum+r.need,0),short=needed.reduce((sum,r)=>sum+r.missing,0);
      const actions=el('div','vbar');
      const copy=btn('Copier les manquants',async()=>{
        try{await Panels.copy(needed.map(r=>r.missing+' x '+r.name+'.').join('\n'));toast('Manquants copiés.');}
        catch{toast('Copie indisponible.');}
      });
      const add=btn('Ajouter aux courses',()=>{
        settings.list=Pocket.merge(settings.list,needed.map(r=>({name:r.name,need:r.missing,have:0,before:0})));
        save();drawList();show('list');
      },'primary');
      add.disabled=copy.disabled=!needed.length;
      actions.append(copy);if(!shopping) actions.append(add);
      detail.append(summary(needed.length?'À réunir':'Tout est disponible',fmt(short)+' / '+fmt(total)+' unités',
        'Sacs et banques de tous les personnages · Équipement porté exclu'),actions);
      for(const r of rows.sort((a,b)=>Number(!!b.missing)-Number(!!a.missing))){
        const row=el('div','vline'),info=el('div','grow');
        const title=btn(r.name,async()=>{try{await Panels.copy(r.name);toast('Nom copié.');}catch{toast('Copie indisponible.');}},'item-title');
        title.title='Copier le nom';
        info.append(title,el('small','',r.locations.map(l=>l.name+' · '+A.places[l.place]+' × '+fmt(l.n)).join('  /  ')||
          (r.item?'Aucun exemplaire enregistré':'Nom à vérifier')));
        row.append(info,el('span','',fmt(r.have)+' / '+fmt(r.need)),el('b',r.missing?'estate-missing':'accent',r.missing?'Manque '+fmt(r.missing):'Disponible'));
        detail.append(row);
      }
    }
    count.oninput=render;render();
  }
  function correct(event,index){
    const i=event.issues[index],n=Vault.quantity(i.n,1);
    const choices=Vault.choose((i.options||[i.item]).map(id=>[id,name(id)]),i.item,'Objet reconnu');
    const confirm=btn('Appliquer',()=>{
      if(!n.value||!n.checkValidity()) return Vault.error('Indique une quantité entière positive.');
      if(Vault.update(data=>E.correct(data,event.id,index,+choices.value,+n.value))) Vault.close();
    },'primary');
    const target=Vault.modal('Vérifier la lecture',btn('Annuler',Vault.close),confirm);
    target.append(el('p','vnote',(i.from?player(i.from)+' → ':'')+player(i.to)+' · Cette ligne n’a pas été ajoutée.'),
      Vault.label('Objet',choices),Vault.label('Quantité',n));
    Vault.lookup(target,id=>{choices.add(new Option(name(id),id));choices.value=id;});
  }
  function activity(body){
    body.append(el('h2','','Suivi automatique'));
    const options=el('div','vbar estate-options');
    for(const [key,title] of [['monitorLoot','Butin'],['monitorTrade','Échanges'],['monitorRecipe','Recettes']]){
      const label=el('label'),check=el('input');check.type='checkbox';check.checked=settings[key];
      check.onchange=()=>{settings[key]=check.checked;save();MarketWatch.restart();};
      label.append(check,title);options.append(label);
    }
    body.append(options,el('p','vnote','Laisse le bilan de combat ouvert et le chat visible après un échange. Les lectures incertaines sont signalées ici. Les corrections ne modifient que DofusPocket.'));
    const records=Vault.data.activity||[];
    if(!records.length) body.append(el('p','vempty','Aucun mouvement automatique enregistré.'));
    for(const event of records){
      const card=el('div','stock-card'),bar=el('div','vbar');
      bar.append(el('b','grow',event.type==='trade'?'Échange confirmé':'Fin de combat'),el('small','',new Date(event.now).toLocaleString('fr-CH')));
      if(event.undone||event.closed) bar.append(el('small','',event.undone?'Annulé':'Archivé'));
      else if(event.applied.length) bar.append(btn('Annuler',e=>{
        const button=e.currentTarget;
        if(!button.dataset.confirm){button.dataset.confirm='1';button.textContent='Confirmer';return;}
        Vault.update(next=>E.undo(next,event.id));
      },'mini'));
      card.append(bar);
      for(const {who,item,before,after} of event.applied){
        const line=el('div','vline'),delta=after-before;
        line.append(el('span','grow',player(who)+' · '+(item?name(item):'Kamas')),el('b',delta>0?'accent':'estate-missing',(delta>0?'+':'')+fmt(delta)));card.append(line);
      }
      for(const [index,i] of event.issues.entries()){
        const line=el('div','vline');
        line.append(el('span','grow estate-missing',(i.resolved?'Corrigé':'À vérifier')+' · '+(i.from?player(i.from)+' → ':'')+player(i.to)+' · '+i.n+' × '+(i.item?name(i.item):'Kamas')+' · '+i.reason));
        if(!i.resolved && !i.applied && !event.closed && !event.undone && i.item)
          line.append(btn('Vérifier',()=>correct(event,index),'mini'));
        card.append(line);
      }
      body.append(card);
    }
  }
  function draw(){
    for(const b of all('[data-bank]')) b.setAttribute('aria-pressed',b.dataset.bank===page);
    const body=$('estateBody');body.hidden=page==='stock';$('bankStock').hidden=!body.hidden;
    if(body.hidden) return false;
    body.replaceChildren();
    if(!Vault.journal) body.append(el('p','','Chargement…'));
    else ({portfolio,radar,activity})[page](body);
    return true;
  }
  function init(){
    for(const b of all('[data-bank]')) b.onclick=()=>{
      if(b.dataset.bank==='radar'){
        $('tabBank').classList.remove('recipe-ready');
        if(latest) return chooseRecipe(latest);
      }
      open(b.dataset.bank);
    };
    $('listRadar').onclick=()=>{shopping=true;selection=null;recipeQuery='';times=1;open('radar');};
    fetch('recipes.json').then(r=>r.json()).then(list=>{
      recipes=list;if(page==='radar') Vault.draw();
    }).catch(()=>toast('Catalogue de recettes indisponible.'));
  }
  return {init,draw,detect,setPrice};
})();
