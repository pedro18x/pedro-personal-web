"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen } from "lucide-react";
import { PEMark } from "@/components/pack/pe-mark";
import { PageLinks } from "@/components/pack/collection-tools";
import { PageSound } from "@/components/pack/sound-toggle";
import { ShareLink } from "@/components/pack/share-link";
import { towardCards, useCardsAhead } from "@/components/pack/cards-ahead";
import { playHit } from "@/lib/pack/sound";
import { HandLine, Kite, useWind } from "./wind";
import { giveFocus } from "@/lib/give-focus";
import { BACK_RATE, MIX } from "@/lib/pack/sound-levels";
import { GESTURE } from "@/lib/pack/tunables";

export function Sunset({ left, copied }: { left: boolean; copied: boolean }) {
  const [whole, setWhole] = useState(false);
  const [sender, setSender] = useState(left);
  const [notice, setNotice] = useState(copied);
  /** The half that waits off the screen is fetched after the one that shows. */
  const [near, setNear] = useState(false);
  const scene = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; time: number; offset: number } | null>(null);
  const action = useRef<HTMLDivElement>(null);
  const swapPress = useRef({ t: -Infinity, x: 0, y: 0 });
  useCardsAhead("/?return=kite");
  useWind(scene, sender, whole);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(false), 2600);
      return () => clearTimeout(t);
    }
  }, [notice]);
  useEffect(() => {
    const bring = () => setNear(true);
    if (document.readyState === "complete") bring();
    else addEventListener("load", bring);
    return () => removeEventListener("load", bring);
  }, []);
  useEffect(() => {
    if (!whole) return;
    giveFocus(action.current?.querySelector("button"));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && fold();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [whole]);
  /**
   * The second press of a double click or tap lands on whatever took the
   * button's spot: it does nothing, as over the cards (pack-experience.tsx).
   * A key press always acts.
   */
  function eatSecondPress(e: React.MouseEvent) {
    if (e.detail === 0) return;
    const { t, x, y } = swapPress.current;
    if (
      e.timeStamp - t < GESTURE.clickSuppressMs &&
      Math.abs(e.clientX - x) < 24 &&
      Math.abs(e.clientY - y) < 24
    ) {
      e.preventDefault();
      e.stopPropagation();
    } else if ((e.target as Element).closest("button"))
      swapPress.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  }
  /** Back to the half that shows. */
  function fold() {
    playHit({ ...MIX.loop, rate: BACK_RATE });
    setWhole(false);
    requestAnimationFrame(() => giveFocus(action.current?.querySelector("button")));
  }
  function join() {
    playHit(MIX.loop);
    setWhole(true);
    setNotice(false);
  }
  function release(cancel = false) {
    const start = drag.current;
    if (!start || !scene.current) return;
    drag.current = null;
    const distance = start.offset;
    const speed = distance / Math.max(1, performance.now() - start.time);
    scene.current.style.removeProperty("--pull");
    delete scene.current.dataset.held;
    delete scene.current.dataset.parting;
    if (!cancel && (distance > 0.32 || speed > 0.002)) (whole ? fold : join)();
  }
  return (
    <main className="sunset">
      <header id="page-bar" className="page-bar">
        <span className="pack-tools">
          <Link
            className="plain press pack-tool"
            prefetch={false}
            href="/?return=kite"
            onClick={towardCards}
          >
            <ArrowLeft size={15} aria-hidden />
            <span>
              Back<span className="max-sm:sr-only"> to the pack</span>
            </span>
          </Link>
          <PageLinks />
          <PageSound />
        </span>
      </header>
      <h1 className="sr-only">The other half of the sunset</h1>
      <div
        ref={scene}
        className="bay"
        data-side={sender ? "left" : "right"}
        data-open={whole}
        data-near={near || whole || undefined}
        role="img"
        aria-label={
          whole
            ? "Two cards form a sunset. Pedro holds a kite above a lighthouse across the bay."
            : sender
              ? "Pedro holds a line that runs off the right edge of the screen."
              : "A kite flies above a lighthouse. Its string continues past the left edge of the screen."
        }
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          setNear(true);
          const el = e.currentTarget;
          el.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, time: performance.now(), offset: 0 };
          el.dataset.held = "true";
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          // Pulled together by the half that is out of sight, and apart the same way back.
          const dx = (sender === whole ? 1 : -1) * (e.clientX - d.x);
          d.offset = Math.min(1, Math.max(0, dx / Math.min(innerWidth * 0.5, 300)));
          if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          e.currentTarget.style.setProperty("--pull", String(whole ? 1 - d.offset : d.offset));
          if (whole) e.currentTarget.toggleAttribute("data-parting", d.offset > 0);
        }}
        onPointerUp={() => release()}
        onPointerCancel={() => release(true)}
        onLostPointerCapture={() => release(true)}
      >
        <div className="diptych">
          {["coast", "beacon"].map((place, i) => (
            <div key={place} className={"shore " + place}>
              <div className="pencil">
                <PEMark size={28} />
                <span>0{i + 1} / 02</span>
              </div>
              <div className="thread">{i === 0 ? <HandLine /> : <Kite />}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="bay-actions" ref={action} onClickCapture={eatSecondPress}>
        <span role="status" className="bay-notice">
          {notice ? "Link copied." : ""}
        </span>
        {whole ? (
          <ShareLink
            href="/kite"
            manualAction="See my half"
            className="pack-pill pack-pill-primary"
            title="The other half of the sunset"
            onSent={(copied) => {
              setSender(true);
              setNotice(copied);
              fold();
              history.replaceState(history.state, "", "/kite?side=left");
            }}
          >
            Share the right card
          </ShareLink>
        ) : (
          <button type="button" className="pack-pill pack-pill-primary" onClick={join}>
            <BookOpen aria-hidden="true" size={15} />
            Open both halves
          </button>
        )}
        <Link
          href="/?return=kite"
          prefetch={whole}
          onClick={towardCards}
          className="pack-pill plain"
        >
          Put away
        </Link>
      </div>
    </main>
  );
}
