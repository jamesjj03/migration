"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Book = {
  id: string;
  title?: string;
  coverFile?: string;
  tags?: string[];
  status?: string;
};

type PathBook = {
  id: string;
  order: number;
};

type CurriculumItem = {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  books: PathBook[];
  deleted?: boolean;
  seriesPath?: boolean;
};

type CurriculumData = {
  paths?: CurriculumItem[];
  tagPaths?: CurriculumItem[];
};

const PATH_GROUPS = [
  {
    id: "all",
    title: "All",
    description: "Every usable path.",
    match: () => true,
  },
  {
    id: "start",
    title: "Start Here",
    description: "Core routes and first passes.",
    match: (item: CurriculumItem) => /start|core|101|curriculum|foundation/i.test(`${item.id} ${item.title}`),
  },
  {
    id: "power",
    title: "Power & Control",
    description: "States, propaganda, empire, intelligence, war.",
    match: (item: CurriculumItem) => /power|control|propaganda|empire|war|state|government|cia|fbi|intelligence|dictator|authoritarian|colonial/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "belief",
    title: "Belief & Meaning",
    description: "Religion, philosophy, myth, spirituality.",
    match: (item: CurriculumItem) => /religion|belief|god|bible|quran|mormon|buddh|christ|islam|spiritual|myth|philosophy|ethics|meaning/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "mind",
    title: "Mind & Behavior",
    description: "Psychology, addiction, attention, persuasion.",
    match: (item: CurriculumItem) => /mind|psych|behavior|addiction|dopamine|brain|attention|condition|cult|self|human/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "systems",
    title: "Money & Systems",
    description: "Capitalism, corporations, economics, institutions.",
    match: (item: CurriculumItem) => /money|econom|business|capital|corporate|consumer|market|work|campus|credit|system/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "science",
    title: "Science & Reality",
    description: "Science, medicine, physics, biology, technology.",
    match: (item: CurriculumItem) => /science|biology|medicine|physics|quantum|chemistry|anatomy|technology|ai|space|body|disease/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "history",
    title: "History Arcs",
    description: "Civilizations, revolutions, nations, time periods.",
    match: (item: CurriculumItem) => /history|ancient|rome|greece|america|revolution|century|medieval|renaissance|civilization|cold war|world war/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "people",
    title: "People",
    description: "Biographies and human-centered paths.",
    match: (item: CurriculumItem) => /biograph|president|thinker|artist|founder|leader|philosopher|commander|chief|people/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
  {
    id: "culture",
    title: "Culture & Modern Life",
    description: "Media, food, art, digital life, everyday weirdness.",
    match: (item: CurriculumItem) => /culture|media|music|art|food|digital|internet|platform|modern|cartoon|television|games|life/i.test(`${item.title} ${item.description} ${(item.tags || []).join(" ")}`),
  },
];

export default function PathsClient() {
  const [books, setBooks] = useState<Book[]>([]);
  const [curriculum, setCurriculum] = useState<CurriculumData>({});
  const [activeId, setActiveId] = useState("");
  const [query, setQuery] = useState("");
  const [groupId, setGroupId] = useState("start");
  const [availability, setAvailability] = useState("Ready");

  useEffect(() => {
    fetch("/books.json")
      .then(response => response.json())
      .then(data => setBooks(Array.isArray(data) ? data : data.books || []))
      .catch(() => setBooks([]));

    fetch("/paths.json")
      .then(response => response.json())
      .then(data => {
        setCurriculum(data || {});
        const first = data?.paths?.[0] || data?.tagPaths?.[0];
        setActiveId(first?.id || "");
      })
      .catch(() => setCurriculum({}));
  }, []);

  const bookMap = useMemo(() => new Map(books.map(book => [book.id, book])), [books]);
  const paths = useMemo(() => [...(curriculum.paths || []), ...(curriculum.tagPaths || [])].filter(item => !item.deleted), [curriculum]);
  const readyIds = useMemo(() => new Set(books.filter(book => !["unavailable", "coming-soon", "hidden"].includes(book.status || "ready")).map(book => book.id)), [books]);
  const soonIds = useMemo(() => new Set(books.filter(book => book.status === "coming-soon").map(book => book.id)), [books]);
  const unavailableIds = useMemo(() => new Set(books.filter(book => book.status === "unavailable").map(book => book.id)), [books]);

  const counts = useMemo(() => new Map(PATH_GROUPS.map(group => [group.id, paths.filter(group.match).length])), [paths]);
  const activeGroup = PATH_GROUPS.find(group => group.id === groupId) || PATH_GROUPS[0];

  const visible = useMemo(() => {
    const q = query.toLowerCase().trim();
    return paths.filter(item => {
      const ids = item.books.map(book => book.id);
      const bookTitles = item.books.map(pathBook => bookMap.get(pathBook.id)?.title || pathBook.id);
      if (!activeGroup.match(item)) return false;
      if (availability === "Ready" && !ids.some(id => readyIds.has(id))) return false;
      if (availability === "Coming Soon" && !ids.some(id => soonIds.has(id))) return false;
      if (availability === "Unavailable" && !ids.some(id => unavailableIds.has(id))) return false;
      if (q && ![item.title, item.description, ...(item.tags || []), ...bookTitles].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeGroup, availability, bookMap, paths, query, readyIds, soonIds, unavailableIds]);

  const active = visible.find(item => item.id === activeId) || visible[0];
  const activeBooks = (active?.books || []).filter(pathBook => {
    if (availability === "Ready") return readyIds.has(pathBook.id);
    if (availability === "Coming Soon") return soonIds.has(pathBook.id);
    if (availability === "Unavailable") return unavailableIds.has(pathBook.id);
    return true;
  });

  return (
    <main className="page pathsPage">
      <section className="pathsHero">
        <p className="kicker">JJU Paths</p>
        <h1>Find a route.</h1>
        <p>Pick a curriculum lane first, then choose a path. No giant endless list.</p>
      </section>

      <section className="pathGroupGrid" aria-label="Path categories">
        {PATH_GROUPS.map(group => (
          <button className={group.id === groupId ? "active pathGroupCard" : "pathGroupCard"} key={group.id} onClick={() => { setGroupId(group.id); setActiveId(""); }}>
            <span>{group.title}</span>
            <strong>{counts.get(group.id) || 0}</strong>
            <small>{group.description}</small>
          </button>
        ))}
      </section>

      <section className="pathsToolbar">
        <label>
          <span>Search this lane</span>
          <input className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Empire, psychology, Jesus, tech..." />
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
      </section>

      <section className="pathBrowser">
        <aside className="pathCompactGrid">
          {visible.map(item => (
            <button className={item.id === active?.id ? "active" : ""} key={item.id} onClick={() => setActiveId(item.id)}>
              <strong>{item.title}</strong>
              <span>{item.books.length} books</span>
            </button>
          ))}
        </aside>

        {active && (
          <section className={`pathDetailPanel ${active.seriesPath ? "seriesDetailPanel" : ""}`}>
            <div className="pathDetailHeader">
              <p className="kicker">{active.seriesPath ? "Series path" : `${activeBooks.length} books`}</p>
              <h2>{active.title}</h2>
              {active.description && <p>{active.description}</p>}
            </div>

            {active.seriesPath && (
              <div className="seriesRibbon">
                {activeBooks.slice(0, 12).map((pathBook, index) => {
                  const book = bookMap.get(pathBook.id);
                  return (
                    <Link href={`/reader?book=${pathBook.id}`} className="seriesRibbonBook" key={`${active.id}-ribbon-${pathBook.id}-${index}`}>
                      <span>{index + 1}</span>
                      <img src={`/covers/${book?.coverFile || `${pathBook.id}.jpg`}`} alt="" />
                    </Link>
                  );
                })}
              </div>
            )}

            <div className="pathDetailBooks">
              {activeBooks.map((pathBook, index) => {
                const book = bookMap.get(pathBook.id);
                const status = book?.status || "ready";
                return (
                  <Link href={["coming-soon", "unavailable"].includes(status) ? "#" : `/reader?book=${pathBook.id}`} className={`pathDetailBook ${status === "coming-soon" ? "comingSoonBook" : ""}`} key={`${active.id}-${pathBook.id}-${index}`}>
                    <span className="pathBookNumber">{index + 1}</span>
                    <img src={`/covers/${book?.coverFile || `${pathBook.id}.jpg`}`} alt="" />
                    <span>
                      <strong>{book?.title || pathBook.id}</strong>
                      <small>{status === "coming-soon" ? "Coming soon" : book?.tags?.slice(0, 4).join(" / ") || "Open reader"}</small>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
