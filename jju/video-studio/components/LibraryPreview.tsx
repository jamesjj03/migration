"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Book = {
  id: string;
  title?: string;
  coverFile?: string;
  cover?: string;
  tags?: string[];
  series?: string;
  gold?: boolean;
  status?: string;
};

const START = [
  { id: "science", displayTitle: "Science 101", why: "A clean entry point for how humans figured things out." },
  { id: "humans", displayTitle: "humanity.exe", why: "A doorway into people, systems, and the operating code underneath us." },
  { id: "caesar", displayTitle: "Caesar", why: "Power, ambition, collapse, and one of history’s most useful warnings." },
  { id: "bible", displayTitle: "What the Bible Actually Says", why: "A direct route into Scripture and the roots of Western imagination." },
  { id: "edison", displayTitle: "Edison", why: "Invention, myth, business, genius, and the machine age waking up." },
];

function coverFor(book: Book | undefined, fallbackId: string) {
  if (book?.cover) return book.cover;
  if (book?.coverFile) return `/covers/${book.coverFile}`;
  return `/covers/${book?.id || fallbackId}.jpg`;
}

export default function LibraryPreview() {
  const [books, setBooks] = useState<Book[]>([]);

  useEffect(() => {
    fetch("/books.json")
      .then(r => r.json())
      .then(data => setBooks(Array.isArray(data) ? data : data.books || []))
      .catch(() => setBooks([]));
  }, []);

  return (
    <section>
      <div className="hero" style={{ paddingTop: 20 }}>
        <h1 style={{ fontSize: "clamp(34px,5vw,58px)" }}>Start Here</h1>
        <div className="heroCopy">
          <p>New here? These five give you the shape of the whole thing: science, humanity, power, religion, and invention.</p>
        </div>
      </div>

      <div className="bookGrid">
        {START.map(item => {
          const book = books.find(b => b.id === item.id);
          return (
            <article className="bookCard" key={item.id}>
              <Link href={`/reader?book=${item.id}`}>
                <img className="cover" src={coverFor(book, item.id)} alt={item.displayTitle} />
                <div className="bookInfo">
                  <h3 className="bookTitle">{item.displayTitle}</h3>
                  <p style={{ color: "#c9c1b0", fontSize: 13, lineHeight: 1.35, margin: 0 }}>{item.why}</p>
                </div>
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}

