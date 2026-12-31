// Bónus de Ano Novo Portal Despachante: recarga de R$ 50 aprovada entre
// 31/12/2026 e 31/01/2027 ganha R$ 15 de saldo bónus
// (recarrega R$ 50, usa R$ 65), horário Brasília.
export const BONUS_VALOR_RECARGA = 50;
export const BONUS_VALOR = 15;
// 31/12/2026 00:00:00 em Brasília = 31/12/2026 03:00:00 UTC.
export const BONUS_INICIO_UTC = Date.parse("2026-12-31T03:00:00.000Z");
// 31/01/2027 23:59:59 em Brasília = 01/02/2027 02:59:59 UTC.
export const BONUS_FIM_UTC = Date.parse("2027-02-01T02:59:59.999Z");

const centavos = (valor) => Math.round(Number(valor) * 100);

/**
 * Calcula quanto saldo creditar por uma recarga aprovada.
 * @param {number} valorPago valor pago no Mercado Pago (R$)
 * @param {string|number|Date} aprovadoEm data de aprovação do pagamento
 * @returns {{valor:number, bonus:number, total:number, elegivel:boolean}}
 */
export function calcularCreditoRecarga(valorPago, aprovadoEm = new Date()) {
  const valorCentavos = centavos(valorPago);
  if (!Number.isFinite(valorCentavos) || valorCentavos <= 0) {
    throw new Error("Valor de recarga inválido");
  }
  const aprovadoMs = new Date(aprovadoEm).getTime();
  const elegivel =
    valorCentavos === centavos(BONUS_VALOR_RECARGA) &&
    Number.isFinite(aprovadoMs) &&
    aprovadoMs >= BONUS_INICIO_UTC &&
    aprovadoMs <= BONUS_FIM_UTC;
  const bonusCentavos = elegivel
    ? centavos(BONUS_VALOR)
    : 0;
  return {
    valor: valorCentavos / 100,
    bonus: bonusCentavos / 100,
    total: (valorCentavos + bonusCentavos) / 100,
    elegivel,
  };
}
