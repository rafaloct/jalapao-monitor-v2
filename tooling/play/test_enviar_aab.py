import io, json, sys, unittest, urllib.error, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import enviar_aab as m


class Resp(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *a): return False


class Fake:
    def __init__(self, falhar_em=None):
        self.chamadas, self.falhar_em = [], falhar_em
    def __call__(self, req, timeout=0):
        url, metodo = req.full_url, req.get_method()
        self.chamadas.append((metodo, url.split("/applications/")[1], req.get_header("Content-type"), req.data))
        if self.falhar_em and self.falhar_em in url:
            raise urllib.error.HTTPError(url, 403, "x", {}, io.BytesIO(b'{"error":"sem permissao"}'))
        if url.endswith("/edits"): return Resp(b'{"id":"E1"}')
        if "bundles" in url: return Resp(b'{"versionCode": 7}')
        return Resp(b"{}")


class T(unittest.TestCase):
    def test_fluxo_completo(self):
        f = Fake()
        c = m.enviar("tok", "org.x", b"AAB", "internal", "draft", "1.0.0 (7)", abrir=f)
        self.assertEqual(c, 7)
        self.assertEqual([(a, b) for a, b, *_ in f.chamadas], [
            ("POST", "org.x/edits"),
            ("POST", "org.x/edits/E1/bundles?uploadType=media"),
            ("PUT", "org.x/edits/E1/tracks/internal"),
            ("POST", "org.x/edits/E1:commit?changesNotSentForReview=true"),
        ])
        self.assertEqual(f.chamadas[1][2], "application/octet-stream")
        self.assertEqual(f.chamadas[1][3], b"AAB")
        corpo = json.loads(f.chamadas[2][3])
        self.assertEqual(corpo, {"track": "internal", "releases": [{"name": "1.0.0 (7)", "versionCodes": ["7"], "status": "draft"}]})

    def test_erro_da_api_vira_mensagem(self):
        with self.assertRaises(SystemExit) as ctx:
            m.enviar("tok", "org.x", b"A", "internal", "draft", "n", abrir=Fake(falhar_em="bundles"))
        self.assertIn("HTTP 403", str(ctx.exception))

    def test_sem_token(self):
        import os
        os.environ.pop("PLAY_ACCESS_TOKEN", None)
        with self.assertRaises(SystemExit):
            m.main(["--pacote", "org.x", "--aab", __file__, "--nome", "n"])


if __name__ == "__main__":
    unittest.main()
