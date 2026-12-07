// Resolve um desafio assinado sem coletar dados extras nem depender de CAPTCHA externo.
export async function resolverDesafio(challenge, {digest=globalThis.crypto?.subtle?.digest.bind(globalThis.crypto.subtle), max=1_000_000, now=()=>Date.now()}={}) {
  if(!digest||!challenge||challenge.difficulty!==14||typeof challenge.stamp!=='string'||!/^[0-9a-f]{64}$/.test(challenge.signature||''))throw Error('Verificação indisponível. Use HTTPS ou localhost.');
  const expiry=Number(challenge.stamp.split('.')[1]);
  if(!Number.isFinite(expiry)||expiry<=now())throw Error('Verificação expirada. Tente novamente.');
  const prefix=challenge.stamp+'.'+challenge.signature+':',encoder=new TextEncoder();
  for(let start=0;start<max;start+=128){
    if(now()>=expiry)throw Error('Verificação expirada. Tente novamente.');
    const results=await Promise.all(Array.from({length:Math.min(128,max-start)},async(_,i)=>{const nonce=start+i;const b=new Uint8Array(await digest('SHA-256',encoder.encode(prefix+nonce)));return b[0]===0&&b[1]<4?nonce:-1}));
    const nonce=results.find(n=>n>=0);
    if(nonce!==undefined)return {stamp:challenge.stamp,signature:challenge.signature,nonce};
  }
  throw Error('Não foi possível concluir a verificação. Tente novamente.');
}
export async function prepararProva(cfg,chave,request=globalThis.fetch){
 const u=new URL(cfg.url+'/functions/v1/orcamento');u.searchParams.set('chave',chave);
 const r=await request(u,{headers:{apikey:cfg.key},cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!r.ok){let d=await r.json().catch(()=>({}));throw Error(d.erro||'Não foi possível iniciar a verificação.');}
 return resolverDesafio(await r.json());
}
