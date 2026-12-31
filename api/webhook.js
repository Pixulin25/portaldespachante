/**
 * ============================================================
 *  Portal Despachante — Webhook Mercado Pago
 *  Recebe notificações de pagamento e credita saldo automaticamente.
 *  Recarga de R$ 50 aprovada entre 31/12/2026 e 31/01/2027 ganha
 *  R$ 15 de bónus de Ano Novo (usa R$ 65)
 *  (ver api/_bonus.js). Idempotente por mp_payment_id: a transação é
 *  registada primeiro como "processando" (reivindicação) e só depois o
 *  saldo é creditado e a transação marcada "aprovado"; notificações
 *  repetidas do mesmo pagamento não creditam outra vez.
 * ============================================================
 */
import { calcularCreditoRecarga } from "./_bonus.js";

const SUPABASE_URL = "https://ofutxldgzocvfjcjemlk.supabase.co";

function sbHeaders(key, extra = {}) {
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

async function sbJson(resp, contexto) {
  const texto = await resp.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* mantém null */ }
  if (!resp.ok) {
    const erro = new Error(`${contexto}: HTTP ${resp.status} ${texto.slice(0, 200)}`);
    erro.status = resp.status;
    throw erro;
  }
  return dados;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(200).json({ ok: true });

  try {
    const body = req.body || {};
    const paymentId = body.data?.id || body.id;
    if (!paymentId) return res.status(200).json({ ok: true, msg: "sem payment id" });

    const MP_TOKEN = process.env.MP_ACCESS_TOKEN;
    const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;
    if (!MP_TOKEN || !SUPABASE_KEY) throw new Error("Configuração do servidor em falta");

    // Detalhes do pagamento vêm sempre do Mercado Pago, nunca do corpo do webhook.
    const pagResp = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${MP_TOKEN}` },
    });
    const pagamento = await sbJson(pagResp, "Mercado Pago");

    if (pagamento.status !== "approved") {
      return res.status(200).json({ ok: true, status: pagamento.status });
    }
    if (pagamento.currency_id && pagamento.currency_id !== "BRL") {
      return res.status(200).json({ ok: true, msg: "moeda não suportada" });
    }

    const user_id = pagamento.external_reference;
    if (!user_id || user_id === "sem_user") {
      return res.status(200).json({ ok: true, msg: "sem user_id" });
    }

    const credito = calcularCreditoRecarga(
      pagamento.transaction_amount,
      pagamento.date_approved || new Date()
    );

    // Já processado? (idempotência)
    const checkResp = await fetch(
      `${SUPABASE_URL}/rest/v1/transacoes?mp_payment_id=eq.${encodeURIComponent(paymentId)}&select=id,status`,
      { headers: sbHeaders(SUPABASE_KEY) }
    );
    const existentes = await sbJson(checkResp, "Verificar transação");
    if (Array.isArray(existentes) && existentes.length > 0) {
      return res.status(200).json({ ok: true, msg: "já processado", status: existentes[0].status });
    }

    // Reivindicar o pagamento registando a transação antes de creditar.
    // valor = pago (receita), creditos = saldo creditado (com bónus).
    let transacao;
    try {
      const insResp = await fetch(`${SUPABASE_URL}/rest/v1/transacoes`, {
        method: "POST",
        headers: sbHeaders(SUPABASE_KEY, {
          "Content-Type": "application/json",
          Prefer: "return=representation",
        }),
        body: JSON.stringify({
          user_id,
          tipo: "recarga",
          creditos: credito.total,
          valor: credito.valor,
          status: "processando",
          mp_payment_id: String(paymentId),
        }),
      });
      const inseridas = await sbJson(insResp, "Registar transação");
      transacao = Array.isArray(inseridas) ? inseridas[0] : inseridas;
    } catch (erro) {
      // Índice único em mp_payment_id: outra notificação ganhou a corrida.
      if (erro.status === 409) {
        return res.status(200).json({ ok: true, msg: "já processado" });
      }
      throw erro;
    }

    // Creditar com concorrência otimista: só atualiza se o saldo ainda for
    // o lido, para não apagar débitos/créditos simultâneos. Tenta de novo
    // com saldo fresco se outra operação mexeu no meio.
    let novoSaldo = null;
    for (let tentativa = 0; tentativa < 5 && novoSaldo === null; tentativa++) {
      const perfilResp = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user_id)}&select=creditos`,
        { headers: sbHeaders(SUPABASE_KEY) }
      );
      const perfis = await sbJson(perfilResp, "Ler perfil");
      if (!Array.isArray(perfis) || perfis.length === 0) {
        throw new Error("Perfil não encontrado para creditar recarga");
      }
      const saldoAtual = Number(perfis[0].creditos || 0);
      const alvo = Math.round((saldoAtual + credito.total) * 100) / 100;
      const updResp = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user_id)}&creditos=eq.${saldoAtual}`,
        {
          method: "PATCH",
          headers: sbHeaders(SUPABASE_KEY, {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          }),
          body: JSON.stringify({ creditos: alvo }),
        }
      );
      const atualizados = await sbJson(updResp, "Creditar saldo");
      if (Array.isArray(atualizados) && atualizados.length > 0) novoSaldo = alvo;
    }
    if (novoSaldo === null) throw new Error("Não foi possível creditar o saldo (concorrência)");

    // Marcar aprovado. Se isto falhar, o saldo já está creditado e a
    // reivindicação impede crédito duplicado; apenas registamos o erro.
    try {
      const filtro = transacao?.id
        ? `id=eq.${encodeURIComponent(transacao.id)}`
        : `mp_payment_id=eq.${encodeURIComponent(paymentId)}`;
      const fimResp = await fetch(`${SUPABASE_URL}/rest/v1/transacoes?${filtro}`, {
        method: "PATCH",
        headers: sbHeaders(SUPABASE_KEY, {
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        }),
        body: JSON.stringify({ status: "aprovado" }),
      });
      await sbJson(fimResp, "Concluir transação");
    } catch (erro) {
      console.error("[Webhook] saldo creditado mas transação não marcada aprovada:", erro.message);
    }

    return res.status(200).json({
      ok: true,
      novoSaldo,
      valor: credito.valor,
      bonus: credito.bonus,
      creditado: credito.total,
    });
  } catch (erro) {
    console.error("[Webhook Error]", erro.message);
    // 500 faz o Mercado Pago tentar de novo; a reivindicação por
    // mp_payment_id impede crédito duplicado na repetição.
    return res.status(500).json({ ok: false, erro: erro.message });
  }
}
