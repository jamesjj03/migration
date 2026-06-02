import { readFile } from "node:fs/promises";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { getCompositions, renderMedia } from "@remotion/renderer";

const [projectId, outputLocation] = process.argv.slice(2);

if (!projectId || !outputLocation) {
  throw new Error("Usage: node scripts/render-video.mjs <project-id> <output-location>");
}

const projectPath = path.join(process.cwd(), "public", "video-studio", "projects", `${projectId}.json`);
const project = JSON.parse(await readFile(projectPath, "utf8"));
const inputProps = {
  title: project.title,
  voiceoverUrl: project.voiceoverUrl || "",
  scenes: project.scenes || [],
};

const serveUrl = await bundle({
  entryPoint: path.join(process.cwd(), "remotion", "index.ts"),
  webpackOverride: config => config,
});
const compositions = await getCompositions(serveUrl, { inputProps });
const composition = compositions.find(item => item.id === "JjuVerticalVideo");

if (!composition) {
  throw new Error("Could not find the JJU video composition.");
}

await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  outputLocation,
  inputProps,
});
