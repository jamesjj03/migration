from copy import deepcopy

from db.database import get_brain_state, save_brain_state
from evolution.engine import GENE_RANGES


def default_brain():
    return {
        "version": 1,
        "cycles_completed": 0,
        "species_scores": {species: 1.0 for species in GENE_RANGES},
        "best_genes": {},
        "champion": None,
        "notes": [
            "Genome brain: each strategy is species + genes.",
            "Terrarium brain: this state tracks which species and genes survive, then biases future cycles.",
        ],
    }


def load_brain():
    state = get_brain_state()
    if state:
        return state
    state = default_brain()
    save_brain_state(state)
    return state


def update_brain(results):
    brain = load_brain()
    next_brain = deepcopy(brain)
    next_brain["cycles_completed"] = int(next_brain.get("cycles_completed", 0)) + 1

    for result in results:
        species = result["species"]
        score = float(result["metrics"]["survival_score"])
        current = float(next_brain["species_scores"].get(species, 1.0))
        next_brain["species_scores"][species] = round((current * 0.85) + (max(score, -10) * 0.15), 4)

    if results:
        champion = max(results, key=lambda item: item["metrics"]["survival_score"])
        species = champion["species"]
        previous = next_brain.get("champion")
        if not previous or champion["metrics"]["survival_score"] >= previous["metrics"]["survival_score"]:
            next_brain["champion"] = {
                "species": species,
                "genes": champion["genes"],
                "metrics": champion["metrics"],
                "run_id": champion.get("run_id"),
            }
        next_brain.setdefault("best_genes", {})[species] = champion["genes"]

    save_brain_state(next_brain)
    return next_brain


def species_weights(brain):
    scores = brain.get("species_scores", {})
    weights = {}
    for species in GENE_RANGES:
        weights[species] = max(0.15, float(scores.get(species, 1.0)) + 10)
    return weights
