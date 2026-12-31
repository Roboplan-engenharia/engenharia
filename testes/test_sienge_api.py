"""Testa o resumo contra um servidor local que imita a API do Sienge. Dados inventados."""
import base64
import contextlib
import datetime as dt
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sienge-api"))
import resumo_diario as r

HOJE = dt.date.today()
dia = lambda n: (HOJE + dt.timedelta(days=n)).isoformat()


class Falso(BaseHTTPRequestHandler):
    erros, vistos = {}, []

    def do_GET(self):
        u = urlsplit(self.path)
        caminho, q = u.path.removeprefix("/obra-teste/public/api"), dict(parse_qsl(u.query))
        Falso.vistos.append((caminho, q))
        certo = "Basic " + base64.b64encode("obra-teste-x:segredo%1".encode()).decode()
        codigo = 401 if self.headers["Authorization"] != certo else Falso.erros.get(caminho, 200)
        corpo = self.dados(caminho, q) if codigo == 200 else {"clientMessage": "não"}
        self.send_response(codigo)
        if codigo == 302:
            self.send_header("Location", "/roubo")
        self.end_headers()
        self.wfile.write(json.dumps(corpo).encode())

    def dados(self, caminho, q):
        if caminho == "/v1/purchase-orders":
            cancelado = [{"id": 950, "status": "CANCELED", "supplierId": 7, "deliveryLate": True, "authorized": True, "consistent": "CONSISTENT", "totalAmount": 1}]
            todos = cancelado if q["status"] == "CANCELED" else [] if q["status"] != "PENDING" else [
                {"id": i, "date": dia(-9), "supplierId": 7, "buildingId": 1, "totalAmount": 10, "deliveryLate": i < 205, "authorized": True, "consistent": "CONSISTENT"} for i in range(250)
            ] + [{"id": 900, "supplierId": 8, "authorized": False, "disapproved": d, "consistent": c, "totalAmount": 5} for d, c in ((False, "CONSISTENT"), (True, "CONSISTENT"), (False, "IN_INCLUSION"))]
        elif caminho == "/v1/enterprises":
            todos = [{"id": 1, "name": "Obra <b>Um</b>"}]
        elif caminho.startswith("/v1/creditors/"):
            return {"name": "Fornecedor " + caminho[-1]}
        elif caminho == "/bulk-data/v1/outcome":
            return {"data": [{"dueDate": dia(n), "creditorName": "C", "billId": 1, "installmentId": 1, "balanceAmount": v, "authorizationStatus": "S"} for n, v in ((-1, 100.1), (0, 200.2), (3, 0), (7, 0.2))]}
        elif caminho == "/v1/purchase-requests/all/items":
            todos = [{"purchaseRequestId": 1 if q["purchaseRequestStatus"] == "PENDING" else 2, "itemNumber": 1, "quantity": 3}]
        else:
            todos = []
        i, n = int(q["offset"]), int(q["limit"])
        return {"resultSetMetadata": {"count": len(todos)}, "results": todos[i:i + n]}

    def log_message(self, *a):
        pass


class Resumo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servidor = ThreadingHTTPServer(("127.0.0.1", 0), Falso)
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()
        os.environ["SIENGE_API_TESTE"] = f"http://127.0.0.1:{cls.servidor.server_port}"
        os.environ["no_proxy"] = "127.0.0.1"
        r.time.sleep = lambda s: None

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.servidor.server_close()

    def setUp(self):
        Falso.erros, Falso.vistos = {}, []
        self.pasta = tempfile.TemporaryDirectory()
        self.addCleanup(self.pasta.cleanup)

    def rodar(self, senha="segredo%1"):
        p = Path(self.pasta.name)
        (p / "config.ini").write_text(f"[sienge]\nsubdominio=obra-teste\nusuario=obra-teste-x\nsenha={senha}\n", "utf-8")
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            codigo = r.main(["--config", str(p / "config.ini"), "--saida", str(p / "r.html"), "--nao-abrir"])
        return codigo, saida.getvalue(), (p / "r.html").read_text("utf-8")

    def test_resumo_completo(self):
        codigo, texto, pagina = self.rodar()
        self.assertEqual(codigo, 0, texto)
        self.assertIn("entrega atrasada: 206 (R$ 2.051,00)", texto)
        self.assertIn("Pedidos esperando autorização: 1 (R$ 5,00)", texto)
        self.assertIn(": 2 (R$ 200,40)", texto)
        self.assertIn("vencidas em aberto: 1 (R$ 100,10)", texto)
        self.assertIn("Obra &lt;b&gt;Um&lt;/b&gt;", pagina)
        self.assertIn("Com item cancelado", pagina)
        self.assertIn("solicitação esperando autorização: 2 (2 solicitações)", texto)
        self.assertIn("Atendida em parte", pagina)
        self.assertIn("2 reprovados ou com cadastro incompleto ficaram de fora", pagina)
        self.assertIn("Em teste: confira com o Sienge", pagina)
        self.assertNotIn("segredo", pagina + texto)
        # O nome de cada fornecedor é consultado uma vez e fica guardado para o dia seguinte.
        self.assertEqual(sum("/creditors/" in c for c, _ in Falso.vistos), 2)
        Falso.vistos = []
        self.rodar()
        self.assertEqual(sum("/creditors/" in c for c, _ in Falso.vistos), 0)

    def test_parte_sem_acesso_nao_derruba_as_outras(self):
        Falso.erros = {"/v1/supply-contracts/measurements/all": 403}
        codigo, texto, pagina = self.rodar()
        self.assertEqual(codigo, 1)
        self.assertIn("GET /v1/supply-contracts/measurements/all", pagina)
        self.assertIn("206", texto)

    def test_erros_gerais_viram_aviso(self):
        self.assertIn("recusou o usuário", self.rodar(senha="errada")[2])
        Falso.erros = {"/v1/purchase-orders": 429}
        self.assertIn("limite de consultas", self.rodar()[2])

    def test_nao_segue_redirecionamento(self):
        Falso.erros = {"/v1/purchase-orders": 302}
        self.rodar()
        self.assertNotIn("/roubo", [c for c, _ in Falso.vistos])

    def test_demo_nao_usa_a_rede(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(r.main(["--demo", "--nao-abrir", "--saida", str(Path(self.pasta.name) / "d.html")]), 0)
        self.assertEqual(Falso.vistos, [])


if __name__ == "__main__":
    unittest.main()
