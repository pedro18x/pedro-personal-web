import type { Metadata } from "next";
import { PackExperience } from "@/components/pack/pack-experience";
import { site } from "@/lib/content";
import { getContributions } from "@/lib/github";
import { toSnapshot } from "@/lib/pack/github-card";
import { cards } from "@/lib/cards";
import { shareMetadata } from "@/lib/share";

/** Regenerated hourly, as the home page is: the cards behind it carry the GitHub snapshot. */
export const revalidate = 3600;

/** The page's own lede: the Work card's intro, as the page shows it. */
const workCard = cards.find((card) => card.detailRoute === "/work");
const description = workCard?.pageIntro?.join(" ") ?? site.description;

/** A shared /work link previews as this page, not the home page. */
export const metadata: Metadata = {
  title: "Work",
  description,
  alternates: { canonical: "/work" },
  ...shareMetadata(
    `Work | ${site.name}`,
    "/work",
    description,
    "/og-work.jpg",
    `The name ${site.name} and the word Work beside the Work card.`,
  ),
};

/** The Selected work card, already unfolded into its page. */
export default async function WorkPage() {
  const github = toSnapshot(await getContributions());
  return <PackExperience initialRoute="/work" github={github} />;
}
