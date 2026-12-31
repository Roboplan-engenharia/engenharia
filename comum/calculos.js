// Contas usadas pelas páginas. Não mexe na tela, por isso dá para testar com o Node.
(function (raiz) {
  // Lê números do jeito brasileiro: "1.234,56", "12,5", "1.500" (mil e quinhentos) ou "12.5".
  function lerNumero(texto) {
    let t = String(texto ?? "").replace(/R\$|\s/g, "");
    if (t.includes(",")) {
      if (!/^-?(\d+|\d{1,3}(\.\d{3})+)?,\d+$/.test(t)) return NaN;
      t = t.replace(/\./g, "").replace(",", ".");
    } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
      t = t.replace(/\./g, "");
    }
    return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  }

  const DIA = 86400000;
  const paraUTC = (iso) => Date.parse(iso + "T00:00:00Z");
  const diasEntre = (a, b) => Math.round((paraUTC(b) - paraUTC(a)) / DIA);
  const somarDias = (iso, dias) => new Date(paraUTC(iso) + dias * DIA).toISOString().slice(0, 10);
  // Conta segunda a sexta, sem o dia inicial e com o final. Não desconta feriados.
  function diasDeSemana(a, b) {
    if (diasEntre(a, b) < 0) [a, b] = [b, a];
    const total = diasEntre(a, b);
    let conta = Math.floor(total / 7) * 5;
    for (let d = total - (total % 7) + 1; d <= total; d++) {
      const semana = new Date(paraUTC(a) + d * DIA).getUTCDay();
      if (semana !== 0 && semana !== 6) conta++;
    }
    return conta;
  }

  // CSV com ponto e vírgula, que o Excel em português abre direto.
  function paraCSV(linhas) {
    return linhas.map((l) => l.map((v) => {
      let s = String(v);
      if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(,\d+)?$/.test(s)) s = "'" + s; // impede que o Excel trate o texto como fórmula
      return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(";")).join("\r\n");
  }

  // Avança dias de segunda a sexta, sem contar o dia inicial.
  function somarDiasDeSemana(iso, dias) {
    let data = somarDias(iso, Math.floor(dias / 5) * 7);
    // Partindo de sábado ou domingo, recua até sexta para não ganhar um dia.
    const semana = (d) => new Date(paraUTC(d)).getUTCDay();
    while (semana(data) === 0 || semana(data) === 6) data = somarDias(data, -1);
    for (let faltam = dias % 5; faltam > 0;) {
      data = somarDias(data, 1);
      if (semana(data) !== 0 && semana(data) !== 6) faltam--;
    }
    return data;
  }

  // Compara o ritmo atual do serviço com o necessário para cumprir o prazo.
  function ritmoDoServico({ total, feito, diasTrabalhados, hoje, prazo }) {
    const falta = total - feito;
    const diasAtePrazo = diasEntre(hoje, prazo) > 0 ? diasDeSemana(hoje, prazo) : 0;
    const atual = diasTrabalhados > 0 ? feito / diasTrabalhados : 0;
    const diasNoRitmo = atual > 0 ? Math.ceil(falta / atual - 1e-9) : null;
    const termino = diasNoRitmo !== null && diasNoRitmo <= 10000 ? somarDiasDeSemana(hoje, diasNoRitmo) : null;
    return { falta, diasAtePrazo, atual, necessario: diasAtePrazo ? falta / diasAtePrazo : null, termino };
  }

  // Medidas em metros. Cilindro usa o diâmetro e a profundidade.
  function volumeDaPeca({ forma, a, b, c, quantidade }) {
    return (forma === "cilindro" ? Math.PI * (a / 2) ** 2 * b : a * b * c) * quantidade;
  }

  // Multiplica números decimais e devolve centavos inteiros, sem o erro do ponto flutuante:
  // 33,3 x 249,95 é 8323,335, mas o computador guarda 8323,33499... e arredondaria para baixo.
  function centavos(...fatores) {
    let produto = 1n, casas = 0;
    for (const f of fatores) {
      const [digitos, expoente = "0"] = String(f).split("e");
      const [inteiro, decimal = ""] = digitos.split(".");
      produto *= BigInt(inteiro + decimal);
      casas += decimal.length - Number(expoente);
    }
    if (casas <= 2) return Number(produto * 10n ** BigInt(2 - casas));
    const divisor = 10n ** BigInt(casas - 2);
    return Number((produto * 2n + divisor) / (divisor * 2n));
  }

  // itens: [{contratado, anterior, atual, preco}], sem negativos. Retenção em %, descontos em reais.
  function medir(itens, retencao, descontos = 0) {
    const emCentavos = itens.map((i) => centavos(i.atual, i.preco));
    const bruto = emCentavos.reduce((s, v) => s + v, 0);
    const retido = centavos(bruto, retencao, 0.0001); // 0,01 dos centavos e 0,01 da porcentagem
    const descontado = centavos(descontos);
    const linhas = itens.map((i, k) => ({
      valor: emCentavos[k] / 100,
      saldo: Math.round((i.contratado - i.anterior - i.atual) * 1e6) / 1e6 + 0, // sem sobra do ponto flutuante nem "-0"
      acumulado: (i.anterior + i.atual) / i.contratado,
    }));
    return { linhas, bruto: bruto / 100, retido: retido / 100, descontos: descontado / 100, liquido: (bruto - retido - descontado) / 100 };
  }

  function caixasDePiso(area, perda, areaCaixa) {
    const necessaria = area * (1 + perda / 100);
    return { necessaria, caixas: Math.ceil(necessaria / areaCaixa - 1e-9) };
  }

  const api = { lerNumero, somarDiasDeSemana, ritmoDoServico, volumeDaPeca, medir, caixasDePiso,
    diasEntre, somarDias, diasDeSemana, paraCSV };
  if (typeof module !== "undefined") module.exports = api; else Object.assign(raiz, api);
})(globalThis);
