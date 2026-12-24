"use client";

import { useEffect, useRef } from "react";
import { site } from "@/lib/content";

/**
 * Client error boundary: without it, any exception in an effect takes the
 * whole tree down to Next's generic screen. It keeps the page on the site's
 * paper: quiet, monochrome, with a real way out.
 */
export default function Error() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <main className="flex min-h-[100svh] items-center bg-[#f7f8f3] text-[#272a29]">
      {/* The page replaces whatever was on screen, often the stage, so its
          text fades in like the site's other text (pack-fade-in, opacity only
          under reduced motion): the swap reads as on purpose, not a glitch. */}
      <div className="pack-fade-in mx-auto w-full max-w-[26rem] px-6">
        <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[#6a6e69]">
          Error
        </p>
        <h1 ref={heading} tabIndex={-1} className="mt-2 text-[1.25rem] font-medium outline-none">
          This page stopped working.
        </h1>
        <p className="mt-2 text-[0.9375rem] text-[#6a6e69]">
          Try again, or email me at <a href={`mailto:${site.email}`}>{site.email}</a>.
        </p>
        <button
          type="button"
          // A full load: a script lost on the way is only asked for again by one.
          onClick={() => window.location.reload()}
          className="press mt-5 inline-flex min-h-11 items-center rounded-full bg-[#272a29] px-5 text-[0.875rem] font-medium text-[#f7f8f3] transition-[background-color,opacity] duration-150 hover:bg-[#272a29]/80 active:duration-0"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
