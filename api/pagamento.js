export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido" });

 const { valor, descricao, email, user_id, nome } = req.body || {};
  const ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN;

  // Só utilizador autenticado, e só valores de pacotes oficiais
  const PACOTES = [50, 100, 150, 200, 500, 1000];
  if (!PACOTES.includes(Number(valor))) {
    return res.status(400).json({ erro: "Valor de recarga inválido" });
  }
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ erro: "Faça login para recarregar" });
  const userResp = await fetch("https://ofutxldgzocvfjcjemlk.supabase.co/auth/v1/user", {
    headers: {
      apikey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9mdXR4bGRnem9jdmZqY2plbWxrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUwMjI4OTQsImV4cCI6MjEwMDU5ODg5NH0.XmmfRPwOy4ZxW4OmHyNeYQY3SRIs2wLu-b3suLKV2XA",
      Authorization: `Bearer ${token}`,
    },
  });
  if (!userResp.ok) return res.status(401).json({ erro: "Sessão inválida" });
  const usuario = await userResp.json();
  if (!usuario?.id || usuario.id !== user_id) {
    return res.status(403).json({ erro: "Utilizador não confere" });
  }

  try {
    const resposta = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${ACCESS_TOKEN}`,
      },
      body: JSON.stringify({
        items: [{
          title: "Recarga Portal Despachante",
          quantity: 1,
          currency_id: "BRL",
          unit_price: Number(valor),
        }],
       payer: {
        email,
        first_name: nome ? nome.split(' ')[0] : undefined,
        last_name: nome && nome.split(' ').length > 1 ? nome.split(' ').slice(1).join(' ') : undefined,
      },
        back_urls: {
          success: `https://portaldespachante.online/dashboard.html?pagamento=sucesso`,
          failure: `https://portaldespachante.online/dashboard.html?pagamento=falhou`,
          pending: `https://portaldespachante.online/dashboard.html?pagamento=pendente`,
        },
        auto_return: "approved",
        external_reference: user_id || "sem_user",
      }),
    });

    const dados = await resposta.json();
    console.log("[MP Resposta completa]", JSON.stringify(dados));

    if (!resposta.ok) throw new Error(JSON.stringify(dados));

    return res.status(200).json({ init_point: dados.init_point });

  } catch (erro) {
    console.error("[MP Error]", erro.message);
    return res.status(500).json({ erro: erro.message });
  }
}
