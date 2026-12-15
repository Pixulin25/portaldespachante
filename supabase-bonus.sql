-- Portal Despachante: idempotência forte do webhook Mercado Pago.
-- Aplicar no SQL Editor do Supabase. Garante que o mesmo pagamento
-- nunca gera duas transações (o webhook trata o conflito 409 como
-- "já processado"). Antes de aplicar, confirmar que não há duplicados:
--   select mp_payment_id, count(*) from public.transacoes
--   where mp_payment_id is not null group by 1 having count(*) > 1;
create unique index if not exists transacoes_mp_payment_id_unique
  on public.transacoes (mp_payment_id)
  where mp_payment_id is not null;
