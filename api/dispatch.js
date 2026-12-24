import {forVendor} from '../lib/store.js';
import {vendors} from '../public/catalog.js';
import {configured,dispatch} from '../lib/messages.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!process.env.CRON_SECRET||req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)return res.status(401).end();
 if(configured())for(const [slug,studio] of Object.entries(vendors)){if(!studio.test)await dispatch(forVendor(slug));}
 res.status(204).end();
}
