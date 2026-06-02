#!/usr/bin/env node

import { access, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const args = new Set(process.argv.slice(2));
const publicDir = getArg("--public", "public");
const inputFile = getArg("--input", path.join(publicDir, "books.json"));
const outputFile = getArg("--out", path.join(publicDir, "books.enriched.json"));
const reportFile = getArg("--report", path.join(publicDir, "books.enriched.report.json"));
const configFile = getArg("--config", path.join(publicDir, "enrich-config.json"));
const overwriteInput = args.has("--write");
const strict = args.has("--strict");

const defaultConfig = {
  weights: {
    exactFile: 100,
    idFile: 92,
    idBase: 86,
    slugBase: 74,
    titleSlug: 58,
  },
};

function getArg(name, fallback) {
  const raw = process.argv.find((arg) => arg === name || arg.startsWith(`${name}=`));
  if (!raw) return fallback;
  if (raw === name) {
    const index = process.argv.indexOf(raw);
    return process.argv[index + 1] ?? fallback;
  }
  return raw.slice(name.length + 1);
}

function normalizeKey(value) {
  return String(value ?? "").trim().toLowerCase();
}

function slugify(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readAssets(dir, extensions) {
  if (!(await exists(dir))) return [];

  const names = await readdir(dir);
  const wanted = new Set(extensions.map((ext) => ext.toLowerCase()));
  const assets = [];

  for (const name of names) {
    const ext = path.extname(name).toLowerCase();
    if (!wanted.has(ext)) continue;

    const filePath = path.join(dir, name);
    const info = await stat(filePath);
    assets.push({
      name,
      base: path.basename(name, ext),
      ext,
      bytes: info.size,
      updatedAt: info.mtime.toISOString(),
    });
  }

  return assets.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function buildLookup(assets) {
  const byName = new Map();
  const byBase = new Map();
  const bySlug = new Map();

  for (const asset of assets) {
    byName.set(normalizeKey(asset.name), asset);
    byBase.set(normalizeKey(asset.base), asset);
    bySlug.set(slugify(asset.base), asset);
  }

  return { byName, byBase, bySlug };
}

function mergeConfig(config) {
  return {
    ...defaultConfig,
    ...config,
    weights: {
      ...defaultConfig.weights,
      ...(config?.weights ?? {}),
    },
  };
}

async function readConfig(filePath) {
  if (!(await exists(filePath))) return defaultConfig;
  return mergeConfig(JSON.parse(await readFile(filePath, "utf8")));
}

function candidate(label, score, asset) {
  return asset ? { label, score, asset } : null;
}

function findAsset(book, lookup, currentFile, fallbackExt, weights) {
  const current = normalizeKey(currentFile);
  const id = normalizeKey(book.id);
  const slug = slugify(book.id);
  const titleSlug = slugify(book.title);

  const candidates = [
    candidate("exact file", weights.exactFile, current ? lookup.byName.get(current) : null),
    candidate("id + extension", weights.idFile, id ? lookup.byName.get(`${id}${fallbackExt}`) : null),
    candidate("id basename", weights.idBase, id ? lookup.byBase.get(id) : null),
    candidate("slug basename", weights.slugBase, slug ? lookup.bySlug.get(slug) : null),
    candidate("title slug", weights.titleSlug, titleSlug ? lookup.bySlug.get(titleSlug) : null),
  ].filter(Boolean);

  candidates.sort((a, b) => b.score - a.score || a.asset.name.localeCompare(b.asset.name));

  return {
    asset: candidates[0]?.asset ?? null,
    method: candidates[0]?.label ?? "unmatched",
    score: candidates[0]?.score ?? 0,
    candidates: candidates.map((item) => ({
      method: item.label,
      score: item.score,
      file: item.asset.name,
    })),
  };
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

const booksDir = path.join(publicDir, "books");
const coversDir = path.join(publicDir, "covers");
const books = JSON.parse(await readFile(inputFile, "utf8"));
const config = await readConfig(configFile);
const coverAssets = await readAssets(coversDir, [".jpg", ".jpeg", ".png", ".webp"]);
const bookAssets = await readAssets(booksDir, [".epub"]);
const coverLookup = buildLookup(coverAssets);
const bookLookup = buildLookup(bookAssets);

const report = {
  generatedAt: new Date().toISOString(),
  inputFile,
  outputFile: overwriteInput ? inputFile : outputFile,
  configFile,
  weights: config.weights,
  counts: {
    books: books.length,
    covers: coverAssets.length,
    epubs: bookAssets.length,
    ready: 0,
    coverOnly: 0,
    missingCover: 0,
    missingBook: 0,
  },
  changed: [],
  missing: [],
  matches: [],
  extraAssets: {
    covers: [],
    books: [],
  },
};

const usedCovers = new Set();
const usedBooks = new Set();

const enriched = books.map((book) => {
  const coverMatch = findAsset(book, coverLookup, book.coverFile, ".jpg", config.weights);
  const epubMatch = findAsset(book, bookLookup, book.bookFile, ".epub", config.weights);
  const cover = coverMatch.asset;
  const epub = epubMatch.asset;

  if (cover) usedCovers.add(cover.name);
  if (epub) usedBooks.add(epub.name);

  const next = {
    ...book,
    slug: book.slug || slugify(book.title || book.id),
    coverFile: cover?.name ?? book.coverFile ?? `${book.id}.jpg`,
    bookFile: epub?.name ?? book.bookFile ?? `${book.id}.epub`,
    coverPath: cover ? `/covers/${cover.name}` : "",
    bookPath: epub ? `/books/${epub.name}` : "",
    hasCover: Boolean(cover),
    hasBook: Boolean(epub),
    assetStatus: cover && epub ? "ready" : cover ? "cover-only" : epub ? "book-only" : "missing-assets",
    assetBytes: {
      cover: cover?.bytes ?? 0,
      book: epub?.bytes ?? 0,
    },
    assetMatch: {
      cover: { method: coverMatch.method, score: coverMatch.score },
      book: { method: epubMatch.method, score: epubMatch.score },
    },
  };

  if (next.assetStatus === "ready") report.counts.ready += 1;
  if (next.assetStatus === "cover-only") report.counts.coverOnly += 1;
  if (!cover) report.counts.missingCover += 1;
  if (!epub) report.counts.missingBook += 1;

  if (cover && book.coverFile && cover.name !== book.coverFile) {
    report.changed.push({ id: book.id, field: "coverFile", from: book.coverFile, to: cover.name });
  }
  if (epub && book.bookFile && epub.name !== book.bookFile) {
    report.changed.push({ id: book.id, field: "bookFile", from: book.bookFile, to: epub.name });
  }
  if (!cover || !epub) {
    report.missing.push({
      id: book.id,
      title: book.title,
      missingCover: !cover,
      missingBook: !epub,
      expectedCover: book.coverFile ?? `${book.id}.jpg`,
      expectedBook: book.bookFile ?? `${book.id}.epub`,
    });
  }
  report.matches.push({
    id: book.id,
    title: book.title,
    cover: {
      selected: cover?.name ?? "",
      method: coverMatch.method,
      score: coverMatch.score,
      candidates: coverMatch.candidates,
    },
    book: {
      selected: epub?.name ?? "",
      method: epubMatch.method,
      score: epubMatch.score,
      candidates: epubMatch.candidates,
    },
  });

  next.tags = uniqueSorted(next.tags ?? []);
  next.similar = uniqueSorted(next.similar ?? []);

  return next;
});

report.extraAssets.covers = coverAssets
  .filter((asset) => !usedCovers.has(asset.name))
  .map((asset) => asset.name);
report.extraAssets.books = bookAssets
  .filter((asset) => !usedBooks.has(asset.name))
  .map((asset) => asset.name);

const finalOutputFile = overwriteInput ? inputFile : outputFile;
await mkdir(path.dirname(finalOutputFile), { recursive: true });
if (!(await exists(configFile))) {
  await writeFile(configFile, `${JSON.stringify(config, null, 2)}\n`);
}
await writeFile(finalOutputFile, `${JSON.stringify(enriched, null, 2)}\n`);
await writeFile(reportFile, `${JSON.stringify(report, null, 2)}\n`);

console.log(`Enriched ${enriched.length} books`);
console.log(`Ready: ${report.counts.ready}`);
console.log(`Cover only: ${report.counts.coverOnly}`);
console.log(`Missing covers: ${report.counts.missingCover}`);
console.log(`Missing books: ${report.counts.missingBook}`);
console.log(`Filename fixes: ${report.changed.length}`);
console.log(`Wrote ${finalOutputFile}`);
console.log(`Wrote ${reportFile}`);

if (strict && (report.counts.missingCover > 0 || report.counts.missingBook > 0)) {
  process.exitCode = 1;
}
