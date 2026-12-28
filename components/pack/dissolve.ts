import type { Camera, Scene, WebGLRenderer } from "three";

/** The still being faded off a stage's canvas, by that canvas. */
const fading = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/**
 * One view of the stage dissolves into the next where it stands: what reduced
 * motion shows in place of travel. The stage as it is drawn now is copied over
 * itself and faded off, so its poses can change at once underneath. Called
 * again before the copy is gone, it goes on from what the eye sees.
 */
export function dissolveStage(gl: WebGLRenderer, scene: Scene, camera: Camera, ms: number) {
  const stage = gl.domElement;
  const still = document.createElement("canvas");
  still.width = stage.width;
  still.height = stage.height;
  const ctx = still.getContext("2d");
  if (!ctx || !stage.parentElement) return;
  // A canvas keeps its picture only until the browser has shown it.
  gl.render(scene, camera);
  ctx.drawImage(stage, 0, 0);
  const last = fading.get(stage);
  if (last) {
    ctx.globalAlpha = Number(getComputedStyle(last).opacity);
    ctx.drawImage(last, 0, 0, still.width, still.height);
    last.remove();
  }
  still.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  stage.parentElement.append(still);
  fading.set(stage, still);
  const fade = still.animate({ opacity: [1, 0] }, { duration: ms, easing: "ease-in-out" });
  fade.onfinish = () => {
    still.remove();
    if (fading.get(stage) === still) fading.delete(stage);
  };
}
