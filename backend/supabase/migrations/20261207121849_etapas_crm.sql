ALTER TABLE public.pedidos
  ADD COLUMN aguardando_pagamento boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT pedidos_aguardando_pagamento_em_negociacao
    CHECK (NOT aguardando_pagamento OR status='negociacao');

-- A etapa comercial é separada de recebimento, estoque e agenda.
DO $patch$
DECLARE
  def text:=pg_get_functiondef('privado.status(uuid,text,uuid,text)'::regprocedure);
  update_status text:=$old$UPDATE public.pedidos SET status=p_novo WHERE id=p_id;$old$;
BEGIN
  IF position(update_status in def)=0 THEN RAISE EXCEPTION 'Versão inesperada das etapas do pedido'; END IF;
  EXECUTE replace(def,update_status,$sql$UPDATE public.pedidos SET status=p_novo,
    aguardando_pagamento=(p_novo='negociacao' AND aguardando_pagamento) WHERE id=p_id;$sql$);
END $patch$;

DO $patch$
DECLARE
  def text:=pg_get_functiondef('public.operacao_admin(text,jsonb,uuid)'::regprocedure);
  next_branch text:=$old$ WHEN 'perder' THEN$old$;
BEGIN
  IF position(next_branch in def)=0 THEN RAISE EXCEPTION 'Versão inesperada das operações administrativas'; END IF;
  EXECUTE replace(def,next_branch,$sql$ WHEN 'mover_etapa_crm' THEN
  SELECT * INTO p FROM public.pedidos WHERE id=pid;
  IF NOT FOUND OR p.status NOT IN ('orcamento','negociacao') THEN
    RAISE EXCEPTION 'Somente orçamentos em aberto podem mudar de etapa comercial';
  END IF;
  IF (CASE WHEN p.aguardando_pagamento THEN 'aguardando_pagamento' ELSE p.status END)
      IS DISTINCT FROM p_dados->>'etapa_anterior' THEN
    RAISE EXCEPTION 'A etapa já mudou. Atualize o CRM antes de mover o cartão';
  END IF;
  s:=p_dados->>'etapa';
  CASE s
    WHEN 'orcamento' THEN PERFORM privado.status(pid,'orcamento',u,'Orçamento retornou aos novos');
    WHEN 'negociacao' THEN PERFORM privado.status(pid,'negociacao',u,'Orçamento movido para negociação');
    WHEN 'aguardando_pagamento' THEN PERFORM privado.status(pid,'negociacao',u,'Orçamento aguardando pagamento');
    ELSE RAISE EXCEPTION 'Etapa comercial inválida';
  END CASE;
  UPDATE public.pedidos SET aguardando_pagamento=(s='aguardando_pagamento') WHERE id=pid;
  rid:=pid;
$sql$||next_branch);
END $patch$;
