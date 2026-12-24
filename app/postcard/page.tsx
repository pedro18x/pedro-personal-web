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

/** A friend's drawing is on its way: until it is read, the paper does not ask for one. */
const SENT = `if(location.hash.length>1)document.documentElement.dataset.sent="1"`;

export default function PostcardPage() {
  return (
    <>
      <link rel="preload" as="image" href="/kite/coast-lit.webp" fetchPriority="high" />
      <link rel="preload" as="image" href="/kite/beacon-lit.webp" fetchPriority="high" />
      <script dangerouslySetInnerHTML={{ __html: SENT }} />
      <Postcard />
    </>
  );
}
