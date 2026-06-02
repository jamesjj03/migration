import { readdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";

type BookRecord = Record<string, unknown>;

export async function POST() {
  try {
    const booksPath = path.join(process.cwd(), "public", "books.json");
    const booksDir = path.join(process.cwd(), "public", "books");
    const data = JSON.parse(await readFile(booksPath, "utf8"));
    const books = (Array.isArray(data) ? data : data.books || []) as BookRecord[];
    const files = new Set((await readdir(booksDir)).filter(file => file.toLowerCase().endsWith(".epub")).map(file => file.toLowerCase()));

    let comingSoon = 0;
    let ready = 0;

    const updated = books.map(book => {
      const id = String(book.id || "").trim().toLowerCase();
      const bookFile = String(book.bookFile || `${id}.epub`).toLowerCase();
      const status = String(book.status || "ready").trim().toLowerCase();
      if (!files.has(bookFile) && !["hidden", "unavailable"].includes(status)) {
        comingSoon += 1;
        return { ...book, status: "coming-soon" };
      }
      if (files.has(bookFile) && status === "coming-soon") {
        ready += 1;
        return { ...book, status: "ready" };
      }
      return book;
    });

    await writeFile(booksPath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    return NextResponse.json({ books: updated, comingSoon, ready });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update availability." },
      { status: 500 },
    );
  }
}
