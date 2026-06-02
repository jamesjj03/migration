import json

from metrics.calculator import calculate_metrics
from risk.engine import RiskEngine
from strategies.base import BUY, EXIT
from strategies.factory import create_strategy, normalize_species


DEFAULT_SPLIT_PERCENTAGES = {"train": 0.6, "validation": 0.2, "locked_test": 0.2}


def normalize_split(split):
    if split == "test":
        return "locked_test"
    return split or "all"


def normalize_split_percentages(split_percentages=None):
    values = {**DEFAULT_SPLIT_PERCENTAGES, **(split_percentages or {})}
    train = max(0, float(values.get("train", DEFAULT_SPLIT_PERCENTAGES["train"])))
    validation = max(0, float(values.get("validation", DEFAULT_SPLIT_PERCENTAGES["validation"])))
    locked_test = max(0, float(values.get("locked_test", values.get("test", DEFAULT_SPLIT_PERCENTAGES["locked_test"]))))
    total = train + validation + locked_test
    if total <= 0:
        raise ValueError("Split percentages must add up to more than zero")
    return {
        "train": train / total,
        "validation": validation / total,
        "locked_test": locked_test / total,
    }


def split_bounds(df, split_percentages=None):
    n = len(df)
    percentages = normalize_split_percentages(split_percentages)
    train_end = int(n * percentages["train"])
    validation_end = train_end + int(n * percentages["validation"])
    validation_end = min(n, validation_end)
    if n >= 3:
        train_end = max(1, min(train_end, n - 2))
        validation_end = max(train_end + 1, min(validation_end, n - 1))
    return train_end, validation_end, percentages


def split_frame(df, split="all", split_percentages=None):
    split = normalize_split(split)
    if split == "all":
        return df
    train_end, validation_end, _percentages = split_bounds(df, split_percentages)
    if split == "train":
        return df.iloc[:train_end].reset_index(drop=True)
    if split == "validation":
        return df.iloc[train_end:validation_end].reset_index(drop=True)
    if split == "locked_test":
        return df.iloc[validation_end:].reset_index(drop=True)
    raise ValueError(f"Unknown split: {split}")


def split_frame_with_context(df, split="all", context_window=80, split_percentages=None):
    split = normalize_split(split)
    if split == "all":
        return df.reset_index(drop=True), 0, normalize_split_percentages(split_percentages)
    train_end, validation_end, percentages = split_bounds(df, split_percentages)
    if split == "train":
        return df.iloc[:train_end].reset_index(drop=True), 0, percentages
    if split == "validation":
        start = max(0, train_end - context_window)
        data = df.iloc[start:validation_end].reset_index(drop=True)
        return data, train_end - start, percentages
    if split == "locked_test":
        start = max(0, validation_end - context_window)
        data = df.iloc[start:].reset_index(drop=True)
        return data, validation_end - start, percentages
    raise ValueError(f"Unknown split: {split}")


def apply_stress(df, stress, eval_start_idx=0):
    if not stress:
        return df.reset_index(drop=True), stress or {}, eval_start_idx
    stressed = df.copy()
    if stress.get("random_candle_dropout"):
        stressed["_eval"] = False
        stressed.loc[stressed.index[eval_start_idx:], "_eval"] = True
        stressed = stressed.sample(frac=0.95, random_state=7).sort_values("timestamp").reset_index(drop=True)
        eval_positions = stressed.index[stressed["_eval"]].tolist()
        eval_start_idx = eval_positions[0] if eval_positions else len(stressed)
        stressed = stressed.drop(columns=["_eval"])
    return stressed.reset_index(drop=True), stress, eval_start_idx


def run_backtest(df, symbol, species, genes, starting_cash=1000, fee_pct=0.001, slippage_pct=0.0005, split="all", stress=None, split_percentages=None):
    species = normalize_species(species)
    split = normalize_split(split)
    data, eval_start_idx, percentages = split_frame_with_context(df, split, split_percentages=split_percentages)
    data, stress, eval_start_idx = apply_stress(data, stress, eval_start_idx)
    if stress.get("increased_fees"):
        fee_pct *= 2
    if stress.get("increased_slippage"):
        slippage_pct *= 2

    strategy = create_strategy(species, genes)
    signals = compute_signals(data, species, strategy.genes)
    risk = RiskEngine(strategy.genes, starting_cash)
    cash = float(starting_cash)
    position = None
    trades = []
    equity_curve = []
    peak_equity = float(starting_cash)
    pending_entry = None

    records = data.to_dict("records")
    for idx in range(eval_start_idx, len(records)):
        candle = records[idx]
        ts = candle["timestamp"]
        close = float(candle["close"])
        equity = cash + ((position["size"] * close) if position else 0)
        peak_equity = max(peak_equity, equity)

        if position:
            stop_reason = strategy.exit_reason(position, candle)
            if stop_reason:
                cash, trade = close_position(cash, position, candle, symbol, species, strategy.genes, fee_pct, slippage_pct, stop_reason)
                trades.append(trade)
                position = None

        action, reason = signals[idx]

        if pending_entry and not position:
            action, reason = pending_entry
            pending_entry = None

        if action == BUY and not position:
            if stress.get("delayed_entry") and pending_entry is None:
                pending_entry = (BUY, f"delayed_{reason}")
            else:
                allowed, size_or_reason = risk.allow_entry(ts, equity, cash, close, peak_equity)
                if allowed:
                    fill = close * (1 + slippage_pct)
                    size = float(size_or_reason)
                    fee = fill * size * fee_pct
                    cash -= fill * size + fee
                    position = {"entry_price": fill, "size": size, "entry_fee": fee, "entry_time": ts}
                    trades.append(make_trade(ts, symbol, species, strategy.genes, "BUY", fill, size, reason, 0))
        elif action == EXIT and position:
            cash, trade = close_position(cash, position, candle, symbol, species, strategy.genes, fee_pct, slippage_pct, reason)
            trades.append(trade)
            position = None

        equity = cash + ((position["size"] * close) if position else 0)
        equity_curve.append({"timestamp": ts.isoformat(), "equity": round(float(equity), 4)})

    if position and records:
        cash, trade = close_position(cash, position, records[-1], symbol, species, strategy.genes, fee_pct, slippage_pct, "end_of_data")
        trades.append(trade)
        equity_curve[-1]["equity"] = round(float(cash), 4)

    metrics = calculate_metrics(starting_cash, equity_curve, trades)
    metrics["split"] = split
    return {
        "metrics": metrics,
        "trades": trades,
        "equity_curve": equity_curve,
        "genes": strategy.genes,
        "split": split,
        "split_label": split.replace("_", " "),
        "split_percentages": percentages,
    }


def compute_signals(data, species, genes):
    species = normalize_species(species)
    signals = []
    closes = data["close"]
    if species == "trend_following":
        fast = int(genes["fast_window"])
        slow = int(genes["slow_window"])
        fast_ma = closes.rolling(fast).mean()
        slow_ma = closes.rolling(slow).mean()
        for idx in range(len(data)):
            if idx < slow:
                signals.append(("HOLD", "warming_up"))
            elif fast_ma.iloc[idx - 1] <= slow_ma.iloc[idx - 1] and fast_ma.iloc[idx] > slow_ma.iloc[idx]:
                signals.append((BUY, "fast_crossed_above_slow"))
            elif fast_ma.iloc[idx - 1] >= slow_ma.iloc[idx - 1] and fast_ma.iloc[idx] < slow_ma.iloc[idx]:
                signals.append((EXIT, "fast_crossed_below_slow"))
            else:
                signals.append(("HOLD", "no_cross"))
        return signals

    if species == "mean_reversion":
        period = int(genes["rsi_period"])
        delta = closes.diff()
        gain = delta.clip(lower=0).rolling(period).mean()
        loss = -delta.clip(upper=0).rolling(period).mean()
        rsi = 100 - (100 / (1 + (gain / loss.replace(0, 1e-9))))
        for idx in range(len(data)):
            if idx < period + 1:
                signals.append(("HOLD", "warming_up"))
                continue
            value = float(rsi.iloc[idx])
            if value <= float(genes["oversold_level"]):
                signals.append((BUY, f"rsi_oversold_{value:.2f}"))
            elif value >= float(genes["overbought_level"]):
                signals.append((EXIT, f"rsi_overbought_{value:.2f}"))
            else:
                signals.append(("HOLD", f"rsi_neutral_{value:.2f}"))
        return signals

    if species == "breakout":
        lookback = int(genes["lookback_window"])
        prior_high = data["high"].shift(1).rolling(lookback).max()
        prior_low = data["low"].shift(1).rolling(lookback).min()
        threshold = float(genes["breakout_threshold_pct"])
        for idx, close in enumerate(closes):
            if idx < lookback:
                signals.append(("HOLD", "warming_up"))
            elif close > prior_high.iloc[idx] * (1 + threshold):
                signals.append((BUY, "upside_breakout"))
            elif close < prior_low.iloc[idx]:
                signals.append((EXIT, "range_failed"))
            else:
                signals.append(("HOLD", "inside_range"))
        return signals

    return [("HOLD", "unknown_species") for _ in range(len(data))]


def make_trade(timestamp, symbol, species, genes, action, price, size, reason, pnl):
    return {
        "timestamp": timestamp.isoformat(),
        "symbol": symbol,
        "strategy_species": species,
        "genes": json.dumps(genes),
        "action": action,
        "price": round(float(price), 6),
        "size": round(float(size), 8),
        "reason": reason,
        "pnl": round(float(pnl), 6),
    }


def close_position(cash, position, candle, symbol, species, genes, fee_pct, slippage_pct, reason):
    fill = float(candle["close"]) * (1 - slippage_pct)
    size = position["size"]
    exit_fee = fill * size * fee_pct
    proceeds = fill * size - exit_fee
    pnl = proceeds - (position["entry_price"] * size) - position["entry_fee"]
    cash += proceeds
    return cash, make_trade(candle["timestamp"], symbol, species, genes, "EXIT", fill, size, reason, pnl)
