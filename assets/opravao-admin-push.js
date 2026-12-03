(()=>{
 const panel=document.createElement('div');panel.className='panel';panel.innerHTML='<h3>Upozornění na mobil</h3><p>Nové poptávky a registrace řemeslníků i při zavřeném webu. Zapnutí platí pro tento telefon nebo prohlížeč.</p><div class="actions"><button type="button" class="button" id="enablePush">Zapnout upozornění</button><button type="button" class="button alt" id="testPush">Poslat zkušební oznámení</button><button type="button" class="button alt" id="disablePush">Vypnout na tomto zařízení</button></div><p id="pushNotice" role="status"></p>';
 document.querySelector('#settings').prepend(panel);
 const notice=document.querySelector('#pushNotice');
 const supported='serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
 const call=async body=>{await ensureSession();const r=await fetch(URL+'/functions/v1/opravao-push',{method:body?'POST':'GET',headers:{apikey:KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Uložení se nezdařilo.');return j;};
 const reg=()=>navigator.serviceWorker.register('/opravao-push-sw.js',{scope:'/'}).then(async r=>{if(r.active)return r;await new Promise((resolve,reject)=>{const worker=r.installing||r.waiting;if(!worker)return reject(Error('Oznámení se nepodařilo připravit.'));worker.addEventListener('statechange',()=>{if(worker.state==='activated')resolve();if(worker.state==='redundant')reject(Error('Oznámení se nepodařilo připravit.'));});});return r;});
 const keyBytes=key=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
 async function action(fn){try{notice.textContent='Zpracovávám…';await fn();}catch(e){notice.textContent=e.message;} }
 document.querySelector('#enablePush').onclick=()=>action(async()=>{
  if(!supported)throw Error('Tento prohlížeč oznámení nepodporuje. Na Androidu otevřete administraci v Chromu; na iPhonu přidejte web na plochu.');
  const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('Oznámení nejsou povolená. Povolte je v nastavení webu v prohlížeči.');
  const cfg=await call(),r=await reg();let sub=await r.pushManager.getSubscription();if(!sub)sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(cfg.publicKey)});
  await call({action:'subscribe',subscription:sub.toJSON()});notice.textContent='Zapnuto na tomto zařízení pro nové poptávky i registrace. Vyzkoušejte zkušební oznámení.';
 });
 document.querySelector('#testPush').onclick=()=>action(async()=>{if(!supported)throw Error('Prohlížeč oznámení nepodporuje.');const sub=await(await reg()).pushManager.getSubscription();if(!sub)throw Error('Nejprve zapněte upozornění.');const result=await call({action:'test',endpoint:sub.endpoint});if(!result.sent)throw Error('Zkušební oznámení nebylo odesláno. Zkuste upozornění vypnout a znovu zapnout.');notice.textContent='Zkušební oznámení předáno k doručení. Zkontrolujte telefon.';});
 document.querySelector('#disablePush').onclick=()=>action(async()=>{if(!supported)throw Error('Prohlížeč oznámení nepodporuje.');const sub=await(await reg()).pushManager.getSubscription();if(sub){await call({action:'unsubscribe',subscription:sub.toJSON()});await sub.unsubscribe();}notice.textContent='Upozornění na tomto zařízení jsou vypnutá.';});
 if(!supported)notice.textContent='Otevřete administraci v podporovaném mobilním prohlížeči.';
 // Remove obsolete notifications only after a successful authenticated dashboard load.
 async function syncNotifications(){
  if(!supported||!session)return;
  try{
   const registration=await navigator.serviceWorker.getRegistration('/');
   if(!registration)return;
   const notifications=await registration.getNotifications();
   for(const notification of notifications){
    const match=/^opravao-([-a-f0-9]{36})$/i.exec(notification.tag||'');
    if(!match)continue;
    const lead=leads.find(row=>row.id===match[1]);
    const partner=partners.find(row=>row.id===match[1]);
    if(lead&&(lead.status!=='new'||lead.archived_at||archivedLeadIds().includes(lead.id))||partner&&(partner.status!=='pending'||partner.archived_at))notification.close();
   }
  }catch{/* Notification cleanup must not interrupt the dashboard. */}
 }
 window.opravaoPush={syncNotifications};
 // Resolve both already-loaded records and records arriving after sign-in.
 const params=new URLSearchParams(location.search),id=params.get('push_id'),kind=params.get('push_kind');
 if(/^[-a-f0-9]{36}$/i.test(id||'')&&['lead','partner'].includes(kind)){
  let resolved=false;
  const resolveTarget=()=>{
   if(resolved||!session||!document.querySelector('#login').classList.contains('hidden'))return;
   const rows=kind==='lead'?leads:partners;
   if(!rows.some(row=>row.id===id))return;
   resolved=true;observer.disconnect();
   if(kind==='lead'){
    for(const selector of ['#searchLead','#filterStatus','#filterLocation']){const field=document.querySelector(selector);if(field)field.value='';}
   }else{
    partnerOriginFilter='all';partnerRegionFilter='';partnerSearchQuery='';
    for(const selector of ['#partnerRegionFilter','#partnerSearch']){const field=document.querySelector(selector);if(field)field.value='';}
   }
   go(kind==='lead'?'requests':'partners');
   const attr=kind==='lead'?'data-save-lead':'data-psave';
   const row=document.querySelector('['+attr+'="'+id+'"]')?.closest('tr');
   if(row){row.style.outline='3px solid #ed7b28';row.scrollIntoView({block:'center',behavior:'smooth'});}
   syncNotifications();
  };
  const observer=new MutationObserver(resolveTarget);
  observer.observe(document.querySelector('main')||document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  resolveTarget();
 }
})();
