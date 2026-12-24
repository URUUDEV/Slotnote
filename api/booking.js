import {createHash, randomBytes, randomUUID} from 'node:crypto';
import * as durable from '../lib/store.js';
import * as whatsapp from '../lib/messages.js';

import {vendors,firstVendor} from '../public/catalog.js';
import {signup,validSlug} from '../lib/signup.js';
import {importerConfigured,modelDraft} from '../lib/menu-import.js';
import {matchesPassword,newPassword} from '../lib/password.js';
const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const assert=(condition,status,message)=>{if(!condition)fail(status,message)};

function phone(value){
  let raw=String(value||'').trim();
  if(!/^[+\d][\d() -]{6,24}$/.test(raw))return '';
  let digits=raw.replace(/\D/g,'');
  if(raw.startsWith('00'))digits=digits.slice(2);
  else if(/^0\d{9}$/.test(digits))digits='260'+digits.slice(1);
  else if(/^[79]\d{8}$/.test(digits))digits='260'+digits;
  else if(!raw.startsWith('+')&&!digits.startsWith('260'))return '';
  if(digits.startsWith('260')&&digits.length!==12)return '';
  return /^[1-9]\d{7,14}$/.test(digits)?digits:'';
}
function rate(db,key,cap,window){
  const now=Date.now();
  db.rates=db.rates.filter(x=>x.until>now);
  const hit=db.rates.find(x=>x.key===key);
  if(hit){assert(hit.count<cap,429,'Please wait before trying again.');hit.count++}
  else db.rates.push({key,count:1,until:now+window});
}
function validate(body,owner,vendor){
  const menu=vendor.services;
  const ids=body.ids;
  assert(Array.isArray(ids)&&ids.length&&ids.length<=menu.length&&ids.every(id=>Number.isInteger(id)&&menu[id])&&new Set(ids).size===ids.length,400,'Choose valid services.');
  const name=String(body.name||'').trim(),num=phone(body.phone),date=String(body.date),at=String(body.at);
  assert(name&&name.length<=70&&num,400,'Enter a name and a valid WhatsApp number.');
  const instant=Date.parse(date+'T'+at+':00+02:00');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(date)&&/^([01]\d|2[0-3]):(00|30)$/.test(at)&&Number.isFinite(instant)&&new Date(date+'T12:00:00Z').toISOString().slice(0,10)===date,400,'Choose a valid date and time.');
  assert(instant>Date.now(),400,'Choose a future time in Ndola.');
  const start=Number(at.slice(0,2))*60+Number(at.slice(3)),end=start+ids.reduce((n,i)=>n+menu[i][3],0);
  assert(start>=vendor.open&&end<=vendor.close,400,'Choose a visit within studio hours.');
  const base=ids.reduce((n,i)=>n+menu[i][2],0),custom=ids.some(i=>menu[i][2]===null);
  const total=custom?(owner?body.total??null:null):base,state=owner?body.state:'Requested';
  assert(['Requested','Confirmed'].includes(state),400,'Choose a valid booking status.');
  assert(total===null||Number.isFinite(total)&&total>=base&&total<=1000000,400,'Enter a valid quote.');
  const paid=owner&&body.paid===vendor.deposit?vendor.deposit:0;
  assert(state!=='Confirmed'||(paid===vendor.deposit&&total!==null&&total>=paid),400,'Confirm the price and required deposit first.');
  return {ids,name,phone:num,date,at,start,end,total,state,paid,services:ids.map(i=>menu[i][0]).join(', '),consent:body.consent===true};
}
const publicRow=({ticket,requestKey,...row})=>row;
const canSee=(db,req,sessionCookie)=>{
  const cookie=String(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(sessionCookie+'='))?.split('=')[1];
  return Boolean(cookie&&db.owner&&db.sessions.some(s=>s.hash===hash(cookie)&&s.until>Date.now()&&s.owner===db.owner.phone));
};
export function makeHandler(getStore=durable.forVendor,wa=whatsapp){
 return async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  try{
    assert(req.method==='POST',405,'Use POST.');
    assert(req.headers['content-type']?.startsWith('application/json')&&req.headers['x-reys-client']==='1',403,'Open the booking website.');
    const origin=req.headers.origin;
    assert(!origin||new URL(origin).host===req.headers.host,403,'Open the booking website.');
    const b=req.body||{},op=b.op;
    if(op==='import-menu'){
      assert(typeof b.text==='string'&&b.text.trim()&&b.text.length<=4000,400,'Paste up to 4,000 characters of service details.');
      if(!importerConfigured())return res.status(200).json({mode:'listed'});
      const ip=hash(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'');
      await getStore('import-limits').change(db=>{rate(db,'menu:'+ip,8,3600000);rate(db,'all',100,3600000)});
      try{
        const safe=b.text.replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g,'[email]').replace(/(?:\+?260|0)(?:[ \-]?\d){9}\b/g,'[phone]');
        return res.status(200).json({mode:'ai',services:await modelDraft(safe)});
      }catch{return res.status(200).json({mode:'listed'});}
    }
    const slug=b.vendor===undefined?firstVendor:b.vendor;
    assert(validSlug(slug)&&!['signup-limits','import-limits'].includes(slug),404,'Unknown studio.');
    const store=getStore(slug);
    const sessionCookie=slug===firstVendor?'__Host-reys_owner':'__Host-slotnote_'+slug;
    const cookie=(value,seconds)=>res.setHeader('Set-Cookie',sessionCookie+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds);
    if(op==='signup'){
      const result=await signup({b,slug,store,limits:getStore('signup-limits'),wa,num:phone(b.phone),ip:hash(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||''),rate});
      if(result.token)cookie(result.token,604800);
      return res.status(200).json({created:!!result.created,needsCode:!!result.needsCode});
    }
    const vendor=Object.hasOwn(vendors,slug)?vendors[slug]:(await store.snapshot()).state.profile;
    assert(vendor,404,'Unknown studio.');
    const passwordAccess=vendor.test||vendor.selfService;
    const available=()=>passwordAccess||wa.configured();
    const inviteHash=slug===firstVendor?process.env.OWNER_INVITE_HASH:process.env['INVITE_'+slug.toUpperCase().replaceAll('-','_')];
    const checkOwner=db=>assert(canSee(db,req,sessionCookie),401,'Sign in to the owner dashboard.');
    const ready=()=>assert(available(),503,'WhatsApp setup is in progress. Online booking opens after the studio connects its sender.');
    const uuid=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
    let out={};
    if(op==='status'){
      const {state}=await store.snapshot();
      out={profile:vendor,ready:available()&&Boolean(state.owner),loginReady:!!passwordAccess||wa.verifyReady(),enrolled:Boolean(state.owner)};
    }else if(op==='test-access'||op==='password-login'){
      assert(passwordAccess,403,'Use WhatsApp verification for this studio.');
      const num=phone(b.phone),pass=b.password;
      assert(num&&typeof pass==='string'&&pass.length>=12&&pass.length<=128,400,'Enter a contact number and a password of 12 to 128 characters.');
      const enrolling=Boolean(b.invite);
      assert(!enrolling||vendor.test,403,'Sign in with your studio password.');
      const token=randomBytes(32).toString('base64url');
      const authorizeInvite=db=>!db.owner&&typeof b.invite==='string'&&hash(b.invite)===inviteHash;
      const {state}=await store.snapshot();
      if(enrolling)assert(authorizeInvite(state),403,'This invitation is invalid or has been used.');
      else{
        await store.change(db=>rate(db,'login:'+hash(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||''),10,600000));
        assert(state.owner?.phone===num&&await matchesPassword(pass,state.owner.password),401,'Check the number and password.');
      }
      const stored=enrolling?await newPassword(pass):null;
      await store.change(db=>{
        if(enrolling){
          assert(authorizeInvite(db),403,'This invitation has been used.');
          db.owner={phone:num,password:stored};
        }
        assert(db.owner?.phone===num,401,'Sign in again.');
        db.sessions=db.sessions.filter(s=>s.until>Date.now()).slice(-4);
        db.sessions.push({hash:hash(token),owner:num,until:Date.now()+604800000});
      });
      cookie(token,604800);out={ready:true};
    }else if(op==='code'){
      assert(!passwordAccess,400,'Use the test studio sign-in.');
      const enrolling=Boolean(b.invite),num=phone(b.phone),challenge=randomBytes(24).toString('hex');
      assert(num,400,'Enter a valid WhatsApp number including the country code.');
      const allowed=db=>enrolling
        ?!db.owner&&typeof b.invite==='string'&&hash(b.invite)===inviteHash
        :Boolean(db.owner&&num===db.owner.phone);
      const {state}=await store.snapshot();
      if(enrolling)assert(allowed(state),403,'This owner invitation is invalid or already used.');
      assert(wa.verifyReady(),503,'Twilio verification is being connected. Please try again later.');
      if(allowed(state)){
        await store.change(db=>{
          assert(allowed(db),409,'The owner account changed. Sign in again.');
          rate(db,'code:minute',1,60000);rate(db,'code:hour',5,3600000);
          db.otp={challenge,phone:num,enrolling,tries:0,until:Date.now()+300000};
        });
        let sid;
        try{sid=await wa.startVerification(num)}
        catch{fail(503,'WhatsApp could not start verification. Please retry in a minute.')}
        await store.change(db=>{assert(db.otp?.challenge===challenge,409,'Request a new verification code.');db.otp.sid=sid});
      }
      out={challenge};
    }else if(op==='login'){
      assert(!passwordAccess,400,'Use the test studio sign-in.');
      assert(wa.verifyReady(),503,'Twilio verification is unavailable.');
      assert(typeof b.code==='string'&&/^\d{4,10}$/.test(b.code),400,'Enter the verification code from WhatsApp.');
      const valid=otp=>otp&&otp.sid&&otp.challenge===b.challenge&&otp.until>Date.now();
      assert(valid((await store.snapshot()).state.otp),401,'Request a fresh verification code.');
      const sid=await store.change(db=>{
        const otp=db.otp;assert(valid(otp)&&otp.tries<5,401,'Request a fresh verification code.');
        otp.tries++;return otp.sid;
      });
      let approved;
      try{approved=await wa.checkVerification(sid,b.code)}
      catch{fail(503,'Twilio could not check that code. Please try again.')}
      assert(approved,401,'The code is incorrect or has expired.');
      const token=randomBytes(32).toString('base64url');
      await store.change(db=>{
        const otp=db.otp;
        assert(valid(otp)&&otp.sid===sid,401,'Request a fresh verification code.');
        if(otp.enrolling){
          assert(!db.owner,409,'This studio already has an owner.');
          db.owner={phone:otp.phone,verifiedAt:new Date().toISOString()};
        }
        assert(db.owner?.phone===otp.phone,401,'This number cannot access the studio.');
        db.otp=null;db.activated=true;
        db.sessions=db.sessions.filter(s=>s.until>Date.now()).slice(-4);
        db.sessions.push({hash:hash(token),owner:db.owner.phone,until:Date.now()+604800000});
      });
      cookie(token,604800);out={ready:wa.configured()};
    }else if(op==='logout'){
      await store.change(db=>{checkOwner(db);const token=req.headers.cookie.split(/;\s*/).find(x=>x.startsWith(sessionCookie+'='))?.split('=')[1];db.sessions=db.sessions.filter(s=>s.hash!==hash(token))});cookie('',0);
    }else if(op==='list'){
      const {state}=await store.snapshot();checkOwner(state);
      if(state.queue.some(q=>q.status==='pending'&&q.next<=Date.now()))await wa.dispatch(store);
      out={rows:state.rows.map(publicRow),waiting:state.queue.filter(q=>q.status==='pending').length,failed:state.queue.filter(q=>q.status==='failed').length};
    }else if(op==='receipt'){
      assert(uuid(b.ticket),404,'Receipt unavailable.');
      const {state}=await store.snapshot(),row=state.rows.find(r=>r.ticket===hash(b.ticket));
      assert(row,404,'Receipt unavailable.');out={row:publicRow(row)};
    }else if(['request','add','update','cancel'].includes(op)){
      ready();const owner=op!=='request';
      out=await store.change(db=>{
        if(owner)checkOwner(db);else assert(db.owner,503,'Online bookings open after owner setup.');
        const previous=db.rows.find(r=>r.id===b.id);
        if(op==='cancel'||op==='update'){
          assert(previous,404,'Booking unavailable.');
          assert(b.version===previous.version,409,'This booking changed. Reopen it to see the latest details.');
        }
        if(op==='add'||op==='request'){
          assert(uuid(b.key),400,'Refresh and try again.');
          const duplicate=db.rows.find(r=>r.requestKey===hash(b.key));
          if(duplicate)return {row:publicRow(duplicate)};
        }
        let row;
        if(op==='cancel'){row=previous;row.state='Cancelled';row.version++}
        else{
          const details=validate(b,owner,vendor);
          if(details.state==='Confirmed')assert(!db.rows.some(r=>r.id!==previous?.id&&r.state==='Confirmed'&&r.date===details.date&&r.start<details.end&&details.start<r.end),409,'This visit overlaps a confirmed appointment.');
          if(!owner){
            assert(uuid(b.ticket)&&b.ticket!==b.key,400,'Refresh and try again.');
            rate(db,'p:'+hash(details.phone),4,3600000);
            rate(db,'i:'+hash(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||''),12,3600000);
          }
          if(op==='update'){row=previous;Object.assign(row,details,{version:row.version+1})}
          else{row={...details,id:'RB-'+randomUUID().slice(0,8).toUpperCase(),ticket:owner?null:hash(b.ticket),requestKey:hash(b.key),version:1};db.rows.unshift(row)}
        }
        if(!passwordAccess)wa.enqueue(db,row);
        return {row:publicRow(row)};
      });
      try{if(!passwordAccess)await wa.dispatch(store)}catch{/* The saved queue is retried by the diary or scheduled task. */}
    }else fail(404,'Unknown action.');
    res.status(200).json(out);
  }catch(e){if(!e.status)console.error('Booking service:',e.name);res.status(e.status||503).json({error:e.status?e.message:'The studio service is temporarily unavailable. Please retry.'})}
 }
}
export default makeHandler();
