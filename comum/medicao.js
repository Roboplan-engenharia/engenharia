// Regras da medição do empreiteiro: o contrato guardado, o fechamento e a cópia. Não mexe na tela.
// Os números ficam guardados como a pessoa digitou ("1.234,5"), para nada mudar ao reabrir.
(function (raiz) {
  const { lerNumero, medir, somarDias } = typeof module !== "undefined" ? require("./calculos.js") : raiz;
  const CABECALHO = ["obra", "empreiteiro", "numero", "inicio", "fim", "retencao", "descontos", "motivo"];
  const DO_ITEM = ["servico", "un", "contratado", "anterior", "atual", "preco"];
  const textos = (campos, origem) => Object.fromEntries(campos.map((c) => [c, String(origem?.[c] ?? "")]));
  const itemVazio = (i) => DO_ITEM.every((c) => !i[c].trim());

  // Só os dados de uma medição, sem o histórico.
  const folhaDe = (m) => ({ ...textos(CABECALHO, m), itens: (m.itens || []).map((i) => textos(DO_ITEM, i)) });
  const novoContrato = () => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), rev: 0,
    ...textos(CABECALHO, { numero: "1" }), itens: [], fechadas: [] });
  const vazio = (c) => !c.fechadas.length && c.itens.every(itemVazio) && CABECALHO.every((k) => k === "numero" || !c[k].trim());

  // Soma exata de dois números digitados: "0,1" e "0,2" dão "0,3".
  function somarTextos(a, b) {
    const partes = [a, b].map((t) => (t.trim() ? lerNumero(t) : 0)).map((n) => {
      const [digitos, expoente = "0"] = String(n).split("e"), [inteiro, decimal = ""] = digitos.split(".");
      return { valor: BigInt(inteiro + decimal), casas: decimal.length - Number(expoente) };
    });
    const casas = Math.max(0, ...partes.map((p) => p.casas));
    const soma = String(partes.reduce((s, p) => s + p.valor * 10n ** BigInt(casas - p.casas), 0n)).padStart(casas + 1, "0");
    const decimal = casas ? soma.slice(-casas).replace(/0+$/, "") : "";
    return (casas ? soma.slice(0, -casas) : soma) + (decimal && "," + decimal);
  }

  // Devolve { problema } ou { itens, conta }. linhas aponta a posição de cada item na tela.
  function calcularMedicao(m) {
    const opcional = (t) => (t.trim() ? lerNumero(t) : 0);
    const linhas = m.itens.map((i, k) => k).filter((k) => !itemVazio(m.itens[k]));
    const itens = linhas.map((k) => {
      const i = m.itens[k];
      return { servico: i.servico.trim(), un: i.un.trim(), contratado: lerNumero(i.contratado), anterior: opcional(i.anterior), atual: opcional(i.atual), preco: lerNumero(i.preco) };
    });
    if (!itens.length) return { problema: "Preencha o primeiro serviço." };
    const ruim = itens.findIndex((i) => !(i.contratado > 0 && i.anterior >= 0 && i.atual >= 0 && i.preco >= 0));
    if (ruim >= 0) return { problema: `Complete a quantidade do contrato e o preço de ${itens[ruim].servico || `serviço ${linhas[ruim] + 1}`}. Use só números, como 120,5.` };
    const retencao = opcional(m.retencao), descontos = opcional(m.descontos);
    if (!(retencao >= 0 && retencao <= 100)) return { problema: "A retenção precisa ficar entre 0 e 100%." };
    if (!(descontos >= 0)) return { problema: "Confira os outros descontos: use só números, como 350,00." };
    const conta = medir(itens, retencao, descontos);
    if (conta.liquido < 0) return { problema: "Os descontos são maiores que o valor a pagar. Confira os outros descontos." };
    return { linhas, itens, retencao, conta };
  }

  // O que falta para a folha servir de documento. Vazio quando está completa.
  function faltaParaFolha(m) {
    const falta = [["obra", "a obra"], ["empreiteiro", "o empreiteiro"], ["numero", "o número da medição"], ["inicio", "o início do período"], ["fim", "o fim do período"]]
      .filter(([c]) => !m[c].trim()).map(([, nome]) => nome);
    m.itens.forEach((i, k) => { if (!itemVazio(i) && !i.servico.trim()) falta.push(`o nome do serviço ${k + 1}`); });
    if (falta.length) return `Preencha ${falta.join(", ")}.`;
    return m.fim < m.inicio ? "O fim do período está antes do início." : "";
  }

  // Guarda a medição atual e prepara a seguinte: o medido agora entra no já medido antes.
  function fecharMedicao(c) {
    const itens = c.itens.filter((i) => !itemVazio(i));
    return { ...c, fechadas: [...c.fechadas, folhaDe({ ...c, itens })],
      numero: /^\d{1,9}$/.test(c.numero.trim()) ? String(Number(c.numero) + 1) : "",
      inicio: c.fim ? somarDias(c.fim, 1) : "", fim: "", descontos: "", motivo: "",
      itens: itens.map((i) => ({ ...i, anterior: somarTextos(i.anterior, i.atual), atual: "" })) };
  }
  const reabrirUltima = (c) => ({ ...c, ...folhaDe(c.fechadas.at(-1)), fechadas: c.fechadas.slice(0, -1) });

  // Lê o arquivo de cópia. Aceita só o formato desta página e devolve null no resto.
  const emCopia = (c) => JSON.stringify({ tipo: "roboplan-medicao", versao: 1, contrato: c }, null, 1);
  function lerCopia(texto) {
    try {
      const { tipo, versao, contrato: c } = JSON.parse(texto);
      const boa = (m) => m && typeof m === "object" && Array.isArray(m.itens);
      if (tipo !== "roboplan-medicao" || versao !== 1 || !boa(c) || !/^[a-z0-9]{6,40}$/.test(c.id) || !Array.isArray(c.fechadas) || !c.fechadas.every(boa)) return null;
      const data = (t) => (/^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) ? t : "");
      const limpa = (m) => { const f = folhaDe(m); return { ...f, inicio: data(f.inicio), fim: data(f.fim) }; };
      return { id: c.id, rev: 0, ...limpa(c), fechadas: c.fechadas.map(limpa) };
    } catch { return null; }
  }
  const mesmoConteudo = (a, b) => JSON.stringify([folhaDe(a), a.fechadas.map(folhaDe)]) === JSON.stringify([folhaDe(b), b.fechadas.map(folhaDe)]);

  const api = { CABECALHO, DO_ITEM, itemVazio, folhaDe, novoContrato, vazio, somarTextos, calcularMedicao, faltaParaFolha, fecharMedicao, reabrirUltima, emCopia, lerCopia, mesmoConteudo };
  if (typeof module !== "undefined") module.exports = api; else raiz.Medicao = api;
})(globalThis);
