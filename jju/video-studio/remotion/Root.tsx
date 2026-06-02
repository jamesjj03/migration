import { Composition } from "remotion";
import { JjuVideo, type JjuVideoProps } from "./JjuVideo";

const defaultProps: JjuVideoProps = {
  title: "JJ University",
  voiceoverUrl: "",
  scenes: [{
    id: "scene-1",
    type: "title",
    duration: 5,
    narration: "JJ University",
    overlayText: "JJ University",
    imageUrl: "",
    imageSource: "",
    animation: "fade",
    captions: ["JJ University"],
  }],
};

export function RemotionRoot() {
  return (
    <Composition
      id="JjuVerticalVideo"
      component={JjuVideo}
      durationInFrames={450}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={defaultProps}
      calculateMetadata={({ props }) => ({
        durationInFrames: Math.max(1, Math.round(props.scenes.reduce((sum, scene) => sum + Number(scene.duration || 3), 0) * 30)),
      })}
    />
  );
}
