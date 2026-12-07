BEGIN;
SET LOCAL lock_timeout='4s';
DO $qa$
DECLARE
  member_id uuid; product_id uuid; order_id uuid; reserve_id uuid;
  starts timestamptz:=now()+interval '2 hours'; ends timestamptz:=now()+interval '1 day';
  payload jsonb; rejected boolean;
BEGIN
  IF has_function_privilege('anon','public.operacao_admin(text,jsonb,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Operação administrativa exposta sem login';
  END IF;
  SELECT id INTO member_id FROM public.perfis WHERE ativo AND papel='proprietario' LIMIT 1;
  IF member_id IS NULL THEN
    member_id:=gen_random_uuid();
    INSERT INTO auth.users(id,email) VALUES(member_id,'kanban-qa@example.invalid');
    INSERT INTO public.perfis(id,nome,papel) VALUES(member_id,'QA','proprietario');
  END IF;
  IF EXISTS(SELECT 1 FROM public.clientes WHERE telefone='+5500000000253') THEN RAISE EXCEPTION 'Telefone de QA em uso'; END IF;
  PERFORM set_config('request.jwt.claim.sub',member_id::text,true);
  product_id:=(public.operacao_admin('salvar_produto',jsonb_build_object('sku','QA-KANBAN-'||gen_random_uuid(),
    'nome','Kanban QA','tipo','individual','modalidade','locacao','preco_locacao',50,'ativo',true,'publicado',false),
    gen_random_uuid())->>'id')::uuid;
  PERFORM public.operacao_admin('movimentar_estoque',jsonb_build_object(
    'produto_id',product_id,'delta',2,'motivo','Estoque isolado da homologação'),gen_random_uuid());
  order_id:=(public.operacao_admin('salvar_orcamento',jsonb_build_object('nome','Kanban QA','telefone','+5500000000253',
    'retirada',starts,'devolucao',ends,'sinal',20,
    'itens',jsonb_build_array(jsonb_build_object('produto_id',product_id,'modalidade','locacao','quantidade',2))),
    gen_random_uuid())->>'id')::uuid;
  payload:=jsonb_build_object('pedido_id',order_id);
  rejected:=false;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  BEGIN
    PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"orcamento","etapa":"negociacao"}',gen_random_uuid());
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Usuário sem perfil moveu o cartão'; END IF;
  PERFORM set_config('request.jwt.claim.sub',member_id::text,true);
  PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"orcamento","etapa":"negociacao"}',gen_random_uuid());
  PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"negociacao","etapa":"aguardando_pagamento"}',gen_random_uuid());
  IF NOT EXISTS(SELECT 1 FROM public.pedidos WHERE id=order_id AND status='negociacao' AND aguardando_pagamento)
     OR NOT EXISTS(SELECT 1 FROM public.v_financeiro_operacional WHERE pedido_id=order_id AND a_receber=0 AND recebido_liquido=0)
     OR privado.disponivel(product_id,starts,ends)<>2
     THEN RAISE EXCEPTION 'Etapa de pagamento gerou cobrança, reserva ou estado inconsistente'; END IF;
  rejected:=false;
  BEGIN
    PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"negociacao","etapa":"orcamento"}',gen_random_uuid());
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A etapa já mudou%' THEN RAISE; END IF;
    rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Movimento com estado desatualizado foi aceito'; END IF;
  PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"aguardando_pagamento","etapa":"orcamento"}',gen_random_uuid());
  PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"orcamento","etapa":"aguardando_pagamento"}',gen_random_uuid());
  rejected:=false;
  BEGIN
    PERFORM public.operacao_admin('mover_etapa_crm',payload||'{"etapa_anterior":"aguardando_pagamento","etapa":"confirmado"}',gen_random_uuid());
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM<>'Etapa comercial inválida' THEN RAISE; END IF;
    rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Etapa comercial contornou confirmação'; END IF;
  PERFORM public.operacao_admin('confirmar',payload,gen_random_uuid());
  IF privado.disponivel(product_id,starts,ends)<>0 OR NOT EXISTS(
    SELECT 1 FROM public.pedidos WHERE id=order_id AND status='confirmado' AND NOT aguardando_pagamento)
    THEN RAISE EXCEPTION 'Confirmação não reservou as unidades ou preservou a etapa comercial'; END IF;
  PERFORM public.operacao_admin('retirar',payload,gen_random_uuid());
  SELECT r.id INTO STRICT reserve_id FROM public.reservas r JOIN public.pedido_componentes c ON c.id=r.pedido_componente_id
    WHERE c.produto_id=product_id AND r.status='retirada' AND r.retirada_real IS NOT NULL;
  PERFORM public.operacao_admin('devolver',jsonb_build_object('reserva_id',reserve_id,'quantidade',1,'condicao','ok'),gen_random_uuid());
  IF (SELECT status FROM public.pedidos WHERE id=order_id)<>'em_execucao' OR privado.disponivel(product_id,starts,ends)<>1
    THEN RAISE EXCEPTION 'Devolução parcial encerrou a locação'; END IF;
  PERFORM public.operacao_admin('devolver',jsonb_build_object('reserva_id',reserve_id,'quantidade',1,'condicao','ok'),gen_random_uuid());
  IF NOT EXISTS(SELECT 1 FROM public.v_financeiro_operacional WHERE pedido_id=order_id AND status='finalizado' AND a_receber=100)
    OR privado.disponivel(product_id,starts,ends)<>2 THEN RAISE EXCEPTION 'Encerramento não manteve o saldo ou liberou o estoque'; END IF;
END $qa$;
SELECT 'Permissões, etapas persistidas, guarda contra movimento desatualizado, estoque, retirada, devoluções e financeiro' AS aprovado;
ROLLBACK;
