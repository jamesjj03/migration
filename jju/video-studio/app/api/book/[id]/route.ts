import { inflateRawSync } from "zlib";
import { readFile } from "fs/promises";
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

function findEndOfCentralDirectory(buffer: Buffer) {
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }

  throw new Error("Invalid EPUB zip.");
}

function readZipEntries(buffer: Buffer) {
  const eocd = findEndOfCentralDirectory(buffer);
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
  if (buffer.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error(`Invalid zip entry: ${entry.name}`);
  }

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

function extractBody(html: string) {
  return html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || html;
}

function stripScripts(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+=["'][\s\S]*?["']/gi, "");
}

async function readPublicBook(file: string, requestUrl: string) {
  const epubPath = path.join(process.cwd(), "public", "books", file);

  try {
    return await readFile(epubPath);
  } catch (error) {
    const response = await fetch(new URL(`/books/${encodeURIComponent(file)}`, requestUrl));
    if (!response.ok) {
      throw error;
    }

    return Buffer.from(await response.arrayBuffer());
  }
}

async function loadBook(id: string, requestUrl: string) {
  const booksPath = path.join(process.cwd(), "public", "books.json");
  const rawBooks = JSON.parse(await readFile(booksPath, "utf8"));
  const books: BookRecord[] = Array.isArray(rawBooks) ? rawBooks : rawBooks.books || [];
  const item = books.find(book => String(book.id).toLowerCase() === id.toLowerCase());

  if (!item) throw new Error(`No book found for "${id}".`);

  const file = item.bookFile || item.epub || item.file || `${item.id}.epub`;
  const buffer = await readPublicBook(file, requestUrl);
  const entries = readZipEntries(buffer);
  const container = textEntry(buffer, entries, "META-INF/container.xml");
  const opfPath = attr(container, "full-path");
  const opf = textEntry(buffer, entries, opfPath);
  const opfBase = dirname(opfPath);
  const manifest = new Map<string, string>();

  for (const match of opf.matchAll(/<item\b[^>]*>/gi)) {
    const itemTag = match[0];
    const itemId = attr(itemTag, "id");
    const href = attr(itemTag, "href");
    if (itemId && href) manifest.set(itemId, absolutize(opfBase, href));
  }

  const chapters = [...opf.matchAll(/<itemref\b[^>]*>/gi)]
    .map(match => manifest.get(attr(match[0], "idref")))
    .filter((href): href is string => Boolean(href))
    .filter(href => /\.(xhtml|html?)$/i.test(href))
    .map((href, index) => {
      const html = textEntry(buffer, entries, href);
      return {
        id: href,
        title: `Chapter ${index + 1}`,
        html: stripScripts(extractBody(html)),
      };
    });

  return {
    id: item.id,
    title: item.title || item.id,
    file,
    chapters,
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const book = await loadBook(id, request.url);
    return NextResponse.json(book);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Book did not load." },
      { status: 404 },
    );
  }
}
