const test = require("node:test");
const assert = require("node:assert");
const m = require("../comum/medicao.js");

const item = (servico, contratado, anterior, atual, preco) => ({ servico, un: "m²", contratado, anterior, atual, preco });
const exemplo = () => ({ ...m.novoContrato(), obra: "Obra exemplo", empreiteiro: "Empreiteiro exemplo", numero: "3", inicio: "2027-01-01", fim: "2027-01-31",
  retencao: "5", descontos: "350,00", motivo: "Adiantamento", itens: [item("Alvenaria", "1.200", "400", "250,5", "48,90"), item("Chapisco", "2.400", "", "300", "7,35")] });

// À mão: 250,5 x 48,90 = 12.249,45; 300 x 7,35 = 2.205,00; soma 14.454,45; 5% = 722,72; menos 350,00 = 13.381,73.
test("exemplo resolvido à mão", () => {
  const { conta } = m.calcularMedicao(exemplo());
  assert.deepStrictEqual([conta.bruto, conta.retido, conta.descontos, conta.liquido], [14454.45, 722.72, 350, 13381.73]);
  assert.deepStrictEqual(conta.linhas.map((l) => l.saldo), [549.5, 2100]);
});
test("fechar soma no já medido e prepara a próxima", () => {
  const c = exemplo(), p = m.fecharMedicao(c);
  assert.deepStrictEqual(p.itens.map((i) => [i.anterior, i.atual]), [["650,5", ""], ["300", ""]]);
  assert.deepStrictEqual([p.numero, p.inicio, p.fim, p.descontos, p.motivo, p.retencao], ["4", "2027-02-01", "2027-02-28", "", "", "5"]);
  assert.strictEqual(p.fechadas.length, 1);
  assert.deepStrictEqual(m.folhaDe(m.reabrirUltima(p)), m.folhaDe(c)); // reabrir devolve tudo como estava
  assert.deepStrictEqual(m.reabrirUltima(p).fechadas, []);
});
test("soma exata", () => {
  for (const [a, b, r] of [["0,1", "0,2", "0,3"], ["", "5", "5"], ["1.500", "0,125", "1500,125"], ["20", "10", "30"], ["0,5", "0,5", "1"], ["0,0000001", "0", "0,0000001"], ["", "", "0"]])
    assert.strictEqual(m.somarTextos(a, b), r);
});
test("doze meses seguidos chegam ao total do contrato sem sobra", () => {
  let c = { ...exemplo(), numero: "1", itens: [item("Piso", "1,2", "", "", "10")] };
  for (let k = 0; k < 12; k++) c = m.fecharMedicao({ ...c, fim: "2027-01-31", itens: [{ ...c.itens[0], atual: "0,1" }] });
  assert.strictEqual(c.itens[0].anterior, "1,2");
  assert.strictEqual(c.numero, "13");
  const { conta } = m.calcularMedicao(c);
  assert.ok(Object.is(conta.linhas[0].saldo, 0));
});
test("avisa o que está errado ou faltando", () => {
  const com = (x) => ({ ...exemplo(), ...x });
  assert.match(m.calcularMedicao(com({ descontos: "99999" })).problema, /maiores/);
  assert.match(m.calcularMedicao(com({ descontos: "-5" })).problema, /descontos/);
  assert.match(m.calcularMedicao(com({ retencao: "101" })).problema, /retenção/);
  assert.match(m.calcularMedicao(com({ itens: [item("Piso", "10", "", "2,", "1")] })).problema, /medido agora de Piso/);
  assert.match(m.calcularMedicao(com({ itens: [item("Piso", "10", "5,", "", "1")] })).problema, /já medido antes de Piso/);
  assert.match(m.calcularMedicao(com({ itens: [] })).problema, /primeiro/);
  assert.match(m.calcularMedicao(com({ itens: [item("", "x", "", "", "1")] })).problema, /serviço 1/);
  assert.strictEqual(m.faltaParaFolha(exemplo()), "");
  assert.match(m.faltaParaFolha(com({ obra: " ", fim: "" })), /a obra, o fim do período/);
  assert.match(m.faltaParaFolha(com({ fim: "2026-12-01" })), /antes do início/);
});
test("só sugere o fim do período quando o mês fechado foi inteiro", () => {
  const fim = (inicio, fim) => m.fecharMedicao({ ...exemplo(), inicio, fim }).fim;
  assert.deepStrictEqual([fim("2027-12-01", "2027-12-31"), fim("2028-01-01", "2028-01-31"), fim("2027-02-01", "2027-02-28"), fim("2027-04-01", "2027-04-30")],
    ["2028-01-31", "2028-02-29", "2027-03-31", "2027-05-31"]);
  assert.deepStrictEqual([fim("2027-01-26", "2027-02-25"), fim("2027-01-01", "2027-02-28"), fim("2027-01-02", "2027-01-31"), fim("", "2027-01-31"), fim("2027-01-01", "")], ["", "", "", "", ""]);
});
test("andamento em valor", () => {
  // 650,5 x 48,90 + 300 x 7,35 = 34.014,45 de 1.200 x 48,90 + 2.400 x 7,35 = 76.320,00: 44,57%.
  assert.strictEqual(m.andamento(exemplo()), 45);
  const so = (...itens) => m.andamento({ ...exemplo(), itens });
  assert.strictEqual(so(item("A", "1000", "999", "", "1")), 99); // 99,9% ainda não terminou
  assert.strictEqual(so(item("A", "0,3", "0,1", "0,2", "1")), 100);
  assert.strictEqual(so(item("A", "10", "20", "", "1"), item("B", "10", "", "", "1")), 50); // o excesso de A não conta por B
  assert.strictEqual(so(item("A", "x", "", "", "1")), null);
  assert.strictEqual(so(item("A", "10", "", "", "0")), null);
});
test("a cópia volta igual e recusa arquivo estranho", () => {
  const c = m.fecharMedicao(exemplo()), outro = { ...exemplo(), id: "outro123" }, v = m.lerCopia(m.emCopia([{ ...c, rev: 9 }, outro]));
  assert.strictEqual(v.length, 2);
  assert.ok(m.mesmoConteudo(c, v[0]) && m.mesmoConteudo(outro, v[1]));
  assert.deepStrictEqual([v[0].id, v[0].rev], [c.id, 0]);
  const antiga = m.lerCopia(JSON.stringify({ tipo: "roboplan-medicao", versao: 1, contrato: c }));
  assert.ok(antiga.length === 1 && m.mesmoConteudo(c, antiga[0]));
  for (const t of ["", "[]", "null", "{}", m.emCopia([]), m.emCopia([c, c]), m.emCopia([c, null]), '{"tipo":"roboplan-medicao","versao":1,"contrato":null}', '{"tipo":"roboplan-medicao","versao":1,"contrato":{"id":"abcdef1","itens":[null],"fechadas":[{}]}}'])
    assert.strictEqual(m.lerCopia(t), null, t);
});
