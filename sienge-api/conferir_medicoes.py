"""Confere medições de contrato numa planilha com os dados do Sienge, antes de lançar.

    python conferir_medicoes.py demo                      mostra uma conferência com dados inventados
    python conferir_medicoes.py planilha --obra 100       cria a planilha com os contratos da obra
    python conferir_medicoes.py conferir medicoes.csv     mostra como ficaria cada medição

Só faz consultas (GET). Ainda não grava nada no Sienge.
"""
import argparse
import csv
import datetime as dt
import html
import io
import os
import re
import sys
import webbrowser
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from resumo_diario import EM_TESTE, ESTILO, PASTA, Parar, SemAcesso, Sienge, data, ler_config, quantos, reais

COLUNAS = ["Contrato", "Obra", "Empreiteiro", "Unidade", "Item", "Serviço", "Un", "Contratado", "Já medido", "Falta medir",
           "Medido agora", "Data da medição", "Vencimento"]
CONTRATO, MEDICOES = "/v1/supply-contracts", "/v1/supply-contracts/measurements"
ENCERRADOS = {"FULLY_MEASURED": "todo medido", "RESCINDED": "rescindido", "COMPLETED": "concluído"}


def numero(texto):
    """Lê 1.234,5 ou 1234,5. Recusa 1.234 e 1.5, porque não dá para saber se o ponto separa milhar ou decimal."""
    t = texto.strip()
    if "." in t and "," not in t:
        raise ValueError(f'"{t}" pode ser lido de dois jeitos. Use vírgula para decimal e não use ponto')
    if not re.fullmatch(r"(\d+|\d{1,3}(\.\d{3})+)(,\d+)?", t):
        raise ValueError(f'"{t}" não é uma quantidade')
    n = Decimal(t.replace(".", "").replace(",", "."))
    if n != round(n, 4):
        raise ValueError(f'"{t}" tem mais de 4 casas decimais')
    return n


def decimal(v):
    return Decimal(str(v or 0))


def codigo(coluna, texto):
    if not re.fullmatch(r"[0-9]+", texto):
        raise ValueError(f"{coluna} precisa ter o código que veio na planilha" + (f', e não "{texto}"' if texto else ". Está vazio"))
    return int(texto)


def br(n):
    return f"{n:.4f}".rstrip("0").rstrip(".").replace(".", ",")


def ler_data(texto):
    t = texto.strip()
    try:
        return dt.datetime.strptime(t, "%Y-%m-%d" if re.match(r"\d{4}-", t) else "%d/%m/%Y").date()
    except ValueError:
        raise ValueError(f'"{t}" não é uma data. Escreva como 31/01/2027')


def partes_do_contrato(texto):
    documento, _, contrato = texto.partition("/")
    if not documento or not contrato:
        raise Parar(f'Contrato "{texto}" fora do padrão. Escreva o documento e o número, como CT/45.')
    return documento, contrato


def ja_medido(item):
    """Soma o que já foi medido em cada apropriação. Devolve None quando o Sienge não informa."""
    partes = [a.get("measuredQuantity") for a in item.get("buildingAppropriations") or []]
    return sum(map(decimal, partes)) if partes and None not in partes else None


def itens_da_unidade(api, chave, unidade):
    """Só os itens que aceitam medição. Títulos e grupos do contrato ficam de fora."""
    lista = api.listar(f"{CONTRATO}/items", **chave, buildingUnitId=unidade)
    return {i["id"]: i for i in lista if i.get("workItemId") is not None or i.get("resourceId") is not None}


def nome_do_item(item):
    return " ".join(filter(None, [item.get("wbsCode"), item.get("description"), item.get("detailDescription")]))


# Planilha

def contratos_da_obra(api, obra, hoje):
    lista = api.listar(f"{CONTRATO}/all", contractStartDate="2000-01-01", contractEndDate=hoje.isoformat(), buildingId=obra, authorization="T", consistency="T")
    return {f"{c['documentId']}/{c['contractNumber']}": c for c in lista}


def impedimentos(c):
    """Por que este contrato não pode receber medição."""
    motivos = []
    if c.get("contractType") != "CONTRACTOR":
        motivos.append("Não é um contrato com empreiteiro ou fornecedor.")
    if not c.get("isAuthorized") or not c.get("consistent") or c.get("statusApproval") == "DISAPPROVED":
        motivos.append("O contrato não está autorizado ou está com o cadastro incompleto.")
    if c.get("status") in ENCERRADOS:
        motivos.append(f"O contrato está {ENCERRADOS[c['status']]}.")
    return motivos


def montar_planilha(api, obra, escolhidos, hoje):
    linhas, achados = [], set()
    for nome, c in contratos_da_obra(api, obra, hoje).items():
        if impedimentos(c) or (escolhidos and nome not in escolhidos):
            continue
        achados.add(nome)
        chave = {"documentId": c["documentId"], "contractNumber": c["contractNumber"]}
        for o in api.listar(f"{CONTRATO}/buildings", **chave):
            if o.get("buildingId") != obra:
                continue
            for unidade in o.get("constructUnits") or []:
                for i in itens_da_unidade(api, {**chave, "buildingId": obra}, unidade["id"]).values():
                    contratado, medido = decimal(i.get("quantity")), ja_medido(i)
                    linhas.append([nome, obra, c.get("supplierName"), unidade["id"], i["id"], nome_do_item(i), i.get("unitOfMeasure"), br(contratado),
                                   "" if medido is None else br(medido), "" if medido is None else br(contratado - medido), "", "", ""])
    if faltam := set(escolhidos) - achados:
        raise Parar(f"Não achei contrato autorizado e em andamento nesta obra: {', '.join(sorted(faltam))}.")
    if not linhas:
        raise Parar("Não achei contrato autorizado e em andamento nesta obra. Confira o código da obra.")
    return linhas


def sem_formula(v):
    # O Excel executaria um texto que começa com estes sinais.
    t = "" if v is None else str(v)
    return "'" + t if t[:1] in ("=", "+", "-", "@", "\t", "\r") else t


def gravar_planilha(linhas, arquivo):
    if arquivo.exists():
        raise Parar(f"{arquivo} já existe e pode ter quantidades preenchidas. Mude o nome dele ou escolha outro com --saida.")
    with arquivo.open("w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f, delimiter=";").writerows([COLUNAS, *([sem_formula(v) for v in linha] for linha in linhas)])


def ler_planilha(arquivo):
    """Devolve { contrato e obra: {data, vencimento, itens} } só com o que foi medido agora. Junta todos os erros."""
    try:
        bruto = arquivo.read_bytes()
    except OSError:
        raise Parar(f"Não consegui abrir {arquivo}.")
    try:
        texto = bruto.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = bruto.decode("cp1252", "replace")  # é assim que o Excel no Windows salva CSV
    tabela = csv.DictReader(io.StringIO(texto, newline=""), delimiter=";")
    if faltam := [c for c in COLUNAS if c not in (tabela.fieldnames or [])]:
        raise Parar(f"A planilha precisa ser CSV separado por ponto e vírgula. Não achei: {', '.join(faltam)}.")
    lote, erros = {}, []
    for n, linha in enumerate(tabela, 2):
        campo = lambda c: (linha[c] or "").strip()
        if not campo("Medido agora"):
            continue
        try:
            quantidade = numero(campo("Medido agora"))
            if not quantidade:
                continue
            documento, contrato = partes_do_contrato(campo("Contrato"))
            obra, unidade, item = (codigo(c, campo(c)) for c in ("Obra", "Unidade", "Item"))
            m = lote.setdefault((documento, contrato, obra), {"datas": set(), "vencimentos": set(), "itens": {}})
            if campo("Data da medição"):
                m["datas"].add(ler_data(campo("Data da medição")))
            if campo("Vencimento"):
                m["vencimentos"].add(ler_data(campo("Vencimento")))
            if (unidade, item) in m["itens"]:
                raise ValueError(f"o item {item} aparece duas vezes")
            m["itens"][unidade, item] = quantidade
        except (ValueError, Parar) as erro:
            erros.append(f"Linha {n}: {str(erro).rstrip('.')}.")
    for (documento, contrato, _), m in lote.items():
        for campo, nome in (("datas", "Data da medição"), ("vencimentos", "Vencimento")):
            if len(m[campo]) != 1:
                erros.append(f"{documento}/{contrato}: {'preencha' if not m[campo] else 'use uma só'} {nome}, em pelo menos uma linha medida.")
    if erros:
        raise Parar("Corrija a planilha:\n- " + "\n- ".join(erros))
    if not lote:
        raise Parar('Nenhuma quantidade na coluna "Medido agora".')
    return {k: {"data": m["datas"].pop(), "vencimento": m["vencimentos"].pop(), "itens": m["itens"]} for k, m in lote.items()}


# Conferência

def conferir(api, lote, hoje):
    """Compara a planilha com o Sienge de agora. Só consulta."""
    folhas, obras = [], {o: contratos_da_obra(api, o, hoje) for o in sorted({o for _, _, o in lote})}
    for (documento, contrato, obra), m in lote.items():
        chave = {"documentId": documento, "contractNumber": contrato, "buildingId": obra}
        c = obras[obra].get(f"{documento}/{contrato}")
        if not c:
            raise Parar(f"O contrato {documento}/{contrato} não existe na obra {obra}. Confira a planilha.")
        problemas, avisos, linhas = impedimentos(c), [], []
        if m["vencimento"] < m["data"]:
            problemas.append("O vencimento está antes da data da medição.")
        if m["data"] > hoje:
            avisos.append("A data da medição está no futuro.")
        elif m["data"] < hoje:
            avisos.append("A data da medição é anterior a hoje. Dependendo da configuração (parâmetro 249), o Sienge pode recusar.")
        if m["vencimento"] < hoje:
            avisos.append("O vencimento já passou.")

        anteriores = api.listar(f"{MEDICOES}/all", **chave, authorization="T", consistency="T")
        ultima = max((a["measurementDate"][:10] for a in anteriores if a.get("measurementDate")), default="")
        if ultima == m["data"].isoformat():
            problemas.append(f"Já existe uma medição com a data {data(ultima)}. Ela pode ser esta mesma, já lançada.")
        elif ultima > m["data"].isoformat():
            problemas.append(f"O Sienge não aceita data anterior à da última medição, de {data(ultima)}.")
        if abertas := sorted(a["measurementNumber"] for a in anteriores if not a.get("finalized")):
            avisos.append(f"Medições ainda não finalizadas: {', '.join(map(str, abertas))}. Dependendo da configuração (parâmetro 791), o Sienge pode recusar uma nova. Confira também o saldo: não sabemos se o já medido inclui essas medições.")

        unidades = {u: itens_da_unidade(api, chave, u) for u in sorted({u for u, _ in m["itens"]})}
        total = Decimal(0)
        for (unidade, codigo), agora in m["itens"].items():
            item = unidades[unidade].get(codigo)
            if not item:
                problemas.append(f"O item {codigo} da unidade {unidade} não existe neste contrato ou não aceita medição.")
                continue
            contratado, antes, nome = decimal(item.get("quantity")), ja_medido(item), nome_do_item(item)
            if antes is None:
                avisos.append(f"{nome}: não deu para conferir o saldo, porque o Sienge não informa o já medido em obra com apropriação no nível da obra. Confira o saldo na tela do Sienge.")
                if agora > contratado:
                    problemas.append(f"{nome}: a quantidade medida agora é maior que a do contrato inteiro.")
            elif antes + agora > contratado + Decimal("0.0001") * len(item["buildingAppropriations"]):
                problemas.append(f"{nome}: passa do contrato em {br(antes + agora - contratado)} {item.get('unitOfMeasure') or ''}.".replace(" .", "."))
            # O Sienge arredonda material e mão de obra em separado.
            valor = sum((decimal(item.get(p)) * agora).quantize(Decimal("0.01"), ROUND_HALF_UP) for p in ("materialPrice", "laborPrice"))
            if not decimal(item.get("materialPrice")) + decimal(item.get("laborPrice")):
                avisos.append(f"{nome}: está sem preço no Sienge, por isso o valor saiu zerado.")
            total += valor
            linhas.append({"unidade": unidade, "item": codigo, "nome": nome, "un": item.get("unitOfMeasure") or "", "contratado": contratado, "antes": antes, "agora": agora, "valor": valor})
        obra_nome = next((o.get("name") for o in c.get("buildings") or [] if o.get("buildingId") == obra), None) or f"Obra {obra}"
        folhas.append({"contrato": f"{documento}/{contrato}", "empreiteiro": c.get("supplierName") or "", "obra": obra_nome, "chave": chave, "data": m["data"], "vencimento": m["vencimento"],
                       "linhas": linhas, "total": total, "problemas": problemas, "avisos": avisos})
    return folhas


def montar_conferencia(folhas, agora, exemplo):
    e = lambda v: html.escape("" if v is None else str(v))
    problemas = sum(len(f["problemas"]) for f in folhas)
    corpo = [f'<p class="erro"><b>Nada foi gravado no Sienge.</b> ' + (f"Corrija {quantos(problemas, 'problema', 'problemas')} e confira de novo." if problemas
             else "Confira cada linha e lance no Sienge pela tela.") + "</p>"]
    for f in folhas:
        corpo.append(f"<h2>{e(f['contrato'])}, {e(f['empreiteiro'])}</h2><p>{e(f['obra'])}. Medição de {f['data']:%d/%m/%Y}, vencimento em {f['vencimento']:%d/%m/%Y}. <b>{reais(f['total'])}</b>, sem impostos, retenções e descontos.</p>")
        for titulo, lista in (("Problema", f["problemas"]), ("Atenção", f["avisos"])):
            corpo += [f'<p class="erro"><b>{titulo}:</b> {e(p)}</p>' for p in lista]
        corpo.append('<div class="rolar"><table><thead><tr>' + "".join(f'<th scope="col">{c}</th>' for c in ("Serviço", "Contratado", "Já medido", "Agora", "Vai faltar", "Valor")) + "</tr></thead><tbody>")
        for l in f["linhas"]:
            falta = "" if l["antes"] is None else br(l["contratado"] - l["antes"] - l["agora"])
            valores = [l["nome"], f"{br(l['contratado'])} {l['un']}", "?" if l["antes"] is None else br(l["antes"]), br(l["agora"]), falta, reais(l["valor"])]
            corpo.append("<tr>" + "".join(f"<td>{e(v)}</td>" for v in valores) + "</tr>")
        corpo.append("</tbody></table></div>")
    rodape = "Exemplo com dados inventados." if exemplo else "Simulação com os dados do Sienge neste momento."
    return (f'<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conferência das medições</title>'
            f"<style>{ESTILO}</style></head><body><header><h1>Conferência das medições</h1><p>{agora:%d/%m/%Y, %H:%M}. {rodape}</p><p><b>{EM_TESTE}</b></p></header><main>{''.join(corpo)}</main></body></html>")


def resumir(folhas):
    for f in folhas:
        print(f"- {f['contrato']}, {f['empreiteiro']}: {quantos(len(f['linhas']), 'item', 'itens')}, {reais(f['total'])}")
        for titulo, lista in (("PROBLEMA", f["problemas"]), ("Atenção", f["avisos"])):
            for p in lista:
                print(f"  {titulo}: {p}")


class Demo:
    """Responde com dados inventados, no mesmo formato da API."""

    ITENS = [{"id": 1, "wbsCode": "01", "description": "Alvenaria"},
             {"id": 2, "wbsCode": "01.01", "description": "Alvenaria de bloco 14 cm", "unitOfMeasure": "m2", "quantity": 1200, "laborPrice": 38.5, "workItemId": 1, "buildingAppropriations": [{"measuredQuantity": 640}]},
             {"id": 3, "wbsCode": "01.02", "description": "Verga e contraverga", "unitOfMeasure": "m", "quantity": 180, "laborPrice": 21.9, "workItemId": 2, "buildingAppropriations": [{"measuredQuantity": 175}]}]
    CONTRATO = {"documentId": "CT", "contractNumber": "45", "contractType": "CONTRACTOR", "supplierName": "Empreiteira Exemplo", "status": "PARTIALLY_MEASURED", "isAuthorized": True, "consistent": True,
                "buildings": [{"buildingId": 100, "name": "Residencial Exemplo"}]}

    def consultar(self, caminho, **_):
        return self.CONTRATO

    def listar(self, caminho, **_):
        if caminho.endswith("measurements/all"):
            return []
        if caminho.endswith("/buildings"):
            return [{"buildingId": 100, "constructUnits": [{"id": 1, "name": "Torre A"}]}]
        return [self.CONTRATO] if caminho.endswith("/all") else self.ITENS


def mostrar(folhas, saida, exemplo, abrir):
    saida.write_text(montar_conferencia(folhas, dt.datetime.now(), exemplo), "utf-8")
    resumir(folhas)
    print(f"Nada foi gravado no Sienge. Conferência em {saida}\n{EM_TESTE}")
    if abrir:
        webbrowser.open(saida.resolve().as_uri())
    return 1 if any(f["problemas"] for f in folhas) else 0


def main(argv=None):
    opcoes = argparse.ArgumentParser(description="Confere medições de contrato com os dados do Sienge. Não grava nada.")
    comandos = opcoes.add_subparsers(dest="comando", required=True)
    base = argparse.ArgumentParser(add_help=False)
    base.add_argument("--config", type=Path, default=PASTA / "config.ini", help="outro arquivo de configuração")
    demo = comandos.add_parser("demo", help="mostra uma conferência com dados inventados")
    p = comandos.add_parser("planilha", parents=[base], help="cria a planilha para preencher")
    p.add_argument("--obra", type=int, required=True, help="código da obra")
    p.add_argument("--contrato", action="append", default=[], help="só este contrato, como CT/45. Pode repetir")
    p.add_argument("--saida", type=Path, help="nome da planilha")
    c = comandos.add_parser("conferir", parents=[base], help="mostra como ficaria cada medição")
    for x in (demo, c):
        x.add_argument("--saida", type=Path, default=PASTA / "conferencia-medicoes.html", help="onde gravar a conferência")
        x.add_argument("--nao-abrir", action="store_true", help="não abre a conferência no navegador")
    c.add_argument("arquivo", type=Path, help="planilha preenchida")
    op, hoje = opcoes.parse_args(argv), dt.date.today()
    try:
        if op.saida and not op.saida.parent.is_dir():
            raise Parar(f"A pasta {op.saida.parent} não existe. Escolha outra em --saida.")
        if op.comando == "demo":
            lote = {("CT", "45", 100): {"data": hoje, "vencimento": hoje + dt.timedelta(days=10), "itens": {(1, 2): Decimal("212.5"), (1, 3): Decimal(8)}}}
            folhas = conferir(Demo(), lote, hoje)
            mostrar(folhas, op.saida, True, not op.nao_abrir)
            return 0
        cfg = ler_config(op.config)
        api = Sienge(cfg["subdominio"], cfg["usuario"], cfg["senha"], os.environ.get("SIENGE_API_TESTE", "https://api.sienge.com.br"))
        if op.comando == "planilha":
            for nome in op.contrato:
                partes_do_contrato(nome)
            saida = op.saida or Path(f"medicoes-obra-{op.obra}-{hoje.isoformat()}.csv")
            linhas = montar_planilha(api, op.obra, op.contrato, hoje)
            gravar_planilha(linhas, saida)
            print(f"{quantos(len(linhas), 'item', 'itens')} em {saida}. Preencha Medido agora, Data da medição e Vencimento.")
            return 0
        return mostrar(conferir(api, ler_planilha(op.arquivo), hoje), op.saida, False, not op.nao_abrir)
    except (Parar, SemAcesso) as erro:
        print(erro)
        return 1


if __name__ == "__main__":
    sys.exit(main())
