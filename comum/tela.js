// Pequenos ajudantes de tela usados por todas as páginas.
const $ = (id) => document.getElementById(id);
const reais = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numero = (v, casas = 2) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const lerCampo = (id) => lerNumero($(id).value);
const dataBR = (iso) => iso.split("-").reverse().join("/");
function hojeISO() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

// Mostra a etiqueta amarela com a resposta.
function responder(principal, detalhe = "") {
  $("resposta").className = "etiqueta";
  $("resposta").replaceChildren(novo("strong", principal), ...[].concat(detalhe).filter(Boolean).map((d) => novo("p", d)));
}
function orientar(texto) {
  $("resposta").className = "orientacao";
  $("resposta").textContent = texto;
}
function novo(tag, texto = "", atributos = {}) {
  const e = document.createElement(tag);
  e.textContent = texto;
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}
// Refaz a conta a cada tecla.
function aoMudar(calcular) {
  document.querySelector("main").addEventListener("input", calcular);
  calcular();
}
async function copiar(texto, botao) {
  const original = botao.dataset.texto ??= botao.textContent;
  try {
    await navigator.clipboard.writeText(texto);
    botao.textContent = "Copiado";
  } catch {
    // Alguns navegadores bloqueiam a cópia em arquivos abertos do computador.
    const area = novo("textarea");
    area.value = texto;
    document.body.append(area);
    area.select();
    botao.textContent = document.execCommand("copy") ? "Copiado" : "Não deu para copiar";
    area.remove();
  }
  setTimeout(() => (botao.textContent = original), 1800);
}
// Guarda dados só neste navegador.
function guardar(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); return true; } catch { return false; }
}
function recuperar(chave) {
  try { const v = JSON.parse(localStorage.getItem(chave)); return Array.isArray(v) ? v : []; } catch { return []; }
}
// Monta a folha que sai na impressão ou no PDF. secoes: [[titulo, texto], ...]
function montarFolha(titulo, secoes) {
  $("folha").replaceChildren(novo("h1", titulo), ...secoes.filter(([, t]) => t).flatMap(([s, t]) => [novo("h2", s), novo("p", t)]));
}
const folhaEmTexto = (titulo, secoes) => [`*${titulo}*`, ...secoes.filter(([, t]) => t).map(([s, t]) => `\n*${s}*\n${t}`)].join("\n");
// O \ufeff no começo faz o Excel mostrar os acentos certos.
function baixarCSV(nome, linhas) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + paraCSV(linhas)], { type: "text/csv" }));
  novo("a", "", { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
