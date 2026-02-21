"""Shared feature engineering for burnout risk prediction."""

from typing import Dict, List

try:
    from .burnout_model import burnout_risk_score, compute_employee_features
except ImportError:
    from burnout_model import burnout_risk_score, compute_employee_features


def _derived_task_age_days(task: dict) -> float:
    """Use explicit task age if present; otherwise infer from deadline."""
    if "task_age_days" in task:
        return float(task["task_age_days"])
    deadline_days = float(task.get("deadline_days", 5))
    return max(1.0, 7.0 - deadline_days)


def compute_predictor_features(employees: List[dict], tasks: List[dict]) -> Dict[int, dict]:
    """Build model-ready features from current employee/task snapshot."""
    base_features = compute_employee_features(employees, tasks)
    risk_snapshot = burnout_risk_score(base_features)

    tasks_by_owner: Dict[int, List[dict]] = {employee["id"]: [] for employee in employees}
    for task in tasks:
        owner_id = task.get("owner_id")
        if owner_id in tasks_by_owner:
            tasks_by_owner[owner_id].append(task)

    enriched: Dict[int, dict] = {}
    for employee in employees:
        employee_id = employee["id"]
        base = base_features[employee_id]
        owned_tasks = tasks_by_owner[employee_id]

        overdue_tasks = sum(1 for task in owned_tasks if float(task.get("deadline_days", 0)) <= 0)
        due_48h_tasks = sum(1 for task in owned_tasks if float(task.get("deadline_days", 0)) <= 2)
        if owned_tasks:
            task_age_avg_days = sum(_derived_task_age_days(task) for task in owned_tasks) / len(
                owned_tasks
            )
        else:
            task_age_avg_days = 0.0

        # Heuristic completion estimate for current week when explicit delivery logs are absent.
        active_tasks = int(base["active_tasks"])
        workload_ratio = float(base["workload_ratio"])
        meeting_hours = float(base["meeting_hours"])
        overload_penalty = max(0.0, workload_ratio - 1.0) * 0.9
        meeting_penalty = meeting_hours / 40.0
        overdue_penalty = min(0.6, overdue_tasks / max(active_tasks, 1))
        completion_factor = max(0.15, 1.10 - overload_penalty - meeting_penalty - overdue_penalty)
        tasks_completed_7d = int(round(active_tasks * completion_factor))
        tasks_completed_7d = max(0, min(active_tasks, tasks_completed_7d))

        enriched[employee_id] = {
            "assigned_hours": float(base["assigned_hours"]),
            "available_hours": float(base["available_hours"]),
            "workload_ratio": float(base["workload_ratio"]),
            "active_tasks": float(base["active_tasks"]),
            "urgent_hours": float(base["urgent_hours"]),
            "deadline_pressure": float(base["deadline_pressure"]),
            "meeting_hours": float(base["meeting_hours"]),
            "risk_score_current": float(risk_snapshot[employee_id]["risk_score"]),
            "overdue_tasks": float(overdue_tasks),
            "tasks_completed_7d": float(tasks_completed_7d),
            "task_age_avg_days": round(float(task_age_avg_days), 4),
            "due_48h_tasks": float(due_48h_tasks),
        }

    return enriched
