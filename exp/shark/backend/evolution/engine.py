import random
import statistics
import uuid

from backtester.engine import run_backtest
from db.database import (
    connect,
    insert_run,
    update_individual_status,
    update_individual_status_in_conn,
    update_run_metrics,
    upsert_individual_in_conn,
)


GENE_RANGES = {
    "trend_following": {
        "fast_window": (2, 6, int),
        "slow_window": (6, 18, int),
        "stop_loss_pct": (0.01, 0.08, float),
        "take_profit_pct": (0.03, 0.16, float),
        "risk_per_trade": (0.005, 0.04, float),
        "max_trades_per_day": (1, 8, int),
    },
    "mean_reversion": {
        "rsi_period": (5, 14, int),
        "oversold_level": (20, 38, int),
        "overbought_level": (62, 82, int),
        "stop_loss_pct": (0.01, 0.08, float),
        "take_profit_pct": (0.03, 0.14, float),
        "risk_per_trade": (0.005, 0.04, float),
        "max_trades_per_day": (1, 8, int),
    },
    "breakout": {
        "lookback_window": (5, 20, int),
        "breakout_threshold_pct": (0.0, 0.015, float),
        "stop_loss_pct": (0.01, 0.08, float),
        "take_profit_pct": (0.03, 0.18, float),
        "risk_per_trade": (0.005, 0.04, float),
        "max_trades_per_day": (1, 6, int),
    },
}


GAUNTLET_ENVIRONMENTS = [
    ("normal", {}),
    ("increased_fees", {"increased_fees": True}),
    ("increased_slippage", {"increased_slippage": True}),
    ("delayed_entry", {"delayed_entry": True}),
    ("random_dropout", {"random_candle_dropout": True}),
    ("fees_plus_slippage", {"increased_fees": True, "increased_slippage": True}),
    ("delay_plus_slippage", {"delayed_entry": True, "increased_slippage": True}),
]


def random_gene(species, key):
    low, high, kind = GENE_RANGES[species][key]
    if kind is int:
        return random.randint(low, high)
    return round(random.uniform(low, high), 5)


def clamp_gene(species, key, value):
    low, high, kind = GENE_RANGES[species][key]
    if kind is int:
        return max(low, min(high, int(round(value))))
    return round(max(low, min(high, float(value))), 5)


def nudge_gene(species, key, value):
    low, high, kind = GENE_RANGES[species][key]
    span = high - low
    shift = random.uniform(-0.18, 0.18) * span
    return clamp_gene(species, key, value + shift)


def random_individual(species, generation=1, parent_ids=None, seed_genes=None):
    genes = {}
    for key in GENE_RANGES[species]:
        if seed_genes and key in seed_genes and random.random() < 0.7:
            genes[key] = nudge_gene(species, key, seed_genes[key])
        else:
            genes[key] = random_gene(species, key)
    return {
        "id": str(uuid.uuid4())[:8],
        "species": species,
        "genes": genes,
        "generation": generation,
        "parent_ids": parent_ids or [],
    }


def mutate(individual, mutation_rate):
    species = individual["species"]
    child = {
        "id": str(uuid.uuid4())[:8],
        "species": species,
        "genes": dict(individual["genes"]),
        "generation": individual["generation"] + 1,
        "parent_ids": [individual["id"]],
    }
    for key in child["genes"]:
        if random.random() <= mutation_rate:
            child["genes"][key] = random_gene(species, key)
    return child


def crossover(a, b, mutation_rate):
    species = a["species"]
    child = {
        "id": str(uuid.uuid4())[:8],
        "species": species,
        "genes": {},
        "generation": max(a["generation"], b["generation"]) + 1,
        "parent_ids": [a["id"], b["id"]],
    }
    for key in GENE_RANGES[species]:
        child["genes"][key] = random.choice([a["genes"][key], b["genes"][key]])
    return mutate(child, mutation_rate)


def weighted_species(species_names, weights):
    values = [max(0.01, float(weights.get(species, 1))) for species in species_names]
    return random.choices(species_names, weights=values, k=1)[0]


def train_validation_gap(train_metrics, validation_metrics):
    return round(float(train_metrics["survival_score"]) - float(validation_metrics["survival_score"]), 4)


def evaluate_individual(df, symbol, individual, starting_cash, fee_pct, slippage_pct, stress, split_percentages):
    train = run_backtest(
        df,
        symbol,
        individual["species"],
        individual["genes"],
        starting_cash,
        fee_pct,
        slippage_pct,
        split="train",
        stress=stress,
        split_percentages=split_percentages,
    )
    validation = run_backtest(
        df,
        symbol,
        individual["species"],
        individual["genes"],
        starting_cash,
        fee_pct,
        slippage_pct,
        split="validation",
        stress=stress,
        split_percentages=split_percentages,
    )
    gauntlet = run_gauntlet(df, symbol, individual, starting_cash, fee_pct, slippage_pct, stress, split_percentages)
    fitness = calculate_fitness(train["metrics"], validation["metrics"], gauntlet)
    split_metrics = {"train": train["metrics"], "validation": validation["metrics"]}
    gap = train_validation_gap(train["metrics"], validation["metrics"])
    metrics = {
        **validation["metrics"],
        "survival_score": round(fitness, 4),
        "fitness_score": round(fitness, 4),
        "train_survival_score": train["metrics"]["survival_score"],
        "validation_survival_score": validation["metrics"]["survival_score"],
        "train_validation_gap": gap,
        "gauntlet_average": gauntlet["average_survival_score"],
        "gauntlet_worst": gauntlet["worst_survival_score"],
        "gauntlet_pass_rate": gauntlet["gauntlet_pass_rate"],
        "overfit_warning": gap > 5,
        "ranking_basis": "validation_plus_gauntlet",
    }
    return {
        "train": train,
        "validation": validation,
        "metrics": metrics,
        "split_metrics": split_metrics,
        "gauntlet_metrics": gauntlet,
    }


def run_gauntlet(df, symbol, individual, starting_cash, fee_pct, slippage_pct, base_stress, split_percentages):
    environments = []
    scores = []
    for name, stress in GAUNTLET_ENVIRONMENTS:
        merged_stress = {**(base_stress or {}), **stress}
        result = run_backtest(
            df,
            symbol,
            individual["species"],
            individual["genes"],
            starting_cash,
            fee_pct,
            slippage_pct,
            split="validation",
            stress=merged_stress,
            split_percentages=split_percentages,
        )
        score = result["metrics"]["survival_score"]
        scores.append(score)
        environments.append({"name": name, "stress": merged_stress, "metrics": result["metrics"]})

    average = sum(scores) / len(scores) if scores else 0
    worst = min(scores) if scores else 0
    std_dev = statistics.pstdev(scores) if len(scores) > 1 else 0
    pass_rate = sum(1 for score in scores if score > 0) / len(scores) * 100 if scores else 0
    worst_env = min(environments, key=lambda item: item["metrics"]["survival_score"]) if environments else None
    return {
        "average_survival_score": round(average, 4),
        "worst_survival_score": round(worst, 4),
        "score_std_dev": round(std_dev, 4),
        "gauntlet_pass_rate": round(pass_rate, 4),
        "worst_environment": worst_env["name"] if worst_env else None,
        "environments": environments,
    }


def calculate_fitness(train_metrics, validation_metrics, gauntlet):
    validation_score = validation_metrics["survival_score"]
    average = gauntlet["average_survival_score"]
    worst = gauntlet["worst_survival_score"]
    std_penalty = gauntlet["score_std_dev"] * 0.75
    overfit_penalty = max(0, train_metrics["survival_score"] - validation_score) * 0.35
    return validation_score + average + worst - std_penalty - overfit_penalty


def run_evolution(df, data_file, symbol, settings, brain=None):
    random.seed(settings.get("seed", 42))
    species_names = list(GENE_RANGES.keys())
    population_size = int(settings.get("population_size", 12))
    generations = int(settings.get("generations", 3))
    elite_count = int(settings.get("elite_count", 3))
    mutation_rate = float(settings.get("mutation_rate", 0.25))
    starting_cash = float(settings.get("starting_cash", 1000))
    fee_pct = float(settings.get("fee_pct", 0.001))
    slippage_pct = float(settings.get("slippage_pct", 0.0005))
    stress = settings.get("stress") or {}
    split_percentages = settings.get("split_percentages") or {}
    dataset = settings.get("dataset") or {}
    dataset_id = dataset.get("dataset_id")
    source_hash = dataset.get("source_hash")

    brain = brain or {}
    best_genes = brain.get("best_genes", {})
    weights = brain.get("species_weights", {})
    population = []
    for i in range(population_size):
        species = species_names[i % len(species_names)] if not weights else weighted_species(species_names, weights)
        population.append(random_individual(species, seed_genes=best_genes.get(species)))
    all_results = []

    with connect() as conn:
        for generation in range(1, generations + 1):
            evaluated = []
            for individual in population:
                individual["generation"] = generation
                evaluation = evaluate_individual(df, symbol, individual, starting_cash, fee_pct, slippage_pct, stress, split_percentages)
                run_id = insert_run(
                    conn,
                    "evolution",
                    data_file,
                    symbol,
                    individual["species"],
                    individual["genes"],
                    evaluation["metrics"],
                    evaluation["validation"]["equity_curve"],
                    evaluation["validation"]["trades"],
                    generation=generation,
                    individual_id=individual["id"],
                    parent_ids=individual["parent_ids"],
                    split_metrics=evaluation["split_metrics"],
                    gauntlet_metrics=evaluation["gauntlet_metrics"],
                    dataset_id=dataset_id,
                    source_hash=source_hash,
                )
                upsert_individual_in_conn(conn, individual, run_id=run_id, status="active")
                scored = {
                    **individual,
                    "metrics": evaluation["metrics"],
                    "split_metrics": evaluation["split_metrics"],
                    "gauntlet_metrics": evaluation["gauntlet_metrics"],
                    "run_id": run_id,
                }
                evaluated.append(scored)
                all_results.append(scored)

            evaluated.sort(key=lambda item: item["metrics"]["survival_score"], reverse=True)
            elites = evaluated[:elite_count]
            elite_ids = {elite["id"] for elite in elites}
            for item in evaluated:
                if item["id"] not in elite_ids:
                    update_individual_status_in_conn(conn, item["id"], "extinct")
            next_population = [dict(elite) for elite in elites]
            by_species = {}
            for elite in elites:
                by_species.setdefault(elite["species"], []).append(elite)
            while len(next_population) < population_size:
                parent = random.choice(elites)
                mates = by_species.get(parent["species"], [parent])
                if len(mates) > 1 and random.random() < 0.35:
                    child = crossover(parent, random.choice(mates), mutation_rate)
                else:
                    child = mutate(parent, mutation_rate)
                next_population.append(child)
            population = next_population

    all_results.sort(key=lambda item: item["metrics"]["survival_score"], reverse=True)
    champion = all_results[0] if all_results else None
    locked_test = None
    if champion:
        locked_test = run_backtest(
            df,
            symbol,
            champion["species"],
            champion["genes"],
            starting_cash,
            fee_pct,
            slippage_pct,
            split="locked_test",
            stress=stress,
            split_percentages=split_percentages,
        )
        champion["split_metrics"] = {**champion.get("split_metrics", {}), "locked_test": locked_test["metrics"]}
        champion["metrics"] = {
            **champion["metrics"],
            "locked_test_survival_score": locked_test["metrics"]["survival_score"],
            "locked_test_return_pct": locked_test["metrics"]["total_return_pct"],
        }
        update_run_metrics(champion["run_id"], champion["metrics"], champion["split_metrics"])
        update_individual_status(champion["id"], "champion")
    return {
        "champion": champion,
        "locked_test_metrics": locked_test["metrics"] if locked_test else None,
        "archives": build_archives(all_results),
        "results": all_results,
    }


def build_archives(results):
    archives = {}
    if not results:
        return archives
    archives["overall"] = results[0]
    for species in GENE_RANGES:
        species_results = [item for item in results if item["species"] == species]
        if species_results:
            archives[f"species:{species}"] = max(species_results, key=lambda item: item["metrics"]["survival_score"])
    archives["lowest_drawdown"] = min(results, key=lambda item: item["split_metrics"]["validation"]["max_drawdown_pct"])
    archives["best_validation"] = max(results, key=lambda item: item["split_metrics"]["validation"]["survival_score"])
    archives["best_worst_case"] = max(results, key=lambda item: item["gauntlet_metrics"]["worst_survival_score"])
    return archives
