"""Re-evaluate saved heads offline on the original test texts and cached embeddings."""

import json

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score

from .core import ARTIFACTS


def main():
    test = pd.read_json(ARTIFACTS / "test.jsonl", lines=True)
    results = {}
    for name in ("tfidf", "bert"):
        bundle = joblib.load(ARTIFACTS / f"{name}.joblib")
        x = test.text if name == "tfidf" else np.load(ARTIFACTS / "test_vectors.npy")
        probabilities = bundle["classifier"].predict_proba(x)
        predicted = bundle["classifier"].classes_[probabilities.argmax(1)]
        accepted = probabilities.max(1) >= bundle["threshold"]
        results[name] = {
            "accuracy": accuracy_score(test.label, predicted),
            "macro_f1": f1_score(test.label, predicted, average="macro"),
            "coverage": float(accepted.mean()),
            "accepted_accuracy": float((predicted[accepted] == test.label[accepted]).mean())
            if accepted.any()
            else None,
        }
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
