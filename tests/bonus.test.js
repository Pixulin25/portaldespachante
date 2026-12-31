import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularCreditoRecarga } from "../api/_bonus.js";

test("R$ 50 aprovado na campanha de Ano Novo credita R$ 65", () => {
  assert.deepEqual(calcularCreditoRecarga(50, "2027-01-10T12:00:00-03:00"), {
    valor: 50, bonus: 15, total: 65, elegivel: true,
  });
});

test("outros valores não têm bónus nesta campanha", () => {
  for (const v of [49.99, 51, 100, 200, 500]) {
    assert.equal(calcularCreditoRecarga(v, "2027-01-10T12:00:00-03:00").bonus, 0);
    assert.equal(calcularCreditoRecarga(v, "2027-01-10T12:00:00-03:00").total, v);
  }
});

test("antes de 31/12/2026 (Brasília) R$ 50 não tem bónus de Ano Novo", () => {
  assert.equal(calcularCreditoRecarga(50, "2026-12-30T23:59:59-03:00").total, 50);
});

test("primeiro instante de 31/12 em Brasília já tem bónus", () => {
  assert.equal(calcularCreditoRecarga(50, "2026-12-31T00:00:00-03:00").total, 65);
});

test("último instante de 31/01/2027 em Brasília ainda tem bónus", () => {
  assert.equal(calcularCreditoRecarga(50, "2027-01-31T23:59:59-03:00").total, 65);
});

test("depois de 31/01/2027 (Brasília) R$ 50 não tem bónus", () => {
  assert.equal(calcularCreditoRecarga(50, "2027-02-01T00:00:00-03:00").total, 50);
});

test("valor inválido lança erro", () => {
  assert.throws(() => calcularCreditoRecarga(0));
  assert.throws(() => calcularCreditoRecarga("abc"));
});
