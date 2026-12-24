import {randomUUID} from 'node:crypto';
const env=process.env;
const accountReady=()=>/^AC[a-f0-9]{32}$/i.test(env.TWILIO_ACCOUNT_SID||'')&&Boolean(env.TWILIO_AUTH_TOKEN);
export const verifyReady=()=>accountReady()&&/^VA[a-f0-9]{32}$/i.test(env.TWILIO_VERIFY_SERVICE_SID||'');
const sender=()=>String(env.TWILIO_WHATSAPP_FROM||'').replace(/^whatsapp:/,'');
export const configured=()=>verifyReady()&&/^\+[1-9]\d{7,14}$/.test(sender())&&/^HX[a-f0-9]{32}$/i.test(env.TWILIO_BOOKING_CONTENT_SID||'');
const verifyUrl=()=> 'https://verify.twilio.com/v2/Services/'+env.TWILIO_VERIFY_SERVICE_SID;
async function post(url,fields){
  const response=await fetch(url,{
    method:'POST',signal:AbortSignal.timeout(8000),redirect:'error',
    headers:{Authorization:'Basic '+Buffer.from(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams(fields)
  });
  const value=await response.json();
  if(!response.ok)throw Object.assign(Error('Twilio request failed.'),{providerStatus:response.status});
  return value;
}
export async function startVerification(phone){
  const result=await post(verifyUrl()+'/Verifications',{To:'+'+phone,Channel:'whatsapp'});
  if(result.status!=='pending'||!/^VE[a-f0-9]{32}$/i.test(result.sid||''))throw Error('Verification unavailable.');
  return result.sid;
}
export async function checkVerification(sid,code){
  try{
    const result=await post(verifyUrl()+'/VerificationCheck',{VerificationSid:sid,Code:code});
    return result.status==='approved'&&result.sid===sid;
  }catch(err){if(err.providerStatus===404||err.providerStatus===400)return false;throw err}
}
async function sendBooking(to,values){
  const variables=Object.fromEntries(values.map((v,i)=>[String(i+1),String(v)]));
  const result=await post('https://api.twilio.com/2010-04-01/Accounts/'+env.TWILIO_ACCOUNT_SID+'/Messages.json',{
    To:'whatsapp:+'+to,From:'whatsapp:'+sender(),ContentSid:env.TWILIO_BOOKING_CONTENT_SID,ContentVariables:JSON.stringify(variables)
  });
  if(!result.sid||['failed','undelivered'].includes(result.status))throw Error('Message unavailable.');
  return result.sid;
}
export function enqueue(state,row){
  for(const recipient of ['owner',...(row.consent?['customer']:[])]){
    state.queue.push({id:randomUUID(),row:row.id,recipient,to:recipient==='owner'?state.owner.phone:row.phone,values:[row.id,row.state,row.date,row.at,row.services],status:'pending',attempts:0,next:Date.now()});
  }
}
export async function dispatch(store){
  for(let i=0;i<2;i++){
    const due=item=>item.status==='pending'&&item.next<=Date.now();
    if(!(await store.snapshot()).state.queue.some(due))return;
    const msg=await store.change(state=>{
      const item=state.queue.find(due);
      if(item){item.next=Date.now()+120000;item.attempts++}
      return item;
    });
    if(!msg)return;
    let providerId;
    try{providerId=await sendBooking(msg.to,msg.values)}catch{}
    await store.change(state=>{
      const item=state.queue.find(x=>x.id===msg.id);
      if(!item)return;
      if(providerId){item.status='accepted';item.providerId=providerId}
      else{item.status=item.attempts>=5?'failed':'pending';item.next=Date.now()+60000*2**item.attempts}
    });
  }
}
