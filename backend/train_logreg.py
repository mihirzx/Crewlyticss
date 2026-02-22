"""Train a logistic regression model for next-week high burnout risk prediction."""

import csv
import json
import os
import pickle
from typing import Dict, List, Optional, Tuple

from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split


FEATURE_COLUMNS = [
    "assigned_hours",
    "available_hours",
    "workload_ratio",
    "active_tasks",
    "urgent_hours",
    "deadline_pressure",
    "meeting_hours",
    "risk_score_current",
    "overdue_tasks",
    "tasks_completed_7d",
    "task_age_avg_days",
]
LABEL_COLUMN = "high_risk_next_week"


def _load_rows(csv_path: str) -> List[dict]:
    """Load CSV rows as dictionaries."""
    with open(csv_path, "r", encoding="utf-8", newline="") as csv_file:
        reader = csv.DictReader(csv_file)
        return list(reader)


def _to_training_arrays(rows: List[dict]) -> Tuple[List[List[float]], List[int]]:
    """Convert row dicts into X, y arrays."""
    x_values: List[List[float]] = []
    y_values: List[int] = []

    for row in rows:
        x_values.append([float(row[col]) for col in FEATURE_COLUMNS])
        y_values.append(int(row[LABEL_COLUMN]))

    return x_values, y_values


def _evaluate(y_true: List[int], y_pred: List[int], y_prob: List[float]) -> Dict[str, float]:
    """Compute classification metrics."""
    metrics = {
        "accuracy": accuracy_score(y_true, y_pred),
        "precision": precision_score(y_true, y_pred, zero_division=0),
        "recall": recall_score(y_true, y_pred, zero_division=0),
        "f1": f1_score(y_true, y_pred, zero_division=0),
    }
    if len(set(y_true)) > 1:
        metrics["roc_auc"] = roc_auc_score(y_true, y_prob)
    else:
        metrics["roc_auc"] = 0.0
    return metrics


def _evaluate_at_threshold(
    y_true: List[int], y_prob: List[float], threshold: float
) -> Dict[str, float]:
    """Compute metrics using a custom probability threshold."""
    y_pred = [1 if prob >= threshold else 0 for prob in y_prob]
    metrics = _evaluate(y_true=y_true, y_pred=y_pred, y_prob=y_prob)
    metrics["threshold"] = float(threshold)
    return metrics


def _confusion_at_threshold(y_true: List[int], y_prob: List[float], threshold: float) -> Dict[str, int]:
    """Compute confusion matrix dictionary at a chosen threshold."""
    y_pred = [1 if prob >= threshold else 0 for prob in y_prob]
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    return {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)}


def _pick_recommended_threshold(threshold_metrics: Dict[float, Dict[str, float]]) -> float:
    """Pick a practical threshold using F1 with basic precision/recall guards."""
    viable = [
        threshold
        for threshold, metrics in threshold_metrics.items()
        if metrics["precision"] >= 0.2 and metrics["recall"] >= 0.2
    ]
    candidates = viable if viable else list(threshold_metrics.keys())
    return max(
        candidates,
        key=lambda threshold: (
            threshold_metrics[threshold]["f1"],
            threshold_metrics[threshold]["recall"],
            threshold_metrics[threshold]["precision"],
            -threshold,
        ),
    )


def train_model(
    input_csv_path: str,
    model_output_path: str,
    metadata_output_path: str,
    random_state: int = 42,
    high_risk_threshold: Optional[float] = None,
) -> Dict[str, object]:
    """Train logistic regression and persist model artifacts."""
    rows = _load_rows(input_csv_path)
    if not rows:
        raise ValueError(f"No rows found in {input_csv_path}")

    x_values, y_values = _to_training_arrays(rows)
    if len(set(y_values)) < 2:
        raise ValueError("Dataset must contain both classes for training.")

    x_train, x_test, y_train, y_test = train_test_split(
        x_values,
        y_values,
        test_size=0.2,
        random_state=random_state,
        stratify=y_values,
    )

    model = LogisticRegression(max_iter=2000, class_weight="balanced")
    model.fit(x_train, y_train)

    y_prob = model.predict_proba(x_test)[:, 1]
    default_threshold = 0.5
    y_pred_default = [1 if prob >= default_threshold else 0 for prob in y_prob]
    metrics = _evaluate(y_test, y_pred_default, y_prob)
    threshold_grid = [round(value / 100.0, 2) for value in range(35, 91, 5)]
    threshold_metrics_numeric = {
        threshold: _evaluate_at_threshold(y_test, y_prob, threshold)
        for threshold in threshold_grid
    }
    recommended_threshold = _pick_recommended_threshold(threshold_metrics_numeric)
    effective_threshold = (
        float(high_risk_threshold)
        if high_risk_threshold is not None
        else float(recommended_threshold)
    )
    metrics_effective = _evaluate_at_threshold(y_test, y_prob, effective_threshold)
    threshold_metrics = {
        f"{threshold:.2f}": threshold_metrics_numeric[threshold] for threshold in threshold_grid
    }

    metadata = {
        "feature_columns": FEATURE_COLUMNS,
        "label_column": LABEL_COLUMN,
        "high_risk_threshold": float(effective_threshold),
        "recommended_threshold": float(recommended_threshold),
        "dataset_rows": len(rows),
        "train_rows": len(x_train),
        "test_rows": len(x_test),
        "metrics_at_default_threshold_0_5": metrics,
        "metrics_at_effective_threshold": metrics_effective,
        "metrics_by_threshold": threshold_metrics,
        "confusion_matrix_default_0_5": _confusion_at_threshold(y_test, y_prob, 0.5),
        "confusion_matrix_effective_threshold": _confusion_at_threshold(
            y_test, y_prob, effective_threshold
        ),
        "coefficients": dict(zip(FEATURE_COLUMNS, [float(v) for v in model.coef_[0]])),
        "intercept": float(model.intercept_[0]),
    }

    os.makedirs(os.path.dirname(model_output_path), exist_ok=True)
    with open(model_output_path, "wb") as model_file:
        pickle.dump(model, model_file)

    os.makedirs(os.path.dirname(metadata_output_path), exist_ok=True)
    with open(metadata_output_path, "w", encoding="utf-8") as metadata_file:
        json.dump(metadata, metadata_file, indent=2)

    return {
        "metrics_0_5": metrics,
        "metrics_effective_threshold": metrics_effective,
        "recommended_threshold": float(recommended_threshold),
        "effective_threshold": float(effective_threshold),
        "metrics_by_threshold": threshold_metrics,
    }


if __name__ == "__main__":
    base_dir = os.path.dirname(__file__)
    input_csv = os.path.join(base_dir, "data", "synthetic_burnout_training.csv")
    model_path = os.path.join(base_dir, "models", "burnout_logreg.pkl")
    metadata_path = os.path.join(base_dir, "models", "burnout_logreg_metadata.json")

    metrics = train_model(
        input_csv_path=input_csv,
        model_output_path=model_path,
        metadata_output_path=metadata_path,
        high_risk_threshold=None,
    )

    print("Training complete")
    print("-----------------")
    print(f"Input dataset: {input_csv}")
    print(f"Model saved: {model_path}")
    print(f"Metadata saved: {metadata_path}")
    print("Metrics @ threshold 0.50")
    for key, value in metrics["metrics_0_5"].items():
        print(f"  {key}: {value:.4f}")
    print(f"Metrics @ threshold {metrics['effective_threshold']:.2f}")
    for key, value in metrics["metrics_effective_threshold"].items():
        print(f"  {key}: {value:.4f}")
    print("Threshold grid (precision/recall/f1):")
    for threshold_key, row in metrics["metrics_by_threshold"].items():
        print(
            f"  t={float(threshold_key):.2f} "
            f"precision={row['precision']:.4f} "
            f"recall={row['recall']:.4f} "
            f"f1={row['f1']:.4f}"
        )
    print(f"Recommended threshold (calibrated): {metrics['recommended_threshold']:.2f}")
    print(f"Applied high-risk decision threshold: {metrics['effective_threshold']:.2f}")
