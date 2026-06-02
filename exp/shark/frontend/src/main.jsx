import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Brain, ClipboardList, Database, FlaskConical, Gauge, Info, LineChart, Lock, Pause, Play, RefreshCw, Rocket, Shield, SlidersHorizontal, Swords, Table2, Trophy, UserCheck, WalletCards } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "./lib/api";
import "./styles.css";

const species = ["trend_following", "mean_reversion", "breakout"];
const defaultSplitPercentages = { train: 0.6, validation: 0.2, locked_test: 0.2 };
const splitOptions = ["all", "train", "validation", "locked_test"];
const splitNames = {
  all: "Full dataset",
  train: "Train",
  validation: "Validation",
  locked_test: "Locked test",
};

const speciesNames = {
  trend_following: "Trend rider",
  mean_reversion: "Bounce hunter",
  breakout: "Breakout chaser",
};

const speciesExplain = {
  trend_following: "Looks for a short-term price line crossing above a longer-term line. It is trying to ride momentum.",
  mean_reversion: "Looks for price getting stretched too far down, then bets on a bounce back up.",
  breakout: "Looks for price punching above its recent range, then tries to follow the burst.",
};

const agentRoles = [
  {
    species: "trend_following",
    name: "Trend Agent",
    job: "Tries to ride a move that is already starting.",
    simple: "If price starts moving up with force, this agent tries to follow it.",
  },
  {
    species: "mean_reversion",
    name: "Bounce Agent",
    job: "Looks for price getting pushed too far down.",
    simple: "If price looks beaten up, this agent tries to catch the rebound.",
  },
  {
    species: "breakout",
    name: "Breakout Agent",
    job: "Looks for price escaping its recent cage.",
    simple: "If price bursts above its old range, this agent tries to chase the escape.",
  },
];

const geneLabels = {
  fast_window: "Fast memory",
  slow_window: "Slow memory",
  stop_loss_pct: "Panic exit",
  take_profit_pct: "Profit target",
  risk_per_trade: "Cash risked",
  max_trades_per_day: "Daily trade cap",
  rsi_period: "Bounce memory",
  oversold_level: "Cheap enough line",
  overbought_level: "Too hot line",
  lookback_window: "Range memory",
  breakout_threshold_pct: "Breakout proof",
};

const geneHelp = {
  fast_window: "How many candles the fast trend line remembers.",
  slow_window: "How many candles the slow trend line remembers.",
  stop_loss_pct: "How far price can move against it before the risk engine forces an exit.",
  take_profit_pct: "How much gain it wants before taking profit.",
  risk_per_trade: "The fraction of the account it is allowed to risk on one idea.",
  max_trades_per_day: "Hard cap so a bad strategy cannot spam trades.",
  rsi_period: "How much recent price action the bounce detector remembers.",
  oversold_level: "Lower means it waits for a more extreme drop before buying.",
  overbought_level: "Higher means it waits longer before exiting a hot move.",
  lookback_window: "How far back it looks to define the old price range.",
  breakout_threshold_pct: "Extra confirmation needed before it trusts a breakout.",
};

const evolutionPresets = {
  scout: { label: "Small test", description: "Fast check. Use this to make sure everything works.", settings: { population_size: 12, generations: 3, mutation_rate: 0.25, starting_cash: 1000, elite_count: 3 } },
  pack: { label: "Normal run", description: "A decent experiment. Good default when you are just using the lab.", settings: { population_size: 40, generations: 10, mutation_rate: 0.22, starting_cash: 1000, elite_count: 6 } },
  thousand: { label: "Hard run", description: "Bigger search. Tests 1,000 agents and takes longer.", settings: { population_size: 50, generations: 20, mutation_rate: 0.2, starting_cash: 1000, elite_count: 8 } },
};

function formatSpecies(value) {
  return speciesNames[value] || (value || "unknown").replaceAll("_", " ");
}

function rawSpecies(value) {
  return (value || "unknown").replaceAll("_", " ");
}

function formatGeneKey(key) {
  return geneLabels[key] || key.replaceAll("_", " ");
}

function formatGeneValue(key, value) {
  if (key.includes("pct") || key === "risk_per_trade" || key === "breakout_threshold_pct") {
    return `${(Number(value) * 100).toFixed(2)}%`;
  }
  return value;
}

function Metric({ label, value, tone = "" }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong className={tone}>{value}</strong>
    </div>
  );
}

function EquityChart({ data }) {
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={data || []}>
          <CartesianGrid stroke="#202833" />
          <XAxis dataKey="timestamp" hide />
          <YAxis stroke="#7f8b99" domain={["auto", "auto"]} />
          <Tooltip contentStyle={{ background: "#10151c", border: "1px solid #27313f", color: "#f4f8fb" }} />
          <Area type="monotone" dataKey="equity" stroke="#44d7ff" fill="#143443" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function Dashboard({ runs, champions, onRefresh }) {
  const best = champions[0];
  const bestReturn = [...champions].sort((a, b) => b.metrics.total_return_pct - a.metrics.total_return_pct)[0];
  const lowestDrawdown = [...champions].sort((a, b) => a.metrics.max_drawdown_pct - b.metrics.max_drawdown_pct)[0];
  return (
    <section className="page">
      <div className="titleRow">
        <div>
          <h1>Shark Lab</h1>
          <p>Evolutionary trading research arena. Local simulations only.</p>
        </div>
        <button className="iconButton" onClick={onRefresh} title="Refresh"><RefreshCw size={18} /></button>
      </div>
      <div className="safety">
        <Shield size={18} />
        Real money disabled
        <button disabled><Lock size={15} /> Live trading locked</button>
      </div>
      <div className="grid metricsGrid">
        <Metric label="Total runs" value={runs.length} />
        <Metric label="Best survival" value={best ? best.metrics.survival_score : "n/a"} tone="good" />
        <Metric label="Best species" value={best ? formatSpecies(best.species) : "n/a"} />
        <Metric label="Best return" value={bestReturn ? `${bestReturn.metrics.total_return_pct}%` : "n/a"} tone="good" />
        <Metric label="Lowest drawdown" value={lowestDrawdown ? `${lowestDrawdown.metrics.max_drawdown_pct}%` : "n/a"} tone="bad" />
      </div>
      <div className="panel">
        <h2>Recent runs</h2>
        <RunTable runs={runs.slice(0, 8)} />
      </div>
    </section>
  );
}

function DataPage({ files, datasets, refreshData }) {
  return (
    <section className="page">
      <h1>Data</h1>
      <p>Real learning starts when you feed Shark real historical candles. For now, keep it local: download CSVs, drop them into sample_data, refresh the app.</p>
      <div className="labBrief">
        <div className="briefCard">
          <Database size={19} />
          <div><strong>Where files go</strong><span>C:\Users\JJ\MATRIX\shark\sample_data</span></div>
        </div>
        <div className="briefCard">
          <Info size={19} />
          <div><strong>What Shark needs</strong><span>timestamp, open, high, low, close, volume</span></div>
        </div>
        <div className="briefCard">
          <RefreshCw size={19} />
          <div><strong>How it learns</strong><span>Every run saves scores, survivors, trades, rewards, and brain memory in SQLite.</span></div>
        </div>
      </div>
      <div className="panel">
        <h2>Historical CSV files</h2>
        <div className="explainBox">
          <Info size={17} />
          <span>Name files like SPY_1d.csv, QQQ_1h.csv, BTC_15m.csv. Good sources are manual CSV exports from market-data sites or datasets. Broker/API ingestion stays locked until we deliberately add it later.</span>
        </div>
        <table>
          <thead><tr><th>File</th><th>Symbol</th><th>Timeframe</th><th>Hash</th></tr></thead>
          <tbody>{files.map((file) => <tr key={file.file}><td>{file.file}</td><td>{file.symbol}</td><td>{file.timeframe}</td><td className="hashCell">{file.source_hash?.slice(0, 16)}...</td></tr>)}</tbody>
        </table>
      </div>
      <div className="panel">
        <div className="titleRow tight">
          <h2>Dataset registry</h2>
          <button className="secondary" onClick={refreshData}><RefreshCw size={16} /> Refresh registry</button>
        </div>
        <table>
          <thead><tr><th>ID</th><th>File</th><th>Provider</th><th>Asset</th><th>Symbols</th><th>Timeframe</th><th>Rows</th><th>Range</th><th>Hash</th><th>Adjusted</th></tr></thead>
          <tbody>{(datasets || []).map((dataset) => (
            <tr key={dataset.dataset_id}>
              <td>#{dataset.dataset_id}</td>
              <td>{dataset.filename}</td>
              <td>{dataset.provider}</td>
              <td>{dataset.asset_class}</td>
              <td>{(dataset.symbols || []).join(", ")}</td>
              <td>{dataset.timeframe}</td>
              <td>{dataset.row_count}</td>
              <td>{dataset.start_timestamp}<br />{dataset.end_timestamp}</td>
              <td className="hashCell">{dataset.source_hash.slice(0, 16)}...</td>
              <td>{dataset.adjusted_policy}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function GeneEditor({ genes, setGenes }) {
  return (
    <div className="geneGrid">
      {Object.entries(genes).map(([key, value]) => (
        <label key={key}>
          <span>{formatGeneKey(key)}</span>
          <input value={value} type="number" step="0.001" onChange={(event) => setGenes({ ...genes, [key]: Number(event.target.value) })} />
          <small>{geneHelp[key]}</small>
        </label>
      ))}
    </div>
  );
}

function BacktestPage({ files, defaults, onRefresh }) {
  const [dataFile, setDataFile] = useState(files[0]?.file || "");
  const [selectedSpecies, setSelectedSpecies] = useState("trend_following");
  const [genes, setGenes] = useState(defaults.trend_following || {});
  const [split, setSplit] = useState("validation");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setGenes(defaults[selectedSpecies] || {}), [selectedSpecies, defaults]);
  useEffect(() => { if (!dataFile && files[0]) setDataFile(files[0].file); }, [files, dataFile]);

  async function run() {
    setLoading(true);
    setError("");
    try {
      const next = await api.backtest({ data_file: dataFile, species: selectedSpecies, genes, split, split_percentages: defaultSplitPercentages });
      setResult(next);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page">
      <h1>Backtest</h1>
      <p>Test one strategy genome against old candles. This is the microscope, not the evolution machine.</p>
      <div className="split">
        <div className="panel">
          <h2>Test one candidate</h2>
          <ControlSelect label="Data file" value={dataFile} onChange={setDataFile} options={files.map((file) => file.file)} />
          <ControlSelect label="Species" value={selectedSpecies} onChange={setSelectedSpecies} options={species} formatter={formatSpecies} />
          <ControlSelect label="Dataset split" value={split} onChange={setSplit} options={splitOptions} formatter={(value) => splitNames[value] || value} />
          <div className="explainBox">
            <Info size={17} />
            <span>{speciesExplain[selectedSpecies]}</span>
          </div>
          <GeneEditor genes={genes} setGenes={setGenes} />
          <button className="primary" onClick={run} disabled={loading || !dataFile}><Play size={16} /> {loading ? "Running" : "Run test"}</button>
          {error && <p className="error">{error}</p>}
        </div>
        <ResultsPanel result={result} />
      </div>
    </section>
  );
}

function EvolutionPage({ files, archives, onRefresh }) {
  const [dataFile, setDataFile] = useState(files[0]?.file || "");
  const [preset, setPreset] = useState("scout");
  const [settings, setSettings] = useState(evolutionPresets.scout.settings);
  const [splitPercentages, setSplitPercentages] = useState(defaultSplitPercentages);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (!dataFile && files[0]) setDataFile(files[0].file); }, [files, dataFile]);

  function choosePreset(nextPreset) {
    setPreset(nextPreset);
    setSettings(evolutionPresets[nextPreset].settings);
  }

  async function run() {
    setLoading(true);
    setError("");
    try {
      const next = await api.evolve({ data_file: dataFile, ...settings, split_percentages: splitPercentages });
      setResult(next);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const speciesChart = useMemo(() => {
    const bySpecies = {};
    for (const item of result?.results || []) {
      bySpecies[item.species] = Math.max(bySpecies[item.species] ?? -999, item.metrics.survival_score);
    }
    return Object.entries(bySpecies).map(([name, score]) => ({ name: formatSpecies(name), score }));
  }, [result]);

  const generationReport = useMemo(() => {
    const byGeneration = {};
    for (const item of result?.results || []) {
      const gen = item.generation;
      const current = byGeneration[gen];
      if (!current || item.metrics.survival_score > current.metrics.survival_score) {
        byGeneration[gen] = item;
      }
    }
    return Object.values(byGeneration).sort((a, b) => a.generation - b.generation);
  }, [result]);

  const topSurvivors = (result?.results || []).slice(0, 8);
  const totalSims = Number(settings.population_size || 0) * Number(settings.generations || 0);

  return (
    <section className="page">
      <div className="titleRow">
        <div>
          <h1>Evolution Lab</h1>
          <p>Press a preset, run many fake traders, keep the survivors, mutate them, and repeat. Still local simulation only.</p>
        </div>
      </div>
      <div className="labBrief">
        <div className="briefCard">
          <Brain size={19} />
          <div><strong>Where is the brain?</strong><span>The brain is the genome: strategy species plus numbers. Winners are stored in SQLite, copied, mutated, and tested again.</span></div>
        </div>
        <div className="briefCard">
          <Gauge size={19} />
          <div><strong>What does survival mean?</strong><span>Profit helps, but drawdown, overtrading, volatility, and consistency can kill a candidate.</span></div>
        </div>
        <div className="briefCard">
          <Shield size={19} />
          <div><strong>What is realism here?</strong><span>Every decision goes through fees, slippage, stops, position limits, daily loss, and drawdown limits.</span></div>
        </div>
      </div>
      <div className="split labSplit">
        <div className="panel">
          <h2>Run the arena</h2>
          <ControlSelect label="Data file" value={dataFile} onChange={setDataFile} options={files.map((file) => file.file)} />
          <div className="presetGrid">
            {Object.entries(evolutionPresets).map(([key, item]) => (
              <button type="button" className={preset === key ? "preset active" : "preset"} key={key} onClick={() => choosePreset(key)}>
                <strong>{item.label}</strong>
                <span>{item.description}</span>
              </button>
            ))}
          </div>
          <div className="runMath">
            <Rocket size={18} />
            <div><strong>{totalSims.toLocaleString()} simulations queued</strong><span>{settings.population_size} candidates per generation x {settings.generations} generations</span></div>
          </div>
          <details className="advanced">
            <summary><SlidersHorizontal size={16} /> Advanced knobs</summary>
            {Object.entries(settings).map(([key, value]) => (
              <label className="field" key={key}>
                <span>{key.replaceAll("_", " ")}</span>
                <input value={value} type="number" step={key === "mutation_rate" ? "0.01" : "1"} onChange={(event) => setSettings({ ...settings, [key]: Number(event.target.value) })} />
              </label>
            ))}
            {Object.entries(splitPercentages).map(([key, value]) => (
              <label className="field" key={key}>
                <span>{key.replaceAll("_", " ")} split</span>
                <input value={value} type="number" step="0.05" min="0" max="1" onChange={(event) => setSplitPercentages({ ...splitPercentages, [key]: Number(event.target.value) })} />
              </label>
            ))}
          </details>
          <button className="primary" onClick={run} disabled={loading || !dataFile}><Swords size={16} /> {loading ? `Running ${totalSims.toLocaleString()} sims` : "Start evolution"}</button>
          {error && <p className="error">{error}</p>}
        </div>
        <div className="panel">
          <h2>Survivor report</h2>
          {result?.champion ? (
            <>
              <div className="champion">
                <Trophy size={22} />
                <div><strong>{formatSpecies(result.champion.species)}</strong><span>{speciesExplain[result.champion.species]}</span></div>
              </div>
              <div className="grid metricsGrid compact">
                <Metric label="Final fitness" value={result.champion.metrics.survival_score} tone="good" />
                <Metric label="Train score" value={result.champion.metrics.train_survival_score ?? "n/a"} />
                <Metric label="Validation score" value={result.champion.metrics.validation_survival_score ?? "n/a"} tone="good" />
                <Metric label="Locked test score" value={result.locked_test_metrics?.survival_score ?? "n/a"} />
                <Metric label="Train-val gap" value={result.champion.metrics.train_validation_gap ?? "n/a"} tone={result.champion.metrics.train_validation_gap > 5 ? "bad" : ""} />
                <Metric label="Gauntlet avg" value={result.champion.gauntlet_metrics?.average_survival_score ?? "n/a"} />
                <Metric label="Worst gauntlet" value={result.champion.gauntlet_metrics?.worst_survival_score ?? "n/a"} tone="bad" />
                <Metric label="Worst dip" value={`${result.champion.metrics.max_drawdown_pct}%`} tone="bad" />
                <Metric label="Closed trades" value={result.champion.metrics.number_of_trades} />
                <Metric label="Pass rate" value={`${result.champion.gauntlet_metrics?.gauntlet_pass_rate ?? 0}%`} />
              </div>
              {result.champion.metrics.overfit_warning && (
                <div className="warningBox">
                  Train looked much better than validation. This one may be memorizing the kiddie pool instead of surviving the ocean.
                </div>
              )}
              <div className="explainBox">
                <Info size={17} />
                <span>Selection now ranks on validation and stress environments. Locked test is still not used to choose the winner; it is the final exam.</span>
              </div>
              <div className="explainBox">
                <Gauge size={17} />
                <span>Worst environment: {result.champion.gauntlet_metrics?.worst_environment || "n/a"}. If a strategy only works in normal mode, it should lose here.</span>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={speciesChart}>
                  <CartesianGrid stroke="#202833" />
                  <XAxis dataKey="name" stroke="#7f8b99" />
                  <YAxis stroke="#7f8b99" />
                  <Tooltip contentStyle={{ background: "#10151c", border: "1px solid #27313f", color: "#f4f8fb" }} />
                  <Bar dataKey="score" fill="#44d7ff" />
                </BarChart>
              </ResponsiveContainer>
              <h2>Generation winners</h2>
              <RunTable runs={generationReport.map((item) => ({ id: item.run_id, run_type: `gen ${item.generation}`, species: item.species, metrics: item.metrics, split_metrics: item.split_metrics }))} />
              <h2>Top survivors</h2>
              <SurvivorCards survivors={topSurvivors} />
              <h2>Archive winners</h2>
              <ArchiveCards archives={result.archives || archives || {}} />
            </>
          ) : <EmptyEvolution />}
        </div>
      </div>
    </section>
  );
}

function ArchiveCards({ archives }) {
  const labels = {
    overall: "Overall champion",
    lowest_drawdown: "Lowest drawdown",
    best_validation: "Best validation",
    best_worst_case: "Best worst case",
  };
  const entries = Object.entries(archives || {}).filter(([key]) => !key.startsWith("species:") || key.includes("trend_following") || key.includes("mean_reversion") || key.includes("breakout"));
  if (!entries.length) return <p className="muted">No archive winners yet.</p>;
  return (
    <div className="archiveGrid">
      {entries.map(([key, run]) => (
        <article className="archiveCard" key={key}>
          <span>{labels[key] || formatSpecies(key.replace("species:", ""))}</span>
          <strong>{formatSpecies(run.species)}</strong>
          <small>Score {run.metrics.survival_score} | Val {run.metrics.validation_survival_score ?? run.split_metrics?.validation?.survival_score ?? "n/a"} | Test {run.metrics.locked_test_survival_score ?? run.split_metrics?.locked_test?.survival_score ?? "n/a"} | Gap {run.metrics.train_validation_gap ?? "n/a"}</small>
        </article>
      ))}
    </div>
  );
}

function TerrariumPage({ files, onRefresh }) {
  const [dataFile, setDataFile] = useState(files[0]?.file || "");
  const [settings, setSettings] = useState({ cycles: 0, population_size: 50, generations: 20, mutation_rate: 0.2, elite_count: 8, starting_cash: 1000, sleep_seconds: 2 });
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (!dataFile && files[0]) setDataFile(files[0].file); }, [files, dataFile]);

  async function refreshStatus() {
    const next = await api.terrariumStatus();
    setStatus(next);
  }

  useEffect(() => {
    refreshStatus().catch(console.error);
    const timer = setInterval(() => refreshStatus().catch(console.error), 3000);
    return () => clearInterval(timer);
  }, []);

  async function start() {
    setLoading(true);
    setError("");
    try {
      const next = await api.terrariumStart({ data_file: dataFile, ...settings });
      setStatus(next);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function stop() {
    setLoading(true);
    try {
      setStatus(await api.terrariumStop());
    } finally {
      setLoading(false);
    }
  }

  async function step() {
    setLoading(true);
    setError("");
    try {
      const next = await api.terrariumStep({ data_file: dataFile, ...settings, cycles: 1 });
      setStatus(next.status);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const brain = status?.brain;
  const totalSims = Number(settings.population_size || 0) * Number(settings.generations || 0);

  return (
    <section className="page">
      <div className="titleRow">
        <div>
          <h1>Run Lab</h1>
          <p>Press start. Shark creates little trading agents, makes them compete on old market data, stores the winners, mutates them, and keeps going.</p>
        </div>
        <button className="iconButton" onClick={refreshStatus} title="Refresh"><RefreshCw size={18} /></button>
      </div>
      <div className="safety">
        <Shield size={18} />
        Simulation only. Real money, broker access, and live trading are locked.
        <button disabled><Lock size={15} /> Locked</button>
      </div>
      <div className="labBrief">
        <div className="briefCard">
          <Brain size={19} />
          <div><strong>Little agents</strong><span>Each agent has a role and trait numbers. The traits are its tiny brain.</span></div>
        </div>
        <div className="briefCard">
          <Brain size={19} />
          <div><strong>Lab memory</strong><span>Winners, losers, rewards, and brain pressure are stored locally in SQLite.</span></div>
        </div>
        <div className="briefCard">
          <Rocket size={19} />
          <div><strong>Self-running</strong><span>Set cycles to 0 and it keeps running until you stop it.</span></div>
        </div>
      </div>
      <AgentRoleCards />
      <div className="split labSplit">
        <div className="panel">
          <h2>Start the terrarium</h2>
          <ControlSelect label="Historical CSV" value={dataFile} onChange={setDataFile} options={files.map((file) => file.file)} />
          <div className="runMath">
            <Rocket size={18} />
            <div>
              <strong>{settings.cycles === 0 ? "Runs until stopped" : `${settings.cycles} cycles`} | {totalSims.toLocaleString()} agents tested per cycle</strong>
              <span>One cycle = create agents, test agents, keep survivors, mutate survivors, update memory.</span>
            </div>
          </div>
          <details className="advanced">
            <summary><SlidersHorizontal size={16} /> Simple settings</summary>
            <div className="geneGrid">
              {Object.entries(settings).map(([key, value]) => (
                <label key={key}>
                  <span>{key === "cycles" ? "Cycles before stop" : key.replaceAll("_", " ")}</span>
                  <input value={value} type="number" step={key === "mutation_rate" || key === "sleep_seconds" ? "0.1" : "1"} onChange={(event) => setSettings({ ...settings, [key]: Number(event.target.value) })} />
                  <small>{key === "cycles" ? "0 means keep going until you stop it." : "You can ignore this for now."}</small>
                </label>
              ))}
            </div>
          </details>
          <div className="buttonRow">
            <button className="primary bigRun" onClick={start} disabled={loading || status?.running || !dataFile}><Play size={18} /> Start running</button>
            <button className="secondary" onClick={step} disabled={loading || status?.running || !dataFile}><Swords size={16} /> Run one cycle only</button>
            <button className="danger" onClick={stop} disabled={loading || !status?.running}><Pause size={16} /> Stop after this cycle</button>
          </div>
          {error && <p className="error">{error}</p>}
        </div>
        <div className="panel">
          <h2>Living state</h2>
          <div className={status?.running ? "statusPill running" : "statusPill"}>
            {status?.running ? "Running" : "Idle"} - {status?.last_message || "No status yet."}
          </div>
          <div className="grid metricsGrid compact">
            <Metric label="Memory cycles" value={brain?.cycles_completed ?? 0} />
            <Metric label="Current cycle" value={status?.current_cycle ?? 0} />
            <Metric label="Target cycles" value={status?.target_cycles === 0 ? "Endless" : status?.target_cycles ?? 0} />
            <Metric label="Best species" value={brain?.champion ? formatSpecies(brain.champion.species) : "none yet"} />
            <Metric label="Best score" value={brain?.champion?.metrics?.survival_score ?? "n/a"} tone="good" />
            <Metric label="Best return" value={brain?.champion ? `${brain.champion.metrics.total_return_pct}%` : "n/a"} tone="good" />
          </div>
          <h2>Agent pressure</h2>
          <SpeciesPressure scores={brain?.species_scores || {}} />
          {brain?.champion && (
            <>
              <h2>Current best genome</h2>
              <div className="champion">
                <Trophy size={22} />
                <div><strong>{formatSpecies(brain.champion.species)}</strong><span>Run #{brain.champion.run_id} | Score {brain.champion.metrics.survival_score}</span></div>
              </div>
              <GeneList genes={brain.champion.genes} />
            </>
          )}
          <h2>Recent cycles</h2>
          <CycleTable cycles={status?.recent_cycles || []} />
        </div>
      </div>
    </section>
  );
}

function ResearchAgentPage({ research, refreshResearch, onRefresh }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function inspect() {
    setLoading(true);
    setMessage("");
    try {
      const result = await api.researchInspect({ limit: 100, create_queue: true });
      setMessage(`Inspection complete: ${result.bots_registered} bots registered, ${result.quarantined} quarantined, ${result.queued_experiment_ids.length} experiments queued.`);
      await refreshResearch();
      onRefresh();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  const latest = research?.notes?.[0];
  return (
    <section className="page">
      <h1>Research Agent</h1>
      <p>Safe self-improvement layer. It can inspect results, write notes, queue experiments, and flag dangerous bots. It cannot trade, edit source code, install packages, or access accounts.</p>
      <div className="safetyBadgeGrid">
        {(research?.safety_rules || []).map((rule) => <div className="safetyMini" key={rule}><Shield size={15} />{rule}</div>)}
      </div>
      <div className="split">
        <div className="panel">
          <h2>Inspection controls</h2>
          <button className="primary" onClick={inspect} disabled={loading}><Brain size={16} /> {loading ? "Inspecting" : "Run research inspection"}</button>
          {message && <p className="muted">{message}</p>}
          <div className="explainBox">
            <Info size={17} />
            <span>The agent reviews completed runs, creates bot records, logs reward and penalty events, quarantines risky bots, and queues proposed experiments for your approval.</span>
          </div>
        </div>
        <div className="panel">
          <h2>Latest finding</h2>
          {latest ? (
            <article className="noteCard">
              <span>{latest.severity}</span>
              <strong>{latest.title}</strong>
              <p>{latest.body}</p>
            </article>
          ) : <p className="muted">No notes yet. Run an inspection.</p>}
        </div>
      </div>
      <div className="panel">
        <h2>Research notes</h2>
        <NoteTable notes={research?.notes || []} />
      </div>
    </section>
  );
}

function AgentRoleCards() {
  return (
    <div className="agentGrid">
      {agentRoles.map((role) => (
        <article className="agentCard" key={role.species}>
          <span>{role.name}</span>
          <strong>{formatSpecies(role.species)}</strong>
          <p>{role.simple}</p>
          <small>{role.job}</small>
        </article>
      ))}
    </div>
  );
}

function MemoryPage({ research, archives, refreshResearch }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  async function digest() {
    setLoading(true);
    setMessage("");
    try {
      const result = await api.researchInspect({ limit: 100, create_queue: false });
      await refreshResearch();
      setMessage(`Memory updated: ${result.bots_registered} agents checked, ${result.quarantined} quarantined.`);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setLoading(false);
    }
  }
  const bots = research?.bots || [];
  const rewards = research?.reward_events || [];
  const quarantine = research?.quarantine || [];
  return (
    <section className="page">
      <h1>Memory</h1>
      <p>This is what Shark remembers: agent records, winners, punishments, and quarantines. You do not need to manage this every day; it is here so the system is inspectable.</p>
      <div className="panel">
        <h2>Digest latest runs</h2>
        <p>Use this after a run if you want Shark to turn saved runs into agent memory, rewards, penalties, and quarantine decisions.</p>
        <button className="primary" onClick={digest} disabled={loading}><Brain size={16} /> {loading ? "Updating memory" : "Update memory"}</button>
        {message && <p className="muted">{message}</p>}
      </div>
      <div className="grid metricsGrid compact">
        <Metric label="Stored agents" value={bots.length} />
        <Metric label="Reward events" value={rewards.length} />
        <Metric label="Quarantined" value={quarantine.length} tone="bad" />
      </div>
      <div className="panel">
        <h2>Current archive winners</h2>
        <ArchiveCards archives={archives || {}} />
      </div>
      <div className="split">
        <div className="panel">
          <h2>Recent agent memory</h2>
          <table>
            <thead><tr><th>Agent</th><th>Role</th><th>Status</th><th>Survival</th><th>Risk</th></tr></thead>
            <tbody>{bots.slice(0, 12).map((bot) => (
              <tr key={bot.bot_id}>
                <td>{bot.bot_id}</td>
                <td>{formatSpecies(bot.species)}</td>
                <td>{bot.status}</td>
                <td className="good">{bot.survival_score ?? "n/a"}</td>
                <td className="bad">{bot.risk_score ?? "n/a"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="panel">
          <h2>Recent rewards and penalties</h2>
          <table>
            <thead><tr><th>Agent</th><th>Event</th><th>Reward</th><th>Why</th></tr></thead>
            <tbody>{rewards.slice(0, 12).map((event) => (
              <tr key={event.id}>
                <td>{event.bot_id}</td>
                <td>{event.event_type}</td>
                <td className={event.reward_delta >= 0 ? "good" : "bad"}>{event.reward_delta}</td>
                <td>{event.reason}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <div className="panel">
        <h2>Quarantine</h2>
        <p>Busted agents go here when they look overfit, reckless, or weak outside the training pool.</p>
        <table>
          <thead><tr><th>Agent</th><th>Role</th><th>Validation</th><th>Risk</th><th>Survival</th></tr></thead>
          <tbody>{quarantine.map((bot) => (
            <tr key={bot.bot_id}>
              <td>{bot.bot_id}</td>
              <td>{formatSpecies(bot.species)}</td>
              <td>{bot.validation_score ?? "n/a"}</td>
              <td className="bad">{bot.risk_score ?? "n/a"}</td>
              <td>{bot.survival_score ?? "n/a"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function ExperimentQueuePage({ research, refreshResearch, onRefresh }) {
  const [busyId, setBusyId] = useState(null);
  async function approve(id) {
    setBusyId(id);
    try {
      await api.approveExperiment(id);
      await refreshResearch();
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }
  async function reject(id) {
    setBusyId(id);
    try {
      await api.rejectExperiment(id);
      await refreshResearch();
    } finally {
      setBusyId(null);
    }
  }
  return (
    <section className="page">
      <h1>Experiment Queue</h1>
      <p>Shark can propose experiments. You approve or reject them. No hidden execution.</p>
      <div className="panel">
        <table>
          <thead><tr><th>ID</th><th>Status</th><th>Reason</th><th>Config</th><th>Result</th><th>Action</th></tr></thead>
          <tbody>{(research?.experiments || []).map((experiment) => (
            <tr key={experiment.id}>
              <td>#{experiment.id}</td>
              <td>{experiment.status}</td>
              <td>{experiment.reason}</td>
              <td><pre>{JSON.stringify(experiment.config_json, null, 2)}</pre></td>
              <td>{experiment.results_summary ? JSON.stringify(experiment.results_summary) : "Not run"}</td>
              <td>
                <div className="miniActions">
                  <button className="secondary" disabled={busyId === experiment.id || experiment.status !== "queued"} onClick={() => approve(experiment.id)}>Approve</button>
                  <button className="danger" disabled={busyId === experiment.id || experiment.status !== "queued"} onClick={() => reject(experiment.id)}>Reject</button>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function BotSpeciesPage({ speciesRegistry, individuals }) {
  const grouped = speciesRegistry.map((item) => ({
    ...item,
    individuals: (individuals || []).filter((individual) => individual.species === item.species),
  }));
  return (
    <section className="page">
      <h1>Species</h1>
      <p>Every evolved candidate is an individual: species, genes, generation, parents, and status.</p>
      {grouped.map((group) => (
        <div className="panel" key={group.species}>
          <div className="titleRow tight">
            <div>
              <h2>{group.label}</h2>
              <p>{group.description}</p>
            </div>
            <div className="statusPill">{group.individuals.length} individuals</div>
          </div>
          <table>
            <thead><tr><th>Individual</th><th>Generation</th><th>Status</th><th>Parents</th><th>Genes</th></tr></thead>
            <tbody>{group.individuals.map((individual) => (
              <tr key={individual.individual_id}>
                <td>{individual.individual_id}</td>
                <td>{individual.generation}</td>
                <td>{individual.status}</td>
                <td>{individual.parent_ids.length ? individual.parent_ids.join(", ") : "seed"}</td>
                <td><GeneList genes={individual.genes} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

function RewardLedgerPage({ research }) {
  return (
    <section className="page">
      <h1>Reward Ledger</h1>
      <p>Why bots got rewarded or punished. This is Shark's memory of behavior, not just profit.</p>
      <div className="panel">
        <table>
          <thead><tr><th>ID</th><th>Bot</th><th>Event</th><th>Reward</th><th>Source</th><th>Reason</th></tr></thead>
          <tbody>{(research?.reward_events || []).map((event) => (
            <tr key={event.id}>
              <td>#{event.id}</td>
              <td>{event.bot_id}</td>
              <td>{event.event_type}</td>
              <td className={event.reward_delta >= 0 ? "good" : "bad"}>{event.reward_delta}</td>
              <td>{event.source}</td>
              <td>{event.reason}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function QuarantinePage({ research }) {
  return (
    <section className="page">
      <h1>Quarantine</h1>
      <p>Bots land here when they overfit, draw down too hard, overtrade, or fail the gauntlet. Quarantined bots cannot become champions.</p>
      <div className="panel">
        <table>
          <thead><tr><th>Bot</th><th>Species</th><th>Train</th><th>Validation</th><th>Risk</th><th>Survival</th></tr></thead>
          <tbody>{(research?.quarantine || []).map((bot) => (
            <tr key={bot.bot_id}>
              <td>{bot.bot_id}</td>
              <td>{formatSpecies(bot.species)}</td>
              <td>{bot.training_score ?? "n/a"}</td>
              <td>{bot.validation_score ?? "n/a"}</td>
              <td className="bad">{bot.risk_score ?? "n/a"}</td>
              <td>{bot.survival_score ?? "n/a"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function NoteTable({ notes }) {
  return (
    <table>
      <thead><tr><th>ID</th><th>Severity</th><th>Title</th><th>Note</th></tr></thead>
      <tbody>{notes.map((note) => (
        <tr key={note.id}>
          <td>#{note.id}</td>
          <td>{note.severity}</td>
          <td>{note.title}</td>
          <td>{note.body}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function SpeciesPressure({ scores }) {
  const data = species.map((name) => ({ name: formatSpecies(name), score: Number(scores[name] || 0) }));
  return (
    <ResponsiveContainer width="100%" height={210}>
      <BarChart data={data}>
        <CartesianGrid stroke="#202833" />
        <XAxis dataKey="name" stroke="#7f8b99" />
        <YAxis stroke="#7f8b99" />
        <Tooltip contentStyle={{ background: "#10151c", border: "1px solid #27313f", color: "#f4f8fb" }} />
        <Bar dataKey="score" fill="#44d7ff" />
      </BarChart>
    </ResponsiveContainer>
  );
}

function CycleTable({ cycles }) {
  return (
    <table>
      <thead><tr><th>Cycle</th><th>Data</th><th>Sims</th><th>Winner</th><th>Fitness</th><th>Gap</th><th>Gauntlet avg</th><th>Worst env</th><th>Locked test</th></tr></thead>
      <tbody>{cycles.map((cycle) => (
        <tr key={cycle.id}>
          <td>#{cycle.id}</td>
          <td>{cycle.data_file}</td>
          <td>{cycle.summary.simulations}</td>
          <td>{formatSpecies(cycle.summary.champion_species)}</td>
          <td className="good">{cycle.summary.champion_score}</td>
          <td>{cycle.summary.train_validation_gap ?? "n/a"}</td>
          <td>{cycle.summary.gauntlet_average ?? "n/a"}</td>
          <td>{cycle.summary.worst_environment ?? "n/a"}</td>
          <td>{cycle.summary.locked_test?.survival_score ?? "n/a"}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function EmptyEvolution() {
  return (
    <div className="emptyState">
      <Brain size={34} />
      <h3>No survivors yet</h3>
      <p>Pick a run size and start evolution. Shark Lab will create random strategy genomes, simulate each one, rank them, keep the best, mutate their genes, and repeat.</p>
    </div>
  );
}

function SurvivorCards({ survivors }) {
  return (
    <div className="survivorGrid">
      {survivors.map((item, index) => (
        <article className="survivorCard" key={`${item.id}-${item.run_id}`}>
          <div className="rank">#{index + 1}</div>
          <div>
            <strong>{formatSpecies(item.species)}</strong>
            <span>Run #{item.run_id} | Generation {item.generation}</span>
          </div>
          <Metric label="Survival" value={item.metrics.survival_score} tone="good" />
          <Metric label="Train" value={item.metrics.train_survival_score ?? "n/a"} />
          <Metric label="Val" value={item.metrics.validation_survival_score ?? "n/a"} />
          <Metric label="Gap" value={item.metrics.train_validation_gap ?? "n/a"} tone={item.metrics.train_validation_gap > 5 ? "bad" : ""} />
          <Metric label="Worst env" value={item.gauntlet_metrics?.worst_environment ?? "n/a"} tone="bad" />
          <GeneList genes={item.genes} />
        </article>
      ))}
    </div>
  );
}

function GeneList({ genes }) {
  return (
    <dl className="geneList">
      {Object.entries(genes || {}).map(([key, value]) => (
        <div key={key}>
          <dt>{formatGeneKey(key)}</dt>
          <dd>{formatGeneValue(key, value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function StrategiesPage({ champions }) {
  const [filter, setFilter] = useState("all");
  const visible = filter === "all" ? champions : champions.filter((item) => item.species === filter);
  return (
    <section className="page">
      <h1>Strategies</h1>
      <p>This is the vault. These are saved survivor genomes from past runs.</p>
      <div className="panel">
        <ControlSelect label="Species filter" value={filter} onChange={setFilter} options={["all", ...species]} formatter={(v) => v === "all" ? "All species" : formatSpecies(v)} />
        <div className="cards">
          {visible.map((run) => (
            <article className="strategyCard" key={run.id}>
              <div><strong>{formatSpecies(run.species)}</strong><span>Run #{run.id}</span></div>
              <p>{speciesExplain[run.species]}</p>
              <div className="grid metricsGrid compact">
                <Metric label="Survival" value={run.metrics.survival_score} tone="good" />
                <Metric label="Train" value={run.metrics.train_survival_score ?? run.split_metrics?.train?.survival_score ?? "n/a"} />
                <Metric label="Validation" value={run.metrics.validation_survival_score ?? run.split_metrics?.validation?.survival_score ?? "n/a"} />
                <Metric label="Locked test" value={run.metrics.locked_test_survival_score ?? run.split_metrics?.locked_test?.survival_score ?? "n/a"} />
                <Metric label="Gap" value={run.metrics.train_validation_gap ?? "n/a"} tone={run.metrics.train_validation_gap > 5 ? "bad" : ""} />
                <Metric label="Profit" value={`${run.metrics.total_return_pct}%`} tone={run.metrics.total_return_pct >= 0 ? "good" : "bad"} />
                <Metric label="Worst dip" value={`${run.metrics.max_drawdown_pct}%`} tone="bad" />
              </div>
              <GeneList genes={run.genes} />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function TradesPage({ runs }) {
  const [runId, setRunId] = useState(runs[0]?.id || "");
  const [trades, setTrades] = useState([]);
  useEffect(() => { if (!runId && runs[0]) setRunId(runs[0].id); }, [runs, runId]);
  useEffect(() => {
    if (runId) api.trades(runId).then((data) => setTrades(data.trades)).catch(() => setTrades([]));
  }, [runId]);
  return (
    <section className="page">
      <h1>Trades</h1>
      <div className="panel">
        <ControlSelect label="Run" value={runId} onChange={setRunId} options={runs.map((run) => run.id)} formatter={(id) => `Run #${id}`} />
        <TradeTable trades={trades} />
      </div>
    </section>
  );
}

function LogsPage({ runs }) {
  return (
    <section className="page">
      <h1>Logs</h1>
      <div className="panel">
        <RunTable runs={runs} />
      </div>
    </section>
  );
}

function ResultsPanel({ result }) {
  if (!result) return <div className="panel"><h2>Results</h2><p className="muted">No run yet.</p></div>;
  return (
    <div className="panel">
      <h2>Results</h2>
      <div className="statusPill">Split: {splitNames[result.split] || result.split_label || result.split || "Full dataset"}</div>
      <div className="grid metricsGrid compact">
        <Metric label="Return" value={`${result.metrics.total_return_pct}%`} tone="good" />
        <Metric label="Final equity" value={`$${result.metrics.final_equity}`} />
        <Metric label="Drawdown" value={`${result.metrics.max_drawdown_pct}%`} tone="bad" />
        <Metric label="Win rate" value={`${result.metrics.win_rate}%`} />
        <Metric label="Trades" value={result.metrics.number_of_trades} />
        <Metric label="Survival" value={result.metrics.survival_score} tone="good" />
      </div>
      <EquityChart data={result.equity_curve} />
      <TradeTable trades={result.trades} />
    </div>
  );
}

function ControlSelect({ label, value, onChange, options, formatter = (value) => value }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option value={option} key={option}>{formatter(option)}</option>)}
      </select>
    </label>
  );
}

function RunTable({ runs }) {
  return (
    <table>
      <thead><tr><th>ID</th><th>Type</th><th>Species</th><th>Score</th><th>Train</th><th>Validation</th><th>Locked test</th><th>Gap</th><th>Return</th><th>Drawdown</th></tr></thead>
      <tbody>{runs.map((run) => (
        <tr key={run.id}>
          <td>#{run.id}</td><td>{run.run_type}</td><td>{formatSpecies(run.species)}</td>
          <td>{run.metrics.survival_score}</td>
          <td>{run.metrics.train_survival_score ?? run.split_metrics?.train?.survival_score ?? "n/a"}</td>
          <td>{run.metrics.validation_survival_score ?? run.split_metrics?.validation?.survival_score ?? "n/a"}</td>
          <td>{run.metrics.locked_test_survival_score ?? run.split_metrics?.locked_test?.survival_score ?? "n/a"}</td>
          <td className={run.metrics.train_validation_gap > 5 ? "bad" : ""}>{run.metrics.train_validation_gap ?? "n/a"}</td>
          <td className={run.metrics.total_return_pct >= 0 ? "good" : "bad"}>{run.metrics.total_return_pct}%</td><td>{run.metrics.max_drawdown_pct}%</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function TradeTable({ trades }) {
  return (
    <table>
      <thead><tr><th>Time</th><th>Action</th><th>Species</th><th>Price</th><th>Size</th><th>Reason</th><th>P/L</th></tr></thead>
      <tbody>{trades.map((trade, index) => (
        <tr key={`${trade.timestamp}-${index}`}>
          <td>{trade.timestamp}</td><td>{trade.action}</td><td>{formatSpecies(trade.strategy_species)}</td><td>{trade.price}</td><td>{trade.size}</td><td>{trade.reason}</td>
          <td className={trade.pnl >= 0 ? "good" : "bad"}>{trade.pnl}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function App() {
  const [page, setPage] = useState("Run Lab");
  const [files, setFiles] = useState([]);
  const [datasets, setDatasets] = useState([]);
  const [runs, setRuns] = useState([]);
  const [champions, setChampions] = useState([]);
  const [archives, setArchives] = useState({});
  const [defaults, setDefaults] = useState({});
  const [research, setResearch] = useState(null);
  const [speciesRegistry, setSpeciesRegistry] = useState([]);
  const [individuals, setIndividuals] = useState([]);
  const nav = [
    ["Run Lab", Brain],
    ["Data", Database],
    ["Single Test", LineChart],
    ["Arena Details", FlaskConical],
    ["Species", UserCheck],
    ["Memory", WalletCards],
    ["Logs", Table2],
  ];

  async function refreshResearch() {
    const data = await api.researchDashboard();
    setResearch(data);
    return data;
  }

  async function refreshData() {
    const [fileData, datasetData] = await Promise.all([api.files(), api.datasets()]);
    setFiles(fileData.files);
    setDatasets(datasetData.datasets);
  }

  async function refresh() {
    const [fileData, datasetData, runData, championData, archiveData, defaultData, speciesData, individualData] = await Promise.all([api.files(), api.datasets(), api.runs(), api.champions(), api.archives(), api.defaults(), api.species(), api.individuals()]);
    setFiles(fileData.files);
    setDatasets(datasetData.datasets);
    setRuns(runData.runs);
    setChampions(championData.champions);
    setArchives(archiveData.archives);
    setDefaults(defaultData);
    setSpeciesRegistry(speciesData.species);
    setIndividuals(individualData.individuals);
  }

  useEffect(() => {
    refresh().catch(console.error);
    refreshResearch().catch(console.error);
  }, []);

  return (
    <div className="app">
      <aside>
        <div className="brand"><span>SL</span><strong>Shark Lab</strong></div>
        <nav>{nav.map(([name, Icon]) => <button className={page === name ? "active" : ""} onClick={() => setPage(name)} key={name}><Icon size={17} />{name}</button>)}</nav>
      </aside>
      <main>
        {page === "Run Lab" && <TerrariumPage files={files} onRefresh={refresh} />}
        {page === "Data" && <DataPage files={files} datasets={datasets} refreshData={refreshData} />}
        {page === "Single Test" && <BacktestPage files={files} defaults={defaults} onRefresh={refresh} />}
        {page === "Arena Details" && <EvolutionPage files={files} archives={archives} onRefresh={refresh} />}
        {page === "Species" && <BotSpeciesPage speciesRegistry={speciesRegistry} individuals={individuals} />}
        {page === "Memory" && <MemoryPage research={research} archives={archives} refreshResearch={refreshResearch} />}
        {page === "Logs" && <LogsPage runs={runs} />}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
