
const icons={home:'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-4',bag:'M5 7h14l2 14H3z M8 7V5a4 4 0 0 1 8 0v2',calendar:'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18',box:'M3 7 12 3l9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',layers:'M3 7 12 3l9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',money:'M3 5h18v14H3z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',chart:'M3 3v18h18 M7 17v-5 M12 17V7 M17 17v-8',settings:'M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2 M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8',menu:'M3 6h18 M3 12h18 M3 18h18',plus:'M12 5v14 M5 12h14',exit:'M10 3H4v18h6 M10 12h12 M18 8l4 4-4 4',image:'M3 3h18v18H3z M3 17l6-6 4 4 3-3 5 5 M8 7h.1',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',check:'M4 12l5 5L20 6'};const ic=n=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[n]||icons.box}"/></svg>`;const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});const date=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';const num=v=>Number(v)||0;const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);const today=localDate(new Date());const statuses={orcamento:'Novo orçamento',negociacao:'Em negociação',confirmado:'Confirmado',em_execucao:'Em locação',finalizado:'Finalizado',cancelado:'Cancelado',perdido:'Perdido'};const tag=(s,t)=>`<span class="tag ${t||({orcamento:'blue',negociacao:'gold',confirmado:'green',em_execucao:'blue',finalizado:'green',cancelado:'red',perdido:'red'}[s]||'')}">${esc(statuses[s]||s)}</span>`;
let db=emptyDB();let page='dashboard',search='',filter='',month=Number(today.slice(5,7))-1,year=Number(today.slice(0,4)),inventoryStart=today+'T00:00',inventoryEnd=localDate(new Date(Date.now()+86400000))+'T00:00',tab='Geral',logged=false,draft=null;
const P=id=>db.products.find(p=>p.id===id),C=id=>db.clients.find(c=>c.id===id)||{name:'Cliente',phone:''},O=id=>db.orders.find(o=>o.id===id)||db.archivedOrders.find(o=>o.id===id);const cents=value=>Math.round(num(value)*100);
const total=o=>(o.items.reduce((s,i)=>s+i.q*cents(i.price),0)+cents(o.extra)-cents(o.discount))/100;
const paid=o=>o.payments.reduce((s,p)=>s+(p.kind==='estorno'?-1:1)*cents(p.value),0)/100;
const balance=o=>(cents(total(o))-cents(paid(o)))/100;
const refundable=(order,payment)=>(cents(payment.value)-order.payments.filter(item=>item.ref===payment.id).reduce((sum,item)=>sum+cents(item.value),0))/100;
const live=o=>['confirmado','em_execucao'].includes(o.status);const overlaps=(a,b,c,d)=>a<d&&c<b;const parts=(o,mode)=>{const m={};o.items.filter(i=>i.mode===mode).forEach(i=>i.parts.forEach(p=>m[p.id]=(m[p.id]||0)+p.q));return m};
function orderStatusTag(order){return order.status==='negociacao'&&order.awaitingPayment?tag('Aguardando pagamento','gold'):tag(order.status)}
function toast(t){const n=document.getElementById('toast');n.textContent=t;n.style.display='block';clearTimeout(window.tt);window.tt=setTimeout(()=>n.style.display='none',3300)}
const navGroups=[['Principal',[['dashboard','Visão geral','home'],['crm','CRM / Negociações','users'],['orders','Pedidos','bag'],['agenda','Agenda','calendar']]],['Catálogo e estoque',[['products','Produtos','box'],['kits','Kits','layers'],['categories','Categorias','layers'],['stock','Estoque','box']]],['Administração',[['clients','Clientes','users'],['finance','Financeiro','money'],['reports','Relatórios','chart'],['settings','Configurações','settings']]]];const titles=Object.fromEntries(navGroups.flatMap(g=>g[1].map(x=>[x[0],x[1]])));const btn=(t,act,cls='')=>`<button class="${cls}" onclick="${act}">${t}</button>`;const head=(ey,h,p,actions='')=>`<div class="heading"><div><div class="eyebrow">${ey}</div><h1>${h}</h1><p>${p}</p></div><div class="actions">${actions}</div></div>`;const metric=(t,n,s,i)=>`<div class="card">${ic(i)}<small>${t}</small><div class="metric">${n}</div><div class="sub">${s}</div></div>`;const panel=(h,c)=>`<section class="panel"><h2>${h}</h2>${c}</section>`;const table=(headers,rows)=>`<div class="scroll"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${headers.length}" class="empty">Nenhum registro encontrado.</td></tr>`}</tbody></table></div>`;const matches=(...s)=>s.join(' ').toLowerCase().includes(search.toLowerCase());const toolbar=(placeholder,options=[])=>`<div class="toolbar"><input id="search" aria-label="Buscar" placeholder="${placeholder}" value="${esc(search)}" oninput="search=this.value;renderContent(true)">${options.length?`<select aria-label="Filtrar" onchange="filter=this.value;renderContent()"><option value="">Todos</option>${options.map(([v,l])=>`<option value="${esc(v)}" ${filter===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`:''}</div>`;const orderAction=id=>`openOrder('${id}')`;const orderRows=arr=>arr.map(o=>`<tr><td><b>#${o.number||o.id}</b><br><span class="sub">${esc(o.origin)}</span></td><td>${esc(C(o.client).name)}</td><td>${esc(o.items.map(i=>i.name).join(', '))}</td><td>${date(o.start)}</td><td>${orderStatusTag(o)}</td><td><b>${money(total(o))}</b></td><td>${btn('Ver pedido',orderAction(o.id),'ghost')}</td></tr>`);
function go(p){page=p;search='';filter='';tab='Geral';render();window.scrollTo(0,0)}
function render(){if(!logged){document.getElementById('root').innerHTML=`<div class="login"><div class="loginhero"><div class="eyebrow" style="color:#cfdfd3">Tatá Festa Fácil</div><h1>Organize hoje.<br>Celebre amanhã.</h1><p>Seu catálogo, clientes e locações em um só lugar.</p></div><div class="loginform"><div><div class="brand"><div class="logo">T</div><div><b>Tatá Festa Fácil</b><small>Área administrativa</small></div></div><h1>Acesse sua conta</h1><p class="muted">Acesso restrito à equipe autorizada.</p><form onsubmit="loginReal(event)"><label>E-mail</label><input type="email" name="email" autocomplete="username" required><label>Senha</label><input type="password" name="password" autocomplete="current-password" required><button>Entrar no painel</button></form><p><a href="recuperar.html">Esqueci minha senha</a></p><p class="sub">${esc(connectionMessage)}</p></div></div></div>`;return}document.getElementById('root').innerHTML=`<div class="shell"><div class="menu-shade" id="shade" onclick="toggleMenu()"></div><aside class="side" id="side"><div class="brand"><div class="logo">T</div><div><b>Tatá Festa Fácil</b><small>Gestão & locações</small></div></div>${navGroups.map(([g,items])=>`<div class="nav-label">${g}</div>${items.map(([id,t,i])=>`<button class="nav ${id===page?'active':''}" onclick="go('${id}')">${ic(i)}${t}</button>`).join('')}`).join('')}<div class="sidefoot">Painel administrativo<br>Homologação</div></aside><main class="main"><header class="top"><div class="actions"><button class="secondary mobile" aria-label="Abrir menu" onclick="toggleMenu()">${ic('menu')}</button><span class="crumb muted">Administração &nbsp;/&nbsp; <b style="color:#35483c">${titles[page]}</b></span></div><div class="topright"><button class="secondary" onclick="refreshPanel()" title="Atualizar dados">Atualizar</button><div class="avatar">T</div><span class="who"><b>${esc(db.settings.user)}</b><br><span class="sub">${db.role==='proprietario'?'Proprietária':'Operador'}</span></span><button class="ghost" title="Sair" aria-label="Sair" onclick="logoutReal()">${ic('exit')}</button></div></header><div class="content" id="content"></div></main></div>`;renderContent()}
function toggleMenu(){document.getElementById('side').classList.toggle('open');document.getElementById('shade').classList.toggle('open')}
function renderContent(focus=false){const n=document.getElementById('content');if(!n)return;let cursor=document.getElementById('search')?.selectionStart;n.innerHTML=views[page]();if(focus){const el=document.getElementById('search');if(el){el.focus();el.setSelectionRange(cursor,cursor)}}}
const views={dashboard:()=>{let confirmed=db.orders.filter(o=>live(o)||o.status==='finalizado'),receipts=db.orders.reduce((s,o)=>s+paid(o),0),due=confirmed.reduce((s,o)=>s+Math.max(0,balance(o)),0);return head('Visão geral · '+date(today),'Olá, '+esc(db.settings.user)+'.','Acompanhe a operação da sua loja em um só lugar.',btn(ic('plus')+' Novo pedido','editOrder()')+btn('Abrir financeiro',"go('finance')",'secondary'))+`<div class="cards">${metric('Recebido líquido',money(receipts),'Recebimentos menos estornos','money')}${metric('A receber',money(due),'Pedidos confirmados e concluídos','clock')}${metric('Reservas ativas',db.orders.filter(o=>live(o)&&o.items.some(i=>i.mode==='locacao')).length,'Confirmadas ou em locação','calendar')}${metric('Novas oportunidades',db.orders.filter(o=>['orcamento','negociacao'].includes(o.status)).length,'Aguardando negociação','users')}</div><div class="split">${panel('Movimentação comercial',`<div class="sub">Pedidos por etapa do funil</div>${Object.keys(statuses).filter(s=>!['perdido','cancelado'].includes(s)).map(s=>{let n=db.orders.filter(o=>o.status===s).length;return `<div class="line"><div style="flex:1"><span>${statuses[s]}</span><div class="bar"><span style="width:${n/Math.max(1,db.orders.length)*100}%"></span></div></div><b>${n}</b></div>`}).join('')}`)}${panel('Próximos compromissos',agendaEntries(db.orders,db.reservations).filter(({order,kind})=>kind===(order.status==='em_execucao'?'Devolução':'Retirada')).map(({order:o,kind,when})=>`<div class="line"><div><b>${kind}</b><div class="sub">${esc(C(o.client).name)} · ${date(when)} ${esc(when.slice(11))}</div></div>${btn('Abrir',orderAction(o.id),'ghost')}</div>`).join('')||'<p class="muted">Nenhum compromisso.</p>')}</div>${panel('Pedidos recentes',table(['Pedido','Cliente','Itens','Retirada','Situação','Total',''],orderRows(db.orders.slice(0,6))))}`},crm:()=>crmView(),orders:()=>ordersView(),products:()=>productView(false),kits:()=>productView(true),categories:()=>head('Catálogo','Categorias','Organize os produtos exibidos no catálogo público.',btn(ic('plus')+' Nova categoria','editCategory()'))+panel('Categorias cadastradas',table(['Categoria','Produtos','Ações'],db.cats.map((c,i)=>`<tr><td><b>${esc(c)}</b></td><td>${db.products.filter(p=>p.cat===c).length}</td><td>${btn('Editar',`editCategory(${i})`,'ghost')}${btn(db.categoryRows[i].ativo?'Desativar':'Ativar',`deleteCategory(${i})`,'ghost')}</td></tr>`))),clients:()=>head('Relacionamento','Clientes','Histórico centralizado de compras, locações e contatos.',btn(ic('plus')+' Novo cliente','editClient()'))+panel('Base de clientes',toolbar('Buscar nome ou telefone')+table(['Cliente','Telefone','Pedidos','Total negociado','Ações'],db.clients.filter(c=>matches(c.name,c.phone)).map(c=>`<tr><td><b>${esc(c.name)}</b><br><span class="sub">${esc(c.email||'Sem e-mail')}</span></td><td>${esc(c.phone)}</td><td>${db.orders.filter(o=>o.client===c.id).length}</td><td>${money(db.orders.filter(o=>o.client===c.id&&!['cancelado','perdido','orcamento','negociacao'].includes(o.status)).reduce((s,o)=>s+total(o),0))}</td><td>${btn('Histórico',`clientDetail('${c.id}')`,'ghost')}${btn('Editar',`editClient('${c.id}')`,'ghost')}</td></tr>`))),agenda:()=>agendaView(),stock:()=>stockView(),finance:()=>financeView(),reports:()=>reportsView(),settings:()=>settingsView()};

function productView(k){let a=db.products.filter(p=>p.type===(k?'kit':'individual')&&matches(p.name,p.sku,p.cat)&&(!filter||filter===p.cat));return head('Catálogo',k?'Kits de decoração':'Produtos','Cadastre, organize e publique '+(k?'composições de itens físicos.':'itens individuais no catálogo.'),btn(ic('plus')+(k?' Novo kit':' Novo produto'),`editProduct(null,${k})`))+`<div class="panel">${toolbar('Buscar nome, categoria ou SKU',db.cats.map(c=>[c,c]))}<div class="products">${a.map(p=>`<article class="card product" style="padding:0"><div class="photo">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}">`:`${ic(k?'layers':'image')}<small>Sem foto cadastrada</small>`}</div><div class="product-body"><div class="actions">${tag(p.active?'Ativo':'Arquivado',p.active?'green':'red')}${tag(p.published?'Publicado':'Oculto')}</div><h3>${esc(p.name)}</h3><div class="sub">${esc(p.sku)} · ${esc(p.cat)}</div><div class="line"><div><span class="sub">${p.mode==='venda'?'Venda':'Locação'}</span><br><b>${money(p.mode==='venda'?p.sale:p.rent)}</b></div><div><span class="sub">${k?'Componentes':'Estoque físico'}</span><br><b>${k?p.parts?.length||0:p.stock}</b></div></div><div class="actions" style="margin-top:11px">${btn('Editar',`editProduct('${p.id}',${k})`,'secondary')}${btn(p.active?'Arquivar':'Reativar',`archiveProduct('${p.id}')`,'ghost')}</div></div></article>`).join('')||'<p class="empty">Nenhum produto.</p>'}</div></div>`}

function agendaView() {
  const entries=agendaEntries(db.orders,db.reservations);
  const first=new Date(year,month,1), days=new Date(year,month+1,0).getDate();
  const cells=Array(first.getDay()).fill('<div class="day" style="background:#f4f5f1"></div>');
  const relativeColor={ 'Devolução atrasada':'red','Devolução próxima':'gold','Retirada pendente':'gold' };
  for (let day=1;day<=days;day++) {
    const dt=year+'-'+String(month+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    const events=entries.filter(entry=>entry.when.slice(0,10)===dt).map(({order,kind,state})=>
      '<button type="button" class="event '+(kind==='Devolução'?'return':'')+'" title="'+esc(state)+
      '" onclick="'+orderAction(order.id)+'">'+(kind==='Devolução'?'Dev. ':'Ret. ')+esc(C(order.client).name.split(' ')[0])+'</button>');
    cells.push('<div class="day '+(dt===today?'today':'')+'">'+day+events.join('')+'</div>');
  }
  const rows=entries.map(({order,kind,state,when})=>'<tr><td>#'+order.number+'</td><td>'+esc(C(order.client).name)+
    '</td><td>'+kind+'</td><td>'+date(when)+' '+esc(when.slice(11))+'</td><td>'+tag(state,relativeColor[state])+
    '</td><td>'+btn('Abrir',orderAction(order.id),'ghost')+'</td></tr>');
  return head('Operação','Agenda de locações','Retiradas e devoluções de locações confirmadas.',btn('Novo pedido','editOrder()'))+
    panel('Calendário','<div class="toolbar">'+btn('‹','changeMonth(-1)','secondary')+
      '<b style="text-transform:capitalize">'+first.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})+
      '</b>'+btn('›','changeMonth(1)','secondary')+
      '<span style="flex:1"></span><span class="tag green">Retirada</span><span class="tag gold">Devolução</span></div>'+
      '<div class="calendar">'+['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(d=>'<div class="weekday">'+d+'</div>').join('')+
      cells.join('')+'</div>')+
    panel('Cronograma operacional',table(['Pedido','Cliente','Movimento','Data e hora','Situação',''],rows));
}
function changeMonth(n){month+=n;if(month>11){month=0;year++}if(month<0){month=11;year--}renderContent()}

function stockView(){return head('Operação','Estoque','Controle quantidades físicas, reservas e indisponibilidades.',btn('Movimentar estoque','stockModal()')+btn('Bloquear item','blockModal()','secondary'))+`<div class="cards">${metric('Itens físicos',db.products.filter(p=>p.type==='individual').reduce((s,p)=>s+p.stock,0),'Unidades cadastradas','box')}${metric('Produtos individuais',db.products.filter(p=>p.type==='individual').length,'SKUs físicos','layers')}${metric('Reservas ativas',db.orders.filter(o=>live(o)&&o.items.some(i=>i.mode==='locacao')).length,'Pedidos comprometidos','calendar')}${metric('Bloqueios',db.blocks.length,'Manutenção / indisponibilidade','clock')}</div>`+panel('Disponibilidade estimada por período',`<div class="formgrid" style="margin-bottom:14px"><div><label>Início</label><input type="datetime-local" value="${inventoryStart}" onchange="inventoryStart=this.value;renderContent()"></div><div><label>Fim</label><input type="datetime-local" value="${inventoryEnd}" onchange="inventoryEnd=this.value;renderContent()"></div></div>${inventoryStart>=inventoryEnd?'<div class="notice">Selecione um período válido.</div>':table(['Produto','SKU','Físico','Disponível no período','Ações'],db.products.filter(p=>p.type==='individual').map(p=>{let a=availability(p.id,inventoryStart,inventoryEnd);return `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.sku)}</td><td>${p.stock}</td><td>${tag(a+' unidades',a>0?'green':'red')}</td><td>${btn('Ajustar',`stockModal('${p.id}')`,'ghost')}</td></tr>`}))}`)+panel('Bloqueios de manutenção',table(['Produto','Quantidade','Período','Motivo',''],db.blocks.map(b=>`<tr><td>${esc(P(b.idProduct)?.name)}</td><td>${b.q}</td><td>${date(b.start)} – ${b.end?date(b.end):'Indeterminado'}</td><td>${esc(b.reason)}</td><td>${btn('Liberar',`releaseBlock('${b.id}')`,'ghost')}</td></tr>`)))+panel('Histórico de movimentações',table(['Produto','Variação','Motivo'],db.moves.map(m=>`<tr><td>${esc(P(m.idProduct)?.name)}</td><td>${m.delta>0?'+':''}${m.delta}</td><td>${esc(m.reason)}</td></tr>`)))}

const financeStatuses={pendente:'Pendente',parcial:'Pago em parte',quitado:'Quitado',sem_cobranca:'Sem cobrança'};
const billable=order=>live(order)||order.status==='finalizado';
function paymentStatus(order){
  const remaining=balance(order);
  if(total(order)===0&&paid(order)===0)return 'sem_cobranca';
  if(remaining<=0)return 'quitado';
  return paid(order)>0?'parcial':'pendente';
}
function financeView(){
  const orders=db.orders.filter(billable);
  const sum=(rows,value)=>rows.reduce((amount,order)=>amount+cents(value(order)),0)/100;
  const due=order=>Math.max(0,balance(order));
  const visible=orders.filter(order=>{
    const client=C(order.client);
    const digits=search.replace(/\D/g,'');
    const phoneMatch=digits.length>=3&&/^[+\d\s().-]+$/.test(search)&&client.phone.replace(/\D/g,'').includes(digits);
    return (!filter||paymentStatus(order)===filter)&&(matches('#'+order.number,client.name,client.phone)||phoneMatch);
  });
  const rows=visible.map(order=>{
    const state=paymentStatus(order);
    return '<tr><td>#'+order.number+'</td><td>'+esc(C(order.client).name)+'</td><td>'+money(total(order))+
      '</td><td>'+money(order.signal)+'</td><td>'+money(paid(order))+'</td><td>'+money(due(order))+
      '</td><td>'+tag(financeStatuses[state],state==='quitado'||state==='sem_cobranca'?'green':'gold')+
      '</td><td>'+(due(order)>0?btn('Registrar pagamento',"paymentModal('"+order.id+"')",'ghost'):'')+
      btn('Detalhes',orderAction(order.id),'ghost')+'</td></tr>';
  });
  const history=db.orders.flatMap(order=>order.payments.map(payment=>({order,payment})))
    .sort((a,b)=>b.payment.day.localeCompare(a.payment.day));
  return head('Administração','Financeiro','Acompanhe recebimentos, saldos e estornos por cliente e pedido.')+
    '<div class="cards">'+metric('Contratado',money(sum(orders,total)),'Pedidos confirmados e concluídos','bag')+
    metric('Recebido líquido',money(sum(db.orders,paid)),'Recebimentos menos estornos','money')+
    metric('A receber',money(sum(orders,due)),orders.filter(order=>due(order)>0).length+' pedidos com saldo','clock')+
    metric('Pedidos quitados',orders.filter(order=>paymentStatus(order)==='quitado').length,'Pagamentos concluídos','check')+'</div>'+
    panel('Contas por pedido',toolbar('Buscar cliente, telefone ou número',Object.entries(financeStatuses))+
      table(['Pedido','Cliente','Total','Sinal acordado','Recebido líquido','Saldo','Pagamento','Ações'],rows))+
    panel('Histórico de pagamentos',table(['Data','Pedido','Cliente','Finalidade','Forma','Valor'],history.map(({order,payment})=>
      '<tr><td>'+date(payment.day)+' '+esc(payment.day.slice(11))+'</td><td>#'+order.number+'</td><td>'+esc(C(order.client).name)+
      '</td><td>'+esc(payment.kind==='estorno'?'Estorno':payment.type)+'</td><td>'+esc(payment.method)+
      '</td><td>'+money(payment.kind==='estorno'?-payment.value:payment.value)+'</td></tr>')));
}

function reportsView(){let closed=db.orders.filter(o=>live(o)||o.status==='finalizado');let ranks=Object.create(null);closed.forEach(o=>o.items.forEach(i=>ranks[i.name]=(ranks[i.name]||0)+i.q));return head('Administração','Relatórios','Indicadores calculados a partir dos registros do banco.',btn('Exportar CSV','exportCSV()','secondary')+btn('Imprimir','window.print()','secondary'))+`<div class="cards">${metric('Pedidos recebidos',db.orders.length,'Todas as situações','bag')}${metric('Taxa de conversão',Math.round(closed.length/Math.max(db.orders.length,1)*100)+'%','Confirmados, em locação e concluídos','chart')}${metric('Ticket médio',money(closed.reduce((s,o)=>s+total(o),0)/Math.max(1,closed.length)),'Pedidos fechados','money')}${metric('Clientes',db.clients.length,'Base de relacionamento','users')}</div><div class="split">${panel('Produtos mais contratados',Object.entries(ranks).sort((a,b)=>b[1]-a[1]).map(([n,q])=>`<div class="line"><span>${esc(n)}</span><b>${q}</b></div>`).join('')||'<p class="muted">Sem dados.</p>')}${panel('Receita por situação',Object.keys(statuses).map(s=>`<div class="line"><span>${statuses[s]}</span><b>${money(db.orders.filter(o=>o.status===s).reduce((n,o)=>n+paid(o),0))}</b></div>`).join(''))}</div>`}


function field(l,n,v='',type='text',extra='',id='f-'+n){return `<div><label for="${esc(id)}">${l}</label><input id="${esc(id)}" name="${n}" type="${type}" value="${esc(v)}" ${extra}></div>`}
function select(l,n,v,opts,extra='',id='f-'+n){return `<div><label for="${esc(id)}">${l}</label><select id="${esc(id)}" name="${n}" ${extra}>${opts.map(([k,t])=>`<option value="${esc(k)}" ${String(v)===String(k)?'selected':''}>${esc(t)}</option>`).join('')}</select></div>`}
function area(l,n,v='',id='f-'+n){return `<div class="full"><label for="${esc(id)}">${l}</label><textarea id="${esc(id)}" name="${n}">${esc(v)}</textarea></div>`}
function modal(title,body){document.getElementById('dialog').innerHTML=`<div class="dialog-head"><h2>${title}</h2><button class="ghost" onclick="closeModal()" aria-label="Fechar">✕</button></div>${body}`;document.getElementById('modal').classList.add('show');document.getElementById('dialog').scrollTop=0}
function closeModal(){document.getElementById('modal').classList.remove('show')}document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});document.getElementById('modal').onclick=e=>{if(e.target.id==='modal')closeModal()};const form=(handler,content,label='Salvar')=>`<form onsubmit="${handler}"><div class="formgrid">${content}</div><div class="actions">${btn('Cancelar','closeModal()','secondary').replace('<button','<button type="button"')}<button type="submit">${label}</button></div></form>`;

function editCategory(i){let c=db.cats[i]||'';modal(i===undefined?'Nova categoria':'Editar categoria',form(`saveCategory(event,${i??-1})`,field('Nome da categoria','name',c,'text','required')))}

function editClient(id){let c=db.clients.find(x=>x.id===id)||{};modal(id?'Editar cliente':'Novo cliente',form(`saveClient(event,'${id||''}')`,field('Nome','name',c.name,'text','required')+field('Telefone com DDD','phone',c.phone,'tel','required')+field('E-mail','email',c.email,'email')+area('Observações','notes',c.notes)))}
function clientWhatsApp(phone,label='WhatsApp do cliente') {
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return '';
  return `<a class="sub" href="https://wa.me/${phone.slice(1)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
}
function orderArchiveAction(order) {
  if(order.archived)return btn('Restaurar pedido',"toggleOrderArchive('"+order.id+"',false)",'secondary');
  if(['orcamento','negociacao','cancelado','perdido'].includes(order.status)&&!order.payments.length)
    return btn('Arquivar pedido',"toggleOrderArchive('"+order.id+"',true)",'ghost');
  return '';
}
let orderScope='ativos';
function ordersView(){
  const closed=['finalizado','cancelado','perdido'];
  const selected=orderScope==='arquivados'?db.archivedOrders:db.orders.filter(order=>orderScope==='encerrados'?closed.includes(order.status):!closed.includes(order.status));
  const scope=select('Visualizar','scope',orderScope,[['ativos','Ativos'],['encerrados','Encerrados'],['arquivados','Arquivados']],
    `onchange="orderScope=this.value;filter='';renderContent()"`,'orders-scope');
  return head('Comercial','Pedidos','Vendas, locações e histórico.',btn(ic('plus')+' Novo pedido','editOrder()'))+
    panel('Pedidos',scope+toolbar('Buscar pedido, cliente ou produto',Object.entries(statuses))+
      table(['Pedido','Cliente','Itens','Retirada','Situação','Total',''],orderRows(selected.filter(order=>
        (!filter||order.status===filter)&&matches(order.number,C(order.client).name,C(order.client).phone,...order.items.map(item=>item.name))))));
}
function clientDetail(id){let c=C(id);modal(esc(c.name),`<div class="kv"><div><small>Telefone</small>${esc(c.phone)} ${clientWhatsApp(c.phone)}</div><div><small>E-mail</small>${esc(c.email||'—')}</div></div><p>${esc(c.notes||'Sem observações')}</p><h3>Histórico de pedidos</h3>${table(['Pedido','Situação','Total',''],[...db.orders,...db.archivedOrders].filter(o=>o.client===id).map(o=>`<tr><td>#${o.number||o.id}</td><td>${tag(o.status)}</td><td>${money(total(o))}</td><td>${btn('Abrir',orderAction(o.id),'ghost')}</td></tr>`))}`)}
let productDraft=null;
function editProduct(id,k,reactivating=false){let p=P(id)||{id:null,name:'',sku:'',cat:db.cats[0],type:k?'kit':'individual',mode:'locacao',rent:'',sale:'',stock:0,parts:[],active:true,published:true};productDraft=structuredClone(p);if(reactivating){productDraft.active=true;productDraft.published=true;}productForm()}

function stockModal(id){modal('Movimentar estoque',form('saveStock(event)',select('Item físico','product',id||'',db.products.filter(p=>p.type==='individual').map(p=>[p.id,p.name]))+field('Variação (+ entrada / − saída)','delta',1,'number','step="1" required')+area('Motivo','reason','Ajuste de inventário')))}
function canReduce(id,quantity){return availability(id,'0001-01-01T00:00','9999-12-31T23:59')>=quantity}
function blockModal(){modal('Bloquear item para manutenção',form('saveBlock(event)',select('Produto','product','',db.products.filter(p=>p.type==='individual').map(p=>[p.id,p.name]))+field('Quantidade','q',1,'number','min="1" step="1" required')+field('Início (opcional)','start','','datetime-local')+field('Fim (opcional)','end','','datetime-local')+area('Motivo','reason','Manutenção')))}

function editOrder(id) {
  const order=O(id);
  if (order&&!['orcamento','negociacao'].includes(order.status)) return toast('Pedido fechado. Use Reagendar no pedido para ajustar a locação antes da retirada.');
  draft=order?structuredClone(order):{id:null,client:db.clients[0]?.id||'novo',origin:'manual',status:'orcamento',
    event:'',start:'',end:'',items:[],discount:0,extra:0,signal:0,payments:[],history:[]};
  orderForm();
}
function captureDraft() {
  const fields=document.getElementById('orderForm');
  if (fields) Object.assign(draft,Object.fromEntries(new FormData(fields)));
}
function quoteMoney(value) {
  return value==='' || (Number.isFinite(Number(value)) && Number(value)>=0 && Number(value)<=1000000000 &&
    cents(value)/100===Number(value));
}
function showNewQuoteClient() {
  const form=document.getElementById('orderForm');
  document.getElementById('quote-new-client').hidden=form.elements.client.value!=='novo';
}
function quoteItemOptions() {
  const product=P(document.getElementById('addProduct').value);
  const mode=document.getElementById('addMode'), previous=mode.value;
  const options=quoteModes(product);
  mode.innerHTML=quoteModeOptions(options);
  if (options.includes(previous)) mode.value=previous;
  const price=product?.[mode.value==='venda'?'sale':'rent'];
  document.getElementById('addPrice').placeholder=price>0?money(price):'Informe o preço negociado';
}
const quoteModes=product=>product?(product.mode==='ambos'?['locacao','venda']:[product.mode]):[];
const quoteModeOptions=modes=>modes.map(mode=>'<option value="'+mode+'">'+(mode==='locacao'?'Locação':'Venda')+'</option>').join('');
function orderDateFields(d) {
  return field('Data da festa','event',d.event,'date')+
    field('Retirada','start',d.start,'datetime-local')+field('Devolução','end',d.end,'datetime-local');
}
function orderForm() {
  const d=draft;
  const clientOptions=db.clients.map(c=>[c.id,c.name]);
  const clientFields=select('Cliente','client',d.client,d.id?clientOptions:[...clientOptions,['novo','Cadastrar novo cliente']],
    d.id?'disabled':'onchange="showNewQuoteClient()"');
  const newClient=d.id?'':'<div id="quote-new-client" class="full" '+(d.client==='novo'?'':'hidden')+'><div class="formgrid">'+
    field('Nome do novo cliente','clientName',d.clientName,'text','maxlength="120"')+
    field('Telefone do novo cliente','clientPhone',d.clientPhone,'tel')+'</div></div>';
  const itemRows=d.items.map((i,j)=>'<tr><td>'+esc(i.name)+(i.parts.length?'': '<br><small>Composição a conferir</small>')+
    '</td><td>'+(i.mode==='venda'?'Venda':'Locação')+'</td><td>'+i.q+'</td><td>'+money(i.price)+
    '</td><td>'+money(i.q*cents(i.price)/100)+'</td><td>'+
    (P(i.id)?.type==='kit'?'<button type="button" class="ghost" onclick="customizeItem('+j+')">Personalizar</button>':'')+
    '<button type="button" class="ghost" onclick="editOrderItem('+j+')">Editar item</button>'+
    '<button type="button" class="ghost" onclick="removeItem('+j+')">Remover</button></td></tr>');
  const activeProducts=db.products.filter(p=>p.active);
  const products=activeProducts.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('');
  const modes=quoteModes(activeProducts[0]);
  const price=activeProducts[0]?.[modes[0]==='venda'?'sale':'rent'];
  modal(d.id?'Editar pedido #'+(d.number||d.id):'Novo orçamento / pedido',
    '<form id="orderForm" novalidate onsubmit="saveOrder(event)"><div class="formgrid">'+clientFields+newClient+
    select('Origem','origin',d.origin,d.id?[[d.origin,d.origin]]:[['manual','Manual'],['whatsapp','WhatsApp']],d.id?'disabled':'')+
    orderDateFields(d)+'<p class="sub full">As datas de retirada e devolução serão necessárias ao confirmar a locação.</p>'+
    '<details class="full"><summary>Ajustes de valor (opcional)</summary><p class="sub">Sinal é o valor combinado. Registre o que foi recebido em Pagamento após confirmar.</p><div class="formgrid">'+
    field('Sinal combinado (R$)','signal',d.signal,'number','min="0" step="0.01"')+
    field('Desconto (R$)','discount',d.discount,'number','min="0" step="0.01" oninput="updateOrderTotal()"')+
    field('Acréscimos (R$)','extra',d.extra,'number','min="0" step="0.01" oninput="updateOrderTotal()"')+
    '</div></details>'+area('Observações','notes',d.notes||'')+'</div><h3>Itens negociados</h3>'+
    table(['Produto','Modalidade','Qtd.','Preço unitário','Subtotal','Ações'],itemRows)+
    '<div class="formgrid" style="margin-top:15px">'+
    '<div><label for="addProduct">Adicionar produto ou kit</label><select id="addProduct" onchange="quoteItemOptions()">'+products+'</select></div>'+
    '<div><label for="addMode">Modalidade</label><select id="addMode" onchange="quoteItemOptions()">'+quoteModeOptions(modes)+'</select></div>'+
    '<div><label for="addQ">Quantidade</label><input id="addQ" type="number" value="1" min="1" max="100" step="1"></div>'+
    '<div><label for="addPrice">Preço negociado (opcional)</label><input id="addPrice" type="number" min="0" max="1000000" step="0.01" placeholder="'+esc(price>0?money(price):'Informe o preço negociado')+'"></div></div>'+
    '<button type="button" class="secondary" style="margin-top:10px" onclick="addItem()" '+(products?'':'disabled')+'>+ Adicionar item</button>'+
    '<div class="line"><span>Subtotal dos itens</span><b>'+money(d.items.reduce((sum,item)=>sum+item.q*cents(item.price),0)/100)+'</b></div>'+
    '<div class="line"><b>Total do orçamento</b><b id="draftTotal" aria-live="polite">'+money(total(d))+'</b></div>'+
    '<div class="actions"><button type="button" class="secondary" onclick="closeModal()">Cancelar</button><button>Salvar orçamento</button></div></form>');
}
function editOrderItem(index) {
  captureDraft();
  const item = draft.items[index];
  modal('Editar item do orçamento', `<p>${esc(item.name)}</p>` +
    form(`saveOrderItem(event,${index})`,
      field('Quantidade','quantity',item.q,'number','min="1" max="100" step="1" required') +
      field('Preço unitário negociado (R$)','price',item.price,'number','min="0" max="1000000" step="0.01" required'),
      'Aplicar alterações') + btn('Voltar ao orçamento','orderForm()','secondary'));
}
function saveOrderItem(event,index) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.target));
  const quantity = Number(values.quantity);
  const price = Number(values.price);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100 || values.price === '' ||
      !Number.isFinite(price) || price < 0 || price > 1000000 || Math.round(price * 100) / 100 !== price) {
    return toast('Confira a quantidade e o preço.');
  }
  const item = draft.items[index];
  item.parts = item.parts.map(part => ({id:part.id,q:part.q / item.q * quantity}));
  item.q = quantity;
  item.price = price;
  orderForm();
}
function updateOrderTotal() {
  captureDraft();
  document.getElementById('draftTotal').textContent=money(total(draft));
}
function addItem() {
  captureDraft();
  const product=P(document.getElementById('addProduct').value);
  const mode=document.getElementById('addMode').value;
  const quantity=Number(document.getElementById('addQ').value), input=document.getElementById('addPrice');
  if (!product||!['locacao','venda'].includes(mode)||![mode,'ambos'].includes(product.mode)) return toast('Selecione um produto e uma modalidade válida.');
  if (!Number.isInteger(quantity)||quantity<1||quantity>100) return toast('Informe entre 1 e 100 unidades por item.');
  if (draft.items.length>=50) return toast('O orçamento admite até 50 itens.');
  const catalogPrice=product[mode==='venda'?'sale':'rent'];
  if (input.validity.badInput||!input.checkValidity()||!quoteMoney(input.value)) return toast('Informe um preço unitário válido, com até duas casas decimais.');
  if (input.value===''&&!(catalogPrice>0)) return toast('Este produto está sem preço de catálogo. Informe o preço negociado.');
  const price=input.value===''?catalogPrice:Number(input.value);
  const components=product.type==='kit'?product.parts:[{id:product.id,q:1}];
  draft.items.push({id:product.id,name:product.name,mode,q:quantity,price,parts:components.map(x=>({id:x.id,q:x.q*quantity}))});
  orderForm();
  if (!components.length) toast('Kit adicionado. Confira a composição antes de confirmar.');
}
function customizeItem(j){captureDraft();let item=draft.items[j];modal('Personalizar composição',`<p class="muted">Ajuste a quantidade de cada componente por unidade do kit neste pedido. A composição padrão do kit não será alterada.</p>${form(`saveCustomItem(event,${j})`,db.products.filter(p=>p.type==='individual'&&(p.active||item.parts.some(x=>x.id===p.id))).map(p=>field(esc(p.name),'custom_'+p.id,(item.parts.find(x=>x.id===p.id)?.q||0)/item.q,'number','min="0" step="1" required')).join('')+field('Preço unitário negociado','customPrice',item.price,'number','min="0" max="1000000" step="0.01" required'),'Aplicar composição')}${btn('Voltar ao orçamento','orderForm()','secondary')}`)}
function saveCustomItem(e,j){e.preventDefault();let f=Object.fromEntries(new FormData(e.target)),a=db.products.filter(p=>p.type==='individual'&&num(f['custom_'+p.id])>0).map(p=>({id:p.id,q:num(f['custom_'+p.id])}));if(!a.length)return toast('Inclua pelo menos um componente.');draft.items[j].parts=a.map(x=>({...x,q:x.q*draft.items[j].q}));draft.items[j].price=num(f.customPrice);orderForm()}
function removeItem(i){captureDraft();draft.items.splice(i,1);orderForm()}

function orderSecondaryActions(o,edit){
  const id=o.id;
  const actions=orderArchiveAction(o)+
    (edit?btn('Copiar orçamento para WhatsApp',`copyOrder('${id}')`,'secondary')+btn('Marcar perdido',`statusChange('${id}','perdido')`,'ghost'):'')+
    (!o.archived&&['orcamento','negociacao','confirmado'].includes(o.status)?btn('Cancelar pedido',`statusChange('${id}','cancelado')`,'ghost'):'');
  if(o.archived)return actions;
  return actions?'<details><summary>Mais ações</summary><div class="actions">'+actions+'</div></details>':'';
}
function openOrder(id){let o=O(id),c=C(o.client),edit=!o.archived&&['orcamento','negociacao'].includes(o.status);modal('Pedido #'+(o.number||o.id),`<div class="actions">${o.archived?tag('Arquivado')+' ':''}${orderStatusTag(o)}<span class="sub">Origem: ${esc(o.origin)}</span></div><div class="kv" style="margin-top:12px"><div><small>Cliente</small><b>${esc(c.name)}</b></div><div><small>Telefone</small>${esc(c.phone)} ${clientWhatsApp(c.phone)}</div><div><small>Data da festa</small>${date(o.event)}</div><div><small>Retirada prevista</small>${date(o.start)} ${esc(o.start?.slice(11)||'')}</div><div><small>Devolução prevista</small>${date(o.end)} ${esc(o.end?.slice(11)||'')}</div></div><h3>Itens do pedido</h3>${table(['Item','Tipo','Qtd.','Preço unitário','Subtotal'],o.items.map(i=>`<tr><td>${esc(i.name)}${i.parts.length>1?`<br><span class="sub">${i.parts.map(p=>esc(P(p.id)?.name)+' × '+p.q).join(' · ')}</span>`:''}</td><td>${i.mode==='locacao'?'Locação':'Venda'}</td><td>${i.q}</td><td>${money(i.price)}</td><td>${money(i.q*cents(i.price)/100)}</td></tr>`))}<div class="kv" style="margin-top:12px"><div><small>Total</small><b>${money(total(o))}</b></div><div><small>Sinal acordado</small>${money(o.signal)}</div><div><small>Recebido</small>${money(paid(o))}</div><div><small>${edit?"Saldo após confirmação":"Saldo"}</small><b>${money(balance(o))}</b></div></div>${o.notes?`<p>${esc(o.notes)}</p>`:''}<div class="actions" style="justify-content:flex-start">${edit?btn('Editar orçamento',`editOrder('${id}')`,'secondary'):''}${!o.archived&&o.status==='orcamento'?btn('Iniciar negociação',`statusChange('${id}','negociacao')`):''}${edit?btn('Confirmar pedido',`statusChange('${id}','confirmado')`):''}${o.status==='confirmado'&&o.items.some(i=>i.mode==='locacao')?btn('Reagendar',`rescheduleModal('${id}')`,'secondary'):''}${o.status==='confirmado'&&o.items.some(i=>i.mode==='locacao')?btn('Registrar retirada',`statusChange('${id}','em_execucao')`):''}${o.status==='confirmado'&&!o.items.some(i=>i.mode==='locacao')?btn('Finalizar venda',`statusChange('${id}','finalizado')`):''}${o.status==='em_execucao'?btn('Conferir devolução',`returnModal('${id}')`):''}${['confirmado','em_execucao','finalizado'].includes(o.status)?btn('Pagamento',`paymentModal('${id}')`,'secondary'):''}</div>${orderSecondaryActions(o,edit)}<details><summary>Histórico de pagamentos</summary>${table(['Data','Tipo','Valor',''],o.payments.map(p=>`<tr><td>${date(p.day)}</td><td>${esc(p.kind==='estorno'?'Estorno':p.type)}</td><td>${money(p.kind==='estorno'?-p.value:p.value)}</td><td>${p.kind==='recebimento'&&refundable(o,p)>0?btn('Estornar',`refundModal('${id}','${p.id}')`,'ghost'):''}</td></tr>`))}</details><details><summary>Histórico da negociação</summary>${o.history.map(h=>`<div class="line"><span class="sub">${esc(h)}</span></div>`).join('')}</details>`)}




function orderMessage(o){return `Olá! Gostaria de combinar o orçamento #${o.number||o.id}.\nCliente: ${C(o.client).name}\n${o.items.map(i=>i.q+' × '+i.name+' ('+i.mode+') — '+money(i.q*i.price)).join('\n')}\nRetirada: ${date(o.start)}\nDevolução: ${date(o.end)}\nTotal: ${money(total(o))}`}async function copyOrder(id){try{await navigator.clipboard.writeText(orderMessage(O(id)));toast('Orçamento copiado para o WhatsApp')}catch{modal('Mensagem do orçamento',`<textarea readonly style="min-height:180px">${esc(orderMessage(O(id)))}</textarea><p class="sub">Selecione e copie a mensagem.</p>`)}}
