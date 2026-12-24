import {randomBytes,scrypt as derive,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(derive);
export async function newPassword(password){
 const salt=randomBytes(16).toString('hex');
 const key=await scrypt(password,salt,64);
 return {salt,key:key.toString('hex')};
}
export async function matchesPassword(password,stored){
 const result=await scrypt(password,stored.salt,64);
 return timingSafeEqual(result,Buffer.from(stored.key,'hex'));
}
