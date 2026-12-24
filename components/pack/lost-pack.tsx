"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { cards } from "@/lib/cards";
import { towardCards, useCardsAhead } from "./cards-ahead";
import { PackAtRest } from "./pack-at-rest";

/**
 * The 404's way back, in its bar. It leads to the hand once the pack has been
 * opened (the layout marks that before the first paint), to the pack until then.
 */
export function LostBack() {
  return (
    <Link href="/" onClick={towardCards} className="plain press pack-tool text-[#272a29]">
      <ArrowLeft size={15} aria-hidden="true" />
      <span>
        Back
        <span className="max-sm:sr-only">
          {" to the "}
          <span className="hidden [html[data-pack-skip]_&]:inline">cards</span>
          <span className="[html[data-pack-skip]_&]:hidden">pack</span>
        </span>
      </span>
    </Link>
  );
}

/**
 * The pack at the foot of the 404 page, with the five cards coming out of it;
 * each opens its card. It waits for its pictures, so on a slow connection it
 * still rises whole instead of appearing piece by piece where it stands.
 */
export function LostPack() {
  const box = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  useCardsAhead("/?card=interests");

  useEffect(() => {
    let gone = false;
    const pictures = [...(box.current?.querySelectorAll("img") ?? [])];
    // A picture that cannot be read holds nothing back.
    Promise.allSettled(pictures.map((img) => img.decode())).then(() => {
      if (!gone) setReady(true);
    });
    return () => {
      gone = true;
    };
  }, []);

  return (
    <nav ref={box} className="lost-pack" aria-label="Cards" data-ready={ready ? "" : undefined}>
      <div className="lost-cards">
        {cards.map((card, i) => {
          const n = i - (cards.length - 1) / 2;
          return (
            // The card goes on from here: the page holds until the scene has it.
            <Link
              key={card.id}
              href={`/?card=${card.id}`}
              onClick={towardCards}
              className="plain lost-card"
              style={{ "--n": n, "--late": Math.abs(n) } as CSSProperties}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/projects/card-${i + 1}.webp`}
                srcSet={`/projects/card-${i + 1}.webp 400w, /projects/card-${i + 1}@2x.webp 504w`}
                sizes="min(34vw, 27vh, 262px)"
                alt={card.title}
                width={400}
                height={559}
              />
            </Link>
          );
        })}
      </div>
      <PackAtRest className="lost-pouch" width={780} height={780} />
      {/* The pack is one more way back, over its drawn body only. */}
      <Link
        href="/"
        onClick={towardCards}
        className="plain lost-pouch-way"
        tabIndex={-1}
        aria-hidden="true"
      />
    </nav>
  );
}
