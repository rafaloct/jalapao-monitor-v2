import contextlib
import io
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import infra_guard
from infra_guard import problemas, verificar

# Montados em partes: este arquivo também passa pela guarda.
IP = ".".join(["93", "184", "215", "14"])
IP6 = ":".join(["2606", "4700", "", "1111"])
ROOT = "root" + "@"
CHAVE = "~/" + ".ssh/" + "id_" + "ed25519_x"


class RegrasTest(unittest.TestCase):
    def test_reprova(self):
        for linha, tipo in [
            (f"host ipex (`{IP}`)", "IP público"),
            (f"http://{IP}:8090/_/", "IP público"),
            (f"Aponta para {IP}.", "IP público"),
            (f"AAAA {IP6}", "IP público"),
            (f"ssh {ROOT}{IP}", "acesso root a servidor"),
            (f"ssh {ROOT}servidor.exemplo.org", "acesso root a servidor"),
            (f"ssh -i {CHAVE} x", "caminho ou nome de chave"),
            ("valor em /root" + "/.minha-api-key", "caminho ou nome de chave"),
            ("ver /root" + "/secrets/hub", "caminho ou nome de chave"),
        ]:
            with self.subTest(tipo=tipo, linha=linha[:12]):
                self.assertIn(tipo, problemas(linha))

    def test_aceita(self):
        for linha in [
            "http://127.0.0.1:8090 e 0.0.0.0:3000",
            "10.0.0.5, 172.18.0.2, 192.168.0.10, 100.64.0.1",
            "documentação: 203.0.113.7",
            "dns 8.8.8.8",
            "Cloudflare 104.21.36.248 e 172.67.201.103",
            'spec_version="1.0.0.0"',
            "ssh " + ROOT + "<IP_DO_HOST>",
            "ssh " + ROOT + "$HOST",
            ROOT + "localhost",
            "versão 2.3.7 e 1.2.3.4.5",
            "2026-12-25T12:30:45",
            "300.1.2.3",
            "~/.ssh/known_hosts",
            "o campo id_reserva",
        ]:
            with self.subTest(linha=linha):
                self.assertEqual(problemas(linha), [])

    def test_excecao_exige_motivo(self):
        self.assertEqual(problemas(f"{IP}  # infra-ok: IP público do provedor"), [])
        self.assertTrue(problemas(f"{IP}  # infra-ok:"))
        self.assertTrue(problemas(f"<!-- {IP} infra-ok: -->"))

    def test_so_linhas_acrescentadas_com_numero_certo(self):
        diff = (
            "diff --git a/x.md b/x.md\n--- a/x.md\n+++ b/x.md\n"
            f"@@ -3,2 +3,2 @@\n contexto {IP}\n-antes {IP}\n+depois {IP}\n"
        )
        self.assertEqual(verificar(diff), [("x.md", 4, "IP público")])

    def test_conteudo_parecido_com_cabecalho(self):
        diff = f"diff --git a/x b/x\n+++ b/x\n@@ -0,0 +1,2 @@\n+++ b/falso {IP}\n+{IP}\n"
        self.assertEqual([(a, n) for a, n, _ in verificar(diff)], [("x", 1), ("x", 2)])


class RepoTest(unittest.TestCase):
    """Roda o comando inteiro num repositório descartável."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(self.tmp.name)
        self.git("init", "-q", "-b", "main")
        self.commit("antigo.md", f"legado {IP}\n")
        self.git("checkout", "-q", "-b", "trabalho")

    def git(self, *args):
        ident = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]
        subprocess.run(["git", *ident, *args], check=True, capture_output=True)

    def commit(self, nome, texto):
        Path(nome).write_text(texto)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", nome)

    def rodar(self):
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            codigo = infra_guard.main(["--base", "main"])
        self.assertNotIn(IP, saida.getvalue())
        return codigo, saida.getvalue()

    def test_legado_nao_reprova(self):
        self.commit("novo.md", "texto\n")
        self.assertEqual(self.rodar()[0], 0)

    def test_novo_reprova_sem_mostrar_valor(self):
        self.commit("manual é.md", f"um\ndois {IP}\n")
        codigo, saida = self.rodar()
        self.assertEqual(codigo, 1)
        self.assertIn("manual é.md:2: IP público", saida)

    def test_entrou_e_saiu_avisa(self):
        self.commit("novo.md", f"{IP}\n")
        self.commit("novo.md", "<IP_DO_HOST>\n")
        codigo, saida = self.rodar()
        self.assertEqual(codigo, 0)
        self.assertIn("::warning::novo.md", saida)

    def test_remover_e_renomear_passam(self):
        self.git("mv", "antigo.md", "outro.md")
        self.git("commit", "-q", "-m", "renomeia")
        self.assertEqual(self.rodar()[0], 0)

    def test_base_inexistente_nao_passa(self):
        with self.assertRaises(subprocess.CalledProcessError):
            infra_guard.main(["--base", "nao-existe"])


if __name__ == "__main__":
    unittest.main()
