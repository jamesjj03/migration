from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backtester.engine import run_backtest
from data.loader import list_data_files, load_csv, load_csv_with_registry
from db.database import (
    champion_archives,
    champions,
    get_run,
    get_trades,
    init_db,
    list_datasets,
    list_individuals,
    list_runs,
    list_species_registry,
    save_run,
)
from evolution.brain import load_brain
from evolution.engine import run_evolution
from evolution.terrarium import terrarium_runner
from research_agent.agent import (
    inspect_completed_runs,
    reject_experiment,
    research_dashboard,
    run_queued_experiment,
)
from strategies.factory import DEFAULT_GENES, normalize_species


app = FastAPI(title="Shark Lab API", description="Local-only evolutionary trading research lab. Real-money trading is disabled.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class BacktestRequest(BaseModel):
    data_file: str
    species: str = "trend_following"
    genes: Dict[str, Any] = Field(default_factory=dict)
    split: str = "all"
    split_percentages: Dict[str, float] = Field(default_factory=lambda: {"train": 0.6, "validation": 0.2, "locked_test": 0.2})
    starting_cash: float = 1000
    fee_pct: float = 0.001
    slippage_pct: float = 0.0005
    stress: Optional[Dict[str, Any]] = None


class EvolutionRequest(BaseModel):
    data_file: str
    population_size: int = 12
    generations: int = 3
    mutation_rate: float = 0.25
    elite_count: int = 3
    split_percentages: Dict[str, float] = Field(default_factory=lambda: {"train": 0.6, "validation": 0.2, "locked_test": 0.2})
    starting_cash: float = 1000
    fee_pct: float = 0.001
    slippage_pct: float = 0.0005
    stress: Optional[Dict[str, Any]] = None


class TerrariumRequest(BaseModel):
    data_file: Optional[str] = None
    cycles: int = 0
    population_size: int = 50
    generations: int = 20
    mutation_rate: float = 0.2
    elite_count: int = 8
    split_percentages: Dict[str, float] = Field(default_factory=lambda: {"train": 0.6, "validation": 0.2, "locked_test": 0.2})
    starting_cash: float = 1000
    fee_pct: float = 0.001
    slippage_pct: float = 0.0005
    sleep_seconds: float = 2
    stress: Optional[Dict[str, Any]] = None


class ResearchInspectRequest(BaseModel):
    limit: int = 100
    create_queue: bool = True


@app.on_event("startup")
def startup():
    init_db()


@app.get("/health")
def health():
    return {"status": "ok", "real_money": "disabled", "broker_api": "not_configured"}


@app.get("/data/files")
def data_files():
    return {"files": list_data_files()}


@app.get("/data/datasets")
def datasets():
    for file in list_data_files():
        load_csv_with_registry(file["file"])
    return {"datasets": list_datasets()}


@app.get("/strategies/defaults")
def strategy_defaults():
    return DEFAULT_GENES


@app.get("/species")
def species_registry():
    return {"species": list_species_registry()}


@app.get("/individuals")
def individuals():
    return {"individuals": list_individuals()}


@app.post("/backtest/run")
def backtest(req: BacktestRequest):
    try:
        df, dataset = load_csv_with_registry(req.data_file)
        symbol = req.data_file.split("_")[0].upper()
        species = normalize_species(req.species)
        result = run_backtest(
            df,
            symbol,
            species,
            req.genes,
            req.starting_cash,
            req.fee_pct,
            req.slippage_pct,
            split=req.split,
            stress=req.stress,
            split_percentages=req.split_percentages,
        )
        run_id = save_run("backtest", req.data_file, symbol, species, result["genes"], result["metrics"], result["equity_curve"], result["trades"], dataset_id=dataset["dataset_id"], source_hash=dataset["source_hash"])
        return {"run_id": run_id, "dataset": dataset, **result}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/evolution/run")
def evolution(req: EvolutionRequest):
    try:
        df, dataset = load_csv_with_registry(req.data_file)
        symbol = req.data_file.split("_")[0].upper()
        settings = req.model_dump(exclude={"data_file"})
        settings["dataset"] = dataset
        result = run_evolution(df, req.data_file, symbol, settings)
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/brain")
def brain():
    return load_brain()


@app.get("/terrarium/status")
def terrarium_status():
    return terrarium_runner.snapshot()


@app.post("/terrarium/start")
def terrarium_start(req: TerrariumRequest):
    return terrarium_runner.start(req.model_dump())


@app.post("/terrarium/stop")
def terrarium_stop():
    return terrarium_runner.stop()


@app.post("/terrarium/step")
def terrarium_step(req: TerrariumRequest):
    try:
        return terrarium_runner.step(req.model_dump())
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/research/dashboard")
def research_agent_dashboard():
    return research_dashboard()


@app.post("/research/inspect")
def research_inspect(req: ResearchInspectRequest):
    try:
        return inspect_completed_runs(req.limit, req.create_queue)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/research/experiments/{experiment_id}/approve")
def research_approve_experiment(experiment_id: int):
    try:
        return run_queued_experiment(experiment_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/research/experiments/{experiment_id}/reject")
def research_reject_experiment(experiment_id: int):
    try:
        return reject_experiment(experiment_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/evolution/runs")
def evolution_runs():
    return {"runs": list_runs()}


@app.get("/evolution/runs/{run_id}")
def evolution_run(run_id: int):
    run = get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    return run


@app.get("/strategies/champions")
def strategy_champions():
    return {"champions": champions()}


@app.get("/strategies/archives")
def strategy_archives():
    return {"archives": champion_archives()}


@app.get("/trades/{run_id}")
def trades(run_id: int):
    return {"trades": get_trades(run_id)}
