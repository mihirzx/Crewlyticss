"""FastAPI bridge exposing burnout prediction and reallocation endpoints."""

from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from burnout_model import burnout_risk_score, compute_employee_features
from optimizer import (
    calculate_workload,
    detect_imbalance,
    generate_reallocation_plan,
    simulate_plan,
)

try:
    from predict_risk import predict_burnout_risk
except Exception:
    predict_burnout_risk = None


app = FastAPI(title="NoBurnOut API", version="1.0.0")


class PredictRequest(BaseModel):
    employees: List[Dict[str, Any]]
    tasks: List[Dict[str, Any]]
    threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class PlanRequest(BaseModel):
    employees: List[Dict[str, Any]]
    tasks: List[Dict[str, Any]]
    overload_threshold: float = Field(default=1.0)
    underload_threshold: float = Field(default=0.7)
    include_impact: bool = True


def _to_str_key_dict(data: Dict[Any, Any]) -> Dict[str, Any]:
    return {str(key): value for key, value in data.items()}


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.post("/predict/burnout")
def predict_burnout(payload: PredictRequest) -> Dict[str, Any]:
    features = compute_employee_features(payload.employees, payload.tasks)
    rule_based = burnout_risk_score(features)

    predicted: Dict[int, Dict[str, Any]] = {}
    model_available = False

    if predict_burnout_risk is not None:
        try:
            predicted = predict_burnout_risk(
                payload.employees,
                payload.tasks,
                threshold=payload.threshold,
            )
            model_available = True
        except FileNotFoundError:
            model_available = False
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}")

    return {
        "model_available": model_available,
        "rule_based": _to_str_key_dict(rule_based),
        "predicted": _to_str_key_dict(predicted),
    }


@app.post("/plan/reallocate")
def plan_reallocate(payload: PlanRequest) -> Dict[str, Any]:
    workload_before = calculate_workload(payload.employees, payload.tasks)
    overloaded_before, underloaded_before = detect_imbalance(
        workload_before,
        overload_threshold=payload.overload_threshold,
        underload_threshold=payload.underload_threshold,
    )

    plan = generate_reallocation_plan(
        payload.employees,
        payload.tasks,
        overload_threshold=payload.overload_threshold,
        underload_threshold=payload.underload_threshold,
        include_impact=payload.include_impact,
    )

    tasks_after, workload_after = simulate_plan(payload.employees, payload.tasks, plan)
    overloaded_after, underloaded_after = detect_imbalance(
        workload_after,
        overload_threshold=payload.overload_threshold,
        underload_threshold=payload.underload_threshold,
    )

    return {
        "plan": plan,
        "workload_before": _to_str_key_dict(workload_before),
        "workload_after": _to_str_key_dict(workload_after),
        "imbalance_before": {
            "overloaded_ids": overloaded_before,
            "underloaded_ids": underloaded_before,
        },
        "imbalance_after": {
            "overloaded_ids": overloaded_after,
            "underloaded_ids": underloaded_after,
        },
        "tasks_after": tasks_after,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("api_service:app", host="127.0.0.1", port=8001, reload=True)
