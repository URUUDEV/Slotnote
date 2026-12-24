import test from 'node:test';
import assert from 'node:assert/strict';
import {extractListedServices} from '../public/menu-import.js';
import {modelDraft} from '../lib/menu-import.js';

test('lists preserve quoted prices and require review of absent or unsupported durations',()=>{
 const rows=extractListedServices('Copperline menu\nClassic cut - K120 (30 min)\nBeard trim - K70\nFade - ZMW 180 (1 hour)\nShort cut - K40 (15 mins)\nDeposit K20');
 assert.deepEqual(rows,[
  {name:'Classic cut',price:120,minutes:30},{name:'Beard trim',price:70,minutes:null},
  {name:'Fade',price:180,minutes:60},{name:'Short cut',price:40,minutes:null}
 ]);
});
test('n8n receives only the text and a server credential',async()=>{
 const result=await modelDraft('Beard trim K70',{url:'https://fixture.invalid/webhook/menu',token:'fixture',fetcher:async(url,req)=>{
  assert.equal(url,'https://fixture.invalid/webhook/menu');
  assert.equal(req.headers['X-Slotnote-Webhook-Token'],'fixture');
  assert.equal(req.redirect,'error');
  assert.deepEqual(JSON.parse(req.body),{text:'Beard trim K70'});
  return Response.json({services:[{name:'Beard trim',price:70,minutes:null}]});
 }});
 assert.deepEqual(result,[{name:'Beard trim',price:70,minutes:null}]);
 assert.equal(await modelDraft('Beard trim K70',{url:'',token:''}),null);
});
test('invalid or failed n8n responses cannot become menu drafts',async()=>{
 const config={url:'https://fixture.invalid/webhook/menu',token:'fixture'};
 await assert.rejects(modelDraft('cut',{...config,fetcher:async()=>Response.json({ok:true})}));
 await assert.rejects(modelDraft('cut',{...config,url:'http://fixture.invalid'}));
 await assert.rejects(modelDraft('cut',{...config,fetcher:async()=>new Response('',{status:503})}));
});
