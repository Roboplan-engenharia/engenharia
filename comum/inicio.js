// O resumo da tela principal, tirado do que as ferramentas já guardam no aparelho. Não mexe na tela.
(function (raiz) {
  const { diasEntre } = typeof module !== "undefined" ? require("./calculos.js") : raiz;
  const { calcularMedicao, andamento, vazio } = typeof module !== "undefined" ? require("./medicao.js") : raiz.Medicao;
  const data = (d) => {
    const lida = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + "T00:00:00Z") : NaN;
    return !isNaN(lida) && lida.toISOString().slice(0, 10) === d ? d : "";
  };
  const porData = (campo) => (a, b) => (a[campo] || "9999").localeCompare(b[campo] || "9999");

  // Um dado estragado no aparelho fica de fora em vez de derrubar a tela.
  function semErro(lista, ler, aoFalhar) {
    return (Array.isArray(lista) ? lista : []).flatMap((x) => { try { const r = ler(x); return r ? [r] : []; } catch { aoFalhar?.(); return []; } });
  }

  function resumir({ contratos = [], diarios = [], rascunho, ata, hoje }) {
    let ilegiveis = 0;
    const lidos = semErro(contratos, (c) => {
      if (vazio(c)) return null;
      const { conta } = calcularMedicao(c), feito = andamento(c);
      return { id: c.id, original: c, empreiteiro: c.empreiteiro.trim() || "Sem empreiteiro", obra: c.obra.trim() || "Sem obra", numero: c.numero.trim(),
        fim: data(c.fim), conta, feito, terminou: feito === 100 && conta?.bruto === 0 };
    }, () => ilegiveis++);
    const lancadas = lidos.filter((c) => c.conta?.bruto > 0);
    const abertos = lidos.filter((c) => !c.terminou && c.feito !== null);
    const proxima = abertos.filter((c) => c.fim).sort(porData("fim"))[0] || abertos[0] || null;
    const salvos = semErro(diarios, (d) => data(d.data) && { data: d.data, obra: String(d.obra) });
    const texto = (v) => String(v ?? "").trim();
    const pendencias = semErro(ata?.pendencias, (p) => {
      const lida = { oque: texto(p.oque), quem: texto(p.quem), ate: data(p.ate) };
      return (lida.oque || lida.quem || lida.ate) && lida;
    }).sort(porData("ate"));
    const campos = rascunho?.campos, comecado = campos && data(campos.data) && JSON.stringify(Object.entries(campos).sort()) !== JSON.stringify(Object.entries(rascunho.base || {}).sort());
    return {
      contratos: lidos,
      medicoes: { valor: lancadas.reduce((s, c) => s + Math.round(c.conta.liquido * 100), 0) / 100, quantas: lancadas.length, semConta: lidos.filter((c) => !c.conta).length + ilegiveis },
      feito: andamento(...lidos.map((c) => c.original)),
      proxima: proxima && { ...proxima, dias: proxima.fim ? diasEntre(hoje, proxima.fim) : null },
      diarios: { total: salvos.length, noMes: salvos.filter((d) => d.data.slice(0, 7) === hoje.slice(0, 7)).length,
        ultimo: salvos.map((d) => d.data).filter((d) => d <= hoje).sort().at(-1) || "", obrasDeHoje: salvos.filter((d) => d.data === hoje).map((d) => d.obra) },
      rascunho: comecado ? { data: campos.data, manha: texto(campos.manha), tarde: texto(campos.tarde) } : null,
      ata: { data: data(ata?.data), pendencias, vencidas: pendencias.filter((p) => p.ate && p.ate < hoje).length },
    };
  }

  const api = { resumir };
  if (typeof module !== "undefined") module.exports = api; else Object.assign(raiz, api);
})(globalThis);
