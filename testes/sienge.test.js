const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const s = require("../comum/sienge.js");
const p = require("../comum/planilha.js");
const bytes = (nome) => { const b = fs.readFileSync(path.join(__dirname, "..", "exemplos-sienge", nome)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const HOJE = "2027-01-15";

test("CSV acha o separador e respeita aspas", () => {
  assert.deepStrictEqual(p.lerCSV('\ufeffA;B\r\n"x;1";"diz ""oi"""\r\n2,5;3\r\n'), [["A", "B"], ["x;1", 'diz "oi"'], ["2,5", "3"]]);
  assert.deepStrictEqual(p.lerCSV("A,B\n1,2\n"), [["A", "B"], ["1", "2"]]);
});
test("CSV em Windows-1252 mantém os acentos; formatos antigos dão aviso", async () => {
  const b = Uint8Array.from(Buffer.from("Descrição;Preço\nAço;1\n", "latin1"));
  assert.deepStrictEqual((await p.lerPlanilha(b.buffer))[1], ["Aço", "1"]);
  await assert.rejects(p.lerPlanilha(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]).buffer), /salve como/);
  await assert.rejects(p.lerPlanilha(new TextEncoder().encode("<html>").buffer), /salve como/);
});
test("lê datas só quando existem", () => {
  for (const [v, d] of [["31/12/2026", "2026-12-31"], ["1/2/27", "2027-02-01"], ["2027-01-05T10:00:00", "2027-01-05"], ["05/01/2027 08:00", "2027-01-05"], ["31/02/2027", ""], ["Total", ""], ["", ""], [45000, ""]])
    assert.strictEqual(s.lerData(v), d, String(v));
});
test("Excel e CSV do mesmo relatório dão o mesmo resultado", async () => {
  const resultado = async (nome) => {
    const linhas = await p.lerPlanilha(bytes(nome)), r = s.reconhecerColunas(linhas, s.COLUNAS_ENTREGAS);
    assert.deepStrictEqual(r.faltam, []);
    return s.entregasParaCobrar(s.emObjetos(linhas, r.linha, r.colunas), HOJE, 7);
  };
  const x = await resultado("relacao-de-pedidos.xlsx"), c = await resultado("relacao-de-pedidos.csv");
  assert.strictEqual(x.atrasados, 3);
  assert.strictEqual(x.aVencer, 2);
  assert.strictEqual(x.fora.naoAutorizados, 1);
  const resumo = (r) => r.fornecedores.map((f) => [f.nome, f.atrasados, s.mensagemDeCobranca(f)]);
  assert.deepStrictEqual(resumo(x), resumo(c));
  assert.match(resumo(x)[0][2], /Pedido 1012: Cimento CP II, 200 sc, obra Residencial Exemplo\. Previsto para 05\/01\/2027, 10 dias de atraso\./);
});
test("entregas: ignora entregue, cancelada e rodapé, e conta o que não leu", () => {
  const base = { fornecedor: "F", pedido: 1, insumo: "I", pendente: "5", previsto: "10/01/2027", entrega: "", autorizacao: "Autorizado" };
  const r = s.entregasParaCobrar([base, { ...base, pendente: 0 }, { ...base, entrega: "Cancelada" }, { ...base, fornecedor: "", previsto: "" }, { ...base, previsto: "?" }, { ...base, pendente: "abc" }, { ...base, autorizacao: "Não" }, { ...base, previsto: "30/01/2027" }], HOJE, 7);
  assert.strictEqual(r.atrasados, 1);
  assert.deepStrictEqual(r.fora, { naoAutorizados: 1, semData: 1, semQuantidade: 1 });
});
test("contas a pagar separa vencidas e próximas", async () => {
  const linhas = await p.lerPlanilha(bytes("contas-a-pagar.csv")), r = s.reconhecerColunas(linhas, s.COLUNAS_CONTAS);
  assert.deepStrictEqual(r.faltam, []);
  const c = s.contasDaSemana(s.emObjetos(linhas, r.linha, r.colunas), HOJE, 7);
  assert.strictEqual(c.totalVencido, 4350.5);
  assert.strictEqual(c.totalProximo, 34730.1);
  assert.strictEqual(c.depois, 1);
  assert.deepStrictEqual(c.dias.map((d) => d.dia), ["2027-01-15", "2027-01-18", "2027-01-22"]);
  assert.strictEqual(c.credores[0].nome, "Concreteira Modelo");
});
test("conta sem credor entra na soma; linha de total não entra", () => {
  const c = s.contasDaSemana([{ credor: "", vencimento: "16/01/2027", valor: "10" }, { credor: "", vencimento: "", valor: "999" }, { credor: "A", vencimento: "", valor: "1" }], HOJE, 7);
  assert.strictEqual(c.totalProximo, 10);
  assert.deepStrictEqual(c.fora, { semData: 1, semValor: 0 });
});
test("compara dois relatórios", () => {
  const antes = [["Relatório"], ["Título", "Credor", "Valor"], ["1", "A", "1.000,00"], ["2", "B", "50"], ["3", "C", "7"]];
  const depois = [["Título", "Credor", "Valor"], ["1", "A", 1000], ["2", "B", "60"], ["4", "D", "9"]];
  assert.deepStrictEqual(s.compararRelatorios(antes, depois, []).titulos, ["Título", "Credor", "Valor"]);
  const r = s.compararRelatorios(antes, depois, ["Título"]);
  assert.deepStrictEqual([r.novos.map((x) => x.nome), r.sairam.map((x) => x.nome), r.iguais, r.repetidas], [["4"], ["3"], 1, 0]);
  assert.deepStrictEqual(r.mudaram, [{ nome: "2", campos: [{ campo: "Valor", antes: "50", depois: "60" }] }]);
});
