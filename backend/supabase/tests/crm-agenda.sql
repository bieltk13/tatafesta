BEGIN;
SET LOCAL lock_timeout='3s';
DO $qa$
DECLARE
 titular uuid; produto uuid; pedido uuid; reserva uuid; cliente uuid;
 inicio timestamptz:=now()+interval '1 hour'; fim timestamptz:=now()+interval '1 day';
 telefone text:='+5500000000239'; dados jsonb; bloqueado boolean;
BEGIN
 SELECT id INTO titular FROM public.perfis WHERE ativo AND papel='proprietario' LIMIT 1;
 IF titular IS NULL THEN
   titular:=gen_random_uuid();
   INSERT INTO auth.users(id,email) VALUES(titular,'crm-qa@example.invalid');
   INSERT INTO public.perfis(id,nome,papel) VALUES(titular,'QA','proprietario');
 END IF;
 PERFORM set_config('request.jwt.claim.sub',titular::text,true);
 IF EXISTS(SELECT 1 FROM public.clientes WHERE clientes.telefone='+5500000000239') THEN
   RAISE EXCEPTION 'Telefone fictício já usado';
 END IF;
 produto:=(public.operacao_admin('salvar_produto',jsonb_build_object(
   'sku','QA-CRM-'||gen_random_uuid(),'nome','Homologação CRM','tipo','individual','modalidade','locacao',
   'preco_locacao',50,'ativo',true,'publicado',false),gen_random_uuid())->>'id')::uuid;
 PERFORM public.operacao_admin('movimentar_estoque',jsonb_build_object(
   'produto_id',produto,'delta',4,'motivo','Estoque fictício restrito à transação'),gen_random_uuid());
 dados:=jsonb_build_object('nome','Homologação CRM','telefone',telefone,'origem','manual','desconto',1.01,
   'acrescimo',4.02,'sinal',25,'itens',jsonb_build_array(jsonb_build_object(
     'produto_id',produto,'quantidade',2,'modalidade','locacao','preco_unitario',50.55)));
 pedido:=(public.operacao_admin('salvar_orcamento',dados,gen_random_uuid())->>'id')::uuid;
 SELECT cliente_id INTO STRICT cliente FROM public.pedidos WHERE id=pedido AND status='orcamento';
 IF privado.total(pedido)<>104.11 OR EXISTS(SELECT 1 FROM public.pedidos WHERE id=pedido AND retirada_prevista IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.reservas r JOIN public.pedido_componentes c ON c.id=r.pedido_componente_id WHERE c.produto_id=produto)
   THEN RAISE EXCEPTION 'Orçamento incompleto comprometeu estoque ou calculou o total errado'; END IF;
 PERFORM public.operacao_admin('negociar',jsonb_build_object('pedido_id',pedido),gen_random_uuid());
 dados:=dados||jsonb_build_object('pedido_id',pedido,'sinal',200);
 bloqueado:=false;
 BEGIN
   PERFORM public.operacao_admin('salvar_orcamento',dados,gen_random_uuid());
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM NOT LIKE '%sinal excede%' THEN RAISE; END IF;
   bloqueado:=true;
 END;
 IF NOT bloqueado THEN RAISE EXCEPTION 'Sinal inválido aceito'; END IF;
 dados:=dados||jsonb_build_object('sinal',25,'desconto',4.02,'acrescimo',1.02);
 PERFORM public.operacao_admin('salvar_orcamento',dados,gen_random_uuid());
 IF (SELECT count(*) FROM public.pedidos WHERE cliente_id=cliente)<>1 OR privado.total(pedido)<>98.10
   THEN RAISE EXCEPTION 'Revisão duplicou o pedido ou perdeu os valores'; END IF;
 bloqueado:=false;
 BEGIN
   PERFORM public.operacao_admin('confirmar',jsonb_build_object('pedido_id',pedido),gen_random_uuid());
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM NOT LIKE '%Período inválido%' THEN RAISE; END IF;
   bloqueado:=true;
 END;
 IF NOT bloqueado THEN RAISE EXCEPTION 'Locação confirmada sem datas'; END IF;
 PERFORM public.operacao_admin('confirmar',jsonb_build_object('pedido_id',pedido,'retirada',inicio,'devolucao',fim),gen_random_uuid());
 SELECT r.id INTO STRICT reserva FROM public.reservas r JOIN public.pedido_componentes c ON c.id=r.pedido_componente_id
   WHERE c.produto_id=produto AND r.status='reservada' AND r.quantidade=2;
 IF privado.disponivel(produto,inicio,fim)<>2 THEN RAISE EXCEPTION 'Confirmação não comprometeu as duas unidades'; END IF;
 PERFORM public.operacao_admin('retirar',jsonb_build_object('pedido_id',pedido),gen_random_uuid());
 IF NOT EXISTS(SELECT 1 FROM public.reservas WHERE id=reserva AND retirada_real IS NOT NULL AND status='retirada')
   THEN RAISE EXCEPTION 'Retirada efetiva ausente'; END IF;
 PERFORM public.operacao_admin('pagamento',jsonb_build_object('pedido_id',pedido,'natureza','recebimento','forma','pix','finalidade','sinal','valor',25),gen_random_uuid());
 -- Simula atraso dentro da transação. O item continua fora do estoque.
 UPDATE public.reservas SET inicio=now()-interval '2 days',fim=now()-interval '1 day' WHERE id=reserva;
 UPDATE public.pedidos SET retirada_prevista=now()-interval '2 days',devolucao_prevista=now()-interval '1 day' WHERE id=pedido;
 IF privado.disponivel(produto,inicio,fim)<>2 OR (SELECT status FROM public.pedidos WHERE id=pedido)<>'em_execucao'
   THEN RAISE EXCEPTION 'A data prevista liberou estoque ou encerrou a locação'; END IF;
 PERFORM public.operacao_admin('devolver',jsonb_build_object('reserva_id',reserva,'quantidade',1,'condicao','ok'),gen_random_uuid());
 IF privado.disponivel(produto,inicio,fim)<>3 OR (SELECT status FROM public.pedidos WHERE id=pedido)<>'em_execucao'
   THEN RAISE EXCEPTION 'Devolução parcial liberou a quantidade errada'; END IF;
 PERFORM public.operacao_admin('devolver',jsonb_build_object('reserva_id',reserva,'quantidade',1,'condicao','ok'),gen_random_uuid());
 IF privado.disponivel(produto,inicio,fim)<>4 OR NOT EXISTS(SELECT 1 FROM public.v_financeiro_operacional
   WHERE pedido_id=pedido AND status='finalizado' AND a_receber=73.10 AND recebido_liquido=25)
   THEN RAISE EXCEPTION 'Encerramento não liberou estoque ou ocultou o saldo'; END IF;
END $qa$;
SELECT 'Orçamento, negociação, confirmação, estoque, retirada, atraso, devoluções e saldo' AS aprovado;
ROLLBACK;
