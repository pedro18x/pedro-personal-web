import type { Metadata } from "next";
import { site } from "@/lib/content";

/** Keep the cached editions available at their old URLs. */
const shareImage = "/og-name.jpg";
const shareAlt = `The name ${site.name} and the words ${site.role} beside a sealed card pack.`;

/**
 * A page's link preview (Open Graph and Twitter): the site's card, with the
 * page's own title, address and description (the site's by default). A page that sets only
 * its title inherits the layout's preview, home title and address included,
 * and a page's openGraph or twitter replaces the layout's whole object (Next
 * merges metadata one level deep), so every page with its own address sets
 * the full card from here. It lives in lib because a layout or page file may
 * export only Next's own names.
 */
export function shareMetadata(
  title: string,
  url: string,
  description: string = site.description,
  image = shareImage,
  alt = shareAlt,
): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      title,
      description,
      url,
      siteName: site.name,
      images: [{ url: image, width: 1200, height: 630, alt }],
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: image, alt }],
    },
  };
}
