"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { ArrowLeft, PenLine, Play, RotateCcw, SkipForward, Undo2 } from "lucide-react";
import { Identity, PageLinks } from "@/components/pack/collection-tools";
import { ShareLink } from "@/components/pack/share-link";
import { fetchCardsAhead, towardCards } from "@/components/pack/cards-ahead";
import { PalmShade } from "@/components/pack/palm-shade";
import {
  printFlight,
  decodeFlight,
  encodeFlight,
  MAX_STROKES,
  type Flight,
  type Point,
} from "@/lib/pack/flight";
import type { Rig } from "@/lib/pack/rig";
import { Sky, movePrint } from "./sky";
import "./postcard.css";

type Inline = {
  rig?: Rig;
  draft: MutableRefObject<Flight>;
  onClose: () => void;
};

export function Postcard({ inline }: { inline?: Inline }) {
  const rig = inline?.rig;
  const draft = inline?.draft;
  const print = useRef<HTMLDivElement>(null);
  const [strokes, setStrokes] = useState<Flight>(() => draft?.current ?? []);
  const [received, setReceived] = useState(false);
  const [still, setStill] = useState(false);
  // The cards are one tap away from a drawing opened on its own.
  const alone = !inline;
  useEffect(() => (alone ? fetchCardsAhead() : undefined), [alone]);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState("");
  const endReplay = useCallback(() => setPlaying(false), []);
  const paper = useRef<SVGSVGElement>(null);
  const lines = useMemo(() => (received ? strokes : printFlight(strokes)), [received, strokes]);
  const empty = !lines.length;
  const full = lines.length === MAX_STROKES;

  useLayoutEffect(() => {
    if (draft) draft.current = strokes;
  }, [draft, strokes]);

  useLayoutEffect(() => {
    if (!draft) return;
    const surface = print.current!;
    const focusPaper = () => {
      if (draft.current.length === MAX_STROKES) {
        surface.parentElement
          ?.querySelector<HTMLButtonElement>("button")
          ?.focus({ preventScroll: true });
      } else paper.current?.focus({ preventScroll: true });
    };
    if (!rig) {
      focusPaper();
      surface.scrollIntoView({ block: "center", behavior: "instant" });
      return;
    }
    let stop: (() => void) | undefined;
    rig.kite.lead = null;
    rig.kite.paper = {
      surface,
      reveal() {
        focusPaper();
        if (!draft.current.length) stop = movePrint(paper.current!, rig.kite.flight);
      },
      close(done) {
        if (!surface.dataset.ready) return done();
        if (surface.dataset.closing) return;
        surface.dataset.closing = "true";
        stop?.();
        stop = movePrint(paper.current!, rig.kite.flight, done);
      },
    };
    return () => {
      stop?.();
      rig.kite.paper = null;
      delete surface.dataset.ready;
    };
  }, [draft, rig]);

  useLayoutEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function readPreference() {
      setStill(motion.matches);
      if (motion.matches) setPlaying(false);
    }
    function readLink() {
      const code = location.hash.slice(1);
      const drawing = decodeFlight(code);
      setStrokes(drawing || []);
      setReceived(!!drawing);
      setPlaying(!!drawing && !motion.matches);
      setNotice(code && !drawing ? "Incomplete link." : "");
    }
    readPreference();
    motion.addEventListener("change", readPreference);
    if (!draft) {
      readLink();
      window.addEventListener("hashchange", readLink);
    }
    return () => {
      motion.removeEventListener("change", readPreference);
      window.removeEventListener("hashchange", readLink);
    };
  }, [draft]);

  function draw(stroke: Point[]) {
    setStrokes([...strokes, stroke]);
    setNotice("");
    setPlaying(false);
  }

  function fresh() {
    if (received) history.replaceState(history.state, "", "/postcard");
    setStrokes([]);
    setReceived(false);
    setPlaying(false);
    setNotice("");
    requestAnimationFrame(() => paper.current?.focus({ preventScroll: true }));
  }

  const editor = (
    <div
      className={
        rig ? "flight-table flight-card" : inline ? "flight-table flight-list" : "flight-table"
      }
    >
      <div className="flight-print" ref={print}>
        <Sky
          paper={paper}
          lines={lines}
          playing={playing}
          readOnly={received || full}
          onStroke={draw}
          onEnd={endReplay}
        />
        {empty && (
          <span className="flight-invitation" aria-hidden="true">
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
        <div className="flight-actions">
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
                    if (lines.length === 1) return fresh();
                    setPlaying(false);
                    setNotice("");
                    setStrokes(strokes.slice(0, -1));
                  }}
                >
                  <Undo2 size={16} aria-hidden /> <span>Undo</span>
                </button>
              )}
              {!still && (
                <button
                  type="button"
                  className="pack-pill"
                  data-replay=""
                  aria-label={playing ? "Skip" : "Replay"}
                  onClick={() => setPlaying(!playing)}
                >
                  {playing ? (
                    <SkipForward size={15} aria-hidden />
                  ) : inline ? (
                    <Play size={15} aria-hidden />
                  ) : (
                    <RotateCcw size={15} aria-hidden />
                  )}
                  <span className="pack-swap" aria-hidden="true">
                    <span data-shown={playing ? "0" : "1"}>Replay</span>
                    <span data-shown={playing ? "1" : "0"}>Skip</span>
                  </span>
                </button>
              )}
              {received ? (
                <button className="pack-pill" type="button" onClick={fresh}>
                  <PenLine size={15} aria-hidden />
                  Draw your own
                </button>
              ) : (
                <ShareLink
                  href={"/postcard#" + encodeFlight(lines)}
                  className="pack-pill"
                  title="A flight for you"
                  onSent={(copied) => setNotice(copied ? "Link copied." : "")}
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
      <header className="page-bar">
        <Identity href="/?card=interests" onClick={towardCards} />
        <span className="pack-tools">
          <Link
            className="plain press pack-tool"
            prefetch={false}
            href="/?card=interests"
            onClick={towardCards}
            aria-label={received ? "See the cards" : "Back to card"}
          >
            <ArrowLeft size={15} aria-hidden /> {received ? "Cards" : "Back"}
          </Link>
          <PageLinks />
        </span>
      </header>
      <h1 className="sr-only">{received ? "A flight for you." : "Draw with the kite."}</h1>
      {editor}
      <PalmShade />
    </main>
  );
}
