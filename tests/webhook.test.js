import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/webhook.js";

process.env.MP_ACCESS_TOKEN = "test-mp";
process.env.SUPABASE_SERVICE_KEY = "test-sb";

const jsonResp = (dados, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (dados === null ? "" : JSON.stringify(dados)),
});

function mockRes() {
  return {
    statusCode: null, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

// Simula Mercado Pago + Supabase em memória.
function instalarFetch({ pagamento, transacoes = [], saldo = 40, conflitoSaldo = false }) {
  const estado = { transacoes: [...transacoes], saldo, patchesPerfil: [] };
  let primeiraLeitura = true;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const metodo = opts.method || "GET";
    if (u.includes("api.mercadopago.com")) return jsonResp(pagamento);
    if (u.includes("/rest/v1/transacoes") && metodo === "GET") {
      const id = decodeURIComponent(u.split("mp_payment_id=eq.")[1].split("&")[0]);
      return jsonResp(estado.transacoes.filter((t) => String(t.mp_payment_id) === id));
    }
    if (u.includes("/rest/v1/transacoes") && metodo === "POST") {
      const nova = { id: `tx-${estado.transacoes.length + 1}`, ...JSON.parse(opts.body) };
      if (estado.transacoes.some((t) => t.mp_payment_id === nova.mp_payment_id)) {
        return jsonResp({ message: "duplicate" }, 409);
      }
      estado.transacoes.push(nova);
      return jsonResp([nova], 201);
    }
    if (u.includes("/rest/v1/transacoes") && metodo === "PATCH") {
      const { status } = JSON.parse(opts.body);
      estado.transacoes.forEach((t) => { t.status = status; });
      return jsonResp(null, 204);
    }
    if (u.includes("/rest/v1/profiles") && metodo === "GET") {
      // Na 1.ª leitura devolve saldo velho para simular concorrência.
      if (conflitoSaldo && primeiraLeitura) { primeiraLeitura = false; return jsonResp([{ creditos: 999 }]); }
      return jsonResp([{ creditos: estado.saldo }]);
    }
    if (u.includes("/rest/v1/profiles") && metodo === "PATCH") {
      const esperado = Number(u.split("creditos=eq.")[1]);
      if (esperado !== estado.saldo) return jsonResp([]);
      estado.saldo = JSON.parse(opts.body).creditos;
      estado.patchesPerfil.push(estado.saldo);
      return jsonResp([{ creditos: estado.saldo }]);
    }
    throw new Error("fetch inesperado: " + u);
  };
  return estado;
}

const pagamentoBase = {
  status: "approved", currency_id: "BRL", external_reference: "user-1",
  transaction_amount: 50, date_approved: "2027-01-10T12:00:00.000-03:00",
};
const req = { method: "POST", body: { data: { id: "pay-1" } } };

beforeEach(() => { delete globalThis.fetch; });

test("recarga R$ 50 credita R$ 65 sobre o saldo atual", async () => {
  const estado = instalarFetch({ pagamento: pagamentoBase, saldo: 40 });
  const res = mockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.novoSaldo, 105);
  assert.equal(res.body.bonus, 15);
  assert.equal(estado.saldo, 105);
  assert.equal(estado.transacoes[0].valor, 50);
  assert.equal(estado.transacoes[0].creditos, 65);
  assert.equal(estado.transacoes[0].status, "aprovado");
});

test("notificação repetida não credita duas vezes", async () => {
  const estado = instalarFetch({ pagamento: pagamentoBase, saldo: 40 });
  await handler(req, mockRes());
  const res2 = mockRes();
  await handler(req, res2);
  assert.equal(res2.body.msg, "já processado");
  assert.equal(estado.saldo, 105);
  assert.equal(estado.patchesPerfil.length, 1);
});

test("recarga R$ 100 credita só R$ 100 nesta campanha", async () => {
  const estado = instalarFetch({
    pagamento: { ...pagamentoBase, transaction_amount: 100 }, saldo: 0,
  });
  const res = mockRes();
  await handler(req, res);
  assert.equal(res.body.creditado, 100);
  assert.equal(estado.saldo, 100);
});

test("aprovado em fevereiro de 2027 não ganha bónus", async () => {
  const estado = instalarFetch({
    pagamento: { ...pagamentoBase, date_approved: "2027-02-02T12:00:00.000-03:00" }, saldo: 0,
  });
  const res = mockRes();
  await handler(req, res);
  assert.equal(res.body.creditado, 50);
  assert.equal(estado.saldo, 50);
});

test("pagamento não aprovado não credita", async () => {
  const estado = instalarFetch({
    pagamento: { ...pagamentoBase, status: "pending" }, saldo: 40,
  });
  const res = mockRes();
  await handler(req, res);
  assert.equal(res.body.status, "pending");
  assert.equal(estado.saldo, 40);
  assert.equal(estado.transacoes.length, 0);
});

test("concorrência de saldo: relê e credita sem apagar o saldo atual", async () => {
  const estado = instalarFetch({ pagamento: pagamentoBase, saldo: 40, conflitoSaldo: true });
  const res = mockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(estado.saldo, 105);
});
