const test = require("node:test");
const assert = require("node:assert");
const { resumir } = require("../comum/inicio.js");

const item = (contratado, anterior, atual, preco) => ({ servico: "S", un: "m²", contratado, anterior, atual, preco });
const contrato = (id, x) => ({ id, rev: 1, obra: "Obra", empreiteiro: "Emp", numero: "3", inicio: "2027-01-01", fim: "2027-01-31", retencao: "", descontos: "", motivo: "", fechadas: [], itens: [], ...x });
const hoje = "2027-01-13";
const A = contrato("a", { retencao: "5", descontos: "350,00", itens: [item("1.200", "400", "250,5", "48,90"), item("2.400", "", "300", "7,35"), item("800", "620", "", "36,00")] });

// À mão: A tem 13.381,73 a pagar e 56.334,45 feitos de 105.120,00. B tem 1.000,00 a pagar e 1.000,00 de 10.000,00. Juntos: 57.334,45 / 115.120,00 = 49,8%.
test("soma as medições e pesa o andamento pelo valor", () => {
  const r = resumir({ hoje, contratos: [A, contrato("b", { fim: "2027-01-20", itens: [item("100", "", "10", "100")] })] });
  assert.deepStrictEqual(r.medicoes, { valor: 14381.73, quantas: 2, semConta: 0 });
  assert.strictEqual(r.feito, 50);
  assert.deepStrictEqual([r.proxima.id, r.proxima.dias], ["b", 7]); // a que fecha primeiro
});
test("contrato incompleto fica fora da conta e é contado; terminado não pede fechamento", () => {
  const r = resumir({ hoje, contratos: [contrato("x", { itens: [item("", "", "5", "10")] }), contrato("fim", { fim: "2027-01-02", itens: [item("10", "10", "", "1")] }), A] });
  assert.deepStrictEqual([r.medicoes.valor, r.medicoes.semConta], [13381.73, 1]);
  assert.strictEqual(r.proxima.id, "a");
  assert.strictEqual(resumir({ hoje, contratos: [{ ...A, fim: "" }] }).proxima.dias, null);
  assert.strictEqual(resumir({ hoje, contratos: [{ ...A, fim: "2027-01-10" }] }).proxima.dias, -3);
});
test("diários, rascunho e pendências", () => {
  const r = resumir({ hoje, diarios: ["2026-12-30", "2027-01-04", "2027-01-12", "2027-01-20"].map((data) => ({ data, obra: "O" })),
    rascunho: { campos: { data: hoje, manha: "Sol", tarde: "" }, base: { data: hoje, manha: "", tarde: "" } },
    ata: { data: "2027-01-11", pendencias: [{ oque: "sem data", quem: "", ate: "" }, { oque: "B", quem: "", ate: "2027-01-15" }, { oque: "A", quem: "", ate: "2027-01-12" }, { oque: "hoje", quem: "", ate: hoje }, { oque: " ", quem: "", ate: "" }] } });
  assert.deepStrictEqual(r.diarios, { total: 4, noMes: 3, ultimo: "2027-01-12", obrasDeHoje: [] });
  assert.deepStrictEqual(r.rascunho, { data: hoje, manha: "Sol", tarde: "" });
  assert.deepStrictEqual(r.ata.pendencias.map((p) => p.oque), ["A", "hoje", "B", "sem data"]);
  assert.strictEqual(r.ata.vencidas, 1);
});
test("nada guardado, ou guardado estragado, não quebra a tela", () => {
  const r = resumir({ hoje });
  assert.deepStrictEqual([r.contratos, r.feito, r.proxima, r.diarios.total, r.rascunho, r.ata.pendencias], [[], null, null, 0, null, []]);
  const ruim = resumir({ hoje, contratos: [null, {}, 5, { ...A, itens: null }, A], diarios: [null, {}, { data: "x" }], rascunho: 7, ata: { data: 3, pendencias: [null, "x"] } });
  assert.deepStrictEqual([ruim.contratos.length, ruim.diarios.total, ruim.ata.pendencias.length], [1, 0, 0]);
  assert.strictEqual(ruim.medicoes.semConta, 4); // contrato ilegível é avisado, não some
  assert.deepStrictEqual(resumir({ hoje, ata: { data: "2027-99-99", pendencias: "x" } }).ata, { data: "", pendencias: [], vencidas: 0 });
  assert.deepStrictEqual([resumir({ hoje, contratos: [{ ...A, fim: "2027-02-30" }] }).proxima.dias, resumir({ hoje, rascunho: { campos: { data: hoje, manha: 5 }, base: {} } }).rascunho.manha], [null, "5"]);
  const igual = { data: hoje, obra: "" };
  assert.strictEqual(resumir({ hoje, rascunho: { campos: igual, base: { ...igual } } }).rascunho, null);
});
