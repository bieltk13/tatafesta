const crmStages = [
  ['orcamento','Novos orçamentos'],
  ['negociacao','Em negociação'],
  ['aguardando_pagamento','Aguardando pagamento'],
  ['confirmado','Confirmados'],
  ['em_execucao','Em locação'],
  ['encerrados','Encerrados']
];
const crmColumns=[...crmStages.slice(0,3),['locacoes','Locações'],crmStages.at(-1)];
const crmLane=order=>['confirmado','em_execucao'].includes(order.status)?'locacoes':crmStage(order);
const crmRank=order=>order.crmRank??-order.number;
let crmAdvanced=false, crmUndo=null;
const crmFilterCount=()=>Object.keys(crmDefaults).filter(key=>key!=='search'&&crmFilters[key]!==crmDefaults[key]).length;
const crmStageLabels=Object.fromEntries(crmStages);
const crmOpenStages=['orcamento','negociacao','aguardando_pagamento'];
const crmClosedStatuses=['finalizado','cancelado','perdido'];
const crmOrigins={site:'Site',manual:'Manual',whatsapp:'WhatsApp'};
const crmDefaults={search:'',status:'',client:'',from:'',until:'',origin:'',sort:'manual'};
let crmFilters={...crmDefaults}, crmMode='kanban', draggedOrder='';

function crmStage(order) {
  if (crmClosedStatuses.includes(order.status)) return 'encerrados';
  if (order.status==='negociacao'&&order.awaitingPayment) return 'aguardando_pagamento';
  return order.status;
}

function crmDestinations(order) {
  const stage=crmStage(order);
  if (crmOpenStages.includes(stage)) return [...crmOpenStages,'confirmado','encerrados'].filter(target=>target!==stage);
  if (stage==='confirmado') return order.items.some(item=>item.mode==='locacao')?['em_execucao']:['encerrados'];
  return stage==='em_execucao'?['encerrados']:[];
}

function crmFinancial(order) {
  if (crmOpenStages.includes(crmStage(order))) return tag('Ainda não confirmado','blue');
  if (['cancelado','perdido'].includes(order.status)) {
    return paid(order)>0?tag(money(paid(order))+' a reembolsar','gold'):tag('Sem saldo','green');
  }
  const remaining=balance(order);
  return remaining>0?tag(money(remaining)+' a receber','gold'):tag('Quitado','green');
}

function crmIndicators(orders) {
  const negotiations=orders.filter(order=>order.status==='negociacao');
  const confirmed=orders.filter(order=>['confirmado','em_execucao','finalizado'].includes(order.status));
  return [
    ['Novos orçamentos',orders.filter(order=>order.status==='orcamento').length],
    ['Negociações em andamento',negotiations.length],
    ['Valor potencial',money(negotiations.reduce((sum,order)=>sum+cents(total(order)),0)/100)],
    ['Pagamentos pendentes',money(confirmed.reduce((sum,order)=>sum+Math.max(0,cents(balance(order))),0)/100)],
    ['Pedidos confirmados',orders.filter(order=>order.status==='confirmado').length]
  ];
}

const crmFold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const crmDate=order=>order.event||(order.createdAt?localDate(order.createdAt):'');

function crmFilteredOrders(orders,criteria,findClient) {
  const term=crmFold(criteria.search.trim());
  const digits=term.replace(/\D/g,'');
  const searchPhone=digits.length>=3&&/^[+\d\s().-]+$/.test(term);
  const sorters={
    data:(a,b)=>crmDate(b).localeCompare(crmDate(a)),
    valor:(a,b)=>cents(total(b))-cents(total(a)),
    atualizacao:(a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)
  };
  const sort=sorters[criteria.sort]||sorters.atualizacao;
  return orders.filter(order=>{
    const client=findClient(order.client), day=crmDate(order);
    const matchesTerm=!term||crmFold(client.name).includes(term)||String(order.number).includes(term.replace(/^#\s*/,''))||
      (searchPhone&&String(client.phone).replace(/\D/g,'').includes(digits));
    const matchesStatus=!criteria.status||crmStage(order)===criteria.status||
      (crmClosedStatuses.includes(criteria.status)&&order.status===criteria.status);
    return matchesTerm&&matchesStatus&&(!criteria.client||criteria.client===order.client)&&
      (!criteria.origin||criteria.origin===order.origin)&&(!criteria.from||day>=criteria.from)&&
      (!criteria.until||(day&&day<=criteria.until));
  }).sort((a,b)=>sort(a,b)||b.number-a.number);
}

function crmQuickActions(order) {
  const id=order.id, number=order.number, customer=C(order.client);
  const destinations=crmDestinations(order);
  const movable=destinations.length? `
    <form class="crm-move" onsubmit="crmMoveFromSelect(event,'${id}')">
      <select name="stage" aria-label="Etapa do pedido #${number}" required>
        <option value="">Mover para…</option>
        ${destinations.map(stage=>`<option value="${stage}">${crmStageLabels[stage]}</option>`).join('')}
      </select>
      <button type="submit" class="secondary">Mover</button>
    </form>`:'';
  return `<div class="crm-quick">
    <button type="button" class="ghost" aria-label="Visualizar pedido #${number} de ${esc(customer.name)}" onclick="openOrder('${id}')">Visualizar</button>
    ${crmOpenStages.includes(crmStage(order))?btn('Editar',`editOrder('${id}')`,'ghost'):''}
    ${clientWhatsApp(customer.phone,'WhatsApp')}
  </div>${movable}`;
}

function crmNextAction(order) {
  if(order.status==='orcamento')return 'Próxima ação: iniciar negociação';
  if(order.status==='negociacao')return order.awaitingPayment?'Próxima ação: acompanhar o pagamento':'Próxima ação: revisar o orçamento';
  if(order.status==='confirmado'&&order.items.some(item=>item.mode==='locacao')) {
    const now=localTime(new Date());
    return order.start&&order.start<now?'Retirada pendente':'Próxima ação: registrar retirada';
  }
  if(order.status==='em_execucao')return 'Próxima ação: conferir devolução';
  if(order.status==='confirmado')return 'Próxima ação: registrar entrega';
  return balance(order)>0&&order.status==='finalizado'?'Próxima ação: registrar saldo recebido':'';
}

function crmCard(order) {
  const client=C(order.client), movable=true;
  const rental=order.status==='confirmado'?'Reserva confirmada':order.status==='em_execucao'?(order.end<=localTime(new Date())?'Aguardando devolução':'Locação em andamento'):'';
  const products=order.items.map(item=>`${item.q} × ${esc(item.name)}`).join(' · ');
  return `<article class="crm-card" data-crm-order="${order.id}" ${movable?`draggable="true" ondragstart="crmDragStart(event,'${order.id}')" ondragend="crmDragEnd()"`:''}>
    <div class="crm-card-meta"><span>#${order.number}</span></div>
    <h3>${esc(client.name)}</h3>
    <p class="crm-products">${products||'Sem itens'}</p>
    <p class="sub">${crmNextAction(order)}</p>
    <p class="crm-card-meta"><span>Evento ${date(order.event)}</span><strong>${money(total(order))}</strong></p>
    <div>${rental?tag(rental,'green'):''}${crmOpenStages.includes(crmStage(order))?'':crmFinancial(order)}${crmStage(order)==='encerrados'?tag(order.status):''}</div>
    ${crmQuickActions(order)}
  </article>`;
}

function crmResults() {
  if (crmFilters.from&&crmFilters.until&&crmFilters.from>crmFilters.until) {
    return '<p class="notice" role="status">A data final deve ser igual ou posterior à inicial.</p>';
  }
  const filtered=crmFilteredOrders(db.orders,crmFilters,C);
  if (crmMode==='lista') {
    return table(['Número','Cliente','Produtos','Evento','Valor','Etapa','Financeiro','Origem','Ações'],filtered.map(order=>`
      <tr><td>#${order.number}</td><td>${esc(C(order.client).name)}</td>
        <td>${order.items.map(item=>item.q+' × '+esc(item.name)).join(', ')}</td><td>${date(order.event)}</td>
        <td>${money(total(order))}</td><td>${esc(crmStageLabels[crmStage(order)])}${crmStage(order)==='encerrados'?' '+tag(order.status):''}</td>
        <td>${crmFinancial(order)}</td><td>${esc(crmOrigins[order.origin]||order.origin)}</td>
        <td>${crmQuickActions(order)}</td></tr>`));
  }
  return `<div class="crm-board">${crmColumns.map(([stage,label])=>{
    const orders=filtered.filter(order=>crmLane(order)===stage);
    if(crmFilters.sort==='manual') orders.sort((a,b)=>crmRank(a)-crmRank(b)||b.number-a.number);
    return `<section class="crm-lane" data-crm-stage="${stage}" aria-label="${label}"
      ondragover="crmDragOver(event)" ondragleave="crmDragLeave(event)" ondrop="crmDrop(event)">
      <h2>${label} <span class="tag">${orders.length}</span></h2>
      ${orders.map(crmCard).join('')||'<p class="sub">Nenhum pedido nesta etapa.</p>'}
    </section>`;
  }).join('')}</div>`;
}

function crmView() {
  const selectFilters=[
    ['Status','status',[...crmStages,...crmClosedStatuses.map(status=>[status,statuses[status]])]],
    ['Cliente','client',db.clients.slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(client=>[client.id,client.name])],
    ['Origem','origin',Object.entries(crmOrigins)]
  ].map(([label,key,options])=>select(label,key,crmFilters[key],[['','Todos'],...options],
    'onchange="crmChangeFilter(this)"','crm-'+key)).join('');
  const viewButton=(mode,label)=>`<button type="button" class="secondary" aria-pressed="${crmMode===mode}" onclick="crmSetMode('${mode}')">${label}</button>`;
  return head('Comercial','CRM / Negociações','Acompanhe os orçamentos do site e as negociações pelo WhatsApp.',
    btn(ic('plus')+' Novo orçamento','editOrder()'))+
    `<div class="crm-indicators" aria-label="Indicadores do CRM">${crmIndicators(db.orders).map(([label,value])=>
      `<div class="crm-indicator"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>
    <div class="panel crm-controls">
      <div class="crm-mode" role="group" aria-label="Visualização">${viewButton('kanban','Kanban')}${viewButton('lista','Lista')}</div>
      <div class="crm-search-row">
        ${field('Buscar por nome, telefone ou número','search',crmFilters.search,'search','oninput="crmChangeFilter(this)"','crm-search')}
        <button type="button" class="secondary" id="crm-filters-button" aria-controls="crm-advanced" aria-expanded="${crmAdvanced}" onclick="crmToggleFilters()">Filtros avançados${crmFilterCount()?' ('+crmFilterCount()+')':''}</button>
      </div><div id="crm-advanced" ${crmAdvanced?'':'hidden'}>
      <div class="crm-filters">
        ${selectFilters}
        ${field('Data inicial','from',crmFilters.from,'date','onchange="crmChangeFilter(this)"','crm-from')}
        ${field('Data final','until',crmFilters.until,'date','onchange="crmChangeFilter(this)"','crm-until')}
        ${select('Ordenar por','sort',crmFilters.sort,[['manual','Ordem do Kanban'],['atualizacao','Última atualização'],['data','Data mais recente'],['valor','Maior valor']],
          'onchange="crmChangeFilter(this)"','crm-sort')}
      </div>
      <div class="crm-controls-footer"><small class="sub">O período usa a data do evento ou, quando não informada, a entrada do orçamento.</small>
        ${btn('Limpar filtros','crmClearFilters()','ghost')}${btn('Abrir agenda',"go('agenda')",'secondary')}</div></div>
      ${crmUndo?'<div role="status" class="crm-undo">Movimentação salva. '+btn('Desfazer','crmUndoMove()','ghost')+'</div>':''}
    </div>
    <div id="crm-results">${crmResults()}</div>`;
}

function crmSetMode(mode) {
  crmMode=mode;
  renderContent();
  document.querySelector('.crm-mode [aria-pressed="true"]')?.focus();
}

function crmToggleFilters(){
  crmAdvanced=!crmAdvanced;
  document.getElementById('crm-advanced').hidden=!crmAdvanced;
  document.getElementById('crm-filters-button').setAttribute('aria-expanded',String(crmAdvanced));
}

function crmChangeFilter(input) {
  crmFilters[input.name]=input.value;
  document.getElementById('crm-filters-button').textContent='Filtros avançados'+(crmFilterCount()?' ('+crmFilterCount()+')':'');
  document.getElementById('crm-results').innerHTML=crmResults();
}

function crmClearFilters() {
  crmFilters={...crmDefaults};
  renderContent();
  document.getElementById('crm-search').focus();
}

function crmDragStart(event,id) {
  if (busy||event.target.closest('button,a,select')) return event.preventDefault();
  draggedOrder=id;
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData('text/plain',id);
}

function crmDragOver(event) {
  if (!draggedOrder) return;
  event.preventDefault();
  const order=O(draggedOrder), lane=event.currentTarget;
  const stage=lane.dataset.crmStage==='locacoes'?'confirmado':lane.dataset.crmStage;
  const allowed=order&&(crmLane(order)===lane.dataset.crmStage||crmDestinations(order).includes(stage));
  event.dataTransfer.dropEffect='move';
  lane.classList.toggle('crm-drop-ready',!!allowed);
}

function crmDragLeave(event) {
  if (!event.relatedTarget||!event.currentTarget.contains(event.relatedTarget)) {
    event.currentTarget.classList.remove('crm-drop-ready');
  }
}

function crmDragEnd() {
  draggedOrder='';
  document.querySelectorAll('.crm-drop-ready').forEach(lane=>lane.classList.remove('crm-drop-ready'));
}

function crmDrop(event) {
  if (!draggedOrder) return;
  event.preventDefault();
  const id=draggedOrder, stage=event.currentTarget.dataset.crmStage;
  const target=event.target.closest('[data-crm-order]');
  const after=target&&event.clientY>target.getBoundingClientRect().top+target.offsetHeight/2;
  const order=O(id);
  crmDragEnd();
  if(!order||target?.dataset.crmOrder===id)return;
  if(crmFilters.sort!=='manual')return toast('Selecione Ordem do Kanban para posicionar os cartões manualmente.');
  const others=db.orders.filter(item=>crmLane(item)===stage&&item.id!==id).sort((a,b)=>crmRank(a)-crmRank(b)||b.number-a.number);
  const index=target?others.findIndex(item=>item.id===target.dataset.crmOrder)+(after?1:0):others.length;
  const previous=others[index-1], next=others[index];
  const rank=previous&&next?(crmRank(previous)+crmRank(next))/2:previous?crmRank(previous)+1:next?crmRank(next)-1:0;
  if(crmLane(order)===stage)return crmReorder(order,rank);
  crmMove(id,stage==='locacoes'?'confirmado':stage,rank);
}

function crmMoveFromSelect(event,id) {
  event.preventDefault();
  const stage=event.target.elements.stage;
  const destination=stage.value;
  stage.value='';
  if (destination) crmMove(id,destination);
}

function crmReorder(order,rank) {
  const payload={pedido_id:order.id,etapa_anterior:crmStage(order)==='encerrados'?order.status:crmStage(order),ordem_crm:rank};
  crmSaveUndo('ordenar_crm',payload,{...payload,ordem_crm:order.crmRank});
}
function crmSaveUndo(action,payload,undo){
  write(action,payload,'Movimentação salva',()=>{crmUndo={action,undo};renderContent();});
}
function crmUndoMove(){
  if(!crmUndo)return;
  write(crmUndo.action,crmUndo.undo,'Movimentação desfeita',()=>{crmUndo=null;renderContent();});
}
function crmMove(id,destination,rank) {
  if (busy) return;
  const order=O(id);
  if (!order) return toast('Pedido indisponível. Atualize o CRM.');
  const previous=crmStage(order);
  if (previous===destination) return;
  if (!crmDestinations(order).includes(destination)) {
    return toast(order.status==='confirmado'&&destination==='encerrados'
      ?'Registre a retirada e a devolução antes de encerrar a locação.'
      :'Esta mudança de etapa não está disponível para o pedido.');
  }
  if (crmOpenStages.includes(destination)) {
    return crmSaveUndo('mover_etapa_crm',{pedido_id:id,etapa:destination,etapa_anterior:previous,...(rank===undefined?{}:{ordem_crm:rank})},
      {pedido_id:id,etapa:previous,etapa_anterior:destination,ordem_crm:order.crmRank});
  }
  if (destination==='confirmado') return confirmOrder(id,false,rank);
  if (destination==='em_execucao') return statusChange(id,'em_execucao',false);
  if (order.status==='em_execucao') return returnModal(id);
  if (order.status==='confirmado') {
    if (confirm('Registrar a entrega e finalizar esta venda?')) statusChange(id,'finalizado',false,rank);
  } else if (confirm('Encerrar este orçamento como perdido?')) {
    statusChange(id,'perdido',false,rank);
  }
}

