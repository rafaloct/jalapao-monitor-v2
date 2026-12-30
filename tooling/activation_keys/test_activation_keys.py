"""Testes sintéticos do CLI ACT-1 — nenhuma chave real."""

import argparse
import re
import unittest

import activation_keys as ak


class TestActivationKeys(unittest.TestCase):
    def test_formato_e_checksum(self):
        key = ak.generate_key()
        self.assertRegex(key, r"^JM-[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$")
        compact = ak.normalize_key(key)
        self.assertIsNotNone(compact)
        self.assertEqual(len(compact), 16)

    def test_normalizacao_confusoes(self):
        key = ak.generate_key()
        compact = ak.normalize_key(key)
        self.assertEqual(ak.normalize_key(key.lower()), compact)
        self.assertEqual(ak.normalize_key(compact.replace("0", "O")), compact)

    def test_checksum_errado_rejeita(self):
        compact = ak.normalize_key(ak.generate_key())
        flipped = compact[:15] + ("1" if compact[15] == "0" else "0")
        self.assertIsNone(ak.normalize_key(flipped))
        self.assertIsNone(ak.normalize_key("JM-XXXX"))

    def test_hash_sem_claro_e_pepper(self):
        compact = ak.normalize_key(ak.generate_key())
        plain, alg = ak.hash_key(compact, None)
        peppered, alg2 = ak.hash_key(compact, "pepper-sintetico")
        self.assertEqual((alg, alg2), ("sha256", "hmac-sha256"))
        self.assertNotEqual(plain, peppered)
        self.assertNotIn(compact, plain)
        self.assertTrue(re.fullmatch(r"[0-9a-f]{64}", plain))

    def test_registro_so_hash(self):
        args = argparse.Namespace(
            label="Demo sintético",
            place_id="place-sintetico",
            plan="demo",
            max_devices=3,
            trial_days=14,
            expires_at="2027-01-31T00:00:00Z",
            created_by="teste",
        )
        key = ak.generate_key()
        record = ak.build_record(args, key, None)
        self.assertNotIn(key, str(record))
        self.assertEqual(record["key_prefix"], ak.normalize_key(key)[:4])
        self.assertEqual(record["status"], "active")


if __name__ == "__main__":
    unittest.main()
