const $=s=>document.querySelector(s),main=$('main'),err=$('output')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const time=x=>new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
async function call(op,b={}){
 let r=await fetch('/api/'+(op==='login'?'':'admin/')+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})
 if(r.status===401)login()
 if(!r.ok)throw Error(({401:'Sign in again or check password.',409:'Conflicting session, capacity or status. Refresh the list.',429:'Wait one minute and try again.'})[r.status]||'Check all details and try again.')
 return op==='photo'?r.blob():r.json()
}
window.onunhandledrejection=e=>{err.textContent=e.reason.message;err.scrollIntoView()}
function login(){main.innerHTML='<form id="login"><label>Office password<input type="password" name="password" autocomplete="current-password" required></label><button>Sign in</button></form>'}
const form=e=>'<form id="event"><h2>'+(e?'Edit':'Publish')+' session</h2><input type="hidden" name="id" value="'+(e?.id||'')+'"><label>Date and time · IST<input type="datetime-local" required name="at" value="'+(e?new Date(Date.parse(e.at)+19800000).toISOString().slice(0,16):'')+'"></label><label>Venue and address<input required name="venue" maxlength="200" value="'+esc(e?.venue)+'"></label><label>Capacity<input type="number" min="1" max="5000" required name="capacity" value="'+(e?.capacity||'')+'"></label><button>Save session</button></form>'
let data
async function load(){
 data=await call('list');err.textContent=''
 const {events,requests,delivery}=data
 main.innerHTML='<button id="logout">Sign out</button><button id="reload">Refresh</button><p>Mobile alerts · '+(delivery?delivery.queued+' queued including '+delivery.failed+' failed':'Provider not configured')+'</p><div class="grid"><article id="editor">'+form()+'</article><div>'+events.map(e=>'<article><strong>'+time(e.at)+' IST · '+e.state+'</strong><p>'+esc(e.venue)+' · '+(e.capacity-e.available)+' / '+e.capacity+' booked</p>'+(e.state==='Cancelled'?'':['Edit',e.state==='Open'?'Closed':'Open','Cancelled'].map(s=>'<button data-id="'+e.id+'" data-action="'+s+'">'+({Closed:'Close bookings',Open:'Open bookings',Cancelled:'Cancel session',Edit:'Edit'}[s])+'</button>').join(''))+'</article>').join('')+'</div></div><h2>Appointments ('+requests.filter(r=>r.event).length+') and complaints ('+requests.filter(r=>!r.event).length+')</h2><input type="search" aria-label="Search" placeholder="Search name, mobile, reference, area or status"><div id="records"></div>'
 $('input[type=search]').oninput=draw;draw()
}
function draw(){
 let q=$('input[type=search]').value.toLowerCase()
 $('#records').innerHTML=data.requests.filter(r=>[r.ref,r.phone,r.name,r.status,r.area,r.venue].join(' ').toLowerCase().includes(q)).map(r=>{
 let options=r.event?['Booked','Attended','Absent','Cancelled']:['Received','Review','Progress','Resolved','Reopened']
 return '<article><details><summary>'+esc(r.name)+' · '+(r.token?'Token '+r.token+' · '+time(r.at):'Complaint')+' · '+r.status+' · '+r.ref+'</summary>'+time(r.created)+' IST · '+r.phone+' · '+esc(r.area)+'<p>'+esc(r.issue)+'</p>'+esc(r.venue)+(r.image?'<button data-img="'+r.ref+'">View photo</button>':'')+JSON.parse(r.updates).map(u=>'<p>'+time(u.at)+' · '+u.status+' · '+esc(u.note)+'</p>').join('')+(r.status==='Cancelled'?'':'<form data-ref="'+r.ref+'" data-old="'+r.status+'"><select aria-label="Status" name="status">'+options.map(s=>'<option '+(s===r.status?'selected':'')+'>'+s+'</option>').join('')+'</select><label>Update visible to citizen<textarea maxlength="600" name="note"></textarea></label><button>Save update</button></form>')+'</details></article>'
 }).join('')||'No matching records.'
}
main.onsubmit=async e=>{
 e.preventDefault();let f=e.target,b=Object.fromEntries(new FormData(f)),s=f.querySelector('button');s.disabled=true
 try{
 if(f.id==='login')await call('login',b)
 else if(f.getAttribute('id')==='event')await call('event',{...b,id:+b.id,at:b.at+':00+05:30',capacity:+b.capacity})
 else {if(b.status==='Cancelled'&&!confirm('Cancel this booking?'))return;await call('update',{...b,previous:f.dataset.old,ref:f.dataset.ref})}
 await load()
 }finally{s.disabled=false}
}
main.onclick=async e=>{
 let b=e.target,d=b.dataset
 if(b.id==='logout'){await call('logout');data=null;return login()}
 if(b.id==='reload')return load()
 if(d.img){let im=new Image();im.src=URL.createObjectURL(await call('photo',{ref:d.img}));im.onload=()=>URL.revokeObjectURL(im.src);b.replaceWith(im)}
 if(d.action==='Edit'){$('#editor').innerHTML=form(data.events.find(r=>r.id===+d.id));return $('#editor').scrollIntoView()}
 if(d.action&&confirm(d.action==='Cancelled'?'Permanently cancel session and all upcoming bookings?':'Change booking availability?')){await call('state',{id:+d.id,state:d.action});await load()}
}
window.onpageshow=()=>load().catch(e=>{if(!$('#login'))err.textContent=e.message})
window.onpagehide=()=>{main.replaceChildren();data=null}
