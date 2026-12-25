import numpy as np
import pytest
from fastapi.testclient import TestClient

from support_router.api import BASE_PATH, app
from support_router.core import decision, queue_for
from support_router.train import choose_threshold


def test_uncertain_ticket_is_not_automatically_routed():
    result = decision(np.array([0.51, 0.49]), ["lost_or_stolen_card", "pending_transfer"], 0.8)
    assert result["queue"] == "manual_review"
    assert result["needs_review"] is True
    assert queue_for("lost_or_stolen_card") == "security"


def test_validation_threshold_does_not_accept_all_wrong_predictions():
    y = np.array([0] * 40)
    probabilities = np.tile([0.1, 0.9], (40, 1))
    assert choose_threshold(y, probabilities) == 1.0


def test_invalid_requests_and_prediction_contract(monkeypatch):
    import support_router.api as api

    class DeterministicRouter:
        def __init__(self, model):
            assert model == "bert"

        def predict(self, text):
            return decision([0.98, 0.02], ["lost_or_stolen_card", "pending_transfer"], 0.8)

    monkeypatch.setattr(api, "get_router", DeterministicRouter)
    with TestClient(app) as client:
        for value in (" ", "x" * 4001):
            assert client.post(f"{BASE_PATH}/predict", json={"text": value}).status_code == 422
        response = client.post(f"{BASE_PATH}/predict", json={"text": "My card was stolen"})
        assert response.status_code == 200
        assert response.json()["queue"] == "security"


def test_api_selects_and_reuses_each_classifier(monkeypatch):
    import support_router.api as api

    loaded = []

    class DeterministicRouter:
        def __init__(self, *, model):
            loaded.append(model)
            self.confidence = 0.98 if model == "bert" else 0.85

        def predict(self, text):
            return decision(
                [self.confidence, 1 - self.confidence],
                ["lost_or_stolen_card", "pending_transfer"],
                0.8,
            )

    monkeypatch.setattr(api, "Router", DeterministicRouter)
    api.get_router.cache_clear()
    try:
        with TestClient(app) as client:
            for model in (None, "bert", "tfidf", "tfidf", "bert"):
                payload = {"text": "My card was stolen"}
                if model is not None:
                    payload["model"] = model
                response = client.post(f"{BASE_PATH}/predict", json=payload)
                assert response.status_code == 200
                assert response.json()["confidence"] == (0.85 if model == "tfidf" else 0.98)
        assert loaded == ["bert", "tfidf"]
    finally:
        api.get_router.cache_clear()


@pytest.mark.parametrize("model", ["unknown", "../bert", None, 1])
def test_unknown_model_is_rejected_before_loading(monkeypatch, model):
    import support_router.api as api

    def unexpected_load(*args, **kwargs):
        pytest.fail("Invalid model names must be rejected before model loading")

    monkeypatch.setattr(api, "get_router", unexpected_load)
    with TestClient(app) as client:
        response = client.post(
            f"{BASE_PATH}/predict", json={"text": "My card was stolen", "model": model}
        )
        assert response.status_code == 422


@pytest.mark.parametrize("model", ["bert", "tfidf"])
def test_missing_selected_model_returns_unavailable_without_fallback(monkeypatch, model):
    import support_router.api as api

    requested = []

    def missing_model(name):
        requested.append(name)
        raise FileNotFoundError(name)

    monkeypatch.setattr(api, "get_router", missing_model)
    with TestClient(app) as client:
        response = client.post(
            f"{BASE_PATH}/predict", json={"text": "My card was stolen", "model": model}
        )
        assert response.status_code == 503
    assert requested == [model]


@pytest.mark.parametrize(
    "text",
    [
        "Моя карта украдена",
        "My cаrd was stolen",
        "Mon café",
        "Help 😊",
        "中文文本",
        "123٤",
        "Question\u200b",
        "help\x00",
        "Help\u2028",
        "  a  ",
        "  \t\n  ",
    ],
)
def test_invalid_text_is_rejected_before_loading(monkeypatch, text):
    import support_router.api as api

    def unexpected_load(*args, **kwargs):
        pytest.fail("Invalid text must be rejected before model loading")

    monkeypatch.setattr(api, "get_router", unexpected_load)
    with TestClient(app) as client:
        response = client.post(f"{BASE_PATH}/predict", json={"text": text})
        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"] == ["body", "text"]


@pytest.mark.parametrize(
    "text",
    [
        "  My card was stolen. How can I block it?  ",
        "Can I transfer $125.50 (fee: 1%)? Reference #42.",
        "My card isn’t working – can you help?",
        "Hello,\nMy transfer #12 is pending.\r\nThanks!\t",
        "123",
    ],
)
def test_allowed_text_reaches_classifier_trimmed(monkeypatch, text):
    import support_router.api as api

    received = []

    class DeterministicRouter:
        def __init__(self, model):
            assert model == "bert"

        def predict(self, value):
            received.append(value)
            return decision([0.98, 0.02], ["lost_or_stolen_card", "pending_transfer"], 0.8)

    monkeypatch.setattr(api, "get_router", DeterministicRouter)
    with TestClient(app) as client:
        response = client.post(f"{BASE_PATH}/predict", json={"text": text})
        assert response.status_code == 200
        assert response.json()["queue"] == "security"
    assert received == [text.strip()]
