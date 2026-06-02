const state = {
  books: [],
  report: {},
  config: { weights: {} },
  filter: "all",
  query: "",
  selectedId: "",
  draggingId: "",
};

const els = {
  subtitle: document.querySelector("#subtitle"),
  metrics: document.querySelector("#metrics"),
  search: document.querySelector("#search"),
  tabs: document.querySelector(".tabs"),
  weights: document.querySelector("#weights"),
  list: document.querySelector("#book-list"),
  visibleCount: document.querySelector("#visible-count"),
  details: document.querySelector("#details-panel"),
  missing: document.querySelector("#missing-list"),
  extra: document.querySelector("#extra-list"),
  log: document.querySelector("#log"),
  rerun: document.querySelector("#rerun"),
  saveOrder: document.querySelector("#save-order"),
  useCurrentInput: document.querySelector("#use-current-input"),
};

const weightLabels = {
  exactFile: "Exact file",
  idFile: "ID + extension",
  idBase: "ID basename",
  slugBase: "Slug basename",
  titleSlug: "Title slug",
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || data.stderr || "Request failed");
  return data;
}

function formatBytes(value) {
  if (!value) return "0 B";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function searchable(book) {
  return [
    book.id,
    book.title,
    book.coverFile,
    book.bookFile,
    book.assetStatus,
    ...(book.tags || []),
  ]
    .join(" ")
    .toLowerCase();
}

function changedIds() {
  return new Set((state.report.changed || []).map((item) => item.id));
}

function visibleBooks() {
  const changed = changedIds();
  const query = state.query.trim().toLowerCase();
  return state.books.filter((book) => {
    if (state.filter === "ready" && book.assetStatus !== "ready") return false;
    if (state.filter === "cover-only" && book.assetStatus !== "cover-only") return false;
    if (state.filter === "changed" && !changed.has(book.id)) return false;
    if (query && !searchable(book).includes(query)) return false;
    return true;
  });
}

function renderMetrics() {
  const counts = state.report.counts || {};
  const metrics = [
    ["Books", counts.books ?? state.books.length],
    ["Ready", counts.ready ?? 0],
    ["Cover only", counts.coverOnly ?? 0],
    ["Missing covers", counts.missingCover ?? 0],
    ["Missing EPUBs", counts.missingBook ?? 0],
    ["Filename fixes", (state.report.changed || []).length],
  ];

  els.metrics.innerHTML = metrics
    .map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`)
    .join("");

  const generated = state.report.generatedAt ? new Date(state.report.generatedAt).toLocaleString() : "not run";
  els.subtitle.textContent = `${state.books.length} books loaded. Last enriched: ${generated}.`;
}

function renderWeights() {
  const weights = state.config.weights || {};
  els.weights.innerHTML = Object.entries(weightLabels)
    .map(([key, label]) => {
      const value = Number(weights[key] ?? 0);
      return `
        <div class="weight-row">
          <label for="weight-${key}">${label}</label>
          <strong id="value-${key}">${value}</strong>
          <input id="weight-${key}" data-weight="${key}" type="range" min="0" max="120" value="${value}" />
        </div>
      `;
    })
    .join("");
}

function badge(book) {
  const statusClass = book.assetStatus === "ready" ? "ready" : "warn";
  const bits = [`<span class="badge ${statusClass}">${book.assetStatus}</span>`];
  if (book.gold) bits.push(`<span class="badge gold">gold</span>`);
  if (changedIds().has(book.id)) bits.push(`<span class="badge">fixed</span>`);
  return bits.join("");
}

function renderList() {
  const books = visibleBooks();
  els.visibleCount.textContent = `${books.length} books`;
  els.list.innerHTML = books
    .map(
      (book) => `
      <article class="book-row ${book.id === state.selectedId ? "selected" : ""}" draggable="true" data-id="${book.id}">
        <img class="cover" src="${book.coverPath || `/covers/${book.coverFile}`}" alt="" />
        <div>
          <div class="title">${book.title || book.id}</div>
          <div class="meta">${book.id} | ${book.bookFile || "no EPUB"} | ${(book.tags || []).slice(0, 3).join(", ")}</div>
        </div>
        <div class="badges">${badge(book)}</div>
      </article>
    `
    )
    .join("");
}

function matchFor(id) {
  return (state.report.matches || []).find((item) => item.id === id);
}

function renderDetails() {
  const book = state.books.find((item) => item.id === state.selectedId) || state.books[0];
  if (!book) return;
  state.selectedId = book.id;
  const match = matchFor(book.id) || {};
  const candidates = [...(match.cover?.candidates || []), ...(match.book?.candidates || [])]
    .slice(0, 8)
    .map((item) => `<div class="candidate"><span>${item.method}: ${item.file}</span><strong>${item.score}</strong></div>`)
    .join("");

  els.details.innerHTML = `
    <img class="detail-cover" src="${book.coverPath || `/covers/${book.coverFile}`}" alt="" />
    <h2>${book.title || book.id}</h2>
    <div class="field"><span>Status</span><strong>${book.assetStatus}</strong></div>
    <div class="field"><span>Cover</span><code>${book.coverFile}</code></div>
    <div class="field"><span>EPUB</span><code>${book.bookFile}</code></div>
    <div class="field"><span>Asset size</span><strong>${formatBytes(book.assetBytes?.cover)} cover, ${formatBytes(book.assetBytes?.book)} book</strong></div>
    <div class="field"><span>Cover match</span><strong>${book.assetMatch?.cover?.method || "n/a"} (${book.assetMatch?.cover?.score || 0})</strong></div>
    <div class="field"><span>Book match</span><strong>${book.assetMatch?.book?.method || "n/a"} (${book.assetMatch?.book?.score || 0})</strong></div>
    <div class="field"><span>Description</span><p>${book.description || ""}</p></div>
    <h2>Candidate Scores</h2>
    ${candidates || `<p>No candidate matches.</p>`}
  `;
}

function renderLists() {
  els.missing.innerHTML = (state.report.missing || [])
    .map((item) => `<div class="mini-item"><strong>${item.id}</strong><br />Expected ${item.expectedBook}</div>`)
    .join("");

  els.extra.innerHTML = ((state.report.extraAssets || {}).books || [])
    .map((name) => `<div class="mini-item">${name}</div>`)
    .join("");
}

function render() {
  renderMetrics();
  renderWeights();
  renderList();
  renderDetails();
  renderLists();
}

function currentWeights() {
  return Object.fromEntries(
    [...document.querySelectorAll("[data-weight]")].map((input) => [input.dataset.weight, Number(input.value)])
  );
}

async function load() {
  const data = await api("/api/data");
  state.books = data.books;
  state.report = data.report;
  state.config = data.config;
  state.selectedId = state.books[0]?.id || "";
  render();
}

async function rerun() {
  els.rerun.disabled = true;
  els.log.textContent = "Running enrichment...";
  try {
    const data = await api("/api/run", {
      method: "POST",
      body: JSON.stringify({
        weights: currentWeights(),
        useCurrentInput: els.useCurrentInput.checked,
      }),
    });
    state.books = data.books;
    state.report = data.report;
    state.config = data.config;
    els.log.textContent = data.stdout || "Done.";
    render();
  } catch (error) {
    els.log.textContent = error.message;
  } finally {
    els.rerun.disabled = false;
  }
}

async function saveOrder() {
  els.saveOrder.disabled = true;
  try {
    await api("/api/reorder", {
      method: "POST",
      body: JSON.stringify({ order: state.books.map((book) => book.id) }),
    });
    els.log.textContent = `Saved order for ${state.books.length} books.`;
  } catch (error) {
    els.log.textContent = error.message;
  } finally {
    els.saveOrder.disabled = false;
  }
}

els.search.addEventListener("input", (event) => {
  state.query = event.target.value;
  renderList();
});

els.tabs.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  state.filter = button.dataset.filter;
  document.querySelectorAll(".tabs button").forEach((item) => item.classList.toggle("active", item === button));
  renderList();
});

els.weights.addEventListener("input", (event) => {
  const input = event.target.closest("[data-weight]");
  if (!input) return;
  document.querySelector(`#value-${input.dataset.weight}`).textContent = input.value;
});

els.list.addEventListener("click", (event) => {
  const row = event.target.closest(".book-row");
  if (!row) return;
  state.selectedId = row.dataset.id;
  renderList();
  renderDetails();
});

els.list.addEventListener("dragstart", (event) => {
  const row = event.target.closest(".book-row");
  if (!row) return;
  state.draggingId = row.dataset.id;
  row.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
});

els.list.addEventListener("dragend", () => {
  state.draggingId = "";
  renderList();
});

els.list.addEventListener("dragover", (event) => {
  event.preventDefault();
  const row = event.target.closest(".book-row");
  if (!row || !state.draggingId || row.dataset.id === state.draggingId) return;
  const from = state.books.findIndex((book) => book.id === state.draggingId);
  const to = state.books.findIndex((book) => book.id === row.dataset.id);
  const [moved] = state.books.splice(from, 1);
  state.books.splice(to, 0, moved);
  renderList();
});

els.rerun.addEventListener("click", rerun);
els.saveOrder.addEventListener("click", saveOrder);

load().catch((error) => {
  els.subtitle.textContent = error.message;
});
