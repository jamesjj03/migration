from collections import defaultdict


class RiskEngine:
    def __init__(self, genes, starting_cash, max_daily_loss_pct=0.04, max_drawdown_pct=0.25):
        self.genes = genes
        self.starting_cash = starting_cash
        self.max_daily_loss_pct = max_daily_loss_pct
        self.max_drawdown_pct = max_drawdown_pct
        self.trades_by_day = defaultdict(int)
        self.daily_start_equity = {}
        self.kill_switch = False

    def allow_entry(self, timestamp, equity, cash, price, peak_equity):
        day = timestamp.date().isoformat()
        self.daily_start_equity.setdefault(day, equity)
        max_daily_loss = self.daily_start_equity[day] * self.max_daily_loss_pct
        if self.kill_switch:
            return False, "drawdown_kill_switch"
        if peak_equity and (peak_equity - equity) / peak_equity >= self.max_drawdown_pct:
            self.kill_switch = True
            return False, "drawdown_kill_switch"
        if self.daily_start_equity[day] - equity >= max_daily_loss:
            return False, "max_daily_loss"
        if self.trades_by_day[day] >= int(self.genes.get("max_trades_per_day", 3)):
            return False, "max_trades_per_day"
        max_position_value = equity * 0.95
        risk_budget = equity * min(float(self.genes.get("risk_per_trade", 0.02)), 0.05)
        stop_pct = max(float(self.genes.get("stop_loss_pct", 0.03)), 0.005)
        position_value = min(max_position_value, risk_budget / stop_pct)
        size = max(0.0, min(position_value / price, cash / price))
        if size <= 0:
            return False, "insufficient_cash"
        self.trades_by_day[day] += 1
        return True, size
