const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],wall=$('#wall'),main=$('main'),dlg=$('dialog'),panel=$('#panel'),langs=$('select')
let lang=Number(localStorage.getItem('gbpLang'))||0,index=0,active=0
const t=s=>s.split('|')[lang]||s.split('|')[0],pic=n=>'gbp/photo-'+String(n).padStart(2,'0')+'.webp',ids=['home','darbar','guide','services','work','about','office','team']
const names=['मुख्यपृष्ठ|होम|Home','जनता दरबार|जनता दरबार|Janata Darbar','सहभाग|भागीदारी|How to take part','नागरी सेवा|नागरिक सेवाएँ|Services','विकास|विकास|Priorities','परिचय|परिचय|About','संपर्क|संपर्क|Contact','JOIN #TEAMGBP007']
const schedule='वेळापत्रक पाहा|समय-सारणी देखें|View schedule',next='पुढील जनता दरबाराची तारीख अद्याप जाहीर झालेली नाही.|अगले जनता दरबार की तारीख अभी घोषित नहीं हुई है।|The next Janata Darbar date has yet to be announced.'
const data=[
null,
['तुमचा प्रश्न थेट मांडा|अपनी बात सीधे रखें|Raise a concern in person',next+'','तुमच्या परिसरातील अडचण, तिचे ठिकाण आणि ती कधीपासून आहे हे नोंदवून ठेवा. आधी अर्ज केला असल्यास त्याचा क्रमांक सोबत आणा.|अपने इलाके की समस्या, जगह और कब से परेशानी है, यह लिख लें। पहले आवेदन किया हो तो उसका नंबर साथ लाएँ।|Make a note of the issue, its location and when it began. If you have already filed a request, bring its reference number.',0],
['भेटीची तयारी|मुलाकात की तैयारी|Plan your visit','तीन सोप्या टप्प्यांत तुमचा मुद्दा मांडण्याची तयारी करा.|तीन आसान चरणों में अपनी बात रखने की तैयारी करें।|Three steps to help the office understand your request.','',7,[
['वेळ आणि ठिकाण तपासा|समय और जगह देखें|Check the time and place','तारीख जाहीर झाल्यावर तुमच्या भागासाठी दिलेली वेळ आणि नोंदणीची माहिती तपासा.|तारीख घोषित होने पर अपने क्षेत्र का समय और पंजीकरण की जानकारी देखें।|When dates are published, check the session for your locality and its registration instructions.'],
['कागदपत्रे तयार ठेवा|कागज़ तैयार रखें|Gather supporting details','अर्जाची प्रत, संदर्भ क्रमांक आणि गरज असल्यास ठिकाणाचा फोटो आणा.|आवेदन की प्रति, संदर्भ संख्या और ज़रूरत हो तो जगह की तस्वीर लाएँ।|Bring a copy of your request, its reference number and a photo of the location if useful.'],
['पुढील टप्पा समजून घ्या|अगला कदम जानें|Ask about follow-up','संबंधित विभाग कोणता आणि पुन्हा कधी संपर्क करावा हे विचारा.|संबंधित विभाग और दोबारा संपर्क करने की तारीख पूछें।|Ask which department handles the issue and when to check back.']]],
['आपल्या प्रभागातील सेवा|अपने वार्ड की सेवाएँ|Local services','तक्रार नोंदवताना कोणती माहिती द्यावी ते पाहा.|शिकायत दर्ज करते समय कौन सी जानकारी दें, जानें।|Choose a service to see which details will help locate the problem.','',11,[
['पाणीपुरवठा|जल आपूर्ति|Water supply','परिसर, इमारतीचे नाव आणि पाणी न आलेल्या तारखा नोंदवा.|इलाका, इमारत का नाम और पानी न आने की तारीखें लिखें।|Note your locality, building and the dates when supply was interrupted.'],
['रस्ते आणि पथदिवे|सड़कें और स्ट्रीट लाइट|Roads and streetlights','जवळची खूण, रस्त्याचे नाव आणि शक्य असल्यास खांब क्रमांक द्या.|नज़दीकी पहचान, सड़क का नाम और उपलब्ध हो तो खंभे का नंबर दें।|Include a landmark, street name and pole number if available.'],
['स्वच्छता आणि कचरा|सफ़ाई और कचरा|Waste collection','कचरा साचलेले नेमके ठिकाण आणि शेवटची उचल कधी झाली ते सांगा.|कचरा जमा होने की जगह और आखिरी बार कचरा कब उठा, बताएं।|Give the exact location and the last collection date if known.']]],
['उद्याच्या वसईसाठी|वसई के बेहतर कल के लिए|Priorities for Vasai East','प्रभागासाठी प्रस्तावित प्राधान्यक्रम|वार्ड के लिए प्रस्तावित प्राथमिकताएँ|Proposed priorities for the ward','',6,[
['शिक्षणाची संधी|शिक्षा के अवसर|Education','विद्यार्थ्यांना जवळच अभ्यासिका आणि शाळेपर्यंत सुरक्षित मार्ग मिळावेत.|विद्यार्थियों को पास में पढ़ने की जगह और स्कूल तक सुरक्षित रास्ता मिले।|Identify where students need local study spaces and safer routes to school.'],
['मूलभूत सुविधा|बुनियादी सुविधाएँ|Infrastructure','पावसात पाणी साचणारे रस्ते आणि अंधारे चौक ओळखणे.|बारिश में जलभराव वाली सड़कों और अंधेरे चौराहों की पहचान करना।|Map flood-prone roads and poorly lit crossings with residents.'],
['युवकांसाठी दिशा|युवाओं के लिए मार्गदर्शन|Youth opportunities','स्थानिक तरुणांना कौशल्य प्रशिक्षणाची माहिती सहज मिळावी.|युवाओं को कौशल प्रशिक्षण की जानकारी आसानी से मिले।|Make local skills training opportunities easier for young people to find.']]],
['तरुणाईची उमेद, वसई पूर्वची जबाबदारी|युवा सोच, वसई पूर्व की ज़िम्मेदारी|A young voice for Vasai East','मुलांना शाळेत जाताना सुरक्षित रस्ता मिळावा, प्रत्येक घराला वेळेवर पाणी मिळावं आणि तरुणांना शिकण्याच्या नव्या संधी मिळाव्यात. गणेश पाटील यांच्या दृष्टीने प्रभागाच्या विकासाची सुरुवात या रोजच्या गरजांपासून होते.|बच्चों के लिए स्कूल का रास्ता सुरक्षित हो, घरों में समय पर पानी आए और युवाओं को आगे पढ़ने के अवसर मिलें। गणेश पाटील के लिए वार्ड के विकास की शुरुआत इन्हीं रोज़मर्रा की ज़रूरतों से होती है।|For Ganesh Patil, progress in Ward 18 starts with the things families count on every day. Children should have a safe route to school, homes should have a reliable water supply, and young people should have opportunities to keep learning.','',19],

['जनसंपर्क कार्यालय|जनसंपर्क कार्यालय|Constituency office','प्रभाग क्र. १८ • वसई पूर्व|वार्ड क्र. १८ • वसई पूर्व|Ward 18 • Vasai East','कार्यालयाचा पत्ता आणि भेटीची वेळ अद्याप निश्चित केलेली नाही. नागरी सेवांसाठी वसई विरार शहर महानगरपालिकेच्या संकेतस्थळाला भेट द्या.|कार्यालय का पता और मुलाकात का समय अभी उपलब्ध नहीं हैं। नागरिक सेवाओं के लिए वसई विरार नगर निगम की वेबसाइट देखें।|Office address and visiting hours are awaiting confirmation. For municipal services, visit the Vasai Virar City Municipal Corporation website.',1]]
const gallery=[6,13,11,21,0,9,14,22,7,20,10,12,16,2,3,4,5,8,15,17,19,1,18]
let ready=[]
wall.classList.add('loading')
;[[0,13,6,22,1,5],[9,11,20,15,14,8],[2,7,16,10,18,3],[21,12,4,19,17]].forEach((a,k)=>{
let row=document.createElement('div');row.className='row';row.style.cssText='--t:'+ [55,62,53,60][k]+'s;--d:'+[-1,-58,-3,-59][k]+'s'
for(let id of [...a,...a]){let img=new Image();img.src=pic(id);img.alt='';if([0,1,6,11,14,16].includes(id))img.className='wide';row.append(img);ready.push(img.decode())}wall.append(row)})
Promise.allSettled(ready).then(()=>wall.classList.remove('loading'))
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
function motion(){wall.classList.toggle('stop',reduced.matches||document.hidden||dlg.open)}
reduced.addEventListener('change',motion);document.addEventListener('visibilitychange',motion);new MutationObserver(motion).observe(dlg,{attributes:true,attributeFilter:['open']});motion()
const social='https://www.instagram.com/gbp007_ganeshbalkrishnapatil/'
const camera='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.5" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>'
const instagram=(cl,label)=>'<a href="'+social+'" target="_blank" rel="noopener noreferrer" class="'+cl+'" aria-label="Instagram @gbp007_ganeshbalkrishnapatil">'+camera+label+'</a>'
const link=(i,txt=names[i],cl='')=>'<a class="'+cl+'" href="#'+ids[i]+'">'+t(txt)+'</a>'
const gov=()=>'<a class="cta" href="https://vvcmc.in/" target="_blank" rel="noopener">'+t('महानगरपालिका|नगर निगम|Visit VVMC')+'</a>'
const paths=['M3 10L12 3l9 7v11h-6v-7H9v7H3Z','M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z','M4 5h16v16H4ZM4 10h16M8 3v5M16 3v5M8 15l3 3 5-5','M3 21V10h5v11M10 21V4h5v17M17 21V7h4v14M2 21h20','M12 22C8 18 4 14 4 10a8 8 0 1 1 16 0c0 4-4 8-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0']
function team(){
const end=$('#team')
end.innerHTML='<div class="join"><div class="fan">'+[11,13,6,21,1].map((id,j)=>'<button data-photo="'+gallery.indexOf(id)+'" style="--k:'+(j-2)+';z-index:'+(5-Math.abs(j-2))+'"><img src="'+pic(id)+'" alt="'+t('छायाचित्र|तस्वीर|Photo')+' '+(j+1)+'"></button>').join('')+'</div><div class="motto">'+t('लोकांमध्ये, लोकांसोबत|लोगों के बीच, लोगों के साथ|Among the people, alongside them')+'</div><h2>JOIN <span>#TEAMGBP007</span></h2><p>'+t('वसई पूर्वमधील भेटीगाठी, स्थानिक उपक्रम आणि जनता दरबाराच्या माहितीसाठी इन्स्टाग्रामवर फॉलो करा.|वसई पूर्व की मुलाकातों, स्थानीय कार्यक्रमों और जनता दरबार की जानकारी के लिए इंस्टाग्राम पर फ़ॉलो करें।|Follow Ganesh Patil for community events, neighbourhood visits and Janata Darbar updates in Vasai East.')+'</p>'+instagram('follow','<span>'+t('इन्स्टाग्रामवर फॉलो करा|इंस्टाग्राम पर फ़ॉलो करें|Follow on Instagram')+'</span> ↗')+'<a class="handle" href="'+social+'" target="_blank" rel="noopener noreferrer">@gbp007_ganeshbalkrishnapatil</a></div><div class="base"><a href="#home" class="brand"><img src="gbp/lotus.svg" alt="">GBP<i>007</i></a><div>'+[5,1,3,4,6].map(i=>link(i)).join('')+'</div><a href="#home" class="up" aria-label="Back to top">↑</a></div>'
observer.observe(end)
}
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting)e.target.classList.add('seen')}),{threshold:.07})
const lines=[
'लोकांमध्ये, लोकांसोबत|लोगों के बीच, लोगों के साथ|Among the people, alongside them',
'तुमचा प्रश्न, आपली जबाबदारी|आपका सवाल, हमारी ज़िम्मेदारी|Your concerns, our responsibility',
'प्रत्येक मुलाला शिक्षणाची संधी|हर बच्चे को पढ़ने का अवसर|A chance to learn for every child',
'सुरक्षित रस्ते, सुलभ प्रवास|सुरक्षित सड़कें, आसान सफ़र|Safer roads, easier journeys'
]
let line=0
setInterval(()=>{
 if(reduced.matches||active!==0||document.hidden||dlg.open)return
 const el=$('.tagline')
 line=(line+1)%lines.length
 el.textContent=t(lines[line])
 el.animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:550,easing:'ease-out'})
},4000)
function render(){
observer.disconnect();langs.value=lang;document.documentElement.lang=['mr','hi','en'][lang]
$('nav').innerHTML=[0,5,1,4,6].map(i=>link(i)).join('')
$('#dock').innerHTML=[0,3,1,4,6].map((n,j)=>'<a href="#'+ids[n]+'"><span><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7"><path d="'+paths[j]+'"/></svg></span>'+t(['मुख्यपृष्ठ|होम|Home','सेवा|सेवाएँ|Services','दरबार|दरबार|Darbar',names[4],names[6]][j])+'</a>').join('')
team()
main.innerHTML='<section id="home"><img class="portrait" src="gbp/portrait.png" alt="'+t('गणेश पाटील|गणेश पाटील|Ganesh Patil')+'"><div class="left"><small>'+t('नगरसेवक|पार्षद|Municipal Corporator')+'</small><h1>'+t('गणेश पाटील|गणेश पाटील|Ganesh Patil')+'</h1><p>'+t(data[6][1])+'</p><div class="tagline">'+t(lines[line])+'</div></div><div class="right"><small>'+t('नगरसेवक प्रभाग|वार्ड का|Ward 18')+'</small><h2>'+t(names[1])+'</h2>'+link(1,schedule,'cta')+'</div></section>'
$('#home').insertAdjacentHTML('beforeend',instagram('insta','Instagram')+'<a class="down" href="#darbar" aria-label="Scroll down">↓</a>');data.forEach((a,n)=>{if(!n)return
const el=document.createElement('section');el.id=ids[n];el.className='chapter '+(n%2?'flip':'')
let copy='<div class="copy"><div class="counter">0'+(n+1)+'　/　'+t(names[n])+'</div><h2>'+t(a[0])+'</h2>'
{
copy+='<p>'+t(a[1])+'</p>'+(a[2]?'<br><p>'+t(a[2])+'</p>':'')
if(a[4])copy+='<div class="items">'+a[4].map(([h,b],j)=>'<details name="'+ids[n]+'" '+(j===0?'open':'')+'><summary><span class="num">0'+(j+1)+'</span><span>'+t(h)+'</span></summary><p>'+t(b)+'</p></details>').join('')+'</div>'
let action=[null,link(2,'कशी तयारी करावी?|कैसे तैयारी करें?|Prepare for your visit','cta'),link(1,schedule,'cta'),gov(),link(5),link(7,names[7],'cta'),gov()+link(0)][n]
el.innerHTML='<div class="layout">'+copy+'<div class="actions">'+action+'</div></div><div class="visual"><img src="'+pic(a[3])+'" alt="'+t(names[n])+'"></div></div>'
}main.append(el);observer.observe(el)})
update()}
function photo(i){index=(i+23)%23;dlg.className='photo';panel.innerHTML='<img src="'+pic(gallery[index])+'" alt="'+t('छायाचित्र|तस्वीर|Photo')+'"><div class="arrows"><button data-step="-1" aria-label="Previous">←</button>'+(index+1)+' / 23<button data-step="1" aria-label="Next">→</button></div>';if(!dlg.open)dlg.showModal()}
$('#menu').onclick=()=>{dlg.className='';panel.innerHTML=names.map((name,i)=>link(i)).join('')+(top===self&&!matchMedia('(display-mode: standalone)').matches?'<a href="preview.html">'+t('दुसऱ्या स्क्रीनवर पाहा|दूसरे स्क्रीन आकार में देखें|Switch device preview')+' ↗</a>':'');dlg.showModal()}
document.addEventListener('click',e=>{let b=e.target.closest('button,a');if(e.target===dlg||b?.matches('.close,dialog a'))dlg.close();if(!b)return;let d=b.dataset;if(d.photo!=null)photo(+d.photo);if(d.step)photo(index+Number(d.step));})
dlg.onkeydown=e=>{if(dlg.className==='photo'&&['ArrowLeft','ArrowRight'].includes(e.key))photo(index+(e.key==='ArrowLeft'?-1:1))}
dlg.onclose=()=>document.body.style.overflow=''
dlg.addEventListener('beforetoggle',e=>{if(e.newState==='open')document.body.style.overflow='hidden'})
langs.onchange=()=>{let n=active;lang=+langs.value;localStorage.setItem('gbpLang',lang);render();$('#'+ids[n]).scrollIntoView({behavior:'instant'})}
let pending=false
function update(){
pending=false
const y=scrollY,h=innerHeight,ratio=Math.max(0,Math.min(1,y/(h*.78)))
wall.style.opacity=.88-.55*ratio
$('#progress').style.transform='scaleX('+y/Math.max(1,document.documentElement.scrollHeight-h)+')'
active=ids.reduce((a,id,i)=>$('#'+id).getBoundingClientRect().top<h*.45?i:a,0)
$$('nav a').forEach(a=>{const n=a.closest('#dock')? [0,1,1,3,4,4,6,6][active]:active;const sel=a.hash==='#'+ids[n];a.classList.toggle('active',sel);if(sel)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')})
if(!reduced.matches){
$('.portrait').style.transform='translate3d(-50%,'+ratio*12+'%,0)'
for(const v of $$('.visual,.fan')){const r=v.getBoundingClientRect();if(r.bottom<0||r.top>h)continue;const amount=Math.max(-1,Math.min(1,(r.top+r.height/2-h/2)/h));v.style.setProperty('--drift',amount*36+'px')}
}
}
if(location.hash==='#gallery')history.replaceState(null,'','#team')
onscroll=()=>{if(!pending){pending=true;requestAnimationFrame(update)}};onresize=update;render()
if(location.hash&&ids.includes(location.hash.slice(1)))$(location.hash).scrollIntoView({behavior:'instant'})
if('serviceWorker'in navigator&&top===self)navigator.serviceWorker.register('sw.js').catch(()=>{})
