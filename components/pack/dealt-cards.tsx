import type { CSSProperties } from "react";
import { cards } from "@/lib/cards";
import { ART_HOME_JS } from "@/lib/pack/art-home";
import { DEALT_READY_JS, linkedPicture } from "@/lib/pack/dealt";

/** Only the card the link names. */
const LINKED_CSS = `${cards
  .map(({ id }) => `[data-pack-deal=${id}] .dealt-one[data-card=${id}]`)
  .join()}{display:block}`;

const picture = (n: number) => `/projects/card-${n}`;

/**
 * The card a link opens, or the hand of an opened session, as pictures while
 * the scene is on its way (lib/pack/dealt.ts). They come up from under the
 * window's edge; the scene takes them over wherever they are by then.
 */
export function DealtCards({ shown }: { shown: boolean }) {
  return (
    <div
      className="pack-dealing"
      data-shown={shown ? "1" : "0"}
      role={shown ? "status" : undefined}
      aria-label={shown ? "Preparing cards" : undefined}
    >
      <style dangerouslySetInnerHTML={{ __html: LINKED_CSS }} />
      {cards.map((card, i) => {
        const src = picture(i + 1);
        return (
          <div
            key={card.id}
            className="dealt dealt-hand"
            data-card={card.id}
            suppressHydrationWarning
            style={{ "--i": i } as CSSProperties}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${src}.webp`}
              srcSet={`${src}.webp 400w, ${src}@2x.webp 504w`}
              sizes="(max-width: 599px) 76vw, 33vh"
              loading="lazy" // Eager as soon as it shows (showDealt).
              suppressHydrationWarning
              alt=""
              width={400}
              height={559}
            />
          </div>
        );
      })}
      {cards.map((card, i) => (
        <div key={card.id} className="dealt dealt-one" data-card={card.id} suppressHydrationWarning>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            {...linkedPicture(i + 1)}
            loading="lazy" // Eager as soon as it shows (showDealt).
            suppressHydrationWarning
            fetchPriority="high"
            alt=""
            width={504}
            height={704}
          />
        </div>
      ))}
      {/* A page's picture on its way home to one of them (lib/pack/art-home.ts): the card's shadow, its print, and the picture over it. */}
      <div className="dealt-art" suppressHydrationWarning>
        <i />
        <div>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" suppressHydrationWarning />
          </div>
        </div>
        <div suppressHydrationWarning>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" suppressHydrationWarning />
        </div>
      </div>
      <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: ART_HOME_JS }} />
      {/* The server's own copy of the function: minified, it reads differently here. */}
      <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: DEALT_READY_JS }} />
    </div>
  );
}
