"""Demo script for a 25-employee risk snapshot."""

from typing import Dict

try:
    from .data_generator import generate_week_snapshot
    from .optimizer import (
        calculate_workload,
        detect_imbalance,
        get_burnout_snapshot,
        get_predicted_burnout_snapshot,
    )
except ImportError:
    from data_generator import generate_week_snapshot
    from optimizer import (
        calculate_workload,
        detect_imbalance,
        get_burnout_snapshot,
        get_predicted_burnout_snapshot,
    )


def _display_probability(predicted: Dict[int, dict], employee_id: int) -> str:
    if not predicted:
        return "n/a"
    return f"{predicted[employee_id]['risk_probability']:.2f}"


def _display_class(predicted: Dict[int, dict], employee_id: int) -> str:
    if not predicted:
        return "MODEL_UNAVAILABLE"
    return predicted[employee_id]["classification"]


if __name__ == "__main__":
    employees, tasks = generate_week_snapshot(num_employees=25, week_index=0, seed=2)

    workload = calculate_workload(employees, tasks)
    overloaded_ids, underloaded_ids = detect_imbalance(workload)
    burnout = get_burnout_snapshot(employees, tasks)
    predicted = get_predicted_burnout_snapshot(employees, tasks, threshold=None)

    print("25-Person Team Snapshot")
    print("-----------------------")
    print(f"Employees: {len(employees)}")
    print(f"Tasks: {len(tasks)}")
    print(f"Overloaded count: {len(overloaded_ids)}")
    print(f"Underloaded count: {len(underloaded_ids)}")
    print()

    print(
        "id  name         ratio  assigned/avail  rule_score  rule_level  "
        "pred_prob  pred_class"
    )
    print(
        "--  -----------  -----  --------------  ----------  ----------  "
        "---------  ----------"
    )

    for employee in sorted(employees, key=lambda item: item["id"]):
        employee_id = employee["id"]
        row_workload = workload[employee_id]
        row_risk = burnout[employee_id]

        print(
            f"{employee_id:>2}  "
            f"{employee['name']:<11}  "
            f"{row_workload['workload_ratio']:>5.2f}  "
            f"{row_workload['assigned_hours']:>6.1f}/{row_workload['available_hours']:<5.1f}  "
            f"{row_risk['risk_score']:>10}  "
            f"{row_risk['risk_level']:<10}  "
            f"{_display_probability(predicted, employee_id):>9}  "
            f"{_display_class(predicted, employee_id)}"
        )

    print()
    print(f"Overloaded IDs: {overloaded_ids}")
    print(f"Underloaded IDs: {underloaded_ids}")
