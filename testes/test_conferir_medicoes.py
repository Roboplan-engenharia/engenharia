"""Testa a conferência de medições contra um servidor local que imita a API do Sienge. Dados inventados."""
import contextlib
import datetime as dt
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sienge-api"))
import conferir_medicoes as m

HOJE = dt.date.today()
BR = f"{HOJE:%d/%m/%Y}"
ITEM = lambda n, qtd, medido, preco: {"id": n, "wbsCode": f"01.0{n}", "description": f"Serviço <{n}>", "unitOfMeasure": "m2", "quantity": qtd, "laborPrice": preco, "materialPrice": 0,
                                      "workItemId": n, "buildingAppropriations": [{"measuredQuantity": medido}]}
CONTRATO = lambda n, **k: {"documentId": "CT", "contractNumber": n, "contractType": "CONTRACTOR", "supplierName": f"=Empreiteira {n}", "status": "PENDING", "isAuthorized": True, "consistent": True,
                           "buildings": [{"buildingId": 100, "name": "Obra Um"}], **k}


class Falso(BaseHTTPRequestHandler):
    def do_POST(self):
        Falso.estado["vistos"].append(("POST", self.path))
        self.send_error(500)

    def do_GET(self):
        u, e = urlsplit(self.path), Falso.estado
        caminho, q = u.path.removeprefix("/obra-teste/public/api/v1/supply-contracts"), dict(parse_qsl(u.query))
        e["vistos"].append(("GET", caminho))
        numero = q.get("contractNumber")
        todos = {"/all": e["contratos"], "/buildings": [{"buildingId": 100, "constructUnits": [{"id": 1, "name": "Torre"}]}, {"buildingId": 999, "constructUnits": [{"id": 9}]}],
                 "/items": e["itens"], "/measurements/all": [x for x in e["medicoes"] if x["contractNumber"] == numero]}[caminho]
        i, n = int(q["offset"]), int(q["limit"])
        corpo = {"resultSetMetadata": {"count": len(todos)}, "results": todos[i:i + n]}
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(corpo).encode())

    def log_message(self, *a):
        pass


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servidor = ThreadingHTTPServer(("127.0.0.1", 0), Falso)
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()
        os.environ["SIENGE_API_TESTE"] = f"http://127.0.0.1:{cls.servidor.server_port}"
        os.environ["no_proxy"] = "127.0.0.1"

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.servidor.server_close()

    def setUp(self):
        self.estado = Falso.estado = {"vistos": [], "medicoes": [],
                                      "contratos": [CONTRATO("001/27"), CONTRATO("46"), CONTRATO("47", status="COMPLETED"), CONTRATO("48", isAuthorized=False)],
                                      "itens": [{"id": 1, "description": "Título"}, ITEM(2, 100, 60.5, 10.005), ITEM(3, 50, 0, 7)]}
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.pasta = Path(pasta.name)
        (self.pasta / "config.ini").write_text("[sienge]\nsubdominio=obra-teste\nusuario=x\nsenha=segredo\n", "utf-8")
        self.csv = self.pasta / "med.csv"

    def rodar(self, comando, *resto):
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            codigo = m.main([comando, *map(str, resto), "--config", str(self.pasta / "config.ini")])
        return codigo, saida.getvalue()

    def preencher(self, valores, codificacao="utf-8-sig"):
        """valores: {(contrato, item): (medido, data, vencimento)}"""
        self.csv.unlink(missing_ok=True)
        self.assertEqual(self.rodar("planilha", "--obra", 100, "--saida", self.csv)[0], 0)
        linhas = [l.split(";") for l in self.csv.read_text("utf-8-sig").splitlines()]
        for l in linhas[1:]:
            l[-3:] = valores.get((l[0], int(l[4])), ("", "", ""))
        self.csv.write_text("\r\n".join(";".join(l) for l in linhas), codificacao)

    def conferir(self):
        codigo, texto = self.rodar("conferir", self.csv, "--saida", self.pasta / "c.html", "--nao-abrir")
        pagina = self.pasta / "c.html"
        return codigo, texto, pagina.read_text("utf-8") if pagina.exists() else ""


class Conferencia(Base):
    def test_planilha_traz_so_o_que_da_para_medir(self):
        self.preencher({})
        texto = self.csv.read_text("utf-8-sig")
        self.assertIn("CT/001/27;100;'=Empreiteira 001/27;1;2;01.02 Serviço <2>;m2;100;60,5;39,5;", texto)
        self.assertEqual(texto.count("\n"), 4)  # cabeçalho, dois contratos, dois itens cada
        for fora in ("CT/47", "CT/48", "Título"):
            self.assertNotIn(fora, texto)
        codigo, aviso = self.rodar("planilha", "--obra", 100, "--saida", self.csv)
        self.assertEqual(codigo, 1)
        self.assertIn("já existe", aviso)

    def test_conferencia_certa(self):
        for codificacao in ("utf-8-sig", "cp1252"):
            self.preencher({("CT/001/27", 2): ("39,5", BR, BR), ("CT/001/27", 3): ("10,5", "", "")}, codificacao=codificacao)
            codigo, texto, pagina = self.conferir()
            self.assertEqual(codigo, 0, texto)
            self.assertIn("2 itens, R$ 468,70", texto)  # 39,5 x 10,005 = 395,20 e 10,5 x 7 = 73,50
            self.assertIn("Nada foi gravado", texto)
            self.assertIn("Serviço &lt;2&gt;", pagina)
            self.assertIn("Em teste", pagina)
            self.assertNotIn("segredo", pagina + texto)
        self.assertNotIn("POST", [v for v, _ in self.estado["vistos"]])

    def test_problemas_impedem(self):
        self.preencher({("CT/46", 2): ("39,6", BR, BR)})
        codigo, texto, pagina = self.conferir()
        self.assertEqual(codigo, 1)
        self.assertIn("passa do contrato em 0,1 m2", texto)
        self.assertIn("Corrija 1 problema", pagina)
        self.preencher({("CT/46", 2): ("1", BR, "01/01/2020")})
        self.assertIn("vencimento está antes", self.conferir()[1])
        self.preencher({("CT/46", 2): ("1", BR, BR)})
        for dias, espera in ((0, "Já existe uma medição"), (3, "data anterior à da última")):
            self.estado["medicoes"] = [{"contractNumber": "46", "measurementNumber": 1, "measurementDate": (HOJE + dt.timedelta(days=dias)).isoformat()}]
            codigo, texto, _ = self.conferir()
            self.assertEqual(codigo, 1)
            self.assertIn(espera, texto)
            self.assertIn("não finalizadas: 1", texto)
        self.estado["medicoes"], self.estado["itens"] = [], [ITEM(3, 50, 0, 7)]
        self.assertIn("não existe neste contrato", self.conferir()[1])
        self.estado["contratos"][1]["status"] = "RESCINDED"
        self.assertIn("rescindido", self.conferir()[1])
        del self.estado["contratos"][1]
        self.assertIn("não existe na obra", self.conferir()[1])

    def test_data_retroativa_vira_aviso(self):
        ontem = f"{HOJE - dt.timedelta(days=1):%d/%m/%Y}"
        for dia, avisa in ((ontem, True), (BR, False)):
            self.preencher({("CT/46", 2): ("1", dia, BR)})
            codigo, texto, _ = self.conferir()
            self.assertEqual(codigo, 0)
            self.assertEqual("parâmetro 249" in texto, avisa)

    def test_sem_ja_medido_avisa_sem_travar(self):
        self.estado["itens"] = [{**ITEM(2, 50, 0, 7), "buildingAppropriations": []}]
        for quantidade, espera in (("50", 0), ("50,1", 1)):
            self.preencher({("CT/46", 2): (quantidade, BR, BR)})
            codigo, texto, pagina = self.conferir()
            self.assertEqual(codigo, espera)
            self.assertIn("Atenção: 01.02 Serviço <2>: não deu para conferir o saldo", texto)
            self.assertIn("<td>?</td>", pagina)

    def test_item_sem_preco_e_pasta_que_nao_existe(self):
        self.estado["itens"] = [ITEM(2, 50, 0, 0)]
        self.preencher({("CT/46", 2): ("1", BR, BR)})
        self.assertIn("está sem preço no Sienge", self.conferir()[1])
        codigo, texto = self.rodar("conferir", self.csv, "--saida", self.pasta / "nada" / "c.html")
        self.assertEqual(codigo, 1)
        self.assertIn("não existe. Escolha outra", texto)

    def test_codigo_vazio_ou_com_letras(self):
        self.preencher({("CT/46", 2): ("1", BR, BR)})
        certo = self.csv.read_text("utf-8-sig")
        for coluna, trocado in (("Obra", "CT/46;;'=Empreiteira 46;1;2;"), ("Unidade", "CT/46;100;'=Empreiteira 46;Torre;2;"), ("Item", "CT/46;100;'=Empreiteira 46;1;2,0;")):
            self.csv.write_text(certo.replace("CT/46;100;'=Empreiteira 46;1;2;", trocado), "utf-8-sig")
            codigo, texto, _ = self.conferir()
            self.assertEqual(codigo, 1)
            self.assertIn(f"{coluna} precisa ter o código que veio na planilha", texto)
            self.assertNotIn("invalid", texto)

    def test_planilha_mal_preenchida(self):
        self.preencher({("CT/46", 2): ("1.500", BR, BR), ("CT/46", 3): ("-2", BR, "31/02/2027"), ("CT/001/27", 2): ("5", "", BR)})
        codigo, texto, _ = self.conferir()
        self.assertEqual(codigo, 1)
        for espera in ("dois jeitos", '"-2" não é uma quantidade', "CT/001/27: preencha Data da medição"):
            self.assertIn(espera, texto)

    def test_numeros(self):
        self.assertEqual([m.numero(t) for t in ("1.234,5", "1234,5678", "7")], [Decimal("1234.5"), Decimal("1234.5678"), 7])
        for ruim in ("1.234", "1.5", "1,23456", "2 m", "=1+1", ""):
            with self.assertRaises(ValueError, msg=ruim):
                m.numero(ruim)

    def test_demo_nao_usa_a_rede(self):
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            self.assertEqual(m.main(["demo", "--nao-abrir", "--saida", str(self.pasta / "d.html")]), 0)
        self.assertIn("passa do contrato em 3 m", saida.getvalue())
        self.assertEqual(self.estado["vistos"], [])


if __name__ == "__main__":
    unittest.main()
