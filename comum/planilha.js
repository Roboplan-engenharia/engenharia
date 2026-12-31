// Lê planilhas .xlsx e .csv no próprio navegador, sem enviar o arquivo para lugar nenhum.
(function (raiz) {
  const ERRO_XLS = "Este arquivo é de um formato antigo ou não é uma planilha. Abra no Excel, salve como .xlsx ou .csv e tente de novo.";

  // Descobre o separador pela linha que mais se repete com a mesma quantidade de colunas.
  function lerCSV(texto) {
    texto = texto.replace(/^\ufeff/, "");
    const contar = (sep) => {
      const vezes = {};
      for (const l of separar(texto.slice(0, 20000), sep)) if (l.length > 1) vezes[l.length] = (vezes[l.length] || 0) + l.length;
      return Math.max(0, ...Object.values(vezes));
    };
    const sep = [";", "\t", ","].reduce((a, b) => (contar(b) > contar(a) ? b : a));
    return separar(texto, sep);
  }
  function separar(texto, sep) {
    const linhas = [];
    let linha = [], campo = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c !== '"') campo += c;
        else if (texto[i + 1] === '"') { campo += '"'; i++; }
        else aspas = false;
      } else if (c === '"' && campo === "") aspas = true;
      else if (c === sep) { linha.push(campo.trim()); campo = ""; }
      else if (c === "\n") { linha.push(campo.trim()); linhas.push(linha); linha = []; campo = ""; }
      else if (c !== "\r") campo += c;
    }
    if (campo || linha.length) { linha.push(campo.trim()); linhas.push(linha); }
    return linhas;
  }

  // O .xlsx é um ZIP com arquivos XML dentro.
  async function abrirZip(buffer) {
    const v = new DataView(buffer), arquivos = new Map();
    let fim = buffer.byteLength - 22;
    while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
    if (fim < 0) throw new Error(ERRO_XLS);
    let p = v.getUint32(fim + 16, true);
    for (let n = v.getUint16(fim + 10, true); n > 0; n--) {
      const metodo = v.getUint16(p + 10, true), tamanho = v.getUint32(p + 20, true), local = v.getUint32(p + 42, true);
      const nome = new TextDecoder().decode(new Uint8Array(buffer, p + 46, v.getUint16(p + 28, true)));
      arquivos.set(nome, { metodo, tamanho, local });
      p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return async (nome) => {
      const a = arquivos.get(nome);
      if (!a) return "";
      const inicio = a.local + 30 + v.getUint16(a.local + 26, true) + v.getUint16(a.local + 28, true);
      const dados = new Uint8Array(buffer, inicio, a.tamanho);
      if (a.metodo === 0) return new TextDecoder().decode(dados);
      return new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    };
  }

  const semXML = (t) => t.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|amp));/gi, (_, d, h, n) =>
    n ? { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[n.toLowerCase()] : String.fromCodePoint(d ? Number(d) : parseInt(h, 16)));
  const atributo = (tag, nome) => { const m = new RegExp(`\\s${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? semXML(m[1] ?? m[2]) : ""; };
  const tags = (xml, nome) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${nome}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${nome}>)`, "g"))].map((m) => ({ abre: m[1] || "", dentro: m[2] || "" }));
  // <rPh> guarda a pronúncia de textos em japonês e não faz parte do valor.
  const textos = (xml) => tags(xml.replace(/<(\w+:)?rPh[\s\S]*?<\/(\w+:)?rPh>/g, ""), "t").map((t) => semXML(t.dentro)).join("");
  const colunaDe = (ref) => [...ref.replace(/\d/g, "")].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
  // O Excel guarda datas como dias contados desde 30/12/1899.
  const dataDoExcel = (n, base1904) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n + (base1904 ? 1462 : 0)) * 86400000).toISOString().slice(0, 10);

  async function lerXLSX(buffer) {
    const abrir = await abrirZip(buffer);
    const livro = await abrir("xl/workbook.xml");
    if (!livro) throw new Error(ERRO_XLS);
    const base1904 = /date1904\s*=\s*["'](1|true)["']/.test(livro);
    const ligacoes = new Map(tags(await abrir("xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [atributo(r.abre, "Id"), atributo(r.abre, "Target")]));
    const partilhados = tags(await abrir("xl/sharedStrings.xml"), "si").map((s) => textos(s.dentro));
    const estilos = await abrir("xl/styles.xml");
    const formatos = new Map(tags(estilos, "numFmt").map((f) => [atributo(f.abre, "numFmtId"), atributo(f.abre, "formatCode")]));
    const ehData = tags(tags(estilos, "cellXfs")[0]?.dentro || "", "xf").map((x) => {
      const id = atributo(x.abre, "numFmtId"), codigo = (formatos.get(id) || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
      return (id >= 14 && id <= 17) || Number(id) === 22 || /[dy]/i.test(codigo);
    });
    const abas = [];
    for (const s of tags(livro, "sheet")) {
      const alvo = ligacoes.get(atributo(s.abre, "r:id")) || "";
      const xml = await abrir(alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo);
      const linhas = tags(xml, "row").map((r) => {
        const linha = [];
        let proxima = 0;
        for (const c of tags(r.dentro, "c")) {
          const ref = atributo(c.abre, "r"), col = ref ? colunaDe(ref) : proxima, tipo = atributo(c.abre, "t");
          proxima = col + 1;
          const v = semXML(tags(c.dentro, "v")[0]?.dentro || "");
          let valor = v;
          if (tipo === "s") valor = partilhados[v] ?? "";
          else if (tipo === "inlineStr") valor = textos(c.dentro);
          else if (tipo === "d") valor = v.slice(0, 10);
          else if (tipo === "b") valor = v === "1" ? "Sim" : "Não";
          else if (tipo !== "str" && tipo !== "e" && v !== "") valor = ehData[atributo(c.abre, "s") || 0] ? dataDoExcel(Number(v), base1904) : Number(v);
          linha[col] = typeof valor === "string" ? valor.trim() : valor;
        }
        return Array.from(linha, (x) => x ?? "");
      });
      abas.push(linhas);
    }
    // Fica com a aba que tem mais linhas, porque alguns relatórios trazem uma capa.
    return abas.reduce((a, b) => (b.length > a.length ? b : a), []);
  }

  async function lerPlanilha(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] === 0x50 && b[1] === 0x4b) return lerXLSX(buffer);
    if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error(ERRO_XLS);
    let texto;
    try { texto = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { texto = new TextDecoder("windows-1252").decode(b); }
    if (/^\s*(<|%PDF|\{\\rtf)/.test(texto)) throw new Error(ERRO_XLS);
    return lerCSV(texto);
  }

  const api = { lerPlanilha, lerCSV };
  if (typeof module !== "undefined") module.exports = api; else Object.assign(raiz, api);
})(globalThis);
