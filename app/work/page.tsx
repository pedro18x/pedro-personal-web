import type { Metadata } from "next";
import { PackExperience } from "@/components/pack/pack-experience";
import { site } from "@/lib/content";
import { cards } from "@/lib/cards";
import { shareMetadata } from "@/lib/share";

/** The page's own lede: the Work card's intro, as the page shows it. */
const workCard = cards.find((card) => card.detailRoute === "/work");
const description = workCard?.pageIntro?.join(" ") ?? site.description;

/** A shared /work link previews as this page, not the home page. */
export const metadata: Metadata = {
  title: "Work",
  description,
  ...shareMetadata(
    `Work | ${site.name}`,
    "/work",
    description,
    "/og-work.jpg",
    `The name ${site.name} and the word Work beside the Work card.`,
  ),
};

/** The Selected work card, already unfolded into its page. */
export default function WorkPage() {
  return <PackExperience initialRoute="/work" />;
}
