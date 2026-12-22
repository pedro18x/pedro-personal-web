import type { Metadata } from "next";
import { PackExperience } from "@/components/pack/pack-experience";
import { site } from "@/lib/content";
import { shareMetadata } from "@/lib/share";

/** The page's own heading and lede. */
const description = `Write to me. I read everything and reply from ${site.email}.`;

/** A shared /contact link previews as this page, not the home page. */
export const metadata: Metadata = {
  title: "Contact",
  description,
  ...shareMetadata(
    `Contact | ${site.name}`,
    "/contact",
    description,
    "/og-contact.jpg",
    `The name ${site.name} and the words Write to me beside the ${site.name} card.`,
  ),
};

/** The Pedro Ernesto card, already unfolded into the contact page. */
export default function ContactPage() {
  return <PackExperience initialRoute="/contact" />;
}
