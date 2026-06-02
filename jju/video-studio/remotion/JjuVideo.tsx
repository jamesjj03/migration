import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { VideoScene } from "../lib/videoStudio";

export type JjuVideoProps = {
  title: string;
  voiceoverUrl?: string;
  scenes: VideoScene[];
};

function mediaSource(url: string) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  return staticFile(url.replace(/^\//, ""));
}

function Scene({ scene, title }: { scene: VideoScene; title: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const durationFrames = Math.max(1, Math.round((scene.duration || 3) * fps));
  const progress = interpolate(frame, [0, durationFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const scale = scene.animation === "zoom-in" || scene.animation === "parallax" ? 1 + progress * 0.12 : 1.04;
  const translateX = scene.animation === "pan-left" ? interpolate(progress, [0, 1], [55, -55]) : scene.animation === "pan-right" ? interpolate(progress, [0, 1], [-55, 55]) : 0;
  const fade = interpolate(frame, [0, 12, durationFrames - 12, durationFrames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const image = mediaSource(scene.imageUrl);

  return (
    <AbsoluteFill style={{ background: "#0f0f0f", opacity: fade, overflow: "hidden", fontFamily: "Arial, Helvetica, sans-serif" }}>
      {image ? (
        <Img
          src={image}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: scene.type === "cover" || scene.type === "title" ? "contain" : "cover",
            transform: `translateX(${translateX}px) scale(${scale})`,
            filter: "saturate(1.04) contrast(1.04)",
          }}
        />
      ) : (
        <AbsoluteFill style={{ background: "linear-gradient(160deg, #0f0f0f 0%, #2b2110 48%, #151515 100%)" }} />
      )}

      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,.14), rgba(0,0,0,.25) 42%, rgba(0,0,0,.86))" }} />

      <div style={{
        position: "absolute",
        top: 86,
        left: 74,
        right: 74,
        color: "#d6b25e",
        textTransform: "uppercase",
        letterSpacing: 7,
        fontSize: 31,
        fontWeight: 900,
      }}>
        JJ University
      </div>

      <div style={{
        position: "absolute",
        left: 74,
        right: 74,
        bottom: 220,
        color: "white",
        fontWeight: 900,
        fontSize: scene.type === "title" ? 86 : 68,
        lineHeight: 1.02,
        textShadow: "0 8px 34px rgba(0,0,0,.72)",
      }}>
        {scene.overlayText || title}
      </div>

      <div style={{
        position: "absolute",
        left: 74,
        right: 74,
        bottom: 88,
        color: "#f5f1e8",
        fontSize: 35,
        lineHeight: 1.25,
        fontWeight: 700,
      }}>
        {(scene.captions?.length ? scene.captions : [scene.narration]).join(" ")}
      </div>
    </AbsoluteFill>
  );
}

export function JjuVideo({ title, voiceoverUrl, scenes }: JjuVideoProps) {
  const { fps } = useVideoConfig();
  const timedScenes = scenes.reduce<{ scene: VideoScene; from: number; duration: number }[]>((items, scene) => {
    const from = items.reduce((sum, item) => sum + item.duration, 0);
    return [...items, { scene, from, duration: Math.max(1, Math.round((scene.duration || 3) * fps)) }];
  }, []);

  return (
    <AbsoluteFill style={{ background: "#0f0f0f" }}>
      {voiceoverUrl ? <Audio src={mediaSource(voiceoverUrl)} /> : null}
      {timedScenes.map(({ scene, from, duration }) => (
          <Sequence key={scene.id} from={from} durationInFrames={duration}>
            <Scene scene={scene} title={title} />
          </Sequence>
      ))}
    </AbsoluteFill>
  );
}
