export const money=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const modes=p=>['locacao','venda'].filter(m=>p.modalidade===m||p.modalidade==='ambos');
export const price=(p,m)=>Number(m==='locacao'?p.preco_locacao:p.preco_venda);
export const keyOf=(id,m)=>`${id}:${m}`;
export function phone(raw) {
  const input = String(raw).trim();
  const invalid = 'Informe o WhatsApp com DDD.';
  if (!/^\+?[\d\s().-]+$/.test(input)) throw Error(invalid);
  const digits = input.replace(/\D/g,'');
  const normalized = '+' + (!input.startsWith('+') && [10,11].includes(digits.length) ? '55' : '') + digits;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) throw Error(invalid);
  return normalized;
}
export function dateTime(s) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw Error('Informe data e hora da locação.');
  const date = new Date(s+':00-03:00');
  if (!Number.isFinite(date.getTime()) ||
    new Date(date.getTime() - 3*60*60*1000).toISOString().slice(0,16) !== s) throw Error('Data inválida.');
  return date.toISOString();
}
export function period(items,start,end,now=Date.now()){if(!items.some(i=>i.modalidade==='locacao'))return {retirada:null,devolucao:null};let a=dateTime(start),b=dateTime(end);const max=new Date(now);max.setUTCFullYear(max.getUTCFullYear()+2);if(Date.parse(a)<=now||a>=b||Date.parse(b)>max.getTime())throw Error('Retirada futura, devolução posterior e período de até dois anos.');return {retirada:a,devolucao:b}}
export function payload({items,name,tel,start,end,event,consent,chave,now}){if(!items.length||items.length>50||items.some(i=>!Number.isInteger(i.quantidade)||i.quantidade<1||i.quantidade>100))throw Error('Adicione de 1 a 50 itens, até 100 unidades por item.');if(name.trim().length<2||name.trim().length>120||!consent)throw Error('Informe nome e autorize o atendimento.');return {chave,nome:name.trim(),telefone:phone(tel),consentimento:true,...period(items,start,end,now),evento_em:event?dateTime(event+'T12:00'):null,itens:items.map(({produto_id,quantidade,modalidade})=>({produto_id,quantidade,modalidade}))}}
export function quoteTotal(items,products){return items.reduce((s,i)=>s+Math.round(price(products.get(i.produto_id),i.modalidade)*100)*i.quantidade,0)/100}
export function validConfig(cfg){if(!cfg?.url||!cfg.key)return false;try{const u=new URL(cfg.url);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))return false;if(cfg.key.startsWith('sb_publishable_'))return true;return cfg.key.split('.').length===3&&JSON.parse(atob(cfg.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon'}catch{return false}}
