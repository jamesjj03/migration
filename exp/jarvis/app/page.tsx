"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import type { ActionItem, ApiProvider, JarvisData, JarvisPolicy } from "@/lib/types";

type ApiState = JarvisData & {
  policy: JarvisPolicy;
  api?: {
    provider: ApiProvider;
    hasOpenAiKey: boolean;
    hasAnthropicKey: boolean;
  };
};

function timeLabel(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

async function jsonFetch(path: string, init?: RequestInit) {
  const response = await fetch(path, init);
  if (!response.ok) throw new Error(path);
  return response.json();
}

export default function JarvisPage() {
  const [state, setState] = useState<ApiState | null>(null);
  const [entry, setEntry] = useState("");
  const [importTitle, setImportTitle] = useState("Recent ChatGPT Logs");
  const [dateRange, setDateRange] = useState("Last 2 weeks");
  const [rawImport, setRawImport] = useState("");
  const [busy, setBusy] = useState<string | null>("Loading Jarvis");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setState(await jsonFetch("/api/state", { cache: "no-store" }));
  }

  async function runAndRefresh(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch {
      setError(`${label} failed.`);
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    refresh()
      .catch(() => setError("Jarvis could not load local memory."))
      .finally(() => setBusy(null));
  }, []);

  async function submitCheckIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!entry.trim()) return;
    await runAndRefresh("Metabolizing thought", async () => {
      await jsonFetch("/api/checkins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: entry })
      });
      setEntry("");
    });
  }

  async function submitImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rawImport.trim()) return;
    await runAndRefresh("Analyzing life read", async () => {
      await jsonFetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: importTitle, source: "ChatGPT", dateRange, rawText: rawImport })
      });
      setRawImport("");
    });
  }

  async function updateProvider(provider: ApiProvider) {
    await runAndRefresh("Updating provider", async () => {
      await jsonFetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider })
      });
    });
  }

  async function updateAction(id: string, status: ActionItem["status"]) {
    await runAndRefresh("Updating action", async () => {
      await jsonFetch("/api/actions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status })
      });
    });
  }

  const providerReady = useMemo(() => {
    if (!state?.api) return false;
    return state.settings.provider === "anthropic" ? state.api.hasAnthropicKey : state.api.hasOpenAiKey;
  }, [state]);

  if (!state) {
    return (
      <main className="shell loading-shell">
        <div className="loading-orbit" />
        <p>{busy ?? "Loading Jarvis"}</p>
      </main>
    );
  }

  const latestImport = state.imports[0];
  const pendingApprovals = state.actionQueue.filter((action) => action.status === "queued");
  const spendPercent = Math.min(100, Math.round((state.dailyApiSpend.usedUsd / state.policy.dailyApiBudgetUsd) * 100));
  const importWords = rawImport.trim() ? rawImport.trim().split(/\s+/).length : 0;

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Private Brain Loop</p>
          <h1>Jarvis</h1>
        </div>
        <div className="status-cluster">
          <span className={providerReady ? "signal good" : "signal warn"}>{providerReady ? "AI ready" : "Local mode"}</span>
          <button className="primary" onClick={() => runAndRefresh("Running brain loop", async () => jsonFetch("/api/brain-loop", { method: "POST" }))} disabled={Boolean(busy)}>
            Run Brain Loop
          </button>
          <button onClick={() => runAndRefresh("Consolidating memory", async () => jsonFetch("/api/consolidate-memory", { method: "POST" }))} disabled={Boolean(busy)}>
            Consolidate Memory
          </button>
        </div>
      </header>

      {error ? <div className="notice error">{error}</div> : null}
      {busy ? <div className="notice">{busy}</div> : null}

      <section className="hero-grid">
        <Panel title="Current State" value={state.brainState.currentState} className="wide" />
        <Panel title="Next Best Move" value={state.brainState.bestNextMove} accent />
        <Panel title="Life Read" value={latestImport?.synthesis.currentRead ?? state.brainState.whatJarvisThinksThisMeans} className="wide" />
        <Panel title="Highest Leverage / Lowest Chaos" value={state.brainState.leverageSummary} />
        <Panel title="Do Not Do Right Now" value={state.brainState.doNotDoRightNow} danger />
      </section>

      <section className="import-band">
        <div className="panel import-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Feed Jarvis</p>
              <h2>Bulk Chat Import</h2>
            </div>
            <span className="signal">{importWords.toLocaleString()} words</span>
          </div>
          <form onSubmit={submitImport} className="import-form">
            <div className="input-row">
              <input value={importTitle} onChange={(event) => setImportTitle(event.target.value)} placeholder="Title" />
              <input value={dateRange} onChange={(event) => setDateRange(event.target.value)} placeholder="Date range" />
            </div>
            <textarea value={rawImport} onChange={(event) => setRawImport(event.target.value)} placeholder="Paste a huge ChatGPT transcript here. Jarvis will chunk it, separate signal from noise, and build a life read." />
            <button className="primary" disabled={Boolean(busy) || rawImport.trim().length < 50}>Analyze Life Read</button>
          </form>
        </div>
      </section>

      <section className="work-grid">
        <div className="panel inbox-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Thought Dump</p>
              <h2>Paste the chaos</h2>
            </div>
          </div>
          <form onSubmit={submitCheckIn} className="checkin-form">
            <textarea value={entry} onChange={(event) => setEntry(event.target.value)} placeholder="What changed? What are you circling around? Say it messy." />
            <button className="primary" disabled={Boolean(busy) || !entry.trim()}>Save Thought</button>
          </form>
        </div>

        <div className="panel">
          <p className="eyebrow">What Jarvis Thinks This Means</p>
          <h2>{state.brainState.whatJarvisThinksThisMeans}</h2>
        </div>
      </section>

      <section className="work-grid">
        <DashboardList eyebrow="Emotional Signals" title="What Has Weight" items={state.brainState.emotionalSignals} empty="No emotional signal extracted yet." />
        <DashboardList eyebrow="Recent Patterns" title="Repeating Loops" items={state.brainState.recentPatterns} empty="No repeating patterns yet." />
      </section>

      <section className="work-grid">
        <DashboardList eyebrow="Imported Memories" title="What James Wants" items={latestImport?.synthesis.whatJamesWants ?? []} empty="No import analyzed yet." />
        <DashboardList eyebrow="Highest Leverage Moves" title="From Imports" items={latestImport?.synthesis.highestLeverageMoves ?? []} empty="No imported moves yet." />
      </section>

      <section className="work-grid">
        <div className="panel">
          <p className="eyebrow">Pending Approvals</p>
          <h2>Needs James</h2>
          <div className="action-list">
            {pendingApprovals.length ? pendingApprovals.slice(0, 6).map((action) => (
              <article className="action-row" key={action.id}>
                <div>
                  <h3>{action.title}</h3>
                  <p>{action.project} - {action.tool} - {action.policyReason}</p>
                </div>
                <div className="action-controls">
                  <button onClick={() => updateAction(action.id, "approved")}>Approve</button>
                  <button onClick={() => updateAction(action.id, "rejected")}>Reject</button>
                </div>
              </article>
            )) : <p className="muted">Nothing needs approval right now.</p>}
          </div>
        </div>

        <div className="panel">
          <p className="eyebrow">Policy</p>
          <h2>Daily API Spend</h2>
          <div className="spend-meter">
            <div><strong>${state.dailyApiSpend.usedUsd.toFixed(2)}</strong><span>of ${state.policy.dailyApiBudgetUsd.toFixed(2)}</span></div>
            <div className="meter-track"><span style={{ width: `${spendPercent}%` }} /></div>
          </div>
          <p className="muted">{state.policy.autoApprovedTools.length} auto-approved tools. {state.policy.approvalRequiredTools.length} approval gates.</p>
        </div>
      </section>

      <section className="work-grid">
        <div className="panel">
          <p className="eyebrow">Memory</p>
          <h2>Durable Layers</h2>
          <div className="memory-grid">
            <MemoryBlock title="Projects" items={state.memory.projects} />
            <MemoryBlock title="People" items={state.memory.people} />
            <MemoryBlock title="Problems" items={state.memory.recurringProblems} />
            <MemoryBlock title="Patterns" items={state.memory.personalPatterns} />
            <MemoryBlock title="Rules" items={state.memory.longTermRules} />
            <MemoryBlock title="Tasks" items={state.memory.activeTasks} />
          </div>
        </div>

        <div className="panel">
          <p className="eyebrow">Settings</p>
          <h2>AI Provider</h2>
          <div className="segmented">
            <button className={state.settings.provider === "openai" ? "selected" : ""} onClick={() => updateProvider("openai")}>OpenAI</button>
            <button className={state.settings.provider === "anthropic" ? "selected" : ""} onClick={() => updateProvider("anthropic")}>Anthropic</button>
          </div>
          <p className="muted">Keys stay in <code>.env.local</code>. Browser code never sees them.</p>
          <div className="key-grid">
            <span className={state.api?.hasOpenAiKey ? "signal good" : "signal warn"}>OpenAI key</span>
            <span className={state.api?.hasAnthropicKey ? "signal good" : "signal warn"}>Anthropic key</span>
          </div>
        </div>
      </section>

      <section className="work-grid">
        <div className="panel">
          <p className="eyebrow">Recent Imports</p>
          <h2>Life Reads</h2>
          <div className="checkin-list">
            {state.imports.length ? state.imports.slice(0, 5).map((item) => (
              <article key={item.id}>
                <span>{timeLabel(item.createdAt)} - {item.wordCount.toLocaleString()} words - {item.chunkCount} chunks</span>
                <p>{item.synthesis.currentRead}</p>
              </article>
            )) : <p className="muted">No imports yet.</p>}
          </div>
        </div>
        <DashboardList eyebrow="Recent Logs" title="Timeline" items={state.logs.slice(0, 10)} empty="No logs yet." />
      </section>
    </main>
  );
}

function Panel({ title, value, className = "", accent = false, danger = false }: { title: string; value: string; className?: string; accent?: boolean; danger?: boolean }) {
  return <article className={`panel metric ${className} ${accent ? "accent" : ""} ${danger ? "danger" : ""}`}><p className="eyebrow">{title}</p><h2>{value}</h2></article>;
}

function DashboardList({ eyebrow, title, items, empty }: { eyebrow: string; title: string; items: string[]; empty: string }) {
  return <div className="panel"><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><List items={items} empty={empty} /></div>;
}

function List({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return <ul className="signal-list">{items.slice(0, 10).map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>;
}

function MemoryBlock({ title, items }: { title: string; items: string[] }) {
  return <div className="memory-block"><h3>{title}</h3><List items={items.slice(0, 5)} empty="Empty" /></div>;
}
