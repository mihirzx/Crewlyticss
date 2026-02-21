"""Export frontend-aligned CSV files for the BalanceHub dashboard."""

import csv
import os
from collections import defaultdict
from typing import Dict, List

try:
    from .data_generator import generate_week_snapshot
    from .optimizer import (
        calculate_workload,
        detect_imbalance,
        generate_reallocation_plan,
        get_burnout_snapshot,
        get_predicted_burnout_snapshot,
        simulate_plan,
    )
except ImportError:
    from data_generator import generate_week_snapshot
    from optimizer import (
        calculate_workload,
        detect_imbalance,
        generate_reallocation_plan,
        get_burnout_snapshot,
        get_predicted_burnout_snapshot,
        simulate_plan,
    )


def _write_csv(path: str, fieldnames: List[str], rows: List[dict]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def _risk_badge_from_ratio(load_ratio: float) -> str:
    if load_ratio > 1.0:
        return "High"
    if load_ratio >= 0.85:
        return "Medium"
    return "Low"


def _build_team_workload_rows(
    employees: List[dict],
    tasks: List[dict],
    workload: Dict[int, dict],
    burnout: Dict[int, dict],
    predicted: Dict[int, dict],
) -> List[dict]:
    tasks_by_owner: Dict[int, List[dict]] = defaultdict(list)
    for task in tasks:
        tasks_by_owner[task["owner_id"]].append(task)

    rows: List[dict] = []
    for employee in sorted(employees, key=lambda row: row["id"]):
        employee_id = employee["id"]
        row_workload = workload[employee_id]
        row_burnout = burnout[employee_id]
        row_pred = predicted.get(employee_id, {})

        due_48h = sum(1 for task in tasks_by_owner[employee_id] if task["deadline_days"] <= 2)
        rows.append(
            {
                "employee_id": employee_id,
                "team_member": employee["name"],
                "available_hours": round(row_workload["available_hours"], 2),
                "assigned_hours": round(row_workload["assigned_hours"], 2),
                "load_ratio": round(row_workload["workload_ratio"], 4),
                "overload_risk": _risk_badge_from_ratio(row_workload["workload_ratio"]),
                "burnout_score_rule": row_burnout["risk_score"],
                "burnout_level_rule": row_burnout["risk_level"],
                "predicted_risk_probability": row_pred.get("risk_probability", ""),
                "predicted_risk_class": row_pred.get("classification", ""),
                "skills": ", ".join(employee.get("skills", [])),
                "due_48h_tasks": due_48h,
            }
        )
    return rows


def _build_summary_row(
    employees: List[dict],
    tasks: List[dict],
    workload_before: Dict[int, dict],
    workload_after: Dict[int, dict],
    burnout_before: Dict[int, dict],
    burnout_after: Dict[int, dict],
    predicted_before: Dict[int, dict],
    predicted_after: Dict[int, dict],
    overloaded_before: List[int],
    overloaded_after: List[int],
    plan: List[dict],
) -> dict:
    total_available = sum(float(employee["available_hours"]) for employee in employees)
    blocked_hours = sum(float(employee.get("meeting_hours", 0)) for employee in employees)
    total_assigned = sum(float(task["est_hours"]) for task in tasks)

    overload_before = sum(
        max(0.0, row["assigned_hours"] - row["available_hours"])
        for row in workload_before.values()
    )
    overload_after = sum(
        max(0.0, row["assigned_hours"] - row["available_hours"])
        for row in workload_after.values()
    )
    potential_change = overload_after - overload_before

    red_alerts = sum(1 for row in workload_before.values() if row["workload_ratio"] > 1.0)
    yellow_alerts = sum(
        1 for row in workload_before.values() if 0.85 <= row["workload_ratio"] <= 1.0
    )
    due_48h_tasks = sum(1 for task in tasks if task["deadline_days"] <= 2)

    return {
        "total_available_hours": round(total_available, 2),
        "blocked_hours": round(blocked_hours, 2),
        "total_assigned_hours": round(total_assigned, 2),
        "over_capacity_hours": round(max(0.0, total_assigned - total_available), 2),
        "overloaded_count_before": len(overloaded_before),
        "overloaded_count_after": len(overloaded_after),
        "overload_hours_before": round(overload_before, 2),
        "overload_hours_after": round(overload_after, 2),
        "max_ratio_before": round(max(row["workload_ratio"] for row in workload_before.values()), 4),
        "max_ratio_after": round(max(row["workload_ratio"] for row in workload_after.values()), 4),
        "rule_high_count_before": sum(
            1 for row in burnout_before.values() if row["risk_level"] == "HIGH"
        ),
        "rule_high_count_after": sum(
            1 for row in burnout_after.values() if row["risk_level"] == "HIGH"
        ),
        "predicted_high_count_before": sum(
            1 for row in predicted_before.values() if row.get("predicted_high_risk")
        )
        if predicted_before
        else "",
        "predicted_high_count_after": sum(
            1 for row in predicted_after.values() if row.get("predicted_high_risk")
        )
        if predicted_after
        else "",
        "red_alert_count": red_alerts,
        "yellow_alert_count": yellow_alerts,
        "tasks_due_48h": due_48h_tasks,
        "potential_overload_change_hours": round(potential_change, 2),
        "estimated_task_moves": len(plan),
    }


def _build_reassignment_rows(
    plan: List[dict], tasks: List[dict], employees: List[dict]
) -> List[dict]:
    task_lookup = {task["id"]: task for task in tasks}
    employee_lookup = {employee["id"]: employee["name"] for employee in employees}
    rows: List[dict] = []
    for index, move in enumerate(plan, start=1):
        task = task_lookup.get(move["task_id"], {})
        impact = move.get("impact", {})
        rows.append(
            {
                "move_index": index,
                "task_id": move["task_id"],
                "task_title": task.get("title", ""),
                "est_hours": task.get("est_hours", ""),
                "deadline_days": task.get("deadline_days", ""),
                "from_employee_id": move["from_employee_id"],
                "to_employee_id": move["to_employee_id"],
                "from_employee_name": employee_lookup.get(move["from_employee_id"], ""),
                "to_employee_name": employee_lookup.get(move["to_employee_id"], ""),
                "reason": move["reason"],
                "from_ratio_before": impact.get("from_ratio_before", ""),
                "from_ratio_after": impact.get("from_ratio_after", ""),
                "to_ratio_before": impact.get("to_ratio_before", ""),
                "to_ratio_after": impact.get("to_ratio_after", ""),
                "status": "PENDING_MANAGER_APPROVAL",
            }
        )
    return rows


def export_dashboard_csv(
    output_dir: str,
    num_employees: int = 25,
    week_index: int = 0,
    seed: int = 2,
) -> Dict[str, str]:
    """Create frontend-ready CSV files that match the dashboard sections."""
    employees, tasks = generate_week_snapshot(
        num_employees=num_employees, week_index=week_index, seed=seed
    )

    workload_before = calculate_workload(employees, tasks)
    burnout_before = get_burnout_snapshot(employees, tasks)
    predicted_before = get_predicted_burnout_snapshot(employees, tasks, threshold=None)
    overloaded_before, _ = detect_imbalance(workload_before)
    plan = generate_reallocation_plan(employees, tasks, include_impact=True)
    tasks_after, workload_after = simulate_plan(employees, tasks, plan)
    burnout_after = get_burnout_snapshot(employees, tasks_after)
    predicted_after = get_predicted_burnout_snapshot(employees, tasks_after, threshold=None)
    overloaded_after, _ = detect_imbalance(workload_after)

    team_rows = _build_team_workload_rows(
        employees=employees,
        tasks=tasks,
        workload=workload_before,
        burnout=burnout_before,
        predicted=predicted_before,
    )
    summary_row = _build_summary_row(
        employees=employees,
        tasks=tasks,
        workload_before=workload_before,
        workload_after=workload_after,
        burnout_before=burnout_before,
        burnout_after=burnout_after,
        predicted_before=predicted_before,
        predicted_after=predicted_after,
        overloaded_before=overloaded_before,
        overloaded_after=overloaded_after,
        plan=plan,
    )
    reassignment_rows = _build_reassignment_rows(plan, tasks, employees)

    team_csv = os.path.join(output_dir, "frontend_team_workload.csv")
    summary_csv = os.path.join(output_dir, "frontend_summary_cards.csv")
    reassign_csv = os.path.join(output_dir, "frontend_reassignments.csv")

    _write_csv(
        team_csv,
        fieldnames=[
            "employee_id",
            "team_member",
            "available_hours",
            "assigned_hours",
            "load_ratio",
            "overload_risk",
            "burnout_score_rule",
            "burnout_level_rule",
            "predicted_risk_probability",
            "predicted_risk_class",
            "skills",
            "due_48h_tasks",
        ],
        rows=team_rows,
    )
    _write_csv(
        summary_csv,
        fieldnames=[
            "total_available_hours",
            "blocked_hours",
            "total_assigned_hours",
            "over_capacity_hours",
            "overloaded_count_before",
            "overloaded_count_after",
            "overload_hours_before",
            "overload_hours_after",
            "max_ratio_before",
            "max_ratio_after",
            "rule_high_count_before",
            "rule_high_count_after",
            "predicted_high_count_before",
            "predicted_high_count_after",
            "red_alert_count",
            "yellow_alert_count",
            "tasks_due_48h",
            "potential_overload_change_hours",
            "estimated_task_moves",
        ],
        rows=[summary_row],
    )
    _write_csv(
        reassign_csv,
        fieldnames=[
            "move_index",
            "task_id",
            "task_title",
            "est_hours",
            "deadline_days",
            "from_employee_id",
            "to_employee_id",
            "from_employee_name",
            "to_employee_name",
            "reason",
            "from_ratio_before",
            "from_ratio_after",
            "to_ratio_before",
            "to_ratio_after",
            "status",
        ],
        rows=reassignment_rows,
    )

    return {
        "team_csv": team_csv,
        "summary_csv": summary_csv,
        "reassignments_csv": reassign_csv,
    }


if __name__ == "__main__":
    base_dir = os.path.dirname(__file__)
    output = export_dashboard_csv(output_dir=os.path.join(base_dir, "data"))

    print("Frontend CSV export complete")
    print("---------------------------")
    print(f"Team workload: {output['team_csv']}")
    print(f"Summary cards: {output['summary_csv']}")
    print(f"Reassignments: {output['reassignments_csv']}")
