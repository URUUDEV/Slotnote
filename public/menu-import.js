const durations=new Set([30,60,90,120,150,180]);
export function extractListedServices(text){
  const services=[];
  for(const line of text.split(/\n|\s*;\s*|,(?=\s+[^\d])/)){
    const cleaned=line.trim().replace(/^(?:[-*•]|\d+[.)])\s*/,'').replaceAll('*','');
    const price=cleaned.match(/\b(?:ZMW|K)\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d.])|(?:\s[-–—:]\s*|:\s*)(\d{1,7})(?=\s*(?:[(/]|$))/i);
    const duration=cleaned.match(/\b(?:(\d+)\s*(?:hours?|hrs?|h)\b(?:\s*(\d+)\s*(?:minutes?|mins?|m)\b)?|(\d+)\s*(?:minutes?|mins?|m)\b)/i);
    if(!price&&!duration)continue;
    const first=Math.min(price?.index??Infinity,duration?.index??Infinity);
    const name=cleaned.slice(0,first).replace(/[\s:–—=(/-]+$/,'').trim();
    if(!name||!/[\p{L}]/u.test(name)||/^(?:deposit|open|hours?|call|contact|whatsapp|hi\b|hello\b|prices?$)/i.test(name))continue;
    const amount=price?Number((price[1]||price[2]).replaceAll(',','')):null;
    const length=duration?Number(duration[1]||0)*60+Number(duration[2]||duration[3]||0):null;
    services.push({name,price:amount,minutes:length});
    if(services.length===20)break;
  }
  return cleanDraft(services);
}
export function cleanDraft(rows){
  if(!Array.isArray(rows))return [];
  const limited=rows.slice(0,20);
  return limited.flatMap(row=>{
    const name=typeof row?.name==='string'?row.name.replace(/[\x00-\x1f]/g,' ').trim().slice(0,70):'';
    if(!name)return [];
    const price=Number.isInteger(row.price)&&row.price>0&&row.price<=1000000?row.price:null;
    return [{name,price,minutes:durations.has(row.minutes)?row.minutes:null}];
  });
}
