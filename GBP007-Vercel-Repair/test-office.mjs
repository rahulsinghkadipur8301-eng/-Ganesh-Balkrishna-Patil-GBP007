import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
if(!process.env.GBP_TEST_DATABASE_URL?.startsWith('postgres://gbptest@127.0.0.1:55439/'))throw Error('Use disposable local PostgreSQL only')
Object.assign(process.env,{DATABASE_URL:process.env.GBP_TEST_DATABASE_URL,VERCEL:'1',ADMIN_PASSWORD:randomBytes(24).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')})
const app=(await import('./api/index.mjs')).default
const s=app.listen(0,'127.0.0.1')
await new Promise(r=>s.once('listening',r))
let tok=''
async function api(path,b,code=200){
 const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/'+path,{method:b?'POST':'GET',headers:{'content-type':'application/json',authorization:tok?'Bearer '+tok:''},body:JSON.stringify(b)})
 const d=await r.json()
 console.log(path,r.status)
 if(r.status!==code)throw Error(d.error||r.status)
 return d
}
try{
await api('ready');await api('public/settings');await api('schedule')
let b={name:'Test',phone:'9999999999',consent:true,category:'Other',subject:'Test issue',area:'Test',location:'Test',issue:'Local test only',lang:'en',idempotencyKey:randomBytes(16).toString('hex')}
let {ref}=await api('complaints',b,201)
assert.ok(ref);assert.equal((await api('complaints',b,201)).ref,ref)
let lookup={ref,phone:b.phone}
assert.equal((await api('track',lookup)).status,'Received')
await api('track',{ref,phone:'8888888888'},404)
await api('admin/overview',undefined,401)
tok=(await api('admin/login',{password:process.env.ADMIN_PASSWORD})).token
await api('admin/complaints/update',{ref,status:'Review',note:'Checking',internalNote:'Never publish'})
let r=await api('track',lookup);assert.equal(r.status,'Review');assert(!JSON.stringify(r).includes('Never publish'))
const title='Test '+Date.now()
await api('admin/sessions',{title,at:new Date(Date.now()+86400000).toISOString(),venue:'Test office',capacity:1,state:'Open'})
let sessionId=(await api('schedule')).sessions.find(e=>e.title===title).id
const a=await api('appointments',{...b,sessionId},201);assert(a.token)
await api('appointments',{...b,sessionId,phone:'8888888888',idempotencyKey:'test'+Date.now()},409)
assert.equal((await api('track',{ref:a.ref,phone:b.phone})).token,a.token)
console.log('PASS')
}finally{s.close()}
