import type { Metadata } from "next";
import { site } from "@/lib/content";
import { shareMetadata } from "@/lib/share";
import { Postcard } from "@/components/pack/postcard";

const title = "Draw with the kite";
const description = "Watch the kite draw over the bay, then send a flight of your own.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/postcard" },
  ...shareMetadata(
    title,
    new URL("/postcard", site.url).href,
    description,
    "/kite/flight-2.jpg",
    "A flight for you. A yellow kite loops above Pedro and the lighthouse.",
  ),
};

/**
 * A drawing is on its way, a friend's in the link or the visitor's own from
 * before a refresh: until it is read, the paper does not ask for one. It is
 * tall already if the drawing is (isTall).
 */
const SENT =
  `try{var f=location.hash.slice(1)||sessionStorage.getItem("kite-page");` +
  `if(f)document.documentElement.dataset.sent=/~|:-/.test(f)?"tall":"1"}catch(e){}`;

export default function PostcardPage() {
  return (
    <>
      <link rel="preload" as="image" href="/kite/bay-left.webp" fetchPriority="high" />
      <link rel="preload" as="image" href="/kite/bay-over.webp" fetchPriority="high" />
      <script dangerouslySetInnerHTML={{ __html: SENT }} />
      <Postcard />
    </>
  );
}
