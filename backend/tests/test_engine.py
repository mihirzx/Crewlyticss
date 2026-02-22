"""Unit tests for NoBurnOut workload, risk, and reallocation engine."""

import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from burnout_model import burnout_risk_score, compute_employee_features
from optimizer import (
    calculate_workload,
    generate_reallocation_plan,
    generate_reallocation_plan_for_employee,
    simulate_plan,
)


class NoBurnOutEngineTests(unittest.TestCase):
    """Core logic coverage for optimizer and burnout model behavior."""

    def setUp(self) -> None:
        self.employees_realloc = [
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
        self.tasks_realloc = [
            {
                "id": 101,
                "title": "API Refactor",
                "owner_id": 1,
                "est_hours": 16.0,
                "priority": 1,
                "required_skills": ["backend"],
                "deadline_days": 4,
            },
            {
                "id": 102,
                "title": "Auth Service",
                "owner_id": 1,
                "est_hours": 14.0,
                "priority": 2,
                "required_skills": ["python"],
                "deadline_days": 2,
            },
            {
                "id": 103,
                "title": "Incident Cleanup",
                "owner_id": 1,
                "est_hours": 8.0,
                "priority": 3,
                "required_skills": ["python"],
                "deadline_days": 1,
            },
            {
                "id": 104,
                "title": "UI Polish",
                "owner_id": 2,
                "est_hours": 10.0,
                "priority": 2,
                "required_skills": ["frontend"],
                "deadline_days": 5,
            },
            {
                "id": 105,
                "title": "Data Report",
                "owner_id": 3,
                "est_hours": 12.0,
                "priority": 2,
                "required_skills": ["data"],
                "deadline_days": 2,
            },
        ]

        self.employees_no_skill_match = [
            {"id": 1, "name": "Ava", "available_hours": 30, "skills": ["backend"]},
            {"id": 2, "name": "Ben", "available_hours": 40, "skills": ["frontend"]},
            {"id": 3, "name": "Chloe", "available_hours": 40, "skills": ["qa"]},
        ]
        self.tasks_no_skill_match = [
            {
                "id": 201,
                "title": "Service Upgrade",
                "owner_id": 1,
                "est_hours": 26.0,
                "priority": 1,
                "required_skills": ["backend"],
                "deadline_days": 2,
            },
            {
                "id": 202,
                "title": "Hotfix",
                "owner_id": 1,
                "est_hours": 10.0,
                "priority": 2,
                "required_skills": ["backend"],
                "deadline_days": 1,
            },
            {
                "id": 203,
                "title": "UI Task",
                "owner_id": 2,
                "est_hours": 8.0,
                "priority": 3,
                "required_skills": ["frontend"],
                "deadline_days": 5,
            },
        ]

    def test_calculate_workload_ratios(self) -> None:
        """Workload assigned hours and ratios should match expected math."""
        workload = calculate_workload(self.employees_realloc, self.tasks_realloc)
        self.assertAlmostEqual(workload[1]["assigned_hours"], 38.0)
        self.assertAlmostEqual(workload[2]["assigned_hours"], 10.0)
        self.assertAlmostEqual(workload[3]["assigned_hours"], 12.0)
        self.assertAlmostEqual(workload[1]["workload_ratio"], 38.0 / 30.0)
        self.assertAlmostEqual(workload[2]["workload_ratio"], 10.0 / 35.0)
        self.assertAlmostEqual(workload[3]["workload_ratio"], 12.0 / 40.0)

    def test_burnout_scores_within_bounds_and_correct_levels(self) -> None:
        """Risk scoring should stay in [0, 100] and map to proper level bands."""
        features = compute_employee_features(self.employees_realloc, self.tasks_realloc)
        risk = burnout_risk_score(features)

        for employee_id, row in risk.items():
            score = row["risk_score"]
            level = row["risk_level"]
            self.assertGreaterEqual(score, 0, f"score below 0 for employee {employee_id}")
            self.assertLessEqual(score, 100, f"score above 100 for employee {employee_id}")
            if score <= 34:
                self.assertEqual(level, "LOW")
            elif score <= 69:
                self.assertEqual(level, "MEDIUM")
            else:
                self.assertEqual(level, "HIGH")

    def test_reallocation_plan_respects_skill_and_capacity_constraints(self) -> None:
        """Generated plan should never violate skill or capacity constraints."""
        plan = generate_reallocation_plan(self.employees_realloc, self.tasks_realloc)
        self.assertTrue(plan, "Expected at least one move in reallocation-possible scenario")

        employee_by_id = {employee["id"]: employee for employee in self.employees_realloc}
        task_by_id = {task["id"]: task for task in self.tasks_realloc}
        _, workload_after = simulate_plan(self.employees_realloc, self.tasks_realloc, plan)

        for move in plan:
            task = task_by_id[move["task_id"]]
            receiver_id = move["to_employee_id"]
            receiver_skills = set(employee_by_id[receiver_id]["skills"])
            self.assertTrue(set(task["required_skills"]).issubset(receiver_skills))
            self.assertLessEqual(workload_after[receiver_id]["workload_ratio"], 1.0)

    def test_simulate_plan_reflects_owner_changes(self) -> None:
        """Simulation should apply ownership changes to copied task data."""
        plan = generate_reallocation_plan(self.employees_realloc, self.tasks_realloc)
        updated_tasks, _ = simulate_plan(self.employees_realloc, self.tasks_realloc, plan)

        original_owner = {
            task["id"]: task["owner_id"] for task in self.tasks_realloc
        }
        updated_owner = {task["id"]: task["owner_id"] for task in updated_tasks}

        for move in plan:
            self.assertEqual(updated_owner[move["task_id"]], move["to_employee_id"])
            self.assertEqual(original_owner[move["task_id"]], move["from_employee_id"])

    def test_no_reallocation_when_skills_do_not_match(self) -> None:
        """If underloaded employees lack skills, no move should be generated."""
        plan = generate_reallocation_plan(
            self.employees_no_skill_match, self.tasks_no_skill_match
        )
        self.assertEqual(plan, [])

    def test_person_scoped_reallocation_only_moves_selected_employee_tasks(self) -> None:
        """Person-scoped planning should output only moves from the selected employee."""
        selected_employee_id = 1
        plan = generate_reallocation_plan_for_employee(
            employee_id=selected_employee_id,
            employees=self.employees_realloc,
            tasks=self.tasks_realloc,
        )
        self.assertTrue(plan, "Expected at least one move for selected overloaded employee")

        employee_by_id = {employee["id"]: employee for employee in self.employees_realloc}
        task_by_id = {task["id"]: task for task in self.tasks_realloc}
        _, workload_after = simulate_plan(self.employees_realloc, self.tasks_realloc, plan)

        for move in plan:
            self.assertEqual(move["from_employee_id"], selected_employee_id)
            task = task_by_id[move["task_id"]]
            receiver_id = move["to_employee_id"]
            receiver_skills = set(employee_by_id[receiver_id]["skills"])
            self.assertTrue(set(task["required_skills"]).issubset(receiver_skills))
            self.assertLessEqual(workload_after[receiver_id]["workload_ratio"], 1.0)


if __name__ == "__main__":
    unittest.main()
