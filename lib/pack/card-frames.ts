import { ART_FPS, type ArtClock } from "./art-clock";

/**
 * The six local MP4 prints are silent, single-track AVC loops at 30 fps.
 * Read their sample tables directly so touch devices can paint frames
 * without handing playback to the system player. A different export falls
 * back to the printed illustration. The asset tests cover every loop.
 */
export function indexPrint(data: ArrayBuffer) {
  const view = new DataView(data);
  const read = (at: number) => view.getUint32(at);
  const box = (name: string, start = 0, limit = data.byteLength) => {
    const id = name.split("").reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
    for (let i = start; i + 8 <= limit; ) {
      const size = read(i);
      if (size < 8 || i + size > limit) break;
      if (read(i + 4) === id) return { start: i + 8, end: i + size };
      i += size;
    }
    throw new Error("Missing print box " + name);
  };
  let table = box("moov");
  for (const key of ["trak", "mdia", "minf", "stbl"]) table = box(key, table.start, table.end);
  const field = (name: string) => box(name, table.start, table.end).start;
  const entry = box("avc1", field("stsd") + 8, table.end);
  const avc = box("avcC", entry.start + 78, entry.end);
  const description = new Uint8Array(data, avc.start, avc.end - avc.start);
  const codec =
    "avc1." +
    Array.from(description.subarray(1, 4), (b) => b.toString(16).padStart(2, "0")).join("");
  const sizes = field("stsz"),
    offsets = field("ctts");
  const times = field("stts"),
    keys = field("stss");
  const count = read(sizes + 8),
    step = read(times + 12);
  const body = box("mdat");
  if (
    read(field("stco") + 8) !== body.start ||
    read(keys + 4) !== 1 ||
    read(keys + 8) !== 1 ||
    read(times + 4) !== 1 ||
    read(times + 8) !== count ||
    !step ||
    read(sizes + 4) !== 0 ||
    !count ||
    count > 900
  )
    throw new Error("Unexpected print layout");

  // The B frames arrive in decode order. Keep their original presentation times.
  const samples = [];
  let pos = body.start;
  for (let run = 0; run < read(offsets + 4); run++) {
    const n = read(offsets + 8 + run * 8);
    const delay = read(offsets + 12 + run * 8) / step;
    if (n + samples.length > count) throw new Error("Unexpected print length");
    for (let j = 0; j < n; j++) {
      const size = read(sizes + 12 + 4 * samples.length);
      samples.push({ tick: samples.length + delay, bytes: new Uint8Array(data, pos, size) });
      pos += size;
    }
  }
  if (pos !== body.end || samples.length !== count) throw new Error("Incomplete print");
  // Every loop counts from its own first frame, however its export delayed it.
  const first = Math.min(...samples.map((sample) => sample.tick));
  for (const sample of samples) sample.tick -= first;
  return { config: { codec, description }, samples };
}

/** Encoded frames handed to the decoder at a time while it catches up. */
const BURST = 8;
/** Frames decoded ahead of the clock: at first, and at most, for a decoder that holds some back. */
const AHEAD = 3;
const AHEAD_MAX = 8;

/**
 * Plays a print in step with the clock, each frame when it is due. A decoder
 * can only begin at the loop's first frame, so it runs through the ones the
 * clock has passed without showing them; the caller keeps its last frame
 * meanwhile. The caller owns each frame it is given.
 */
export function animatePrint(url: string, clock: ArtClock, present: (frame: VideoFrame) => void) {
  const request = new AbortController();
  const waiting: VideoFrame[] = [];
  let decoder: VideoDecoder | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const stop = () => {
    request.abort();
    clearTimeout(timer);
    if (decoder && decoder.state !== "closed") decoder.close();
    for (const frame of waiting.splice(0)) frame.close();
  };
  const start = async () => {
    if (typeof VideoDecoder === "undefined") return;
    const response = await fetch(url, { signal: request.signal });
    if (!response.ok) return;
    const data = await response.arrayBuffer();
    if (request.signal.aborted) return;
    const { config, samples } = indexPrint(data);
    let caughtUp = false;
    let ahead = AHEAD;
    /** Frames past due, of one frame: under a half it is the clock's own. */
    const late = (frame: VideoFrame) => (clock.time - frame.timestamp / 1e6) * ART_FPS;
    const show = () => {
      let due: VideoFrame | undefined;
      while (waiting.length && late(waiting[0]) >= -0.5) {
        due?.close();
        due = waiting.shift();
      }
      if (!due) return;
      const behind = late(due);
      if (!caughtUp && behind > 1.5) return due.close();
      if (caughtUp && behind > 1.5) ahead = Math.min(AHEAD_MAX, ahead + 1);
      caughtUp = true;
      present(due);
    };
    decoder = new VideoDecoder({
      output: (frame) => {
        waiting.push(frame);
        show();
      },
      error: stop,
    });
    decoder.configure(config);
    // Ticks count frames from the clock's own start, laps included.
    let tick = Math.floor((clock.time * ART_FPS) / samples.length) * samples.length;
    const next = () => {
      if (!decoder || decoder.state !== "configured") return;
      show();
      const want = clock.time * ART_FPS + ahead;
      // Until the first frame shows, an idle decoder is always fed: some hold
      // a few back before they give one, and the clock may be waiting for it.
      while (
        decoder.decodeQueueSize < BURST &&
        (tick <= want || (!caughtUp && !waiting.length && !decoder.decodeQueueSize))
      ) {
        const i = tick % samples.length;
        const sample = samples[i];
        decoder.decode(
          new EncodedVideoChunk({
            type: i === 0 ? "key" : "delta",
            timestamp: Math.round(((tick - i + sample.tick) * 1e6) / ART_FPS),
            data: sample.bytes,
          }),
        );
        tick++;
      }
      const wait = waiting.length ? ((-late(waiting[0]) - 0.5) * 1000) / ART_FPS : 1000 / ART_FPS;
      timer = setTimeout(next, tick <= want ? 4 : Math.min(1000 / ART_FPS, Math.max(4, wait)));
    };
    next();
  };
  void start().catch(stop);
  return stop;
}
