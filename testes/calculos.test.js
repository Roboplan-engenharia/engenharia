const test = require("node:test");
const assert = require("node:assert");
const c = require("../comum/calculos.js");

test("lê números no jeito brasileiro", () => {
  for (const [t, v] of [["1.234,56", 1234.56], ["12,5", 12.5], ["1.500", 1500], ["12.5", 12.5], ["R$ 10", 10], ["0.500", 0.5], ["1234,5", 1234.5]])
    assert.strictEqual(c.lerNumero(t), v, t);
  for (const t of ["", "abc", "1,2,3", "1.2.3", "10x", "1.23,4"]) assert.ok(Number.isNaN(c.lerNumero(t)), t);
});
test("conta dias", () => {
  assert.strictEqual(c.diasEntre("2028-02-28", "2028-03-01"), 2);
  assert.strictEqual(c.somarDias("2026-12-31", 1), "2027-01-01");
  assert.strictEqual(c.diasDeSemana("2027-01-01", "2027-01-08"), 5); // sexta a sexta
  assert.strictEqual(c.diasDeSemana("2027-01-01", "2027-01-03"), 0); // só o fim de semana
  assert.strictEqual(c.diasDeSemana("2027-01-04", "2027-01-01"), 1);
});
test("CSV protege separador, aspas e fórmulas", () => {
  assert.strictEqual(c.paraCSV([["a;b", 'x"y', "=1+1", 2]]), '"a;b";"x""y";\'=1+1;2');
});
test("soma dias de segunda a sexta", () => {
  assert.strictEqual(c.somarDiasDeSemana("2027-01-01", 1), "2027-01-04");
  assert.strictEqual(c.somarDiasDeSemana("2027-01-01", 5), "2027-01-08");
  assert.strictEqual(c.somarDiasDeSemana("2027-01-02", 5), "2027-01-08"); // partindo de sábado
  assert.strictEqual(c.somarDiasDeSemana("2027-01-02", 1), "2027-01-04");
  for (let i = 0; i < 7; i++) for (let n = 1; n < 25; n++) {
    const inicio = c.somarDias("2027-01-01", i);
    assert.strictEqual(c.diasDeSemana(inicio, c.somarDiasDeSemana(inicio, n)), n);
  }
});
test("ritmo do serviço", () => {
  const r = c.ritmoDoServico({ total: 1000, feito: 400, diasTrabalhados: 10, hoje: "2027-01-01", prazo: "2027-01-15" });
  assert.deepStrictEqual(r, { falta: 600, diasAtePrazo: 10, atual: 40, necessario: 60, termino: "2027-01-22" });
  const vencido = c.ritmoDoServico({ total: 10, feito: 0, diasTrabalhados: 0, hoje: "2027-01-05", prazo: "2027-01-01" });
  assert.strictEqual(vencido.necessario, null);
  assert.strictEqual(vencido.termino, null);
});
test("volume de concreto", () => {
  assert.ok(Math.abs(c.volumeDaPeca({ forma: "bloco", a: 10, b: 8, c: 0.12, quantidade: 1 }) - 9.6) < 1e-9);
  assert.ok(Math.abs(c.volumeDaPeca({ forma: "cilindro", a: 0.4, b: 10, quantidade: 2 }) - 2.5133) < 1e-4);
});
test("medição com retenção", () => {
  const m = c.medir([{ contratado: 100, anterior: 30, atual: 20, preco: 45.5 }, { contratado: 10, anterior: 8, atual: 3, preco: 100 }], 5);
  assert.strictEqual(m.bruto, 1210);
  assert.strictEqual(m.retido, 60.5);
  assert.strictEqual(m.liquido, 1149.5);
  assert.deepStrictEqual(m.linhas.map((l) => l.saldo), [50, -1]);
});
test("caixas de piso", () => {
  assert.strictEqual(c.caixasDePiso(20, 10, 2.2).caixas, 10);
  assert.strictEqual(c.caixasDePiso(20, 10, 2).caixas, 11);
});
test("medição bate no centavo", () => {
  const item = (atual, preco) => ({ contratado: 1e6, anterior: 0, atual, preco });
  assert.strictEqual(c.medir([item(33.3, 249.95)], 0).bruto, 8323.34);
  const r = c.medir([item(1, 70943.4)], 12.5);
  assert.deepStrictEqual([r.retido, r.liquido], [8867.93, 62075.47]);
  assert.strictEqual(c.medir([item(1.005, 1)], 0).bruto, 1.01);
  assert.strictEqual(c.medir([item(0.0000001, 100000000)], 0).bruto, 10);
  assert.strictEqual(c.medir([item(0, 10)], 5).liquido, 0);
  // Confere por outro caminho: contas só com inteiros, em milésimos e centavos.
  for (let k = 1; k < 3000; k++) {
    const q = (k * 7919) % 500000, p = (k * 104729) % 900000, ret = (k * 31) % 2000;
    const bruto = Math.floor((q * p + 500) / 1000), retido = Math.floor((bruto * ret + 5000) / 10000);
    const m = c.medir([item(q / 1000, p / 100)], ret / 100);
    assert.deepStrictEqual([m.bruto, m.retido, m.liquido], [bruto / 100, retido / 100, (bruto - retido) / 100]);
  }
});
