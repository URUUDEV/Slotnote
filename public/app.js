import {vendors,firstVendor} from '/catalog.js';

const $=s=>document.querySelector(s),main=$('#main'),modal=$('#modal');
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const route=location.pathname.match(/^\/(book|owner)\/([a-z0-9-]+)\/?$/);
const slug=route?.[2]||(location.pathname==='/'?firstVendor:'');
let profile=Object.hasOwn(vendors,slug)?vendors[slug]:null;
if(!profile&&slug){
  try{profile=(await api('status')).profile}
  catch(err){main.innerHTML='<article class="receipt"><h1>Studio unavailable</h1><p>'+h(err.message)+'</p></article>';document.querySelector('nav').hidden=true}
}
if(!profile){main.innerHTML='<article class="receipt"><h1>Studio unavailable</h1><p>Check the booking link with your studio.</p></article>';document.querySelector('nav').hidden=true;throw Error('Unknown studio')}
const vendor=profile,sandbox=!!vendor.test,selfService=!!vendor.selfService,manual=sandbox||selfService,dep=vendor.deposit;
const svc=vendor.services.map(([name,cat,price,mins,pic])=>[name,cat,price,mins,pic?'/images/'+pic+'.jpg':null]);
const receiptKey=slug===firstVendor?'reys.live.receipt':'slotnote.receipt.'+slug;
const inviteKey='slotnote.invite.'+slug;
const ownerPath='/owner/'+slug,bookPath='/book/'+slug;
const startingView=()=>location.hash==='#owner'||location.pathname.replace(/\/$/,'')===ownerPath?'owner':'guest';
document.body.classList.toggle('test',manual);
$('#studioName').textContent=vendor.name;
const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const now=new Date(),today=dateKey(now),next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1),tomorrow=dateKey(next);
const dateText=d=>new Date(d+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
const minutes=t=>{const [a,b]=t.split(':').map(Number);return 60*a+b},time=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const cost=ids=>ids.reduce((a,id)=>a+(svc[id][2]||0),0),quote=ids=>ids.some(id=>svc[id][2]===null),duration=ids=>ids.reduce((a,id)=>a+svc[id][3],0),services=ids=>ids.map(i=>svc[i][0]).join(', '),money=n=>'K'+n;
const data={rows:[]};let ready=false,loginReady=false,session=false,receiptRow=null,statusKnown=false,ownerFeed='',notifyInfo='',loadSequence=0;
let ticket=localStorage.getItem(receiptKey),requestKey=crypto.randomUUID(),nextTicket=crypto.randomUUID();
async function api(op,body={}){
 const response=await fetch('/api/booking',{method:'POST',headers:{'Content-Type':'application/json','x-reys-client':'1'},body:JSON.stringify({...body,op,vendor:slug}),cache:'no-store'});
 const value=await response.json().catch(()=>({error:'The studio is offline. Please try again.'}));
 if(!response.ok)throw Object.assign(Error(value.error||'Please try again.'),{status:response.status});
 return value;
}
function signIn(){
 const invite=sessionStorage.getItem(inviteKey)||'';
 main.innerHTML='<article class="receipt"><p class="ey">'+h(vendor.name)+' · Owner access</p><h2>'+(invite?'Set up your studio':'Studio sign-in')+'</h2><p class="muted">'+(invite?'Enter the WhatsApp number you control. Once verified, it will receive your sign-in codes and booking alerts.':'Use the WhatsApp number registered to the studio owner.')+'</p><form id="auth"><label>Your WhatsApp number<input type="tel" id="number" placeholder="+260 …" autocomplete="tel" required></label><button class="btn wide">'+(invite?'Verify my WhatsApp number':'Send sign-in code')+'</button></form><p id="loginStatus" role="status" class="sub"></p></article>';
 const form=$('#auth');
 if(manual){testSignIn(form,invite);return}
 if(!loginReady){form.querySelector('button').disabled=true;$('#loginStatus').textContent=statusKnown?'WhatsApp verification opens once the studio connects Twilio.':'Studio connection unavailable. Refresh to try again.';return}
 form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('button');btn.disabled=true;try{
 const {challenge}=await api('code',{phone:$('#number').value,invite});
 form.innerHTML='<label>WhatsApp code<input required id="otp" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{4,10}"></label><button class="btn wide">'+(invite?'Finish setup':'Sign in')+'</button><button class="link" type="button" id="restart">Enter number again</button>';
 $('#restart').onclick=signIn;$('#loginStatus').textContent='Check your WhatsApp messages. Enter the code within five minutes.';$('#otp').focus();
 form.onsubmit=async ev=>{ev.preventDefault();const send=form.querySelector('button');send.disabled=true;try{const result=await api('login',{challenge,code:$('#otp').value});ready=result.ready;sessionStorage.removeItem(inviteKey);await refreshOwner()}catch(err){$('#loginStatus').textContent=err.message}finally{send.disabled=false}};
 }catch(err){$('#loginStatus').textContent=err.message;btn.disabled=false}};
}
async function refreshOwner(){
 if(view!=='owner'||modal.open)return;
 const seq=++loadSequence;
 try{const value=await api('list');if(view!=='owner'||seq!==loadSequence||modal.open)return;
 const feed=JSON.stringify(value);if(!session||ownerFeed!==feed){session=true;data.rows=value.rows;ownerFeed=feed;notifyInfo=value.failed?value.failed+' WhatsApp notices need manual follow-up.':value.waiting?value.waiting+' WhatsApp notices queued.':'';owner()}}
 catch(err){if(view!=='owner'||seq!==loadSequence)return;if(err.status===401){data.rows=[];session=false;ownerFeed='';if(!$('#auth'))signIn()}else if(!session){main.innerHTML='<article class="receipt"><p>'+h(err.message)+'</p><button id="retry">Retry</button></article>';$('#retry').onclick=refreshOwner}}
}
async function refreshReceipt(){const target=ticket;if(!target||view!=='guest')return;try{const {row}=await api('receipt',{ticket:target});if(ticket===target&&view==='guest'&&JSON.stringify(row)!==JSON.stringify(receiptRow)){receiptRow=row;receipt(row)}}catch(err){if(err.status===404&&ticket===target){ticket=null;localStorage.removeItem(receiptKey);render()}}}
let view='guest',tab='Requests',day=today,filter='All',selected=[],draft={name:'',phone:'',date:tomorrow,at:'09:00'};
const icon=(kind)=>'<svg class="ico" aria-hidden="true" viewBox="0 0 24 24">'+({pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'}[kind])+'</svg>';
function nav(v){view=v;document.title=(v==='owner'?'Owner dashboard':'Book a visit')+' · '+vendor.name+' | Slotnote';$('#guest').classList.toggle('active',v==='guest');$('#studio').classList.toggle('active',v==='owner');$('#guest').setAttribute('aria-pressed',v==='guest');$('#studio').setAttribute('aria-pressed',v==='owner');render();scrollTo(0,0)}
function render(){if(view==='owner'){if(session)owner();else signIn();refreshOwner()}else if(ticket){if(receiptRow)receipt(receiptRow);else main.innerHTML='<article class="receipt"><p>Loading your appointment…</p></article>';refreshReceipt()}else booking()}
function switchView(v){history.replaceState(null,'',v==='owner'?ownerPath:bookPath);nav(v)}
$('#guest').onclick=()=>switchView('guest');$('#studio').onclick=()=>switchView('owner');
const hero='<div class="hero"><div class="herocopy"><p class="ey">'+(sandbox?'Slotnote · Test workspace':'Book an appointment')+'</p><h1>'+h(vendor.name)+'</h1><div class="facts"><span>'+icon('pin')+' '+h(vendor.location)+'</span><span>'+icon('clock')+' '+time(vendor.open)+'–'+time(vendor.close)+'</span></div></div><div class="heropic" aria-hidden="true">'+ (manual?'<span class="barbermark">'+h(vendor.initials)+'</span>':'')+'</div></div>';
function times(ids){let options='';for(let m=vendor.open;m+Math.max(30,duration(ids))<=vendor.close;m+=30){let t=time(m);options+='<option>'+t+'</option>'}return options}
function recipient(value){
 const raw=String(value||'').trim();
 if(!/^[+0-9][0-9 ()-]*$/.test(raw))return '';
 let digits=raw.replace(/\D/g,'');
 if(raw.startsWith('00'))digits=digits.slice(2);
 else if(/^0[1-9]\d{8}$/.test(digits))digits='260'+digits.slice(1);
 else if(!raw.startsWith('+')&&/^[79]\d{8}$/.test(digits))digits='260'+digits;
 else if(!raw.startsWith('+')&&!digits.startsWith('260'))return '';
 if(digits.startsWith('260')&&!/^260[1-9]\d{8}$/.test(digits))return '';
 return /^[1-9]\d{7,14}$/.test(digits)?digits:'';
}
function booking(){main.innerHTML=hero+'<form id="request"><div class="grid"><div><div class="sectionhead"><div><p class="ey">Service menu</p><h2>Choose your services</h2></div></div><div class="filters" id="filters"></div><div class="cards" id="cards"></div><div class="details"><p class="ey">Visit details</p><h2>When suits you?</h2><div class="fields"><label>Preferred date<input required type="date" id="date" min="'+today+'"></label><label>Preferred time<select id="at" required></select></label><label>Your name<input required maxlength="70" id="name" placeholder="First and last name" autocomplete="name"></label><label>WhatsApp number<input required type="tel" maxlength="25" id="phone" placeholder="+260 …" autocomplete="tel"></label></div><label style="margin-top:14px"><input type="checkbox" id="consent" style="width:auto;display:inline"> Send me WhatsApp updates about this appointment.</label></div></div><aside class="slip"><p class="ey">Booking summary</p><h2>Your appointment</h2><div id="summary" aria-live="polite"></div><div class="callout"><b>'+(dep?'K'+dep+' deposit to confirm</b><br>Your deposit goes towards your total. The studio will share payment details after reviewing your request.':'No deposit required</b><br>The studio will confirm your requested time.'+(sandbox?' Use sample contact details in this test workspace.':''))+'</div><button class="btn wide" type="submit">Request appointment &nbsp; →</button><p class="err" role="alert" id="error"></p></aside></div></form>';
for(const k of ['date','at','name','phone']){const el=$('#'+k);el.oninput=()=>{draft[k]=el.value;summary()};if(k!=='at')el.value=draft[k]}
if(manual){$('#consent').closest('label').hidden=true;$('#phone').closest('label').firstChild.textContent=sandbox?'Test contact number':'Contact number';}
menu();const send=$('#request button[type=submit]');send.disabled=!ready;
if(!ready)$('#error').textContent=sandbox?'Booking opens once the test owner completes setup.':statusKnown?'Online booking opens after the studio completes WhatsApp setup.':'Checking booking availability…';
$('#request').onsubmit=async e=>{e.preventDefault();if(!selected.length){$('#error').textContent='Choose at least one service.';$('#cards button').focus();return}if(!draft.name.trim()||!recipient(draft.phone)){$('#error').textContent='Enter a name and a Zambian mobile number, or include the international country code.';return}if(new Date(draft.date+'T'+draft.at)<=new Date()){$('#error').textContent='Choose a future date and time.';return}
send.disabled=true;
try{const result=await api('request',{...draft,ids:selected,consent:$('#consent').checked,key:requestKey,ticket:nextTicket});ticket=nextTicket;localStorage.setItem(receiptKey,ticket);receiptRow=result.row;render();scrollTo(0,0)}
catch(err){$('#error').textContent=err.message;send.disabled=false}}}
function menu(){$('#filters').innerHTML=['All',...new Set(svc.map(s=>s[1]))].map(f=>'<button type="button" aria-pressed="'+(filter===f)+'" class="'+(filter===f?'active':'')+'" data-f="'+f+'">'+f+'</button>').join('');
$('#filters').querySelectorAll('button').forEach(b=>b.onclick=()=>{filter=b.dataset.f;menu();$('#filters [data-f="'+filter+'"]').focus()});
$('#cards').innerHTML=svc.map(([n,c,p,d,img],i)=>{const on=selected.includes(i);return filter!=='All'&&c!==filter?'':'<button class="service '+(on?'sel':'')+'" data-i="'+i+'" aria-pressed="'+on+'" type="button">'+(img?'<img src="'+img+'" alt="">':'<span aria-hidden="true" class="service-letter">'+h(n[0])+'</span>')+'<span><b>'+h(n)+'</b><small>'+(p?money(p):'Custom quote')+'</small></span><span class="pick" aria-hidden="true">'+(on?'✓':'+')+'</span></button>'}).join('');
$('#cards').querySelectorAll('button').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;selected=selected.includes(i)?selected.filter(x=>x!==i):[...selected,i];menu();$('#cards [data-i="'+i+'"]').focus()});
$('#at').innerHTML=times(selected);$('#at').value=draft.at;if(!$('#at').value){$('#at').selectedIndex=0;draft.at=$('#at').value}if(ready)$('#error').textContent='';summary()}
const line=(a,b)=>'<div class="line"><span>'+a+'</span><strong>'+b+'</strong></div>';
function summary(){$('#summary').innerHTML='<hr class="rule">'+(selected.length?selected.map(i=>line(h(svc[i][0]),svc[i][2]?money(svc[i][2]):'To quote')).join(''):'<p class="muted">Choose a service to start your booking.</p>')+'<hr class="rule">'+line('Estimated total',quote(selected)?'To be agreed':money(cost(selected)))+'<p class="sub">'+(draft.date?h(dateText(draft.date)):'Choose a date')+' · '+h(draft.at)+' preferred</p>'}
function pill(r){return '<span class="pill '+(r.state==='Confirmed'?'good':r.state==='Cancelled'?'ended':'')+'">'+(r.state==='Requested'?'Awaiting confirmation':r.state)+'</span>'}
function receipt(r){const confirmed=r.state==='Confirmed';main.innerHTML='<article class="receipt">'+pill(r)+'<h1>'+(confirmed?'You’re booked.':r.state==='Cancelled'?'Visit cancelled.':'Request received.')+'</h1><p class="muted">'+(confirmed?'Your studio visit is confirmed, '+h(r.name)+'.':r.state==='Cancelled'?'You can request a new visit below.':'Thank you, '+h(r.name)+'. The studio will review your preferred time. Your status updates here when the studio responds.')+'</p><hr class="rule"><p class="ey">'+h(vendor.name)+'</p><h2>'+h(services(r.ids))+'</h2><p>'+h(dateText(r.date))+' · '+h(r.at)+'</p><p class="sub">'+h(vendor.location)+'</p><hr class="rule">'+line('Service total',r.total==null?'Awaiting quote':money(r.total))+line('Deposit received',money(r.paid))+line('Remaining balance',r.total==null?'Awaiting quote':money(r.total-r.paid))+'<hr class="rule"><p class="sub">Booking reference · '+h(r.id)+'</p><button class="link" id="again">Book another visit</button></article>';$('#again').onclick=()=>{ticket=null;receiptRow=null;requestKey=crypto.randomUUID();nextTicket=crypto.randomUUID();localStorage.removeItem(receiptKey);selected=[];filter='All';draft={name:'',phone:'',date:tomorrow,at:'09:00'};render()}}
function owner(){if(!session){signIn();return}const pending=data.rows.filter(r=>r.state==='Requested'),list=tab==='Requests'?pending:data.rows.filter(r=>r.state==='Confirmed'&&r.date===day).sort((a,b)=>a.at.localeCompare(b.at));
main.innerHTML='<div class="desk"><div class="ownerhead"><div><p class="ey">'+h(vendor.name)+' · Owner</p><h1>Studio diary</h1><p class="ownermeta">'+pending.length+' waiting · '+data.rows.filter(r=>r.state==='Confirmed'&&r.date===today).length+' confirmed today</p></div><button id="add">+ Phone booking</button></div><div class="tabs">'+['Requests','Diary'].map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'active':'')+'">'+t+(t==='Requests'?' ('+pending.length+')':'')+'</button>').join('')+'</div><section class="panel"><div class="sectionhead"><div><p class="ey">'+(tab==='Requests'?'Inbox':'Schedule')+'</p><h2>'+(tab==='Requests'?'Booking requests':h(dateText(day)))+'</h2></div>'+(tab==='Diary'?'<label><span class="visually">Diary date</span><input id="day" type="date" value="'+h(day)+'"></label>':'')+'</div>'+(list.length?list.map(r=>'<div class="row"><div><b>'+h(r.name)+'</b><div>'+h(services(r.ids))+'</div><span class="sub">'+h(dateText(r.date))+' · '+h(r.at)+(tab==='Diary'?'–'+time(minutes(r.at)+duration(r.ids)):' preferred')+'</span></div><button data-id="'+h(r.id)+'">'+(tab==='Requests'?'Review':'Open')+'</button></div>').join(''):'<p class="empty">'+(tab==='Requests'?'All caught up. New customer requests appear here.':'No confirmed visits for this date.')+'</p>')+'</section><p class="sub" role="status">'+h(notifyInfo)+'</p><div class="actions"><a id="public-link" href="'+bookPath+'">Customer booking page</a><button id="copy-link">Copy booking link</button><button class="link" id="logout">Sign out</button></div></div>';
$('#copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(location.origin+bookPath);$('#copy-link').textContent='Link copied'}catch{prompt('Copy this booking link',location.origin+bookPath)}};
$('#logout').onclick=async()=>{try{await api('logout');session=false;data.rows=[];ownerFeed='';signIn()}catch(err){alert(err.message)}};main.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;owner()});main.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>edit(data.rows.find(r=>r.id===b.dataset.id)));if($('#day'))$('#day').onchange=e=>{if(e.target.value){day=e.target.value;owner()}};$('#add').onclick=()=>edit(null)}
function popup(title,body){modal.innerHTML='<div class="sectionhead"><h2 id="dialogtitle">'+title+'</h2><button id="close" aria-label="Close dialog">×</button></div>'+body;if(!modal.open)modal.showModal();$('#close').onclick=()=>modal.close()}
function edit(r){const fresh=!r,original=r,createKey=crypto.randomUUID();r=r||{id:'RB-'+Date.now().toString(36).slice(-6).toUpperCase(),name:'',phone:'',ids:[0],date:tab==='Diary'?day:today,at:time(vendor.open),paid:0,total:svc[0][2],state:'Requested'};
popup(fresh?'Add a phone booking':'Booking details','<form id="edit">'+(fresh?'<label>Customer name<input id="en" required maxlength="70"></label><label>Caller’s WhatsApp number<input id="ephone" type="tel" autocomplete="tel" placeholder="097… or +260…" required maxlength="25"></label><label>Service<select id="es">'+svc.map((s,i)=>'<option value="'+i+'">'+h(s[0])+'</option>').join('')+'</select></label>':'<p><b>'+h(r.name)+'</b> · '+h(r.phone)+'</p><p class="sub">'+h(services(r.ids))+'</p>')+(fresh?'<label><input id="econsent" type="checkbox" style="width:auto;display:inline"> Caller agreed to WhatsApp booking updates</label>':'')+'<div class="fields"><label>Agreed date<input required type="date" id="ed" value="'+h(r.date)+'"></label><label>Start time<select id="et">'+times(r.ids)+'</select></label></div><label>Agreed total (K)<input required id="ec" type="number" min="'+dep+'" step=".01" value="'+(r.total??'')+'" '+(quote(r.ids)?'':'readonly')+'></label><label style="display:flex;align-items:center;gap:8px"><input id="ep" style="width:auto" type="checkbox" '+(r.paid?'checked':'')+'> K'+dep+' deposit received</label><p class="sub">Save a request while the deposit is outstanding. Confirm the time once the K'+dep+' deposit arrives.</p><p class="err" id="ee" role="alert"></p><div class="actions"><button class="btn" type="submit">'+(fresh?'Save phone booking':r.state==='Confirmed'?'Save changes':'Confirm booking')+'</button>'+(!fresh?'<button type="button" id="preview">Message preview</button>':'')+'</div>'+(!fresh?'<button type="button" class="link" id="cancel">Cancel booking</button>':'')+'</form>');
if(!dep){$('#ep').closest('label').hidden=true;$('#ep').closest('label').nextElementSibling.textContent='This studio confirms appointments without a deposit.'}
if(manual&&$('#econsent'))$('#econsent').closest('label').hidden=true;
if(sandbox&&$('#preview'))$('#preview').hidden=true;
$('#et').value=r.at;if(fresh)$('#es').onchange=()=>{const s=svc[+$('#es').value];$('#ec').value=s[2]??'';$('#ec').readOnly=s[2]!==null;$('#et').innerHTML=times([+$('#es').value])};
$('#edit').onsubmit=async e=>{e.preventDefault();const upd={...r,ids:fresh?[+$('#es').value]:r.ids,name:fresh?$('#en').value.trim():r.name,phone:fresh?$('#ephone').value.trim():r.phone,date:$('#ed').value,at:$('#et').value,total:+$('#ec').value,paid:$('#ep').checked?dep:0,state:fresh&&dep&&!$('#ep').checked?'Requested':'Confirmed'};if(fresh&&!recipient(upd.phone)){$('#ee').textContent='Enter the caller’s WhatsApp number with a valid country code.';return}if(!upd.name){$('#ee').textContent='Enter the customer’s name.';return}if(dep&&!fresh&&!upd.paid){$('#ee').textContent='Record the deposit before confirming.';return}if(upd.state==='Confirmed'&&data.rows.some(x=>x.id!==r.id&&x.state==='Confirmed'&&x.date===upd.date&&minutes(x.at)<minutes(upd.at)+duration(upd.ids)&&minutes(upd.at)<minutes(x.at)+duration(x.ids))){$('#ee').textContent='That time overlaps another visit. Choose another time.';return}const send=$('#edit button[type=submit]');send.disabled=true;try{
const {row}=await api(fresh?'add':'update',{...upd,consent:fresh?$('#econsent').checked:r.consent,key:createKey});tab=row.state==='Confirmed'?'Diary':'Requests';day=row.date;modal.close();ownerFeed='';await refreshOwner()
}catch(err){$('#ee').textContent=err.message;send.disabled=false}};
if(!fresh){$('#preview').onclick=()=>message(r,$('#ed').value,$('#et').value,$('#ec').value);$('#cancel').onclick=()=>{popup('Cancel this visit?','<p>'+h(r.name)+' · '+h(dateText(r.date))+' at '+h(r.at)+'</p><div class="actions"><button id="keep">Keep booking</button><button class="btn" id="yes">Cancel visit</button></div>');$('#keep').onclick=()=>edit(original);$('#yes').onclick=async()=>{try{await api('cancel',{id:r.id,version:r.version});modal.close();ownerFeed='';await refreshOwner()}catch(err){alert(err.message)}}}}}
function message(r,d=r.date,t=r.at,c=r.total){const confirmed=r.state==='Confirmed'&&d===r.date&&t===r.at&&Number(c)===r.total;const msg=confirmed?'Hi '+r.name+', your visit at '+vendor.name+' is confirmed for '+dateText(d)+' at '+t+'. '+services(r.ids)+'. Total '+money(r.total)+', deposit received '+money(r.paid)+', balance '+money(r.total-r.paid)+'. See you at '+vendor.location+'.':'Hi '+r.name+', can we agree '+dateText(d)+' at '+t+' for '+services(r.ids)+'? '+(c!==null&&c!==''?'The total is '+money(c)+'. ':'')+(dep?'A K'+dep+' deposit secures your visit at '+vendor.name+'.':'No deposit is required.');const to=recipient(r.phone);
 const body=msg;
 const send=to?'<p class="sub" style="margin-top:12px">To +'+h(to)+'. Review the message in WhatsApp and tap Send.</p><a class="btn wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+to+'?text='+encodeURIComponent(body)+'">Open WhatsApp ↗</a>':'<p class="sub">This sample has no WhatsApp number. Add a phone booking to try sending.</p>';
 popup('WhatsApp preview','<p class="msg">'+h(body)+'</p>'+send+'<button class="wide" id="done">Done</button>');$('#done').onclick=()=>modal.close()}
window.onhashchange=()=>nav(startingView());
async function boot(){
 const invite=new URLSearchParams(location.hash.slice(1)).get('setup');
 if(invite){sessionStorage.setItem(inviteKey,invite);history.replaceState(null,'',ownerPath)}
 try{const st=await api('status');ready=st.ready;loginReady=st.loginReady;statusKnown=true;if(st.enrolled)sessionStorage.removeItem(inviteKey)}
 catch{statusKnown=false}
 nav(startingView());
}
boot();setInterval(()=>{if(document.hidden)return;if(view==='owner'&&session)refreshOwner();else if(ticket)refreshReceipt()},12000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(view==='owner'&&session)refreshOwner();else if(ticket)refreshReceipt()}});

function testSignIn(form,invite){
 main.querySelector('h2').textContent=selfService?'Owner sign-in':invite?'Set up your test studio':'Test owner sign-in';
 main.querySelector('.receipt>.muted').textContent=invite?'Choose a sign-in number and password for the test diary. You can use a sample number.':'Enter the number and password you chose during setup.';
 form.innerHTML='<label>Sign-in number<input type="tel" id="number" autocomplete="username" placeholder="+260 …" required></label><label>'+(invite?'Create a password':'Password')+'<input id="testpass" type="password" minlength="12" maxlength="128" autocomplete="'+(invite?'new-password':'current-password')+'" required></label><button class="btn wide">'+(invite?'Finish setup':'Sign in')+'</button>';
 $('#loginStatus').textContent=selfService?'Use the phone number and password you registered with.':invite?'Use at least 12 characters. This test workspace sends no WhatsApp messages.':'First time here? Open the private owner invitation.';
 form.onsubmit=async e=>{
   e.preventDefault();const btn=form.querySelector('button');btn.disabled=true;
   try{await api(selfService?'password-login':'test-access',{phone:$('#number').value,password:$('#testpass').value,invite});
     ready=true;sessionStorage.removeItem(inviteKey);await refreshOwner()
   }catch(err){$('#loginStatus').textContent=err.message}finally{btn.disabled=false}
 };
}
