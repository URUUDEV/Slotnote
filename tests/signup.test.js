import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {signup} from '../lib/signup.js';
import {fresh} from '../lib/store.js';
function fixture(verify=false){
  let state=fresh();
  const store={
    snapshot:async()=>({state:structuredClone(state)}),
    change:async update=>{const next=structuredClone(state),result=update(next);state=next;return result}
  };
  const b={key:randomUUID(),name:'Copperline Registration',location:'Ndola',open:540,close:1020,
    deposit:0,password:'fixture password only',services:[{name:'Classic cut',price:120,minutes:30}]};
  const wa={verifyReady:()=>verify,startVerification:async()=> 'challenge',checkVerification:async(id,code)=>id==='challenge'&&code==='123456'};
  return {b,slug:'copperline-registration',store,limits:{change:async fn=>fn({})},wa,num:'260970000009',ip:'fixture',rate:()=>{}};
}
test('signup persists the owner and public profile together and retries do not issue a new session',async()=>{
  const args=fixture(),first=await signup(args);assert.ok(first.token);
  const {state}=await args.store.snapshot();assert.equal(state.profile.services[0][2],120);
  assert.equal(state.owner.verifiedAt,null);assert.notEqual(state.owner.password.key,args.b.password);
  assert.deepEqual(await signup(args),{created:true});
  await assert.rejects(signup({...args,b:{...args.b,key:randomUUID()}}),{status:409});
});
test('existing studio slugs stay private and unsatisfiable deposits are rejected',async()=>{
  const args=fixture();
  for(const slug of ['copperline-studio','reys-beauty-house'])await assert.rejects(signup({...args,slug}),{status:409});
  await assert.rejects(signup({...args,b:{...args.b,deposit:121}}),{status:400});
  assert.equal((await args.store.snapshot()).state.profile,undefined);
});
test('when Verify is connected only the challenged phone can complete publication',async()=>{
  const args=fixture(true);assert.deepEqual(await signup(args),{needsCode:true});
  await assert.rejects(signup({...args,b:{...args.b,code:'111111'}}),{status:401});
  await assert.rejects(signup({...args,num:'260970000010',b:{...args.b,code:'123456'}}),{status:401});
  assert.equal((await args.store.snapshot()).state.owner,undefined);
  assert.ok((await signup({...args,b:{...args.b,code:'123456'}})).created);
  assert.ok((await args.store.snapshot()).state.owner.verifiedAt);
});
