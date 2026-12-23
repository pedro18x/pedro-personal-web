"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { site } from "@/lib/content";
import { artSrc, collectorString, type Card } from "@/lib/cards";
import { PAGE_LINKS } from "@/lib/pack/routes";
import { PEMark } from "./pe-mark";

/**
 * The name in the corner. Off the stage it leads back to the cards, by the
 * same way as the bar's own Back: with no `onClick`, a whole page load.
 */
export function Identity({
  href,
  onClick,
}: {
  href?: string;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const inside = (
    <>
      <PEMark size={34} />
      <span>
        <strong>{site.name}</strong>
        <span>{site.role}</span>
      </span>
    </>
  );
  if (!href)
    return (
      <span data-identity className="pack-identity">
        {inside}
      </span>
    );
  const link = { "data-identity": true, className: "plain press pack-identity", href };
  if (!onClick) return <a {...link}>{inside}</a>;
  return (
    <Link {...link} prefetch={false} onClick={onClick}>
      {inside}
    </Link>
  );
}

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
  const Icon = result ? Check : Copy;
  return (
    <button
      type="button"
      className="pack-copy press"
      aria-label={label}
      title={label}
      onClick={copy}
    >
      <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
      <span role="status">{result && <span className="pack-fade-in-place">{result}</span>}</span>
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
