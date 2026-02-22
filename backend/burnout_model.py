"""Burnout feature extraction and deterministic risk scoring for NoBurnOut."""

from typing import Dict, List, Tuple


def compute_employee_features(employees: List[dict], tasks: List[dict]) -> Dict[int, dict]:
    """Build workload and pressure features for each employee.

    Args:
        employees: List of employee dictionaries with keys:
            id, name, available_hours, skills, and optional meeting_hours.
        tasks: List of task dictionaries with keys:
            id, owner_id, est_hours, priority, required_skills, deadline_days.

    Returns:
        A dictionary keyed by employee_id containing:
            assigned_hours: float
            available_hours: float
            workload_ratio: float
            active_tasks: int
            urgent_hours: float
            deadline_pressure: float
            meeting_hours: float
    """
    features: Dict[int, dict] = {}

    for employee in employees:
        employee_id = employee["id"]
        available_hours = float(employee["available_hours"])
        features[employee_id] = {
            "assigned_hours": 0.0,
            "available_hours": available_hours,
            "workload_ratio": 0.0,
            "active_tasks": 0,
            "urgent_hours": 0.0,
            "deadline_pressure": 0.0,
            "meeting_hours": float(employee.get("meeting_hours", 0)),
        }

    for task in tasks:
        owner_id = task["owner_id"]
        if owner_id not in features:
            continue

        est_hours = float(task["est_hours"])
        features[owner_id]["assigned_hours"] += est_hours
        features[owner_id]["active_tasks"] += 1
        if task["deadline_days"] <= 3:
            features[owner_id]["urgent_hours"] += est_hours

    for employee_id, employee_features in features.items():
        assigned_hours = employee_features["assigned_hours"]
        available_hours = employee_features["available_hours"]

        if available_hours <= 0:
            employee_features["workload_ratio"] = 0.0 if assigned_hours == 0 else float("inf")
        else:
            employee_features["workload_ratio"] = assigned_hours / available_hours

        employee_features["deadline_pressure"] = employee_features["urgent_hours"] / max(
            assigned_hours, 1.0
        )

    return features


def _risk_level(score: int) -> str:
    """Map numeric score to risk band."""
    if score <= 34:
        return "LOW"
    if score <= 69:
        return "MEDIUM"
    return "HIGH"


def _score_workload_ratio(workload_ratio: float) -> Tuple[int, str]:
    """Score workload ratio and return points with explanation."""
    if workload_ratio <= 0.8:
        return 5, f"Workload ratio {workload_ratio:.2f} within normal capacity"
    if workload_ratio <= 1.0:
        return 20, f"Workload ratio {workload_ratio:.2f} near full capacity"
    if workload_ratio <= 1.2:
        return 40, f"Workload ratio {workload_ratio:.2f} over capacity"
    return 60, f"Workload ratio {workload_ratio:.2f} heavily over capacity"


def burnout_risk_score(feature_dict: Dict[int, dict]) -> Dict[int, dict]:
    """Calculate explainable burnout risk from employee feature values.

    Scoring rules:
        workload_ratio:
            <=0.8 -> +5
            0.8-1.0 -> +20
            1.0-1.2 -> +40
            >1.2 -> +60
        deadline_pressure:
            >0.5 -> +20
            0.3-0.5 -> +10
        meeting_hours:
            >=10 -> +15
            5-9 -> +8
        active_tasks:
            >=8 -> +10
            5-7 -> +5

    Total score is capped at 100.
    Risk levels:
        0-34 LOW, 35-69 MEDIUM, 70-100 HIGH.

    Args:
        feature_dict: Output from compute_employee_features().

    Returns:
        A dictionary keyed by employee_id containing:
            risk_score: int
            risk_level: str
            top_drivers: list[str]  # strongest 2-3 scoring reasons
    """
    results: Dict[int, dict] = {}

    for employee_id, features in feature_dict.items():
        contributions: List[Tuple[int, str]] = []

        workload_points, workload_reason = _score_workload_ratio(features["workload_ratio"])
        contributions.append((workload_points, workload_reason))

        deadline_pressure = features["deadline_pressure"]
        if deadline_pressure > 0.5:
            contributions.append(
                (
                    20,
                    (
                        f"{features['urgent_hours']:.1f} urgent hours due in <=3 days "
                        f"(pressure {deadline_pressure:.2f})"
                    ),
                )
            )
        elif 0.3 <= deadline_pressure <= 0.5:
            contributions.append(
                (
                    10,
                    (
                        f"{features['urgent_hours']:.1f} urgent hours due in <=3 days "
                        f"(pressure {deadline_pressure:.2f})"
                    ),
                )
            )

        meeting_hours = features["meeting_hours"]
        if meeting_hours >= 10:
            contributions.append((15, f"{meeting_hours:.1f} meeting hours reduce focus time"))
        elif 5 <= meeting_hours < 10:
            contributions.append((8, f"{meeting_hours:.1f} meeting hours add coordination load"))

        active_tasks = features["active_tasks"]
        if active_tasks >= 8:
            contributions.append((10, f"{active_tasks} active tasks increase context switching"))
        elif 5 <= active_tasks <= 7:
            contributions.append((5, f"{active_tasks} active tasks require frequent switching"))

        raw_score = sum(points for points, _ in contributions)
        score = min(raw_score, 100)
        level = _risk_level(score)

        # Keep the strongest 2-3 positive contributors for explainability.
        positive = [entry for entry in contributions if entry[0] > 0]
        positive.sort(key=lambda item: item[0], reverse=True)
        top_count = 3 if len(positive) >= 3 else len(positive)
        top_drivers = [reason for _, reason in positive[:top_count]]

        results[employee_id] = {
            "risk_score": score,
            "risk_level": level,
            "top_drivers": top_drivers,
        }

    return results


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
            "skills": ["react", "frontend"],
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
            "est_hours": 14.0,
            "priority": 1,
            "required_skills": ["backend"],
            "deadline_days": 2,
        },
        {
            "id": 102,
            "owner_id": 1,
            "est_hours": 12.0,
            "priority": 2,
            "required_skills": ["python"],
            "deadline_days": 1,
        },
        {
            "id": 103,
            "owner_id": 1,
            "est_hours": 10.0,
            "priority": 3,
            "required_skills": ["python"],
            "deadline_days": 5,
        },
        {
            "id": 104,
            "owner_id": 2,
            "est_hours": 8.0,
            "priority": 2,
            "required_skills": ["frontend"],
            "deadline_days": 7,
        },
        {
            "id": 105,
            "owner_id": 3,
            "est_hours": 9.0,
            "priority": 2,
            "required_skills": ["data"],
            "deadline_days": 2,
        },
    ]

    features_demo = compute_employee_features(employees_demo, tasks_demo)
    risk_demo = burnout_risk_score(features_demo)
    employees_by_id = {employee["id"]: employee for employee in employees_demo}

    print("Employee Features")
    print("-----------------")
    for employee_id, feature_row in features_demo.items():
        name = employees_by_id[employee_id]["name"]
        print(
            f"{name} (id={employee_id}): "
            f"assigned={feature_row['assigned_hours']:.1f}h, "
            f"available={feature_row['available_hours']:.1f}h, "
            f"ratio={feature_row['workload_ratio']:.2f}, "
            f"active_tasks={feature_row['active_tasks']}, "
            f"urgent_hours={feature_row['urgent_hours']:.1f}, "
            f"deadline_pressure={feature_row['deadline_pressure']:.2f}, "
            f"meeting_hours={feature_row['meeting_hours']:.1f}"
        )

    print("\nBurnout Risk")
    print("------------")
    for employee_id, risk_row in risk_demo.items():
        name = employees_by_id[employee_id]["name"]
        print(
            f"{name} (id={employee_id}): "
            f"score={risk_row['risk_score']}, "
            f"level={risk_row['risk_level']}, "
            f"drivers={risk_row['top_drivers']}"
        )
