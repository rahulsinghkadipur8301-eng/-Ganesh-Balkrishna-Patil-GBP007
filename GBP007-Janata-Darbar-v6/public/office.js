(()=>{
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const book='भेट नोंदवा|भेंट बुक करें|Book visit',file='तक्रार नोंदवा|शिकायत दर्ज करें|File complaint',track='स्थिती तपासा|स्थिति देखें|Track request',cancel='भेट रद्द करा|भेंट रद्द करें|Cancel booking',phone='मोबाईल क्रमांक|मोबाइल नंबर|Mobile number',ref='संदर्भ क्रमांक|संदर्भ संख्या|Reference ID',tok='टोकन|टोकन|Token'
const status={Booked:'भेट निश्चित|भेंट तय|Booked',Cancelled:'रद्द|रद्द|Cancelled',Attended:'उपस्थित|उपस्थित|Attended',Absent:'अनुपस्थित|अनुपस्थित|Absent',Received:'प्राप्त|प्राप्त|Received',Review:'पडताळणी सुरू|समीक्षाधीन|Under review',Progress:'काम सुरू|कार्य जारी|In progress',Resolved:'निराकरण झाले|समाधान हुआ|Resolved',Reopened:'पुन्हा उघडली|दोबारा खुली|Reopened',Rescheduled:'वेळ किंवा ठिकाण बदलले|समय या स्थान बदला|Session details changed'}
const fail=n=>t(({404:'क्रमांक तपासा|विवरण जाँचें|Check your reference and phone number.',409:'नोंदणी आधीच झाली आहे किंवा जागा उपलब्ध नाही.|बुकिंग पहले हो चुकी है या स्थान उपलब्ध नहीं है।|Already booked or unavailable. Refresh and check again.',415:'फोटो तपासा|फोटो जाँचें|Choose a smaller valid image.',429:'थोड्या वेळाने प्रयत्न करा|थोड़ी देर बाद कोशिश करें|Try again in one minute.',400:'माहिती तपासा|जानकारी जाँचें|Check the fields.'})[n]||'सेवा सध्या उपलब्ध नाही. पुन्हा प्रयत्न करा.|सेवा अभी उपलब्ध नहीं है। फिर प्रयास करें।|Service unavailable. Please retry.')
async function api(op,b){let r=await fetch('/api/'+op,b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{cache:'no-store'});if(!r.ok)throw r.status;return r.json()}
const date=x=>new Date(x).toLocaleString(['mr-IN','hi-IN','en-IN'][lang],{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
const eventText=e=>date(e.at)+' · '+esc(e.venue)
const btn=(id,title)=>'<button type="button" data-jd="'+id+'">'+t(title)+'</button>'
const field=(k,title,extra='')=>'<label>'+t(title)+'<input required name="'+k+'" '+extra+'></label>'
let list=[],generation=0
async function refresh(){
 const p=$('#darbar .copy p'),g=++generation
 p.textContent=t('वेळापत्रक तपासत आहोत…|समय-सारणी देख रहे हैं…|Checking schedule…')
 try{let a=await api('schedule');if(g!==generation)return;list=a;p.innerHTML=a.length?eventText(a[0])+' · '+a[0].available+' '+t('जागा उपलब्ध|स्थान उपलब्ध|places left'):t(next)}
 catch{if(g===generation){list=[];p.textContent=fail()}}
}
function mount(){
 let a=$('#darbar .actions')
 a.insertAdjacentHTML('afterbegin',btn('book',book)+btn('file',file)+btn('track',track))
 refresh()
}
new MutationObserver(mount).observe(main,{childList:true})
mount()
setInterval(()=>{if(!document.hidden&&!dlg.open)refresh()},45000)
window.addEventListener('online',refresh)
const show=html=>{dlg.className='';panel.className='work';panel.innerHTML=html;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
dlg.addEventListener('close',()=>{panel.className='';panel.innerHTML=''})
document.addEventListener('click',async e=>{
 let op=e.target.closest('[data-jd]')?.dataset.jd
 if(!op)return
 let title={book,file,track}[op]
 if(op==='book'){
 show('…');await refresh();if(!dlg.open||panel.textContent!=='…')return
 if(!list.some(x=>x.available))return show('<h2>'+t(schedule)+'</h2>'+$('#darbar .copy p').innerHTML+'<br>'+btn('file',file)+btn('track',track))
 }
 let html='<h2>'+t(title)+'</h2><form>'
 if(op==='book')html+='<label>'+t(schedule)+'<select name="event">'+list.map(x=>'<option '+(x.available?'':'disabled')+' value="'+x.id+'">'+eventText(x)+' ('+x.available+')</option>').join('')+'</select></label><div id="chosen"></div>'
 html+=(op==='track'?field('ref',ref,'maxlength="30"'):field('name','पूर्ण नाव|पूरा नाम|Full name','maxlength="90"'))+field('phone',phone,'inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" placeholder="9876543210"')
 if(op!=='track')html+=field('area','परिसर / ठिकाण|इलाका / स्थान|Area or location','maxlength="160"')+'<label>'+t('समस्येचे वर्णन|समस्या का विवरण|Describe the issue')+'<textarea name="issue" maxlength="1800" required rows="3"></textarea></label><label>'+t('फोटो (ऐच्छिक)|फ़ोटो (वैकल्पिक)|Optional photo')+' · JPG, PNG, WebP ≤ 2 MB<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><label><input type="checkbox" required name="agree"> '+t('माझ्या विनंतीवर कार्यवाही करण्यासाठी कार्यालयाने ही माहिती साठवून वापरण्यास माझी संमती आहे.|कार्यालय मेरे अनुरोध पर कार्रवाई के लिए यह जानकारी रख और इस्तेमाल कर सकता है।|I agree to the office storing and using these details to handle my request.')+'</label><label><input type="checkbox" name="consent"> '+t('उपलब्ध असल्यास मोबाईलवर सूचना पाठवा.|उपलब्ध होने पर मोबाइल पर सूचना भेजें।|Send mobile updates if available.')+'</label>'
 show(html+'<output role="alert"></output><button>'+t(title)+'</button></form>')
 const f=$('#panel form'),sel=f.elements.event
 if(sel){sel.onchange=()=>$('#chosen').innerHTML=eventText(list.find(x=>x.id===+sel.value));sel.onchange()}
 f.onsubmit=async ev=>{
 ev.preventDefault();let b=Object.fromEntries(new FormData(f)),send=f.querySelector('button');send.disabled=true
 try{
 if(b.photo?.size>2000000)throw 415
 if(b.photo?.size)b.photo=await new Promise((ok,no)=>{let fr=new FileReader();fr.onload=()=>ok(fr.result.split(',')[1]);fr.onerror=()=>no(415);fr.readAsDataURL(b.photo)})
 else delete b.photo
 b.agree=!!b.agree;b.consent=!!b.consent;b.event=sel?+sel.value:null;b.lang=document.documentElement.lang
 let r=await api(op==='track'?'track':'submit',b)
 if(!dlg.open||!f.isConnected)return
 let out='<h2>'+t(status[r.status])+'</h2>'+t(ref)+'<strong>'+esc(r.ref)+'</strong>'+(r.token?'<strong>'+t(tok)+' #'+r.token+'</strong>'+eventText(r.at?r:list.find(x=>x.id===b.event)):'')
 if(r.updates)out+=JSON.parse(r.updates).map(u=>'<article>'+date(u.at)+'<strong>'+t(status[u.status])+'</strong>'+esc(u.note==='Rescheduled'?t(status.Rescheduled):u.note)+'</article>').join('')
 else out+='<p>'+t('स्थिती तपासण्यासाठी हा क्रमांक जतन करा.|स्थिति देखने के लिए यह नंबर सहेजें।|Save this reference to track your request.')+'</p>'
 show(out+'<button id="saveJD">'+t('पावती डाउनलोड करा|रसीद डाउनलोड करें|Download receipt')+'</button>'+btn('track',track)+(r.status==='Booked'&&new Date(r.at||list.find(x=>x.id===b.event).at)>new Date()?'<button id="cancelJD">'+t(cancel)+'</button>':'')+'<output role="alert"></output>')
 $('#saveJD').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([out.replace(/<[^>]+>/g,'\n').replaceAll('&amp;','&')],{type:'text/plain;charset=utf-8'}));a.download=r.ref+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
 if($('#cancelJD'))$('#cancelJD').onclick=async()=>{if(confirm(t(cancel)+'?'))try{await api('cancel',{ref:r.ref,phone:b.phone});show('<h2>'+t(status.Cancelled)+'</h2>'+esc(r.ref));refresh()}catch(n){$('#panel output').textContent=fail(n)}}
 refresh()
 }catch(n){f.querySelector('output').textContent=fail(n);send.disabled=false}
 }
})
})()
