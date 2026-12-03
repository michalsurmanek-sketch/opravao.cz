(()=>{
 const panel=document.querySelector('#archivedLeadPanel'),body=document.querySelector('#leadRows');
 if(!panel||!body)return;
 const selected=new Set(),trashSelected=new Set();let busy=false,migrating=false,signature='';
 const activeRows=()=>[...body.querySelectorAll('[data-save-lead]')].map(button=>leads.find(row=>row.id===button.dataset.saveLead)).filter(Boolean);
 const trashRows=()=>leads.filter(row=>row.archived_at);
 const bar=document.createElement('div');bar.className='trash-toolbar';
 bar.innerHTML='<label><input type="checkbox" id="selectAllLeads"> Označit vše zobrazené</label><span id="leadSelectionCount" role="status">Vybráno: 0</span><button type="button" class="button alt" data-trash-action="archive">Do koše vybrané</button>';
 document.querySelector('#leadFilterSummary').after(bar);
 const style=document.createElement('style');style.textContent='.trash-toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 0}.trash-toolbar label,.trash-item label{display:flex;align-items:center;gap:10px;min-height:44px}.trash-toolbar input,.trash-item input,.lead-select{width:20px!important;height:20px;flex-shrink:0}.trash-item{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px;border-bottom:1px solid #ddd}.trash-item label{flex:1;min-width:180px}.trash-item small{display:block;color:#656565}.trash-danger{background:#a82d22!important;color:white!important}.lead-select-label{display:flex;gap:8px;align-items:center;margin-bottom:8px}#archivedLeadPanel{padding:14px;background:#fff7ef;border:1px solid #ead7c5;border-radius:12px}';document.head.append(style);
 function updateSelection(){
  const visible=new Set(activeRows().map(x=>x.id));for(const id of selected)if(!visible.has(id))selected.delete(id);
  const all=document.querySelector('#selectAllLeads');all.checked=!!visible.size&&selected.size===visible.size;all.indeterminate=selected.size>0&&selected.size<visible.size;all.disabled=busy||!visible.size;
  document.querySelector('#leadSelectionCount').textContent='Vybráno: '+selected.size;
  bar.querySelector('button').disabled=busy||!selected.size;
  body.querySelectorAll('[data-select-lead]').forEach(input=>{input.checked=selected.has(input.dataset.selectLead);input.disabled=busy;});
 }
 function decorate(){
  for(const button of body.querySelectorAll('[data-save-lead]')){
   const cell=button.closest('tr')?.querySelector('td');if(!cell||cell.querySelector('[data-select-lead]'))continue;
   const label=document.createElement('label');label.className='lead-select-label';
   const input=document.createElement('input');input.type='checkbox';input.className='lead-select';input.dataset.selectLead=button.dataset.saveLead;input.setAttribute('aria-label','Označit poptávku');label.append(input,document.createTextNode('Vybrat'));cell.prepend(label);
  }
  updateSelection();
 }
 function render(){
  const rows=trashRows(),ids=new Set(rows.map(x=>x.id));for(const id of trashSelected)if(!ids.has(id))trashSelected.delete(id);
  panel.innerHTML='<h3>Koš poptávek ('+rows.length+')</h3><p>Položky lze obnovit. Trvalé smazání nelze vrátit.</p>'+(rows.length?'<div class="trash-toolbar"><label><input type="checkbox" id="selectAllTrash"> Označit vše</label><span role="status">Vybráno: '+trashSelected.size+'</span><button class="button alt" data-trash-action="restore">Obnovit vybrané</button><button class="button trash-danger" data-trash-action="delete">Smazat vybrané</button><button class="button alt" data-trash-action="restore-all">Obnovit vše</button><button class="button trash-danger" data-trash-action="delete-all">Vysypat koš</button></div>'+rows.map(row=>'<div class="trash-item"><label><input type="checkbox" data-select-trash="'+esc(row.id)+'" '+(trashSelected.has(row.id)?'checked':'')+'><span><strong>'+esc(row.name||row.email||'Zákazník')+'</strong><small>'+esc(row.payload?.repairType||'Oprava')+' · '+esc(row.place||'')+' · '+esc(when(row.created_at))+'</small></span></label><div class="actions"><button class="button alt" data-trash-action="restore" data-trash-id="'+esc(row.id)+'">Obnovit</button><button class="button trash-danger" data-trash-action="delete" data-trash-id="'+esc(row.id)+'">Smazat trvale</button></div></div>').join(''):'<p>Koš je prázdný.</p>');
  const all=panel.querySelector('#selectAllTrash');if(all){all.checked=trashSelected.size===rows.length;all.indeterminate=trashSelected.size>0&&trashSelected.size<rows.length;}
  panel.querySelectorAll('button,input').forEach(el=>{el.disabled=busy||(!el.dataset.trashId&&['restore','delete'].includes(el.dataset.trashAction)&&!trashSelected.size);});
  signature=rows.map(x=>x.id).join('|');
 }
 async function run(action,ids,ask=true){
  if(busy||!ids.length)return;
  const deleting=action==='delete_leads';
  const verb=deleting?'Trvale smazat':action==='restore_leads'?'Obnovit':'Přesunout do koše';
  if(ask&&!confirm(verb+' '+ids.length+' poptávek?'+(deleting?' Smaže se i jejich komunikace. Tuto akci nelze vrátit.':'')))return;
  busy=true;updateSelection();render();let succeeded=[],failed=[];
  try{
   for(let i=0;i<ids.length;i+=25){
    const result=await api('',{action,ids:ids.slice(i,i+25),...(deleting?{confirm:true}:{})},'POST');
    succeeded.push(...(result.succeeded||[]));failed.push(...(result.failed||[]));
    for(const id of result.succeeded||[]){selected.delete(id);trashSelected.delete(id);}
   }
  }catch(error){failed.push({message:error.message});}
  finally{
   try{await refresh()}catch(error){failed.push({message:'Seznam se nepodařilo obnovit: '+error.message});}
   busy=false;decorate();render();
   msg('#leadNotice','Dokončeno: '+succeeded.length+' z '+ids.length+'.'+(failed.length?' Neprovedené změny: '+failed.length+'. '+failed.map(x=>x.message).filter((x,i,a)=>a.indexOf(x)===i).join(' '):''),!!failed.length);
  }
  return succeeded;
 }
 document.addEventListener('change',event=>{
  const el=event.target;
  if(el.dataset.selectLead){el.checked?selected.add(el.dataset.selectLead):selected.delete(el.dataset.selectLead);updateSelection();}
  if(el.id==='selectAllLeads'){selected.clear();if(el.checked)activeRows().forEach(x=>selected.add(x.id));updateSelection();}
  if(el.dataset.selectTrash){el.checked?trashSelected.add(el.dataset.selectTrash):trashSelected.delete(el.dataset.selectTrash);render();}
  if(el.id==='selectAllTrash'){trashSelected.clear();if(el.checked)trashRows().forEach(x=>trashSelected.add(x.id));render();}
 });
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-trash-action]');if(!button)return;
  const action=button.dataset.trashAction;
  const ids=button.dataset.trashId?[button.dataset.trashId]:action==='archive'?[...selected]:action.endsWith('-all')?trashRows().map(x=>x.id):[...trashSelected];
  run(action==='archive'?'archive_leads':action.startsWith('restore')?'restore_leads':'delete_leads',ids);
 });
 async function migrateLegacy(){
  if(migrating||busy||!session||!leads.length)return;
  let ids;try{ids=JSON.parse(localStorage.getItem(archivedLeadKey)||'[]')}catch{return;}
  if(!Array.isArray(ids)||!ids.length)return;
  migrating=true;
  const known=new Set(leads.map(x=>x.id)),pending=ids.filter(id=>known.has(id)&&!leads.find(x=>x.id===id).archived_at);
  try{
   const done=pending.length?await run('archive_leads',pending,false):[];
   const saved=new Set(done||[]);
   const remaining=ids.filter(id=>!saved.has(id)&&!leads.find(x=>x.id===id)?.archived_at);
   if(remaining.length)localStorage.setItem(archivedLeadKey,JSON.stringify(remaining));else localStorage.removeItem(archivedLeadKey);
  }finally{migrating=false;}
 }
 function updateCounts(){
  const button=document.querySelector('#showArchivedLeads');button.textContent=(panel.hidden?'Zobrazit koš':'Skrýt koš')+' ('+trashRows().length+')';
  if(!panel.hidden&&signature!==trashRows().map(x=>x.id).join('|'))render();
  setTimeout(migrateLegacy,0);
 }
 window.opravaoTrash={render,updateCounts};
 new MutationObserver(decorate).observe(body,{childList:true,subtree:true});
 decorate();updateCounts();
})();
