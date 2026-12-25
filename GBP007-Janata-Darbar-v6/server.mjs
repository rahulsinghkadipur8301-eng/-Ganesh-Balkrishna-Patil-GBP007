import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const {PORT=3000,ORIGIN='http://localhost:'+PORT,ADMIN_PASSWORD='',DATA_DIR='data',NOTIFY_URL,NOTIFY_TOKEN}=process.env
if(ADMIN_PASSWORD.length<16)throw Error('Set ADMIN_PASSWORD with at least 16 characters')
process.umask(0o077)
mkdirSync(DATA_DIR,{recursive:true})
const db=new DatabaseSync(DATA_DIR+'/office.sqlite')
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,at TEXT UNIQUE,venue TEXT,capacity INTEGER,state TEXT,seq INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS requests(ref TEXT PRIMARY KEY,event INTEGER REFERENCES events(id),token INTEGER,name TEXT,phone TEXT,issue TEXT,area TEXT,status TEXT,updates TEXT,photo BLOB,created TEXT,consent INTEGER,lang TEXT,UNIQUE(event,token));
CREATE UNIQUE INDEX IF NOT EXISTS booked ON requests(event,phone) WHERE status!='Cancelled';
CREATE TABLE IF NOT EXISTS queue(id INTEGER PRIMARY KEY,ref TEXT,status TEXT,tries INTEGER DEFAULT 0,due INTEGER DEFAULT 0);`)
const run=(sql,...a)=>db.prepare(sql).run(...a),one=(sql,...a)=>db.prepare(sql).get(...a),all=(sql,...a)=>db.prepare(sql).all(...a)
function tx(fn){db.exec('BEGIN IMMEDIATE');try{let r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
const now=()=>new Date().toISOString(), key=()=>randomBytes(18).toString('hex'), sessions=new Map(),rates=new Map()
function check(ok,code=400){if(!ok)throw {codeHTTP:code}}
function limit(k,n){let v=rates.get(k)||{n:0,end:Date.now()+60000};rates.set(k,v);check(++v.n<=n,429)}
setInterval(()=>{for(let [k,v] of rates)if(v.end<Date.now())rates.delete(k);for(let [k,v] of sessions)if(v<Date.now())sessions.delete(k)},60000).unref()
const events=()=>all("SELECT e.*,capacity-(SELECT count(*) FROM requests WHERE event=e.id AND status!='Cancelled') AS available FROM events e ORDER BY at")
function notify(ref,status){if(NOTIFY_URL&&NOTIFY_TOKEN&&one('SELECT consent FROM requests WHERE ref=?',ref).consent)run('INSERT INTO queue(ref,status) VALUES(?,?)',ref,status)}
let sending=false
setInterval(async()=>{
 if(sending||!NOTIFY_URL?.startsWith('https://')||!NOTIFY_TOKEN)return
 const row=one('SELECT q.id,q.ref,q.status,q.tries,r.phone,r.lang,r.token,e.at,e.venue FROM queue q JOIN requests r ON q.ref=r.ref LEFT JOIN events e ON r.event=e.id WHERE q.tries<6 AND q.due<=? ORDER BY q.id LIMIT 1',Date.now())
 if(!row)return
 sending=true
 try{let r=await fetch(NOTIFY_URL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+NOTIFY_TOKEN,'Idempotency-Key':'gbp-'+row.id},body:JSON.stringify(row)});if(!r.ok)throw Error();run('DELETE FROM queue WHERE id=?',row.id)}
 catch{run('UPDATE queue SET tries=tries+1,due=? WHERE id=?',Date.now()+60000*2**row.tries,row.id)}
 finally{sending=false}
},3000).unref()
function change(ref,status,note){
 let r=one('SELECT updates FROM requests WHERE ref=?',ref);check(r,404)
 let log=JSON.parse(r.updates);log.push({at:now(),status,note})
 run('UPDATE requests SET status=?,updates=? WHERE ref=?',status,JSON.stringify(log),ref);notify(ref,status)
}
const select='SELECT ref,event,token,name,phone,issue,area,status,updates,photo IS NOT NULL AS image,created,at,venue FROM requests LEFT JOIN events ON event=events.id '
const mime={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png',webp:'image/webp',svg:'image/svg+xml',ttf:'font/ttf',webmanifest:'application/manifest+json',ico:'image/x-icon'}
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self';img-src 'self' data: blob:;style-src 'self' 'unsafe-inline';script-src 'self' 'unsafe-inline';frame-ancestors 'self';base-uri 'none';object-src 'none';form-action 'self'")
 let json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v))}
 try{
 const path=new URL(req.url,ORIGIN).pathname
 if(!path.startsWith('/api/')){
 let file=path==='/'?'/index.html':path==='/admin'?'/admin.html':path
 check(/^\/(gbp\/)?[\w.-]+$/.test(file)&&Object.hasOwn(mime,file.split('.').pop()),404)
 let raw;try{raw=readFileSync('public'+file)}catch{check(false,404)}
 res.setHeader('Content-Type',mime[file.split('.').pop()]);return res.end(raw)}
 let op=path.slice(5),sid=req.headers.cookie?.match(/(?:^|; )gbpsid=([a-f0-9]+)/)?.[1]
 if(op==='schedule'&&req.method==='GET')return json(events().filter(e=>e.at>now()&&e.state==='Open').map(({seq,...e})=>e))
 check(req.method==='POST'&&req.headers.origin===ORIGIN&&req.headers['content-type']==='application/json',403)
 const ip=process.env.TRUST_PROXY==='1'?req.headers['x-real-ip']||req.socket.remoteAddress:req.socket.remoteAddress
 if(op.startsWith('admin/'))check(sessions.get(sid)>Date.now(),401)
 else limit(ip+op,op==='login'?6:op==='submit'?12:40)
 let body='',size=0;req.setEncoding('utf8');for await(let chunk of req){size+=chunk.length;check(size<=(op==='submit'?3000000:16000),413);body+=chunk}
 let b;try{b=JSON.parse(body)}catch{check(false)}check(b&&typeof b==='object')
 const str=(k,max,min=1)=>{let x=b[k];check(typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max);return x.trim()}
 const cookie=(s,n)=>res.setHeader('Set-Cookie','gbpsid='+s+'; HttpOnly; Path=/api; SameSite=Strict; Max-Age='+n+(ORIGIN.startsWith('https:')?'; Secure':''))
 if(op==='login'){
 const hash=x=>createHash('sha256').update(x).digest()
 check(timingSafeEqual(hash(str('password',512)),hash(ADMIN_PASSWORD)),401)
 let s=key();sessions.set(s,Date.now()+3600000);cookie(s,3600);return json({ok:true})}
 if(op==='admin/logout'){sessions.delete(sid);cookie('',0);return json({ok:true})}
 if(op==='admin/list')return json({events:events(),requests:all(select+' ORDER BY created DESC'),delivery:NOTIFY_URL?.startsWith('https://')&&NOTIFY_TOKEN?one('SELECT count(*) AS queued,count(CASE WHEN tries>=6 THEN 1 END) AS failed FROM queue'):null})
 if(op==='admin/photo'){let r=one('SELECT photo FROM requests WHERE ref=?',str('ref',30));check(r?.photo,404);res.setHeader('Content-Type','image/jpeg');return res.end(r.photo)}
 if(op==='admin/event'){
 let at=new Date(b.at);check(Number.isFinite(+at)&&at>Date.now()&&Number.isInteger(b.capacity)&&b.capacity>=1&&b.capacity<=5000)
 let venue=str('venue',200)
 return json(tx(()=>{
 if(b.id){let e=events().find(x=>x.id===b.id);check(e&&e.state!=='Cancelled'&&b.capacity>=e.capacity-e.available,409)
 run('UPDATE events SET at=?,venue=?,capacity=? WHERE id=?',at.toISOString(),venue,b.capacity,b.id)
 if(e.at!==at.toISOString()||e.venue!==venue)for(let r of all("SELECT ref,status FROM requests WHERE event=? AND status!='Cancelled'",b.id))change(r.ref,r.status,'Rescheduled')}
 else run("INSERT INTO events(at,venue,capacity,state) VALUES(?,?,?,'Open')",at.toISOString(),venue,b.capacity)
 return {ok:true}}))}
 if(op==='admin/state'){check(['Open','Closed','Cancelled'].includes(b.state))
 return json(tx(()=>{check(run("UPDATE events SET state=? WHERE id=? AND state!='Cancelled'",b.state,b.id).changes,409)
 if(b.state==='Cancelled')for(let r of all("SELECT ref FROM requests WHERE event=? AND status='Booked'",b.id))change(r.ref,'Cancelled','')
 return {ok:true}}))}
 if(op==='admin/update'){
 let ref=str('ref',30),r=one('SELECT event,status FROM requests WHERE ref=?',ref);check(r,404)
 check(r.status===b.previous&&r.status!=='Cancelled'&&(r.event?['Attended','Cancelled','Absent','Booked']:['Received','Review','Progress','Resolved','Reopened']).includes(b.status),409)
 if(r.event&&b.status==='Booked')check(one('SELECT state FROM events WHERE id=?',r.event).state!=='Cancelled',409)
 return json(tx(()=>{change(ref,b.status,str('note',600,0));return {ok:true}}))}
 let phone=str('phone',10);check(/^[6-9]\d{9}$/.test(phone))
 if(op==='track'||op==='cancel'){
 let ref=str('ref',30).toUpperCase(),r=one(select+'WHERE ref=? AND phone=?',ref,phone);check(r,404)
 if(op==='cancel'){check(r.status==='Booked'&&r.at>now(),409);tx(()=>change(ref,'Cancelled',''));return json({ok:true})}
 let {name,phone:unused,area,issue,...safe}=r;return json(safe)}
 check(op==='submit'&&b.agree===true&&['mr','hi','en'].includes(b.lang))
 let name=str('name',90),area=str('area',160),issue=str('issue',1800),event=b.event
 check(event===null||Number.isSafeInteger(event)&&event>0)
 let photo=null
 if(b.photo){
 check(typeof b.photo==='string'&&b.photo.length<2800000)
 let child=promisify(execFile)('python3',['photo.py'],{encoding:'buffer',timeout:6000,maxBuffer:3000000})
 child.child.stdin.on('error',()=>{});child.child.stdin.end(Buffer.from(b.photo,'base64'))
 try{photo=(await child).stdout}catch{check(false,415)}}
 return json(tx(()=>{
 let token=null,ref=(event?'JD-':'GR-')+key().slice(0,20).toUpperCase(),status=event?'Booked':'Received',created=now()
 if(event){let e=events().find(x=>x.id===event);check(e&&e.at>now()&&e.state==='Open'&&e.available>0,409)
 token=e.seq+1;run('UPDATE events SET seq=? WHERE id=?',token,event)}
 run('INSERT INTO requests VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',ref,event,token,name,phone,issue,area,status,JSON.stringify([{at:created,status,note:''}]),photo,created,+!!b.consent,b.lang)
 notify(ref,status);return {ref,token,status}}))
 }catch(e){res.statusCode=e.codeHTTP||(/UNIQUE constraint/.test(e.message)?409:500);json({error:res.statusCode})}
}).listen(+PORT,process.env.HOST||'127.0.0.1')
