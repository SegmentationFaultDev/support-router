import numpy as np
from fastapi.testclient import TestClient

from support_router.api import app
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
        def predict(self, text):
            return decision([0.98, 0.02], ["lost_or_stolen_card", "pending_transfer"], 0.8)

    monkeypatch.setattr(api, "get_router", DeterministicRouter)
    with TestClient(app) as client:
        for value in (" ", "x" * 4001):
            assert client.post("/predict", json={"text": value}).status_code == 422
        response = client.post("/predict", json={"text": "My card was stolen"})
        assert response.status_code == 200
        assert response.json()["queue"] == "security"
