const API_BASE = "http://127.0.0.1:8000";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: response.statusText }));
    throw new Error(error.detail || "Request failed");
  }
  return response.json();
}

export const api = {
  health: () => request("/health"),
  files: () => request("/data/files"),
  datasets: () => request("/data/datasets"),
  species: () => request("/species"),
  individuals: () => request("/individuals"),
  defaults: () => request("/strategies/defaults"),
  runs: () => request("/evolution/runs"),
  run: (id) => request(`/evolution/runs/${id}`),
  trades: (runId) => request(`/trades/${runId}`),
  champions: () => request("/strategies/champions"),
  archives: () => request("/strategies/archives"),
  backtest: (body) => request("/backtest/run", { method: "POST", body: JSON.stringify(body) }),
  evolve: (body) => request("/evolution/run", { method: "POST", body: JSON.stringify(body) }),
  brain: () => request("/brain"),
  terrariumStatus: () => request("/terrarium/status"),
  terrariumStart: (body) => request("/terrarium/start", { method: "POST", body: JSON.stringify(body) }),
  terrariumStop: () => request("/terrarium/stop", { method: "POST" }),
  terrariumStep: (body) => request("/terrarium/step", { method: "POST", body: JSON.stringify(body) }),
  researchDashboard: () => request("/research/dashboard"),
  researchInspect: (body) => request("/research/inspect", { method: "POST", body: JSON.stringify(body) }),
  approveExperiment: (id) => request(`/research/experiments/${id}/approve`, { method: "POST" }),
  rejectExperiment: (id) => request(`/research/experiments/${id}/reject`, { method: "POST" }),
};
