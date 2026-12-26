import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import type {OfficeDatabase} from './types';
import type {RequestHandler} from 'express';

export const cloud = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.DATABASE_URL);
const ctx=new AsyncLocalStorage<{snapshot:OfficeDatabase,files:Map<string,Buffer>}>();
let pool:pg.Pool|undefined;
let ready:Promise<void>|undefined;
function connection(){
  if(!pool){
    if (!process.env.DATABASE_URL) throw Object.assign(new Error(),{code:'DATABASE_URL_MISSING'});
    pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:6000,idleTimeoutMillis:8000,statement_timeout:9000});
    pool.on('error',e=>console.error('GBP pool',e.name));
  }
  return pool;
}
async function initialize(seed:()=>OfficeDatabase){
  const c=await connection().connect();
  try{
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(71007007)');
    await c.query('CREATE TABLE IF NOT EXISTS gbp_office (id integer PRIMARY KEY CHECK(id=1), body jsonb NOT NULL)');
    await c.query('CREATE TABLE IF NOT EXISTS gbp_files (name text PRIMARY KEY, content bytea NOT NULL)');
    await c.query('INSERT INTO gbp_office VALUES(1,$1) ON CONFLICT DO NOTHING',[seed()]);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
export function loadOffice(seed:()=>OfficeDatabase):RequestHandler{
  return async(req,res,next)=>{
    if(!cloud)return next();
    const id=String(res.getHeader('X-Request-ID'));
    try{
      if(cloud && ((process.env.ADMIN_PASSWORD||'').length<16 || (process.env.SESSION_SECRET||'').length<32)){
        throw Object.assign(new Error(),{code:'ADMIN_OR_SESSION_SECRET_MISSING_OR_SHORT'});
      }
      ready??=initialize(seed).catch(e=>{ready=undefined;throw e});
      await ready;
      const {rows}=await connection().query('SELECT body FROM gbp_office WHERE id=1');
      if(!rows[0])throw Object.assign(new Error(),{code:'STATE_MISSING'});
      ctx.run({snapshot:rows[0].body,files:new Map()},()=>next());
    }catch(e:any){
      console.error('GBP readiness',id,e.code||e.name);
      res.status(503).json({error:'Service unavailable',code:'OFFICE_UNAVAILABLE',requestId:id});
    }
  }
}
export function current(){
  const state=ctx.getStore();
  if(!state)throw Error('No active office request');
  return state;
}
export async function fetchFile(name:string){
  return (await connection().query('SELECT content FROM gbp_files WHERE name=$1',[name])).rows[0]?.content as Buffer|undefined;
}
export async function commit<T>(fn:(db:OfficeDatabase)=>T|Promise<T>):Promise<T>{
  const c=await connection().connect();
  try{
    await c.query('BEGIN');
    const {rows}=await c.query('SELECT body FROM gbp_office WHERE id=1 FOR UPDATE');
    const draft=rows[0].body;
    const result=await fn(draft);
    const state=current();
    const body=JSON.stringify(draft);
    for(const [name,bytes] of state.files){
      if(body.includes(name))await c.query('INSERT INTO gbp_files VALUES($1,$2)',[name,bytes]);
    }
    await c.query('UPDATE gbp_office SET body=$1 WHERE id=1',[body]);
    await c.query('COMMIT');
    state.snapshot=draft;
    state.files.clear();
    return result;
  }catch(e:any){
    await c.query('ROLLBACK');
    if(!e.statusCode)console.error('GBP transaction',e.code||e.name);
    throw e;
  }finally{c.release()}
}
