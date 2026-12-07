/* Painel real. O navegador nunca grava diretamente nas tabelas. */
let api=null,client=null,currentUser=null,busy=false,connectionMessage='Configure a URL e a chave pública do Supabase no arquivo config.js.',sessionEpoch=0;
const pending=new Map();const fdata=e=>Object.fromEntries(new FormData(e.target));
const op=async(action,data)=>{const sig=action+':'+JSON.stringify(data);let key=pending.get(sig)||api.novaChave();pending.set(sig,key);const result=await api.operacao(action,data,key);pending.delete(sig);return result;};
const schema={perfis:['id'],configuracoes:['id'],categorias:['id'],produtos:['id'],produto_imagens:['id'],kit_componentes:['kit_id','componente_id'],clientes:['id'],pedidos:['id'],pedido_itens:['id'],pedido_componentes:['id'],historico_pedidos:['id'],movimentacoes_estoque:['id'],reservas:['id'],devolucoes:['id'],indisponibilidades:['id'],pagamentos:['id'],auditoria:['id'],v_estoque_fisico:['produto_id']};
async function loadRows(name){let result=[];for(let offset=0;offset<20000;offset+=200){let q=client.from(name).select('*');for(const field of schema[name])q=q.order(field,{ascending:true});const {data,error}=await q.range(offset,offset+199);if(error)throw Error(error.message);result.push(...data);if(data.length<200)return result;}throw Error('Limite de 20 mil registros por tabela. É necessário paginar no servidor antes de continuar.');}
async function loadDB(){const epoch=sessionEpoch;const {data,error}=await client.auth.getUser();if(error||!data.user)throw Error('Sessão inválida. Entre novamente.');const user=data.user;const active=await client.rpc('equipe_ativa');if(active.error||!active.data)throw Error('Acesso administrativo não autorizado.');const keys=Object.keys(schema), results=await Promise.all([...keys.map(loadRows),api.alertasEstoque()]);if(epoch!==sessionEpoch)throw Error('Sessão encerrada.');const t=Object.fromEntries(keys.map((k,i)=>[k,results[i]]));t.alerts=results.at(-1);const next=mapDB(t,user,api.urlFoto);db=next;currentUser=user;}
function setBusy(v){busy=v;let n=document.getElementById('busy-overlay');if(v&&!n){n=document.createElement('div');n.id='busy-overlay';n.className='busy-overlay';n.setAttribute('role','status');n.textContent='Processando…';document.body.append(n)}else if(!v&&n)n.remove();}
async function run(task){if(busy)return;setBusy(true);try{await task()}catch(e){console.error(e);toast(e.message||'Falha na operação');}finally{setBusy(false)}}
async function init(){render();try{const cfg=window.TATA_CONFIG;if(!cfg?.url||!cfg?.key)return;const u=new URL(cfg.url);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw Error('URL do Supabase inválida.');if(!cfg.key.startsWith('sb_publishable_')&&cfg.key.split('.').length!==3)throw Error('Use somente chave pública publishable ou anon.');if(cfg.key.split('.').length===3){try{const b=cfg.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');if(JSON.parse(atob(b)).role!=='anon')throw Error('chave inválida')}catch{throw Error('Chave JWT não é uma chave anon válida.')}}
 const [{createClient},{criarBackend}]=await Promise.all([import('./vendor/supabase.mjs'),import('../backend/src/backend.mjs')]);client=createClient(cfg.url,cfg.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});api=criarBackend(client);connectionMessage='Use sua conta administrativa cadastrada no Supabase.';render();
 client.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){sessionEpoch++;logged=false;db=emptyDB();currentUser=null;pending.clear();closeModal();render();}});
 const {data,error}=await api.sessao();if(error)throw Error(error.message);if(data.session)await run(async()=>{try{await loadDB();logged=true;go(location.hash==='#crm'?'crm':'dashboard')}catch(e){await api.logout();throw e}});
 }catch(e){connectionMessage='Não foi possível iniciar a conexão: '+e.message+'. Verifique a internet e a configuração.';render();}}
function loginReal(e){e.preventDefault();const f=fdata(e);if(!api)return toast(connectionMessage);run(async()=>{try{await api.login(f.email,f.password);await loadDB();logged=true;go(location.hash==='#crm'?'crm':'dashboard')}catch(e){await api.logout();throw e}})}
function logoutReal(){run(async()=>{const {error}=await api.logout();if(error)throw Error(error.message);sessionEpoch++;db=emptyDB();currentUser=null;logged=false;pending.clear();closeModal();render()})}
function refreshPanel(){run(async()=>{try{await loadDB();render();toast('Dados atualizados')}catch(e){await api.logout();throw e}})}
async function afterWrite(message,open){try{await loadDB()}catch(e){logged=false;db=emptyDB();closeModal();render();throw Error('Operação confirmada, mas a atualização falhou. Entre novamente antes de continuar: '+e.message)}closeModal();render();if(open)open();toast(message)}
function write(action,data,message,open){run(async()=>{const result=await op(action,data);await afterWrite(message,open?()=>open(result):null)})}
function availability(id,a,b){return estimateAvailability(db,id,a,b,localTime(new Date()))}
function slugify(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}
function saveCategory(e,i){e.preventDefault();const name=fdata(e).name.trim(),old=db.categoryRows[i];if(!name)return toast('Informe o nome.');write('salvar_categoria',{...(old?{id:old.id}:{}),nome:name,slug:slugify(name),ativo:old?.ativo??true,ordem:old?.ordem??db.categoryRows.length},'Categoria salva')}
function deleteCategory(i){const c=db.categoryRows[i];if(!c||!confirm(c.ativo?'Desativar categoria? Seus produtos deixarão de aparecer no catálogo público.':'Ativar categoria?'))return;write('salvar_categoria',{id:c.id,nome:c.nome,slug:c.slug,ativo:!c.ativo,ordem:c.ordem},'Categoria atualizada')}
function saveClient(e,id){e.preventDefault();const f=fdata(e),phone=normalizePhone(f.phone);if(!/^\+[1-9]\d{7,14}$/.test(phone))return toast('Telefone inválido.');if(db.clients.some(c=>c.phone===phone&&c.id!==id))return toast('Telefone já cadastrado. Edite o cadastro existente.');write('salvar_cliente',{...(id?{id}:{}),nome:f.name,telefone:phone,email:f.email,observacoes:f.notes},'Cliente salvo')}
function productPayload(p){return {id:p.id||null,categoria_id:p.catId||null,sku:p.sku,nome:p.name,descricao:p.description||'',tipo:p.type,modalidade:p.mode,preco_venda:p.sale,preco_locacao:p.rent,ativo:p.active,publicado:p.published,referencia_publica:!!p.referencePublic,...(p.type==='kit'?{componentes:p.parts.map(x=>({produto_id:x.id,quantidade:x.q}))}:{})}}
function kitComponentFields(kit) {
  const selected = new Map(kit.parts.map(part => [part.id, part.q]));
  const items = db.products.filter(item => item.type === 'individual' &&
    (selected.has(item.id) || (item.active && !item.sku.startsWith('DEMO-'))));
  if (!items.length) return '<p class="full notice">Cadastre um produto individual e registre o estoque real antes de montar o kit.</p>';
  const rows = items.map(item => `
    <div data-kit-component="${esc(slugify(item.name+' '+item.sku))}">
      <div class="line">
        <div><label for="part-${item.id}">${esc(item.name)}</label>
          <small class="muted">${esc(item.sku)} · Estoque físico: ${esc(item.stock)}${item.active?'':' · Arquivado'}</small></div>
        <input id="part-${item.id}" aria-label="Quantidade ${esc(item.name)}" style="width:86px" type="number"
          name="part_${item.id}" min="0" max="100" step="1" value="${selected.get(item.id) ?? 0}">
      </div>
    </div>`).join('');
  return `<div class="full" id="kit-components">
    <label for="kit-component-search">Buscar componente por nome ou SKU</label>
    <input id="kit-component-search" type="search" oninput="filterKitComponents(this.value)">
    <p class="sub">Informe a quantidade de cada item por kit. Use zero para remover um componente.</p>
    ${rows}<p id="kit-components-empty" hidden>Nenhum componente encontrado.</p>
  </div>`;
}
function filterKitComponents(query) {
  const search = slugify(query);
  let anyVisible = false;
  for (const row of document.querySelectorAll('#kit-components [data-kit-component]')) {
    row.hidden = !row.dataset.kitComponent.includes(search);
    anyVisible ||= !row.hidden;
  }
  document.getElementById('kit-components-empty').hidden = anyVisible;
}
function productForm() {
  const p = productDraft;
  const isKit = p.type === 'kit';
  const title = (p.id ? 'Editar ' : 'Cadastrar ') + (isKit ? 'kit' : 'produto');
  const categories = [['', 'Sem categoria'], ...db.categoryRows.map(c => [c.id, c.nome+(c.ativo?'':' (inativa)')])];
  const reference = p.source ? select('Vitrine de referências (quando não publicado)', 'referencePublic', String(!!p.referencePublic),
    [['true','Exibir na vitrine com disponibilidade a confirmar'],['false','Ocultar referência']]) +
    `<p class="full notice">Importado da loja original. Confira preço, inventário e composição antes de publicar.
        <a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">Consultar produto original</a>.</p>` : '';
  const actions = p.id ? `<div class="actions" style="justify-content:flex-start;margin-top:15px">
    ${btn('Gerenciar fotos',`photoModal('${p.id}')`,'secondary')}
    ${isKit?'':btn('Movimentar estoque',`stockModal('${p.id}')`,'secondary')}</div>` : '';
  const fields = field('Nome','name',p.name,'text','required') + field('SKU','sku',p.sku,'text','required') +
    select('Categoria','catId',p.catId || '',categories) +
    select('Modalidade','mode',p.mode,[['locacao','Locação'],['venda','Venda'],['ambos','Venda e locação']]) +
    field('Preço de locação (R$)','rent',p.rent,'number','min="0" step="0.01"') +
    field('Preço de venda (R$)','sale',p.sale,'number','min="0" step="0.01"') +
    `<div class="full"><label><input type="checkbox" name="published" value="true" style="width:auto" ${p.published?'checked':''}>
      Publicar no site</label><p class="sub">Desmarque para salvar como rascunho.
      Cadastre os preços da modalidade e, nos kits, a composição. O site exibe itens publicados sem estoque como indisponíveis.</p></div>` +
    area('Descrição','description',p.description || '') + reference + (isKit ? kitComponentFields(p) : '') +
    `<div class="full notice">${p.id?'Salve as alterações antes de gerenciar as fotos ou ajustar o estoque.':'Após cadastrar, será possível adicionar fotos e registrar a entrada de estoque.'}</div>`;
  modal(title, form('saveProduct(event)',fields,'Salvar') + actions +
    (p.returnOrderId?btn('Voltar ao pedido',orderAction(p.returnOrderId),'secondary'):''));
}
function saveProduct(e) {
  e.preventDefault();
  const f=fdata(e), p=productDraft, k=p.type==='kit';
  const published=f.published==='true';
  const parts=k?db.products.filter(x=>Number(f['part_'+x.id])>0)
    .map(x=>({id:x.id,q:Number(f['part_'+x.id])})):[];
  if (published) {
    const validPrice = value => Number.isFinite(Number(value)) && Number(value)>0;
    if (f.mode!=='venda'&&!validPrice(f.rent) || f.mode!=='locacao'&&!validPrice(f.sale)) {
      return toast('Informe preços maiores que zero para publicar ou salve como rascunho.');
    }
    if (k&&!parts.length) return toast('Cadastre os componentes reais antes de publicar o kit.');
    if (db.categoryRows.some(c=>c.id===f.catId&&!c.ativo)) return toast('Selecione uma categoria ativa para publicar.');
  }
  const next={...p,active:published||p.active,name:f.name,sku:f.sku,catId:f.catId,mode:f.mode,rent:Number(f.rent),sale:Number(f.sale),published,
    referencePublic:f.referencePublic==='true',description:f.description,parts};
  write('salvar_produto',productPayload(next),published?'Produto publicado no site':'Produto salvo como rascunho',
    r=>p.returnOrderId?openOrder(p.returnOrderId):editProduct(r.id,k));
}
function archiveProduct(id){const p=P(id);if(!p)return;if(p.active){if(!confirm('Arquivar e ocultar este produto?'))return;write('arquivar_produto',{id},'Produto arquivado')}else editProduct(id,p.type==='kit',true)}
function photoModal(id){const p=P(id);modal('Fotos · '+esc(p.name),`<p class="muted">JPEG, PNG ou WebP até 5 MB. Use apenas imagens públicas do catálogo. A primeira por ordem de exibição é a capa.</p>${p.referencePhoto?`<div class="notice"><img style="max-width:180px;max-height:180px;object-fit:contain" src="${esc(p.referencePhoto)}" alt="Foto original de ${esc(p.name)}"><p>Foto de referência da loja original. <a href="${esc(p.referencePhoto)}" target="_blank" rel="noopener noreferrer">Abrir foto original</a> e salve o arquivo para enviar pelo painel. Uma foto enviada tem prioridade.</p>${!p.images.length?btn('Importar foto original',`importReferencePhoto('${id}')`,'secondary'):''}</div>`:''}<div class="photo-list">${p.images.map(x=>`<div><img src="${esc(x.url)}" alt="${esc(x.alt)}"><small>Ordem: ${x.order}</small>${btn('Excluir',`deletePhoto('${id}','${x.id}')`,'ghost')}</div>`).join('')||'<p>Sem imagens.</p>'}</div>`+form(`uploadPhoto(event,'${id}')`,`<div class="full"><label>Arquivo</label><input name="file" type="file" accept="image/jpeg,image/png,image/webp" required></div>`+field('Texto alternativo','alt',p.name,'text','maxlength="200"')+field('Ordem','order',p.images.length,'number','min="0" step="1" required'),'Enviar foto')+btn('Voltar ao produto',`editProduct('${id}',${p.type==='kit'})`,'secondary'))}
// Uses the signed-in account and existing Storage/RPC access. Never uses a service key.
function importReferencePhoto(id){const p=P(id);if(!p||!p.referencePhoto||p.images.length)return;run(async()=>{const source=referencePhoto(p.referencePhoto);if(!source)throw Error('Origem da foto não autorizada.');let photo;try{const res=await fetch(source,{mode:'cors',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error('HTTP '+res.status);const type=res.headers.get('content-type')?.split(';')[0];if(!['image/jpeg','image/png','image/webp'].includes(type))throw Error('Formato inválido');const len=Number(res.headers.get('content-length')||0);if(len>5*1024*1024)throw Error('Foto acima de 5 MB');photo=await res.blob();if(photo.size<1||photo.size>5*1024*1024)throw Error('Tamanho inválido');}catch{throw Error('A origem não permitiu a cópia direta. Abra a foto original, salve o arquivo e use Enviar foto.');}await api.enviarFoto(id,photo,p.name,0);await afterWrite('Foto original importada para o catálogo',()=>photoModal(id))})}
function uploadPhoto(e,id){e.preventDefault();const f=fdata(e);run(async()=>{await api.enviarFoto(id,f.file,f.alt,Number(f.order));await afterWrite('Foto cadastrada',()=>photoModal(id))})}
function deletePhoto(id,img){const x=P(id).images.find(a=>a.id===img);if(!x||!confirm('Remover esta fotografia?'))return;run(async()=>{await api.removerFoto(img,x.path);await afterWrite('Foto removida',()=>photoModal(id))})}
function saveStock(e){e.preventDefault();const f=fdata(e);write('movimentar_estoque',{produto_id:f.product,delta:Number(f.delta),motivo:f.reason},'Estoque atualizado')}
function saveBlock(e){e.preventDefault();const f=fdata(e);write('bloquear_estoque',{produto_id:f.product,quantidade:Number(f.q),inicio:toISO(f.start),fim:toISO(f.end),motivo:f.reason},'Bloqueio registrado')}
function releaseBlock(id){if(confirm('Liberar este bloqueio?'))write('liberar_bloqueio',{id},'Bloqueio liberado')}
function saveOrder(event) {
  event.preventDefault();
  const form=event.target;
  captureDraft();
  if (!draft.client) return toast('Selecione ou cadastre um cliente.');
  if (!draft.items.length) return toast('Adicione pelo menos um item ao orçamento.');
  if (draft.items.some(item=>!P(item.id)?.active||![item.mode,'ambos'].includes(P(item.id).mode))) {
    return toast('Remova os itens arquivados ou com modalidade alterada antes de salvar.');
  }
  const incomplete=draft.items.find(item=>P(item.id).type==='kit'&&item.parts.some(part=>{
    const product=P(part.id);
    return !product?.active||![item.mode,'ambos'].includes(product.mode);
  }));
  if (incomplete) return toast('Confira os componentes ativos e compatíveis do kit '+incomplete.name+'.');
  if (['event','start','end'].some(key=>form.elements[key].validity.badInput)) return toast('Confira as datas informadas.');
  const periodError=rentalPeriodError(draft.start,draft.end);
  if (periodError) return toast(periodError);
  for (const [key,label] of [['discount','desconto'],['extra','acréscimo'],['signal','sinal']]) {
    if (form.elements[key].validity.badInput||!quoteMoney(draft[key])) return toast('Informe um valor válido para '+label+'.');
  }
  const amount=total(draft);
  if (amount<0) return toast('O desconto não pode superar a soma dos itens e dos acréscimos.');
  if (amount>1000000000) return toast('O total excede o limite permitido.');
  if (cents(draft.signal)>cents(amount)) return toast('O sinal acordado não pode ser maior que o total do orçamento.');
  const payload=orderPayload(draft,db.products);
  if (!draft.id&&draft.client==='novo') {
    const name=draft.clientName.trim(), phone=normalizePhone(draft.clientPhone);
    if (name.length<2||name.length>120) return toast('Informe o nome do novo cliente.');
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return toast('Informe um telefone válido com DDD.');
    if (db.clients.some(client=>client.phone===phone)) return toast('Este telefone já tem cadastro. Selecione o cliente na lista.');
    delete payload.cliente_id;
    Object.assign(payload,{nome:name,telefone:phone});
  }
  write('salvar_orcamento',payload,'Orçamento salvo',result=>openOrder(result.id));
}
function confirmOrder(id,reopen=true,rank) {
  const order=O(id);
  const kits=order.items.filter(item=>P(item.id)?.type==='kit');
  const missing=kits.filter(item=>{
    const components=P(item.id).parts;
    return !components.length||components.some(part=>{
      const product=P(part.id);
      return !product?.active||![item.mode,'ambos'].includes(product.mode);
    });
  });
  const actions='<div class="actions">'+btn('Voltar ao pedido',orderAction(id),'secondary')+'</div>';
  if (missing.length) {
    const links=missing.map(item=>'<div class="line"><strong>'+esc(item.name)+'</strong>'+
      btn('Configurar kit',"openKitForOrder('"+item.id+"','"+id+"')",'secondary')+'</div>').join('');
    return modal('Confira os kits antes de confirmar',
      '<p>Confira as peças físicas do kit e se estão ativas para esta modalidade. A confirmação também verifica o estoque para as datas escolhidas.</p>'+links+actions);
  }
  if (kits.some(item=>!item.parts.length)) {
    return modal('Atualizar a composição no orçamento',
      '<p>As peças dos kits já estão cadastradas. Atualize o orçamento com essa composição e confira antes de confirmar.</p>'+
      btn('Atualizar orçamento',"refreshOrderKits('"+id+"')")+actions);
  }
  const periodError=order.items.some(item=>item.mode==='locacao')&&rentalPeriodError(order.start,order.end,true);
  if (periodError) {
    const fields=field('Retirada','start',order.start,'datetime-local','required')+
      field('Devolução','end',order.end,'datetime-local','required');
    modal('Completar período da locação', '<p>'+esc(periodError)+'</p>'+
      form("saveConfirmPeriod(event,'"+id+"',"+reopen+","+JSON.stringify(rank)+")",fields,'Salvar período e confirmar')+
      btn('Voltar ao pedido',orderAction(id),'secondary'));
    return;
  }
  if (!confirm('Confirmar pedido e comprometer o estoque?')) return;
  write('confirmar',{pedido_id:id,...(rank===undefined?{}:{ordem_crm:rank})},'Pedido confirmado',reopen?()=>openOrder(id):null);
}
function refreshOrderKits(id) {
  const order=O(id);
  write('salvar_orcamento',orderPayload(order,db.products),'Composição atualizada',()=>openOrder(id));
}
function openKitForOrder(kitId,orderId) {
  editProduct(kitId,true);
  productDraft.returnOrderId=orderId;
  productForm();
}
function saveConfirmPeriod(event,id,reopen=true,rank) {
  event.preventDefault();
  const values=fdata(event), error=rentalPeriodError(values.start,values.end,true);
  if (error) return toast(error);
  write('confirmar',{pedido_id:id,retirada:toISO(values.start),devolucao:toISO(values.end),...(rank===undefined?{}:{ordem_crm:rank})},
    'Pedido confirmado',reopen?()=>openOrder(id):null);
}
function statusChange(id,status,reopen=true,rank) {
  const order=O(id), actions={negociacao:'negociar',perdido:'perder',cancelado:'cancelar',em_execucao:'retirar',finalizado:'finalizar_venda'};
  if (status==='confirmado') return confirmOrder(id,reopen,rank);
  if (!actions[status]) return;
  const data={pedido_id:id,...(rank===undefined?{}:{ordem_crm:rank})};
  if (status==='em_execucao'&&!confirm('Registrar que os produtos foram efetivamente retirados?')) return;
  if (status==='cancelado') {
    if (!confirm('Cancelar pedido? Pagamentos não serão estornados automaticamente.')) return;
    if (order.status==='confirmado'&&order.items.some(item=>item.mode==='venda')) {
      if (!confirm('Confirme que os itens vendidos estão fisicamente de volta ao estoque ou ainda não foram entregues.')) return;
      data.repor_venda=true;
    }
  }
  write(actions[status],data,'Pedido atualizado',reopen?()=>openOrder(id):null);
}
function toggleOrderArchive(id,archive) {
  if (!confirm(archive?'Arquivar este pedido e manter o histórico?':'Restaurar este pedido para a lista correspondente à sua situação?')) return;
  write(archive?'arquivar_pedido':'restaurar_pedido',{pedido_id:id},archive?'Pedido arquivado':'Pedido restaurado');
}
function returnModal(id) {
  const order = O(id);
  const pending = db.reservations.filter(reservation =>
    reservation.orderId === id && reservation.status === 'retirada' && reservation.remaining > 0);
  const conditions = [['ok','Em boas condições'],['avariado','Avariado'],['perdido','Perdido']];
  const components = pending.map(reservation => {
    const fields = field('Quantidade','q',reservation.remaining,'number',
      `min="1" max="${reservation.remaining}" step="1" required`,'f-q-'+reservation.id) +
      select('Condição','condition','ok',conditions,'','f-condition-'+reservation.id) +
      area('Observações','notes','','f-notes-'+reservation.id);
    return panel(esc(reservation.name),`<p>Restam ${reservation.remaining} de ${reservation.q} unidades.</p>` +
      form(`saveReturn(event,'${id}','${reservation.id}')`,fields,'Registrar conferência'));
  }).join('');
  modal('Devolução · #'+order.number,
    '<p class="muted">Registre uma condição e quantidade por vez. O pedido encerra após a conferência de todas as unidades.</p>' +
    (components || '<p>Sem itens pendentes.</p>') + btn('Voltar ao pedido',`openOrder('${id}')`,'secondary'));
}
function saveReturn(e,id,rid){e.preventDefault();const f=fdata(e);write('devolver',{reserva_id:rid,quantidade:Number(f.q),condicao:f.condition,observacoes:f.notes},'Conferência registrada',()=>O(id).status==='finalizado'?openOrder(id):returnModal(id))}
const paymentMethods=[['pix','Pix'],['dinheiro','Dinheiro'],['cartao','Cartão'],['transferencia','Transferência'],['outro','Outro']];
function paymentModal(id){const o=O(id);if(balance(o)<=0)return toast('Não há saldo pendente.');modal('Pagamento · #'+o.number,`<p>Saldo: <b>${money(balance(o))}</b></p><p class="sub">Registre somente valores efetivamente recebidos. A data será a do lançamento no servidor.</p>`+form(`savePayment(event,'${id}')`,field('Valor recebido (R$)','value',balance(o).toFixed(2),'number',`min="0.01" max="${balance(o).toFixed(2)}" step="0.01" required`)+select('Finalidade','type','sinal',[['sinal','Sinal'],['parcela','Parcela'],['saldo','Saldo'],['outro','Outro']])+select('Forma','method','pix',paymentMethods),'Registrar pagamento'))}
function savePayment(e,id){e.preventDefault();const f=fdata(e);write('pagamento',{pedido_id:id,natureza:'recebimento',forma:f.method,finalidade:f.type,valor:Number(f.value)},'Pagamento registrado',()=>openOrder(id))}
function refundModal(id,pid){const o=O(id),p=o.payments.find(x=>x.id===pid),remain=refundable(o,p);if(remain<=0)return toast('Não há saldo para estornar.');modal('Estorno · #'+o.number,`<p class="sub">O registro não devolve dinheiro automaticamente. Confirme a devolução financeira antes de lançar.</p>`+form(`saveRefund(event,'${id}','${pid}')`,field('Valor','value',remain.toFixed(2),'number',`min="0.01" max="${remain.toFixed(2)}" step="0.01" required`),'Registrar estorno'))}
function saveRefund(e,id,pid){e.preventDefault();const f=fdata(e),p=O(id).payments.find(x=>x.id===pid);write('pagamento',{pedido_id:id,natureza:'estorno',forma:p.method,finalidade:p.type,valor:Number(f.value),estorno_de:pid},'Estorno registrado',()=>openOrder(id))}
function settingsView(){const s=db.settings,owner=db.role==='proprietario';return head('Administração','Configurações','Dados da empresa, equipe e auditoria.')+panel('Dados da empresa',owner?form('saveSettings(event)',field('Nome da empresa','name',s.name,'text','required')+field('WhatsApp comercial (+55...)','phone',s.phone,'tel')+area('Regras de locação','rules',s.rules)+area('Política de privacidade','privacy',s.privacy),'Salvar configurações'):`<p>${esc(s.name)} · ${esc(s.phone)}</p><p class="sub">Apenas a proprietária pode alterar configurações.</p>`)+panel('Conta e segurança',`<p><b>${esc(s.user)}</b> · ${esc(s.email)}</p><p>Perfil: ${owner?'Proprietária':'Operador'}</p>${btn('Alterar e-mail','changeEmailModal()')} ${btn('Alterar senha','changePasswordModal()')} ${btn('Sair','logoutReal()','secondary')}`)+ (owner?panel('Equipe',`<p class="sub">Crie contas da equipe diretamente pelo painel. A senha temporária deve ser entregue de forma segura; a pessoa poderá alterá-la após entrar.</p>${btn('Criar usuário','createAccountModal()')} ${btn('Vincular usuário existente','profileModal()','secondary')}${table(['Nome','Papel','Situação',''],db.profiles.map(p=>`<tr><td>${esc(p.nome)}</td><td>${esc(p.papel)}</td><td>${p.ativo?'Ativo':'Inativo'}</td><td>${p.id===db.userId?'Conta atual':btn('Editar',`profileModal('${p.id}')`,'ghost')}</td></tr>`))}`):'')+panel('Auditoria',table(['Data','Ação'],db.audit.map(a=>`<tr><td>${esc(a.when)}</td><td>${esc(a.text)}</td></tr>`)))}
function saveSettings(e){e.preventDefault();const f=fdata(e);write('configurar',{nome_empresa:f.name,whatsapp:f.phone?normalizePhone(f.phone):'',regras_locacao:f.rules,politica_privacidade:f.privacy},'Configurações salvas')}
function profileModal(id){const p=db.profiles.find(x=>x.id===id)||{};modal('Perfil de acesso',form('saveProfile(event)',field('UUID do usuário Auth','id',p.id,'text',p.id?'readonly required':'required')+field('Nome','name',p.nome,'text','required')+select('Papel','role',p.papel||'operador',[['operador','Operador'],['proprietario','Proprietário']])+select('Situação','active',String(p.ativo??true),[['true','Ativo'],['false','Inativo']]),'Salvar perfil'))}
function saveProfile(e){e.preventDefault();const f=fdata(e);write('salvar_perfil',{id:f.id,nome:f.name,papel:f.role,ativo:f.active==='true'},'Perfil salvo')}
function exportCSV(){const data=[['Pedido','Cliente','Status','Total','Recebido','Saldo'],...db.orders.map(o=>[o.number,C(o.client).name,statuses[o.status],total(o).toFixed(2),paid(o).toFixed(2),balance(o).toFixed(2)])].map(r=>r.map(csvCell).join(';')).join('\n');const url=URL.createObjectURL(new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='tata-pedidos.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
// Painel de conferência do catálogo: números calculados do banco, não estimativas.
const originalDashboard=views.dashboard;
views.dashboard=()=>{const active=db.products.filter(p=>p.active&&!p.sku.startsWith('DEMO-')),refs=active.filter(p=>p.source&&!p.published),noComposition=refs.filter(p=>p.type==='kit'&&!p.parts.length),noStock=active.filter(p=>p.type==='individual'&&p.stock<=0),photos=refs.filter(p=>p.referencePhoto&&!p.images.length);return originalDashboard()+panel('Preparação do catálogo',`<p class="sub">A vitrine aceita solicitações com disponibilidade a confirmar. Cadastre os itens físicos, registre as quantidades e configure os kits antes de confirmar pedidos.</p><div class="cards">${metric('Referências a conferir',refs.length,'Produtos da loja original','layers')}${metric('Kits sem composição',noComposition.length,'Exigem itens físicos cadastrados','box')}${metric('Itens físicos sem estoque',noStock.length,'Conferir quantidade real','box')}${metric('Fotos externas',photos.length,'Podem ser copiadas pelo painel','image')}</div><div class="actions" style="justify-content:flex-start">${btn('Conferir kits',"go('kits')",'secondary')}${btn('Conferir produtos',"go('products')",'secondary')}${btn('Conferir estoque',"go('stock')",'secondary')}</div>`)};
// Acrescenta avisos ao estoque sem substituir o layout aprovado.
const financeOriginal=views.finance;views.finance=()=>financeOriginal()+panel('Valores a reembolsar',table(['Pedido','Cliente','Valor recebido','Ações'],db.orders.filter(o=>['cancelado','perdido'].includes(o.status)&&paid(o)>0).map(o=>`<tr><td>#${o.number}</td><td>${esc(C(o.client).name)}</td><td>${money(paid(o))}</td><td>${btn('Detalhes / estorno',orderAction(o.id),'ghost')}</td></tr>`)));
const stockOriginal=views.stock;views.stock=()=>stockOriginal()+panel('Alertas de disponibilidade futura (servidor)',table(['Produto','Margem mínima futura'],db.alerts.map(x=>`<tr><td>${esc(x.nome)}</td><td>${tag(Number(x.margem_minima_futura)+' unidades',Number(x.margem_minima_futura)<0?'red':'green')}</td></tr>`)))+`<p class="sub">A estimativa por período usa a última leitura. A confirmação do pedido sempre revalida o estoque no banco.</p>`;
function changePasswordModal(){modal('Alterar minha senha',form('saveMyPassword(event)',field('Senha atual','current','','password','required autocomplete="current-password"')+field('Nova senha','password','','password','required minlength="12" maxlength="72" autocomplete="new-password"')+field('Confirme a nova senha','repeat','','password','required minlength="12" maxlength="72" autocomplete="new-password"'),'Alterar senha'))}
function changeEmailModal() {
  modal('Alterar meu e-mail', form('saveMyEmail(event)',
    '<p class="sub full">Confirme a alteração pelos links enviados pelo Supabase. Seu perfil e histórico são mantidos.</p>' +
    field('Novo e-mail','email','','email','required maxlength="254" autocomplete="email"') +
    field('Senha atual','current','','password','required autocomplete="current-password"'),
    'Solicitar alteração'));
}
function saveMyEmail(event) {
  event.preventDefault();
  const fields = fdata(event);
  const previousEmail = currentUser?.email;
  if (!previousEmail) return toast('Entre novamente para alterar o e-mail.');
  const email = fields.email.trim().toLowerCase();
  if (!email || email === previousEmail.toLowerCase()) return toast('Informe um e-mail diferente do atual.');
  return run(async () => {
    const { error: verifyError } = await client.auth.signInWithPassword({
      email: previousEmail, password: fields.current
    });
    if (verifyError) throw Error('Senha atual não confirmada.');
    const emailRedirectTo = new URL('confirmar-email.html', location.href).href;
    const { error } = await client.auth.updateUser({ email }, { emailRedirectTo });
    if (error) throw Error('Não foi possível solicitar a alteração do e-mail.');
    closeModal();
    toast('Solicitação enviada. Siga as instruções nos e-mails de confirmação.');
  });
}
function saveMyPassword(e){e.preventDefault();const f=fdata(e);if(f.password.length<12||f.password!==f.repeat)return toast('Use pelo menos 12 caracteres e confirme a nova senha.');run(async()=>{const {error:verify}=await client.auth.signInWithPassword({email:currentUser.email,password:f.current});if(verify)throw Error('Senha atual não confirmada.');const {error}=await client.auth.updateUser({password:f.password});if(error)throw Error(error.message||'Não foi possível alterar a senha.');closeModal();const {error:logoutError}=await client.auth.signOut({scope:'global'});if(logoutError){toast('Senha alterada; não foi possível confirmar o encerramento global das sessões.');return;}logged=false;db=emptyDB();currentUser=null;render();toast('Senha alterada. Entre com a nova senha.');})}
function createAccountModal(){modal('Nova conta de acesso',form('saveAccount(event)',field('Nome','nome','','text','required minlength="2" maxlength="120"')+field('E-mail','email','','email','required autocomplete="off"')+field('Senha temporária','senha','','password','required minlength="12" maxlength="72" autocomplete="new-password"')+select('Papel','papel','operador',[['operador','Operador'],['proprietario','Proprietário']])+`<p class="sub full">A conta ficará ativa imediatamente. Use senha única, com letras e números.</p>`,'Criar conta'))}
function saveAccount(e){e.preventDefault();const f=fdata(e);run(async()=>{const res=await client.functions.invoke('criar-usuario',{body:f});if(res.error){let detail;try{detail=await res.error.context?.json()}catch{}throw Error((detail?.erro||res.error.message)+(detail?.id?' UUID: '+detail.id:''));}if(!res.data?.ok)throw Error('Criação não confirmada. Confira a equipe.');await afterWrite('Conta criada com sucesso')})}
function rescheduleModal(id){const o=O(id);modal('Reagendar pedido #'+o.number,`<p>Os itens e pagamentos serão mantidos. O estoque será conferido para o novo período.</p>`+form(`saveReschedule(event,'${id}')`,field('Data da festa','event',o.event,'date')+field('Nova retirada','start',o.start,'datetime-local','required')+field('Nova devolução','end',o.end,'datetime-local','required'),'Salvar período'))}
function saveReschedule(e,id){e.preventDefault();const f=fdata(e);const error=rentalPeriodError(f.start,f.end,true);if(error)return toast(error);write('reagendar',{pedido_id:id,retirada:toISO(f.start),devolucao:toISO(f.end),evento_em:toISO(f.event)},'Locação reagendada',()=>openOrder(id))}
// Atualização automática das novas oportunidades sem interromper formulários abertos.
async function refreshIfChanged(){if(!logged||!client||busy||draggedOrder||document.hidden||!['dashboard','crm','orders','agenda'].includes(page)||document.getElementById('modal').classList.contains('show')||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;try{const {data,error}=await client.from('pedidos').select('id,atualizado_em').order('atualizado_em',{ascending:false}).order('id',{ascending:false}).limit(1);if(error)return;const fingerprint=data.length?data[0].id+':'+data[0].atualizado_em:'';if(fingerprint!==db.orderVersion)await run(async()=>{await loadDB();render();toast('Novos dados do CRM sincronizados')})}catch{/* conexão temporariamente indisponível; botão Atualizar permanece disponível */}}
setInterval(()=>{
  if (logged&&page==='agenda'&&!busy&&!document.hidden&&!document.getElementById('modal').classList.contains('show')&&
      !document.getElementById('content').contains(document.activeElement)) renderContent();
  void refreshIfChanged();
},20000);window.addEventListener('focus',refreshIfChanged);
init();
