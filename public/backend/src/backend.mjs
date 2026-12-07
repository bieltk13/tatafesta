// Adaptador para o futuro painel (recebe um cliente @supabase/supabase-js v2).
// Nunca passe a service_role aqui. Use a chave pública/publishable.
export function criarBackend(supabase) {
  const unwrap = ({data,error}) => { if (error) throw new Error(error.message || 'Falha na operação'); return data; };
  const rpc = async (nome,args={}) => unwrap(await supabase.rpc(nome,args));
  const uuid = () => globalThis.crypto.randomUUID();
  const operacao = (acao,dados,chave=uuid()) => rpc('operacao_admin',{p_acao:acao,p_dados:dados,p_chave:chave});
  const logout = () => supabase.auth.signOut({scope:'local'});
  const login = async (email,password) => {
    const data = unwrap(await supabase.auth.signInWithPassword({email,password}));
    try { const ok = await rpc('equipe_ativa'); if (!ok) throw new Error('Acesso administrativo não autorizado'); return data.user; }
    catch (e) { await logout(); throw e; }
  };
  const tabelas = new Set(['perfis','configuracoes','categorias','produtos','produto_imagens','kit_componentes','clientes','pedidos','pedido_itens','pedido_componentes','historico_pedidos','movimentacoes_estoque','reservas','devolucoes','indisponibilidades','pagamentos','auditoria','v_estoque_fisico','v_financeiro_operacional']);
  const listar = async (tabela,{offset=0,limite=100}={}) => {
    if (!tabelas.has(tabela) || !Number.isInteger(offset) || offset<0 || !Number.isInteger(limite) || limite<1 || limite>200) throw new Error('Consulta inválida');
    return unwrap(await supabase.from(tabela).select('*').range(offset,offset+limite-1));
  };
  const solicitarOrcamento = async (dados,captcha) => {
    const response = await supabase.functions.invoke('orcamento',{body:{dados,captcha},timeout:20_000});
    if(response.error){let detail;try{detail=await response.error.context?.json()}catch{}throw Error(detail?.erro||response.error.message||'Falha ao registrar orçamento');}
    const res=unwrap(response);
    if (!res.whatsapp || !/^\+[1-9]\d{7,14}$/.test(res.whatsapp)) return {...res,whatsappUrl:null};
    const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
    const date = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'});
    const dateTime = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
    const linhas = res.itens.map(item =>
      `${item.quantidade}× ${item.nome} (${item.modalidade === 'locacao' ? 'locação' : 'venda'}) · ${money.format(item.preco)} por unidade · ${money.format(item.quantidade * item.preco)} no item`);
    const mensagem = [
      `Olá! Gostaria de negociar o orçamento #${res.numero}.`,
      `Nome: ${dados.nome}`,
      `Telefone: ${dados.telefone}`,
      ...linhas,
      `Data do evento: ${dados.evento_em ? date.format(new Date(dados.evento_em)) : 'não informada'}`,
      ...(dados.retirada ? [`Retirada: ${dateTime.format(new Date(dados.retirada))}`] : []),
      ...(dados.devolucao ? [`Devolução: ${dateTime.format(new Date(dados.devolucao))}`] : []),
      `Total estimado: ${money.format(res.total)}`
    ].join('\n');
    return {...res,whatsappUrl:`https://wa.me/${res.whatsapp.slice(1)}?text=${encodeURIComponent(mensagem)}`};
  };
  const bucket = () => supabase.storage.from('produto-fotos');
  const enviarFoto = async (produtoId,arquivo,alt='',ordem=0) => {
    const extensoes={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
    if (!extensoes[arquivo.type] || arquivo.size>5*1024*1024 || arquivo.size<1 || !/^[0-9a-f-]{36}$/.test(produtoId)) throw new Error('Imagem inválida: JPEG, PNG ou WebP até 5 MB');
    const caminho=`${produtoId}/${uuid()}.${extensoes[arquivo.type]}`;
    unwrap(await bucket().upload(caminho,arquivo,{contentType:arquivo.type,upsert:false}));
    try { return {...await operacao('registrar_imagem',{produto_id:produtoId,caminho,alt,ordem}),caminho}; }
    catch(e) { /* Não apaga automaticamente: a RPC pode ter sido concluída mesmo com falha de rede. */ throw new Error(`Verifique o cadastro da foto antes de limpar ${caminho}: ${e.message}`); }
  };
  const removerFoto = async (id,caminho) => { await operacao('remover_imagem',{id}); unwrap(await bucket().remove([caminho])); };
  return {login,logout,sessao:()=>supabase.auth.getSession(),listar,operacao, catalogo:()=>rpc('catalogo_publico'),disponibilidade:(id,inicio,fim)=>rpc('consultar_disponibilidade',{p_produto:id,p_inicio:inicio,p_fim:fim}),alertasEstoque:()=>rpc('alertas_estoque'),solicitarOrcamento,enviarFoto,removerFoto,urlFoto:(path)=>bucket().getPublicUrl(path).data.publicUrl, novaChave:uuid};
}
