"""BANKING77 intent classification and confidence-based routing."""

import json
from pathlib import Path

import joblib
import numpy as np
from sentence_transformers import SentenceTransformer

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
ARTIFACTS = Path("artifacts")


def queue_for(intent: str) -> str:
    """Explicit demo policy; these are not the dataset's ground-truth queues."""
    if any(word in intent for word in ("stolen", "compromised", "not_recognised")):
        return "security"
    if any(word in intent for word in ("transfer", "beneficiary", "receiving_money")):
        return "transfers"
    if any(word in intent for word in ("card", "pin", "cash_withdrawal")):
        return "cards"
    return "account"


def decision(probabilities, labels, threshold):
    index = int(np.argmax(probabilities))
    confidence = float(probabilities[index])
    intent = labels[index]
    return {
        "intent": intent,
        "queue": queue_for(intent) if confidence >= threshold else "manual_review",
        "confidence": round(confidence, 4),
        "needs_review": confidence < threshold,
    }


class Router:
    def __init__(self, path=ARTIFACTS, model="bert"):
        self.bundle = joblib.load(path / f"{model}.joblib")
        self.model = model
        self.encoder = SentenceTransformer(MODEL, revision=REVISION) if model == "bert" else None

    def predict(self, text: str):
        inputs = self.encoder.encode([text], normalize_embeddings=True) if self.encoder else [text]
        probabilities = self.bundle["classifier"].predict_proba(inputs)[0]
        return decision(probabilities, self.bundle["labels"], self.bundle["threshold"])


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
