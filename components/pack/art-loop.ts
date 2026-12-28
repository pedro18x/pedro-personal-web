import * as THREE from "three";
import { ART_FPS, ART_SECONDS, type ArtClock } from "@/lib/pack/art-clock";
import { animatePrint } from "@/lib/pack/card-frames";

/** Seconds: closer to the clock than this, a loop shows the clock's own frame. */
const IN_STEP = 0.7 / ART_FPS;
/** Seconds a loop looks ahead when it starts behind a running clock: about one seek. */
const LEAD = 0.2;
/** Seconds: further off than this, seeking is quicker than running to catch up. */
const FAR = 1.2;

/**
 * One loop of art and the texture it plays on. Every loop follows the same
 * clock (lib/pack/art-clock.ts): the strip in the hand and an open card's
 * own loop hold the same drawing, so a card changes from one to the other
 * without its picture skipping.
 *
 * Touch browsers can present even a detached, muted, inline video in the
 * native player. Give those devices frames directly, including on tablets
 * and when the phone rotates. Older browsers keep the full-size poster.
 */
export class ArtLoop {
  readonly texture: THREE.VideoFrameTexture | THREE.VideoTexture;
  readonly video: HTMLVideoElement | null;
  /** Says "live" each time the loop comes into step with the clock. */
  readonly events = new EventTarget();
  private frame?: VideoFrame;
  private halt: (() => void) | null = null;
  private onFrame: () => void = () => {};
  private inStep = false;

  constructor(
    private readonly mp4: string,
    webm: string | undefined,
    touch: boolean,
    aniso: number,
    private readonly clock: ArtClock,
  ) {
    if (touch) {
      this.video = null;
      this.texture = new THREE.VideoFrameTexture();
    } else {
      const video = document.createElement("video");
      this.video = video;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "none";
      video.crossOrigin = "anonymous";
      if (webm) {
        for (const [type, url] of [
          ["video/webm", webm],
          ["video/mp4", mp4],
        ]) {
          const source = document.createElement("source");
          source.type = type;
          source.src = url;
          video.appendChild(source);
        }
      } else video.src = mp4;
      this.texture = new THREE.VideoTexture(video);
    }
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = Math.min(8, aniso);
  }

  /** It holds a frame, which may be an old one. */
  get ready() {
    return this.video ? this.video.readyState >= 2 : !!this.frame;
  }

  /** It is playing, and the frame it shows is the clock's. */
  get live() {
    return this.inStep;
  }

  /** Plays from wherever the clock is. Called again, only `onFrame` changes. */
  start(onFrame: () => void) {
    this.onFrame = onFrame;
    if (this.halt) return;
    this.halt = this.video ? this.playVideo(this.video) : this.playFrames();
  }

  /** Stops on the frame it shows, which stays on its texture. */
  stop() {
    this.halt?.();
    this.halt = null;
    this.inStep = false;
  }

  private arrive(at: number) {
    this.clock.run(at);
    if (this.inStep) return;
    this.inStep = true;
    this.events.dispatchEvent(new Event("live"));
  }

  private playFrames() {
    const texture = this.texture as THREE.VideoFrameTexture;
    return animatePrint(this.mp4, this.clock, (frame) => {
      const last = this.frame;
      this.frame = frame;
      texture.setFrame(frame);
      last?.close();
      this.arrive(frame.timestamp / 1e6);
      this.onFrame();
    });
  }

  private playVideo(video: HTMLVideoElement) {
    const { clock } = this;
    const lag = (at: number) => clock.ahead(at);
    const seek = () => {
      video.currentTime = (clock.time + (clock.running ? LEAD : 0)) % ART_SECONDS;
    };
    let asked = performance.now();
    // One that failed to load stays failed until it is told to load again.
    if (video.error || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) video.load();
    video.playbackRate = 1;
    if (Math.abs(lag(video.currentTime)) > IN_STEP) seek();
    void video.play().catch(() => {});

    // A video keeps its own time: over a seam or a stall it slips behind, so
    // each frame it shows is held against the clock. Out of sight it may run
    // or crawl to get into step; in sight it only leans that way.
    const steer = (at: number) => {
      const off = lag(at);
      if (!this.inStep && (!clock.running || Math.abs(off) < IN_STEP)) {
        video.playbackRate = 1;
        this.arrive(at);
        return;
      }
      if (Math.abs(off) > FAR && performance.now() - asked > 600) {
        asked = performance.now();
        seek();
        return;
      }
      const lean = this.inStep
        ? THREE.MathUtils.clamp(off * 2, -0.4, 0.4)
        : THREE.MathUtils.clamp(off * 5, -0.75, 3);
      const rate = Math.abs(off) < IN_STEP ? 1 : 1 + lean;
      if (Math.abs(video.playbackRate - rate) > 0.04 || rate === 1) video.playbackRate = rate;
    };

    const native = typeof video.requestVideoFrameCallback === "function";
    const draw = (_: number, shown?: VideoFrameCallbackMetadata) => {
      if (video.paused) return;
      if (this.ready && !video.seeking) {
        steer(shown?.mediaTime ?? video.currentTime);
        if (this.inStep) this.onFrame();
      }
      handle = native ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    };
    let handle = native ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    return () => {
      video.pause();
      if (native) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
    };
  }

  dispose() {
    this.stop();
    this.frame?.close();
    if (this.video) {
      this.video.removeAttribute("src");
      this.video.replaceChildren();
      this.video.load();
    }
    this.texture.dispose();
  }
}
