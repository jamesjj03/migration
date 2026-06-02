from abc import ABC, abstractmethod
from typing import Any, Dict


BUY = "BUY"
SELL = "SELL"
HOLD = "HOLD"
EXIT = "EXIT"


class Strategy(ABC):
    species: str

    def __init__(self, genes: Dict[str, Any]):
        self.genes = genes

    @abstractmethod
    def decide(self, history):
        raise NotImplementedError

    def exit_reason(self, position, candle):
        if not position:
            return None
        close = float(candle["close"])
        entry = float(position["entry_price"])
        stop = entry * (1 - float(self.genes.get("stop_loss_pct", 0.03)))
        target = entry * (1 + float(self.genes.get("take_profit_pct", 0.05)))
        if close <= stop:
            return "stop_loss"
        if close >= target:
            return "take_profit"
        return None
