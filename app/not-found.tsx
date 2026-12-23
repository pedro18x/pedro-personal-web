import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { Identity } from "@/components/pack/collection-tools";
import { LostPack } from "@/components/pack/lost-pack";
import { PalmShade } from "@/components/pack/palm-shade";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * Any unknown address (an old CV link, a typo) lands on the site's paper,
 * with the same bar as the pages. The pack stands at the foot of the window
 * and every card in it opens that card.
 *
 * Its links are plain ones, whole page loads: the router empties the window
 * before the next page is there, the browser keeps this one until it is.
 */
export default function NotFound() {
  return (
    <main className="lost">
      <div className="page-bar">
        <Identity href="/" />
        <a href="/" className="plain press pack-tool text-[#272a29]">
          <ArrowLeft size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Back to the cards</span>
          <span className="sm:hidden">Back</span>
        </a>
      </div>
      <div className="mx-auto w-full max-w-[48rem] px-5 sm:px-6">
        <header>
          <h1 className="paper-title">Page not found.</h1>
          <p className="lost-links">
            <a href="/work">Work</a>
            <a href="/contact">Write to me</a>
          </p>
        </header>
      </div>

      <LostPack />
      <PalmShade />
    </main>
  );
}
