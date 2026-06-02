import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { cleanPathsFile, type PathsFile, type ReadingPath } from "@/lib/paths";

export type VideoTargetType = "book" | "series" | "path" | "tag" | "custom";
export type VideoStatus = "draft" | "script-approved" | "voice-generated" | "visuals-approved" | "rendered";
export type SceneType = "cover" | "image" | "quote" | "title" | "books" | "cta";
export type SceneAnimation = "zoom-in" | "pan-left" | "pan-right" | "fade" | "parallax";

export type VideoBook = {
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

export type VideoScene = {
  id: string;
  type: SceneType;
  duration: number;
  narration: string;
  overlayText: string;
  imageUrl: string;
  imageSource: string;
  animation: SceneAnimation;
  captions: string[];
};

export type VideoProject = {
  id: string;
  targetType: VideoTargetType;
  targetId: string;
  templateId: string;
  status: VideoStatus;
  script: string;
  voiceoverUrl?: string;
  scenes: VideoScene[];
  exportUrl?: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type VideoTemplate = {
  id: string;
  name: string;
  duration: number;
  sceneCount: number;
  tone: string;
};

export const VIDEO_TEMPLATES: VideoTemplate[] = [
  { id: "book-promo-15", name: "Book Promo 15s", duration: 15, sceneCount: 4, tone: "fast, punchy, curiosity-first" },
  { id: "book-trailer-30", name: "Book Trailer 30s", duration: 30, sceneCount: 6, tone: "cinematic, direct, scroll-stopping" },
  { id: "book-summary-60", name: "Book Summary 60s", duration: 60, sceneCount: 8, tone: "clear, useful, idea-dense" },
  { id: "series-trailer", name: "Series Trailer", duration: 35, sceneCount: 6, tone: "connected, bingeable, escalating" },
  { id: "path-trailer", name: "Path Trailer", duration: 40, sceneCount: 7, tone: "curriculum-minded, guided, ambitious" },
  { id: "tag-explainer", name: "Tag Explainer", duration: 30, sceneCount: 6, tone: "accessible, sharp, category-defining" },
  { id: "book-of-the-day", name: "Book of the Day", duration: 20, sceneCount: 5, tone: "daily pick, concise, friendly" },
];

const DATA_ROOT = path.join(process.cwd(), "public", "video-studio");

export function slug(value: string) {
  return value.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function projectPath(id: string) {
  return path.join(DATA_ROOT, "projects", `${slug(id)}.json`);
}

export async function ensureVideoStudioDirs() {
  await Promise.all([
    mkdir(path.join(DATA_ROOT, "projects"), { recursive: true }),
    mkdir(path.join(DATA_ROOT, "audio"), { recursive: true }),
    mkdir(path.join(DATA_ROOT, "renders"), { recursive: true }),
  ]);
}

export async function readBooks(): Promise<VideoBook[]> {
  const booksPath = path.join(process.cwd(), "public", "books.json");
  const data = JSON.parse(await readFile(booksPath, "utf8"));
  const arr = Array.isArray(data) ? data : data.books || [];
  return arr.map((book: Partial<VideoBook>) => ({
    id: String(book.id || "").trim().toLowerCase(),
    title: String(book.title || book.id || "Untitled").trim(),
    series: String(book.series || "").trim(),
    tags: Array.isArray(book.tags) ? book.tags.map(String).filter(Boolean) : [],
    description: String(book.description || "").trim(),
    gold: Boolean(book.gold),
    goldCandidate: Boolean(book.goldCandidate),
    status: String(book.status || "ready").trim().toLowerCase(),
    coverFile: book.coverFile,
    bookFile: book.bookFile,
  })).filter((book: VideoBook) => book.id);
}

export async function readPathsFile(): Promise<PathsFile> {
  const pathsPath = path.join(process.cwd(), "public", "paths.json");
  return cleanPathsFile(JSON.parse(await readFile(pathsPath, "utf8")));
}

export async function readProject(id: string): Promise<VideoProject> {
  return JSON.parse(await readFile(projectPath(id), "utf8"));
}

export async function saveProject(project: VideoProject): Promise<VideoProject> {
  await ensureVideoStudioDirs();
  const next = { ...project, updatedAt: new Date().toISOString() };
  await writeFile(projectPath(next.id), `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function coverUrl(book?: Pick<VideoBook, "id" | "coverFile">) {
  if (!book) return "";
  return `/covers/${book.coverFile || `${book.id}.jpg`}`;
}

export function allPaths(pathsFile: PathsFile) {
  return [
    ...pathsFile.series.map(item => ({ ...item, group: "series" })),
    ...pathsFile.paths.map(item => ({ ...item, group: "path" })),
    ...(pathsFile.tagPaths || []).map(item => ({ ...item, group: "path" })),
    ...(pathsFile.recommendedReading || []).map(item => ({ ...item, group: "path" })),
  ];
}

export function buildOptions(books: VideoBook[], pathsFile: PathsFile) {
  const series = new Map<string, VideoBook[]>();
  const tags = new Map<string, number>();

  books.forEach(book => {
    if (book.series) series.set(book.series, [...(series.get(book.series) || []), book]);
    book.tags.forEach(tag => tags.set(tag, (tags.get(tag) || 0) + 1));
  });

  return {
    books: books.filter(book => book.status !== "hidden").map(book => ({
      id: book.id,
      title: book.title,
      subtitle: [book.series, book.tags.slice(0, 3).join(" / ")].filter(Boolean).join(" - "),
      coverUrl: coverUrl(book),
    })),
    series: [...series.entries()]
      .filter(([, items]) => items.length > 1)
      .map(([name, items]) => ({ id: slug(name), title: name, subtitle: `${items.length} books`, sourceName: name })),
    paths: allPaths(pathsFile)
      .filter(item => !item.deleted)
      .map(item => ({ id: item.id, title: item.title, subtitle: `${item.books.length} books - ${item.level}`, sourceName: item.title })),
    tags: [...tags.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ id: slug(tag), title: tag, subtitle: `${count} books`, sourceName: tag })),
    templates: VIDEO_TEMPLATES,
  };
}

function sentence(value = "", fallback: string) {
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  const first = clean.split(/(?<=[.!?])\s+/)[0] || clean;
  return first.length > 180 ? `${first.slice(0, 177).trim()}...` : first;
}

function bookLine(book: VideoBook) {
  return sentence(book.description, `${book.title} opens a JJ University rabbit hole through ${book.tags.slice(0, 3).join(", ") || "big ideas"}.`);
}

function pickBooksForTag(books: VideoBook[], tag: string, count: number) {
  return books.filter(book => book.tags.includes(tag) && book.status !== "hidden").slice(0, count);
}

function contextFor(targetType: VideoTargetType, targetId: string, books: VideoBook[], pathsFile: PathsFile) {
  if (targetType === "book") {
    const book = books.find(item => item.id === targetId) || books[0];
    return { title: book?.title || "Custom JJ University video", description: bookLine(book), books: book ? [book] : [], tags: book?.tags || [] };
  }

  if (targetType === "series") {
    const options = buildOptions(books, pathsFile).series;
    const found = options.find(item => item.id === targetId);
    const name = found?.sourceName || targetId;
    const seriesBooks = books.filter(book => slug(book.series || "") === slug(name)).slice(0, 8);
    return { title: name, description: `A connected JJ University series with ${seriesBooks.length} books that build on each other.`, books: seriesBooks, tags: [...new Set(seriesBooks.flatMap(book => book.tags))] };
  }

  if (targetType === "path") {
    const pathItem = allPaths(pathsFile).find(item => item.id === targetId) as ReadingPath | undefined;
    const pathBooks = (pathItem?.books || []).map(item => books.find(book => book.id === item.id)).filter(Boolean) as VideoBook[];
    return { title: pathItem?.title || targetId, description: pathItem?.description || "A guided JJ University path.", books: pathBooks, tags: pathItem?.tags || [] };
  }

  if (targetType === "tag") {
    const tag = buildOptions(books, pathsFile).tags.find(item => item.id === targetId)?.sourceName || targetId;
    const taggedBooks = pickBooksForTag(books, tag, 8);
    return { title: tag, description: `${tag} is a JJ University shelf for people who want the deeper pattern, not just the headline.`, books: taggedBooks, tags: [tag] };
  }

  return { title: "Custom JJ University Video", description: "A short vertical JJ University promo built from a custom idea.", books: books.slice(0, 4), tags: [] };
}

export function generateScript(targetType: VideoTargetType, targetId: string, templateId: string, books: VideoBook[], pathsFile: PathsFile) {
  const template = VIDEO_TEMPLATES.find(item => item.id === templateId) || VIDEO_TEMPLATES[0];
  const ctx = contextFor(targetType, targetId, books, pathsFile);
  const supporting = ctx.books.slice(0, 4).map(book => book.title).join(", ");

  if (targetType === "book") {
    return [
      `What if one short book could make ${ctx.title} finally click?`,
      ctx.description,
      `JJ University turns the topic into a fast, readable guide with context, questions, and enough edge to keep going.`,
      `Start with ${ctx.title}. Then follow the trail.`
    ].join("\n");
  }

  if (targetType === "path") {
    return [
      `${ctx.title} is not a random reading list. It is a route.`,
      ctx.description,
      supporting ? `You move through ${supporting}, and each book adds another layer.` : "Each book adds another layer, from the basics to the deeper pattern.",
      "Open the path, pick the first book, and let JJ University do the sequencing."
    ].join("\n");
  }

  if (targetType === "series") {
    return [
      `${ctx.title} is built for the kind of topic one book cannot finish.`,
      supporting ? `Start with ${supporting}, then let the series widen the frame.` : "Start at the beginning, then let the series widen the frame.",
      "Short books, connected ideas, and a clean route through the whole subject.",
      `Find ${ctx.title} inside JJ University.`
    ].join("\n");
  }

  if (targetType === "tag") {
    return [
      `${ctx.title} is one of those shelves where everything starts connecting.`,
      ctx.description,
      supporting ? `JJU pulls together books like ${supporting} so the pattern is easier to see.` : "JJU pulls the shelf together so the pattern is easier to see.",
      "Pick the tag, choose a book, and start reading."
    ].join("\n");
  }

  return [
    "Here is a JJ University idea worth turning into a short video.",
    `Use this ${template.name.toLowerCase()} draft as the spine, then sharpen the hook and call to action.`,
    "Swap visuals, tighten the captions, and render when it feels ready."
  ].join("\n");
}

function responseText(data: unknown) {
  const record = data && typeof data === "object" ? data as Record<string, unknown> : {};
  if (typeof record.output_text === "string") return record.output_text;
  const output = Array.isArray(record.output) ? record.output : [];
  return output.flatMap(item => {
    const itemRecord = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const content = Array.isArray(itemRecord.content) ? itemRecord.content : [];
    return content.map(part => {
      const partRecord = part && typeof part === "object" ? part as Record<string, unknown> : {};
      return typeof partRecord.text === "string" ? partRecord.text : "";
    });
  }).join("\n").trim();
}

async function generateAiScript(targetType: VideoTargetType, targetId: string, templateId: string, books: VideoBook[], pathsFile: PathsFile) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const template = VIDEO_TEMPLATES.find(item => item.id === templateId) || VIDEO_TEMPLATES[0];
  const ctx = contextFor(targetType, targetId, books, pathsFile);
  const sourceBooks = ctx.books.slice(0, 8).map(book => ({
    title: book.title,
    series: book.series,
    tags: book.tags.slice(0, 6),
    description: book.description,
  }));
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.JJU_SCRIPT_MODEL || "gpt-5-mini",
      reasoning: { effort: "minimal" },
      text: { verbosity: "low" },
      input: [
        {
          role: "system",
          content: "You write short vertical-video marketing scripts for JJ University. Be vivid, honest, curious, and concise. Do not invent facts beyond the supplied book/path metadata.",
        },
        {
          role: "user",
          content: JSON.stringify({
            targetType,
            targetTitle: ctx.title,
            targetDescription: ctx.description,
            tags: ctx.tags.slice(0, 10),
            template: template.name,
            durationSeconds: template.duration,
            tone: template.tone,
            sourceBooks,
            format: "Return only 4 to 8 short narration beats, one per line. No numbering.",
          }),
        },
      ],
    }),
  });

  if (!response.ok) return null;
  const text = responseText(await response.json());
  return text || null;
}

function splitScript(script: string, count: number) {
  const lines = script.split(/\n+/).map(line => line.trim()).filter(Boolean);
  if (lines.length >= count) return lines.slice(0, count);
  const sentences = script.split(/(?<=[.!?])\s+/).map(line => line.trim()).filter(Boolean);
  return [...lines, ...sentences].filter(Boolean).slice(0, count);
}

export function generateScenes(targetType: VideoTargetType, targetId: string, templateId: string, script: string, books: VideoBook[], pathsFile: PathsFile): VideoScene[] {
  const template = VIDEO_TEMPLATES.find(item => item.id === templateId) || VIDEO_TEMPLATES[0];
  const ctx = contextFor(targetType, targetId, books, pathsFile);
  const beats = splitScript(script, template.sceneCount);
  const duration = Math.max(2, Math.round((template.duration / template.sceneCount) * 10) / 10);
  const animations: SceneAnimation[] = ["zoom-in", "pan-left", "pan-right", "fade", "parallax"];
  const fallbackBooks = ctx.books.length ? ctx.books : books.slice(0, template.sceneCount);

  return Array.from({ length: template.sceneCount }).map((_, index) => {
    const book = fallbackBooks[index % Math.max(1, fallbackBooks.length)];
    const narration = beats[index] || beats[beats.length - 1] || ctx.description;
    const isFirst = index === 0;
    const isLast = index === template.sceneCount - 1;
    const imageUrl = isFirst || targetType === "book" ? coverUrl(book) : "";

    return {
      id: `scene-${index + 1}`,
      type: isFirst ? "title" : isLast ? "cta" : imageUrl ? "cover" : index % 3 === 0 ? "books" : "image",
      duration: isLast ? Math.max(3, duration) : duration,
      narration,
      overlayText: isFirst ? ctx.title : isLast ? "Read it free at JJ University" : narration,
      imageUrl,
      imageSource: imageUrl ? "JJU cover library" : `Public-domain slot: search Wikimedia Commons, Library of Congress, or Internet Archive for "${ctx.title}"`,
      animation: animations[index % animations.length],
      captions: narration.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 2),
    };
  });
}

export async function createVideoProject(targetType: VideoTargetType, targetId: string, templateId: string) {
  const [books, pathsFile] = await Promise.all([readBooks(), readPathsFile()]);
  const script = await generateAiScript(targetType, targetId, templateId, books, pathsFile)
    || generateScript(targetType, targetId, templateId, books, pathsFile);
  const scenes = generateScenes(targetType, targetId, templateId, script, books, pathsFile);
  const ctx = contextFor(targetType, targetId, books, pathsFile);
  const id = `${Date.now()}-${slug(ctx.title || targetId || "video")}`;
  return saveProject({
    id,
    targetType,
    targetId,
    templateId,
    status: "draft",
    script,
    scenes,
    title: `${ctx.title} - ${VIDEO_TEMPLATES.find(item => item.id === templateId)?.name || "Video"}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}
