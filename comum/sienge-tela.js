// Partes de tela que as páginas do Sienge dividem: abrir o arquivo e conferir as colunas.

// Os exemplos têm datas fixas, então a conta deles usa este dia como hoje.
const DIA_DO_EXEMPLO = "2027-01-15";
let noExemplo = false;
const hojeDaConta = () => (noExemplo ? DIA_DO_EXEMPLO : hojeISO());
const avisoDoExemplo = () => (noExemplo ? `Exemplo com dados inventados, como se hoje fosse ${dataBR(DIA_DO_EXEMPLO)}.` : "");

// Liga o campo de arquivo e o botão de exemplo. Chama aoAbrir(linhas) quando a planilha é lida.
function ligarArquivo(idCampo, idExemplo, exemplo, aoAbrir) {
  const abrir = async (buffer, ehExemplo) => {
    const linhas = await lerPlanilha(buffer);
    if (linhas.filter((l) => l.some((v) => v !== "")).length < 2) throw new Error("Este arquivo está vazio. Confira os filtros do relatório no Sienge e exporte de novo.");
    noExemplo = ehExemplo;
    aoAbrir(linhas);
  };
  const falhou = (e) => { aoAbrir(null); orientar(e instanceof Error && e.message.includes("arquivo") ? e.message : "Não deu para ler este arquivo. Exporte de novo do Sienge em Excel ou CSV."); };
  $(idCampo).addEventListener("change", async () => {
    const arquivo = $(idCampo).files[0];
    if (arquivo) try { await abrir(await arquivo.arrayBuffer(), false); } catch (e) { falhou(e); }
  });
  if (!idExemplo) return;
  $(idExemplo).onclick = async () => {
    let resposta;
    try { resposta = await fetch(`../exemplos-sienge/${exemplo}`); } catch { /* páginas abertas do computador não podem buscar arquivos */ }
    if (!resposta?.ok) return orientar(`Para ver o exemplo, escolha o arquivo ${exemplo}, que está na pasta exemplos-sienge.`);
    $(idCampo).value = "";
    try { await abrir(await resposta.arrayBuffer(), true); } catch (e) { falhou(e); }
  };
}

// Mostra qual coluna do relatório virou cada campo e deixa a pessoa trocar.
function montarColunas(linhas, campos, aoTrocar) {
  const r = reconhecerColunas(linhas, campos), titulos = linhas[r.linha] || [], nomes = nomearTitulos(titulos);
  const caixa = novo("div", "", { class: "campos" });
  const escolhas = campos.map((c) => {
    const rotulo = novo("label", c.nome + (c.obrigatorio ? "" : " (opcional)")), lista = novo("select");
    lista.append(novo("option", c.obrigatorio ? "Escolha a coluna" : "Não tem", { value: "" }));
    titulos.forEach((t, i) => { if (t !== "") lista.append(novo("option", nomes[i], { value: i })); });
    lista.value = r.colunas[c.id] ?? "";
    lista.onchange = aoTrocar;
    rotulo.append(lista);
    caixa.append(rotulo);
    return [c, lista];
  });
  $("colunas").replaceChildren(novo("summary", "Conferir as colunas usadas"), caixa);
  $("colunas").hidden = false;
  $("colunas").open = r.faltam.length > 0;
  return () => {
    const colunas = Object.fromEntries(escolhas.filter(([, l]) => l.value !== "").map(([c, l]) => [c.id, Number(l.value)]));
    const faltam = campos.filter((c) => c.obrigatorio && !(c.id in colunas)).map((c) => c.nome.toLowerCase());
    const nomeDe = (id) => (id in colunas ? nomes[colunas[id]] : "");
    // Há outra coluna com o mesmo nome? Então a pessoa precisa conferir qual foi usada.
    const repetida = (id) => id in colunas && titulos.filter((t) => String(t).trim() === String(titulos[colunas[id]]).trim()).length > 1;
    return { registros: faltam.length ? [] : emObjetos(linhas, r.linha, colunas), faltam, nomeDe, repetida };
  };
}
const pedirColunas = (faltam) => orientar(`Falta dizer qual coluna do seu relatório é: ${faltam.join(", ")}. Escolha em "Conferir as colunas usadas".`);
const quantos = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
function lerDias() {
  const d = $("dias").value.trim() ? lerCampo("dias") : NaN;
  return Number.isInteger(d) && d >= 0 && d <= 3650 ? d : null;
}
// Tabela que rola de lado no celular. A última coluna fica à direita quando é valor.
function tabela(legenda, titulos, linhas, valorNoFim = false) {
  const t = novo("table"), corpo = novo("tbody"), cabeca = novo("tr");
  titulos.forEach((x) => cabeca.append(novo("th", x, { scope: "col" })));
  for (const l of linhas) { const tr = novo("tr"); l.forEach((x) => tr.append(novo("td", String(x)))); corpo.append(tr); }
  const thead = novo("thead");
  thead.append(cabeca);
  t.append(novo("caption", legenda), thead, corpo);
  if (valorNoFim) t.className = "valor";
  const caixa = novo("div", "", { class: "rolar", tabindex: "0", role: "region", "aria-label": legenda });
  caixa.append(t);
  return caixa;
}
