import pandas as pd

from .base import BUY, HOLD, EXIT, Strategy


def rsi(closes: pd.Series, period: int) -> float:
    delta = closes.diff()
    gain = delta.clip(lower=0).rolling(period).mean()
    loss = -delta.clip(upper=0).rolling(period).mean()
    rs = gain / loss.replace(0, 1e-9)
    return float(100 - (100 / (1 + rs.iloc[-1])))


class RsiMeanReversion(Strategy):
    species = "mean_reversion"

    def decide(self, history):
        period = int(self.genes["rsi_period"])
        if len(history) < period + 2:
            return HOLD, "warming_up"
        value = rsi(history["close"], period)
        if value <= float(self.genes["oversold_level"]):
            return BUY, f"rsi_oversold_{value:.2f}"
        if value >= float(self.genes["overbought_level"]):
            return EXIT, f"rsi_overbought_{value:.2f}"
        return HOLD, f"rsi_neutral_{value:.2f}"
