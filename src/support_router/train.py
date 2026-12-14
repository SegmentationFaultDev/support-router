"""Train on the official training split; tune only on its stratified validation part."""

import argparse
import hashlib
import json
from pathlib import Path

import joblib
import numpy as np
import pyarrow.parquet as pq
from huggingface_hub import hf_hub_download
from sentence_transformers import SentenceTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline

from .core import ARTIFACTS, MODEL, REVISION, write_json

DATASET = "PolyAI/banking77"
DATA_REVISION = "1846984189f2bc0ac51c6fc3a600fa9e1714e0c6"


def load_data():
    frames = []
    for split in ("train", "test"):
        path = hf_hub_download(
            DATASET,
            f"data/{split}-00000-of-00001.parquet",
            repo_type="dataset",
            revision=DATA_REVISION,
        )
        frames.append(pq.read_table(path).to_pandas())
    train, test = frames
    meta = pq.read_schema(path).metadata
    names = json.loads(meta[b"huggingface"])["info"]["features"]["label"]["names"]
    if isinstance(names, dict):
        names = [names[str(i)] for i in range(len(names))]
    return train, test, names


def choose_threshold(y, probabilities, target=0.95):
    """Choose maximal validation coverage with >=95% empirical accepted accuracy."""
    predicted = probabilities.argmax(1)
    choices = []
    for threshold in np.linspace(0, 0.99, 100):
        accepted = probabilities.max(1) >= threshold
        if accepted.sum() >= 30 and (predicted[accepted] == y[accepted]).mean() >= target:
            choices.append((float(accepted.mean()), float(threshold)))
    return max(choices)[1] if choices else 1.0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    ARTIFACTS.mkdir(exist_ok=True)
    train, test, labels = load_data()
    original_train_size = len(train)
    test_texts = set(test.text.str.strip().str.casefold())
    train = train.assign(normalized=train.text.str.strip().str.casefold())
    train = (
        train[~train.normalized.isin(test_texts)]
        .drop_duplicates("normalized")
        .reset_index(drop=True)
    )
    fit, val = train_test_split(
        np.arange(len(train)), stratify=train.label, test_size=0.2, random_state=args.seed
    )
    encoder = SentenceTransformer(MODEL, revision=REVISION)
    all_text = train.text.tolist() + test.text.tolist()
    vectors = encoder.encode(
        all_text, batch_size=64, normalize_embeddings=True, show_progress_bar=True
    )
    train_vectors, test_vectors = vectors[: len(train)], vectors[len(train) :]
    report = {
        "dataset": DATASET,
        "data_revision": DATA_REVISION,
        "encoder_revision": REVISION,
        "seed": args.seed,
        "train_rows_removed_as_duplicates_or_test_overlaps": original_train_size - len(train),
        "train": len(fit),
        "validation": len(val),
        "test": len(test),
        "split_sha256": hashlib.sha256(fit.tobytes() + val.tobytes()).hexdigest(),
        "models": {},
    }
    test.to_json(ARTIFACTS / "test.jsonl", orient="records", lines=True)
    np.save(ARTIFACTS / "test_vectors.npy", test_vectors)
    errors = []
    for name in ("tfidf", "bert"):
        if name == "tfidf":
            classifier = make_pipeline(
                TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2),
                LogisticRegression(C=4, max_iter=500, random_state=args.seed),
            )
            x_fit, x_val, x_test = train.text.iloc[fit], train.text.iloc[val], test.text
        else:
            classifier = LogisticRegression(C=10, max_iter=500, random_state=args.seed)
            x_fit, x_val, x_test = train_vectors[fit], train_vectors[val], test_vectors
        classifier.fit(x_fit, train.label.iloc[fit])
        threshold = choose_threshold(
            train.label.iloc[val].to_numpy(), classifier.predict_proba(x_val)
        )
        probabilities = classifier.predict_proba(x_test)
        prediction = classifier.classes_[probabilities.argmax(1)]
        accepted = probabilities.max(1) >= threshold
        report["models"][name] = {
            "accuracy": accuracy_score(test.label, prediction),
            "macro_f1": f1_score(test.label, prediction, average="macro"),
            "threshold": threshold,
            "coverage": float(accepted.mean()),
            "accepted_accuracy": float(
                (prediction[accepted] == test.label.to_numpy()[accepted]).mean()
            )
            if accepted.any()
            else None,
        }
        joblib.dump(
            {"classifier": classifier, "labels": labels, "threshold": threshold},
            ARTIFACTS / f"{name}.joblib",
        )
        if name == "bert":
            for i in np.flatnonzero(prediction != test.label.to_numpy())[:3]:
                errors.append(
                    {
                        "text": test.text.iloc[i],
                        "expected": labels[test.label.iloc[i]],
                        "predicted": labels[prediction[i]],
                        "confidence": float(probabilities[i].max()),
                    }
                )
    write_json(ARTIFACTS / "metrics.json", report)
    write_json(ARTIFACTS / "errors.json", errors)
    write_json(Path("reports/metrics.json"), report)
    write_json(Path("reports/errors.json"), errors)
    print(report)


if __name__ == "__main__":
    main()
