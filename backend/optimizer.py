"""Core workload, imbalance detection, reallocation, and simulation logic for NoBurnOut."""

import copy
from typing import Dict, List, Optional, Tuple

try:
    from .burnout_model import compute_employee_features, burnout_risk_score
except ImportError:
    from burnout_model import compute_employee_features, burnout_risk_score

try:
    from .data_generator import generate_week_snapshot
except ImportError:
    from data_generator import generate_week_snapshot

try:
    from .predict_risk import predict_burnout_risk
except ImportError:
    try:
        from predict_risk import predict_burnout_risk
    except ImportError:
        predict_burnout_risk = None


def calculate_workload(employees: List[dict], tasks: List[dict]) -> Dict[int, dict]:
    """Compute assigned hours and workload ratio for each employee.

    Args:
        employees: List of employee dictionaries with keys:
            id, name, available_hours, skills
        tasks: List of task dictionaries with keys:
            id, title, owner_id, est_hours, priority, required_skills, deadline_days

    Returns:
        Mapping of employee_id to workload stats:
        {
            "assigned_hours": float,
            "available_hours": float,
            "workload_ratio": float
        }
    """
    workload: Dict[int, dict] = {}

    for employee in employees:
        employee_id = employee["id"]
        available_hours = float(employee["available_hours"])
        workload[employee_id] = {
            "assigned_hours": 0.0,
            "available_hours": available_hours,
            "workload_ratio": 0.0,
        }

    for task in tasks:
        owner_id = task["owner_id"]
        if owner_id in workload:
            workload[owner_id]["assigned_hours"] += float(task["est_hours"])

    for stats in workload.values():
        available = stats["available_hours"]
        assigned = stats["assigned_hours"]
        if available <= 0:
            stats["workload_ratio"] = 0.0 if assigned == 0 else float("inf")
        else:
            stats["workload_ratio"] = assigned / available

    return workload


def detect_imbalance(
    workload_dict: Dict[int, dict],
    overload_threshold: float = 1.0,
    underload_threshold: float = 0.7,
) -> Tuple[List[int], List[int]]:
    """Detect overloaded and underloaded employees from workload metrics.

    Args:
        workload_dict: Output from calculate_workload().
        overload_threshold: Ratio above which an employee is overloaded.
        underload_threshold: Ratio below which an employee is underloaded.

    Returns:
        Tuple of (overloaded_ids, underloaded_ids).
    """
    overloaded_ids: List[int] = []
    underloaded_ids: List[int] = []

    for employee_id, stats in workload_dict.items():
        ratio = stats["workload_ratio"]
        if ratio > overload_threshold:
            overloaded_ids.append(employee_id)
        elif ratio < underload_threshold:
            underloaded_ids.append(employee_id)

    return overloaded_ids, underloaded_ids


def get_burnout_snapshot(employees: List[dict], tasks: List[dict]) -> Dict[int, dict]:
    """Compute burnout risk snapshot for all employees.

    Args:
        employees: List of employee dictionaries.
        tasks: List of task dictionaries.

    Returns:
        Dictionary keyed by employee_id containing risk_score, risk_level, and top_drivers.
    """
    features = compute_employee_features(employees, tasks)
    return burnout_risk_score(features)


def get_predicted_burnout_snapshot(
    employees: List[dict],
    tasks: List[dict],
    threshold: Optional[float] = None,
) -> Dict[int, dict]:
    """Compute model-predicted burnout risk probabilities if model is available."""
    if predict_burnout_risk is None:
        return {}

    try:
        return predict_burnout_risk(employees, tasks, threshold=threshold)
    except FileNotFoundError:
        return {}


def _ratio(assigned_hours: float, available_hours: float) -> float:
    """Compute workload ratio safely."""
    if available_hours <= 0:
        return 0.0 if assigned_hours == 0 else float("inf")
    return assigned_hours / available_hours


def generate_reallocation_plan(
    employees: List[dict],
    tasks: List[dict],
    overload_threshold: float = 1.0,
    underload_threshold: float = 0.7,
    include_impact: bool = True,
) -> List[dict]:
    """Generate a greedy reassignment plan to reduce overload.

    Notes:
        - The algorithm assumes lower `priority` means lower importance and moves
          those tasks first (ascending priority order).
        - Candidate receivers are limited to currently underloaded employees.
        - A move is valid only if receiver has all required skills and stays at or
          below overload_threshold after assignment.
        - Plan schema is stable with keys:
          task_id, from_employee_id, to_employee_id, reason, and optional impact.
    """
    employee_skills = {
        employee["id"]: set(employee.get("skills", [])) for employee in employees
    }
    working_tasks = [task.copy() for task in tasks]
    workload = calculate_workload(employees, working_tasks)
    plan: List[dict] = []

    while True:
        overloaded_ids, underloaded_ids = detect_imbalance(
            workload,
            overload_threshold=overload_threshold,
            underload_threshold=underload_threshold,
        )
        if not overloaded_ids:
            break

        most_overloaded_id = max(
            overloaded_ids, key=lambda employee_id: workload[employee_id]["workload_ratio"]
        )
        owned_tasks = [
            task for task in working_tasks if task["owner_id"] == most_overloaded_id
        ]
        owned_tasks.sort(key=lambda task: task["priority"])

        moved_in_this_round = False

        for task in owned_tasks:
            task_hours = float(task["est_hours"])
            required_skills = set(task.get("required_skills", []))
            best_receiver_id = None
            best_receiver_ratio_after = None

            from_assigned_before = workload[most_overloaded_id]["assigned_hours"]
            from_available = workload[most_overloaded_id]["available_hours"]
            from_ratio_before = workload[most_overloaded_id]["workload_ratio"]

            for candidate_id in underloaded_ids:
                if candidate_id == most_overloaded_id:
                    continue
                if not required_skills.issubset(employee_skills.get(candidate_id, set())):
                    continue

                to_assigned_before = workload[candidate_id]["assigned_hours"]
                to_available = workload[candidate_id]["available_hours"]
                to_ratio_after = _ratio(to_assigned_before + task_hours, to_available)

                if to_ratio_after > overload_threshold:
                    continue

                if (
                    best_receiver_id is None
                    or to_ratio_after < best_receiver_ratio_after
                ):
                    best_receiver_id = candidate_id
                    best_receiver_ratio_after = to_ratio_after

            if best_receiver_id is None:
                continue

            to_assigned_before = workload[best_receiver_id]["assigned_hours"]
            to_available = workload[best_receiver_id]["available_hours"]
            to_ratio_before = workload[best_receiver_id]["workload_ratio"]

            task["owner_id"] = best_receiver_id

            workload[most_overloaded_id]["assigned_hours"] = from_assigned_before - task_hours
            workload[most_overloaded_id]["workload_ratio"] = _ratio(
                workload[most_overloaded_id]["assigned_hours"],
                from_available,
            )

            workload[best_receiver_id]["assigned_hours"] = to_assigned_before + task_hours
            workload[best_receiver_id]["workload_ratio"] = _ratio(
                workload[best_receiver_id]["assigned_hours"],
                to_available,
            )

            move = {
                "task_id": task["id"],
                "from_employee_id": most_overloaded_id,
                "to_employee_id": best_receiver_id,
                "reason": (
                    f"Moved task {task['id']} (priority {task['priority']}) from employee "
                    f"{most_overloaded_id} to {best_receiver_id}; receiver had required "
                    "skills and remained within capacity."
                ),
            }
            if include_impact:
                move["impact"] = {
                    "from_ratio_before": round(from_ratio_before, 4),
                    "from_ratio_after": round(workload[most_overloaded_id]["workload_ratio"], 4),
                    "to_ratio_before": round(to_ratio_before, 4),
                    "to_ratio_after": round(workload[best_receiver_id]["workload_ratio"], 4),
                }

            plan.append(move)

            moved_in_this_round = True
            break

        if not moved_in_this_round:
            break

    return plan


def generate_reallocation_plan_for_employee(
    employee_id: int,
    employees: List[dict],
    tasks: List[dict],
    overload_threshold: float = 1.0,
    underload_threshold: float = 0.7,
    include_impact: bool = True,
    max_moves: Optional[int] = None,
) -> List[dict]:
    """Generate a greedy reassignment plan for one specific employee.

    This is intended for manager-driven "reassign this person" workflows.
    The function returns only moves where `from_employee_id == employee_id`.
    """
    employee_skills = {
        employee["id"]: set(employee.get("skills", [])) for employee in employees
    }
    working_tasks = [task.copy() for task in tasks]
    workload = calculate_workload(employees, working_tasks)
    plan: List[dict] = []

    if employee_id not in workload:
        return plan

    while True:
        overloaded_ids, underloaded_ids = detect_imbalance(
            workload,
            overload_threshold=overload_threshold,
            underload_threshold=underload_threshold,
        )
        if employee_id not in overloaded_ids:
            break

        owned_tasks = [task for task in working_tasks if task["owner_id"] == employee_id]
        owned_tasks.sort(key=lambda task: task["priority"])

        moved_in_this_round = False
        for task in owned_tasks:
            task_hours = float(task["est_hours"])
            required_skills = set(task.get("required_skills", []))
            best_receiver_id = None
            best_receiver_ratio_after = None

            from_assigned_before = workload[employee_id]["assigned_hours"]
            from_available = workload[employee_id]["available_hours"]
            from_ratio_before = workload[employee_id]["workload_ratio"]

            for candidate_id in underloaded_ids:
                if candidate_id == employee_id:
                    continue
                if not required_skills.issubset(employee_skills.get(candidate_id, set())):
                    continue

                to_assigned_before = workload[candidate_id]["assigned_hours"]
                to_available = workload[candidate_id]["available_hours"]
                to_ratio_after = _ratio(to_assigned_before + task_hours, to_available)
                if to_ratio_after > overload_threshold:
                    continue

                if best_receiver_id is None or to_ratio_after < best_receiver_ratio_after:
                    best_receiver_id = candidate_id
                    best_receiver_ratio_after = to_ratio_after

            if best_receiver_id is None:
                continue

            to_assigned_before = workload[best_receiver_id]["assigned_hours"]
            to_available = workload[best_receiver_id]["available_hours"]
            to_ratio_before = workload[best_receiver_id]["workload_ratio"]

            task["owner_id"] = best_receiver_id
            workload[employee_id]["assigned_hours"] = from_assigned_before - task_hours
            workload[employee_id]["workload_ratio"] = _ratio(
                workload[employee_id]["assigned_hours"],
                from_available,
            )
            workload[best_receiver_id]["assigned_hours"] = to_assigned_before + task_hours
            workload[best_receiver_id]["workload_ratio"] = _ratio(
                workload[best_receiver_id]["assigned_hours"],
                to_available,
            )

            move = {
                "task_id": task["id"],
                "from_employee_id": employee_id,
                "to_employee_id": best_receiver_id,
                "reason": (
                    f"Moved task {task['id']} (priority {task['priority']}) from employee "
                    f"{employee_id} to {best_receiver_id}; receiver had required "
                    "skills and remained within capacity."
                ),
            }
            if include_impact:
                move["impact"] = {
                    "from_ratio_before": round(from_ratio_before, 4),
                    "from_ratio_after": round(workload[employee_id]["workload_ratio"], 4),
                    "to_ratio_before": round(to_ratio_before, 4),
                    "to_ratio_after": round(workload[best_receiver_id]["workload_ratio"], 4),
                }

            plan.append(move)
            moved_in_this_round = True
            break

        if max_moves is not None and len(plan) >= max_moves:
            break
        if not moved_in_this_round:
            break

    return plan


def simulate_plan(
    employees: List[dict], tasks: List[dict], plan: List[dict]
) -> Tuple[List[dict], Dict[int, dict]]:
    """Apply a reassignment plan to deep-copied tasks and return updated state.

    Args:
        employees: Employee dictionaries for workload recomputation.
        tasks: Original list of tasks.
        plan: Reassignment plan where each move contains at least:
            task_id, to_employee_id

    Returns:
        Tuple of:
            - Updated task list (deep copy)
            - Updated workload dictionary
    """
    simulated_tasks = copy.deepcopy(tasks)
    tasks_by_id = {task["id"]: task for task in simulated_tasks}

    for move in plan:
        task_id = move.get("task_id")
        from_employee_id = move.get("from_employee_id")
        to_employee_id = move.get("to_employee_id")
        if task_id not in tasks_by_id or to_employee_id is None:
            continue

        task_ref = tasks_by_id[task_id]
        # Guard against applying stale moves when ownership has changed unexpectedly.
        if from_employee_id is not None and task_ref["owner_id"] != from_employee_id:
            continue
        task_ref["owner_id"] = to_employee_id

    workload_after = calculate_workload(employees, simulated_tasks)
    return simulated_tasks, workload_after


def _print_workload_ratios(employees: List[dict], workload: Dict[int, dict], label: str) -> None:
    """Print workload ratio summary for each employee."""
    print(label)
    print("-" * len(label))
    for employee in employees:
        employee_id = employee["id"]
        row = workload[employee_id]
        print(
            f"{employee['name']} (id={employee_id}): "
            f"assigned={row['assigned_hours']:.1f}h, "
            f"available={row['available_hours']:.1f}h, "
            f"ratio={row['workload_ratio']:.2f}"
        )


def _print_burnout_risk(employees: List[dict], risk_snapshot: Dict[int, dict], label: str) -> None:
    """Print burnout risk summary for each employee."""
    print(label)
    print("-" * len(label))
    for employee in employees:
        employee_id = employee["id"]
        risk = risk_snapshot[employee_id]
        print(
            f"{employee['name']} (id={employee_id}): "
            f"score={risk['risk_score']}, "
            f"level={risk['risk_level']}, "
            f"drivers={risk['top_drivers']}"
        )


def _print_predicted_burnout_risk(
    employees: List[dict], predicted_snapshot: Dict[int, dict], label: str
) -> None:
    """Print model-predicted risk probabilities if available."""
    if not predicted_snapshot:
        print(f"{label}: Model not available")
        return

    print(label)
    print("-" * len(label))
    for employee in employees:
        employee_id = employee["id"]
        row = predicted_snapshot[employee_id]
        classification = row["classification"]
        if classification == "HIGH_RISK":
            action = "ESCALATE"
        elif classification == "WATCHLIST":
            action = "MONITOR"
        else:
            action = "NORMAL"
        print(
            f"{employee['name']} (id={employee_id}): "
            f"probability={row['risk_probability']:.2f}, "
            f"class={classification}, "
            f"high_risk={row['predicted_high_risk']}, "
            f"threshold={row['threshold_used']:.2f}, "
            f"model_action={action}"
        )


def _print_audit_log(plan: List[dict]) -> None:
    """Print reassignment plan as an audit-friendly log."""
    print("Reallocation Audit Log")
    print("----------------------")
    if not plan:
        print("No valid moves found.")
        return

    for index, move in enumerate(plan, start=1):
        print(
            f"{index}. Task {move['task_id']}: "
            f"{move['from_employee_id']} -> {move['to_employee_id']}"
        )
        print(f"   Reason: {move['reason']}")
        impact = move.get("impact")
        if impact:
            print(
                "   Impact: "
                f"from {impact['from_ratio_before']:.2f} -> {impact['from_ratio_after']:.2f}, "
                f"to {impact['to_ratio_before']:.2f} -> {impact['to_ratio_after']:.2f}"
            )


def _total_overload_hours(workload: Dict[int, dict]) -> float:
    """Sum overload hours above available capacity across employees."""
    return sum(
        max(0.0, row["assigned_hours"] - row["available_hours"])
        for row in workload.values()
    )


def _rule_high_count(risk_snapshot: Dict[int, dict]) -> int:
    """Count employees with HIGH rule-based risk."""
    return sum(1 for row in risk_snapshot.values() if row["risk_level"] == "HIGH")


def _model_high_count(predicted_snapshot: Dict[int, dict]) -> int:
    """Count employees flagged HIGH_RISK by the model."""
    return sum(1 for row in predicted_snapshot.values() if row.get("predicted_high_risk"))


def _print_executive_summary(
    workload_before: Dict[int, dict],
    workload_after: Dict[int, dict],
    risk_before: Dict[int, dict],
    risk_after: Dict[int, dict],
    predicted_before: Dict[int, dict],
    predicted_after: Dict[int, dict],
    overloaded_before: List[int],
    overloaded_after: List[int],
    plan: List[dict],
) -> None:
    """Print concise before/after KPI summary for demo storytelling."""
    overload_hours_before = _total_overload_hours(workload_before)
    overload_hours_after = _total_overload_hours(workload_after)
    max_ratio_before = max(row["workload_ratio"] for row in workload_before.values())
    max_ratio_after = max(row["workload_ratio"] for row in workload_after.values())

    print("Executive Summary")
    print("-----------------")
    print(f"Task moves: {len(plan)}")
    print(f"Overloaded employees: {len(overloaded_before)} -> {len(overloaded_after)}")
    print(f"Total overload hours: {overload_hours_before:.1f}h -> {overload_hours_after:.1f}h")
    print(f"Max workload ratio: {max_ratio_before:.2f} -> {max_ratio_after:.2f}")
    print(
        f"Rule HIGH risk employees: {_rule_high_count(risk_before)} -> {_rule_high_count(risk_after)}"
    )
    if predicted_before and predicted_after:
        print(
            f"Model HIGH_RISK employees: "
            f"{_model_high_count(predicted_before)} -> {_model_high_count(predicted_after)}"
        )
    print()


if __name__ == "__main__":
    employees_demo, tasks_demo = generate_week_snapshot(
        num_employees=25,
        week_index=0,
        seed=2,
    )

    workload_before = calculate_workload(employees_demo, tasks_demo)
    risk_before = get_burnout_snapshot(employees_demo, tasks_demo)
    predicted_before = get_predicted_burnout_snapshot(employees_demo, tasks_demo)
    overloaded_before, underloaded_before = detect_imbalance(workload_before)

    _print_workload_ratios(employees_demo, workload_before, "Workload Ratios BEFORE")
    print(f"Overloaded IDs BEFORE: {overloaded_before}")
    print(f"Underloaded IDs BEFORE: {underloaded_before}")
    print()
    _print_burnout_risk(employees_demo, risk_before, "Burnout Risk BEFORE")
    print()
    _print_predicted_burnout_risk(
        employees_demo,
        predicted_before,
        "Predicted Burnout Risk BEFORE",
    )
    print()

    plan_demo = generate_reallocation_plan(
        employees_demo,
        tasks_demo,
        include_impact=True,
    )
    _print_audit_log(plan_demo)
    print()

    tasks_after, workload_after = simulate_plan(employees_demo, tasks_demo, plan_demo)
    risk_after = get_burnout_snapshot(employees_demo, tasks_after)
    predicted_after = get_predicted_burnout_snapshot(employees_demo, tasks_after)
    overloaded_after, underloaded_after = detect_imbalance(workload_after)

    _print_executive_summary(
        workload_before=workload_before,
        workload_after=workload_after,
        risk_before=risk_before,
        risk_after=risk_after,
        predicted_before=predicted_before,
        predicted_after=predicted_after,
        overloaded_before=overloaded_before,
        overloaded_after=overloaded_after,
        plan=plan_demo,
    )

    _print_workload_ratios(employees_demo, workload_after, "Workload Ratios AFTER")
    print(f"Overloaded IDs AFTER: {overloaded_after}")
    print(f"Underloaded IDs AFTER: {underloaded_after}")
    print()
    _print_burnout_risk(employees_demo, risk_after, "Burnout Risk AFTER")
    print()
    _print_predicted_burnout_risk(
        employees_demo,
        predicted_after,
        "Predicted Burnout Risk AFTER",
    )

    max_ratio_before = max(row["workload_ratio"] for row in workload_before.values())
    max_ratio_after = max(row["workload_ratio"] for row in workload_after.values())
    overload_hours_before = _total_overload_hours(workload_before)
    overload_hours_after = _total_overload_hours(workload_after)
    most_overloaded_before = (
        max(overloaded_before, key=lambda employee_id: workload_before[employee_id]["workload_ratio"])
        if overloaded_before
        else None
    )
    risk_improved = False
    if most_overloaded_before is not None:
        risk_improved = (
            risk_after[most_overloaded_before]["risk_score"]
            < risk_before[most_overloaded_before]["risk_score"]
        )
    ratio_improved = max_ratio_after < max_ratio_before
    overload_hours_improved = overload_hours_after < overload_hours_before

    print()
    print("Improvement Check")
    print("-----------------")
    print(
        f"Max workload ratio: BEFORE={max_ratio_before:.2f}, "
        f"AFTER={max_ratio_after:.2f}"
    )
    if most_overloaded_before is not None:
        print(
            f"Most overloaded employee risk score: "
            f"BEFORE={risk_before[most_overloaded_before]['risk_score']}, "
            f"AFTER={risk_after[most_overloaded_before]['risk_score']}"
        )
    print(
        f"Total overload hours: "
        f"BEFORE={overload_hours_before:.1f}, AFTER={overload_hours_after:.1f}"
    )
    print(
        f"Improved? {'YES' if (ratio_improved or risk_improved or overload_hours_improved) else 'NO'} "
        "(max ratio OR overload hours OR overloaded employee risk decreased)"
    )
