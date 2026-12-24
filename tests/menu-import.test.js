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
test('configured model returns a constrained editable draft',async()=>{
 const result=await modelDraft('Beard trim K70',{key:'fixture',fetcher:async(url,req)=>{
  const body=JSON.parse(req.body);
  assert.equal(body.store,false);assert.equal(body.text.format.strict,true);
  return Response.json({output:[{content:[{type:'output_text',text:'{"services":[{"name":"Beard trim","price":70,"minutes":null}]}'}]}]});
 }});
 assert.deepEqual(result,[{name:'Beard trim',price:70,minutes:null}]);
 assert.equal(await modelDraft('Beard trim K70',{key:''}),null);
});
