import {money,modes,price,keyOf,period,payload,quoteTotal,validConfig} from './catalogo-model.mjs';
import {prepararProva} from './protecao.mjs';
import {criarBackend} from '../backend/src/backend.mjs';
const $=id=>document.getElementById('tc-'+id),cfg=window.TATA_CONFIG;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
let api,client,references=[],products=new Map(),cart=new Map(),quoteReady=false,busy=false,revision=0,attempt=null,ready=false;
const items=()=>[...cart.values()].sort((a,b)=>keyOf(a.produto_id,a.modalidade).localeCompare(keyOf(b.produto_id,b.modalidade)));
function message(s){$('feedback').textContent=s}
function clearCheck(){revision++;$('availability').textContent=''}
function buttons(){const has=cart.size>0,locked=busy||!$('result').hidden;$('submit').disabled=!quoteReady||!ready||!has||locked;$('check').disabled=!ready||!has||locked;for(const e of $('form').querySelectorAll('input'))e.disabled=locked;for(const e of document.querySelectorAll('#tc-products button,#tc-reference-grid button,#tc-items button,#tc-items input'))e.disabled=locked||e.dataset.unavailable==='true';}
function renderCart(){const list=items();$('items').replaceChildren();$('empty').hidden=!!list.length;$('total').textContent=money(quoteTotal(list,products));const rental=list.some(i=>i.modalidade==='locacao');$('period').hidden=!rental;$('start').required=$('end').required=rental;for(const i of list){const p=products.get(i.produto_id),row=el('div',undefined,'tc-line'),a=el('div',`${p.nome} · ${i.modalidade==='locacao'?'Locação':'Venda'}`),control=el('div',undefined,'tc-line-actions'),qty=el('input');qty.type='number';qty.min=1;qty.max=100;qty.value=i.quantidade;qty.setAttribute('aria-label','Quantidade '+p.nome);qty.addEventListener('change',()=>{if(Number.isInteger(+qty.value)&&+qty.value>=1&&+qty.value<=100)i.quantidade=+qty.value;clearCheck();renderCart()});const remove=el('button','Remover','tc-secondary');remove.type='button';remove.onclick=()=>{cart.delete(keyOf(i.produto_id,i.modalidade));clearCheck();renderCart()};control.append(qty,el('span',money(price(p,i.modalidade)*i.quantidade)),remove);row.append(a,control);$('items').append(row)}buttons()}
function safePhoto(v){return typeof v==='string'&&/^https:\/\/dcdn-us\.mitiendanube\.com\/stores\/006\/797\/699\/products\/[A-Za-z0-9_-]+\.webp$/.test(v)?v:null}
function productPhoto(p){const first=p.imagens?.[0],url=first?.caminho?api.urlFoto(first.caminho):safePhoto(p.foto);if(!url)return el('div','Sem foto cadastrada','tc-photo');const img=el('img',undefined,'tc-photo');img.loading='lazy';img.alt=first?.alt||p.nome;img.src=url;img.onerror=()=>{const fallback=safePhoto(p.foto);if(fallback&&img.src!==fallback){img.src=fallback;return}img.replaceWith(el('div','Foto indisponível','tc-photo'))};return img}
function addQuoteItem(product, mode) {
  if (busy || !$('result').hidden) return;
  const key=keyOf(product.id,mode), item=cart.get(key);
  if (item) { if(item.quantidade<100)item.quantidade++; }
  else if (cart.size<50) cart.set(key,{produto_id:product.id,modalidade:mode,quantidade:1});
  else return message('Limite de 50 itens por orçamento.');
  clearCheck();renderCart();message('Adicionado ao orçamento.');
}
function renderReferences(q,cat,mode) {
  const wrap=$('references'),grid=$('reference-grid');
  if(!wrap||!grid)return;
  grid.replaceChildren();
  const filtered=references.filter(p=>p.reference&&(!cat||p.categoria_id===cat)&&mode!=='venda'
    &&p.nome.toLocaleLowerCase('pt-BR').includes(q));
  wrap.hidden=!filtered.length;
  for(const p of filtered){
    const card=el('article',undefined,'tc-product tc-reference-card');
    card.append(productPhoto(p),el('h3',p.nome));
    if (p.preco_locacao != null) {
      card.append(el('p',`Valor da locação: ${money(p.preco_locacao)}`));
      const button=el('button','Adicionar ao orçamento','btn');
      button.type='button';
      button.onclick=()=>addQuoteItem(p,'locacao');
      card.append(button);
    }
    card.append(el('p','Disponibilidade a confirmar no atendimento.','tc-reference-note'));
    grid.append(card);
  }
}
function renderProducts() {
  const q=$('search').value.toLocaleLowerCase('pt-BR').trim(),cat=$('category').value,mode=$('mode').value;
  const filtered=[...products.values()].filter(p=>!p.reference&&(!cat||p.categoria_id===cat)&&(!mode||modes(p).includes(mode))
    &&`${p.nome} ${p.descricao||''}`.toLocaleLowerCase('pt-BR').includes(q));
  $('products').replaceChildren();
  for (const p of filtered) {
    const card=el('article',undefined,'tc-product');
    card.append(productPhoto(p),el('h3',p.nome),el('p',p.descricao||''),el('p',p.tipo==='kit'?'Kit de decoração':'Produto individual'));
    for (const m of modes(p).filter(m=>!mode||m===mode)) {
      const rental=m==='locacao';
      const unavailable=p.estoque_suficiente?.[m]===false;
      card.append(el('p',`${rental?'Valor da locação':'Valor de venda'}: ${money(price(p,m))}`));
      const b=el('button',unavailable?(rental?'Locação indisponível':'Venda indisponível'):(rental?'Alugar':'Comprar'),'btn');
      b.type='button';
      if (unavailable) b.dataset.unavailable='true';
      b.onclick=()=>{
        if(unavailable||busy||!$('result').hidden)return;
        const k=keyOf(p.id,m),i=cart.get(k);
        if(i){if(i.quantidade<100)i.quantidade++}
        else if(cart.size<50)cart.set(k,{produto_id:p.id,modalidade:m,quantidade:1});
        else return message('Limite de 50 itens por orçamento.');
        clearCheck();renderCart();message('Adicionado ao orçamento.');
      };
      card.append(b);
    }
    $('products').append(card);
  }
  if(!filtered.length)$('products').append(el('p','Nenhum produto publicado com estes filtros.'));
  renderReferences(q,cat,mode);buttons();
}
async function check() {
  const v=++revision;
  try {
    const list=items(), dates=period(list,$('start').value,$('end').value);
    const commercial=list.filter(item=>!products.get(item.produto_id).reference);
    const pending=list.length!==commercial.length;
    const pendingText='A disponibilidade será confirmada durante o atendimento.';
    if (!commercial.length) { $('availability').textContent=pendingText; return; }
    $('availability').textContent='Consultando…';
    const {data,error}=await client.rpc('consultar_carrinho',{p_itens:commercial,p_inicio:dates.retirada,p_fim:dates.devolucao});
    if(v!==revision)return;
    if(error)throw Error('Não foi possível consultar. Tente novamente.');
    $('availability').textContent=data
      ? (pending?pendingText:'Disponível neste momento. A reserva depende da confirmação.')
      : 'Um ou mais itens não estão disponíveis nas quantidades solicitadas.';
  } catch(e) { if(v===revision)$('availability').textContent=e.message; }
}
function prepareWhatsAppTab() {
  if (window.TATA_DEMO === true) return null;
  try {
    const tab = window.open('about:blank', '_blank');
    if (tab) {
      tab.opener = null;
      tab.document.title = 'Registrando orçamento';
      tab.document.body.textContent = 'Registrando seu orçamento. Aguarde para abrir o WhatsApp.';
    }
    return tab;
  } catch {
    return null;
  }
}
async function submit(event) {
  event.preventDefault();
  if (busy || !quoteReady || !ready || !$('result').hidden) return;
  let data;
  try {
    data = payload({items:items(),name:$('name').value,tel:$('phone').value,start:$('start').value,
      end:$('end').value,event:$('event').value,consent:$('consent').checked,chave:''});
    const sig = JSON.stringify(data);
    if (attempt && attempt.sig !== sig) {
      if (!confirm('Existe uma tentativa anterior sem confirmação. Alterar os dados pode gerar um novo orçamento. Continuar?')) return;
      attempt = null;
    }
    attempt ??= {sig,key:crypto.randomUUID()};
    data.chave = attempt.key;
  } catch (error) {
    return message(error.message);
  }
  // Reserve a tab from the user gesture; load WhatsApp only after the CRM confirms.
  const tab = prepareWhatsAppTab();
  clearCheck();
  busy = true;
  buttons();
  let result;
  try {
    message('Verificando a solicitação…');
    const proof = await prepararProva(cfg,data.chave);
    message('Registrando orçamento…');
    result = await api.solicitarOrcamento(data,proof);
  } catch (error) {
    tab?.close();
    message('Não foi possível confirmar o registro. Tente novamente com os mesmos dados. '+(error.message||''));
  } finally {
    busy = false;
    buttons();
  }
  if (!result) return;
  attempt = null;
  $('form').hidden = true;
  $('result').hidden = false;
  const whatsapp = $('whatsapp');
  $('result-info').textContent = `#${result.numero} · ${money(result.total)}. ${result.whatsappUrl
    ? 'Se o WhatsApp não abrir, use o botão abaixo.' : 'WhatsApp ainda não configurado. Guarde o número do orçamento.'}`;
  message('');
  buttons();
  if (!result.whatsappUrl) {
    tab?.close();
    return;
  }
  whatsapp.href = result.whatsappUrl;
  whatsapp.hidden = false;
  if (window.TATA_DEMO === true) {
    whatsapp.click();
  } else if (tab && !tab.closed) {
    try { tab.location.replace(result.whatsappUrl); } catch { tab.close(); }
  }
}
async function init(){try{if(!validConfig(cfg))throw Error('Catálogo ainda não configurado.');const {createClient}=await import('../painel/vendor/supabase.mjs');client=createClient(cfg.url,cfg.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'tata-publico'}});api=criarBackend(client);const data=await api.catalogo();window.tataSetPhone?.(data.empresa?.whatsapp);products=new Map(data.produtos.map(p=>[p.id,p]));try{const refs=await client.rpc('vitrine_referencia');if(!refs.error&&Array.isArray(refs.data))references=refs.data.filter(p=>!products.has(p.id)).map(p=>({...p,reference:true,modalidade:'locacao'}));for(const p of references)products.set(p.id,p)}catch{}for(const c of data.categorias){const o=el('option',c.nome);o.value=c.id;$('category').append(o)}$('privacy').textContent=data.empresa?.politica_privacidade||'Política de privacidade ainda não cadastrada.';$('rules').textContent=data.empresa?.regras_locacao||'Combine as condições pelo WhatsApp.';$('status').textContent=products.size?'Selecione as decorações desejadas.':'Consulte a Tatá para conhecer as opções de decoração.';ready=true;renderProducts();renderCart();if(!data.empresa?.politica_privacidade||!/^\+[1-9]\d{7,14}$/.test(data.empresa?.whatsapp||'')){message('A loja ainda está configurando o atendimento e a privacidade.');return}quoteReady=true;buttons();$('captcha').textContent='Verificação de segurança automática ao enviar.'}catch(e){$('status').textContent=ready?'Catálogo disponível. Orçamentos temporariamente indisponíveis.':e.message;message(e.message)}}
for(const id of ['search','category','mode'])$(id).addEventListener('input',renderProducts);for(const id of ['start','end'])$(id).addEventListener('input',clearCheck);$('check').onclick=check;$('form').onsubmit=submit;$('new').onclick=()=>{cart.clear();$('form').reset();$('form').hidden=false;$('result').hidden=true;$('whatsapp').hidden=true;$('whatsapp').removeAttribute('href');clearCheck();renderCart();message('')};init();
