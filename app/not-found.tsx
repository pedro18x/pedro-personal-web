import type { Metadata } from "next";
import { PageLinks } from "@/components/pack/collection-tools";
import { LostBack, LostPack } from "@/components/pack/lost-pack";
import { PageSound } from "@/components/pack/sound-toggle";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * Any unknown address (an old CV link, a typo) lands on the site's paper,
 * with the same bar as the pages. The pack stands at the foot of the window
 * and every card in it opens that card.
 *
 * Its links to the pages are plain ones, whole page loads: the router empties the window
 * before the next page is there, the browser keeps this one until it is.
 */
export default function NotFound() {
  return (
    <main className="lost">
      <div id="page-bar" className="page-bar">
        <span className="pack-tools">
          <LostBack />
          <PageLinks />
          <PageSound />
        </span>
      </div>
      <div className="mx-auto w-full max-w-[48rem] px-(--column-side)">
        <header>
          <h1 className="paper-title">Page not found.</h1>
        </header>
      </div>

      <LostPack />
    </main>
  );
}
