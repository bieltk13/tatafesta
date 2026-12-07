// Transformação do contrato PostgreSQL em objetos de apresentação.
const TZ='America/Sao_Paulo';
function localDate(d){return new Intl.DateTimeFormat('sv-SE',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d))}
function localTime(v){if(!v)return ''; return new Intl.DateTimeFormat('sv-SE',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v)).replace(' ','T')}
const toISO=v=>v? (v.length===10?v+'T12:00':v)+'-03:00':null;
function rentalPeriodError(start,end,required=false,now=Date.now()) {
  if (!start&&!end&&!required) return '';
  if (!start||!end) return 'Informe a retirada e a devolução da locação.';
  const from=Date.parse(toISO(start)), to=Date.parse(toISO(end));
  if (!Number.isFinite(from)||!Number.isFinite(to)||from>=to) return 'A devolução precisa ocorrer depois da retirada.';
  if (from<=now) return 'Escolha uma retirada futura.';
  const limit=new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear()+2);
  return to>limit.getTime()?'A devolução deve ocorrer em até dois anos.':'';
}
function agendaEntries(orders,reservations,now=Date.now()) {
  const byOrder=group(reservations,'orderId');
  return orders.filter(order=>order.items.some(item=>item.mode==='locacao')&&['confirmado','em_execucao'].includes(order.status))
    .flatMap(order=>{
      const pickups=byOrder.get(order.id)||[];
      const actual=pickups.map(row=>row.pickedUp).filter(Boolean).sort()[0];
      const until=Date.parse(toISO(order.end))-now;
      const returned=order.status==='em_execucao';
      return [
        {order,kind:'Retirada',when:actual||order.start,state:returned?'Retirada registrada':Date.parse(toISO(order.start))<now?'Retirada pendente':'Programada'},
        {order,kind:'Devolução',when:order.end,state:returned?(until<=0?'Devolução atrasada':until<=86400000?'Devolução próxima':'A devolver'):'Aguardando retirada'}
      ];
    }).filter(entry=>entry.when).sort((a,b)=>a.when.localeCompare(b.when));
}
function referencePhoto(v){return typeof v==='string'&&/^https:\/\/dcdn-us\.mitiendanube\.com\/stores\/006\/797\/699\/products\/[A-Za-z0-9_-]+\.webp$/.test(v)?v:null}
function referenceSource(v){return typeof v==='string'&&/^https:\/\/tatafestafacil\.lojavirtualnuvem\.com\.br\/produtos\/[a-z0-9-]+\/$/.test(v)?v:null}
const emptyDB=()=>({cats:[],categoryRows:[],products:[],clients:[],orders:[],archivedOrders:[],moves:[],blocks:[],reservations:[],audit:[],profiles:[],alerts:[],settings:{name:'Tatá Festa Fácil',phone:'',rules:'',privacy:'',user:'',email:''},role:'',userId:''});
const group=(rows,key)=>{const m=new Map();for(const r of rows||[]){const k=r[key];if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return m};
function mapDB(t,user,urlFoto){
 const d=emptyDB(), rows=k=>t[k]||[], n=x=>Number(x||0);const me=rows('perfis').find(x=>x.id===user.id&&x.ativo);if(!me)throw Error('Acesso administrativo não autorizado.');
 d.role=me.papel;d.userId=user.id;d.profiles=rows('perfis');
 const cfg=rows('configuracoes')[0]||{};d.settings={name:cfg.nome_empresa||'Tatá Festa Fácil',phone:cfg.whatsapp||'',rules:cfg.regras_locacao||'',privacy:cfg.politica_privacidade||'',user:me.nome,email:user.email||''};
 d.categoryRows=rows('categorias').slice().sort((a,b)=>a.ordem-b.ordem||a.nome.localeCompare(b.nome));d.cats=d.categoryRows.map(c=>c.nome);const categories=new Map(d.categoryRows.map(c=>[c.id,c.nome]));
 const photos=group(rows('produto_imagens'),'produto_id'),kits=group(rows('kit_componentes'),'kit_id'),stock=new Map(rows('v_estoque_fisico').map(r=>[r.produto_id,n(r.estoque_fisico)]));
 d.products=rows('produtos').map(p=>{const images=(photos.get(p.id)||[]).slice().sort((a,b)=>a.ordem-b.ordem).map(x=>({id:x.id,path:x.caminho_storage,alt:x.texto_alternativo||'',order:x.ordem,url:urlFoto(x.caminho_storage)}));return {id:p.id,name:p.nome,sku:p.sku,cat:categories.get(p.categoria_id)||'',catId:p.categoria_id,type:p.tipo,mode:p.modalidade,rent:n(p.preco_locacao),sale:n(p.preco_venda),stock:stock.get(p.id)||0,active:p.ativo,published:p.publicado,description:p.descricao||'',parts:(kits.get(p.id)||[]).map(k=>({id:k.componente_id,q:n(k.quantidade)})),images,image:images[0]?.url||referencePhoto(p.foto_referencia),source:referenceSource(p.fonte_url),referencePhoto:referencePhoto(p.foto_referencia),referencePublic:!!p.referencia_publica}});
 d.clients=rows('clientes').map(c=>({id:c.id,name:c.nome,phone:c.telefone,email:c.email||'',notes:c.observacoes||''}));
 const items=group(rows('pedido_itens'),'pedido_id'),components=group(rows('pedido_componentes'),'pedido_item_id'),history=group(rows('historico_pedidos'),'pedido_id'),payments=group(rows('pagamentos').filter(p=>p.status==='confirmado'),'pedido_id'),returned=group(rows('devolucoes'),'reserva_id'),componentIndex=new Map();
 d.orders=rows('pedidos').slice().sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em))).map(o=>({id:o.id,number:Number(o.numero),client:o.cliente_id,status:o.status,archived:localTime(o.arquivado_em),crmRank:o.ordem_crm==null?null:Number(o.ordem_crm),awaitingPayment:!!o.aguardando_pagamento,origin:o.origem,createdAt:o.criado_em,updatedAt:o.atualizado_em,event:localTime(o.evento_em).slice(0,10),start:localTime(o.retirada_prevista),end:localTime(o.devolucao_prevista),discount:n(o.desconto),extra:n(o.acrescimo),signal:n(o.sinal_acordado),notes:o.observacoes||'',items:(items.get(o.id)||[]).map(i=>({id:i.produto_id,name:i.nome_historico,mode:i.modalidade,q:n(i.quantidade),price:n(i.preco_unitario),parts:(components.get(i.id)||[]).map(c=>{componentIndex.set(c.id,{orderId:o.id,productId:c.produto_id,name:c.nome_historico});return {id:c.produto_id,q:n(c.quantidade_total)}})})),payments:(payments.get(o.id)||[]).map(p=>({id:p.id,value:n(p.valor),kind:p.natureza,type:p.finalidade,method:p.forma,day:localTime(p.pago_em||p.criado_em),ref:p.estorno_de})),history:(history.get(o.id)||[]).slice().sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em))).map(h=>localTime(h.criado_em)+' · '+h.descricao)}));
 d.reservations=rows('reservas').map(r=>({...componentIndex.get(r.pedido_componente_id),id:r.id,q:n(r.quantidade),remaining:Math.max(0,n(r.quantidade)-(returned.get(r.id)||[]).reduce((s,x)=>s+n(x.quantidade),0)),status:r.status,start:localTime(r.inicio),end:localTime(r.fim),pickedUp:localTime(r.retirada_real),returns:returned.get(r.id)||[]}));
 d.blocks=rows('indisponibilidades').filter(b=>!b.encerrada_em&&(!b.fim||new Date(b.fim)>new Date())).map(b=>({id:b.id,idProduct:b.produto_id,q:n(b.quantidade),start:localTime(b.inicio),end:localTime(b.fim),reason:b.motivo}));
 d.moves=rows('movimentacoes_estoque').slice().sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em))).map(m=>({idProduct:m.produto_id,delta:n(m.quantidade_delta),reason:m.motivo}));
 d.audit=rows('auditoria').slice().sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em))).map(a=>({when:localTime(a.criado_em),text:a.acao+' · '+a.entidade+' · '+a.registro_id}));
 d.archivedOrders=d.orders.filter(o=>o.archived);
 d.orders=d.orders.filter(o=>!o.archived);
 const latest=rows('pedidos').slice().sort((a,b)=>String(b.atualizado_em||'').localeCompare(String(a.atualizado_em||''))||String(b.id).localeCompare(String(a.id)))[0];d.orderVersion=latest?latest.id+':'+latest.atualizado_em:'';d.alerts=t.alerts||[];return d;
}
function estimateAvailability(d,id,a,b,now){let p=d.products.find(x=>x.id===id);if(!p)return 0;if(p.type==='kit')return p.parts.length?Math.max(0,Math.min(...p.parts.map(x=>Math.floor(estimateAvailability(d,x.id,a,b,now)/x.q)))):0;const spans=[];for(const r of d.reservations){if(r.productId!==id||!['reservada','retirada'].includes(r.status)||r.remaining<=0)continue;const end=r.status==='retirada'&&r.end<=now?'9999-12-31T23:59':r.end;if(r.start<b&&a<end)spans.push([r.start,end,r.remaining]);}for(const k of d.blocks)if(k.idProduct===id&&k.start<b&&a<(k.end||'9999-12-31T23:59'))spans.push([k.start,k.end||'9999-12-31T23:59',k.q]);const times=[a,...spans.map(x=>x[0]).filter(t=>a<=t&&t<b)];return p.stock-Math.max(0,...times.map(t=>spans.reduce((s,[st,en,q])=>s+(st<=t&&t<en?q:0),0)))}
function orderPayload(d,products){return { ...(d.id?{pedido_id:d.id}:{cliente_id:d.client,origem:d.origin}),retirada:toISO(d.start),devolucao:toISO(d.end),evento_em:toISO(d.event),desconto:Number(d.discount||0),acrescimo:Number(d.extra||0),sinal:Number(d.signal||0),observacoes:d.notes||'',itens:d.items.map(i=>({produto_id:i.id,quantidade:i.q,modalidade:i.mode,preco_unitario:i.price,...(products.find(p=>p.id===i.id)?.type==='kit'&&i.parts.length?{componentes:i.parts.map(c=>({produto_id:c.id,quantidade:c.q/i.q}))}:{})}))}}
function normalizePhone(v){let digits=String(v||'').replace(/\D/g,'');return v?.startsWith('+')?'+'+digits:'+'+([10,11].includes(digits.length)?'55':'')+digits}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
