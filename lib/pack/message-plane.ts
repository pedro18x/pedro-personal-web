import gsap from "gsap";

/**
 * A sent message leaves as a paper plane. The sheet it was written on lifts off
 * the one under it, folds along a dart's real creases, waits in the air for
 * the answer and flies into the sky of the page's picture. If the message was
 * not sent, the same folds run backwards and the sheet lies on the page again.
 *
 * The plane is drawn on a 2D canvas over the page. Every face is flat, so the
 * paper is a handful of polygons, each turned about its crease in space and
 * filled with its own part of the sheet.
 */

type V2 = [number, number];
type V3 = [number, number, number];
/** x' = a·x + c·y + e, y' = b·x + d·y + f, as canvas takes it. */
type Affine = [number, number, number, number, number, number];

export interface MessagePlane {
  /** The folds are done (or the plane is gone): it can take off. */
  folded: Promise<void>;
  fly(): void;
  unfold(): void;
  destroy(): void;
}

/** Durations (s) and sizes (CSS px) of the plane. */
const PLANE = {
  lift: 0.22,
  /** Start and length of each fold. */
  corners: [0.2, 0.36],
  edges: [0.48, 0.34],
  wings: [0.74, 0.34],
  /** Into the picture, and off the top of the window. */
  flight: { far: 1.8, near: 1.35 },
  /** The plane's length in the air, nose to tail. */
  length: { wide: 172, narrow: 128 },
  /** Width over height of the page the words are on, at least. */
  page: 1.8,
  /** Half the body between the wings, as a part of the page's width. */
  keel: 0.085,
  /** Eye to paper: how strongly near parts grow. */
  eye: 1100,
} as const;

/** The ink of the site's other shadows: a warm grey-green, never blue. */
const INK = "24, 33, 23";
const YELLOW = "#f4dc2c";
const YELLOW_RGB: V3 = [244, 220, 44];
/** Towards the light: upper right, in front of the page, as over the cards. */
const LIGHT: V3 = [0.36, -0.52, 0.775];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/* ---------- The sheet and its creases ---------- */

/** One face of the folded plane, in the sheet's own coordinates (nose to +x, centre 0). */
interface Face {
  sheet: V2[];
  centre: V2;
  /** Which half of the sheet: -1 above the middle crease, 1 below it. */
  side: -1 | 1;
  /** In a corner that folds first, and in an edge that folds second. */
  corner: boolean;
  edge: boolean;
  /** Part of the body between the wings. */
  keel: boolean;
  /** Its place in the flat stack, from the bottom. */
  layer: number;
  /** For each side of the polygon: 0 the paper's own edge, else the fold that made it. */
  creases: (0 | 1 | 2 | 3)[];
}

/** The part of a polygon where `keep` is at or above zero. */
function cut(poly: V2[], keep: (p: V2) => number): V2[] {
  const out: V2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const a = keep(p);
    const b = keep(q);
    if (a >= -1e-6) out.push(p);
    if ((a > 1e-6 && b < -1e-6) || (a < -1e-6 && b > 1e-6)) {
      const t = a / (a - b);
      out.push([mix(p[0], q[0], t), mix(p[1], q[1], t)]);
    }
  });
  return out;
}

const area = (p: V2[]) =>
  p.reduce((s, [x, y], i) => {
    const [u, v] = p[(i + 1) % p.length];
    return s + x * v - u * y;
  }, 0) / 2;

/** A sheet of L by B with its nose at (L/2, 0): the faces of a dart. */
function dart(L: number, B: number, keel: number) {
  const nose: V2 = [L / 2, 0];
  const turn = Math.PI / 4;
  const faces: Face[] = [];
  for (const side of [-1, 1] as const) {
    /** Signed distance past a line from the nose at `angle` off the tail. */
    const past =
      (angle: number) =>
      ([x, y]: V2) =>
        side * y * Math.cos(angle) - (nose[0] - x) * Math.sin(angle);
    const mirror = (p: V2, angle: number): V2 => {
      const d = past(angle)(p);
      return [p[0] - 2 * d * Math.sin(angle), p[1] - 2 * d * side * Math.cos(angle)];
    };
    const half: V2[] = [
      [-L / 2, 0],
      [L / 2, 0],
      [L / 2, (side * B) / 2],
      [-L / 2, (side * B) / 2],
    ];
    const first = past(turn);
    const second = past(turn / 2);
    for (const corner of [false, true]) {
      const piece = cut(half, (p) => (corner ? first(p) : -first(p)));
      // Where the piece lies once the corner is down: that is where the second crease crosses it.
      const down = corner ? piece.map((p) => mirror(p, turn)) : piece;
      for (const edge of [false, true]) {
        const strip = cut(down, (p) => (edge ? second(p) : -second(p)));
        const flat = edge ? strip.map((p) => mirror(p, turn / 2)) : strip;
        for (const body of [false, true]) {
          const part = cut(flat, ([, y]) => (body ? keel - side * y : side * y - keel));
          if (part.length < 3 || Math.abs(area(part)) < 0.5) continue;
          // Back through both folds to the sheet.
          let sheet = edge ? part.map((p) => mirror(p, turn / 2)) : part;
          if (corner) sheet = sheet.map((p) => mirror(p, turn));
          const onLine = (p: V2, q: V2, f: (v: V2) => number) =>
            Math.abs(f(p)) < 0.01 && Math.abs(f(q)) < 0.01;
          const creases = sheet.map((p, i): 0 | 1 | 2 | 3 => {
            const n = (i + 1) % sheet.length;
            const q = sheet[n];
            const rim = (v: V2, w: V2) =>
              (Math.abs(Math.abs(v[0]) - L / 2) < 0.01 && Math.abs(v[0] - w[0]) < 0.01) ||
              (Math.abs(Math.abs(v[1]) - B / 2) < 0.01 && Math.abs(v[1] - w[1]) < 0.01);
            if (rim(p, q)) return 0;
            if (onLine(p, q, first)) return 1;
            const pd = corner ? mirror(p, turn) : p;
            const qd = corner ? mirror(q, turn) : q;
            if (onLine(pd, qd, second)) return 2;
            return 3;
          });
          faces.push({
            sheet,
            centre: [
              sheet.reduce((s, p) => s + p[0], 0) / sheet.length,
              sheet.reduce((s, p) => s + p[1], 0) / sheet.length,
            ],
            side,
            corner,
            edge,
            keel: body,
            // Main sheet, its corner on it, then the edge turned over: corner first, sheet on top.
            layer: edge ? (corner ? 2 : 3) : corner ? 1 : 0,
            creases,
          });
        }
      }
    }
  }
  return faces;
}

/** How far each fold is, 0 to 1. */
interface Folds {
  corners: [number, number];
  edges: [number, number];
  wings: number;
}

/** A point of the sheet on the folded paper, in the plane's own space (z towards the eye). */
function foldPoint(p: V2, face: Face, L: number, keel: number, folds: Folds): V3 {
  const at = face.side === -1 ? 0 : 1;
  let q: V3 = [p[0], p[1], 0];
  const about = (angle: number, turn: number) => {
    // Turned over the front about the crease from the nose at `angle`.
    const cx = -Math.cos(angle);
    const cy = face.side * Math.sin(angle);
    const dx = q[0] - L / 2;
    const along = dx * cx + q[1] * cy;
    const nx = Math.sin(angle);
    const ny = face.side * Math.cos(angle);
    const out = dx * nx + q[1] * ny;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const lift = out * s + q[2] * c;
    const flat = out * c - q[2] * s;
    q = [L / 2 + along * cx + flat * nx, along * cy + flat * ny, lift];
  };
  if (face.corner) about(Math.PI / 4, folds.corners[at] * Math.PI);
  if (face.edge) about(Math.PI / 8, folds.edges[at] * Math.PI);
  if (folds.wings > 0) {
    const drop = folds.wings * 1.42;
    const rise = folds.wings * 0.2;
    const off = face.side * q[1];
    const y = face.keel
      ? off * Math.cos(drop) - q[2] * Math.sin(drop)
      : keel * Math.cos(drop) + (off - keel) * Math.cos(rise);
    const z = face.keel
      ? -(keel - off) * Math.sin(drop) + q[2] * Math.cos(drop)
      : (off - keel) * Math.sin(rise) + q[2];
    q = [q[0], face.side * y, z];
  }
  return q;
}

/* ---------- The words on the sheet ---------- */

const canvasOf = (w: number, h: number, scale: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const g = canvas.getContext("2d");
  g?.scale(scale, scale);
  return { canvas, g };
};

/** The sheet's front as it lies on the page: its labels, its rules and what was written. */
function printSheet(sheet: HTMLElement, w: number, h: number, scale: number) {
  const { canvas, g } = canvasOf(w, h, scale);
  if (!g) return canvas;
  const page = sheet.getBoundingClientRect();
  g.textBaseline = "alphabetic";
  /** Takes an element's type, and gives where its text stands in a line from `top`, `tall` high. */
  const type = (style: CSSStyleDeclaration) => {
    g.font = style.font;
    g.fillStyle = style.color;
    if ("letterSpacing" in g) g.letterSpacing = style.letterSpacing;
    const box = g.measureText("x");
    const up = box.fontBoundingBoxAscent;
    const down = box.fontBoundingBoxDescent;
    return (top: number, tall: number) =>
      top + (Math.min(tall, up + down + 8) - up - down) / 2 + up;
  };
  for (const row of sheet.children) {
    const box = row.getBoundingClientRect();
    g.fillStyle = getComputedStyle(row).borderBottomColor;
    g.fillRect(box.left - page.left, box.bottom - page.top - 1, box.width, 1);
    const label = row.querySelector("label");
    const text = label?.firstChild;
    if (label && text) {
      const style = getComputedStyle(label);
      const range = document.createRange();
      range.selectNodeContents(text);
      const r = range.getBoundingClientRect();
      const written = label.textContent ?? "";
      const line = type(style)(r.top - page.top, r.height);
      g.fillText(
        style.textTransform === "uppercase" ? written.toUpperCase() : written,
        r.left - page.left,
        line,
      );
    }
    const field = row.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
    if (!field) continue;
    const at = field.getBoundingClientRect();
    const style = getComputedStyle(field);
    g.save();
    g.beginPath();
    g.rect(at.left - page.left - 1, at.top - page.top, at.width + 2, at.height);
    g.clip();
    g.translate(at.left - page.left, at.top - page.top);
    const stand = type(style);
    if (field instanceof HTMLTextAreaElement) writeLines(g, field, style, stand);
    else {
      // One line, in the middle of its field: `stand` counts from a line's middle when it is 0 high.
      g.fillText(
        field.value,
        parseFloat(style.paddingLeft) - field.scrollLeft,
        at.height / 2 + stand(0, 0),
      );
    }
    g.restore();
  }
  return canvas;
}

/** The message's words, each where the field shows it. */
function writeLines(
  g: CanvasRenderingContext2D,
  field: HTMLTextAreaElement,
  style: CSSStyleDeclaration,
  stand: (top: number, tall: number) => number,
) {
  const copy = document.createElement("div");
  for (const key of [
    "font",
    "letterSpacing",
    "lineHeight",
    "padding",
    "borderWidth",
    "boxSizing",
    "wordBreak",
    "textIndent",
  ] as const)
    copy.style[key] = style[key];
  Object.assign(copy.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${field.offsetWidth}px`,
    borderStyle: "solid",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    visibility: "hidden",
  });
  copy.textContent = field.value;
  document.body.append(copy);
  const node = copy.firstChild;
  if (node) {
    const range = document.createRange();
    // An open keyboard moves even a fixed copy: its words are read from its own corner.
    const corner = copy.getBoundingClientRect();
    /** Writes a piece of the message where it stands; false when it is broken over lines. */
    const write = (at: number, text: string): boolean => {
      range.setStart(node, at);
      range.setEnd(node, at + text.length);
      // Safari counts the end of the line before as part of a line's first word.
      const boxes = [...range.getClientRects()].filter((r) => r.width > 0.1);
      if (boxes.length > 1) return false;
      const [r] = boxes;
      if (!r) return true;
      const y = stand(r.top - corner.top, r.height) - field.scrollTop;
      if (y > -20 && y < field.offsetHeight + 20) g.fillText(text, r.left - corner.left, y);
      return true;
    };
    for (const word of field.value.matchAll(/\S+/g)) {
      if (write(word.index, word[0])) continue;
      let at = word.index;
      for (const letter of word[0]) {
        write(at, letter);
        at += letter.length;
      }
    }
  }
  copy.remove();
}

/** The sheet's back: the kite's yellow, with the print's grain. */
function printBack(w: number, h: number) {
  const { canvas, g } = canvasOf(w, h, 1);
  if (!g) return canvas;
  g.fillStyle = YELLOW;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 26; i++) {
    g.fillStyle = i % 3 ? "rgba(255, 250, 214, 0.55)" : "rgba(226, 142, 24, 0.4)";
    const s = 0.7 + Math.random() * 1.1;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  return canvas;
}

/* ---------- The plane ---------- */

export function foldMessage(sheet: HTMLElement, picture: Element | null): MessagePlane {
  const root = document.createElement("canvas");
  const ctx = root.getContext("2d");
  let finish = () => {};
  const folded = new Promise<void>((done) => (finish = done));
  const start = sheet.getBoundingClientRect();
  if (!ctx || !start.width) {
    finish();
    return { folded, fly() {}, unfold() {}, destroy() {} };
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const vw = document.documentElement.clientWidth;
  // The keyboard may still be open: the page behind it counts too.
  const vh = Math.max(window.innerHeight, document.documentElement.clientHeight);
  root.width = Math.round(vw * dpr);
  root.height = Math.round(vh * dpr);
  root.setAttribute("aria-hidden", "true");
  Object.assign(root.style, {
    position: "fixed",
    inset: "0 auto auto 0",
    width: `${vw}px`,
    height: `${vh}px`,
    pointerEvents: "none",
    // Over the page and its bar.
    zIndex: "10",
  });

  // As it lies, or longer where a dart needs a longer sheet.
  const W = start.width;
  const H = start.height;
  const pageH = Math.max(H, W / PLANE.page);
  const pageW = Math.max(W, pageH / PLANE.page);
  // The nose is at the page's right, or at its top when the page stands.
  const upright = pageH > pageW;
  const L = upright ? pageH : pageW;
  const B = upright ? pageW : pageH;
  const keel = B * PLANE.keel;
  const faces = dart(L, B, keel);
  /** The page's own coordinates (origin top left) to the sheet's, and back as an affine map. */
  const toPage = ([x, y]: V2): V2 =>
    upright ? [y + pageW / 2, pageH / 2 - x] : [x + pageW / 2, y + pageH / 2];

  const words = printSheet(sheet, pageW, pageH, dpr);
  const back = printBack(pageW, pageH);

  const wide = vw >= 600;
  const scale = (wide ? PLANE.length.wide : PLANE.length.narrow) / L;
  /** How far the page has moved since: scrolled, or let down by a closing keyboard. */
  const moved = () => sheet.getBoundingClientRect().top - start.top;
  const heading0 = upright ? -Math.PI / 2 : 0;
  const hoverHeading = -0.42;

  /** Everything that moves, at the first frame's values. */
  const s = {
    lift: 0,
    corner0: 0,
    corner1: 0,
    edge0: 0,
    edge1: 0,
    wings: 0,
    size: 0,
    travel: 0,
    turn: 0,
    idle: 0,
    fly: 0,
  };

  const rest: V2 = [start.left + W / 2, start.top + H / 2];
  const hover: V2 = [
    start.left + W * (wide ? 0.42 : 0.46),
    Math.max(90, start.top + Math.min(H, 220) * 0.4),
  ];

  /**
   * The way out: right, around, and into the picture's sky, or off the top of
   * the window where the picture is out of sight. Chosen at take-off, once a
   * keyboard has closed and the page is where it stays.
   */
  let goal: V2 | null = null;
  let path: [V2, V2, V2, V2] = [hover, hover, hover, hover];
  const plan = () => {
    const by = moved();
    const reach = Math.min(W * 0.62, 460);
    const bar = document.querySelector(".pack-page-bar")?.getBoundingClientRect().bottom ?? 0;
    const view = picture?.getBoundingClientRect();
    if (view && view.width && view.top + view.height * 0.4 > bar + 12) {
      goal = [view.left + view.width * 0.2, view.top + view.height * 0.42 - by];
      path = [
        hover,
        [hover[0] + reach * 1.15, hover[1] - reach * 0.06],
        [goal[0] + reach * 1.2, goal[1] - reach * 0.4],
        goal,
      ];
    } else {
      const top = -140 - by;
      path = [
        hover,
        [hover[0] + reach * 0.7, hover[1] - reach * 0.25],
        [hover[0] + reach * 0.75, mix(top, hover[1], 0.5)],
        [hover[0] + reach * 0.35, top],
      ];
    }
  };
  const bezier = (t: number, k: 0 | 1): number => {
    const [a, b, c, d] = path;
    const u = 1 - t;
    return u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
  };
  const headingAt = (t: number) => {
    const e = 0.004;
    const t0 = Math.max(0, t - e);
    const t1 = Math.min(1, t + e);
    return Math.atan2(bezier(t1, 1) - bezier(t0, 1), bezier(t1, 0) - bezier(t0, 0));
  };

  const began = performance.now();

  const draw = () => {
    const g = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, root.width, root.height);
    const down = moved();

    // Where the paper is, how large, and how it is turned.
    const t = (performance.now() - began) / 1000;
    const bob = s.idle * (1 - clamp01(s.fly * 6));
    let x = mix(rest[0], hover[0], s.travel);
    let y = mix(rest[1], hover[1], s.travel) + Math.sin(t * 3.6) * 3.5 * bob;
    let heading = mix(heading0, hoverHeading, s.turn);
    let roll = s.wings * 0.5 + Math.sin(t * 3.6 + 0.9) * 0.09 * bob;
    let pitch = s.wings * -0.3 + Math.sin(t * 3.6 + 1.8) * 0.05 * bob;
    let size = mix(1, scale, s.size);
    let alpha = 1;
    let height = Math.sin(Math.min(1, s.lift) * (Math.PI / 2));
    if (s.fly > 0) {
      // A short pull back, then away: the path is walked by distance flown.
      const f = s.fly;
      const pull = Math.sin(clamp01(f / 0.12) * Math.PI) * 9;
      const v = clamp01((f - 0.04) / 0.96);
      // Into the distance it slows as it shrinks, and never to a stop.
      const u = goal ? mix(v * v * (3 - 2 * v), v ** 1.5, 0.35) : v ** 1.5;
      const h = headingAt(u);
      const settle = clamp01(f / 0.3);
      let turnBy = h - hoverHeading;
      turnBy = Math.atan2(Math.sin(turnBy), Math.cos(turnBy));
      // The way round is left, over the top: never the short way back.
      if (turnBy > 0.9) turnBy -= Math.PI * 2;
      heading = hoverHeading + turnBy * settle;
      x = bezier(u, 0) - Math.cos(heading) * pull;
      y = bezier(u, 1) - Math.sin(heading) * pull;
      const bend = headingAt(Math.min(1, u + 0.06)) - headingAt(Math.max(0, u - 0.06));
      const lean = Math.atan2(Math.sin(bend), Math.cos(bend));
      roll = mix(0.5, clampAbs(-lean * 2.1, 1.05), settle);
      const far = goal ? clamp01((u - 0.3) / 0.7) : 0;
      pitch = mix(-0.3, -0.55, far);
      size *= mix(1, 0.12, far);
      height = mix(1, 1.8, u);
      if (goal) alpha = 1 - clamp01((u - 0.95) / 0.05);
    }

    const folds: Folds = {
      corners: [s.corner0, s.corner1],
      edges: [s.edge0, s.edge1],
      wings: s.wings,
    };
    const open = clamp01(s.lift);
    const shownW = mix(W, pageW, open);
    const shownH = mix(H, pageH, open);
    const [chx, shx, cpx, spx, crx, srx] = [
      Math.cos(heading),
      Math.sin(heading),
      Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(roll),
      Math.sin(roll),
    ];
    // The middle of what shows stays at (x, y) while the page grows to its full length.
    const mid: V2 = upright
      ? [(pageH - shownH) / 2, -(pageW - shownW) / 2]
      : [-(pageW - shownW) / 2, -(pageH - shownH) / 2];
    const space = (p: V3): V3 => {
      const a = (p[0] - mid[0]) * size;
      const b = (p[1] - mid[1]) * size;
      const c = p[2] * size;
      const b1 = b * crx - c * srx;
      const c1 = b * srx + c * crx;
      const a2 = a * cpx - c1 * spx;
      const c2 = a * spx + c1 * cpx;
      return [a2 * chx - b1 * shx, a2 * shx + b1 * chx, c2];
    };
    const screen = (p: V3): V2 => {
      const k = PLANE.eye / (PLANE.eye - p[2]);
      return [(x + p[0] * k) * dpr, (y + down + p[1] * k) * dpr];
    };

    /** Still a flat page: one shape, as it lay. */
    if (s.corner0 <= 0 && s.corner1 <= 0) {
      g.setTransform(dpr * size, 0, 0, dpr * size, x * dpr, (y + down) * dpr);
      g.rotate(heading - heading0);
      g.translate(-shownW / 2, -shownH / 2);
      g.beginPath();
      // (Safari has round corners only since 16.)
      if (g.roundRect) g.roundRect(0, 0, shownW, shownH, mix(3, 2, open));
      else g.rect(0, 0, shownW, shownH);
      shade(g, height, dpr);
      g.fillStyle = "#ffffff";
      g.fill();
      g.shadowColor = "transparent";
      g.save();
      g.clip();
      g.drawImage(words, 0, 0, pageW, pageH);
      g.restore();
      g.lineWidth = 1 / size;
      g.strokeStyle = `rgba(${INK}, 0.14)`;
      g.stroke();
      return;
    }

    const drawn = faces.map((face) => {
      const at = (p: V2) => space(foldPoint(p, face, L, keel, folds));
      const pts = face.sheet.map(at);
      const o = at(face.centre);
      const u = at([face.centre[0] + 1, face.centre[1]]);
      const v = at([face.centre[0], face.centre[1] + 1]);
      const du: V3 = [u[0] - o[0], u[1] - o[1], u[2] - o[2]];
      const dv: V3 = [v[0] - o[0], v[1] - o[1], v[2] - o[2]];
      const n: V3 = [
        du[1] * dv[2] - du[2] * dv[1],
        du[2] * dv[0] - du[0] * dv[2],
        du[0] * dv[1] - du[1] * dv[0],
      ];
      const len = Math.hypot(...n) || 1;
      return {
        face,
        pts: pts.map(screen),
        o: screen(o),
        u: screen(u),
        v: screen(v),
        front: n[2] > 0,
        light: ((n[2] > 0 ? 1 : -1) * (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])) / len,
        z: o[2],
        /** How far an edge or a corner still stands off the paper under it. */
        up: face.edge
          ? Math.sin(folds.edges[face.side === -1 ? 0 : 1] * Math.PI)
          : face.corner
            ? Math.sin(folds.corners[face.side === -1 ? 0 : 1] * Math.PI)
            : 0,
      };
    });
    // Seen from above the body is under the wings; each part keeps its stack,
    // turned over with it. A strip past upright has its own stack turned over.
    const part = (d: (typeof drawn)[number]) => (d.face.keel ? 0 : 1);
    const depth = new Map<string, number>();
    for (const d of drawn) {
      const key = `${part(d)}${d.face.side}`;
      depth.set(key, Math.max(depth.get(key) ?? -Infinity, d.z));
    }
    const over = crx * cpx >= 0;
    const place = (d: (typeof drawn)[number]) => {
      let layer = d.face.layer;
      // Until an edge is past upright its own sheet is still the lowest.
      if (d.face.edge && folds.edges[d.face.side === -1 ? 0 : 1] < 0.5)
        layer = d.face.corner ? 2 : 0;
      return over ? layer : -layer;
    };
    drawn.sort((a, b) => {
      if (folds.wings > 0) {
        const pa = part(a);
        const pb = part(b);
        if (pa !== pb) return over ? pa - pb : pb - pa;
        if (a.face.side !== b.face.side)
          return (depth.get(`${pa}${a.face.side}`) ?? 0) - (depth.get(`${pb}${b.face.side}`) ?? 0);
      }
      return place(a) - place(b);
    });

    g.globalAlpha = alpha;
    const outline = (pts: V2[]) => {
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
    };
    // Its shadow on the page: the whole shape at once, thrown from off the canvas.
    g.save();
    const away = root.width * 2;
    g.beginPath();
    for (const d of drawn) {
      outline((area(d.pts) < 0 ? [...d.pts].reverse() : d.pts).map(([px, py]) => [px - away, py]));
    }
    shade(g, height * Math.min(1, size / scale + 0.15), dpr, away);
    g.fillStyle = "#000";
    g.fill();
    g.restore();

    /** The shadow a raised corner or edge throws on the paper under it, all of its faces at once. */
    const thrown = new Set<number>();
    const throwShadow = (side: number) => {
      thrown.add(side);
      const raised = drawn.filter((d) => d.face.side === side && d.up > 0.02);
      const up = Math.max(...raised.map((d) => d.up));
      g.save();
      g.beginPath();
      for (const d of raised)
        outline(
          (area(d.pts) < 0 ? [...d.pts].reverse() : d.pts).map(([px, py]) => [px - away, py]),
        );
      g.shadowColor = `rgba(${INK}, ${0.22 * up * alpha})`;
      g.shadowBlur = (3 + 18 * up) * dpr;
      g.shadowOffsetX = away - 4 * up * dpr;
      g.shadowOffsetY = 7 * up * dpr;
      g.fill();
      g.restore();
    };

    for (const d of drawn) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (d.up > 0.02 && !thrown.has(d.face.side)) throwShadow(d.face.side);
      g.beginPath();
      outline(d.pts);
      const dark = clamp01(LIGHT[2] - d.light) * 0.5;
      // The face's own colour a hair wider under it, as dark as the face will be,
      // so no seam shows between faces in one plane, turning or not.
      g.lineWidth = 0.7 * dpr;
      g.lineJoin = "round";
      g.strokeStyle = shaded(d.front ? [255, 255, 255] : YELLOW_RGB, dark);
      g.stroke();
      g.fillStyle = d.front ? "#ffffff" : YELLOW;
      g.fill();
      g.save();
      g.clip();
      // The face's own part of the sheet, laid in its plane.
      const c = toPage(d.face.centre);
      const ex: V2 = [d.u[0] - d.o[0], d.u[1] - d.o[1]];
      const ey: V2 = [d.v[0] - d.o[0], d.v[1] - d.o[1]];
      const m: Affine = upright
        ? [ey[0], ey[1], -ex[0], -ex[1], 0, 0]
        : [ex[0], ex[1], ey[0], ey[1], 0, 0];
      m[4] = d.o[0] - m[0] * c[0] - m[2] * c[1];
      m[5] = d.o[1] - m[1] * c[0] - m[3] * c[1];
      g.setTransform(...m);
      g.imageSmoothingQuality = "high";
      g.drawImage(d.front ? words : back, 0, 0, pageW, pageH);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (dark > 0.004) {
        g.fillStyle = `rgba(${INK}, ${dark})`;
        g.fill();
      }
      g.restore();
      // The paper's edge, and each crease once it has been made.
      const at = d.face.side === -1 ? 0 : 1;
      const made = [1, folds.corners[at], folds.edges[at], folds.wings];
      d.pts.forEach((p, i) => {
        const kind = d.face.creases[i];
        const q = d.pts[(i + 1) % d.pts.length];
        const ink = (kind ? 0.2 : 0.24) * clamp01(made[kind] * 2);
        if (ink < 0.01) return;
        g.beginPath();
        g.moveTo(...p);
        g.lineTo(...q);
        g.lineWidth = Math.min(1, 0.45 + size / scale / 2) * dpr * 0.8;
        g.strokeStyle = `rgba(${INK}, ${ink})`;
        g.stroke();
      });
    }
    g.globalAlpha = 1;
  };

  // The marks under misspelt words would stay behind on the next sheet.
  const misspelt = [...sheet.querySelectorAll("textarea")];
  let gone = false;
  const destroy = () => {
    if (gone) return;
    gone = true;
    fold.kill();
    flight?.kill();
    gsap.ticker.remove(draw);
    root.remove();
    delete sheet.dataset.lifted;
    for (const field of misspelt) field.spellcheck = true;
    finish();
  };

  const [cornersAt, cornersFor] = PLANE.corners;
  const [edgesAt, edgesFor] = PLANE.edges;
  const [wingsAt, wingsFor] = PLANE.wings;
  const end = wingsAt + wingsFor;
  const fold = gsap
    .timeline({ onComplete: finish, onReverseComplete: destroy })
    .to(s, { lift: 1, duration: PLANE.lift, ease: "power2.out" }, 0)
    .to(s, { size: 1, duration: end, ease: "power2.inOut" }, 0)
    .to(s, { travel: 1, duration: end, ease: "power2.inOut" }, 0)
    .to(s, { corner0: 1, duration: cornersFor, ease: "power2.inOut" }, cornersAt)
    .to(s, { corner1: 1, duration: cornersFor, ease: "power2.inOut" }, cornersAt + 0.06)
    .to(s, { edge0: 1, duration: edgesFor, ease: "power2.inOut" }, edgesAt)
    .to(s, { edge1: 1, duration: edgesFor, ease: "power2.inOut" }, edgesAt + 0.05)
    .to(s, { wings: 1, duration: wingsFor, ease: "power2.inOut" }, wingsAt)
    .to(s, { turn: 1, duration: end - 0.3, ease: "power2.inOut" }, 0.3)
    .to(s, { idle: 1, duration: 0.3, ease: "none" }, end - 0.3);
  let flight: gsap.core.Tween | undefined;

  (sheet.closest(".pack-page") ?? document.body).append(root);
  sheet.dataset.lifted = "";
  for (const field of misspelt) field.spellcheck = false;
  draw();
  gsap.ticker.add(draw);

  return {
    folded,
    fly() {
      if (gone || flight) return;
      fold.progress(1);
      plan();
      flight = gsap.to(s, {
        fly: 1,
        duration: goal ? PLANE.flight.far : PLANE.flight.near,
        ease: "none",
        onComplete: destroy,
      });
    },
    unfold() {
      if (gone || flight) return;
      // Turned back before its first frame, a timeline never says it has ended.
      if (!fold.time()) return destroy();
      fold.timeScale(1.5).reverse();
    },
    destroy,
  };
}

/** Paper of this colour with `dark` of the ink over it. */
const shaded = (paper: V3, dark: number) =>
  `rgb(${paper.map((c, i) => Math.round(mix(c, [24, 33, 23][i], dark))).join(" ")})`;

const clampAbs = (v: number, most: number) => Math.min(most, Math.max(-most, v));

/** The shadow of paper `height` (0 on the page, 1 in the air) above it. */
function shade(g: CanvasRenderingContext2D, height: number, dpr: number, away = 0) {
  g.shadowColor = `rgba(${INK}, ${0.05 + 0.13 * Math.min(1, height)})`;
  g.shadowBlur = (2 + 26 * height) * dpr;
  // Down and to the left, as the cards' shadows fall.
  g.shadowOffsetX = away - 11 * height * dpr;
  g.shadowOffsetY = (1 + 20 * height) * dpr;
}
