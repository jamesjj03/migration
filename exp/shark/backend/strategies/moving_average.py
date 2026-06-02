from .base import BUY, HOLD, EXIT, Strategy


class MovingAverageCrossover(Strategy):
    species = "trend_following"

    def decide(self, history):
        fast = int(self.genes["fast_window"])
        slow = int(self.genes["slow_window"])
        if len(history) < slow + 1:
            return HOLD, "warming_up"

        closes = history["close"]
        fast_now = closes.iloc[-fast:].mean()
        slow_now = closes.iloc[-slow:].mean()
        fast_prev = closes.iloc[-fast - 1:-1].mean()
        slow_prev = closes.iloc[-slow - 1:-1].mean()

        if fast_prev <= slow_prev and fast_now > slow_now:
            return BUY, "fast_crossed_above_slow"
        if fast_prev >= slow_prev and fast_now < slow_now:
            return EXIT, "fast_crossed_below_slow"
        return HOLD, "no_cross"
