import express from "express";
import multer from "multer";
import fs from "fs/promises";
import path from "path";
import AdmZip from "adm-zip";
import * as cheerio from "cheerio";
import Anthropic from "@anthropic-ai/sdk";

const app = express();
const PORT = process.env.PORT || 4175;
const DATA_DIR = path.resolve("data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const OUT_DIR = path.join(DATA_DIR, "output");

await fs.mkdir(UPLOAD_DIR, { recursive: true });
await fs.mkdir(OUT_DIR, { recursive: true });

const upload = multer({ dest: UPLOAD_DIR });
app.use(express.json({ limit: "50mb" }));
app.use(express.static("public"));

function normalizeBook(raw) {
  return {
    id: String(raw.id ?? "").trim(),
    title: String(raw.title ?? raw.name ?? raw.id ?? "Untitled").trim(),
    subtitle: String(raw.subtitle ?? "").trim(),
    series: String(raw.series ?? "").trim(),
    status: String(raw.status ?? "unknown").trim(),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    coverFile: raw.coverFile ?? raw.cover ?? raw.cover_file ?? "",
    bookFile: raw.bookFile ?? raw.epub ?? raw.book_file ?? "",
    description: String(raw.description ?? "").trim()
  };
}
function inferCoverFile(book) { return book.coverFile || `${book.id}.jpg`; }
function inferBookFile(book) { return book.bookFile || `${book.id}.epub`; }
async function pathExists(p) { try { await fs.access(p); return true; } catch { return false; } }
async function listCount(dir) {
  try {
    const files = await fs.readdir(dir);
    return files.length;
  } catch {
    return 0;
  }
}
function stripText(s) {
  return String(s || "").replace(/\s+/g, " ").replace(/\u00a0/g, " ").trim();
}
async function extractEpubText(epubPath, maxChars = 30000) {
  if (!await pathExists(epubPath)) return { text: "", charsExtracted: 0, chaptersFound: 0, error: "missing epub" };
  try {
    const zip = new AdmZip(epubPath);
    const entries = zip.getEntries()
      .filter(e => !e.isDirectory && /\.(xhtml|html|htm)$/i.test(e.entryName))
      .filter(e => !/nav|toc|cover|titlepage|copyright|dedication/i.test(e.entryName));
    const chunks = [];
    for (const entry of entries) {
      const raw = entry.getData().toString("utf8");
      const $ = cheerio.load(raw);
      $("script,style,nav").remove();
      const text = stripText($("body").text() || $.root().text());
      if (text.length > 300) chunks.push(text);
      if (chunks.join("\n\n").length >= maxChars) break;
    }
    const full = chunks.join("\n\n").slice(0, maxChars);
    return { text: full, charsExtracted: full.length, chaptersFound: chunks.length, error: "" };
  } catch (err) {
    return { text: "", charsExtracted: 0, chaptersFound: 0, error: err.message };
  }
}
async function imageToBase64(imagePath) {
  if (!await pathExists(imagePath)) return null;
  const ext = path.extname(imagePath).toLowerCase();
  const mediaType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  const data = await fs.readFile(imagePath);
  return { mediaType, data: data.toString("base64"), bytes: data.length };
}
function findAssetPath(publicDir, subdir, filename) {
  return path.join(path.resolve(publicDir), subdir, filename || "__missing__");
}
function sortByScore(items) {
  return [...items].sort((a, b) => {
    const diff = (b.totalScore ?? 0) - (a.totalScore ?? 0);
    if (diff !== 0) return diff;
    return String(a.title).localeCompare(String(b.title));
  });
}

app.get("/api/asset-status", async (req, res) => {
  const publicDir = path.resolve(String(req.query.publicDir || "public"));
  const booksDir = path.join(publicDir, "books");
  const coversDir = path.join(publicDir, "covers");
  const booksJson = path.join(publicDir, "books.json");
  const featuredJson = path.join(publicDir, "featured.json");
  res.json({
    publicDir,
    hasPublic: await pathExists(publicDir),
    hasBooksDir: await pathExists(booksDir),
    hasCoversDir: await pathExists(coversDir),
    hasBooksJson: await pathExists(booksJson),
    hasFeaturedJson: await pathExists(featuredJson),
    epubCount: await listCount(booksDir),
    coverCount: await listCount(coversDir),
    hasAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY)
  });
});

app.post("/api/auto-load", async (req, res) => {
  try {
    const publicDir = path.resolve(req.body.publicDir || "public");
    const booksJson = path.join(publicDir, "books.json");
    const featuredJson = path.join(publicDir, "featured.json");
    if (!await pathExists(booksJson)) return res.status(400).json({ error: `Could not find ${booksJson}` });

    const raw = JSON.parse(await fs.readFile(booksJson, "utf8"));
    const rawBooks = Array.isArray(raw) ? raw : raw.books;
    if (!Array.isArray(rawBooks)) return res.status(400).json({ error: "books.json must be an array or { books: [] }." });

    const books = rawBooks.map(normalizeBook).filter(b => b.id);
    let order = books.map(b => b.id);

    if (await pathExists(featuredJson)) {
      const ids = JSON.parse(await fs.readFile(featuredJson, "utf8"));
      if (Array.isArray(ids)) {
        const valid = ids.map(String).filter(id => books.some(b => b.id === id));
        const seen = new Set(valid);
        const rest = books.map(b => b.id).filter(id => !seen.has(id));
        order = [...valid, ...rest];
      }
    }

    await fs.writeFile(path.join(DATA_DIR, "books.loaded.json"), JSON.stringify(books, null, 2));
    await fs.writeFile(path.join(DATA_DIR, "order.loaded.json"), JSON.stringify(order, null, 2));
    res.json({ books, order, source: booksJson, featured: await pathExists(featuredJson) ? featuredJson : "" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/load-books", upload.fields([{ name: "books", maxCount: 1 }, { name: "featured", maxCount: 1 }]), async (req, res) => {
  try {
    const booksFile = req.files?.books?.[0];
    const featuredFile = req.files?.featured?.[0];
    if (!booksFile) return res.status(400).json({ error: "Upload books.json first." });
    const raw = JSON.parse(await fs.readFile(booksFile.path, "utf8"));
    const rawBooks = Array.isArray(raw) ? raw : raw.books;
    if (!Array.isArray(rawBooks)) return res.status(400).json({ error: "books.json must be an array or { books: [] }." });
    const books = rawBooks.map(normalizeBook).filter(b => b.id);
    let order = books.map(b => b.id);
    if (featuredFile) {
      const ids = JSON.parse(await fs.readFile(featuredFile.path, "utf8"));
      if (Array.isArray(ids)) {
        const valid = ids.map(String).filter(id => books.some(b => b.id === id));
        const seen = new Set(valid);
        const rest = books.map(b => b.id).filter(id => !seen.has(id));
        order = [...valid, ...rest];
      }
    }
    await fs.writeFile(path.join(DATA_DIR, "books.loaded.json"), JSON.stringify(books, null, 2));
    await fs.writeFile(path.join(DATA_DIR, "order.loaded.json"), JSON.stringify(order, null, 2));
    res.json({ books, order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/save-featured", async (req, res) => {
  try {
    const order = Array.isArray(req.body.order) ? req.body.order.map(String) : [];
    const publicDir = path.resolve(req.body.publicDir || "public");
    const writeToPublic = Boolean(req.body.writeToPublic);
    if (!order.length) return res.status(400).json({ error: "No order supplied." });

    const out = writeToPublic ? path.join(publicDir, "featured.json") : path.join(OUT_DIR, "featured.json");
    await fs.writeFile(out, JSON.stringify(order, null, 2));
    res.json({ ok: true, path: out, count: order.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/download-featured", async (req, res) => {
  const out = path.join(OUT_DIR, "featured.json");
  if (!await pathExists(out)) return res.status(404).send("No featured.json saved yet.");
  res.download(out, "featured.json");
});

app.post("/api/claude-rank", async (req, res) => {
  try {
    const {
      publicDir = "public",
      order = [],
      limit = 5,
      sampleChars = 30000,
      model = "claude-3-5-sonnet-20241022",
      useCovers = true,
      instructions = ""
    } = req.body || {};

    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return res.status(400).json({ error: "Missing ANTHROPIC_API_KEY. Set it in the same terminal before node server.mjs." });

    const booksPath = path.join(DATA_DIR, "books.loaded.json");
    if (!await pathExists(booksPath)) return res.status(400).json({ error: "Load books.json first or click Auto-load from public/books.json." });

    const books = JSON.parse(await fs.readFile(booksPath, "utf8"));
    const byId = new Map(books.map(b => [b.id, b]));
    const ids = (order.length ? order : books.map(b => b.id)).filter(id => byId.has(id));
    const selectedIds = Number(limit) > 0 ? ids.slice(0, Number(limit)) : ids;
    const selectedBooks = selectedIds.map(id => byId.get(id));

    const anthropic = new Anthropic({ apiKey: key });
    const results = [];

    for (let index = 0; index < selectedBooks.length; index++) {
      const book = selectedBooks[index];
      console.log(`Ranking ${index + 1}/${selectedBooks.length}: ${book.id} - ${book.title}`);
      const absPublic = path.resolve(publicDir);
      const epubPath = findAssetPath(absPublic, "books", inferBookFile(book));
      const coverPath = findAssetPath(absPublic, "covers", inferCoverFile(book));

      const textData = await extractEpubText(epubPath, Number(sampleChars || 30000));
      const image = useCovers ? await imageToBase64(coverPath) : null;

      const content = [{
        type: "text",
        text:
`You are ranking James Johnson's JJ University books for a FEATURED storefront order.

This is not an abstract philosophy ranking. This is what a real reader should see first when browsing a giant free nonfiction library.

Judge:
- title/topic clickability
- cover strength
- broad reader appeal
- educational value
- how well it represents the JJ catalog
- whether it feels like a flagship
- whether it seems ready/presentable

Do NOT rewrite the book.
Do NOT invent facts.
Do NOT reward a book just because it is abstract.
Do NOT over-rank AI Takeover, Web We Live In, Agency, Imagination, or Materialism unless the evidence truly demands it.

Return ONLY valid JSON:
{
  "id": "${book.id}",
  "title": "${book.title}",
  "readerHook": number,
  "coverStrength": number,
  "flagshipFit": number,
  "educationalValue": number,
  "uniqueness": number,
  "readiness": number,
  "totalScore": number,
  "rankReason": "one tight sentence",
  "concerns": "one tight sentence or empty"
}

James's extra instructions:
${instructions || "[none]"}

Book metadata:
${JSON.stringify(book, null, 2)}

Text sample from EPUB:
${textData.text || "[NO TEXT EXTRACTED]"}`
      }];

      if (image) {
        content.push({
          type: "image",
          source: { type: "base64", media_type: image.mediaType, data: image.data }
        });
      }

      const msg = await anthropic.messages.create({
        model,
        max_tokens: 900,
        temperature: 0.15,
        messages: [{ role: "user", content }]
      });

      const rawText = msg.content?.map(part => part.type === "text" ? part.text : "").join("\n").trim() || "";
      let parsed;
      try {
        parsed = JSON.parse(rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
      } catch {
        parsed = { id: book.id, title: book.title, totalScore: 0, rankReason: "Claude returned invalid JSON.", concerns: rawText.slice(0, 500) };
      }

      parsed.textCharsSent = textData.charsExtracted;
      parsed.chaptersFound = textData.chaptersFound;
      parsed.coverSent = Boolean(image);
      parsed.coverBytes = image?.bytes || 0;
      parsed.epubError = textData.error;
      results.push(parsed);
    }

    const sorted = sortByScore(results);
    const scoredSet = new Set(sorted.map(r => r.id));
    const rest = ids.filter(id => !scoredSet.has(id));
    const newOrder = [...sorted.map(r => r.id), ...rest];

    await fs.writeFile(path.join(OUT_DIR, "featured.rankings.json"), JSON.stringify({
      generatedAt: new Date().toISOString(),
      model,
      limit,
      sampleChars,
      useCovers,
      totalRequested: selectedBooks.length,
      results: sorted
    }, null, 2));
    await fs.writeFile(path.join(OUT_DIR, "featured.json"), JSON.stringify(newOrder, null, 2));

    res.json({ ok: true, results: sorted, order: newOrder });
  } catch (err) {
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

app.listen(PORT, () => console.log(`Featured Curator Lab running at http://127.0.0.1:${PORT}`));