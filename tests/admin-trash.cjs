const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let handler,admin=true,archived=true,linked=false,exists=true,deleted=0,patched=0;
const id='00000000-0000-0000-0000-000000000001';
const ctx={Deno:{env:{get:k=>'test'},serve:fn=>handler=fn},URL,Response,Request,console,fetch:async(url,opts={})=>{
 if(url.includes('/auth/v1/user'))return Response.json({email:admin?'michalsurmanek@seznam.cz':'other@example.com',email_confirmed_at:'2026-01-01'});
 if(url.includes('plotao_leads?')){
  assert.match(url,/source=eq.opravao.cz/);
  if(opts.method==='DELETE'){assert.match(url,/archived_at=not.is.null/);deleted++;return Response.json([{id}]);}
  if(opts.method==='PATCH'){patched++;return Response.json([{id}]);}
  return Response.json(exists?[{id,archived_at:archived?'2026-01-01':null}]:[]);
 }
 if(url.includes('opravao_admin_audit'))return Response.json([]);
 return Response.json(linked?[{id}]:[]);
}};
vm.runInNewContext(fs.readFileSync('supabase/functions/opravao-admin/index.ts','utf8'),ctx);
const call=body=>handler(new Request('https://example.test',{method:'POST',headers:{Origin:'https://opravao.cz',Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify(body)}));
(async()=>{
 admin=false;assert.equal((await call({action:'delete_leads',ids:[id],confirm:true})).status,403);admin=true;
 assert.equal((await call({action:'delete_leads',ids:[id]})).status,422);
 assert.equal((await call({action:'archive_leads',ids:['bad']})).status,422);
 assert.equal((await call({action:'archive_leads',ids:[]})).status,422);
 assert.equal((await call({action:'archive_leads',ids:Array(101).fill(id)})).status,422);
 archived=false;let r=await(await call({action:'delete_leads',ids:[id],confirm:true})).json();assert.equal(r.failed.length,1);assert.equal(deleted,0);
 archived=true;linked=true;r=await(await call({action:'delete_leads',ids:[id],confirm:true})).json();assert.equal(r.failed.length,1);assert.equal(deleted,0);
 linked=false;exists=false;r=await(await call({action:'delete_leads',ids:[id],confirm:true})).json();assert.equal(r.failed.length,1);assert.equal(deleted,0);
 exists=true;r=await(await call({action:'delete_leads',ids:[id,id],confirm:true})).json();assert.equal(r.succeeded.length,1);assert.equal(deleted,1);
 for(const action of ['archive_leads','restore_leads']){r=await(await call({action,ids:[id]})).json();assert.equal(r.succeeded.length,1);}
 assert.equal(patched,2);
 console.log('PASS: authorization, source isolation, trash-only deletion, confirmation, linked history protection, archive/restore and input limits');
})().catch(e=>{console.error(e);process.exitCode=1});
