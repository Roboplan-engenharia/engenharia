// Desenha a tela principal. As contas estão em inicio.js.
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const diaDaSemana = (d) => SEMANA[new Date(d + "T00:00:00Z").getUTCDay()];
const extenso = (d) => `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1]}${d.slice(0, 4) === hojeISO().slice(0, 4) ? "" : ` de ${d.slice(0, 4)}`}`;
const curta = (d) => (d.slice(0, 4) === hojeISO().slice(0, 4) ? dataBR(d).slice(0, 5) : dataBR(d));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const PAGINA_MEDICAO = "paginas/medicao-de-empreiteiro.html", PAGINA_DIARIO = "paginas/diario-de-obra.html";
let escolha = {}, desenhado = "";

function quando(d) {
  const dias = diasEntre(hojeISO(), d);
  if (dias === 0) return "vence hoje";
  if (dias < 0) return dias === -1 ? "venceu ontem" : `venceu há ${-dias} dias`;
  return dias === 1 ? "amanhã" : dias < 7 ? `${diaDaSemana(d)}, ${Number(d.slice(8))}` : curta(d);
}
function barra(feito) {
  const b = novo("div", "", { class: "barra" }), i = novo("i");
  i.style.width = feito + "%";
  b.append(i);
  return b;
}
function duasLinhas(texto, detalhe) {
  const s = novo("span", texto);
  if (detalhe) s.append(novo("small", detalhe));
  return s;
}
// Abre a página da medição já neste contrato.
function irParaContrato(link, c) {
  link.href = `${PAGINA_MEDICAO}#${c.feito === null ? "dados" : "medir"}`;
  link.onclick = () => { guardar("medicao-aberta", [c.id]); };
}

function mostrarDia({ diarios, rascunho }) {
  const hoje = hojeISO(), salvo = diarios.obrasDeHoje, deHoje = rascunho?.data === hoje ? rascunho : null;
  // Vai para o diário só o que foi tocado aqui; o resto é o que já está no rascunho.
  const tempo = { manha: escolha.manha || deHoje?.manha, tarde: escolha.tarde || deHoje?.tarde }, tocou = Object.keys(escolha).length > 0;
  $("dia-sub").textContent = salvo.length ? `Diário de hoje salvo: ${salvo.join(", ")}.` : deHoje ? "O diário de hoje já começou e ainda não foi salvo." : rascunho ? `O diário de ${curta(rascunho.data)} ficou sem salvar.` : "Toque no tempo e o diário de hoje já começa.";
  $("turnos").hidden = !!salvo.length && !deHoje;
  for (const b of document.querySelectorAll("[data-turno]")) b.setAttribute("aria-pressed", tempo[b.dataset.turno] === b.dataset.tempo);
  const nomes = { manha: "Manhã", tarde: "Tarde" }, ditos = Object.keys(nomes).filter((t) => tempo[t]);
  $("dia-escolha").textContent = $("turnos").hidden ? "" : ditos.map((t) => `${nomes[t]}: ${tempo[t].toLowerCase()}.`).join(" ");
  $("dia-ir").hidden = !(ditos.length || salvo.length || rascunho);
  $("dia-ir").textContent = ditos.length && !$("turnos").hidden || rascunho ? "Continuar o diário" : "Abrir os diários";
  $("dia-ir").href = PAGINA_DIARIO + (tocou && !$("turnos").hidden ? "#" + new URLSearchParams(escolha) : "");
}
function mostrarNumeros(r) {
  const quadro = (nome, valor, ...resto) => {
    const d = novo("div");
    d.append(novo("p", nome), novo("strong", valor), ...resto.filter(Boolean).map((x) => (typeof x === "string" ? novo("small", x) : x)));
    return d;
  };
  const { medicoes: m, diarios: d, ata } = r, quadros = [];
  if (r.contratos.length || m.semConta) quadros.push(quadro("A pagar nas medições abertas", reais(m.valor), m.quantas ? `em ${plural(m.quantas, "medição", "medições")}` : "nada lançado ainda", m.semConta && `${plural(m.semConta, "contrato fora da conta: falta um dado", "contratos fora da conta: faltam dados")}`));
  if (r.feito !== null) quadros.push(quadro("Contratos feitos", r.feito + "%", barra(r.feito)));
  if (d.total) {
    const dias = d.ultimo ? diasEntre(d.ultimo, hojeISO()) : null;
    quadros.push(quadro(`Diários em ${MESES[Number(hojeISO().slice(5, 7)) - 1]}`, String(d.noMes), dias === null ? "" : `o último foi ${dias === 0 ? "hoje" : dias === 1 ? "ontem" : `em ${curta(d.ultimo)}`}`));
  }
  if (ata.pendencias.length) quadros.push(quadro("Pendências da ata", String(ata.pendencias.length), ata.vencidas ? `${ata.vencidas} já ${ata.vencidas === 1 ? "venceu" : "venceram"}` : "nenhuma venceu"));
  $("numeros").hidden = !quadros.length;
  $("numeros").replaceChildren(...quadros);
}
function mostrarPrazo({ proxima: c }) {
  $("prazo").hidden = !c;
  if (!c) return;
  $("prazo-titulo").textContent = `Fechar a medição ${c.numero}`.trim();
  $("prazo-sub").textContent = `${c.empreiteiro}, ${c.obra}${c.fim ? `, até ${extenso(c.fim)}` : ""}`;
  const n = Math.abs(c.dias ?? 0), dias = n === 1 ? "dia" : "dias";
  $("prazo-dias").replaceChildren(...(c.dias === null ? ["Informe o fim do período para ver quantos dias faltam."] : c.dias === 0 ? [novo("b", "Hoje"), " é o último dia"] : c.dias > 0 ? [n === 1 ? "falta " : "faltam ", novo("b", String(n)), ` ${dias}`] : ["passou há ", novo("b", String(n)), ` ${dias}`]));
  $("prazo-valor").textContent = c.conta?.bruto ? `${reais(c.conta.liquido)} lançados até agora` : c.conta ? "Nada lançado ainda" : "Falta conferir um dado desta medição";
  $("prazo-barra").replaceChildren(barra(c.feito), novo("small", `${c.feito}% do contrato feito`));
  irParaContrato($("prazo-ir"), c);
}
function mostrarPendencias({ ata }) {
  const LIMITE = 4, lista = ata.pendencias.slice(0, LIMITE), resto = ata.pendencias.length - lista.length;
  $("pendencias").hidden = !lista.length;
  $("pendencias-sub").textContent = `Pendências da ${ata.data ? `reunião de ${extenso(ata.data)}` : "última ata"}`;
  $("pendencias-lista").replaceChildren(...lista.map((p) => {
    const li = novo("li", "", p.ate && p.ate < hojeISO() ? { class: "venceu" } : {});
    li.append(duasLinhas(p.oque || "Sem descrição", p.quem), novo("b", p.ate ? quando(p.ate) : "sem prazo"));
    return li;
  }), ...(resto ? [novo("li", `e mais ${plural(resto, "pendência", "pendências")} na ata`)] : []));
}
function mostrarContratos({ contratos }) {
  const LIMITE = 5;
  $("contratos").hidden = !contratos.length;
  $("contratos-sub").textContent = `${plural(contratos.length, "contrato guardado", "contratos guardados")} neste aparelho`;
  $("contratos-lista").replaceChildren(...contratos.slice(0, LIMITE).map((c) => {
    const li = novo("li"), a = novo("a");
    irParaContrato(a, c);
    a.append(duasLinhas(c.empreiteiro, `${c.obra}, medição ${c.numero || "sem número"}`), ...(c.feito === null ? [novo("b", "Completar")] : [barra(c.feito), novo("b", `${c.feito}%`)]));
    li.append(a);
    return li;
  }));
  $("contratos-todos").hidden = contratos.length <= LIMITE;
}
function mostrarPassos({ contratos, diarios, ata }) {
  const falta = { contrato: !contratos.length, diario: !diarios.total, ata: !ata.pendencias.length };
  for (const p in falta) $("passo-" + p).hidden = !falta[p];
  const quantos = Object.values(falta).filter(Boolean).length;
  $("passos").hidden = !quantos;
  $("passos-titulo").textContent = quantos === 3 ? "Comece por aqui" : "Para completar esta tela";
  $("passos-sub").textContent = quantos === 3 ? "Esta tela se completa conforme você usa." : "O que você usar aparece aqui.";
}
function desenhar() {
  const hoje = hojeISO(), r = resumir({ contratos: recuperar("medicoes-de-empreiteiro"), diarios: recuperar("diarios-de-obra"), rascunho: recuperar("rascunho-diario-de-obra")[0], ata: recuperar("ata-de-reuniao")[0], hoje });
  // Só redesenha quando algo mudou, para não tirar o foco de quem usa o teclado.
  const agora = JSON.stringify([hoje, r]);
  if (agora === desenhado) return;
  if (desenhado && JSON.parse(desenhado)[0] !== hoje) escolha = {};
  desenhado = agora;
  const semana = diaDaSemana(hoje);
  $("hoje").textContent = `${semana[0].toUpperCase()}${semana.slice(1)}, ${Number(hoje.slice(8))} de ${MESES[Number(hoje.slice(5, 7)) - 1]}`;
  for (const mostrar of [mostrarDia, mostrarNumeros, mostrarPrazo, mostrarPendencias, mostrarContratos, mostrarPassos]) mostrar(r);
}
for (const b of document.querySelectorAll("[data-turno]")) b.onclick = () => {
  const { turno, tempo } = b.dataset;
  escolha = { ...escolha, [turno]: tempo };
  desenhado = "";
  desenhar();
};
function menu(aberto) {
  document.body.classList.toggle("com-menu", aberto);
  $("abrir-menu").setAttribute("aria-expanded", aberto);
  $("abrir-menu").querySelector("span").textContent = aberto ? "Fechar" : "Ferramentas";
  $("abrir-menu").querySelector("use").setAttribute("href", aberto ? "#i-fechar" : "#i-menu");
  if (aberto) scrollTo(0, 0);
}
document.body.classList.add("tem-menu");
$("abrir-menu").hidden = false;
$("abrir-menu").onclick = () => menu(!document.body.classList.contains("com-menu"));
addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("com-menu")) { menu(false); $("abrir-menu").focus(); } });
// Voltar de uma ferramenta, trocar de aba ou virar o dia atualiza a tela.
addEventListener("pageshow", (e) => { if (e.persisted) { escolha = {}; desenhado = ""; menu(false); } desenhar(); });
addEventListener("storage", (e) => {
  // O diário mudou em outra aba: vale o que está lá.
  if (e.key === "rascunho-diario-de-obra") { escolha = {}; desenhado = ""; }
  desenhar();
});
document.addEventListener("visibilitychange", desenhar);
desenhar();
