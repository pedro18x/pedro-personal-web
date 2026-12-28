"use client";

import { useEffect, useRef } from "react";
import { BackWords } from "@/components/pack/back-words";
import { site } from "@/lib/content";

/**
 * Client error boundary: without it, any exception in an effect takes the
 * whole tree down to Next's generic screen. It is laid out as the page for
 * unknown addresses is, and its two ways out are full loads: a script lost on
 * the way is only asked for again by one.
 */
export default function Error() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <main className="min-h-svh bg-[#f7f8f3] text-[#272a29]">
      <div className="page-bar">
        <a href="/" className="plain press pack-tool text-[#272a29]">
          <BackWords />
        </a>
      </div>
      {/* The page replaces whatever was on screen, often the stage, so its
          text fades in like the site's other text: the swap reads as on
          purpose, not a glitch. */}
      <div className="pack-fade-in mx-auto w-full max-w-[48rem] px-(--column-side) pb-8">
        <h1 ref={heading} tabIndex={-1} className="paper-title mt-(--title-top) outline-none">
          This page stopped working.
        </h1>
        <p className="mt-3.5 text-[1.125rem] leading-normal tracking-[-0.015em] text-[#454c45]">
          Try again, or email me at <a href={`mailto:${site.email}`}>{site.email}</a>.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="press mt-6 inline-flex min-h-11 items-center rounded-full bg-[#272a29] px-5 text-[0.9375rem] font-medium text-[#f7f8f3] transition-[background-color,opacity] duration-150 hover:bg-[#272a29]/80 active:duration-0"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
