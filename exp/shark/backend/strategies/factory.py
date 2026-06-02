from .breakout import Breakout
from .moving_average import MovingAverageCrossover
from .rsi import RsiMeanReversion


SPECIES_REGISTRY = {
    "trend_following": {
        "species": "trend_following",
        "label": "Trend following",
        "strategy": MovingAverageCrossover.species,
        "description": "Follows sustained price movement using moving-average crossover genes.",
    },
    "mean_reversion": {
        "species": "mean_reversion",
        "label": "Mean reversion",
        "strategy": RsiMeanReversion.species,
        "description": "Looks for stretched downside moves and tests bounce genes.",
    },
    "breakout": {
        "species": "breakout",
        "label": "Breakout",
        "strategy": Breakout.species,
        "description": "Looks for price escaping a recent range.",
    },
}

SPECIES_ALIASES = {
    "moving_average_crossover": "trend_following",
    "rsi_mean_reversion": "mean_reversion",
    "trend_following": "trend_following",
    "mean_reversion": "mean_reversion",
    "breakout": "breakout",
}


def normalize_species(species):
    return SPECIES_ALIASES.get(species, species)


STRATEGIES = {
    "trend_following": MovingAverageCrossover,
    "mean_reversion": RsiMeanReversion,
    Breakout.species: Breakout,
}


DEFAULT_GENES = {
    "trend_following": {
        "fast_window": 2,
        "slow_window": 6,
        "stop_loss_pct": 0.03,
        "take_profit_pct": 0.08,
        "risk_per_trade": 0.02,
        "max_trades_per_day": 4,
    },
    "mean_reversion": {
        "rsi_period": 14,
        "oversold_level": 32,
        "overbought_level": 68,
        "stop_loss_pct": 0.03,
        "take_profit_pct": 0.06,
        "risk_per_trade": 0.02,
        "max_trades_per_day": 4,
    },
    "breakout": {
        "lookback_window": 18,
        "breakout_threshold_pct": 0.002,
        "stop_loss_pct": 0.035,
        "take_profit_pct": 0.09,
        "risk_per_trade": 0.02,
        "max_trades_per_day": 3,
    },
}


def create_strategy(species, genes):
    species = normalize_species(species)
    if species not in STRATEGIES:
        raise ValueError(f"Unknown strategy species: {species}")
    merged = {**DEFAULT_GENES[species], **(genes or {})}
    return STRATEGIES[species](merged)
