"""Monta o resumo do dia com dados do Sienge: o que está atrasado, o que espera autorização e o que vence.

Só faz consultas (GET). Não grava, não autoriza e não apaga nada no Sienge.

    python resumo_diario.py --demo        mostra um exemplo com dados inventados
    python resumo_diario.py               usa os dados de config.ini
    python resumo_diario.py --nao-abrir   só grava o arquivo, para rodar agendado
"""
import argparse
import base64
import configparser
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

PASTA = Path(__file__).resolve().parent
PAGINA = 200  # máximo que a API devolve por consulta
MAX_NOMES = 30  # fornecedores novos consultados por dia, para não gastar a cota do pacote gratuito
# No Sienge, um insumo cancelado já deixa o pedido inteiro como CANCELED, mesmo com outros a entregar.
SITUACOES = {"PENDING": "Pendente", "PARTIALLY_DELIVERED": "Entregue em parte", "CANCELED": "Com item cancelado"}
SOLICITACOES = {"PENDING": "Pendente", "PARTIALLY_ATTENDED": "Atendida em parte"}
EM_TESTE = "Em teste: confira com o Sienge."


class Parar(Exception):
    """Erro que impede todas as consultas, como senha errada."""


class SemAcesso(Exception):
    """Erro que atinge só uma parte do resumo."""


class SemRedirecionar(urllib.request.HTTPRedirectHandler):
    # Um redirecionamento levaria a senha para outro endereço.
    def redirect_request(self, *args):
        return None


class Sienge:
    def __init__(self, subdominio, usuario, senha, base="https://api.sienge.com.br"):
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.-]*", subdominio):
            raise Parar("O subdomínio do config.ini deve ser só o começo do endereço, como minhaempresa.")
        self.raiz = f"{base}/{subdominio}/public/api"
        self.chave = base64.b64encode(f"{usuario}:{senha}".encode()).decode()
        self.abrir = urllib.request.build_opener(SemRedirecionar).open
        self.consultas = 0

    def consultar(self, caminho, **filtros):
        url = f"{self.raiz}{caminho}"
        if filtros:
            url += "?" + urllib.parse.urlencode(filtros)
        pedido = urllib.request.Request(url, headers={"Authorization": f"Basic {self.chave}", "Accept": "application/json"})
        for tentativa in range(2):
            self.consultas += 1
            try:
                with self.abrir(pedido, timeout=120) as resposta:
                    return json.load(resposta)
            except urllib.error.HTTPError as erro:
                if erro.code == 401:
                    raise Parar("O Sienge recusou o usuário ou a senha. Confira o config.ini e se a senha do usuário de API não expirou.")
                if erro.code == 429:
                    raise Parar("O limite de consultas do Sienge acabou. Tente de novo mais tarde. No pacote gratuito, a cota volta no dia seguinte.")
                if erro.code == 403:
                    raise SemAcesso(f"O usuário de API não tem acesso a esta parte. Peça ao administrador para liberar: GET {re.sub(r'/[0-9]+$', '/{código}', caminho)}")
                if erro.code >= 500 and tentativa == 0:
                    time.sleep(3)
                    continue
                raise SemAcesso(f"O Sienge respondeu com o erro {erro.code}: {mensagem_do_erro(erro)}")
            except (urllib.error.URLError, TimeoutError, ConnectionError) as erro:
                if tentativa == 0:
                    time.sleep(3)
                    continue
                raise Parar(f"Não deu para falar com o Sienge. Confira a internet. Detalhe: {getattr(erro, 'reason', erro)}")
            except ValueError:
                raise SemAcesso("O Sienge respondeu num formato inesperado.")

    def listar(self, caminho, **filtros):
        itens = []
        while True:
            r = self.consultar(caminho, **filtros, limit=PAGINA, offset=len(itens))
            novos = r.get("results") or []
            itens += novos
            if not novos or len(itens) >= r.get("resultSetMetadata", {}).get("count", 0):
                return itens


def mensagem_do_erro(erro):
    try:
        r = json.load(erro)
        return r.get("clientMessage") or r.get("developerMessage") or "sem detalhe"
    except (ValueError, AttributeError):
        return "sem detalhe"


def reais(v):
    return "R$ " + f"{v or 0:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


def data(iso):
    return "/".join(reversed(iso[:10].split("-"))) if iso else ""


def fora(n, um, varios):
    return f" {n} {um if n == 1 else varios} {'ficou' if n == 1 else 'ficaram'} de fora." if n else ""


def quantos(n, um, varios):
    return f"{n} {um if n == 1 else varios}"


class Nomes:
    """Troca códigos de fornecedor e de obra por nomes, guardando os já consultados."""

    def __init__(self, api, arquivo):
        self.api, self.arquivo, self.novos, self.obras = api, arquivo, 0, None
        try:
            self.guardados = json.loads(arquivo.read_text("utf-8")) if arquivo else {}
        except (OSError, ValueError):
            self.guardados = {}

    def fornecedor(self, codigo):
        if codigo is None:
            return ""
        chave = str(codigo)
        if chave not in self.guardados:
            if self.novos >= MAX_NOMES:
                return f"Fornecedor {codigo}"
            self.novos += 1
            try:
                self.guardados[chave] = self.api.consultar(f"/v1/creditors/{int(codigo)}")["name"]
            except (SemAcesso, KeyError):
                self.novos = MAX_NOMES
                return f"Fornecedor {codigo}"
        return self.guardados[chave]

    def obra(self, codigo):
        if codigo is None:
            return ""
        if self.obras is None:
            try:
                self.obras = {o["id"]: o["name"] for o in self.api.listar("/v1/enterprises")}
            except SemAcesso:
                self.obras = {}
        return self.obras.get(codigo, f"Obra {codigo}")

    def guardar(self):
        if self.arquivo and self.novos:
            self.arquivo.write_text(json.dumps(self.guardados, ensure_ascii=False), "utf-8")


def coletar(api, hoje, cfg, nomes):
    """Devolve as partes do resumo: título, resumo em uma linha, colunas e linhas. Uma parte com erro não derruba as outras."""
    inicio = (hoje - dt.timedelta(days=cfg["periodo"])).isoformat()
    fim = hoje.isoformat()
    partes = []

    def parte(titulo, funcao):
        try:
            partes.append({"titulo": titulo, **funcao()})
        except SemAcesso as erro:
            partes.append({"titulo": titulo, "erro": str(erro)})

    pedidos = []
    erro_pedidos = None
    try:
        for situacao in SITUACOES:
            pedidos += api.listar("/v1/purchase-orders", startDate=inicio, endDate=fim, status=situacao)
    except SemAcesso as erro:
        erro_pedidos = erro

    def tabela_pedidos(lista, nota):
        if erro_pedidos:
            raise SemAcesso(str(erro_pedidos))
        lista = sorted(lista, key=lambda p: p.get("date") or "")
        return {
            "quantidade": len(lista), "resumo": reais(sum(p.get("totalAmount") or 0 for p in lista)),
            "nota": nota, "colunas": ["Pedido", "Data", "Situação", "Fornecedor", "Obra", "Valor"],
            "linhas": [[p.get("formattedPurchaseOrderId") or p.get("id"), data(p.get("date")), SITUACOES.get(p.get("status"), ""), nomes.fornecedor(p.get("supplierId")),
                        nomes.obra(p.get("buildingId")), reais(p.get("totalAmount"))] for p in lista]}

    periodo = f"Pedidos dos últimos {cfg['periodo']} dias."
    atrasados = [p for p in pedidos if p.get("deliveryLate")]
    autorizados = [p for p in atrasados if p.get("authorized")]
    parte("Pedidos com entrega atrasada", lambda: tabela_pedidos(autorizados, periodo + fora(len(atrasados) - len(autorizados), "não autorizado", "não autorizados")))
    abertos = [p for p in pedidos if not p.get("authorized")]
    esperando = [p for p in abertos if not p.get("disapproved") and p.get("consistent") == "CONSISTENT"]
    parte("Pedidos esperando autorização", lambda: tabela_pedidos(esperando, periodo + fora(len(abertos) - len(esperando), "reprovado ou com cadastro incompleto", "reprovados ou com cadastro incompleto")))

    def medicoes():
        lista = api.listar("/v1/supply-contracts/measurements/all", measurementStartDate=inicio, measurementEndDate=fim, authorization="N", consistency="S")
        lista.sort(key=lambda m: m.get("dueDate") or "9999")
        return {
            "nota": f"Medições dos últimos {cfg['periodo']} dias, só com cadastro completo.",
            "quantidade": len(lista), "resumo": reais(sum(m.get("netValue") or 0 for m in lista)),
            "colunas": ["Contrato", "Medição", "Empreiteiro", "Obra", "Vencimento", "Valor líquido"],
            "linhas": [[f"{m.get('documentId', '')} {m.get('contractNumber', '')}".strip(), m.get("measurementNumber"), nomes.fornecedor(m.get("contractSupplierId")),
                        nomes.obra(m.get("buildingId")), data(m.get("dueDate")), reais(m.get("netValue"))] for m in lista]}
    parte("Medições esperando autorização", medicoes)

    def solicitacoes():
        lista = []
        for situacao, nome in SOLICITACOES.items():
            lista += [{**s, "situacao": nome} for s in api.listar(
                "/v1/purchase-requests/all/items", startDate=inicio, endDate=fim, authorized="false", disapproved="false",
                purchaseRequestConsistency="CONSISTENT", purchaseRequestStatus=situacao)]
        lista.sort(key=lambda s: (s.get("purchaseRequestId") or 0, s.get("itemNumber") or 0))
        return {
            "quantidade": len(lista), "resumo": quantos(len({s.get("purchaseRequestId") for s in lista}), "solicitação", "solicitações"),
            "nota": f"Solicitações dos últimos {cfg['periodo']} dias, só com cadastro completo. As canceladas ficam de fora.",
            "colunas": ["Solicitação", "Item", "Situação", "Insumo", "Quantidade pedida"],
            "linhas": [[s.get("purchaseRequestId"), s.get("itemNumber"), s["situacao"], " ".join(filter(None, [s.get("productDescription"), s.get("detailDescription")])),
                        f"{s.get('quantity') or 0:g} {s.get('unitySymbol') or ''}".replace(".", ",").strip()] for s in lista]}
    parte("Itens de solicitação esperando autorização", solicitacoes)

    contas, erro_contas = [], None
    try:
        r = api.consultar("/bulk-data/v1/outcome", startDate=(hoje - dt.timedelta(days=cfg["dias_vencidas"])).isoformat(),
                          endDate=(hoje + dt.timedelta(days=cfg["dias_a_frente"])).isoformat(), selectionType="D",
                          correctionIndexerId=cfg["indexador"], correctionDate=fim, withBankMovements="false")
        contas = sorted((c for c in r.get("data") or [] if c.get("balanceAmount")), key=lambda c: c.get("dueDate") or "")
    except SemAcesso as erro:
        erro_contas = erro

    def tabela_contas(lista, nota):
        if erro_contas:
            raise SemAcesso(str(erro_contas))
        return {
            "quantidade": len(lista), "resumo": reais(sum(c["balanceAmount"] for c in lista)),
            "nota": nota, "colunas": ["Vencimento", "Credor", "Documento", "Título", "Autorizada", "Saldo"],
            "linhas": [[data(c.get("dueDate")), c.get("creditorName"), f"{c.get('documentIdentificationName') or ''} {c.get('documentNumber') or ''}".strip(),
                        f"{c.get('billId')}/{c.get('installmentId')}", "Sim" if c.get("authorizationStatus") == "S" else "Não", reais(c["balanceAmount"])] for c in lista]}
    parte(f"Contas que vencem até {data((hoje + dt.timedelta(days=cfg['dias_a_frente'])).isoformat())}", lambda: tabela_contas([c for c in contas if (c.get("dueDate") or "")[:10] >= fim], "Saldo das parcelas, com as previsões lançadas no contas a pagar."))
    parte("Contas vencidas em aberto", lambda: tabela_contas([c for c in contas if (c.get("dueDate") or "")[:10] < fim], f"Vencidas há até {cfg['dias_vencidas']} dias."))
    return partes


ESTILO = """body{margin:0;background:#f5f8f6;color:#072b24;font:17px/1.5 "Segoe UI",sans-serif}
header{background:#0c4a3e;color:#fff;padding:24px max(20px,calc((100% - 900px)/2))}h1{margin:0;font-size:32px;line-height:1.15}header p{margin:6px 0 0;color:#bfdccf}
main{max-width:900px;margin:0 auto;padding:12px 20px 60px}h2{margin:32px 0 0;font-size:22px}h2+p{margin:2px 0 8px}
.rolar{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:8px 12px 8px 0;border-bottom:1px solid #dde3df}
th:last-child,td:last-child{text-align:right;padding-right:0;white-space:nowrap}.erro{background:#dde3df;border-radius:8px;padding:12px 16px}"""


def montar_pagina(partes, agora, rodape, aviso=""):
    e = lambda v: html.escape("" if v is None else str(v))
    corpo = [f'<p class="erro">{e(aviso)}</p>'] if aviso else []
    for p in partes:
        corpo.append(f"<h2>{e(p['titulo'])}</h2>")
        if "erro" in p:
            corpo.append(f'<p class="erro">Não consultado. {e(p["erro"])}</p>')
        elif not p["quantidade"]:
            corpo.append(f"<p>Nada por aqui. {e(p['nota'])}</p>")
        else:
            corpo.append(f"<p><b>{p['quantidade']}</b>, {e(p['resumo'])}. {e(p['nota'])}</p><div class=\"rolar\"><table><thead><tr>"
                         + "".join(f'<th scope="col">{e(c)}</th>' for c in p["colunas"]) + "</tr></thead><tbody>"
                         + "".join("<tr>" + "".join(f"<td>{e(v)}</td>" for v in linha) + "</tr>" for linha in p["linhas"]) + "</tbody></table></div>")
    return (f'<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f"<title>Resumo do Sienge</title><style>{ESTILO}</style></head><body><header><h1>Resumo do Sienge</h1>"
            f"<p>{agora:%d/%m/%Y, %H:%M}. {e(rodape)}</p><p><b>{EM_TESTE}</b></p></header><main>{''.join(corpo)}</main></body></html>")


def ler_config(arquivo):
    ini = configparser.ConfigParser(interpolation=None)
    if not ini.read(arquivo, "utf-8-sig"):
        raise Parar("Falta o arquivo config.ini. Copie o config.exemplo.ini com esse nome e preencha.")
    if not ini.has_section("sienge"):
        raise Parar("O config.ini precisa começar com a linha [sienge].")
    s = ini["sienge"]
    cfg = {"subdominio": s.get("subdominio", "").strip(), "usuario": s.get("usuario", "").strip(), "senha": os.environ.get("SIENGE_SENHA") or s.get("senha", "").strip()}
    if not all(cfg.values()):
        raise Parar("Preencha subdominio, usuario e senha no config.ini.")
    for nome, padrao in (("dias_a_frente", 7), ("dias_vencidas", 60), ("periodo", 180), ("indexador", 1)):
        try:
            cfg[nome] = s.getint(nome, padrao)
        except ValueError:
            cfg[nome] = -1
        if not 0 <= cfg[nome] <= 3650:
            raise Parar(f"No config.ini, {nome} precisa ser um número inteiro de 0 a 3650.")
    return cfg


class Demo:
    """Responde com dados inventados, no mesmo formato da API."""

    consultas = 0

    def __init__(self, hoje):
        self.dia = lambda n: (hoje + dt.timedelta(days=n)).isoformat()

    def consultar(self, caminho, **_):
        if "creditors" in caminho:
            return {"name": {"1": "Cimentos Fictícios Ltda", "2": "Aço Inventado S.A.", "3": "Empreiteira Exemplo"}[caminho.rsplit("/", 1)[1]]}
        conta = lambda n, dias, credor, doc, valor, ok: {"dueDate": self.dia(dias), "creditorName": credor, "documentIdentificationName": "Nota Fiscal", "documentNumber": doc,
                                                          "billId": n, "installmentId": 1, "authorizationStatus": ok, "balanceAmount": valor}
        return {"data": [conta(501, -4, "Tintas de Teste", "88", 1250.5, "N"), conta(510, 0, "Blocos Exemplo", "1204", 9480.1, "S"),
                         conta(512, 3, "Concreteira Modelo", "733", 18750.0, "S"), conta(499, 2, "Locadora Fictícia", "12", 0, "S")]}

    def listar(self, caminho, **filtros):
        if "enterprises" in caminho:
            return [{"id": 10, "name": "Residencial Exemplo"}, {"id": 11, "name": "Galpão Modelo"}]
        if "measurements" in caminho:
            return [{"documentId": "CT", "contractNumber": "45", "measurementNumber": 4, "contractSupplierId": 3, "buildingId": 10, "dueDate": self.dia(6), "netValue": 32800.0}]
        if "purchase-requests" in caminho:
            return [] if filtros["purchaseRequestStatus"] != "PENDING" else [{"purchaseRequestId": 77, "itemNumber": 1, "productDescription": "Bloco cerâmico", "detailDescription": "14x19x39", "quantity": 4800.0, "unitySymbol": "un"}]
        if filtros["status"] == "CANCELED":
            return []
        if filtros["status"] == "PENDING":
            return [{"id": 1012, "date": self.dia(-20), "supplierId": 1, "buildingId": 10, "status": "PENDING", "totalAmount": 7600.0, "deliveryLate": True, "authorized": True, "consistent": "CONSISTENT"},
                    {"id": 1021, "date": self.dia(-2), "supplierId": 2, "buildingId": 11, "status": "PENDING", "totalAmount": 12340.9, "deliveryLate": False, "authorized": False, "consistent": "CONSISTENT"}]
        return [{"id": 1015, "date": self.dia(-15), "supplierId": 2, "buildingId": 10, "status": "PARTIALLY_DELIVERED", "totalAmount": 21450.0, "deliveryLate": True, "authorized": True, "consistent": "CONSISTENT"}]


def main(argv=None):
    opcoes = argparse.ArgumentParser(description="Monta o resumo do dia com dados do Sienge. Só consulta, não muda nada.")
    opcoes.add_argument("--demo", action="store_true", help="usa dados inventados, sem acessar o Sienge")
    opcoes.add_argument("--nao-abrir", action="store_true", help="não abre o resumo no navegador")
    opcoes.add_argument("--config", type=Path, default=PASTA / "config.ini", help="outro arquivo de configuração")
    opcoes.add_argument("--saida", type=Path, help="onde gravar o resumo")
    op = opcoes.parse_args(argv)
    saida = op.saida or PASTA / ("resumo-exemplo.html" if op.demo else "resumo-sienge.html")
    agora, partes, aviso, api = dt.datetime.now(), [], "", None
    try:
        if op.demo:
            api, cfg = Demo(agora.date()), {"periodo": 180, "dias_a_frente": 7, "dias_vencidas": 60, "indexador": 1}
        else:
            cfg = ler_config(op.config)
            api = Sienge(cfg["subdominio"], cfg["usuario"], cfg["senha"], os.environ.get("SIENGE_API_TESTE", "https://api.sienge.com.br"))
        nomes = Nomes(api, None if op.demo else op.config.with_name("nomes-guardados.json"))
        try:
            partes = coletar(api, agora.date(), cfg, nomes)
        finally:
            nomes.guardar()
    except Parar as erro:
        # Grava o aviso no lugar do resumo, para ninguém confundir o de ontem com o de hoje.
        aviso = f"O resumo de hoje não ficou pronto. {erro}"
    rodape = "Exemplo com dados inventados." if op.demo else f"{quantos(api.consultas if api else 0, 'consulta feita', 'consultas feitas')} ao Sienge."
    saida.write_text(montar_pagina(partes, agora, rodape, aviso), "utf-8")
    print(aviso or f"Resumo gravado em {saida}")
    print(EM_TESTE)
    for p in partes:
        print(f"- {p['titulo']}: " + (p["erro"] if "erro" in p else f"{p['quantidade']} ({p['resumo']})" if p["quantidade"] else "nada"))
    if not op.nao_abrir:
        webbrowser.open(saida.resolve().as_uri())
    return 1 if aviso or any("erro" in p for p in partes) else 0


if __name__ == "__main__":
    sys.exit(main())
