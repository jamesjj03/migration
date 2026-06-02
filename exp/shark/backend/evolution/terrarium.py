import threading
import time
from datetime import datetime, timezone

from data.loader import list_data_files, load_csv_with_registry
from db.database import list_terrarium_cycles, save_terrarium_cycle
from evolution.brain import load_brain, species_weights, update_brain
from evolution.engine import run_evolution


class TerrariumRunner:
    def __init__(self):
        self._lock = threading.RLock()
        self._thread = None
        self._stop = threading.Event()
        self.status = {
            "running": False,
            "mode": "idle",
            "last_message": "Terrarium is idle.",
            "started_at": None,
            "current_cycle": 0,
            "target_cycles": 0,
        }

    def start(self, settings):
        with self._lock:
            if self._thread and self._thread.is_alive():
                return self.snapshot()
            self._stop.clear()
            self.status.update(
                {
                    "running": True,
                    "mode": "auto",
                    "last_message": "Terrarium is waking up.",
                    "started_at": datetime.now(timezone.utc).isoformat(),
                    "current_cycle": 0,
                    "target_cycles": int(settings.get("cycles", 0)),
                }
            )
            self._thread = threading.Thread(target=self._run_loop, args=(settings,), daemon=True)
            self._thread.start()
            return self.snapshot()

    def stop(self):
        self._stop.set()
        with self._lock:
            self.status["last_message"] = "Stop requested. Current cycle will finish first."
        return self.snapshot()

    def step(self, settings):
        with self._lock:
            if self._thread and self._thread.is_alive():
                return self.snapshot()
            self.status.update(
                {
                    "running": True,
                    "mode": "single_cycle",
                    "last_message": "Running one terrarium cycle.",
                    "started_at": datetime.now(timezone.utc).isoformat(),
                    "current_cycle": 0,
                    "target_cycles": 1,
                }
            )
        summary = run_cycle(settings)
        with self._lock:
            self.status.update({"running": False, "mode": "idle", "last_message": "Single cycle complete.", "current_cycle": 1})
        return {"status": self.snapshot(), "summary": summary}

    def snapshot(self):
        with self._lock:
            status = dict(self.status)
        return {
            **status,
            "brain": load_brain(),
            "recent_cycles": list_terrarium_cycles(10),
        }

    def _run_loop(self, settings):
        cycles = int(settings.get("cycles", 0))
        sleep_seconds = max(0, float(settings.get("sleep_seconds", 2)))
        completed = 0
        while not self._stop.is_set() and (cycles <= 0 or completed < cycles):
            with self._lock:
                self.status["current_cycle"] = completed + 1
                self.status["last_message"] = f"Running cycle {completed + 1}."
            try:
                summary = run_cycle(settings)
                with self._lock:
                    self.status["last_message"] = f"Cycle {completed + 1} complete. Best score: {summary['champion_score']}."
            except Exception as exc:
                with self._lock:
                    self.status["last_message"] = f"Cycle failed: {exc}"
                break
            completed += 1
            if sleep_seconds:
                time.sleep(sleep_seconds)
        with self._lock:
            self.status["running"] = False
            self.status["mode"] = "idle"
            if self._stop.is_set():
                self.status["last_message"] = "Terrarium stopped."
            else:
                self.status["last_message"] = "Terrarium finished its cycle target."


def pick_data_file(settings):
    requested = settings.get("data_file")
    if requested:
        return requested
    files = list_data_files()
    if not files:
        raise ValueError("No CSV files found in sample_data.")
    return files[0]["file"]


def run_cycle(settings):
    data_file = pick_data_file(settings)
    df, dataset = load_csv_with_registry(data_file)
    symbol = data_file.split("_")[0].upper()
    brain = load_brain()
    weighted_brain = {**brain, "species_weights": species_weights(brain)}
    evolution_settings = {
        "population_size": int(settings.get("population_size", 50)),
        "generations": int(settings.get("generations", 20)),
        "elite_count": int(settings.get("elite_count", 8)),
        "mutation_rate": float(settings.get("mutation_rate", 0.2)),
        "starting_cash": float(settings.get("starting_cash", 1000)),
        "fee_pct": float(settings.get("fee_pct", 0.001)),
        "slippage_pct": float(settings.get("slippage_pct", 0.0005)),
        "split_percentages": settings.get("split_percentages") or {"train": 0.6, "validation": 0.2, "locked_test": 0.2},
        "stress": settings.get("stress") or {},
        "dataset": dataset,
    }
    result = run_evolution(df, data_file, symbol, evolution_settings, brain=weighted_brain)
    next_brain = update_brain(result["results"])
    champion = result["champion"]
    summary = {
        "data_file": data_file,
        "simulations": evolution_settings["population_size"] * evolution_settings["generations"],
        "champion_species": champion["species"] if champion else None,
        "champion_score": champion["metrics"]["survival_score"] if champion else None,
        "champion_return": champion["metrics"]["total_return_pct"] if champion else None,
        "validation_score": champion["metrics"].get("validation_survival_score") if champion else None,
        "train_validation_gap": champion["metrics"].get("train_validation_gap") if champion else None,
        "gauntlet_average": champion["gauntlet_metrics"]["average_survival_score"] if champion else None,
        "gauntlet_worst": champion["gauntlet_metrics"]["worst_survival_score"] if champion else None,
        "worst_environment": champion["gauntlet_metrics"]["worst_environment"] if champion else None,
        "locked_test": result["locked_test_metrics"],
        "brain_cycles": next_brain["cycles_completed"],
    }
    save_terrarium_cycle(data_file, "complete", evolution_settings, summary)
    return summary


terrarium_runner = TerrariumRunner()
