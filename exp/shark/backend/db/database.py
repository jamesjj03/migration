import json
import sqlite3
from pathlib import Path

from strategies.factory import SPECIES_REGISTRY


DB_PATH = Path(__file__).resolve().parent / "shark_lab.sqlite"


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 30000")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_db():
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_type TEXT NOT NULL,
                data_file TEXT NOT NULL,
                symbol TEXT NOT NULL,
                species TEXT,
                generation INTEGER,
                individual_id TEXT,
                parent_ids TEXT,
                genes TEXT NOT NULL,
                metrics TEXT NOT NULL,
                equity_curve TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS dataset_registry (
                dataset_id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                provider TEXT NOT NULL,
                asset_class TEXT NOT NULL,
                symbols TEXT NOT NULL,
                timeframe TEXT NOT NULL,
                timezone TEXT NOT NULL,
                adjusted_policy TEXT NOT NULL,
                source_hash TEXT NOT NULL UNIQUE,
                row_count INTEGER NOT NULL,
                start_timestamp TEXT NOT NULL,
                end_timestamp TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS species_registry (
                species TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                strategy TEXT NOT NULL,
                description TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS individuals (
                individual_id TEXT PRIMARY KEY,
                species TEXT NOT NULL,
                genes_json TEXT NOT NULL,
                generation INTEGER NOT NULL,
                parent_ids TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('active', 'champion', 'quarantined', 'extinct')),
                run_id INTEGER,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(species) REFERENCES species_registry(species),
                FOREIGN KEY(run_id) REFERENCES runs(id)
            );
            CREATE TABLE IF NOT EXISTS trades (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER NOT NULL,
                timestamp TEXT NOT NULL,
                symbol TEXT NOT NULL,
                strategy_species TEXT NOT NULL,
                genes TEXT NOT NULL,
                action TEXT NOT NULL,
                price REAL NOT NULL,
                size REAL NOT NULL,
                reason TEXT NOT NULL,
                pnl REAL NOT NULL,
                FOREIGN KEY(run_id) REFERENCES runs(id)
            );
            CREATE TABLE IF NOT EXISTS brain_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                state TEXT NOT NULL,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS terrarium_cycles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                data_file TEXT NOT NULL,
                status TEXT NOT NULL,
                settings TEXT NOT NULL,
                summary TEXT NOT NULL,
                started_at TEXT DEFAULT CURRENT_TIMESTAMP,
                finished_at TEXT
            );
            CREATE TABLE IF NOT EXISTS research_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                note_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                related_run_id INTEGER,
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS queued_experiments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                status TEXT NOT NULL,
                reason TEXT NOT NULL,
                config_json TEXT NOT NULL,
                parent_run_id INTEGER,
                results_summary TEXT
            );
            CREATE TABLE IF NOT EXISTS bots (
                bot_id TEXT PRIMARY KEY,
                run_id INTEGER,
                species TEXT NOT NULL,
                genes TEXT NOT NULL,
                generation INTEGER,
                parent_ids TEXT NOT NULL,
                training_score REAL,
                validation_score REAL,
                test_score REAL,
                live_paper_score REAL,
                risk_score REAL,
                survival_score REAL,
                status TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS reward_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bot_id TEXT NOT NULL,
                timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
                event_type TEXT NOT NULL,
                reward_delta REAL NOT NULL,
                reason TEXT NOT NULL,
                source TEXT NOT NULL
            );
            """
        )
        for column in ["split_metrics", "gauntlet_metrics", "archive_label", "dataset_id", "source_hash"]:
            try:
                conn.execute(f"ALTER TABLE runs ADD COLUMN {column} TEXT")
            except sqlite3.OperationalError:
                pass
        for item in SPECIES_REGISTRY.values():
            conn.execute(
                """
                INSERT INTO species_registry (species, label, strategy, description)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(species) DO UPDATE SET
                    label = excluded.label,
                    strategy = excluded.strategy,
                    description = excluded.description
                """,
                (item["species"], item["label"], item["strategy"], item["description"]),
            )


def insert_run(
    conn,
    run_type,
    data_file,
    symbol,
    species,
    genes,
    metrics,
    equity_curve,
    trades,
    generation=None,
    individual_id=None,
    parent_ids=None,
    split_metrics=None,
    gauntlet_metrics=None,
    archive_label=None,
    dataset_id=None,
    source_hash=None,
):
    cursor = conn.execute(
        """
        INSERT INTO runs (
            run_type, data_file, symbol, species, generation, individual_id, parent_ids,
            genes, metrics, equity_curve, split_metrics, gauntlet_metrics, archive_label,
            dataset_id, source_hash
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            run_type,
            data_file,
            symbol,
            species,
            generation,
            individual_id,
            json.dumps(parent_ids or []),
            json.dumps(genes),
            json.dumps(metrics),
            json.dumps(equity_curve),
            json.dumps(split_metrics or {}),
            json.dumps(gauntlet_metrics or {}),
            archive_label,
            dataset_id,
            source_hash,
        ),
    )
    run_id = cursor.lastrowid
    trade_rows = [
        (
            run_id,
            trade["timestamp"],
            trade["symbol"],
            trade["strategy_species"],
            trade["genes"],
            trade["action"],
            trade["price"],
            trade["size"],
            trade["reason"],
            trade["pnl"],
        )
        for trade in trades
    ]
    conn.executemany(
        """
        INSERT INTO trades (run_id, timestamp, symbol, strategy_species, genes, action, price, size, reason, pnl)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        trade_rows,
    )
    return run_id


def save_run(run_type, data_file, symbol, species, genes, metrics, equity_curve, trades, generation=None, individual_id=None, parent_ids=None, split_metrics=None, gauntlet_metrics=None, archive_label=None, dataset_id=None, source_hash=None):
    with connect() as conn:
        return insert_run(conn, run_type, data_file, symbol, species, genes, metrics, equity_curve, trades, generation, individual_id, parent_ids, split_metrics, gauntlet_metrics, archive_label, dataset_id, source_hash)


def update_run_metrics(run_id, metrics, split_metrics=None):
    with connect() as conn:
        conn.execute(
            """
            UPDATE runs
            SET metrics = ?, split_metrics = ?
            WHERE id = ?
            """,
            (json.dumps(metrics), json.dumps(split_metrics or {}), run_id),
        )


def upsert_individual_in_conn(conn, individual, run_id=None, status="active"):
    conn.execute(
        """
        INSERT INTO individuals (
            individual_id, species, genes_json, generation, parent_ids, status, run_id, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(individual_id) DO UPDATE SET
            species = excluded.species,
            genes_json = excluded.genes_json,
            generation = excluded.generation,
            parent_ids = excluded.parent_ids,
            status = excluded.status,
            run_id = COALESCE(excluded.run_id, individuals.run_id),
            updated_at = CURRENT_TIMESTAMP
        """,
        (
            individual["id"],
            individual["species"],
            json.dumps(individual["genes"]),
            int(individual.get("generation") or 1),
            json.dumps(individual.get("parent_ids") or []),
            status,
            run_id,
        ),
    )


def upsert_individual(individual, run_id=None, status="active"):
    with connect() as conn:
        upsert_individual_in_conn(conn, individual, run_id=run_id, status=status)


def update_individual_status_in_conn(conn, individual_id, status):
    conn.execute(
        "UPDATE individuals SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE individual_id = ?",
        (status, individual_id),
    )


def update_individual_status(individual_id, status):
    with connect() as conn:
        update_individual_status_in_conn(conn, individual_id, status)


def list_species_registry():
    with connect() as conn:
        rows = conn.execute("SELECT * FROM species_registry ORDER BY species").fetchall()
    return [dict(row) for row in rows]


def list_individuals(limit=250):
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT i.*, s.label AS species_label, s.strategy AS strategy
            FROM individuals i
            LEFT JOIN species_registry s ON s.species = i.species
            ORDER BY i.generation DESC, i.updated_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    individuals = []
    for row in rows:
        item = dict(row)
        item["genes"] = json.loads(item.pop("genes_json"))
        item["parent_ids"] = json.loads(item["parent_ids"] or "[]")
        individuals.append(item)
    return individuals


def rows_to_runs(rows):
    runs = []
    for row in rows:
        item = dict(row)
        item["genes"] = json.loads(item["genes"])
        item["metrics"] = json.loads(item["metrics"])
        item["equity_curve"] = json.loads(item["equity_curve"])
        item["parent_ids"] = json.loads(item["parent_ids"] or "[]")
        item["split_metrics"] = json.loads(item.get("split_metrics") or "{}")
        item["gauntlet_metrics"] = json.loads(item.get("gauntlet_metrics") or "{}")
        runs.append(item)
    return runs


def list_runs(limit=50):
    with connect() as conn:
        rows = conn.execute("SELECT * FROM runs ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return rows_to_runs(rows)


def upsert_dataset(metadata):
    with connect() as conn:
        existing = conn.execute("SELECT * FROM dataset_registry WHERE source_hash = ?", (metadata["source_hash"],)).fetchone()
        if existing:
            return dict(existing)
        cursor = conn.execute(
            """
            INSERT INTO dataset_registry (
                filename, provider, asset_class, symbols, timeframe, timezone,
                adjusted_policy, source_hash, row_count, start_timestamp, end_timestamp
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                metadata["filename"],
                metadata["provider"],
                metadata["asset_class"],
                json.dumps(metadata["symbols"]),
                metadata["timeframe"],
                metadata["timezone"],
                metadata["adjusted_policy"],
                metadata["source_hash"],
                metadata["row_count"],
                metadata["start_timestamp"],
                metadata["end_timestamp"],
            ),
        )
        row = conn.execute("SELECT * FROM dataset_registry WHERE dataset_id = ?", (cursor.lastrowid,)).fetchone()
        return dict(row)


def list_datasets():
    with connect() as conn:
        rows = conn.execute("SELECT * FROM dataset_registry ORDER BY dataset_id DESC").fetchall()
    datasets = []
    for row in rows:
        item = dict(row)
        item["symbols"] = json.loads(item["symbols"])
        datasets.append(item)
    return datasets


def dataset_by_hash(source_hash):
    with connect() as conn:
        row = conn.execute("SELECT * FROM dataset_registry WHERE source_hash = ?", (source_hash,)).fetchone()
    if not row:
        return None
    item = dict(row)
    item["symbols"] = json.loads(item["symbols"])
    return item


def get_run(run_id):
    with connect() as conn:
        row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
    return rows_to_runs([row])[0] if row else None


def get_trades(run_id):
    with connect() as conn:
        rows = conn.execute("SELECT * FROM trades WHERE run_id = ? ORDER BY id ASC", (run_id,)).fetchall()
    return [dict(row) for row in rows]


def champions():
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT * FROM runs
            WHERE run_type = 'evolution'
              AND json_extract(split_metrics, '$.validation.survival_score') IS NOT NULL
            ORDER BY json_extract(metrics, '$.survival_score') DESC
            LIMIT 25
            """
        ).fetchall()
    return rows_to_runs(rows)


def champion_archives():
    runs = champions()
    archives = {}
    if not runs:
        return archives
    archives["overall"] = runs[0]
    for run in runs:
        archives.setdefault(f"species:{run['species']}", run)
    archives["lowest_drawdown"] = min(runs, key=lambda item: item["metrics"].get("max_drawdown_pct", 999))
    archives["best_validation"] = max(
        runs,
        key=lambda item: item.get("split_metrics", {}).get("validation", {}).get("survival_score", item["metrics"].get("survival_score", -999)),
    )
    archives["best_worst_case"] = max(
        runs,
        key=lambda item: item.get("gauntlet_metrics", {}).get("worst_survival_score", -999),
    )
    return archives


def get_brain_state():
    with connect() as conn:
        row = conn.execute("SELECT state FROM brain_state WHERE id = 1").fetchone()
    return json.loads(row["state"]) if row else None


def save_brain_state(state):
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO brain_state (id, state, updated_at)
            VALUES (1, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated_at = CURRENT_TIMESTAMP
            """,
            (json.dumps(state),),
        )


def save_terrarium_cycle(data_file, status, settings, summary):
    with connect() as conn:
        cursor = conn.execute(
            """
            INSERT INTO terrarium_cycles (data_file, status, settings, summary, finished_at)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            """,
            (data_file, status, json.dumps(settings), json.dumps(summary)),
        )
        return cursor.lastrowid


def list_terrarium_cycles(limit=20):
    with connect() as conn:
        rows = conn.execute("SELECT * FROM terrarium_cycles ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    cycles = []
    for row in rows:
        item = dict(row)
        item["settings"] = json.loads(item["settings"])
        item["summary"] = json.loads(item["summary"])
        cycles.append(item)
    return cycles


def save_research_note(note_type, severity, title, body, related_run_id=None, data=None):
    with connect() as conn:
        cursor = conn.execute(
            """
            INSERT INTO research_notes (note_type, severity, title, body, related_run_id, data)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (note_type, severity, title, body, related_run_id, json.dumps(data or {})),
        )
        return cursor.lastrowid


def list_research_notes(limit=50):
    with connect() as conn:
        rows = conn.execute("SELECT * FROM research_notes ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    notes = []
    for row in rows:
        item = dict(row)
        item["data"] = json.loads(item["data"] or "{}")
        notes.append(item)
    return notes


def enqueue_experiment(reason, config, parent_run_id=None):
    with connect() as conn:
        cursor = conn.execute(
            """
            INSERT INTO queued_experiments (status, reason, config_json, parent_run_id, results_summary)
            VALUES ('queued', ?, ?, ?, NULL)
            """,
            (reason, json.dumps(config), parent_run_id),
        )
        return cursor.lastrowid


def update_experiment_status(experiment_id, status, results_summary=None):
    with connect() as conn:
        conn.execute(
            "UPDATE queued_experiments SET status = ?, results_summary = ? WHERE id = ?",
            (status, json.dumps(results_summary) if results_summary is not None else None, experiment_id),
        )


def get_experiment(experiment_id):
    with connect() as conn:
        row = conn.execute("SELECT * FROM queued_experiments WHERE id = ?", (experiment_id,)).fetchone()
    if not row:
        return None
    item = dict(row)
    item["config_json"] = json.loads(item["config_json"])
    item["results_summary"] = json.loads(item["results_summary"] or "null")
    return item


def list_experiments(limit=50):
    with connect() as conn:
        rows = conn.execute("SELECT * FROM queued_experiments ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    experiments = []
    for row in rows:
        item = dict(row)
        item["config_json"] = json.loads(item["config_json"])
        item["results_summary"] = json.loads(item["results_summary"] or "null")
        experiments.append(item)
    return experiments


def upsert_bot(bot):
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO bots (
                bot_id, run_id, species, genes, generation, parent_ids,
                training_score, validation_score, test_score, live_paper_score,
                risk_score, survival_score, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(bot_id) DO UPDATE SET
                run_id = excluded.run_id,
                species = excluded.species,
                genes = excluded.genes,
                generation = excluded.generation,
                parent_ids = excluded.parent_ids,
                training_score = excluded.training_score,
                validation_score = excluded.validation_score,
                test_score = excluded.test_score,
                live_paper_score = excluded.live_paper_score,
                risk_score = excluded.risk_score,
                survival_score = excluded.survival_score,
                status = excluded.status
            """,
            (
                bot["bot_id"],
                bot.get("run_id"),
                bot["species"],
                json.dumps(bot["genes"]),
                bot.get("generation"),
                json.dumps(bot.get("parent_ids") or []),
                bot.get("training_score"),
                bot.get("validation_score"),
                bot.get("test_score"),
                bot.get("live_paper_score"),
                bot.get("risk_score"),
                bot.get("survival_score"),
                bot.get("status", "active"),
            ),
        )


def list_bots(status=None, limit=100):
    with connect() as conn:
        if status:
            rows = conn.execute("SELECT * FROM bots WHERE status = ? ORDER BY survival_score DESC LIMIT ?", (status, limit)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM bots ORDER BY survival_score DESC LIMIT ?", (limit,)).fetchall()
    bots = []
    for row in rows:
        item = dict(row)
        item["genes"] = json.loads(item["genes"])
        item["parent_ids"] = json.loads(item["parent_ids"] or "[]")
        bots.append(item)
    return bots


def save_reward_event(bot_id, event_type, reward_delta, reason, source):
    with connect() as conn:
        cursor = conn.execute(
            """
            INSERT INTO reward_events (bot_id, event_type, reward_delta, reason, source)
            VALUES (?, ?, ?, ?, ?)
            """,
            (bot_id, event_type, reward_delta, reason, source),
        )
        return cursor.lastrowid


def list_reward_events(limit=100):
    with connect() as conn:
        rows = conn.execute("SELECT * FROM reward_events ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [dict(row) for row in rows]
