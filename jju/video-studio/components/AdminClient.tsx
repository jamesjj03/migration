"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PRIMARY_CATEGORIES, TAG_TO_PRIMARY } from "@/lib/taxonomy";

type Book = {
  id: string;
  title: string;
  series?: string;
  tags: string[];
  description?: string;
  gold?: boolean;
  goldCandidate?: boolean;
  status?: string;
  coverFile?: string;
  bookFile?: string;
};

type TitleResult = {
  id: string;
  oldTitle: string;
  title: string;
  changed: boolean;
  error?: string;
};

type PathBook = {
  id: string;
  order: number;
  note: string;
};

type ReadingPath = {
  id: string;
  title: string;
  kind?: string;
  type: "series" | "degree" | "path" | "tagPath" | "survey" | "deep-dive" | "biographical" | "chronological" | "thematic";
  level: "starter" | "intermediate" | "advanced";
  description: string;
  tags?: string[];
  bookCount?: number;
  books: PathBook[];
  deleted?: boolean;
};

type PathsFile = {
  generated: string;
  generatedAt?: string;
  counts?: Record<string, unknown>;
  series: ReadingPath[];
  paths: ReadingPath[];
  tagPaths?: ReadingPath[];
  recommendedReading?: ReadingPath[];
};

function normalize(book: Partial<Book>): Book {
  return {
    ...book,
    id: String(book.id || "").trim().toLowerCase(),
    title: String(book.title || book.id || "Untitled").trim(),
    series: String(book.series || "").trim(),
    tags: Array.isArray(book.tags) ? [...new Set(book.tags)].sort() : [],
    description: String(book.description || "").trim(),
    gold: Boolean(book.gold),
    goldCandidate: Boolean(book.goldCandidate),
    status: String(book.status || "ready").trim().toLowerCase(),
    coverFile: book.coverFile,
    bookFile: book.bookFile,
  };
}

function normalizePath(item: Partial<ReadingPath>, fallbackType: ReadingPath["type"] = "thematic"): ReadingPath {
  const title = String(item.title || item.id || "Untitled path").trim();
  const type = item.type || fallbackType;
  return {
    id: String(item.id || title.toLowerCase().replace(/[^a-z0-9]+/g, "-")).trim().toLowerCase(),
    title,
    kind: String(item.kind || type).trim(),
    type,
    level: item.level || "intermediate",
    description: String(item.description || "").trim(),
    tags: Array.isArray(item.tags) ? item.tags.map(String).filter(Boolean) : [],
    bookCount: Number(item.bookCount || item.books?.length || 0),
    books: Array.isArray(item.books) ? item.books.map((book, index) => ({
      id: String(book.id || "").trim().toLowerCase(),
      order: Number(book.order || index + 1),
      note: "",
    })).filter(book => book.id) : [],
    deleted: Boolean(item.deleted),
  };
}

function normalizePathsFile(data: Partial<PathsFile> | null | undefined): PathsFile {
  return {
    generated: String(data?.generated || data?.generatedAt || new Date().toISOString()),
    generatedAt: data?.generatedAt || data?.generated,
    counts: data?.counts,
    series: Array.isArray(data?.series) ? data.series.map(item => normalizePath(item, "series")) : [],
    paths: Array.isArray(data?.paths) ? data.paths.map(item => normalizePath(item)) : [],
    tagPaths: Array.isArray(data?.tagPaths) ? data.tagPaths.map(item => normalizePath(item, "path")) : [],
    recommendedReading: Array.isArray(data?.recommendedReading) ? data.recommendedReading.map(item => normalizePath(item, "path")) : [],
  };
}

function downloadJson(books: Book[]) {
  const blob = new Blob([JSON.stringify(books, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "books.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

function primaryFor(book: Book) {
  const found = new Set<string>();
  book.tags.forEach(tag => (TAG_TO_PRIMARY[tag] || []).forEach(category => found.add(category)));
  return [...found];
}

export default function AdminClient() {
  const [books, setBooks] = useState<Book[]>([]);
  const [pathsFile, setPathsFile] = useState<PathsFile>({ generated: "", series: [], paths: [] });
  const [query, setQuery] = useState("");
  const [pathQuery, setPathQuery] = useState("");
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerTag, setPickerTag] = useState("All");
  const [selectedId, setSelectedId] = useState("");
  const [selectedPathId, setSelectedPathId] = useState("");
  const [selectedPathIds, setSelectedPathIds] = useState<string[]>([]);
  const [bookPickerOpen, setBookPickerOpen] = useState(false);
  const [activeTag, setActiveTag] = useState("All");
  const [activeCategory, setActiveCategory] = useState("All");
  const [message, setMessage] = useState("");
  const [titleResults, setTitleResults] = useState<TitleResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pathsDirty, setPathsDirty] = useState(false);
  const [pathsSaving, setPathsSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPaths = useRef(pathsFile);

  useEffect(() => {
    latestPaths.current = pathsFile;
  }, [pathsFile]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  useEffect(() => {
    fetch("/books.json")
      .then(response => response.json())
      .then(data => {
        const arr = Array.isArray(data) ? data : data.books || [];
        const normalized = arr.map(normalize);
        setBooks(normalized);
        setSelectedId(normalized[0]?.id || "");
      })
      .catch(() => setMessage("Could not load books.json."));

    fetch("/api/admin/paths")
      .then(response => response.json())
      .then(data => {
        const normalized = normalizePathsFile(data);
        setPathsFile(normalized);
        setSelectedPathId(normalized.series[0]?.id || normalized.paths[0]?.id || "");
      })
      .catch(() => setMessage("Could not load paths.json."));
  }, []);

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    books.forEach(book => book.tags.forEach(tag => tags.add(tag)));
    PRIMARY_CATEGORIES.forEach(category => category.tags.forEach(tag => tags.add(tag)));
    return ["All", ...Array.from(tags).sort()];
  }, [books]);

  const categories = useMemo(() => ["All", ...PRIMARY_CATEGORIES.map(category => category.name)], []);

  const visible = useMemo(() => {
    const q = query.toLowerCase().trim();
    return books.filter(book => {
      const primaries = primaryFor(book);
      const haystack = [book.id, book.title, book.series, book.description, ...book.tags, ...primaries].join(" ").toLowerCase();
      if (q && !haystack.includes(q)) return false;
      if (activeCategory !== "All" && !primaries.includes(activeCategory)) return false;
      if (activeTag !== "All" && !book.tags.includes(activeTag)) return false;
      return true;
    });
  }, [activeCategory, activeTag, books, query]);

  const allPathItems = useMemo(() => [
    ...pathsFile.series,
    ...pathsFile.paths,
    ...(pathsFile.tagPaths || []),
    ...(pathsFile.recommendedReading || []),
  ], [pathsFile]);
  const visiblePaths = useMemo(() => {
    const q = pathQuery.toLowerCase().trim();
    return allPathItems.filter(item => {
      if (!q) return true;
      return [item.id, item.title, item.description].join(" ").toLowerCase().includes(q);
    });
  }, [allPathItems, pathQuery]);
  const selected = books.find(book => book.id === selectedId) || visible[0] || books[0];
  const selectedPath = allPathItems.find(item => item.id === selectedPathId) || allPathItems[0];
  const stats = {
    total: books.length,
    untitled: books.filter(book => book.title.toLowerCase() === book.id.toLowerCase()).length,
    untagged: books.filter(book => !book.tags.length).length,
    changed: dirty ? "Yes" : "No",
  };
  const pathStats = {
    series: pathsFile.series.filter(item => !item.deleted).length,
    paths: [
      ...pathsFile.paths,
      ...(pathsFile.tagPaths || []),
      ...(pathsFile.recommendedReading || []),
    ].filter(item => !item.deleted).length,
    placements: allPathItems.filter(item => !item.deleted).reduce((sum, item) => sum + item.books.length, 0),
    changed: pathsDirty ? "Yes" : "No",
  };

  const tagGroups = useMemo(() => {
    const usedTags = new Set(allTags.filter(tag => tag !== "All"));
    const groups = PRIMARY_CATEGORIES.map(category => ({
      ...category,
      tags: category.tags.filter(tag => usedTags.has(tag)),
    }));
    const grouped = new Set(groups.flatMap(group => group.tags));
    const otherTags = [...usedTags].filter(tag => !grouped.has(tag)).sort();
    return otherTags.length ? [...groups, { name: "Other", description: "Tags not assigned to a main shelf yet.", tags: otherTags }] : groups;
  }, [allTags]);

  const pickerBooks = useMemo(() => {
    const q = pickerQuery.toLowerCase().trim();
    const inPath = new Set(selectedPath?.books.map(book => book.id) || []);
    return books.filter(book => {
      const haystack = [book.id, book.title, book.series, book.description, ...book.tags].join(" ").toLowerCase();
      if (inPath.has(book.id)) return false;
      if (pickerTag !== "All" && !book.tags.includes(pickerTag)) return false;
      if (q && !haystack.includes(q)) return false;
      return book.status !== "hidden";
    });
  }, [books, pickerQuery, pickerTag, selectedPath]);

  function patchBook(id: string, patch: Partial<Book>) {
    setDirty(true);
    setBooks(current => current.map(book => book.id === id ? normalize({ ...book, ...patch }) : book));
  }

  function toggleTag(tag: string) {
    if (!selected) return;
    const exists = selected.tags.includes(tag);
    patchBook(selected.id, {
      tags: exists ? selected.tags.filter(item => item !== tag) : [...selected.tags, tag].sort(),
    });
  }

  function queuePathSave(nextPaths: PathsFile) {
    setPathsDirty(true);
    latestPaths.current = nextPaths;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      savePaths(latestPaths.current, true);
    }, 700);
  }

  function patchPath(id: string, patch: Partial<ReadingPath>) {
    setPathsFile(current => {
      const next = {
        ...current,
        series: current.series.map(item => item.id === id ? normalizePath({ ...item, ...patch }, "series") : item),
        paths: current.paths.map(item => item.id === id ? normalizePath({ ...item, ...patch }) : item),
        tagPaths: (current.tagPaths || []).map(item => item.id === id ? normalizePath({ ...item, ...patch }) : item),
        recommendedReading: (current.recommendedReading || []).map(item => item.id === id ? normalizePath({ ...item, ...patch }) : item),
      };
      queuePathSave(next);
      return next;
    });
  }

  function removePaths(ids: string[]) {
    const idSet = new Set(ids);
    if (!idSet.size) return;
    setPathsFile(current => {
      const next = {
        ...current,
        series: current.series.filter(item => !idSet.has(item.id)),
        paths: current.paths.filter(item => !idSet.has(item.id)),
        tagPaths: (current.tagPaths || []).filter(item => !idSet.has(item.id)),
        recommendedReading: (current.recommendedReading || []).filter(item => !idSet.has(item.id)),
      };
      queuePathSave(next);
      return next;
    });
    setSelectedPathIds([]);
    if (idSet.has(selectedPathId)) setSelectedPathId("");
  }

  function hidePaths(ids: string[]) {
    ids.forEach(id => patchPath(id, { deleted: true }));
    setSelectedPathIds([]);
  }

  function togglePathSelection(id: string) {
    setSelectedPathIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  function updatePathBooks(pathId: string, books: PathBook[]) {
    patchPath(pathId, { books: books.map((book, index) => ({ ...book, note: "", order: index + 1 })) });
  }

  function addPathBook(bookId: string) {
    if (!selectedPath) return;
    updatePathBooks(selectedPath.id, [...selectedPath.books, { id: bookId, order: selectedPath.books.length + 1, note: "" }]);
  }

  function removePathBook(pathId: string, index: number) {
    const item = allPathItems.find(pathItem => pathItem.id === pathId);
    if (!item) return;
    updatePathBooks(pathId, item.books.filter((_, bookIndex) => bookIndex !== index));
  }

  function movePathBook(pathId: string, index: number, offset: number) {
    const item = allPathItems.find(pathItem => pathItem.id === pathId);
    if (!item) return;
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= item.books.length) return;
    const books = [...item.books];
    [books[index], books[nextIndex]] = [books[nextIndex], books[index]];
    updatePathBooks(pathId, books);
  }

  async function saveBooks(download = false) {
    setBusy(true);
    setMessage("Saving books.json...");

    try {
      const response = await fetch("/api/admin/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ books, message: "Update JJU library metadata" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Save failed.");
      setBooks((data.books || books).map(normalize));
      setDirty(false);
      if (download) downloadJson(data.books || books);
      setMessage(data.commit ? `Saved live through GitHub: ${data.commit}` : data.note || "Saved locally.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function savePaths(nextPaths = pathsFile, quiet = false) {
    if (!quiet) setBusy(true);
    setPathsSaving(true);
    if (!quiet) setMessage("Saving paths.json...");

    try {
      const response = await fetch("/api/admin/paths", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paths: nextPaths, message: "Update JJU reading paths" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Path save failed.");
      setPathsFile(normalizePathsFile(data.paths));
      setPathsDirty(false);
      setMessage(data.commit ? `Saved paths live through GitHub: ${data.commit}` : quiet ? "Path edits saved." : data.note || "Saved paths locally.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Path save failed.");
    } finally {
      if (!quiet) setBusy(false);
      setPathsSaving(false);
    }
  }

  async function runTitleFix(oneBook = false) {
    setBusy(true);
    setMessage("Reading EPUB title pages and updating books.json...");
    setTitleResults([]);

    try {
      const response = await fetch("/api/admin/titles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ update: true, ids: oneBook && selected ? [selected.id] : undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Title scan failed.");

      setTitleResults(data.results || []);
      if (data.books) setBooks(data.books.map(normalize));
      setDirty(Boolean(data.books));
      setMessage(`Updated ${data.updated || 0} titles. Save metadata when you are ready.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Title scan failed.");
    } finally {
      setBusy(false);
    }
  }

  async function markComingSoon() {
    setBusy(true);
    setMessage("Checking EPUB files and updating coming soon books...");

    try {
      const response = await fetch("/api/admin/availability", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Availability update failed.");
      if (data.books) setBooks(data.books.map(normalize));
      setDirty(false);
      setMessage(`Marked ${data.comingSoon || 0} books as coming soon. Restored ${data.ready || 0} books to ready.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Availability update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page adminPage">
      <section className="adminHero">
        <div>
          <p className="kicker">JJU Admin</p>
          <h1>Library control room</h1>
          <p>Password protected, brighter, card-based, and ready to save metadata back to the live repo when GitHub credentials are configured.</p>
        </div>
        <div className="adminActions">
          <button className="formBtn" disabled={busy} onClick={() => runTitleFix()}>Fix Titles</button>
          <button className="formBtn" disabled={busy} onClick={markComingSoon}>Mark Coming Soon</button>
          <button className="formBtn" disabled={busy || pathsSaving} onClick={() => savePaths()}>Save Paths</button>
          <button className="formBtn" disabled={busy || !dirty} onClick={() => saveBooks(false)}>Save Live</button>
          <button className="resetBtn" disabled={busy} onClick={() => saveBooks(true)}>Save + Export</button>
        </div>
      </section>

      <section className="adminStats">
        <div><strong>{stats.total}</strong><span>Total</span></div>
        <div><strong>{stats.untitled}</strong><span>ID titles</span></div>
        <div><strong>{stats.untagged}</strong><span>Untagged</span></div>
        <div><strong>{stats.changed}</strong><span>Unsaved</span></div>
      </section>

      <section className="adminStats pathStats">
        <div><strong>{pathStats.series}</strong><span>Series</span></div>
        <div><strong>{pathStats.paths}</strong><span>Paths</span></div>
        <div><strong>{pathStats.placements}</strong><span>Book spots</span></div>
        <div><strong>{pathStats.changed}</strong><span>Paths unsaved</span></div>
      </section>

      {message && <div className="adminNotice">{message}</div>}

      {!!titleResults.length && (
        <section className="adminPanel titleResults">
          <h2>Title scan</h2>
          <div>
            {titleResults.slice(0, 60).map(result => (
              <p key={result.id} className={result.error ? "badResult" : result.changed ? "goodResult" : ""}>
                <strong>{result.id}</strong>
                {result.error ? ` - ${result.error}` : ` - ${result.oldTitle} -> ${result.title}`}
              </p>
            ))}
          </div>
        </section>
      )}

      <section className="adminPanel pathBuilderPanel">
        <div className="pathBuilderTop">
          <div>
            <p className="kicker">Path Builder</p>
            <h2>Edit reading paths</h2>
          </div>
          <div className="adminActions">
            <button className="resetBtn" disabled={!selectedPath} onClick={() => setBookPickerOpen(true)}>Add Books</button>
            <button className="resetBtn" disabled={!visiblePaths.length} onClick={() => setSelectedPathIds(visiblePaths.map(item => item.id))}>Select Visible</button>
            <button className="resetBtn" disabled={!allPathItems.length} onClick={() => setSelectedPathIds(allPathItems.filter(item => item.kind === "tagPath" || item.type === "tagPath").map(item => item.id))}>Select Tag Routes</button>
            <button className="formBtn" disabled={!selectedPathIds.length} onClick={() => hidePaths(selectedPathIds)}>Hide Selected</button>
            <button className="formBtn" disabled={!selectedPathIds.length} onClick={() => removePaths(selectedPathIds)}>Delete Selected</button>
            <button className="formBtn" disabled={busy || pathsSaving} onClick={() => savePaths()}>{pathsSaving ? "Saving..." : pathsDirty ? "Save Now" : "Saved"}</button>
          </div>
        </div>

        <div className="pathPromptGrid">
          <label>
            <span>Find a path</span>
            <input className="input" value={pathQuery} onChange={event => setPathQuery(event.target.value)} placeholder="Search path title or description..." />
          </label>
        </div>

        <div className="pathManagerGrid">
          <aside className="pathList">
            {visiblePaths.map(item => (
              <div className={item.id === selectedPath?.id ? "active pathListRow" : "pathListRow"} key={item.id}>
                <input type="checkbox" checked={selectedPathIds.includes(item.id)} onChange={() => togglePathSelection(item.id)} />
                <button onClick={() => setSelectedPathId(item.id)}>
                  <strong>{item.title}</strong>
                  <span>{item.books.length} books</span>
                </button>
              </div>
            ))}
          </aside>

          {selectedPath ? (
            <section className="pathEditor">
              <label>
                <span>Path title</span>
                <input className="input" value={selectedPath.title} onChange={event => patchPath(selectedPath.id, { title: event.target.value })} />
              </label>

              <label>
                <span>Description</span>
                <textarea value={selectedPath.description} onChange={event => patchPath(selectedPath.id, { description: event.target.value })} />
              </label>

              <div className="adminActions pathEditorActions">
                <button className="resetBtn" onClick={() => setBookPickerOpen(true)}>Add Books</button>
                <button className="formBtn" onClick={() => patchPath(selectedPath.id, { deleted: !selectedPath.deleted })}>{selectedPath.deleted ? "Make Visible" : "Hide Path"}</button>
              </div>

              <div className="pathBookRows">
                {selectedPath.books.map((pathBook, index) => {
                  const book = books.find(item => item.id === pathBook.id);
                  return (
                    <div className="pathBookRow" key={`${selectedPath.id}-${pathBook.id}-${index}`}>
                      <span>{index + 1}</span>
                      <img src={`/covers/${book?.coverFile || `${pathBook.id}.jpg`}`} alt="" />
                      <div>
                        <strong>{book?.title || pathBook.id}</strong>
                        <small>{book?.tags.slice(0, 4).join(" / ") || pathBook.id}</small>
                      </div>
                      <button onClick={() => movePathBook(selectedPath.id, index, -1)} disabled={index === 0}>Up</button>
                      <button onClick={() => movePathBook(selectedPath.id, index, 1)} disabled={index === selectedPath.books.length - 1}>Down</button>
                      <button onClick={() => removePathBook(selectedPath.id, index)}>Remove</button>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <div className="emptyPathState">No paths yet.</div>
          )}
        </div>
      </section>

      {bookPickerOpen && selectedPath && (
        <div className="bookPickerOverlay" role="dialog" aria-modal="true">
          <section className="bookPickerModal">
            <div className="bookPickerHeader">
              <div>
                <p className="kicker">Add to path</p>
                <h2>{selectedPath.title}</h2>
              </div>
              <button className="resetBtn" onClick={() => setBookPickerOpen(false)}>Close</button>
            </div>
            <div className="bookPickerTools">
              <label>
                <span>Search books</span>
                <input className="input" value={pickerQuery} onChange={event => setPickerQuery(event.target.value)} placeholder="Title, tag, description..." />
              </label>
              <label>
                <span>Tag</span>
                <select className="select" value={pickerTag} onChange={event => setPickerTag(event.target.value)}>
                  {allTags.map(tag => <option key={tag}>{tag}</option>)}
                </select>
              </label>
            </div>
            <div className="bookPickerGrid">
              {pickerBooks.map(book => (
                <button key={book.id} onClick={() => addPathBook(book.id)}>
                  <img src={`/covers/${book.coverFile || `${book.id}.jpg`}`} alt="" />
                  <span>
                    <strong>{book.title}</strong>
                    <small>{book.tags.slice(0, 4).join(" / ") || book.id}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      <section className="adminWorkbench">
        <label>
          <span>Find a book</span>
          <input className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search title, tag, description..." />
        </label>
        <label>
          <span>Main shelf</span>
          <select className="select" value={activeCategory} onChange={event => { setActiveCategory(event.target.value); setActiveTag("All"); }}>
            {categories.map(category => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label>
          <span>Filter tag</span>
          <select className="select" value={activeTag} onChange={event => setActiveTag(event.target.value)}>
            {allTags.map(tag => <option key={tag}>{tag}</option>)}
          </select>
        </label>
      </section>

      <section className="adminGrid">
        <aside className="adminBookCards">
          {visible.map(book => (
            <button className={book.id === selected?.id ? "active adminBookCard" : "adminBookCard"} key={book.id} onClick={() => setSelectedId(book.id)}>
              <img src={`/covers/${book.coverFile || `${book.id}.jpg`}`} alt="" />
              <span>
                <strong>{book.title}</strong>
                <small>{book.tags.slice(0, 3).join(" / ") || "No tags yet"}</small>
              </span>
            </button>
          ))}
        </aside>

        {selected && (
          <section className="adminPanel editorPanel">
            <div className="editorTop">
              <img src={`/covers/${selected.coverFile || `${selected.id}.jpg`}`} alt={selected.title} />
              <div>
                <p className="kicker">{selected.id}</p>
                <h2>{selected.title}</h2>
                <button className="resetBtn" disabled={busy} onClick={() => runTitleFix(true)}>Fix This Title</button>
              </div>
            </div>

            <label>
              <span>Title</span>
              <input className="input" value={selected.title} onChange={event => patchBook(selected.id, { title: event.target.value })} />
            </label>

            <label>
              <span>Description</span>
              <textarea value={selected.description || ""} onChange={event => patchBook(selected.id, { description: event.target.value })} />
            </label>

            <div className="twoInputs">
              <label>
                <span>Series</span>
                <input className="input" value={selected.series || ""} onChange={event => patchBook(selected.id, { series: event.target.value })} />
              </label>
              <label>
                <span>Status</span>
                <select className="select" value={selected.status || "ready"} onChange={event => patchBook(selected.id, { status: event.target.value })}>
                  <option>ready</option>
                  <option>unavailable</option>
                  <option>hidden</option>
                  <option>needs-review</option>
                </select>
              </label>
            </div>

            <div className="adminChecks">
              <label><input type="checkbox" checked={Boolean(selected.gold)} onChange={event => patchBook(selected.id, { gold: event.target.checked })} /> Gold Edition</label>
              <label><input type="checkbox" checked={Boolean(selected.goldCandidate)} onChange={event => patchBook(selected.id, { goldCandidate: event.target.checked })} /> Gold Candidate</label>
            </div>

            <div className="selectedAdminTags">
              {selected.tags.map(tag => <button key={tag} onClick={() => toggleTag(tag)}>{tag} x</button>)}
            </div>

            <div className="tagGroupGrid">
              {tagGroups.map(group => (
                <section className="tagGroupCard" key={group.name}>
                  <div>
                    <h3>{group.name}</h3>
                    <p>{group.description}</p>
                  </div>
                  <div className="adminTagBank">
                    {group.tags.map(tag => (
                      <button className={selected.tags.includes(tag) ? "active" : ""} key={tag} onClick={() => toggleTag(tag)}>{tag}</button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
