ALTER TABLE public.pedidos ADD COLUMN arquivado_em timestamptz;

DO $patch$
DECLARE
 def text:=pg_get_functiondef('public.operacao_admin(text,jsonb,uuid)'::regprocedure);
 marker text:=$old$ CASE p_acao$old$;
 branch text:=$old$ WHEN 'salvar_produto' THEN$old$;
BEGIN
 IF position(marker in def)=0 OR position(branch in def)=0 THEN
   RAISE EXCEPTION 'Versão inesperada da operação administrativa';
 END IF;
 def:=replace(def,marker,$new$ IF p_acao <> 'restaurar_pedido' AND
   (EXISTS(SELECT 1 FROM public.pedidos WHERE id=pid AND arquivado_em IS NOT NULL)
    OR (p_acao='devolver' AND EXISTS(
      SELECT 1 FROM public.reservas r JOIN public.pedido_componentes c ON c.id=r.pedido_componente_id
      JOIN public.pedido_itens i ON i.id=c.pedido_item_id JOIN public.pedidos a ON a.id=i.pedido_id
      WHERE r.id=(p_dados->>'reserva_id')::uuid AND a.arquivado_em IS NOT NULL))) THEN
   RAISE EXCEPTION 'Restaure o pedido arquivado antes de alterá-lo';
 END IF;
$new$||marker);
 def:=replace(def,branch,$new$ WHEN 'arquivar_pedido' THEN
  SELECT * INTO p FROM public.pedidos WHERE id=pid;
  IF NOT FOUND OR p.status NOT IN ('orcamento','negociacao','cancelado','perdido') OR p.arquivado_em IS NOT NULL
    OR EXISTS(SELECT 1 FROM public.pagamentos WHERE pedido_id=pid)
    OR EXISTS(SELECT 1 FROM public.pedido_itens i JOIN public.pedido_componentes c ON c.pedido_item_id=i.id
      WHERE i.pedido_id=pid AND (
        EXISTS(SELECT 1 FROM public.reservas r WHERE r.pedido_componente_id=c.id AND r.status IN ('reservada','retirada'))
        OR EXISTS(SELECT 1 FROM public.movimentacoes_estoque m WHERE m.pedido_componente_id=c.id))) THEN
    RAISE EXCEPTION 'Este pedido tem operação ou pagamento vinculado. Use o cancelamento ou siga até o encerramento';
  END IF;
  UPDATE public.pedidos SET arquivado_em=now() WHERE id=pid;
  INSERT INTO public.historico_pedidos(pedido_id,autor_id,descricao) VALUES(pid,u,'Pedido arquivado');
  rid:=pid;
 WHEN 'restaurar_pedido' THEN
  UPDATE public.pedidos SET arquivado_em=NULL WHERE id=pid AND arquivado_em IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido arquivado não encontrado'; END IF;
  INSERT INTO public.historico_pedidos(pedido_id,autor_id,descricao) VALUES(pid,u,'Pedido restaurado');
  rid:=pid;
$new$||branch);
 EXECUTE def;
END $patch$;
