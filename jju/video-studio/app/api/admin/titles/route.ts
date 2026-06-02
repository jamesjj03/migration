import { inflateRawSync } from "zlib";
import { readFile, writeFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";

type BookRecord = {
  id: string;
  title?: string;
  bookFile?: string;
  epub?: string;
  file?: string;
};

type ZipEntry = {
  name: string;
  compression: number;
  compressedSize: number;
  localHeaderOffset: number;
};

function findEnd(buffer: Buffer) {
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error("Invalid EPUB zip.");
}

function zipEntries(buffer: Buffer) {
  const eocd = findEnd(buffer);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();
  let offset = centralOffset;

  for (let i = 0; i < entryCount; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const compression = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    entries.set(name, { name, compression, compressedSize, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

function readEntry(buffer: Buffer, entry: ZipEntry) {
  const offset = entry.localHeaderOffset;
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLength + extraLength;
  const compressed = buffer.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compression === 0) return compressed;
  if (entry.compression === 8) return inflateRawSync(compressed);
  throw new Error(`Unsupported compression in ${entry.name}.`);
}

function textEntry(buffer: Buffer, entries: Map<string, ZipEntry>, name: string) {
  const entry = entries.get(name);
  if (!entry) throw new Error(`Missing EPUB entry: ${name}`);
  return readEntry(buffer, entry).toString("utf8");
}

function attr(source: string, name: string) {
  return source.match(new RegExp(`${name}=["']([^"']+)["']`, "i"))?.[1] || "";
}

function dirname(filePath: string) {
  const dir = filePath.split("/").slice(0, -1).join("/");
  return dir ? `${dir}/` : "";
}

function absolutize(base: string, href: string) {
  const parts = `${base}${href}`.split("/");
  const resolved: string[] = [];

  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") resolved.pop();
    else resolved.push(part);
  }

  return resolved.join("/");
}

function decodeEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function cleanText(value: string) {
  return decodeEntities(value)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bestTitleFromHtml(html: string) {
  const candidates = [
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1],
    html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1],
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1],
  ].map(item => cleanText(item || "")).filter(Boolean);

  return candidates[0] || "";
}

function looksLikeContents(title: string) {
  return /^(contents|table of contents|dedication|chapter\s+\w+)/i.test(title);
}

async function extractTitle(book: BookRecord) {
  const file = book.bookFile || book.epub || book.file || `${book.id}.epub`;
  const epubPath = path.join(process.cwd(), "public", "books", file);
  const buffer = await readFile(epubPath);
  const entries = zipEntries(buffer);
  const container = textEntry(buffer, entries, "META-INF/container.xml");
  const opfPath = attr(container, "full-path");
  const opf = textEntry(buffer, entries, opfPath);
  const opfBase = dirname(opfPath);
  const metadataTitle = cleanText(opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1] || "");
  const manifest = new Map<string, string>();

  for (const match of opf.matchAll(/<item\b[^>]*>/gi)) {
    const itemId = attr(match[0], "id");
    const href = attr(match[0], "href");
    if (itemId && href) manifest.set(itemId, absolutize(opfBase, href));
  }

  const titlePage = [...opf.matchAll(/<itemref\b[^>]*>/gi)]
    .map(match => manifest.get(attr(match[0], "idref")))
    .filter((href): href is string => Boolean(href))
    .find(href => /\.(xhtml|html?)$/i.test(href) && !/contents|toc|dedication/i.test(href));

  const titleFromPage = titlePage ? bestTitleFromHtml(textEntry(buffer, entries, titlePage)) : "";
  const title = titleFromPage && !looksLikeContents(titleFromPage) ? titleFromPage : metadataTitle;

  return title || metadataTitle || book.title || book.id;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const shouldUpdate = Boolean(body.update);
    const ids = Array.isArray(body.ids) ? new Set(body.ids.map((id: unknown) => String(id).toLowerCase())) : null;
    const booksPath = path.join(process.cwd(), "public", "books.json");
    const books: BookRecord[] = JSON.parse(await readFile(booksPath, "utf8"));
    const targets = ids ? books.filter(book => ids.has(String(book.id).toLowerCase())) : books;
    const results = [];

    for (const book of targets) {
      try {
        const title = await extractTitle(book);
        const oldTitle = book.title || book.id;
        const changed = title.trim() !== oldTitle.trim();
        if (shouldUpdate && changed) book.title = title;
        results.push({ id: book.id, oldTitle, title, changed });
      } catch (error) {
        results.push({
          id: book.id,
          oldTitle: book.title || book.id,
          title: book.title || book.id,
          changed: false,
          error: error instanceof Error ? error.message : "Could not read EPUB.",
        });
      }
    }

    if (shouldUpdate) {
      await writeFile(booksPath, `${JSON.stringify(books, null, 2)}\n`, "utf8");
    }

    return NextResponse.json({
      changed: results.filter(result => result.changed).length,
      updated: shouldUpdate ? results.filter(result => result.changed).length : 0,
      results,
      books: shouldUpdate ? books : undefined,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Title scan failed." },
      { status: 500 },
    );
  }
}
