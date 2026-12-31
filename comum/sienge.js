// Contas das páginas do Sienge. Não mexe na tela, por isso dá para testar com o Node.
(function (raiz) {
  const { lerNumero, diasEntre, somarDias } = typeof module !== "undefined" ? require("./calculos.js") : raiz;

  const simples = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  // Nomes de coluna de cada campo, do mais certo para o menos certo.
  // Os de entrega vêm da tela Relação de Pedidos de Compra, na central de ajuda do Sienge.
  const COLUNAS_ENTREGAS = [
    { id: "fornecedor", nome: "Fornecedor", obrigatorio: true, nomes: ["fornecedor", "nome do fornecedor", "credor"] },
    { id: "pedido", nome: "Número do pedido", obrigatorio: true, nomes: ["numero do pedido", "n do pedido", "no pedido", "n pedido", "pedido", "codigo do pedido"] },
    { id: "previsto", nome: "Data prevista", obrigatorio: true, nomes: ["data prevista", "data prevista entrega", "data prevista da entrega", "previsao de entrega", "data de entrega", "data entrega"] },
    { id: "insumo", nome: "Insumo", obrigatorio: true, nomes: ["descricao do insumo", "insumo", "descricao insumo", "material"] },
    { id: "pendente", nome: "Quantidade pendente", obrigatorio: true, nomes: ["quantidade pendente", "qtd pendente", "qtde pendente", "saldo"] },
    { id: "unidade", nome: "Unidade", nomes: ["simbolo da unidade medida", "simbolo da unidade de medida", "unidade", "un", "und", "unid"] },
    { id: "obra", nome: "Obra", nomes: ["obra", "nome da obra"] },
    { id: "autorizacao", nome: "Status de autorização", nomes: ["status de autorizacao", "autorizacao", "autorizado"] },
    { id: "entrega", nome: "Status da entrega", nomes: ["status entrega", "status da entrega", "situacao do pedido", "situacao"] },
  ];
  const COLUNAS_CONTAS = [
    { id: "credor", nome: "Credor", obrigatorio: true, nomes: ["credor", "nome do credor", "nome credor", "fornecedor", "nome do fornecedor"] },
    { id: "vencimento", nome: "Vencimento", obrigatorio: true, nomes: ["vencimento", "data de vencimento", "data vencimento", "dt vencimento", "data vencto", "vencto", "dt vencto", "vencimento da parcela"] },
    { id: "valor", nome: "Valor a pagar", obrigatorio: true, nomes: ["saldo", "saldo da parcela", "valor do saldo", "saldo a pagar", "saldo em aberto", "valor em aberto", "valor a pagar", "valor liquido", "valor da parcela", "valor parcela", "valor original", "valor", "vl parcela", "vl liquido"] },
    { id: "titulo", nome: "Título ou documento", nomes: ["titulo", "numero do titulo", "n titulo", "titulo parcela", "documento", "numero do documento", "n documento"] },
    { id: "obra", nome: "Obra ou centro de custo", nomes: ["obra", "nome da obra", "centro de custo", "nome do centro de custo", "empresa"] },
  ];

  // Acha a linha dos títulos (o relatório pode trazer cabeçalho antes) e a coluna de cada campo.
  function reconhecerColunas(linhas, campos) {
    let melhor = { linha: -1, colunas: {}, pontos: 0 };
    linhas.slice(0, 40).forEach((l, i) => {
      const titulos = Array.from(l, simples), colunas = {};
      for (const c of campos) {
        const nome = c.nomes.find((n) => titulos.includes(n));
        if (nome !== undefined) colunas[c.id] = titulos.indexOf(nome);
      }
      const pontos = campos.reduce((s, c) => s + (c.id in colunas ? (c.obrigatorio ? 10 : 1) : 0), 0);
      if (pontos > melhor.pontos) melhor = { linha: i, colunas, pontos };
    });
    if (melhor.linha < 0) melhor.linha = linhaDosTitulos(linhas);
    return { linha: melhor.linha, colunas: melhor.colunas, faltam: campos.filter((c) => c.obrigatorio && !(c.id in melhor.colunas)).map((c) => c.nome) };
  }
  // Sem nomes conhecidos, os títulos são a primeira linha com mais textos preenchidos.
  function linhaDosTitulos(linhas) {
    const cheias = linhas.slice(0, 40).map((l) => l.filter((v) => typeof v === "string" && v !== "").length);
    return Math.max(0, cheias.indexOf(Math.max(...cheias)));
  }

  const lerValor = (v) => (typeof v === "number" ? v : lerNumero(v));
  // Aceita 31/12/2026, 31/12/26, 2026-12-31 e as mesmas datas com hora. Devolve "" se não for data.
  function lerData(v) {
    const t = String(v ?? "").trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(t), iso = "";
    if (m) iso = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?:\s.*)?$/.exec(t))) iso = `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    const d = new Date(iso + "T00:00:00Z");
    return iso && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
  }

  // Reconhece "Total geral", "Subtotal" e "Total da obra X", mas não um credor chamado "Total Tintas".
  const TOTAL = /^(sub ?)?(total|totais)( (geral|gerais|a pagar|vencid[oa]s?|((d[oae]s?|por) )?(credor|fornecedor|obra|empresa|centro de custo|dia|mes|periodo|vencimento|data|relatorio)|[0-9])\b.*)?$/;
  // O campo total guarda o nome da linha quando ela só soma as outras.
  const emObjetos = (linhas, linhaTitulos, colunas) => linhas.slice(linhaTitulos + 1)
    .filter((l) => l.some((v) => v !== ""))
    .map((l) => ({ ...Object.fromEntries(Object.entries(colunas).map(([id, c]) => [id, l[c] ?? ""])), total: String(l.find((v) => typeof v === "string" && TOTAL.test(simples(v))) ?? "") }));

  // Colunas com o mesmo nome viram "Valor", "Valor (2)", para nenhuma ser ignorada.
  function nomearTitulos(titulos) {
    const nomes = [], usados = new Set(Array.from(titulos, (t) => String(t ?? "").trim()));
    Array.from(titulos).forEach((t, i) => {
      const base = String(t ?? "").trim() || `Coluna ${i + 1}`;
      let nome = base;
      for (let n = 2; nomes.includes(nome) || (nome !== base && usados.has(nome)); n++) nome = `${base} (${n})`;
      nomes.push(nome);
    });
    return nomes;
  }

  const agrupar = (itens, chave) => itens.reduce((m, i) => m.set(chave(i), [...(m.get(chave(i)) || []), i]), new Map());

  // Só estes status contam como autorizado. "Pendente de autorização" ou "Parcialmente autorizado", por exemplo, não contam.
  const AUTORIZADO = /^(autorizad[oa]|totalmente autorizad[oa]|aprovad[oa]|sim|s|true)$/;
  // No Sienge, um insumo cancelado já deixa o pedido inteiro "Cancelado". Por isso quem decide é a quantidade pendente.
  const PEDE_CONFERENCIA = /cancel|^(totalmente )?(entregue|atendid[oa])$/;

  // Separa o que está atrasado e o que chega nos próximos dias, por fornecedor.
  // Sem a coluna de autorização, o campo não existe no registro: cobra tudo e quem mostra o aviso é a página.
  function entregasParaCobrar(registros, hoje, dias) {
    const fora = { naoAutorizados: 0, status: [], semData: 0, semQuantidade: 0, semPendencia: 0, totais: 0, depois: 0 };
    const itens = [];
    for (const r of registros) {
      const pendente = lerValor(r.pendente), previsto = lerData(r.previsto);
      const vazia = ![r.fornecedor, r.pedido, r.insumo].some((v) => String(v ?? "").trim());
      if (r.total || vazia) { fora.totais++; continue; }
      if (Number.isNaN(pendente)) { fora.semQuantidade++; continue; }
      if (pendente <= 0) { fora.semPendencia++; continue; }
      if (r.autorizacao !== undefined && !AUTORIZADO.test(simples(r.autorizacao))) {
        const status = String(r.autorizacao).trim() || "vazio";
        fora.naoAutorizados++;
        if (!fora.status.includes(status)) fora.status.push(status);
        continue;
      }
      if (!previsto) { fora.semData++; continue; }
      const atraso = diasEntre(previsto, hoje);
      if (-atraso > dias) { fora.depois++; continue; }
      itens.push({ ...r, fornecedor: String(r.fornecedor).trim() || "Fornecedor não informado", pendente, previsto, atraso, conferir: PEDE_CONFERENCIA.test(simples(r.entrega)) });
    }
    itens.sort((a, b) => b.atraso - a.atraso);
    const fornecedores = [...agrupar(itens, (i) => i.fornecedor)].map(([nome, lista]) => ({ nome, itens: lista, atrasados: lista.filter((i) => i.atraso > 0).length }));
    fornecedores.sort((a, b) => b.itens[0].atraso - a.itens[0].atraso);
    return { fornecedores, atrasados: itens.filter((i) => i.atraso > 0).length, aVencer: itens.filter((i) => i.atraso <= 0).length, conferir: itens.filter((i) => i.conferir).length, fora };
  }

  const emDias = (n) => (n === 1 ? "1 dia" : `${n} dias`);
  const data = (iso) => iso.split("-").reverse().join("/");
  function mensagemDeCobranca(fornecedor) {
    const linha = (i) => `- Pedido ${i.pedido}: ${i.insumo}, ${i.pendente.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}${i.unidade ? " " + i.unidade : ""}${i.obra ? `, obra ${i.obra}` : ""}. Previsto para ${data(i.previsto)}${i.atraso > 0 ? `, ${emDias(i.atraso)} de atraso` : ""}.`;
    const atrasados = fornecedor.itens.filter((i) => i.atraso > 0), proximos = fornecedor.itens.filter((i) => i.atraso <= 0);
    return ["Olá! Tudo bem?",
      atrasados.length ? `\nEstas entregas estão atrasadas:\n${atrasados.map(linha).join("\n")}` : "",
      proximos.length ? `\nEstas entregas estão chegando:\n${proximos.map(linha).join("\n")}` : "",
      atrasados.length ? "\nPode me passar a nova data de cada uma?" : "\nPode confirmar as datas?"].filter(Boolean).join("\n");
  }

  // Soma em centavos para não juntar erro de arredondamento.
  const somar = (itens) => itens.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;
  function contasDaSemana(registros, hoje, dias) {
    const ate = somarDias(hoje, dias), fora = { semData: 0, semValor: 0, zeradas: 0, totais: [] }, itens = [];
    for (const r of registros) {
      const credor = String(r.credor).trim() || "Credor não informado";
      const vencimento = lerData(r.vencimento), valor = lerValor(r.valor);
      if (r.total) { fora.totais.push(r.total); continue; }
      if (!String(r.credor).trim() && !vencimento) { fora.totais.push("linha sem credor e sem vencimento"); continue; }
      if (!vencimento) { fora.semData++; continue; }
      if (Number.isNaN(valor)) { fora.semValor++; continue; }
      if (valor === 0) { fora.zeradas++; continue; }
      itens.push({ ...r, credor, vencimento, valor });
    }
    itens.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || b.valor - a.valor);
    const vencidas = itens.filter((i) => i.vencimento < hoje), proximas = itens.filter((i) => i.vencimento >= hoje && i.vencimento <= ate);
    const totais = (chave) => [...agrupar([...vencidas, ...proximas], chave)].map(([nome, l]) => ({ nome, total: somar(l), quantas: l.length })).sort((a, b) => b.total - a.total);
    return {
      vencidas, proximas, ate, fora, totalVencido: somar(vencidas), totalProximo: somar(proximas), depois: itens.length - vencidas.length - proximas.length,
      dias: [...agrupar(proximas, (i) => i.vencimento)].map(([dia, l]) => ({ dia, total: somar(l), quantas: l.length })),
      credores: totais((i) => i.credor), obras: totais((i) => String(i.obra ?? "").trim() || "Sem obra"),
    };
  }

  // Compara dois relatórios iguais tirados em dias diferentes.
  function compararRelatorios(antes, depois, chaves) {
    const tabela = (linhas) => {
      const t = linhaDosTitulos(linhas), titulos = nomearTitulos(linhas[t] || []);
      return { titulos, linhas: linhas.slice(t + 1).filter((l) => l.some((v) => v !== "")) };
    };
    const a = tabela(antes), b = tabela(depois);
    const comuns = b.titulos.filter((t) => a.titulos.includes(t));
    const soEmUm = [...a.titulos.filter((t) => !b.titulos.includes(t)), ...b.titulos.filter((t) => !a.titulos.includes(t))];
    if (!chaves.length) return { titulos: comuns, soEmUm };
    const normal = (v) => {
      const d = lerData(v), n = lerValor(v);
      return d || (Number.isNaN(n) ? simples(v) : String(Math.round(n * 1e6) / 1e6));
    };
    // Código como 001.002 ou 1.500 na chave fica como texto, para não juntar itens diferentes.
    const indexar = (t) => {
      const col = chaves.map((c) => t.titulos.indexOf(c)), mapa = new Map();
      let repetidas = 0, semChave = 0;
      for (const l of t.linhas) {
        const partes = col.map((c) => String(l[c] ?? "").trim());
        if (!partes.some(Boolean)) { semChave++; continue; }
        const k = JSON.stringify(partes);
        if (mapa.has(k)) repetidas++; else mapa.set(k, { nome: partes.join(" / "), linha: l });
      }
      return { mapa, repetidas, semChave };
    };
    const ia = indexar(a), ib = indexar(b), novos = [], sairam = [], mudaram = [];
    const valor = (t, l, titulo) => l[t.titulos.indexOf(titulo)] ?? "";
    for (const [k, { nome, linha }] of ib.mapa) {
      const velho = ia.mapa.get(k);
      if (!velho) { novos.push({ nome, linha: comuns.map((c) => valor(b, linha, c)) }); continue; }
      const campos = comuns.filter((c) => !chaves.includes(c))
        .map((campo) => ({ campo, antes: valor(a, velho.linha, campo), depois: valor(b, linha, campo) }))
        .filter((c) => normal(c.antes) !== normal(c.depois));
      if (campos.length) mudaram.push({ nome, campos });
    }
    for (const [k, { nome, linha }] of ia.mapa) if (!ib.mapa.has(k)) sairam.push({ nome, linha: comuns.map((c) => valor(a, linha, c)) });
    return { titulos: comuns, soEmUm, novos, sairam, mudaram, iguais: ib.mapa.size - novos.length - mudaram.length, repetidas: ia.repetidas + ib.repetidas, semChave: ia.semChave + ib.semChave };
  }

  const api = { COLUNAS_ENTREGAS, COLUNAS_CONTAS, reconhecerColunas, nomearTitulos, emObjetos, lerData, entregasParaCobrar, mensagemDeCobranca, contasDaSemana, compararRelatorios };
  if (typeof module !== "undefined") module.exports = api; else Object.assign(raiz, api);
})(globalThis);
