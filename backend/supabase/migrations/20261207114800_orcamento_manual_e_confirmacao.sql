DO $patch$
DECLARE
  def text:=pg_get_functiondef('privado.itens(uuid,jsonb,boolean)'::regprocedure);
  valid_period text:=$old$  PERFORM privado.periodo(retirada_prevista,devolucao_prevista) FROM public.pedidos WHERE id=p_id;$old$;
  kit_check text:=$old$   IF jsonb_typeof(custom) IS DISTINCT FROM 'array' OR jsonb_array_length(custom) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Kit sem composição válida'; END IF;$old$;
BEGIN
  IF position(valid_period in def)=0 OR position(kit_check in def)=0 THEN
    RAISE EXCEPTION 'Versão inesperada da montagem do orçamento';
  END IF;
  -- Orçamentos administrativos podem aguardar datas ou composição. A confirmação
  -- continua exigindo período válido, estoque e composição conferida.
  def:=replace(def,valid_period,rtrim(valid_period,';')||$sql$
    AND (p_publico OR retirada_prevista IS NOT NULL OR devolucao_prevista IS NOT NULL);$sql$);
  def:=replace(def,kit_check,$sql$   IF NOT p_publico AND custom IS NULL THEN CONTINUE; END IF;
$sql$||kit_check);
  EXECUTE def;
END $patch$;

DO $patch$
DECLARE
  def text:=pg_get_functiondef('public.operacao_admin(text,jsonb,uuid)'::regprocedure);
  action text:=$old$ WHEN 'confirmar' THEN PERFORM privado.confirmar(pid,u); rid:=pid;$old$;
BEGIN
  IF position(action in def)=0 THEN RAISE EXCEPTION 'Versão inesperada da confirmação administrativa'; END IF;
  EXECUTE replace(def,action,$sql$ WHEN 'confirmar' THEN
  IF p_dados ? 'retirada' OR p_dados ? 'devolucao' THEN
   a:=(p_dados->>'retirada')::timestamptz;
   b:=(p_dados->>'devolucao')::timestamptz;
   PERFORM privado.periodo(a,b);
   UPDATE public.pedidos SET retirada_prevista=a,devolucao_prevista=b
    WHERE id=pid AND status IN ('orcamento','negociacao')
    AND EXISTS(SELECT 1 FROM public.pedido_itens WHERE pedido_id=pid AND modalidade='locacao');
   IF NOT FOUND THEN RAISE EXCEPTION 'Somente uma locação em orçamento pode receber novas datas na confirmação'; END IF;
  END IF;
  PERFORM privado.confirmar(pid,u); rid:=pid;$sql$);
END $patch$;

DO $patch$
DECLARE
  def text:=pg_get_functiondef('privado.retirar(uuid,uuid)'::regprocedure);
BEGIN
  EXECUTE replace(def,'Período encerrado; cancele e refaça a reserva',
    'O período previsto terminou. Use Reagendar no pedido antes de registrar a retirada.');
END $patch$;
