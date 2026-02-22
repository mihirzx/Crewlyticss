# Backend ML + Optimization Module

This folder contains the standalone Python engine used for:

- workload calculation and imbalance detection
- rule-based burnout risk scoring
- logistic-regression burnout prediction
- greedy task reallocation planning + simulation
- demo/export scripts for frontend CSVs

## Key files

- `optimizer.py`: core planning engine + simulation + demo
- `burnout_model.py`: deterministic feature extraction + risk scoring
- `predictor_features.py`: ML feature extraction
- `train_logreg.py`: train logistic regression model and save artifacts
- `predict_risk.py`: load model + infer per-employee risk probability
- `data_generator.py`: synthetic team/task data generation
- `export_frontend_csv.py`: export dashboard-friendly CSVs
- `tests/test_engine.py`: unit tests for constraints/behavior

## Quick start

From repo root:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 optimizer.py
```

## Train predictor

```bash
cd backend
python3 train_logreg.py
```

This writes model artifacts under `backend/models/`.

## Notes
     
- Core logic is deterministic and explainable.
- ML predictor is a secondary signal and should be used alongside workload constraints.

## Run Python API Bridge

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 api_service.py
```

API base URL: `http://127.0.0.1:8001`

Endpoints:

- `GET /health`
- `POST /predict/burnout`
- `POST /plan/reallocate`

The Next.js app proxies these through:

- `POST /api/ml/burnout`
- `POST /api/ml/reallocate`
