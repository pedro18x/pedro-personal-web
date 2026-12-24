import type { Metadata } from "next";
import { site } from "@/lib/content";
import { shareMetadata } from "@/lib/share";
import { Sunset } from "./sunset";
import "./sunset.css";

const title = "The other half of the sunset";
const description = "Follow the string to the other side of the bay.";
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/kite" },
  ...shareMetadata(
    title,
    new URL("/kite", site.url).href,
    description,
    "/kite/invitation-2.jpg",
    "A yellow kite flies over the lighthouse. Its line reaches beyond the left edge of the card.",
  ),
};

export default function KitePage({
  searchParams,
}: {
  searchParams: { side?: string; copied?: string };
}) {
  const left = searchParams.side === "left";
  return (
    <>
      <link
        rel="preload"
        as="image"
        href={left ? "/kite/coast-lit.webp" : "/kite/beacon-joined-lit.webp"}
        fetchPriority="high"
      />
      <Sunset left={left} copied={left && searchParams.copied === "1"} />
    </>
  );
}
