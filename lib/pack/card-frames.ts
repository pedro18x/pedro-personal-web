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
  const setup = new Uint8Array(data, avc.start, avc.end - avc.start);
  const codec =
    "avc1." + Array.from(setup.subarray(1, 4), (b) => b.toString(16).padStart(2, "0")).join("");
  // The stream's parameter sets, each behind a start code.
  const sets: number[] = [];
  for (let at = 5, list = 0; list < 2; list++) {
    for (let n = setup[at++] & (list ? 255 : 31); n > 0; n--) {
      const size = setup[at] * 256 + setup[at + 1];
      sets.push(0, 0, 0, 1, ...setup.subarray(at + 2, at + 2 + size));
      at += 2 + size;
    }
  }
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
    (setup[4] & 3) !== 3 ||
    read(sizes + 4) !== 0 ||
    !count ||
    count > 900
  )
    throw new Error("Unexpected print layout");

  // The B frames arrive in decode order. Keep their original presentation times.
  const samples: Sample[] = [];
  let pos = body.start;
  for (let run = 0; run < read(offsets + 4); run++) {
    const n = read(offsets + 8 + run * 8);
    const delay = read(offsets + 12 + run * 8) / step;
    if (n + samples.length > count) throw new Error("Unexpected print length");
    for (let j = 0; j < n; j++) {
      const size = read(sizes + 12 + 4 * samples.length);
      const bytes = new Uint8Array(data, pos, size);
      pos += size;
      samples.push({ tick: samples.length + delay, bytes, end: pos });
    }
  }
  if (pos !== body.end || samples.length !== count) throw new Error("Incomplete print");
  samples[0].sets = sets;
  // Every loop counts from its own first frame, however its export delayed it.
  const first = Math.min(...samples.map((sample) => sample.tick));
  for (const sample of samples) sample.tick -= first;
  return { config: { codec }, samples };
}

interface Sample {
  /** When it shows, in frames. */
  tick: number;
  bytes: Uint8Array;
  /** How much of the file has to be here for it. */
  end: number;
  /** The first frame brings the stream's parameter sets along. */
  sets?: number[];
  plain?: boolean;
}

/**
 * A frame in the stream's plain form (Annex B): start codes where the file
 * keeps lengths, the parameter sets ahead of the first one. iOS Safari's
 * decoder fails on the file's own form, and plays this one.
 */
function plainForm(sample: Sample) {
  if (sample.plain) return sample.bytes;
  sample.plain = true;
  const { bytes, sets } = sample;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let at = 0; at < bytes.length; ) {
    const size = view.getUint32(at);
    view.setUint32(at, 1);
    at += 4 + size;
  }
  if (sets) {
    sample.bytes = new Uint8Array(sets.length + bytes.length);
    sample.bytes.set(sets);
    sample.bytes.set(bytes, sets.length);
  }
  return sample.bytes;
}

interface Print {
  /** The whole file's room, filled from the front as it comes. */
  bytes: Uint8Array<ArrayBuffer>;
  /** How much of it has come. */
  size: number;
  tag: string | null;
  /** Bytes a second, as it comes in now. */
  pace: number;
  index?: ReturnType<typeof indexPrint>;
}
/** What has come of each print: one that is whole plays again at once. */
const kept = new Map<string, Print>();
/** The pace is that of the last while: a line is seldom the same all the way. */
const PACE_MS = 1500;
/** The print being fetched now. The next waits for it: two at once would both start late. */
let turn: Promise<void> = Promise.resolve();

/**
 * Fetches a print. One that is let go before it is whole (its card turned
 * over, or another came to the front) goes on from there the next time: on a
 * slow line it would otherwise begin again and again, and never play.
 */
async function fetchPrint(url: string, signal: AbortSignal, come: (print: Print) => void) {
  let print = kept.get(url);
  if (!print || print.size < print.bytes.length) {
    const response = await fetch(url, {
      signal,
      headers: print ? { Range: `bytes=${print.size}-` } : undefined,
    });
    const tag = response.headers.get("etag");
    const goesOn = !!print && response.status === 206;
    // The rest of another file is no use: a new version went up in between.
    if (!response.ok || !response.body || (goesOn && print?.tag !== tag)) {
      kept.delete(url);
      return;
    }
    if (!print || !goesOn) {
      const total = Number(response.headers.get("content-length"));
      if (!total || response.headers.get("content-encoding")) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        print = { bytes, size: bytes.length, tag, pace: Infinity };
        kept.set(url, print);
        if (!signal.aborted) come(print);
        return;
      }
      print = { bytes: new Uint8Array(total), size: 0, tag, pace: 0 };
      kept.set(url, print);
    }
    const reader = response.body.getReader();
    const marks: [at: number, size: number][] = [[performance.now(), print.size]];
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) return;
      if (done) break;
      print.bytes.set(value, print.size);
      print.size += value.length;
      const now = performance.now();
      while (marks.length > 1 && now - marks[1][0] > PACE_MS) marks.shift();
      marks.push([now, print.size]);
      print.pace = ((print.size - marks[0][1]) * 1000) / Math.max(50, now - marks[0][0]);
      come(print);
    }
  }
  come(print);
}

/** The file's table of frames stands at its front: here as soon as the frames begin to come. */
function indexOf(print: Print) {
  if (print.index) return print.index;
  const view = new DataView(print.bytes.buffer);
  let table = false;
  for (let at = 0; at + 8 <= print.size; at += Math.max(8, view.getUint32(at))) {
    const name = view.getUint32(at + 4);
    table ||= name === 0x6d6f6f76; // moov
    if (table && name === 0x6d646174) return (print.index = indexPrint(print.bytes.buffer)); // mdat
  }
  return print.size < print.bytes.length ? null : (print.index = indexPrint(print.bytes.buffer));
}

/** Encoded frames handed to the decoder at a time while it catches up. */
const BURST = 8;
/** Frames given and not yet back: more than any decoder holds to put them in order. */
const HELD = 24;
/** Frames decoded ahead of the clock: at first, and at most, for a decoder that holds some back. */
const AHEAD = 3;
const AHEAD_MAX = 8;

/** How much slower than now the rest of a print may come before it is missed. */
const SURE = 1.35;

/**
 * Whether a print can play through from where the clock is: every frame still
 * to come will be here by the time it is due, so it never stops on the way.
 */
export function playsThrough(
  samples: { end: number }[],
  size: number,
  pace: number,
  /** The clock's place in the loop, in frames. */
  at: number,
) {
  return samples.every(({ end }, i) => {
    const spare = Math.max(0, i - at - AHEAD_MAX) / ART_FPS;
    return end <= size || (end - size) * SURE <= pace * spare;
  });
}

/**
 * Plays a print in step with the clock, each frame when it is due. A decoder
 * can only begin at the loop's first frame, so it runs through the ones the
 * clock has passed without showing them; the caller keeps its last frame
 * meanwhile. It begins before the whole print is here, once the rest is sure
 * to come in time. The caller owns each frame it is given.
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
  const play = (print: Print, { config, samples }: ReturnType<typeof indexPrint>) => {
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
    let given = 0;
    decoder = new VideoDecoder({
      output: (frame) => {
        given--;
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
      // Safari counts a frame as off its queue the moment it is given, so the
      // queue alone would let this run on; the frames still out are counted
      // here too.
      let starved = false;
      for (let n = 0; n < BURST && decoder.decodeQueueSize < BURST && given < HELD; n++) {
        // Until the first frame shows, one more each turn: some decoders hold
        // a few back before they give one, and the clock may be waiting for it.
        if (tick > want && (caughtUp || waiting.length || n)) break;
        const i = tick % samples.length;
        const sample = samples[i];
        starved = sample.end > print.size;
        if (starved) break;
        decoder.decode(
          new EncodedVideoChunk({
            type: i === 0 ? "key" : "delta",
            timestamp: Math.round(((tick - i + sample.tick) * 1e6) / ART_FPS),
            data: plainForm(sample),
          }),
        );
        given++;
        tick++;
      }
      const wait = waiting.length ? ((-late(waiting[0]) - 0.5) * 1000) / ART_FPS : 1000 / ART_FPS;
      timer = setTimeout(
        next,
        !starved && (tick <= want || !caughtUp) ? 4 : Math.min(1000 / ART_FPS, Math.max(4, wait)),
      );
    };
    next();
  };
  const come = (print: Print) => {
    // Let go while it waited for its turn: nobody would ever stop it again.
    if (decoder || request.signal.aborted) return;
    const index = indexOf(print);
    if (!index) return;
    const { samples } = index;
    const at = (clock.time * ART_FPS) % samples.length;
    if (playsThrough(samples, print.size, print.pace, at)) play(print, index);
  };
  if (typeof VideoDecoder !== "undefined") {
    const go = () => fetchPrint(url, request.signal, come);
    const print = kept.get(url);
    // One that is whole asks nothing of the line, and waits for no other.
    if (print && print.size === print.bytes.length) void go().catch(stop);
    else turn = turn.then(go).catch(stop);
  }
  return stop;
}
