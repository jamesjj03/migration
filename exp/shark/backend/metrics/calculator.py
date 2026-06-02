import numpy as np


def calculate_metrics(starting_cash, equity_curve, trades):
    final_equity = float(equity_curve[-1]["equity"]) if equity_curve else float(starting_cash)
    total_pnl = final_equity - starting_cash
    total_return_pct = (total_pnl / starting_cash) * 100

    equities = np.array([point["equity"] for point in equity_curve], dtype=float) if equity_curve else np.array([starting_cash])
    peaks = np.maximum.accumulate(equities)
    drawdowns = np.where(peaks > 0, (peaks - equities) / peaks * 100, 0)
    max_drawdown_pct = float(np.max(drawdowns)) if len(drawdowns) else 0.0

    closed = [trade for trade in trades if trade["action"] == "EXIT"]
    wins = [trade for trade in closed if trade.get("pnl", 0) > 0]
    losses = [trade for trade in closed if trade.get("pnl", 0) < 0]
    gross_profit = sum(trade["pnl"] for trade in wins)
    gross_loss = abs(sum(trade["pnl"] for trade in losses))
    number_of_trades = len(closed)
    win_rate = (len(wins) / number_of_trades * 100) if number_of_trades else 0.0
    avg_trade_return = (sum(trade["pnl"] for trade in closed) / number_of_trades) if number_of_trades else 0.0
    profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else (gross_profit if gross_profit > 0 else 0.0)

    returns = np.diff(equities) / equities[:-1] if len(equities) > 1 else np.array([0])
    volatility_penalty = float(np.std(returns) * 100)
    overtrading_penalty = max(0, number_of_trades - 20) * 0.35
    consistency_bonus = max(0, win_rate - 45) * 0.08
    survival_score = total_return_pct - (max_drawdown_pct * 2.5) - overtrading_penalty - volatility_penalty + consistency_bonus

    return {
        "total_return_pct": round(total_return_pct, 4),
        "final_equity": round(final_equity, 4),
        "total_pnl": round(total_pnl, 4),
        "max_drawdown_pct": round(max_drawdown_pct, 4),
        "win_rate": round(win_rate, 4),
        "number_of_trades": number_of_trades,
        "average_trade_return": round(avg_trade_return, 4),
        "profit_factor": round(profit_factor, 4),
        "survival_score": round(float(survival_score), 4),
    }
