ALTER TABLE public.pedidos ADD COLUMN ordem_crm numeric;

DO $patch$
DECLARE
 def text:=pg_get_functiondef('public.operacao_admin(text,jsonb,uuid)'::regprocedure);
 marker text:=$old$ PERFORM privado.auditar(u,'operacao',$old$;
BEGIN
 IF position(marker in def)=0 OR position($old$ WHEN 'mover_etapa_crm' THEN$old$ in def)=0 THEN
  RAISE EXCEPTION 'Versão inesperada do CRM';
 END IF;
 def:=replace(def,$old$ WHEN 'mover_etapa_crm' THEN$old$,$new$ WHEN 'ordenar_crm' THEN
  SELECT * INTO p FROM public.pedidos WHERE id=pid;
  IF NOT FOUND OR (CASE WHEN p.aguardando_pagamento THEN 'aguardando_pagamento' ELSE p.status END)
       IS DISTINCT FROM p_dados->>'etapa_anterior' THEN
    RAISE EXCEPTION 'O pedido mudou. Atualize o CRM e tente novamente';
  END IF;
  INSERT INTO public.historico_pedidos(pedido_id,autor_id,descricao)
    VALUES(pid,u,'Posição atualizada no Kanban');
  rid:=pid;
 WHEN 'mover_etapa_crm' THEN$new$);
 def:=replace(def,marker,$new$ IF p_dados ? 'ordem_crm' AND p_acao IN ('ordenar_crm','mover_etapa_crm','confirmar','finalizar_venda','perder') THEN
  IF p_dados->'ordem_crm'<>'null'::jsonb AND (jsonb_typeof(p_dados->'ordem_crm')<>'number'
        OR abs((p_dados->>'ordem_crm')::numeric)>1000000000000) THEN
    RAISE EXCEPTION 'Posição inválida no Kanban';
  END IF;
  UPDATE public.pedidos SET ordem_crm=(p_dados->>'ordem_crm')::numeric WHERE id=rid;
 END IF;
 $new$||marker);
 EXECUTE def;
END $patch$;
