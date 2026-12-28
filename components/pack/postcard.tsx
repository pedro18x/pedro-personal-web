"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, PenLine, Play, SkipForward, Undo2 } from "lucide-react";
import { PageLinks } from "@/components/pack/collection-tools";
import { ShareLink } from "@/components/pack/share-link";
import { PageSound } from "@/components/pack/sound-toggle";
import { towardCards, useCardsAhead } from "@/components/pack/cards-ahead";
import {
  printFlight,
  decodeFlight,
  encodeFlight,
  isTall,
  MAX_STROKES,
  type Flight,
  type Point,
} from "@/lib/pack/flight";
import { giveFocus } from "@/lib/give-focus";
import { readArtPaused } from "@/lib/pack/dealt";
import type { Rig } from "@/lib/pack/rig";
import { Sky, glide, movePrint, rest } from "./sky";
import type { KiteRow } from "./kite-link";
import { openKiteRow } from "./kite-row";
import "./postcard.css";

const COPIED = "Link copied.";

/** A drawing in the making: the lines of each press, which Undo takes back together. */
type Drawing = Flight[];

/**
 * A visitor's own drawing stays for the visit: put down and picked up again,
 * or over a refresh. Only a share ever puts it in a link.
 */
function kept(key: string) {
  const own = {
    drawing: [] as Drawing,
    keep(drawing: Drawing) {
      own.drawing = drawing;
      try {
        if (drawing.length) sessionStorage.setItem(key, JSON.stringify(drawing));
        else sessionStorage.removeItem(key);
      } catch {
        /* no storage: it stays until the page goes */
      }
    },
  };
  try {
    own.drawing = JSON.parse(sessionStorage.getItem(key) ?? "[]");
  } catch {}
  return own;
}
const onCard = kept("kite-card");
/** The drawing on a page of its own (SENT in app/postcard/page.tsx reads it too). */
const onPage = kept("kite-page");

type Inline = {
  /** Set where the drawing is on the card itself: its paper is laid over the reverse. */
  rig?: Rig;
  /** Set where it opens in the list. */
  row?: KiteRow;
  onClose: () => void;
  /** Called as the sheet starts to open, and to close. The same function on every render. */
  onMove: (opens: boolean) => void;
  /** The visitor has paused the artwork: the kite hangs still. */
  paused?: boolean;
};

/** The print near the size it is shown at: a screen of one dot a pixel would thin it out. */
function fit(print: HTMLCanvasElement, surface: HTMLElement): HTMLCanvasElement {
  if (surface.clientWidth * devicePixelRatio * 1.6 > print.width) return print;
  const half = document.createElement("canvas");
  half.width = print.width / 2;
  half.height = print.height / 2;
  const ctx = half.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(print, 0, 0, half.width, half.height);
  return half;
}

/** The buttons of a drawing go as it does, a moment behind the press. */
function fadeButtons(row: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const gone = row.cloneNode(true) as HTMLElement;
  gone.inert = true;
  gone.setAttribute("aria-hidden", "true");
  gone.dataset.gone = "";
  gone.style.width = `${row.offsetWidth}px`;
  row.after(gone);
  const fade = gone.animate({ opacity: [1, 0] }, { duration: 120, easing: "ease-out" });
  fade.onfinish = fade.oncancel = () => gone.remove();
}

export function Postcard({ inline }: { inline?: Inline }) {
  const rig = inline?.rig;
  const row = inline?.row;
  const onMove = inline?.onMove;
  const print = useRef<HTMLDivElement>(null);
  // The cards are one tap away from a drawing opened on its own.
  const alone = !inline;
  const [strokes, setStrokes] = useState<Drawing>(() => (alone ? [] : onCard.drawing));
  const [received, setReceived] = useState(false);
  const [still, setStill] = useState<boolean>();
  /** On a page of its own: paused over the cards, as this visit left them. */
  const [held, setHeld] = useState(false);
  useCardsAhead(alone ? "/?card=interests" : null);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState("");
  const endReplay = useCallback(() => setPlaying(false), []);
  const paper = useRef<SVGSVGElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  /** The paper has been cleared: its words wait for the kite to be back up. */
  const [cleared, setCleared] = useState(false);
  const lines = useMemo(
    () => (received ? strokes.flat() : printFlight(strokes.flat())),
    [received, strokes],
  );
  // On the card there is paper up to its own words. A drawing that has used it
  // brings it along, and the paper keeps its size as long as it is out.
  const [tall, setTall] = useState(() => !!rig || isTall(strokes.flat()));
  const empty = !lines.length;
  const full = lines.length === MAX_STROKES;

  /** What the visitor has drawn: on the paper, and kept. */
  function own(drawing: Drawing) {
    setStrokes(drawing);
    (alone ? onPage : onCard).keep(drawing);
  }

  useLayoutEffect(() => {
    if (alone) return;
    const surface = print.current!;
    const focusPaper = () => {
      if (onCard.drawing.flat().length === MAX_STROKES) {
        giveFocus(surface.parentElement?.querySelector("button"));
      } else giveFocus(paper.current);
    };
    if (!rig) {
      focusPaper();
      if (!row) return;
      // A drawing that was kept has its kite in the air already.
      rest(paper.current!, printFlight(onCard.drawing.flat()));
      const opened = openKiteRow(surface.parentElement!, row.link, () => !onCard.drawing.length);
      const cue = requestAnimationFrame(() => onMove?.(true));
      row.close = (done) => {
        if (!surface.dataset.closing) onMove?.(false);
        surface.dataset.closing = "true";
        opened.close(done);
      };
      return () => {
        cancelAnimationFrame(cue);
        row.close = null;
        opened.leave();
      };
    }
    let stop: (() => void) | undefined;
    rig.kite.lead = null;
    const sheet: NonNullable<Rig["kite"]["paper"]> = {
      surface,
      seat: { x: 0, y: 0, near: 1 },
      // The card's own kite stays until its likeness is surely on screen.
      over: true,
      reveal(print) {
        if (print) surface.querySelector(".flight-shore")!.replaceChildren(fit(print, surface));
        focusPaper();
        onMove?.(true);
        const { flight } = rig.kite;
        const lines = printFlight(onCard.drawing.flat());
        if (flight) stop = movePrint(surface, lines, flight, seat, undefined, () => cover(true));
        rig.kite.grow?.(true, 0.6, glide);
        requestAnimationFrame(() => {
          sheet.over = false;
          rig.kite.wake?.();
        });
      },
      close(done) {
        const { flight } = rig.kite;
        if (!surface.dataset.ready || !flight) return done();
        if (surface.dataset.closing) return;
        surface.dataset.closing = "true";
        onMove?.(false);
        stop?.();
        cover(false);
        rig.kite.grow?.(false, 0.44, glide);
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        // The card's own kite is up before the paper goes.
        const leave = () => {
          sheet.over = true;
          rig.kite.wake?.();
          const end = surface.animate(
            { opacity: still ? 0 : 1 },
            { duration: still ? 180 : 34, fill: "forwards" },
          );
          end.onfinish = done;
          stop = () => end.cancel();
        };
        if (still) leave();
        else stop = movePrint(surface, printFlight(onCard.drawing.flat()), flight, seat, leave);
      },
    };
    const seat = () => sheet.seat;
    const cover = (covered: boolean) => {
      rig.kite.covered = covered;
      rig.kite.wake?.();
    };
    let gone = false;
    const sail = new Image();
    sail.src = "/backs/kite-lit.webp";
    void sail
      .decode()
      .catch(() => {})
      .then(() => {
        if (gone) return;
        rig.kite.paper = sheet;
        rig.kite.wake?.();
      });
    return () => {
      gone = true;
      stop?.();
      cover(false);
      rig.kite.grow?.(false, 0);
      rig.kite.drawn = false;
      rig.kite.paper = null;
      delete surface.dataset.ready;
    };
  }, [alone, rig, row, onMove]);

  useLayoutEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function readPreference() {
      setStill(motion.matches);
      if (motion.matches) setPlaying(false);
    }
    function readLink() {
      // A swipe on a phone has shown the paper it goes to: it is simply there.
      const { dataset } = document.documentElement;
      const shown = dataset.swiped === "1";
      delete dataset.swiped;
      if (shown) paper.current!.dataset.landed = "";
      const code = location.hash.slice(1);
      const drawing = decodeFlight(code);
      const next = drawing ? [drawing] : onPage.drawing;
      // The visitor's own is there as it was left, too.
      if (!drawing && next.length) paper.current!.dataset.landed = "";
      setStrokes(next);
      if (isTall(next.flat())) setTall(true);
      setReceived(!!drawing);
      setPlaying(!!drawing && !motion.matches && !shown);
      setNotice(code && !drawing ? "Incomplete link." : "");
      delete dataset.sent;
    }
    readPreference();
    motion.addEventListener("change", readPreference);
    if (alone) {
      setHeld(readArtPaused());
      readLink();
      window.addEventListener("hashchange", readLink);
    }
    return () => {
      motion.removeEventListener("change", readPreference);
      window.removeEventListener("hashchange", readLink);
    };
  }, [alone]);

  useEffect(() => {
    if (notice !== COPIED) return;
    const id = setTimeout(() => setNotice(""), 2600);
    return () => clearTimeout(id);
  }, [notice]);

  function draw(stroke: Point[], more?: boolean) {
    own(more ? [...strokes.slice(0, -1), [...strokes.at(-1)!, stroke]] : [...strokes, [stroke]]);
    setNotice("");
    setPlaying(false);
  }

  function fresh() {
    // A step of its own: the browser's Back brings the friend's drawing again.
    if (received) history.pushState(history.state, "", "/postcard");
    // What the visitor drew before looking at the friend's is there as it was left.
    const mine = received ? onPage.drawing : [];
    if (mine.length) paper.current!.dataset.landed = "";
    if (isTall(mine.flat())) setTall(true);
    fadeButtons(actions.current!);
    setCleared(!mine.length);
    own(mine);
    setReceived(false);
    setPlaying(false);
    setNotice("");
    requestAnimationFrame(() => giveFocus(paper.current));
  }

  const editor = (
    <div
      className={
        rig ? "flight-table flight-card" : inline ? "flight-table flight-list" : "flight-table"
      }
    >
      <div className="flight-print" ref={print}>
        {/* The card's own print, in the inks it is lit in: the bay closes on it. */}
        {rig && <div className="flight-shore" aria-hidden="true" />}
        <Sky
          paper={paper}
          lines={lines}
          playing={playing}
          readOnly={received || full}
          onCard={!!rig}
          tall={tall}
          still={still !== false || held || inline?.paused}
          onStroke={draw}
          onEnd={endReplay}
        />
        {empty && (
          <span className="flight-invitation" data-late={cleared || undefined} aria-hidden="true">
            Drag to draw
          </span>
        )}
      </div>
      <div className="flight-tools">
        {empty && (
          <span className="flight-keys" aria-hidden="true">
            Arrows move · Space draws
          </span>
        )}
        <p className="flight-notice" role="status">
          {notice || (full && !received ? "Undo to draw more." : "")}
        </p>
        <div className="flight-actions" data-late={(cleared && empty) || undefined} ref={actions}>
          {inline && (
            <button
              type="button"
              aria-label="Back to card"
              title="Back to card"
              className="pack-pill flight-back"
              onClick={inline.onClose}
            >
              <ArrowLeft size={17} aria-hidden />
              {empty && "Back to card"}
            </button>
          )}
          {!empty && (
            <>
              {!received && (
                <button
                  type="button"
                  className="pack-pill"
                  onClick={() => {
                    if (strokes.length === 1) return fresh();
                    setPlaying(false);
                    setNotice("");
                    own(strokes.slice(0, -1));
                  }}
                >
                  <Undo2 size={16} aria-hidden /> <span>Undo</span>
                </button>
              )}
              {!still && (
                <button
                  type="button"
                  className="pack-pill"
                  data-replay={playing ? "skip" : ""}
                  aria-label={playing ? "Skip" : "Replay"}
                  onClick={() => setPlaying(!playing)}
                >
                  {playing ? <SkipForward size={15} aria-hidden /> : <Play size={15} aria-hidden />}
                  <span className="pack-swap" aria-hidden="true">
                    <span data-shown={playing ? "0" : "1"}>Replay</span>
                    <span data-shown={playing ? "1" : "0"}>Skip</span>
                  </span>
                </button>
              )}
              {received ? (
                <button className="pack-pill pack-pill-primary" type="button" onClick={fresh}>
                  <PenLine size={15} aria-hidden />
                  Draw your own
                </button>
              ) : (
                <ShareLink
                  href={"/postcard#" + encodeFlight(lines)}
                  className="pack-pill pack-pill-primary"
                  title="A flight for you"
                  onSent={(copied) => setNotice(copied ? COPIED : "")}
                >
                  Share replay
                </ShareLink>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
  if (inline) return editor;

  return (
    <main className="postcard">
      <header id="page-bar" className="page-bar">
        <span className="pack-tools">
          <Link
            className="plain press pack-tool"
            prefetch={false}
            href="/?card=interests"
            onClick={towardCards}
          >
            <ArrowLeft size={15} aria-hidden />
            {received ? (
              <>
                <span className="max-sm:sr-only">See the cards</span>
                <span className="sm:hidden" aria-hidden>
                  Cards
                </span>
              </>
            ) : (
              <span>
                Back<span className="max-sm:sr-only"> to the cards</span>
              </span>
            )}
          </Link>
          <PageLinks />
          <PageSound />
        </span>
      </header>
      <h1 className="sr-only">{received ? "A flight for you." : "Draw with the kite."}</h1>
      {editor}
    </main>
  );
}
