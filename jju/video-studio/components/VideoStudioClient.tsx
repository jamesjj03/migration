"use client";

import { useEffect, useMemo, useState } from "react";
import type { VideoProject, VideoScene, VideoTargetType, VideoTemplate } from "@/lib/videoStudio";

type Option = {
  id: string;
  title: string;
  subtitle: string;
  sourceName?: string;
  coverUrl?: string;
};

type Options = {
  books: Option[];
  series: Option[];
  paths: Option[];
  tags: Option[];
  templates: VideoTemplate[];
};

const emptyOptions: Options = { books: [], series: [], paths: [], tags: [], templates: [] };
const targetTypes: { id: VideoTargetType; label: string }[] = [
  { id: "book", label: "Book" },
  { id: "series", label: "Series" },
  { id: "path", label: "Path" },
  { id: "tag", label: "Tag" },
  { id: "custom", label: "Custom" },
];

function optionsFor(type: VideoTargetType, options: Options) {
  if (type === "book") return options.books;
  if (type === "series") return options.series;
  if (type === "path") return options.paths;
  if (type === "tag") return options.tags;
  return [{ id: "custom", title: "Custom video", subtitle: "Start from a reusable JJU promo draft" }];
}

export default function VideoStudioClient() {
  const [options, setOptions] = useState<Options>(emptyOptions);
  const [targetType, setTargetType] = useState<VideoTargetType>("book");
  const [targetId, setTargetId] = useState("");
  const [templateId, setTemplateId] = useState("book-promo-15");
  const [project, setProject] = useState<VideoProject | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [activeSceneId, setActiveSceneId] = useState("");

  useEffect(() => {
    fetch("/api/video-studio/options")
      .then(response => response.json())
      .then(data => {
        setOptions(data);
        setTargetId(data.books?.[0]?.id || "");
        setTemplateId(data.templates?.[0]?.id || "book-promo-15");
      })
      .catch(() => setMessage("Could not load JJU library data."));
  }, []);

  const targetOptions = useMemo(() => optionsFor(targetType, options), [options, targetType]);
  const selectedTarget = targetOptions.find(item => item.id === targetId) || targetOptions[0];
  const effectiveTargetId = selectedTarget?.id || "";
  const activeScene = project?.scenes.find(scene => scene.id === activeSceneId) || project?.scenes[0];

  function patchProject(patch: Partial<VideoProject>) {
    if (!project) return;
    setProject({ ...project, ...patch });
  }

  function chooseTargetType(nextType: VideoTargetType) {
    setTargetType(nextType);
    setTargetId(optionsFor(nextType, options)[0]?.id || "");
  }

  function patchScene(id: string, patch: Partial<VideoScene>) {
    if (!project) return;
    patchProject({
      scenes: project.scenes.map(scene => scene.id === id ? { ...scene, ...patch } : scene),
    });
  }

  async function createDraft() {
    setBusy("draft");
    setMessage("Generating a local draft from JJU data...");
    try {
      const response = await fetch("/api/video-studio/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, targetId: effectiveTargetId, templateId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Draft failed.");
      setProject(data.project);
      setActiveSceneId(data.project.scenes[0]?.id || "");
      setMessage("Draft ready. Edit the script, then approve it when the spine feels right.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Draft failed.");
    } finally {
      setBusy("");
    }
  }

  async function saveProject(status?: VideoProject["status"]) {
    if (!project) return null;
    setBusy("save");
    try {
      const response = await fetch(`/api/video-studio/projects/${project.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...project, status: status || project.status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Save failed.");
      setProject(data.project);
      setMessage(status === "script-approved" ? "Script approved. Scene cards are ready for visual cleanup." : "Project saved locally.");
      return data.project as VideoProject;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed.");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function runTts() {
    const saved = await saveProject("script-approved");
    if (!saved) return;
    setBusy("tts");
    setMessage("Generating voiceover...");
    try {
      const response = await fetch(`/api/video-studio/projects/${saved.id}/tts`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Voiceover failed.");
      setProject(data.project);
      setMessage("Voiceover generated and saved locally.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Voiceover failed.");
    } finally {
      setBusy("");
    }
  }

  async function renderVideo() {
    const saved = await saveProject("visuals-approved");
    if (!saved) return;
    setBusy("render");
    setMessage("Rendering the vertical MP4. This can take a minute the first time.");
    try {
      const response = await fetch(`/api/video-studio/projects/${saved.id}/render`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Render failed.");
      setProject(data.project);
      setMessage("MP4 rendered. Preview and export are ready.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Render failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="page videoStudioPage">
      <section className="videoStudioHero standaloneStudioHero">
        <div>
          <p className="kicker">Local App</p>
          <h1>JJU Video Studio</h1>
          <p>Draft scripts, plan scenes, approve visuals, generate voiceover, and render short MP4s from the books and paths already inside JJ University.</p>
        </div>
        <div className="studioStatus">
          <strong>{project?.status || "Ready"}</strong>
          <span>{project ? project.title : "No active project yet"}</span>
        </div>
      </section>

      {message && <div className="adminNotice">{message}</div>}

      <section className="studioGrid">
        <aside className="studioPanel studioSetup">
          <div>
            <p className="kicker">1. Target</p>
            <div className="studioSegments">
              {targetTypes.map(item => (
                <button className={targetType === item.id ? "active" : ""} key={item.id} onClick={() => chooseTargetType(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <label>
            <span>Pick source</span>
            <select className="select" value={effectiveTargetId} onChange={event => setTargetId(event.target.value)}>
              {targetOptions.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>

          <label>
            <span>Template</span>
            <select className="select" value={templateId} onChange={event => setTemplateId(event.target.value)}>
              {options.templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
          </label>

          {selectedTarget && (
            <div className="targetMini">
              {selectedTarget.coverUrl && <img src={selectedTarget.coverUrl} alt="" />}
              <div>
                <strong>{selectedTarget.title}</strong>
                <span>{selectedTarget.subtitle}</span>
              </div>
            </div>
          )}

          <button className="formBtn studioPrimaryBtn" disabled={Boolean(busy)} onClick={createDraft}>
            {busy === "draft" ? "Drafting..." : "Generate Draft"}
          </button>
        </aside>

        <section className="studioPanel scriptPanel">
          <div className="studioPanelTop">
            <div>
              <p className="kicker">2. Script</p>
              <h2>Review the spine</h2>
            </div>
            <button className="resetBtn" disabled={!project || Boolean(busy)} onClick={() => saveProject("script-approved")}>Approve Script</button>
          </div>
          <textarea
            className="scriptTextarea"
            value={project?.script || ""}
            onChange={event => patchProject({ script: event.target.value })}
            placeholder="Generate a draft to start..."
          />
        </section>
      </section>

      {project && (
        <section className="studioMain">
          <section className="studioPanel scenePanel">
            <div className="studioPanelTop">
              <div>
                <p className="kicker">3. Visual Plan</p>
                <h2>Scene cards</h2>
              </div>
              <div className="adminActions">
                <button className="resetBtn" disabled={Boolean(busy)} onClick={runTts}>{busy === "tts" ? "Voicing..." : "Generate TTS"}</button>
                <button className="formBtn" disabled={Boolean(busy)} onClick={renderVideo}>{busy === "render" ? "Rendering..." : "Render MP4"}</button>
              </div>
            </div>

            <div className="sceneCards">
              {project.scenes.map((scene, index) => (
                <article className={activeScene?.id === scene.id ? "active sceneCard" : "sceneCard"} key={scene.id} onClick={() => setActiveSceneId(scene.id)}>
                  <div className="sceneNumber">{index + 1}</div>
                  <div className="sceneThumb">
                    {scene.imageUrl ? <img src={scene.imageUrl} alt="" /> : <span>{scene.type}</span>}
                  </div>
                  <div>
                    <strong>{scene.overlayText}</strong>
                    <small>{scene.duration}s - {scene.animation}</small>
                  </div>
                </article>
              ))}
            </div>

            {activeScene && (
              <div className="sceneEditor">
                <label>
                  <span>Overlay text</span>
                  <input className="input" value={activeScene.overlayText} onChange={event => patchScene(activeScene.id, { overlayText: event.target.value })} />
                </label>
                <label>
                  <span>Narration</span>
                  <textarea value={activeScene.narration} onChange={event => patchScene(activeScene.id, { narration: event.target.value, captions: [event.target.value] })} />
                </label>
                <div className="sceneEditorGrid">
                  <label>
                    <span>Seconds</span>
                    <input className="input" type="number" min="1" step="0.5" value={activeScene.duration} onChange={event => patchScene(activeScene.id, { duration: Number(event.target.value) })} />
                  </label>
                  <label>
                    <span>Animation</span>
                    <select className="select" value={activeScene.animation} onChange={event => patchScene(activeScene.id, { animation: event.target.value as VideoScene["animation"] })}>
                      <option value="zoom-in">zoom-in</option>
                      <option value="pan-left">pan-left</option>
                      <option value="pan-right">pan-right</option>
                      <option value="fade">fade</option>
                      <option value="parallax">parallax</option>
                    </select>
                  </label>
                </div>
                <label>
                  <span>Image URL</span>
                  <input className="input" value={activeScene.imageUrl} onChange={event => patchScene(activeScene.id, { imageUrl: event.target.value })} placeholder="/covers/AI.jpg or a public-domain image URL" />
                </label>
                <label>
                  <span>Image source</span>
                  <input className="input" value={activeScene.imageSource} onChange={event => patchScene(activeScene.id, { imageSource: event.target.value })} />
                </label>
              </div>
            )}
          </section>

          <aside className="studioPanel previewPanel">
            <div className="phonePreview">
              {activeScene?.imageUrl ? <img src={activeScene.imageUrl} alt="" /> : <div className="previewBackdrop" />}
              <div className="previewShade" />
              <span>JJ University</span>
              <strong>{activeScene?.overlayText || project.title}</strong>
              <p>{activeScene?.captions?.join(" ") || activeScene?.narration}</p>
            </div>

            {project.voiceoverUrl && (
              <audio className="studioAudio" controls src={project.voiceoverUrl} />
            )}

            {project.exportUrl && (
              <div className="renderedVideoBox">
                <video controls src={project.exportUrl} />
                <a className="formBtn" href={project.exportUrl}>Open MP4</a>
              </div>
            )}
          </aside>
        </section>
      )}
    </main>
  );
}
