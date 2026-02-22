"""Inference helpers for burnout risk prediction using trained logistic regression."""

import json
import os
import pickle
from typing import Dict, List, Optional

try:
    from .predictor_features import compute_predictor_features
except ImportError:
    from predictor_features import compute_predictor_features


DEFAULT_THRESHOLD = 0.8
DEFAULT_FEATURE_COLUMNS = [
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


def _default_model_path() -> str:
    return os.path.join(os.path.dirname(__file__), "models", "burnout_logreg.pkl")


def _default_metadata_path() -> str:
    return os.path.join(
        os.path.dirname(__file__), "models", "burnout_logreg_metadata.json"
    )


def _load_model(model_path: str):
    with open(model_path, "rb") as model_file:
        return pickle.load(model_file)


def _load_metadata(metadata_path: str) -> Dict[str, object]:
    if not os.path.exists(metadata_path):
        return {}
    with open(metadata_path, "r", encoding="utf-8") as metadata_file:
        return json.load(metadata_file)


def predict_burnout_risk(
    employees: List[dict],
    tasks: List[dict],
    threshold: Optional[float] = None,
    model_path: Optional[str] = None,
    metadata_path: Optional[str] = None,
) -> Dict[int, dict]:
    """Predict next-week high-risk burnout probability per employee.

    Decision policy:
        probability >= threshold -> predicted_high_risk = True
        0.5 <= probability < threshold -> classification = WATCHLIST
        probability < 0.5 -> classification = LOW_RISK
    """
    resolved_model_path = model_path or _default_model_path()
    resolved_metadata_path = metadata_path or _default_metadata_path()

    model = _load_model(resolved_model_path)
    metadata = _load_metadata(resolved_metadata_path)

    feature_columns = metadata.get("feature_columns", DEFAULT_FEATURE_COLUMNS)
    default_threshold = float(metadata.get("high_risk_threshold", DEFAULT_THRESHOLD))
    decision_threshold = default_threshold if threshold is None else float(threshold)

    rows = compute_predictor_features(employees, tasks)
    predictions: Dict[int, dict] = {}

    for employee in employees:
        employee_id = employee["id"]
        feature_row = rows[employee_id]
        vector = [[float(feature_row[col]) for col in feature_columns]]
        probability = float(model.predict_proba(vector)[0][1])
        predicted_high_risk = probability >= decision_threshold

        if predicted_high_risk:
            classification = "HIGH_RISK"
        elif probability >= 0.5:
            classification = "WATCHLIST"
        else:
            classification = "LOW_RISK"

        predictions[employee_id] = {
            "risk_probability": round(probability, 4),
            "predicted_high_risk": predicted_high_risk,
            "classification": classification,
            "threshold_used": decision_threshold,
        }

    return predictions


if __name__ == "__main__":
    employees_demo = [
        {
            "id": 1,
            "name": "Ava",
            "available_hours": 30,
            "skills": ["python", "backend"],
            "meeting_hours": 11,
        },
        {
            "id": 2,
            "name": "Ben",
            "available_hours": 35,
            "skills": ["frontend", "react"],
            "meeting_hours": 4,
        },
        {
            "id": 3,
            "name": "Chloe",
            "available_hours": 40,
            "skills": ["python", "data"],
            "meeting_hours": 6,
        },
    ]
    tasks_demo = [
        {
            "id": 101,
            "owner_id": 1,
            "est_hours": 16.0,
            "priority": 1,
            "required_skills": ["backend"],
            "deadline_days": 4,
        },
        {
            "id": 102,
            "owner_id": 1,
            "est_hours": 14.0,
            "priority": 2,
            "required_skills": ["python"],
            "deadline_days": 2,
        },
        {
            "id": 103,
            "owner_id": 2,
            "est_hours": 8.0,
            "priority": 3,
            "required_skills": ["frontend"],
            "deadline_days": 2,
        },
    ]

    snapshot = predict_burnout_risk(
        employees_demo, tasks_demo, threshold=DEFAULT_THRESHOLD
    )
    for employee in employees_demo:
        employee_id = employee["id"]
        row = snapshot[employee_id]
        print(
            f"{employee['name']} (id={employee_id}): "
            f"prob={row['risk_probability']:.2f}, "
            f"class={row['classification']}, "
            f"high_risk={row['predicted_high_risk']}"
        )
