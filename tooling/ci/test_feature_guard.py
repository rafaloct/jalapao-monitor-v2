import tempfile
import unittest
from pathlib import Path

from feature_guard import verificar


def f(id, status="ativa", ancoras=None, **kw):
    return {"id": id, "nome": id, "status": status, "ancoras": ancoras or [], **kw}


class GuardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = Path(self.tmp.name)
        (self.raiz / "tela.dart").write_text("Botao(onPressed: abrir)")

    def tearDown(self):
        self.tmp.cleanup()

    def test_ativa_com_ancora_presente(self):
        self.assertEqual(verificar([f("a", ancoras=[{"arquivo": "tela.dart", "contem": "Botao("}])], self.raiz), [])

    def test_ponto_de_entrada_sumiu(self):
        e = verificar([f("a", ancoras=[{"arquivo": "tela.dart", "contem": "OutroBotao("}])], self.raiz)
        self.assertIn("ponto de entrada sumiu", e[0])

    def test_arquivo_sumiu(self):
        e = verificar([f("a", ancoras=[{"arquivo": "nao.dart", "contem": "x"}])], self.raiz)
        self.assertIn("arquivo sumiu", e[0])

    def test_superada_precisa_dizer_por_que(self):
        self.assertIn("superada_por", verificar([f("a", status="superada")], self.raiz)[0])
        self.assertEqual(verificar([f("a", status="superada", superada_por="b (#300)")], self.raiz), [])

    def test_apagar_do_inventario_falha(self):
        base = [f("a", status="superada", superada_por="x"), f("b", status="superada", superada_por="y")]
        e = verificar([base[0]], self.raiz, base)
        self.assertEqual(len(e), 1)
        self.assertIn("apagada do inventário", e[0])

    def test_id_repetido_e_status_invalido(self):
        e = verificar([f("a", status="superada", superada_por="x"), f("a", status="talvez")], self.raiz)
        self.assertTrue(any("repetido" in x for x in e))
        self.assertTrue(any("inválido" in x for x in e))


if __name__ == "__main__":
    unittest.main()
