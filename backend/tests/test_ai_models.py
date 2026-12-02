"""AiRA model list: installed models only, local ones first, cloud ones marked;
an Ollama cloud quota error (402/429) is reported as such, not as "offline".
Ollama is mocked; nothing is sent anywhere."""

import sys
import unittest
from pathlib import Path
from unittest import mock

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import app as flask_app  # noqa: E402
from routes import ai  # noqa: E402

CLOUD = {"remote_host": "https://ollama.com:443"}
LISTING = {"models": [
    {"name": "gpt-oss:120b-cloud", **CLOUD},
    {"name": "glm-5.2:cloud", **CLOUD},
    {"name": "qwen3:8b", "size": 5_200_000_000},
    {"name": "gpt-oss:20b-cloud", **CLOUD},
    {"name": "llama3.2:3b", "size": 2_000_000_000},
]}


class ModelListTests(unittest.TestCase):
    def test_cloud_detection(self):
        self.assertTrue(ai.is_cloud_model("gpt-oss:20b-cloud"))
        self.assertTrue(ai.is_cloud_model("glm-5.2:cloud"))
        self.assertTrue(ai.is_cloud_model("some-model:latest", {"remote_host": "https://ollama.com:443"}))
        self.assertFalse(ai.is_cloud_model("qwen3:8b", {"size": 5}))
        self.assertFalse(ai.is_cloud_model("cloudy-model:7b"))  # only the tag counts

    def test_installed_models_local_first(self):
        client = mock.Mock()
        client.list.return_value = LISTING
        with mock.patch.object(ai, "HAS_OLLAMA", True), mock.patch.object(ai, "client", client):
            data = flask_app.test_client().get("/ai_health").get_json()
        self.assertTrue(data["online"])
        # Local models first (Ollama's order), then cloud models (preferred list first).
        self.assertEqual(data["models"], ["qwen3:8b", "llama3.2:3b", "gpt-oss:20b-cloud", "gpt-oss:120b-cloud", "glm-5.2:cloud"])
        self.assertEqual([m["cloud"] for m in data["modelInfo"]], [False, False, True, True, True])

    def test_models_that_are_not_installed_are_not_listed(self):
        client = mock.Mock()
        client.list.return_value = {"models": [{"name": "qwen3:8b"}]}
        with mock.patch.object(ai, "HAS_OLLAMA", True), mock.patch.object(ai, "client", client):
            data = flask_app.test_client().get("/get_models").get_json()
        self.assertEqual(data["models"], ["qwen3:8b"])
        client.list.return_value = {"models": []}
        with mock.patch.object(ai, "HAS_OLLAMA", True), mock.patch.object(ai, "client", client):
            data = flask_app.test_client().get("/ai_health").get_json()
        self.assertEqual(data["models"], [])
        self.assertIn("ollama pull", data["error"])


class CloudLimitTests(unittest.TestCase):
    def test_quota_errors_get_a_clear_message(self):
        error = "Add usage credits or subscribe and save up to 66%: https://ollama.com/plans (status code: 402)"
        message = ai.cloud_limit_message("gpt-oss:20b-cloud", error)
        self.assertTrue(message.startswith("[Cloud limit:"))
        self.assertIn("gpt-oss:20b-cloud", message)
        self.assertIn("ollama pull", message)
        self.assertTrue(ai.cloud_limit_message("m", "too many requests (status code: 429)"))

    def test_other_errors_are_left_alone(self):
        self.assertEqual(ai.cloud_limit_message("m", "connection refused"), "")
        self.assertEqual(ai.cloud_limit_message("m", "model 'x' not found (status code: 404)"), "")
        self.assertEqual(ai.model_unavailable_message("m", "connection refused"), "")

    def test_retired_model_gets_a_clear_message(self):
        error = "deepseek-v3.1:671b was retired on July 15, 2026. Try glm-5.3-flash:cloud. (ref: x) (status code: 410)"
        message = ai.model_unavailable_message("deepseek-v3.1:671b-cloud", error)
        self.assertTrue(message.startswith("[Model unavailable:"))
        self.assertIn("Try glm-5.3-flash:cloud", message)
        self.assertIn("ollama rm deepseek-v3.1:671b-cloud", message)


if __name__ == "__main__":
    unittest.main()
