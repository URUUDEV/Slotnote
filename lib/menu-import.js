import {cleanDraft} from '../public/menu-import.js';

export const importerConfigured=()=>Boolean(process.env.N8N_MENU_WEBHOOK_URL&&process.env.N8N_MENU_WEBHOOK_TOKEN);

export async function modelDraft(text,{
  fetcher=fetch,url=process.env.N8N_MENU_WEBHOOK_URL,token=process.env.N8N_MENU_WEBHOOK_TOKEN
}={}){
  if(!url||!token)return null;
  const endpoint=new URL(url);
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.hash){
    throw Error('Configure an HTTPS n8n production webhook.');
  }
  const result=await fetcher(endpoint.href,{
    method:'POST',
    headers:{'X-Slotnote-Webhook-Token':token,'Content-Type':'application/json'},
    body:JSON.stringify({text}),
    signal:AbortSignal.timeout(15000),
    redirect:'error'
  });
  if(!result.ok)throw Error('Menu extraction unavailable');
  const output=await result.json();
  if(!Array.isArray(output.services))throw Error('No menu draft returned');
  return cleanDraft(output.services);
}
