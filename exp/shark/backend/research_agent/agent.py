from collections import defaultdict

from data.loader import list_data_files, load_csv_with_registry
from db.database import (
    enqueue_experiment,
    get_experiment,
    list_bots,
    list_experiments,
    list_research_notes,
    list_reward_events,
    list_runs,
    save_research_note,
    save_reward_event,
    update_experiment_status,
    upsert_bot,
)
from evolution.engine import run_evolution


SAFETY_RULES = [
    "Real money disabled",
    "Broker access disabled",
    "Self-code editing disabled",
    "Human approval required",
    "Research agent cannot install packages or access external accounts",
]


def bot_id_for_run(run):
    return run.get("individual_id") or f"run-{run['id']}"


def status_for_run(run):
    metrics = run["metrics"]
    split = run.get("split_metrics") or {}
    gauntlet = run.get("gauntlet_metrics") or {}
    train = split.get("train", {}).get("survival_score", metrics.get("train_survival_score", metrics.get("survival_score", 0)))
    validation = split.get("validation", {}).get("survival_score", metrics.get("validation_survival_score", metrics.get("survival_score", 0)))
    drawdown = metrics.get("max_drawdown_pct", 0)
    trades = metrics.get("number_of_trades", 0)
    worst = gauntlet.get("worst_survival_score", metrics.get("survival_score", 0))

    if validation < 0 or worst < -5 or drawdown > 18 or trades > 40 or train > validation + 8:
        return "quarantined"
    if metrics.get("survival_score", 0) >= 5 and validation >= 0:
        return "champion"
    return "active"


def risk_score_for_run(run):
    metrics = run["metrics"]
    gauntlet = run.get("gauntlet_metrics") or {}
    drawdown = metrics.get("max_drawdown_pct", 0)
    trades = metrics.get("number_of_trades", 0)
    std = gauntlet.get("score_std_dev", 0)
    worst_penalty = max(0, -gauntlet.get("worst_survival_score", 0))
    return round(drawdown + (trades * 0.15) + std + worst_penalty, 4)


def register_bot_from_run(run):
    split = run.get("split_metrics") or {}
    bot = {
        "bot_id": bot_id_for_run(run),
        "run_id": run["id"],
        "species": run["species"] or "unknown",
        "genes": run["genes"],
        "generation": run.get("generation"),
        "parent_ids": run.get("parent_ids") or [],
        "training_score": split.get("train", {}).get("survival_score", run["metrics"].get("train_survival_score")),
        "validation_score": split.get("validation", {}).get("survival_score", run["metrics"].get("validation_survival_score")),
        "test_score": split.get("locked_test", split.get("test", {})).get("survival_score"),
        "live_paper_score": None,
        "risk_score": risk_score_for_run(run),
        "survival_score": run["metrics"].get("survival_score", 0),
        "status": status_for_run(run),
    }
    upsert_bot(bot)
    return bot


def reward_run(run, bot):
    metrics = run["metrics"]
    split = run.get("split_metrics") or {}
    gauntlet = run.get("gauntlet_metrics") or {}
    bot_id = bot["bot_id"]

    validation = split.get("validation", {}).get("survival_score", metrics.get("validation_survival_score", metrics.get("survival_score", 0)))
    train = split.get("train", {}).get("survival_score", metrics.get("train_survival_score", metrics.get("survival_score", 0)))
    drawdown = metrics.get("max_drawdown_pct", 0)
    trades = metrics.get("number_of_trades", 0)
    worst = gauntlet.get("worst_survival_score")

    if validation > 0:
        save_reward_event(bot_id, "validation_survival", round(validation, 4), "Positive validation survival score.", "validation")
    else:
        save_reward_event(bot_id, "validation_failure", round(validation - 2, 4), "Failed to survive validation.", "validation")

    if worst is not None:
        save_reward_event(bot_id, "stress_worst_case", round(worst, 4), "Worst stress-environment score.", "stress")

    if drawdown <= 2:
        save_reward_event(bot_id, "low_drawdown", 2.0, "Kept drawdown low.", "backtest")
    elif drawdown > 10:
        save_reward_event(bot_id, "high_drawdown", -drawdown, "Drawdown was too high.", "backtest")

    if trades == 0:
        save_reward_event(bot_id, "no_trade", -1.0, "No closed trades; may be too inactive.", "backtest")
    elif trades > 30:
        save_reward_event(bot_id, "overtrading", -4.0, "Too many trades for the current sample.", "backtest")

    mismatch = metrics.get("train_validation_gap", train - validation)
    if mismatch > 8:
        save_reward_event(bot_id, "overfit_warning", round(-mismatch, 4), "Train score greatly exceeded validation score.", "validation")


def summarize_species(runs):
    groups = defaultdict(list)
    for run in runs:
        groups[run["species"] or "unknown"].append(run)
    summary = []
    for species, items in groups.items():
        avg_score = sum(item["metrics"].get("survival_score", 0) for item in items) / len(items)
        best = max(items, key=lambda item: item["metrics"].get("survival_score", -999))
        summary.append(
            {
                "species": species,
                "count": len(items),
                "average_score": round(avg_score, 4),
                "best_run_id": best["id"],
                "best_score": best["metrics"].get("survival_score", 0),
            }
        )
    return sorted(summary, key=lambda item: item["best_score"], reverse=True)


def propose_experiments(runs, species_summary):
    files = list_data_files()
    data_file = files[0]["file"] if files else None
    proposals = []
    if not data_file:
        return proposals

    best_species = species_summary[0]["species"] if species_summary else "trend_following"
    proposals.append(
        {
            "reason": f"Exploit the current strongest species: {best_species}. Run a larger gauntlet pass around its neighborhood.",
            "config": {
                "data_file": data_file,
                "population_size": 60,
                "generations": 12,
                "elite_count": 8,
                "mutation_rate": 0.18,
                "starting_cash": 1000,
            },
            "parent_run_id": species_summary[0]["best_run_id"] if species_summary else None,
        }
    )
    proposals.append(
        {
            "reason": "Exploration pass: increase mutation so weaker species still get chances to discover new shapes.",
            "config": {
                "data_file": data_file,
                "population_size": 45,
                "generations": 10,
                "elite_count": 6,
                "mutation_rate": 0.35,
                "starting_cash": 1000,
            },
            "parent_run_id": None,
        }
    )

    high_overfit = [
        run for run in runs
        if run["metrics"].get("train_survival_score", 0) > run["metrics"].get("validation_survival_score", 0) + 5
    ]
    if high_overfit:
        parent = high_overfit[0]
        proposals.append(
            {
                "reason": "Overfit audit: recent bots look better on train than validation. Run a conservative mutation pass.",
                "config": {
                    "data_file": data_file,
                    "population_size": 40,
                    "generations": 8,
                    "elite_count": 5,
                    "mutation_rate": 0.12,
                    "starting_cash": 1000,
                    "stress": {"increased_fees": True, "increased_slippage": True},
                },
                "parent_run_id": parent["id"],
            }
        )
    return proposals


def inspect_completed_runs(limit=100, create_queue=True):
    runs = [run for run in list_runs(limit) if run.get("species")]
    bots = []
    quarantined = []
    findings = []

    for run in runs:
        bot = register_bot_from_run(run)
        bots.append(bot)
        reward_run(run, bot)
        if bot["status"] == "quarantined":
            quarantined.append(bot)

    species_summary = summarize_species(runs)
    if species_summary:
        leader = species_summary[0]
        findings.append(
            {
                "severity": "info",
                "title": f"Current strongest species: {leader['species']}",
                "body": f"{leader['species']} has the best observed run score at {leader['best_score']}. Keep testing it, but do not trust it without validation and gauntlet stability.",
            }
        )
    if quarantined:
        findings.append(
            {
                "severity": "warning",
                "title": f"{len(quarantined)} bots quarantined",
                "body": "Some bots showed overfit, high drawdown, weak validation, too many trades, or stress failure. They cannot be promoted as champions.",
            }
        )

    proposals = propose_experiments(runs, species_summary)
    queued_ids = []
    if create_queue:
        for proposal in proposals:
            queued_ids.append(enqueue_experiment(proposal["reason"], proposal["config"], proposal.get("parent_run_id")))

    note_id = save_research_note(
        "inspection",
        "info" if not quarantined else "warning",
        "Research agent inspection complete",
        f"Inspected {len(runs)} runs, registered {len(bots)} bots, quarantined {len(quarantined)}, proposed {len(proposals)} experiments.",
        data={"findings": findings, "species_summary": species_summary, "queued_ids": queued_ids},
    )
    return {
        "note_id": note_id,
        "safety_rules": SAFETY_RULES,
        "findings": findings,
        "species_summary": species_summary,
        "queued_experiment_ids": queued_ids,
        "bots_registered": len(bots),
        "quarantined": len(quarantined),
        "recent_notes": list_research_notes(20),
        "queued_experiments": list_experiments(50),
    }


def run_queued_experiment(experiment_id):
    experiment = get_experiment(experiment_id)
    if not experiment:
        raise ValueError("Experiment not found")
    if experiment["status"] not in {"queued", "failed"}:
        raise ValueError(f"Experiment is {experiment['status']}, not queued")

    config = experiment["config_json"]
    data_file = config["data_file"]
    df, dataset = load_csv_with_registry(data_file)
    symbol = data_file.split("_")[0].upper()
    config["dataset"] = dataset
    update_experiment_status(experiment_id, "running")
    try:
        result = run_evolution(df, data_file, symbol, config)
        champion = result["champion"]
        summary = {
            "champion_species": champion["species"] if champion else None,
            "fitness": champion["metrics"]["survival_score"] if champion else None,
            "validation": champion["metrics"].get("validation_survival_score") if champion else None,
            "gauntlet_average": champion["gauntlet_metrics"]["average_survival_score"] if champion else None,
            "worst_environment": champion["gauntlet_metrics"]["worst_environment"] if champion else None,
            "locked_test": result["locked_test_metrics"],
        }
        update_experiment_status(experiment_id, "complete", summary)
        save_research_note(
            "experiment_result",
            "info",
            f"Experiment #{experiment_id} complete",
            f"Champion: {summary['champion_species']} with fitness {summary['fitness']}.",
            related_run_id=champion.get("run_id") if champion else None,
            data=summary,
        )
        return summary
    except Exception as exc:
        update_experiment_status(experiment_id, "failed", {"error": str(exc)})
        raise


def reject_experiment(experiment_id):
    experiment = get_experiment(experiment_id)
    if not experiment:
        raise ValueError("Experiment not found")
    update_experiment_status(experiment_id, "rejected", {"reason": "Rejected by user"})
    return get_experiment(experiment_id)


def research_dashboard():
    return {
        "safety_rules": SAFETY_RULES,
        "notes": list_research_notes(50),
        "experiments": list_experiments(50),
        "bots": list_bots(limit=100),
        "quarantine": list_bots(status="quarantined", limit=100),
        "reward_events": list_reward_events(100),
    }
