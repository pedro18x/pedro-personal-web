import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ProjectItem } from "@/lib/content";
import { useLean } from "@/lib/pack/lean";
import { useScrub } from "@/lib/pack/scrub";
import { PackAtRest } from "./pack-at-rest";

/**
 * The projects, shown at work instead of described: each picture is moved by
 * the page's own scroll (lib/pack/scrub.ts), so it plays at the reader's pace
 * and backwards too. Pointed at or pressed, each answers (lib/pack/lean.ts).
 */
export function ProjectFigure({ kind }: { kind: ProjectItem["art"] }) {
  if (kind === "city") return <CityDive />;
  if (kind === "ruling") return <Ruling />;
  return <OwnPack />;
}

/* ---------- earthToPixels: from the whole city down to its pixels ---------- */

/**
 * The project's own map, cut into six nested pictures. Each covers what the
 * one before shows after coming DIVE_STEP times closer, all around one point
 * that stays put (.figure-dive's transform-origin), so the seams never show.
 */
const DIVE = 29.515;
const DIVE_LEGS = 5;
const DIVE_STEP = DIVE ** (1 / DIVE_LEGS);

function CityDive() {
  const box = useRef<HTMLElement>(null);
  const layers = useRef<(HTMLImageElement | null)[]>([]);
  const loaded = useRef<boolean[]>([]);
  // Nothing shows before the whole city does. The rest follows it, so a page
  // that opens on this picture's line has its own first.
  const [open, setOpen] = useState(false);
  useLean(box);

  const nudge = useScrub(box, {
    still: 0.56,
    // Never closer than the sharpest picture that has arrived.
    limit: () => {
      const missing = Array.from({ length: DIVE_LEGS + 1 }, (_, k) => k).find(
        (k) => !loaded.current[k],
      );
      return missing === undefined ? 2 : missing / DIVE_LEGS;
    },
    draw: (at) => {
      const leg = at * DIVE_LEGS;
      layers.current.forEach((img, k) => {
        if (!img) return;
        const past = leg - k;
        // The next picture fades in over the first bit of its leg, then hides this one.
        const over = past < 1.3 || k === DIVE_LEGS || !loaded.current[k + 1];
        const shown = k === 0 ? over : past > 0 && over;
        img.style.visibility = shown ? "visible" : "hidden";
        if (!shown) return;
        img.style.transform = `scale(${DIVE_STEP ** past})`;
        img.style.opacity = k === 0 ? "1" : String(Math.min(1, past / 0.28));
      });
    },
  });

  useEffect(() => {
    let gone = false;
    layers.current.forEach((img, k) => {
      if (!img) return;
      const ready = () =>
        img
          .decode()
          .then(() => {
            if (gone) return;
            loaded.current[k] = true;
            setOpen(true);
            nudge();
          })
          // A browser that cannot read the picture stays at the last one it could.
          .catch(() => {});
      if (img.complete && img.naturalWidth) ready();
      else img.addEventListener("load", ready, { once: true });
    });
    return () => {
      gone = true;
    };
  }, [nudge, open]);

  return (
    <figure
      ref={box}
      className="project-figure"
      role="img"
      aria-label="João Pessoa in pixel art, from the whole city down to the round hotel on the beach"
    >
      <span className="figure-dive" data-open={open || undefined}>
        {Array.from({ length: open ? DIVE_LEGS + 1 : 1 }, (_, k) => (
          <picture key={k}>
            <source media="(max-width: 639px)" srcSet={`/projects/city-tall-${k}.avif`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={(el) => {
                layers.current[k] = el;
              }}
              src={`/projects/city-wide-${k}.avif`}
              // The last one is the map at its own full size, and no larger.
              srcSet={`/projects/city-wide-${k}.avif 1600w, /projects/city-wide-${k}@2x.avif ${k === DIVE_LEGS ? 1700 : 2560}w`}
              sizes="min(100vw - 48px, 64rem)"
              alt=""
              width={1600}
              height={900}
              loading="lazy"
              fetchPriority={k === 0 ? "high" : "low"}
              decoding="async"
            />
          </picture>
        ))}
      </span>
    </figure>
  );
}

/* ---------- The thesis: a ruling that contradicts itself ---------- */

/** A made-up ruling, after the examples in the thesis's own annotation guide. */
const RULING = [
  "The appeal is granted.",
  "The lease was in force in 2020.",
  "Rent is due from January to March.",
  "The tenant paid in January.",
  "The lease had ended in 2019.",
  "Rent is due from January to December.",
  "The appeal is denied.",
];

/**
 * Which sentences cannot both be true, when each pair is found, and how far
 * out its tie runs. The marker crosses the first sentence, follows the tie
 * round, and comes back over the second. The last is done while the picture
 * still has a fifth of its way to go: with the whole project in the window.
 */
const PAIRS = [
  { a: 1, b: 4, ink: "sun", from: 0.2, out: 34 },
  { a: 2, b: 5, ink: "sea", from: 0.38, out: 60 },
  { a: 0, b: 6, ink: "coral", from: 0.56, out: 88 },
] as const;

const pairOf = (row: number) => PAIRS.findIndex((p) => p.a === row || p.b === row);

function Ruling() {
  const box = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  useLean(box);
  useScrub(box, {
    still: 1,
    draw: (at) => box.current?.style.setProperty("--p", at.toFixed(4)),
  });

  // Pointing at a sentence singles out its pair. The whole entry is one link,
  // laid over the picture, so the row comes from the pointer's height.
  useEffect(() => {
    const figure = box.current;
    const entry = figure?.closest("article");
    if (!figure || !entry || !matchMedia("(hover: hover)").matches) return;
    const point = (e: globalThis.PointerEvent) => {
      const r = list.current?.getBoundingClientRect();
      if (!r) return;
      const row = Math.floor(((e.clientY - r.top) / r.height) * RULING.length);
      const inside = e.clientX > r.left && e.clientX < r.right;
      const pair = inside ? pairOf(row) : -1;
      if (pair < 0) delete figure.dataset.pair;
      else figure.dataset.pair = String(pair);
    };
    const leave = () => delete figure.dataset.pair;
    entry.addEventListener("pointermove", point);
    entry.addEventListener("pointerleave", leave);
    return () => {
      entry.removeEventListener("pointermove", point);
      entry.removeEventListener("pointerleave", leave);
    };
  }, []);

  const y = (row: number) => row * 100 + 50;
  return (
    <figure
      ref={box}
      className="project-figure figure-ruling"
      role="img"
      aria-label="A made-up ruling whose sentences contradict each other in pairs: granted and denied, in force in 2020 and ended in 2019, January to March and January to December"
    >
      <span className="ruling-sheet" data-under="" />
      <span className="ruling-sheet">
        <ol ref={list}>
          {RULING.map((sentence, row) => {
            const pair = PAIRS[pairOf(row)];
            return (
              <li
                key={sentence}
                data-ink={pair?.ink}
                data-pair={pair ? pairOf(row) : undefined}
                data-back={pair?.b === row ? "" : undefined}
                style={pair && ({ "--from": pair.from } as CSSProperties)}
              >
                <span className="ruling-words">{sentence}</span>
              </li>
            );
          })}
        </ol>
        <svg
          className="ruling-ties"
          viewBox={`0 0 100 ${RULING.length * 100}`}
          preserveAspectRatio="none"
          fill="none"
        >
          {PAIRS.map((pair, i) => {
            const [top, bottom, out] = [y(pair.a), y(pair.b), pair.out];
            const bend = 46;
            return (
              <path
                key={pair.ink}
                data-ink={pair.ink}
                data-pair={i}
                pathLength={1}
                vectorEffect="non-scaling-stroke"
                style={{ "--from": pair.from } as CSSProperties}
                d={`M0 ${top}H${out - 20}Q${out} ${top} ${out} ${top + bend}V${bottom - bend}Q${out} ${bottom} ${out - 20} ${bottom}H0`}
              />
            );
          })}
        </svg>
      </span>
    </figure>
  );
}

/* ---------- This site: the pack and its five cards ---------- */

function OwnPack() {
  const box = useRef<HTMLElement>(null);
  useLean(box);
  useScrub(box, {
    still: 1,
    draw: (at) => box.current?.style.setProperty("--p", at.toFixed(4)),
  });
  return (
    <figure
      ref={box}
      className="project-figure figure-pack"
      role="img"
      aria-label="The pack this site opens with, and its five cards"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={n}
          className="figure-card"
          style={{ "--n": n - 3, "--late": Math.abs(n - 3) } as CSSProperties}
          src={`/projects/card-${n}.webp`}
          srcSet={`/projects/card-${n}.webp 400w, /projects/card-${n}@2x.webp 504w`}
          sizes="(max-width: 639px) 33vw, min(19vw, 195px)"
          alt=""
          width={400}
          height={559}
          loading="lazy"
          decoding="async"
        />
      ))}
      <PackAtRest
        className="figure-pouch"
        width={780}
        height={780}
        loading="lazy"
        decoding="async"
      />
    </figure>
  );
}
