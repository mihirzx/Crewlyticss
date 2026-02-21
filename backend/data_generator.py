"""Generate synthetic weekly training data for burnout risk prediction."""

import csv
import os
import random
from typing import Dict, List, Optional

try:
    from .burnout_model import burnout_risk_score
    from .predictor_features import compute_predictor_features
except ImportError:
    from burnout_model import burnout_risk_score
    from predictor_features import compute_predictor_features


def _make_employees(num_employees: int, rng: random.Random) -> List[dict]:
    """Create synthetic employees with varied capacity, skills, and meetings."""
    skill_pool = ["python", "backend", "frontend", "react", "data", "qa", "devops", "api"]
    employees: List[dict] = []

    for employee_id in range(1, num_employees + 1):
        available_hours = rng.choice([30, 32, 35, 38, 40, 42])
        meeting_hours = rng.choice([2, 4, 6, 8, 10, 12])
        skills = rng.sample(skill_pool, k=2)
        risk_profile = rng.choice(["steady", "deadline_heavy", "meeting_heavy", "spiky"])
        load_bias = rng.uniform(0.8, 1.2)
        employees.append(
            {
                "id": employee_id,
                "name": f"Employee {employee_id}",
                "available_hours": available_hours,
                "skills": skills,
                "meeting_hours": meeting_hours,
                "risk_profile": risk_profile,
                "load_bias": load_bias,
            }
        )
    return employees


def _clip(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _next_week_load_state(
    employee: dict, previous_load_state: float, rng: random.Random
) -> float:
    """Generate realistic carry-over load behavior per employee profile."""
    profile_target = {
        "steady": rng.uniform(0.8, 1.1),
        "deadline_heavy": rng.uniform(1.0, 1.4),
        "meeting_heavy": rng.uniform(0.9, 1.25),
        "spiky": rng.uniform(0.6, 1.6),
    }[employee["risk_profile"]]
    noise = rng.uniform(-0.08, 0.08)
    blended = 0.65 * previous_load_state + 0.35 * (profile_target * employee["load_bias"] + noise)
    return _clip(blended, 0.35, 1.75)


def _snapshot_load_state(employee: dict, rng: random.Random) -> float:
    """Generate a single-week snapshot load with wider spread for demo planning."""
    profile_range = {
        "steady": (0.65, 1.10),
        "deadline_heavy": (0.85, 1.35),
        "meeting_heavy": (0.60, 1.15),
        "spiky": (0.40, 1.60),
    }[employee["risk_profile"]]
    load = rng.uniform(*profile_range) * employee["load_bias"] + rng.uniform(-0.10, 0.10)
    return _clip(load, 0.30, 1.75)


def _draw_deadline_days(profile: str, load_state: float, rng: random.Random) -> int:
    """Draw deadline windows with more urgency under stressed conditions."""
    urgent_chance = 0.22 if profile == "steady" else 0.35
    if load_state > 1.15:
        urgent_chance += 0.2
    if rng.random() < urgent_chance:
        if rng.random() < 0.22 and load_state > 1.2:
            return rng.randint(-2, 0)  # occasional overdue carryover
        return rng.randint(1, 3)
    return rng.randint(4, 12)


def _make_tasks_for_week(
    employees: List[dict],
    week_index: int,
    rng: random.Random,
    load_state_by_employee: Optional[Dict[int, float]] = None,
) -> tuple[List[dict], Dict[int, float]]:
    """Create synthetic tasks for one week with realistic continuity."""
    tasks: List[dict] = []
    task_id = week_index * 10000
    next_state: Dict[int, float] = {}

    for employee in employees:
        employee_id = employee["id"]
        available_hours = float(employee["available_hours"])
        previous_state = (
            load_state_by_employee.get(employee_id, 1.0)
            if load_state_by_employee is not None
            else 1.0
        )
        if load_state_by_employee is None:
            load_state = _snapshot_load_state(employee, rng)
        else:
            load_state = _next_week_load_state(employee, previous_state, rng)
        next_state[employee_id] = load_state

        assigned_target = max(2.0, available_hours * load_state)
        num_tasks = rng.randint(2, 9)
        remaining = assigned_target

        for task_idx in range(num_tasks):
            task_id += 1

            if task_idx == num_tasks - 1:
                est_hours = max(1.0, round(remaining, 1))
            else:
                max_chunk = max(1.0, remaining / (num_tasks - task_idx))
                est_hours = round(rng.uniform(1.0, max_chunk), 1)
                remaining -= est_hours

            deadline_days = _draw_deadline_days(employee["risk_profile"], load_state, rng)
            task_age_days = max(1, rng.randint(1, 3) + max(0, -deadline_days) + rng.randint(0, 4))
            priority = rng.randint(1, 3)
            required_skills = [rng.choice(employee["skills"])]

            tasks.append(
                {
                    "id": task_id,
                    "title": f"Task {task_id}",
                    "owner_id": employee_id,
                    "est_hours": est_hours,
                    "priority": priority,
                    "required_skills": required_skills,
                    "deadline_days": deadline_days,
                    "task_age_days": task_age_days,
                }
            )

    return tasks, next_state


def generate_week_snapshot(
    num_employees: int = 25, week_index: int = 0, seed: int = 42
) -> tuple[List[dict], List[dict]]:
    """Generate one synthetic team snapshot (employees + tasks) for a given week."""
    rng = random.Random(seed)
    employees = _make_employees(num_employees=num_employees, rng=rng)
    tasks, _ = _make_tasks_for_week(
        employees=employees,
        week_index=week_index,
        rng=rng,
        load_state_by_employee=None,
    )
    return employees, tasks


def generate_synthetic_dataset(
    output_csv_path: str,
    num_employees: int = 25,
    num_weeks: int = 12,
    seed: int = 42,
) -> List[dict]:
    """Generate synthetic weekly rows with next-week high-risk labels.

    Label rule:
        high_risk_next_week = 1 if next week risk_score >= 70 else 0
    """
    rng = random.Random(seed)
    employees = _make_employees(num_employees=num_employees, rng=rng)

    weekly_feature_map: Dict[int, Dict[int, dict]] = {}
    weekly_risk_map: Dict[int, Dict[int, dict]] = {}
    load_state: Dict[int, float] = {employee["id"]: 1.0 for employee in employees}

    for week in range(num_weeks):
        week_tasks, load_state = _make_tasks_for_week(
            employees=employees,
            week_index=week,
            rng=rng,
            load_state_by_employee=load_state,
        )
        predictor_features = compute_predictor_features(employees, week_tasks)
        risks = burnout_risk_score(
            {
                employee_id: {
                    "assigned_hours": row["assigned_hours"],
                    "available_hours": row["available_hours"],
                    "workload_ratio": row["workload_ratio"],
                    "active_tasks": int(row["active_tasks"]),
                    "urgent_hours": row["urgent_hours"],
                    "deadline_pressure": row["deadline_pressure"],
                    "meeting_hours": row["meeting_hours"],
                }
                for employee_id, row in predictor_features.items()
            }
        )
        weekly_feature_map[week] = predictor_features
        weekly_risk_map[week] = risks

    rows: List[dict] = []
    for week in range(num_weeks - 1):
        for employee in employees:
            employee_id = employee["id"]
            features = weekly_feature_map[week][employee_id]
            risk_now = weekly_risk_map[week][employee_id]
            risk_next = weekly_risk_map[week + 1][employee_id]
            high_risk_next_week = 1 if risk_next["risk_score"] >= 70 else 0

            rows.append(
                {
                    "employee_id": employee_id,
                    "week_index": week,
                    "assigned_hours": round(features["assigned_hours"], 2),
                    "available_hours": round(features["available_hours"], 2),
                    "workload_ratio": round(features["workload_ratio"], 4),
                    "active_tasks": features["active_tasks"],
                    "urgent_hours": round(features["urgent_hours"], 2),
                    "deadline_pressure": round(features["deadline_pressure"], 4),
                    "meeting_hours": round(features["meeting_hours"], 2),
                    "risk_score_current": risk_now["risk_score"],
                    "overdue_tasks": int(features["overdue_tasks"]),
                    "tasks_completed_7d": int(features["tasks_completed_7d"]),
                    "task_age_avg_days": round(features["task_age_avg_days"], 4),
                    "due_48h_tasks": int(features["due_48h_tasks"]),
                    "risk_level_current": risk_now["risk_level"],
                    "high_risk_next_week": high_risk_next_week,
                }
            )

    os.makedirs(os.path.dirname(output_csv_path), exist_ok=True)
    fieldnames = [
        "employee_id",
        "week_index",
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
        "due_48h_tasks",
        "risk_level_current",
        "high_risk_next_week",
    ]

    with open(output_csv_path, "w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    return rows


if __name__ == "__main__":
    output_path = os.path.join(
        os.path.dirname(__file__), "data", "synthetic_burnout_training.csv"
    )
    generated_rows = generate_synthetic_dataset(output_csv_path=output_path)

    positives = sum(1 for row in generated_rows if row["high_risk_next_week"] == 1)
    total = len(generated_rows)

    print("Synthetic dataset generated")
    print("---------------------------")
    print(f"Output file: {output_path}")
    print(f"Rows: {total}")
    print(f"Positive labels (high_risk_next_week=1): {positives}")
    print(f"Positive rate: {(positives / total * 100):.2f}%")
