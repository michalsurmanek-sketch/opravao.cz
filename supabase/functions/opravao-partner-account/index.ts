const origins = new Set(['https://opravao.cz', 'https://www.opravao.cz']);
const fields = 'id,company_name,contact_name,email,phone,ico,regions,repair_types,website,status,active';
export async function handle(req: Request) {
 const origin = req.headers.get('origin') || '';
 const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origins.has(origin)?origin:'null','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'GET,PATCH,OPTIONS','Vary':'Origin'}});
 if (!origins.has(origin)) return reply({error:'origin_not_allowed'},403);
 if (req.method === 'OPTIONS') return reply({ok:true});
 if (!['GET','PATCH'].includes(req.method)) return reply({error:'method_not_allowed'},405);
 const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if (!base || !key) return reply({error:'server_config'},500);
 const token = req.headers.get('authorization') || '';
 if (!/^Bearer\s+\S+$/i.test(token)) return reply({error:'unauthorized'},401);
 try {
  const auth = await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:token}});
  if (!auth.ok) return reply({error:'unauthorized'},401);
  const user = await auth.json();
  if (!user.email_confirmed_at || !user.email) return reply({error:'email_not_verified'},403);
  // Exact equality, never a caller-supplied partner ID or editable user metadata.
  const query = new URLSearchParams({email:'eq.'+user.email.toLowerCase(),archived_at:'is.null',select:fields});
  const headers = {apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const profiles = await fetch(base+'/rest/v1/opravao_partners?'+query,{headers});
  if (!profiles.ok) throw Error('profiles');
  const rows = await profiles.json();
  if (rows.length !== 1) return reply({error:rows.length?'ambiguous_profile':'profile_not_found'},409);
  let profile = rows[0];
  if (req.method === 'PATCH') {
   if (!req.headers.get('content-type')?.startsWith('application/json')) return reply({error:'json_required'},415);
   const text = await req.text();
   if (text.length > 12000) return reply({error:'body_too_large'},413);
   let body; try {body=JSON.parse(text);} catch {return reply({error:'invalid_json'},400);}
   if (!body || Array.isArray(body) || typeof body!=='object') return reply({error:'invalid_profile'},422);
   const clean = (v: unknown,n: number) => typeof v==='string'?v.trim().slice(0,n):'';
   const company = clean(body.company_name,150), contact = clean(body.contact_name,120), phone = clean(body.phone,40), website = clean(body.website,500);
   const list = (v: unknown) => Array.isArray(v)&&v.length>0&&v.length<=40&&v.every(x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=100)?[...new Set(v.map(x=>x.trim()))]:null;
   const regions=list(body.regions), types=list(body.repair_types);
   if (!company || !contact || !/^\+?[0-9 ()-]{9,40}$/.test(phone) || !regions || !types) return reply({error:'invalid_profile'},422);
   if (website) {try {if (!['http:','https:'].includes(new URL(website).protocol)) throw Error();} catch {return reply({error:'invalid_website'},422);}}
   // Approval, activation, pricing, billing and ownership stay under admin control.
   const update = {company_name:company,contact_name:contact,phone,website,regions,repair_types:types,updated_at:new Date().toISOString()};
   const writeQuery=new URLSearchParams({id:'eq.'+profile.id,email:'eq.'+user.email.toLowerCase(),archived_at:'is.null',select:fields});
   const saved = await fetch(base+'/rest/v1/opravao_partners?'+writeQuery,{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(update)});
   if (!saved.ok) throw Error('save');
   const data = await saved.json();
   if (data.length!==1) return reply({error:'profile_changed'},409);
   profile=data[0];
  }
  const offersQuery = new URLSearchParams({partner_id:'eq.'+profile.id,select:'id,created_at,status,price',order:'created_at.desc',limit:'100'});
  const offers = await fetch(base+'/rest/v1/opravao_lead_distribution?'+offersQuery,{headers});
  if (!offers.ok) throw Error('offers');
  return reply({profile,offers:await offers.json()});
 } catch {return reply({error:'service_unavailable'},503);}
}
Deno.serve(handle);
