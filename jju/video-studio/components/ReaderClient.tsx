"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type Book = {
  id: string;
  title?: string;
  file?: string;
  chapters?: Chapter[];
  error?: string;
};

type Chapter = {
  id: string;
  title: string;
  html: string;
};

type Preferences = {
  readerTheme?: "dark" | "paper" | "light";
  readerSize?: "small" | "medium" | "large";
  readerWidth?: "focused" | "wide";
  saveProgress?: boolean;
};

const PREFS_KEY = "jju.preferences";
const PROGRESS_KEY = "jju.readerProgress";
const READ_KEY = "jju.readBooks";

function getBookParam() {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("book") || "";
}

function readPrefs(): Preferences {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
  } catch {
    return {};
  }
}

function readerStyle(preferences: Preferences) {
  const theme = preferences.readerTheme || "dark";
  const size = preferences.readerSize || "medium";
  const width = preferences.readerWidth || "focused";
  const colors = {
    dark: { bg: "#151515", text: "#f5f1e8", heading: "#fff", link: "#d6b25e" },
    paper: { bg: "#f4ead9", text: "#251d14", heading: "#140f09", link: "#8a5d13" },
    light: { bg: "#fbfaf6", text: "#1d1d1d", heading: "#050505", link: "#7b540f" },
  }[theme];
  const fontSize = { small: 16, medium: 18, large: 21 }[size];
  const maxWidth = width === "wide" ? "980px" : "740px";

  return `
    html, body { margin: 0; background: ${colors.bg}; color: ${colors.text}; }
    body { padding: 34px; font-family: Georgia, serif; font-size: ${fontSize}px; line-height: 1.72; }
    main, body > * { max-width: ${maxWidth}; margin-left: auto; margin-right: auto; }
    * { box-sizing: border-box; }
    h1, h2, h3 { color: ${colors.heading}; line-height: 1.15; }
    a { color: ${colors.link}; }
    img { max-width: 100%; height: auto; display: block; margin: 18px auto; }
    p { overflow-wrap: break-word; }
  `;
}

export default function ReaderClient() {
  const viewerRef = useRef<HTMLIFrameElement | null>(null);
  const [bookId, setBookId] = useState("");
  const [title, setTitle] = useState("Loading book...");
  const [status, setStatus] = useState("Preparing the archive...");
  const [error, setError] = useState("");
  const [bookUrl, setBookUrl] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [preferences, setPreferences] = useState<Preferences>(() => typeof window === "undefined" ? {} : readPrefs());

  async function load() {
    try {
      setError("");
      const id = getBookParam();
      if (!id) {
        setTitle("No book selected");
        setStatus("Open a book from the library.");
        return;
      }
      setBookId(id);

      const item: Book = await fetch(`/api/book/${encodeURIComponent(id)}`).then(async r => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Book did not load.");
        return data;
      });

      if (!item.chapters?.length) throw new Error(`No readable chapters found for "${id}".`);

      const file = item.file || `${item.id}.epub`;
      const url = `/books/${file}`;
      setBookUrl(url);
      setTitle(item.title || item.id);
      setChapters(item.chapters);
      const progress = readPrefs().saveProgress === false ? 0 : Number(JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}")?.[item.id] || 0);
      setChapterIndex(Math.min(Math.max(0, progress), item.chapters.length - 1));
      setStatus("Reading");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Book did not load.");
      setStatus("Error");
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void load();
    }, 0);

    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    function handlePreferences() {
      setPreferences(readPrefs());
    }

    window.addEventListener("jju-preferences", handlePreferences);
    window.addEventListener("storage", handlePreferences);
    return () => {
      window.removeEventListener("jju-preferences", handlePreferences);
      window.removeEventListener("storage", handlePreferences);
    };
  }, []);

  useEffect(() => {
    if (!bookId || !chapters.length || preferences.saveProgress === false) return;

    try {
      const progress = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
      progress[bookId] = chapterIndex;
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));

      if (chapterIndex === chapters.length - 1) {
        const read = new Set<string>(JSON.parse(localStorage.getItem(READ_KEY) || "[]"));
        read.add(bookId);
        localStorage.setItem(READ_KEY, JSON.stringify([...read].sort()));
      }
    } catch {
      return;
    }
  }, [bookId, chapterIndex, chapters.length, preferences.saveProgress]);

  const chapter = chapters[chapterIndex];
  const srcDoc = chapter
    ? `<!doctype html>
      <html>
        <head>
          <base target="_blank" />
          <style>${readerStyle(preferences)}</style>
        </head>
        <body>${chapter.html}</body>
      </html>`
    : "";

  function prevChapter() {
    setChapterIndex(index => Math.max(0, index - 1));
  }

  function nextChapter() {
    setChapterIndex(index => Math.min(chapters.length - 1, index + 1));
  }

  return (
    <main className="page">
      <section className="readerTopbar">
        <Link className="btn secondary" href="/library">Library</Link>
        <div style={{ textAlign: "center", minWidth: 0 }}>
          <h1 style={{ margin: 0, color: "white", fontSize: "clamp(20px,3vw,32px)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h1>
          <p style={{ margin: "5px 0 0", color: "#aaa", fontSize: 13 }}>
            {status}{chapter ? ` - ${chapterIndex + 1} of ${chapters.length}` : ""}
          </p>
          {bookUrl && <a style={{ color: "#d6b25e", fontSize: 12 }} href={bookUrl} target="_blank">Open EPUB directly</a>}
        </div>
        <Link className="btn primary" href="/settings">Settings</Link>
      </section>

      <section className="readerShell">
        <button className="pageBtn prevBtn" onClick={prevChapter} disabled={chapterIndex === 0}>‹</button>

        <div style={{ position: "relative", minWidth: 0 }}>
          <iframe ref={viewerRef} className="viewer" srcDoc={srcDoc} title={chapter?.title || title}></iframe>

          {error && (
            <div className="card" style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", textAlign: "center" }}>
              <h2>Book didn’t load.</h2>
              <p>{error}</p>
              <br />
              <div className="buttonRow">
                <button className="btn primary" onClick={load}>Try Again</button>
                <Link className="btn secondary" href="/library">Back To Library</Link>
                {bookUrl && <a className="btn secondary" href={bookUrl} target="_blank">Open EPUB Directly</a>}
              </div>
            </div>
          )}
        </div>

        <button className="pageBtn nextBtn" onClick={nextChapter} disabled={!chapters.length || chapterIndex === chapters.length - 1}>›</button>
      </section>
    </main>
  );
}
