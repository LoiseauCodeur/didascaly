import os
import unittest

os.environ["DIDASCALY_SKIP_MODEL_LOAD"] = "1"

import app as ia_app  # noqa: E402


class TestIaHelpers(unittest.TestCase):
    def test_normalize_french_text_removes_accents_and_punctuation(self):
        tokens = ia_app.normalize_french_text("Ah ! Monsieur Fleurant, c'est se moquer ; été !")
        self.assertIn("monsieur", tokens)
        self.assertIn("fleurant", tokens)
        self.assertIn("ete", tokens)
        self.assertIn("moquer", tokens)

    def test_compute_match_score_matches_full_and_tail_cues(self):
        expected = "Trois et deux font cinq, et cinq font dix, et dix font vingt. Je vous l'ai déjà dit."
        score_tail = ia_app.compute_match_score("je vous l ai deja dit", expected)
        score_mismatch = ia_app.compute_match_score("bonjour il fait beau", expected)

        self.assertGreaterEqual(score_tail, 0.5)
        self.assertLess(score_mismatch, 0.2)

    def test_build_cache_path_is_deterministic(self):
        p1 = ia_app.build_cache_path("Bonjour Monsieur", "fr", ia_app.DEFAULT_SPEAKER_WAV)
        p2 = ia_app.build_cache_path("  Bonjour Monsieur  ", "fr", ia_app.DEFAULT_SPEAKER_WAV)
        p3 = ia_app.build_cache_path("Au revoir", "fr", ia_app.DEFAULT_SPEAKER_WAV)

        self.assertEqual(p1, p2)
        self.assertNotEqual(p1, p3)


if __name__ == "__main__":
    unittest.main()
