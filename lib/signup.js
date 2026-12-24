import {createHash,randomBytes} from 'node:crypto';
import {newPassword} from './password.js';
import {vendors} from '../public/catalog.js';
const digest=value=>createHash('sha256').update(value).digest('hex');
const reject=(status,message)=>{throw Object.assign(Error(message),{status})};
export const validSlug=s=>typeof s==='string'&&s.length>=3&&s.length<=55&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&!(s in Object.prototype);
function label(value,max,field){
  if(typeof value!=='string'||!value.trim()||value.trim().length>max||/[\x00-\x1f]/.test(value))reject(400,'Enter a valid '+field+'.');
  return value.trim();
}
function profileFrom(b){
  const name=label(b.name,70,'business name'),location=label(b.location,100,'location');
  const {open,close,deposit}=b;
  if(![open,close].every(x=>Number.isInteger(x)&&x%30===0)||open<0||close>1440||close<=open)reject(400,'Choose opening and closing times on the hour or half hour.');
  if(!Number.isInteger(deposit)||deposit<0||deposit>1000000)reject(400,'Enter a valid deposit in kwacha.');
  if(!Array.isArray(b.services)||!b.services.length||b.services.length>20)reject(400,'Add between one and 20 services.');
  const services=b.services.map(item=>{
    const service=label(item?.name,70,'service name'),price=item.price,minutes=item.minutes;
    if(!Number.isInteger(price)||price<1||price>1000000||price<deposit)reject(400,'Each price must be positive and cover the deposit.');
    if(!Number.isInteger(minutes)||minutes<30||minutes%30||minutes>close-open)reject(400,'Choose a service duration that fits your hours.');
    return [service,'Services',price,minutes];
  });
  return {name,location,open,close,deposit,services,initials:Array.from(name)[0],selfService:true};
}
export async function signup({b,slug,store,limits,wa,num,ip,rate}){
  if(Object.hasOwn(vendors,slug))reject(409,'That booking link is already in use. Choose another.');
  const profile=profileFrom(b),pass=b.password;
  if(!num||typeof pass!=='string'||pass.length<12||pass.length>128)reject(400,'Use a valid phone number and a password of 12 to 128 characters.');
  if(typeof b.key!=='string'||!/^[a-f0-9-]{36}$/.test(b.key))reject(400,'Refresh and try again.');
  const key=digest(b.key);
  const sameAttempt=db=>db.signupKey===key&&db.owner?.phone===num;
  const {state}=await store.snapshot();
  if(state.owner&&!sameAttempt(state))reject(409,'That booking link is already in use. Choose another.');
  if(state.owner&&sameAttempt(state))return {created:true}; // The prior response may have been lost. Use normal sign-in.
  const verify=wa.verifyReady();
  if(verify&&!b.code){
    await limits.change(db=>{rate(db,'ip:'+ip,8,3600000);rate(db,'phone:'+digest(num),3,3600000)});
    const sid=await wa.startVerification(num);
    await store.change(db=>{
      if(db.owner)reject(409,'This booking link is already in use.');
      db.signupChallenge={sid,key,num,until:Date.now()+300000,tries:0};
    });
    return {needsCode:true};
  }
  if(verify){
    if(typeof b.code!=='string'||!/^\d{4,10}$/.test(b.code))reject(400,'Enter the code from WhatsApp.');
    const sid=await store.change(db=>{
      const c=db.signupChallenge;
      if(!c||c.key!==key||c.num!==num||c.tries>=5||c.until<Date.now())reject(401,'Request a new verification code.');
      c.tries++;return c.sid;
    });
    if(!await wa.checkVerification(sid,b.code))reject(401,'The verification code was not accepted.');
  }else{
    await limits.change(db=>rate(db,'signup:'+ip,12,3600000));
  }
  const password=await newPassword(pass),token=randomBytes(32).toString('base64url');
  await store.change(db=>{
    if(db.owner)reject(409,'This booking link is already in use. Sign in if it belongs to you.');
    db.profile=profile;db.owner={phone:num,password,verifiedAt:verify?new Date().toISOString():null};
    db.signupKey=key;delete db.signupChallenge;
    db.sessions=[{hash:digest(token),owner:num,until:Date.now()+604800000}];
  });
  return {created:true,token};
}
