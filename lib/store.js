import {get, put, BlobPreconditionFailedError} from '@vercel/blob';
import {setTimeout as sleep} from 'node:timers/promises';
import {firstVendor} from '../public/catalog.js';
export const fresh=()=>({rows:[],queue:[],sessions:[],rates:[],otp:null,activated:false});
export function forVendor(slug){
  if(!/^[a-z0-9-]+$/.test(slug)||slug.length>56)throw Error('Unknown studio');
  const file=slug===firstVendor?"studio/bookings-v1.json":"studios/"+slug+"/bookings-v1.json";
  async function snapshot(){
    // A compressed response has a weak ETag, which conditional writes reject.
    const result=await get(file,{access:'private',useCache:false,headers:{'accept-encoding':'identity'}});
    if(!result)return {state:fresh(),etag:null};
    return {state:await new Response(result.stream).json(),etag:result.blob.etag};
  }
  async function change(update){
    for(let attempt=0;attempt<6;attempt++){
      const {state,etag}=await snapshot();
      const value=update(state);
      try{
        await put(file,JSON.stringify(state),{access:'private',contentType:'application/json',addRandomSuffix:false,...(etag?{ifMatch:etag}:{allowOverwrite:false})});
        return value;
      }catch(error){
        if(!(error instanceof BlobPreconditionFailedError)&&!(etag===null&&/already exists/i.test(error.message)))throw error;
        await sleep(40+Math.random()*100);
      }
    }
    throw Object.assign(new Error('The diary is busy. Please try again.'),{status:409});
  }

  return {snapshot,change};
}
