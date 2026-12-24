import {extractListedServices} from '/menu-import.js';
const el=id=>document.getElementById(id);
const form=el('setup'),panels=[...form.querySelectorAll('fieldset')];
const key=crypto.randomUUID();
let step=0,slugEdited=false,busy=false,verifying=false;
const minutes=time=>{const [h,m]=time.split(':').map(Number);return h*60+m};
const menu=()=>[...el('services').children].map(row=>({name:row.querySelector('.service-name').value.trim(),price:Number(row.querySelector('.price').value),minutes:Number(row.querySelector('.duration').value)}));
function preview(){
 const name=el('business').value.trim()||'Your studio';
 el('preview-name').textContent=name;el('mark').textContent=Array.from(name)[0].toUpperCase();el('preview-location').textContent=el('location').value;
 const lines=menu().filter(s=>s.name).map(s=>{const p=document.createElement('p'),price=document.createElement('b');price.textContent='K'+s.price;p.append(s.name,price);return p});
 el('preview-menu').replaceChildren(...lines);el('preview-hours').textContent='Daily · '+el('open').value+'–'+el('close').value;el('preview-deposit').textContent=Number(el('deposit').value)?'K'+el('deposit').value+' deposit':'No deposit required';
}
function addService(target=el('services'),draft=null){
 const rows=target;rows.append(el('service-template').content.cloneNode(true));
 const row=rows.lastElementChild;if(draft){row.querySelector('.service-name').value=draft.name;row.querySelector('.price').value=draft.price??'';row.querySelector('.duration').value=draft.minutes??''}
 row.querySelector('.remove').onclick=()=>{row.remove();refreshRows();preview();if(!el('draft-rows').children.length)el('review-draft').hidden=true};
 refreshRows();return row;
}
function refreshRows(){const rows=el('services').children;for(const row of rows)row.querySelector('.remove').hidden=rows.length===1;el('add-service').disabled=rows.length>=20}
function show(i){
 step=i;panels.forEach((panel,n)=>panel.hidden=n!==i);
 el('heading').textContent=['Create your studio','Set services and hours','Set up owner access'][i];
 el('position').textContent='Step '+(i+1)+' of 3';el('back').hidden=i===0;el('continue').textContent=i===2?(verifying?'Verify and publish':'Publish booking page'):'Continue →';
 el('issue').textContent='';scrollTo(0,0);
}
function valid(){
 for(const node of panels[step].querySelectorAll('input,select'))if(!node.closest('[hidden]')&&!node.reportValidity())return false;
 if(step===1){
  if(!el('review-draft').hidden){el('import-status').textContent='Add your reviewed services, or remove the draft rows first.';el('import-status').scrollIntoView({block:'nearest'});return false}
  const span=minutes(el('close').value)-minutes(el('open').value);
  if(span<=0||menu().some(s=>s.minutes>span))throw Error('Each service must fit within your opening hours.');
  if(menu().some(s=>s.price<Number(el('deposit').value)))throw Error('Your deposit cannot exceed a service price.');
 }
 return true;
}
function success(slug){
 form.hidden=true;el('success').hidden=false;el('position').textContent='Studio created';el('heading').textContent='Your studio is open';
 const link=location.origin+'/book/'+slug;
 el('share-link').value=link;el('wa').href='https://wa.me/?text='+encodeURIComponent('Book with '+el('business').value.trim()+' on Slotnote: '+link);
 el('owner').href='/owner/'+slug;el('preview').href=link;
 el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(link);el('saved').textContent='Booking link copied.'}catch{el('share-link').select();el('saved').textContent='Copy the selected booking link.'}};
 el('password').value='';el('otp').value='';scrollTo(0,0);
}
el('business').oninput=()=>{if(!slugEdited)el('slug').value=el('business').value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').slice(0,55).replace(/^-|-$/g,'')};
el('slug').oninput=()=>{slugEdited=Boolean(el('slug').value)};
el('add-service').onclick=()=>addService().querySelector('input').focus();
el('back').onclick=()=>{if(!busy){verifying=false;el('verify-field').hidden=true;el('otp').required=false;el('otp').value='';show(step-1)}};
form.oninput=preview;
form.onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 try{
  if(!valid())return;if(step<2){show(step+1);return}
  busy=true;el('continue').disabled=true;el('back').disabled=true;el('issue').textContent='';
  const slug=el('slug').value,body={op:'signup',vendor:slug,key,name:el('business').value,location:el('location').value,open:minutes(el('open').value),close:minutes(el('close').value),services:menu(),deposit:Number(el('deposit').value),phone:el('phone').value,password:el('password').value,code:verifying?el('otp').value:undefined};
  const response=await fetch('/api/booking',{method:'POST',headers:{'Content-Type':'application/json','x-reys-client':'1'},body:JSON.stringify(body)});
  const data=await response.json();if(!response.ok){if(response.status===409)show(0);throw Error(data.error||'Please try again.')}
  if(data.needsCode){verifying=true;el('verify-field').hidden=false;el('otp').required=true;el('continue').textContent='Verify and publish';el('otp').focus();return}
  if(data.created)success(slug);
 }catch(err){el('issue').textContent=err.message}finally{busy=false;el('continue').disabled=false;el('back').disabled=false}
};
el('draft-menu').onclick=async()=>{
 const text=el('menu-text').value.trim(),status=el('import-status');
 if(!text){status.textContent='Paste a service list first.';return}
 el('draft-menu').disabled=true;el('review-draft').hidden=true;status.textContent='Reading your service list…';
 try{
   let result={mode:'listed'};
   try{
     const response=await fetch('/api/booking',{method:'POST',headers:{'Content-Type':'application/json','x-reys-client':'1'},body:JSON.stringify({op:'import-menu',text})});
     if(response.ok)result=await response.json();
   }catch{}
   const draft=result.mode==='ai'?result.services:extractListedServices(text);
   el('draft-rows').replaceChildren();
   for(const row of draft)addService(el('draft-rows'),row);
   el('review-draft').hidden=!draft.length;
   status.textContent=draft.length?(result.mode==='ai'?'AI draft ready.':'Drafted from listed details.'):'No services found. Try one service per line with its price in K, or add it manually.';
 }finally{el('draft-menu').disabled=false}
};
el('use-draft').onclick=()=>{
 const incoming=[...el('draft-rows').children],current=[...el('services').children];
 if(!incoming.length)return;
 for(const row of incoming)for(const input of row.querySelectorAll('input,select'))if(!input.reportValidity())return;
 const blank=current.length===1&&!current[0].querySelector('.service-name').value&&!current[0].querySelector('.price').value;
 if(incoming.length+(blank?0:current.length)>20){el('import-status').textContent='You can add up to 20 services. Remove some items before continuing.';return}
 if(blank)current[0].remove();
 for(const row of incoming){
   const name=row.querySelector('.service-name').value.trim();
   if(name)addService(el('services'),{name,price:row.querySelector('.price').value,minutes:row.querySelector('.duration').value});
 }
 if(!el('services').children.length)addService();
 el('draft-rows').replaceChildren();el('review-draft').hidden=true;el('import-status').textContent='Reviewed services added to your menu.';preview();
};
addService();preview();show(0);el('continue').disabled=false;
