/**
 * ============================================================
 *  Portal Despachante — Backend Seguro (Vercel Function)
 *  Arquivo: /api/consulta.js
 *  Rota: /api/consulta
 * ============================================================
 */

const SUPABASE_URL = "https://ofutxldgzocvfjcjemlk.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9mdXR4bGRnem9jdmZqY2plbWxrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUwMjI4OTQsImV4cCI6MjEwMDU5ODg5NH0.XmmfRPwOy4ZxW4OmHyNeYQY3SRIs2wLu-b3suLKV2XA";
const SUPABASE_SERVICE = process.env.SUPABASE_SERVICE_KEY;

// Preços oficiais no servidor (o navegador não decide o valor cobrado)
const PRECOS_SERVICOS = {
  estadual:10, nacional:10, completa:17, cautelar:34.90, gravame:10, debito:10,
  fipe:0, proprietario:8, histprop:12, km:10, motor:10, renajud:12,
  licenciamento:10, chassi:10, leilaofoto:14.90, spc:14.99, crv:15, crvv2:29.90,
  crvnum:29.90, crvpi:15, crvvalid:0, atpvnum:104.90, atpvreem:35,
  obito:10, leilaosimples:14.99, frota:12.50, comunicadocompleto:10,
  procuracao:0, debitogratis:0, consultarapidachassi:10,
  'comunicado-inserir':30, 'comunicado-transmitir':30, 'comunicado-alterar':30,
  'comunicado-cancelar':30, 'comunicado-desbloquear':30,
};
const PRECOS_CRLV = { AC:19.9, AL:29.9, AP:12, AM:24.9, BA:29.9, CE:34.9, DF:44.9, ES:34.9, GO:14.99, MA:12, MT:12, MS:19.9, MG:15, PA:43, PB:50, PR:13, PE:39.9, PI:14.99, RJ:25, RN:55, RO:24.9, SC:59.9, SP:15, SE:19.9, TO:12 };

function precoServico(servicoId) {
  if (!servicoId) return null;
  if (servicoId.startsWith('crlv-')) {
    const uf = servicoId.slice(5);
    return uf in PRECOS_CRLV ? PRECOS_CRLV[uf] : null;
  }
  return servicoId in PRECOS_SERVICOS ? PRECOS_SERVICOS[servicoId] : null;
}

async function usuarioAutenticado(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return await res.json();
}

async function sbService(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_SERVICE,
      Authorization: `Bearer ${SUPABASE_SERVICE}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const texto = await res.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { dados = texto; }
  return { ok: res.ok, status: res.status, dados };
}


async function buscarPrioridades(endpoint) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/config_fornecedores?servico=eq.${encodeURIComponent(endpoint)}&select=*`, {
      headers: { apikey: SUPABASE_SERVICE, Authorization: `Bearer ${SUPABASE_SERVICE}` },
    });
    const data = await res.json();
    return data[0] || null;
  } catch {
    return null;
  }
}

const PROVEDORES = [
  {
    nome: "Portal Despachantes",
    baseURL: "https://portaldespachantes.online",
    chave: () => process.env.CHAVE_PORTAL_DESPACHANTES,
    ativo: () => !!process.env.CHAVE_PORTAL_DESPACHANTES,
  },
];

const ENDPOINTS_PERMITIDOS = [
  "/consultar-placa-v2", "/consultar-placa-nacional", "/consultar-placa-v3",
  "/consultar-cautelar", "/consultar-chassi", "/gravame", "/consultar-debito",
  "/debitos-json", "/consultar-placa-fipe", "/proprietario-atual",
  "/consultar-historico-proprietario", "/auto-quilometragem", "/consultar-motor",
  "/consultar-spc", "/renajud", "/licenciamento-bin", "/placa-crv",
  "/numero-atpv-e", "/reemissao-atpv-e-pdf", "/consultar-foto-leilao",
  "/placa-crv-json", "/codigo-seguranca-crv", "/codigo-seguranca-crv-v2",
  "/consultar-crv-pi", "/validacao-crv",
  "/crlv-acre", "/crlv-amapa", "/crlv-bahia", "/crlv-goias", "/crlv-maranhao",
  "/crlv-minas-gerais", "/crlv-mato-grosso-do-sul", "/crlv-mato-grosso",
  "/crlv-para", "/crlv-piaui", "/crlv-parana", "/crlv-rondonia", "/crlv-roraima",
  "/crlv-sergipe", "/crlv-sao-paulo", "/crlv-tocantins",
  "/crlv-agendado-alagoas", "/crlv-agendado-ceara", "/crlv-agendado-distrito-federal",
  "/crlv-agendado-espirito-santo", "/crlv-agendado-paraiba", "/crlv-agendado-pernambuco",
  "/crlv-agendado-rio-de-janeiro", "/crlv-agendado-rio-grande-do-norte",
  "/crlv-agendado-santa-catarina",
  "/comunicado-venda/inserir", "/comunicado-venda/transmitir",
  "/comunicado-venda/alterar", "/comunicado-venda/cancelar",
  "/comunicado-venda/desbloquear",
];

async function chamarProvedor(provedor, endpoint, params) {
  const res = await fetch(`${provedor.baseURL}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "chaveAcesso": provedor.chave(),
    },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(15000),
  });

  const contentType = res.headers.get("content-type") || "";

  if (contentType.includes("application/pdf") || contentType.includes("octet-stream")) {
    const buffer = await res.arrayBuffer();
    const base64 = Buffer.from(buffer).toString("base64");
    return { tipo: "pdf", base64, provedor: provedor.nome };
  }

  const dados = await res.json();
  console.log("[Fornecedor Resposta]", JSON.stringify(dados));
  if (!res.ok) throw new Error(dados?.message || dados?.erro || dados?.mensagem || JSON.stringify(dados) || `Erro ${res.status}`);
  return { tipo: "json", dados, provedor: provedor.nome };
}

async function chamarComFallback(endpoint, params) {
  const provedor = PROVEDORES.find(p => p.nome === "Portal Despachantes");
  if (!provedor || !provedor.ativo()) throw new Error("Fornecedor de consultas não configurado.");
  try {
    return await chamarProvedor(provedor, endpoint, params);
  } catch (e) {
    throw new Error("Consulta indisponível no momento. Tente novamente mais tarde. (" + e.message + ")");
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido" });
  if (!SUPABASE_SERVICE) return res.status(500).json({ erro: "Servidor não configurado" });

  const usuario = await usuarioAutenticado(req);
  if (!usuario?.id) return res.status(401).json({ erro: "Faça login para consultar" });

  const { endpoint, provedorPreferido, servico_id, ...params } = req.body || {};
  if (!endpoint || !ENDPOINTS_PERMITIDOS.includes(endpoint)) {
    return res.status(400).json({ erro: "Endpoint não autorizado: " + endpoint });
  }
  const preco = precoServico(servico_id);
  if (preco === null) return res.status(400).json({ erro: "Serviço não autorizado" });

  // Saldo verificado e descontado no servidor, antes da consulta
  const perfilResp = await sbService(`profiles?id=eq.${usuario.id}&select=creditos,tipo`);
  const perfil = Array.isArray(perfilResp.dados) ? perfilResp.dados[0] : null;
  if (!perfil) return res.status(403).json({ erro: "Perfil não encontrado. Fale com o suporte." });
  const saldoAtual = Number(perfil.creditos || 0);
  if (preco > 0 && saldoAtual < preco) {
    return res.status(402).json({ erro: `Saldo insuficiente. Esta consulta custa R$ ${preco.toFixed(2)}` });
  }
  let saldoApos = saldoAtual;
  if (preco > 0) {
    saldoApos = Math.round((saldoAtual - preco) * 100) / 100;
    const upd = await sbService(`profiles?id=eq.${usuario.id}`, {
      method: "PATCH", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ creditos: saldoApos }),
    });
    if (!upd.ok) return res.status(500).json({ erro: "Erro ao debitar saldo" });
  }

  try {
    const resultado = await chamarComFallback(endpoint, params);
    // Histórico gravado no servidor (alimenta o painel admin)
    await sbService("consultas", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        user_id: usuario.id,
        placa: params.placa || params.chassi || null,
        tipo: servico_id,
        creditos_usados: preco,
      }),
    }).catch(() => {});
    return res.status(200).json({ ...resultado, saldo: saldoApos });
  } catch (e) {
    // Consulta falhou: devolve o saldo debitado
    if (preco > 0) {
      await sbService(`profiles?id=eq.${usuario.id}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ creditos: saldoAtual }),
      }).catch(() => {});
    }
    return res.status(502).json({ erro: e.message, saldo: saldoAtual });
  }
}
