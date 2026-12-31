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
test("entregas: ignora entregue e rodapé, e conta o que não leu", () => {
  const base = { fornecedor: "F", pedido: 1, insumo: "I", pendente: "5", previsto: "10/01/2027", entrega: "", autorizacao: "Autorizado" };
  const r = s.entregasParaCobrar([base, { ...base, pendente: 0 }, { ...base, fornecedor: "", pedido: "", insumo: "", previsto: "" }, { ...base, previsto: "?" }, { ...base, pendente: "abc" }, { ...base, autorizacao: "Não" }, { ...base, previsto: "30/01/2027" }], HOJE, 7);
  assert.strictEqual(r.atrasados, 1);
  assert.deepStrictEqual(r.fora, { naoAutorizados: 1, status: ["Não"], semData: 1, semQuantidade: 1, semPendencia: 1, totais: 1, depois: 1 });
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
  assert.deepStrictEqual(c.fora, { semData: 1, semValor: 0, zeradas: 0, totais: ["linha sem credor e sem vencimento"] });
});
test("entregas: só cobra status reconhecido como autorizado", () => {
  const cobra = (autorizacao) => s.entregasParaCobrar([{ fornecedor: "F", pedido: 1, insumo: "I", pendente: 5, previsto: "10/01/2027", ...(autorizacao === undefined ? {} : { autorizacao }) }], HOJE, 7);
  for (const a of ["Autorizado", "AUTORIZADA", "Aprovado", "Sim", undefined]) assert.strictEqual(cobra(a).atrasados, 1, String(a));
  for (const a of ["Pendente de autorização", "Em análise", "Parcialmente autorizado", "Não autorizado", "Reprovado", "N", ""]) {
    const r = cobra(a);
    assert.deepStrictEqual([r.atrasados, r.fora.naoAutorizados, r.fora.status], [0, 1, [a || "vazio"]], a);
  }
});
test("entregas: a quantidade pendente decide, não a situação", () => {
  const r = s.entregasParaCobrar(["Cancelado", "Entregue parcialmente", "Parcialmente entregue", "Totalmente entregue", "Pendente"].map((entrega, i) =>
    ({ fornecedor: "F", pedido: i, insumo: "I", pendente: 5, previsto: "10/01/2027", autorizacao: "Autorizado", entrega })), HOJE, 7);
  assert.strictEqual(r.atrasados, 5);
  assert.deepStrictEqual(r.fornecedores[0].itens.filter((i) => i.conferir).map((i) => i.entrega), ["Cancelado", "Totalmente entregue"]);
});
test("contas: prefere o saldo e não soma linha de total", () => {
  const linhas = [["Credor", "Vencimento", "Valor líquido", "Saldo", "Histórico"], ["Total Tintas Ltda", "16/01/2027", "1.000,00", "200,00", ""], ["A", "16/01/2027", "50", "50", ""],
    ["Total geral", "16/01/2027", "1.050,00", "250,00", ""], ["", "16/01/2027", "1.050,00", "250,00", "Subtotal da obra X"]];
  const r = s.reconhecerColunas(linhas, s.COLUNAS_CONTAS), c = s.contasDaSemana(s.emObjetos(linhas, r.linha, r.colunas), HOJE, 7);
  assert.strictEqual(linhas[0][r.colunas.valor], "Saldo");
  assert.strictEqual(c.totalProximo, 250);
  assert.deepStrictEqual(c.fora.totais, ["Total geral", "Subtotal da obra X"]);
});
test("compara colunas de mesmo nome e avisa o que não comparou", () => {
  const r = s.compararRelatorios([["Item", "Valor", "Valor", "Velha"], ["1", "7", "5", "x"], ["", "9", "9", "x"]], [["Item", "Valor", "Valor"], ["1", "7", "99"]], ["Item"]);
  assert.deepStrictEqual(r.mudaram, [{ nome: "1", campos: [{ campo: "Valor (2)", antes: "5", depois: "99" }] }]);
  assert.deepStrictEqual([r.soEmUm, r.semChave, r.iguais], [["Velha"], 1, 0]);
  assert.deepStrictEqual(s.nomearTitulos(["V", "V", "V (2)", ""]), ["V", "V (3)", "V (2)", "Coluna 4"]);
});
test("compara dois relatórios", () => {
  const antes = [["Relatório"], ["Título", "Credor", "Valor"], ["1", "A", "1.000,00"], ["2", "B", "50"], ["3", "C", "7"]];
  const depois = [["Título", "Credor", "Valor"], ["1", "A", 1000], ["2", "B", "60"], ["4", "D", "9"]];
  assert.deepStrictEqual(s.compararRelatorios(antes, depois, []).titulos, ["Título", "Credor", "Valor"]);
  const r = s.compararRelatorios(antes, depois, ["Título"]);
  assert.deepStrictEqual([r.novos.map((x) => x.nome), r.sairam.map((x) => x.nome), r.iguais, r.repetidas], [["4"], ["3"], 1, 0]);
  assert.deepStrictEqual(r.mudaram, [{ nome: "2", campos: [{ campo: "Valor", antes: "50", depois: "60" }] }]);
});
