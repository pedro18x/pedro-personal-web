"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { CheckDraw } from "@/components/check-draw";
import { site } from "@/lib/content";
import { artSrc, collectorString, type Card } from "@/lib/cards";
import { PAGE_LINKS } from "@/lib/pack/routes";
import { CARD } from "@/lib/pack/tunables";

/**
 * Work and Write to me in the bar of a page outside the stage, where the
 * stage has them. Whole page loads: the page slides up as it does over the
 * cards ("Whole page loads" in globals.css).
 */
export function PageLinks() {
  return (
    <nav aria-label="Pages" className="pack-links">
      {PAGE_LINKS.map(([route, label]) => (
        <a key={route} href={route} className="plain press pack-tool">
          {label}
        </a>
      ))}
    </nav>
  );
}

export function CopyButton() {
  const [result, setResult] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const label = "Copy email address";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(site.email);
      setResult("Email copied");
    } catch {
      // In a browser that denies clipboard access the value is still selectable.
      window.prompt(label, site.email);
      return;
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setResult(""), 1800);
  };
  return (
    <button
      type="button"
      className="pack-copy press"
      aria-label={label}
      title={label}
      onClick={copy}
    >
      {result ? <CheckDraw /> : <Copy size={16} strokeWidth={1.7} aria-hidden="true" />}
      <span role="status" className="sr-only">
        {result}
      </span>
    </button>
  );
}

/** The matching small print from the wrapper, already loaded on a phone visit
 * through the pack. Its white margin carries the card's collector number. */
export function MiniPrint({ card }: { card: Card }) {
  return (
    <span className="mini-print" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={artSrc(card.artAsset).small}
        loading="lazy"
        fetchPriority="low"
        alt=""
        width={96}
        height={120}
        decoding="async"
      />
      <span>{collectorString(card)}</span>
    </span>
  );
}

/**
 * A card's print in the list, drawn by the card itself (printCard) with two
 * pixels for each of the screen's: it lies turned, and its small type stays
 * whole that way. The width is --print-width's.
 */
export function ListPrint({ draw }: { draw: (canvas: HTMLCanvasElement) => boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    let again = 0;
    // A list opened before a card's picture has landed takes it when it does.
    const print = () => {
      if (canvas.current && !draw(canvas.current)) again = window.setTimeout(print, 200);
    };
    print();
    return () => clearTimeout(again);
  }, [draw]);
  const [width] = useState(() =>
    Math.round(2 * (window.innerWidth < 600 ? 84 : 126) * window.devicePixelRatio),
  );
  return (
    <canvas
      ref={canvas}
      className="mini-print mini-card"
      width={width}
      height={Math.round((width * CARD.height) / CARD.width)}
      aria-hidden="true"
    />
  );
}

/**
 * A card in the list until its print is drawn, and for good where there is no
 * scene: a picture of the same front, in the same box.
 */
export function StillPrint({ card }: { card: Card }) {
  return (
    <span className="collection-still" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="mini-print mini-card"
        src={`/projects/card-${card.collectorNumber}.webp`}
        loading="lazy"
        fetchPriority="low"
        alt=""
        width={400}
        height={559}
        decoding="async"
      />
    </span>
  );
}
