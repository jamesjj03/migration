"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PRIMARY_CATEGORIES, TAG_TO_PRIMARY } from "@/lib/taxonomy";

type Book = {
  id: string;
  title?: string;
  cover?: string;
  coverFile?: string;
  tags?: string[];
  series?: string;
  gold?: boolean;
  goldCandidate?: boolean;
  status?: string;
  description?: string;
  seriesPath?: boolean;
  similar?: string[];
};

type CurriculumItem = {
  id: string;
  title: string;
  description?: string;
  books?: { id: string; order: number }[];
  deleted?: boolean;
};

type CurriculumData = {
  series?: CurriculumItem[];
  paths?: CurriculumItem[];
  tagPaths?: CurriculumItem[];
  recommendedReading?: CurriculumItem[];
};

function normalize(book: Book): Book {
  return {
    ...book,
    id: String(book.id || "").trim().toLowerCase(),
    title: String(book.title || book.id || "Untitled").trim(),
    tags: Array.isArray(book.tags) ? book.tags : [],
    series: String(book.series || "").trim(),
    status: String(book.status || "ready").trim().toLowerCase(),
    description: String(book.description || "").trim(),
    similar: Array.isArray(book.similar) ? book.similar : [],
  };
}

function coverFor(book: Book) {
  if (book.cover) return book.cover;
  if (book.coverFile) return `/covers/${book.coverFile}`;
  return `/covers/${book.id}.jpg`;
}

function primaryFor(book: Book) {
  const found = new Set<string>();
  (book.tags || []).forEach(tag => (TAG_TO_PRIMARY[tag] || []).forEach(category => found.add(category)));
  return [...found];
}

function titleCaseId(id: string) {
  return id.replace(/[-_]/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

export default function LibraryClient() {
  const [books, setBooks] = useState<Book[]>([]);
  const [curriculum, setCurriculum] = useState<CurriculumData>({});
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [tag, setTag] = useState("All");
  const [edition, setEdition] = useState("All");
  const [availability, setAvailability] = useState("Ready");
  const [sort, setSort] = useState("Featured");

  useEffect(() => {
    fetch("/books.json")
      .then(r => r.json())
      .then(data => {
        const arr = Array.isArray(data) ? data : data.books || [];
        setBooks(arr.map(normalize));
      })
      .catch(() => setBooks([]));

    fetch("/paths.json")
      .then(r => r.json())
      .then(data => setCurriculum(data || {}))
      .catch(() => setCurriculum({}));
  }, []);

  const publicBooks = useMemo(() => books.filter(book => book.status !== "hidden"), [books]);
  const readyBooks = useMemo(() => publicBooks.filter(book => book.status !== "unavailable"), [publicBooks]);
  const readableBooks = useMemo(() => publicBooks.filter(book => !["unavailable", "coming-soon"].includes(book.status || "ready")), [publicBooks]);
  const comingSoonBooks = useMemo(() => publicBooks.filter(book => book.status === "coming-soon"), [publicBooks]);
  const goldBooks = useMemo(() => readyBooks.filter(book => book.gold || book.goldCandidate), [readyBooks]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    PRIMARY_CATEGORIES.forEach(item => counts.set(item.name, 0));
    readableBooks.forEach(book => primaryFor(book).forEach(name => counts.set(name, (counts.get(name) || 0) + 1)));
    return counts;
  }, [readableBooks]);

  const visibleTags = useMemo(() => {
    const allowed = category === "All"
      ? new Set(publicBooks.flatMap(book => book.tags || []))
      : new Set(PRIMARY_CATEGORIES.find(item => item.name === category)?.tags || []);

    return ["All", ...Array.from(allowed).filter(Boolean).sort()];
  }, [category, publicBooks]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const list = publicBooks.filter(book => {
      const primaries = primaryFor(book);
      const haystack = [
        book.title,
        book.id,
        book.series,
        book.description,
        ...(book.tags || []),
        ...primaries,
      ].join(" ").toLowerCase();

      if (q && !haystack.includes(q)) return false;
      if (category !== "All" && !primaries.includes(category)) return false;
      if (tag !== "All" && !(book.tags || []).includes(tag)) return false;
      if (edition === "Gold" && !(book.gold || book.goldCandidate)) return false;
      if (edition === "Standard" && (book.gold || book.goldCandidate)) return false;
      if (availability === "Ready" && ["unavailable", "coming-soon"].includes(book.status || "ready")) return false;
      if (availability === "Coming Soon" && book.status !== "coming-soon") return false;
      if (availability === "Unavailable" && book.status !== "unavailable") return false;

      return true;
    });

    return [...list].sort((a, b) => {
      if (sort === "Title") return (a.title || a.id).localeCompare(b.title || b.id);
      if (sort === "Gold") return Number(Boolean(b.gold || b.goldCandidate)) - Number(Boolean(a.gold || a.goldCandidate));
      if (sort === "Newest") return b.id.localeCompare(a.id);
      return Number(Boolean(b.gold || b.goldCandidate)) - Number(Boolean(a.gold || a.goldCandidate))
        || (b.tags || []).length - (a.tags || []).length
        || (a.title || a.id).localeCompare(b.title || b.id);
    });
  }, [availability, category, edition, publicBooks, query, sort, tag]);

  const featuredSeries = useMemo(() => [
    ...(curriculum.series || []),
    ...(curriculum.paths || []).filter(item => (item as CurriculumItem & { seriesPath?: boolean }).seriesPath),
  ].filter(item => !item.deleted).slice(0, 8), [curriculum]);
  const featuredPaths = useMemo(() => (curriculum.paths || []).filter(item => !item.deleted).slice(0, 10), [curriculum]);
  const shelfRoutes = useMemo(() => (curriculum.tagPaths || []).filter(item => !item.deleted).slice(0, 10), [curriculum]);

  function reset() {
    setQuery("");
    setCategory("All");
    setTag("All");
    setEdition("All");
    setAvailability("Ready");
    setSort("Featured");
  }

  return (
    <main className="page libraryPage">
      <section className="libraryHero">
        <div>
          <p className="kicker">JJ University Library</p>
          <h1>Pick a shelf. Fall down the rabbit hole.</h1>
          <p className="libraryLead">Search the full JJU catalog by title, subject, era, power structure, belief system, or weird little obsession. Everything is free.</p>
        </div>

        <aside className="libraryStats" aria-label="Library stats">
          <div><strong>{readableBooks.length}</strong><span>ready books</span></div>
          <div><strong>{comingSoonBooks.length}</strong><span>coming soon</span></div>
          <div><strong>{goldBooks.length}</strong><span>gold picks</span></div>
        </aside>
      </section>

      <section className="shelfGrid" aria-label="Main library shelves">
        <button className={`shelfCard ${category === "All" ? "active" : ""}`} onClick={() => { setCategory("All"); setTag("All"); }}>
          <span>All</span>
          <strong>{readableBooks.length}</strong>
          <small>Everything in the archive</small>
        </button>

        {PRIMARY_CATEGORIES.map(item => (
          <button className={`shelfCard ${category === item.name ? "active" : ""}`} key={item.name} onClick={() => { setCategory(item.name); setTag("All"); }}>
            <span>{item.name}</span>
            <strong>{categoryCounts.get(item.name) || 0}</strong>
            <small>{item.description}</small>
          </button>
        ))}
      </section>

      {category === "All" && !query && (
        <section className="libraryCurriculumBlock">
          <div className="sectionHeading">
            <p className="kicker">Curriculum</p>
            <h2>Series and guided paths</h2>
            <Link className="inlineTextLink" href="/paths">Open all paths</Link>
          </div>

          <div className="libraryCurriculumGrid">
            <section className="seriesSpotlight">
              <div>
                <p className="kicker">Series</p>
                <h3>{featuredSeries[0]?.title || "Series"}</h3>
                <p>{featuredSeries[0]?.description || "Connected runs that belong together."}</p>
              </div>
              <div className="seriesMiniCovers">
                {(featuredSeries[0]?.books || []).slice(0, 8).map(pathBook => {
                  const book = books.find(item => item.id === pathBook.id);
                  return <img key={pathBook.id} src={coverFor(book || { id: pathBook.id })} alt="" />;
                })}
              </div>
              <Link className="formBtn curriculumLinkBtn" href="/paths">Browse Series</Link>
            </section>

            <section className="pathRailPanel">
              <p className="kicker">Paths</p>
              <div className="libraryPathList">
                {featuredPaths.map(item => (
                  <Link href="/paths" key={item.id}>
                    <strong>{item.title}</strong>
                    <span>{item.books?.length || 0} books</span>
                  </Link>
                ))}
              </div>
            </section>
          </div>

          <div className="shelfRouteRail">
            {shelfRoutes.map(item => (
              <Link href="/paths" key={item.id}>
                <strong>{item.title}</strong>
                <span>{item.books?.length || 0}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="libraryWorkbench">
        <div className="searchPanel">
          <label>
            <span>Search the stacks</span>
            <input className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Try Rome, addiction, empire, Buddhism, CIA..." />
          </label>
        </div>

        <div className="filterPanel">
          <label>
            <span>Subcategory</span>
            <select className="select" value={tag} onChange={event => setTag(event.target.value)}>
              {visibleTags.map(item => <option key={item}>{item}</option>)}
            </select>
          </label>

          <label>
            <span>Edition</span>
            <select className="select" value={edition} onChange={event => setEdition(event.target.value)}>
              <option>All</option>
              <option>Gold</option>
              <option>Standard</option>
            </select>
          </label>

          <label>
            <span>Availability</span>
            <select className="select" value={availability} onChange={event => setAvailability(event.target.value)}>
              <option>Ready</option>
              <option>Coming Soon</option>
              <option>Unavailable</option>
              <option>All</option>
            </select>
          </label>

          <label>
            <span>Sort</span>
            <select className="select" value={sort} onChange={event => setSort(event.target.value)}>
              <option>Featured</option>
              <option>Title</option>
              <option>Gold</option>
              <option>Newest</option>
            </select>
          </label>

          <button className="resetBtn" onClick={reset}>Reset</button>
        </div>
      </section>

      <div className="resultBar">
        <strong>{filtered.length}</strong>
        <span>{category === "All" ? "books showing" : `${category} books`}</span>
        {tag !== "All" && <em>{tag}</em>}
      </div>

      <section className="bookGrid upgradedGrid">
        {filtered.map(book => {
          const primaries = primaryFor(book).slice(0, 2);
          const unavailable = book.status === "unavailable" || book.status === "coming-soon";
          return (
            <article className={`bookCard upgradedBook ${unavailable ? "unavailable" : ""}`} key={book.id}>
              <div className="badges">
                {(book.gold || book.goldCandidate) && <span className="badge goldBadge">Gold</span>}
                {book.status === "coming-soon" && <span className="badge soonBadge">Coming Soon</span>}
                {unavailable && <span className="badge">Unavailable</span>}
                {primaries.map(item => <span className="badge" key={item}>{item}</span>)}
              </div>

              <Link href={unavailable ? "#" : `/reader?book=${book.id}`}>
                <img className="cover" src={coverFor(book)} alt={book.title || book.id} loading="lazy" decoding="async" />
                <div className="bookInfo">
                  <h3 className="bookTitle">{book.title || titleCaseId(book.id)}</h3>
                  {book.description && <p className="bookDescription">{book.description}</p>}
                  {book.series && <div className="bookSeries">{book.series}</div>}
                  <div className="bookTags">
                    {(book.tags || []).slice(0, 5).map(item => <span key={item}>{item}</span>)}
                  </div>
                </div>
              </Link>
            </article>
          );
        })}
      </section>
    </main>
  );
}
