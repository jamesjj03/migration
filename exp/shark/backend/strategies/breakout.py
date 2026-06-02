from .base import BUY, HOLD, EXIT, Strategy


class Breakout(Strategy):
    species = "breakout"

    def decide(self, history):
        lookback = int(self.genes["lookback_window"])
        if len(history) < lookback + 1:
            return HOLD, "warming_up"
        threshold = float(self.genes["breakout_threshold_pct"])
        close = float(history["close"].iloc[-1])
        prior = history.iloc[-lookback - 1:-1]
        high = float(prior["high"].max())
        low = float(prior["low"].min())
        if close > high * (1 + threshold):
            return BUY, "upside_breakout"
        if close < low:
            return EXIT, "range_failed"
        return HOLD, "inside_range"
