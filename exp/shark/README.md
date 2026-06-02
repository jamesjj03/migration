# Shark Lab

Local-first evolutionary trading research lab. Shark Lab does not trade real money, does not connect to brokers, and does not use API keys.

## What works in this seed

- Load OHLCV CSV files from `sample_data`
- Run long-only backtests with fees, slippage, risk controls, stops, take profits, drawdown guardrails, and trade logs
- Evolve strategy species across generations using train, validation, and stress-environment gauntlet scoring
- Run the Terrarium autopilot: repeated evolution cycles that save survivors and update a persistent lab brain
- Save runs and trades to SQLite
- Inspect dashboard metrics, champions, equity curves, and trades in a dark local web UI

## Run locally

Backend:

```powershell
cd C:\Users\JJ\MATRIX\shark\backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn main:app --reload --port 8000
```

If you are on Python 3.14 and pip tries to build pandas from source, force binary wheels:

```powershell
python -m pip install --only-binary=:all: -r requirements.txt
```

Frontend:

```powershell
cd C:\Users\JJ\MATRIX\shark\frontend
npm.cmd install
npm.cmd run dev
```

Open `http://127.0.0.1:5173`.

If Vite acts weird after moving folders, remove `frontend\node_modules` and reinstall:

```powershell
cd C:\Users\JJ\MATRIX\shark\frontend
Remove-Item -Recurse -Force node_modules
npm.cmd install
```

## Smoke Test

1. Start backend.
2. Start frontend.
3. Open `http://127.0.0.1:5173`.
4. Go to `Single Test`.
5. Keep `SHARK_1h.csv` selected.
6. Keep `Trend rider` selected.
7. Keep `Validation` selected as the dataset split.
8. Click `Run test`.

Expected result: metrics, an equity curve, and a trade table appear.

Backend health check:

```bash
http://127.0.0.1:8000/health
```

## CSV format

Files belong in `sample_data` and must contain:

```text
timestamp,open,high,low,close,volume
```

Use names like `SPY_1d.csv`, `BTC_1h.csv`, or `QQQ_15m.csv` so the UI can infer the symbol and timeframe.

## Simple Mental Model

Shark Lab is a simulator for little trading agents.

- Trend Agent: tries to follow an upward move.
- Bounce Agent: tries to catch a rebound after price gets pushed down.
- Breakout Agent: tries to chase price when it escapes a recent range.

Each agent has trait numbers. Those traits are its tiny brain. Shark tests agents on historical candles, saves survivors, mutates them, and stores memory in SQLite.

## Real Data

For now, real data means local CSV files. Put them here:

```text
C:\Users\JJ\MATRIX\shark\sample_data
```

Required columns:

```text
timestamp,open,high,low,close,volume
```

Name files like:

```text
SPY_1d.csv
QQQ_1h.csv
BTC_15m.csv
```

After adding a file, refresh the app and select it on the Run Lab or Data page.

## Dataset Registry

Every local CSV is registered in SQLite by SHA-256 file hash. Shark stores:

- dataset id
- filename
- provider
- asset class
- symbols
- timeframe
- timezone
- adjusted policy
- source hash
- row count
- start/end timestamps

If the same CSV is loaded again, Shark recognizes the same hash and reuses the existing dataset record. Runs store `dataset_id` and `source_hash` so results can be traced back to the exact file content.

## Train, Validation, Locked Test

Datasets are split into three windows by default:

- Train: 60%
- Validation: 20%
- Locked test: 20%

Single backtests label the split they used. Evolution searches candidates on train, ranks them on validation plus stress gauntlet results, and only runs locked test after a finalist is selected. The UI shows train score, validation score, locked test score, and train-validation gap so overfit candidates are easy to spot.

## Terrarium Mode

The Terrarium is the self-running research loop:

1. Create a population of strategy genomes.
2. Backtest each genome on train and validation data.
3. Run each genome through a validation gauntlet: normal, higher fees, higher slippage, delayed entry, candle dropout, fees plus slippage, and delay plus slippage.
4. Rank by validation and gauntlet fitness, not train profit.
5. Keep test data locked for the final champion report only.
6. Save survivors and trade logs to SQLite.
7. Update the terrarium brain with species and gene patterns that survived.
8. Start the next cycle biased by that brain, while keeping random mutation alive.

Set `cycles` to `0` for endless mode. Stop it from the UI when you want the current cycle to finish and pause.

## Fitness

Shark Lab does not reward profit alone. Fitness combines:

- validation survival score
- average gauntlet survival score
- worst-case gauntlet score
- penalty for inconsistent environment performance
- penalty when train score is much better than validation score

## Safety

Real-money trading is locked. There is no broker API, no Alpaca integration, no exchange integration, no network data fetching, and no API key handling.
