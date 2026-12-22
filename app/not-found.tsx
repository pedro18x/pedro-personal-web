import type { Metadata } from "next";
import Link from "next/link";
import { PEMark } from "@/components/pack/pe-mark";
import { site } from "@/lib/content";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * Any unknown address (an old CV link, a typo) lands on the site's paper,
 * with the same bar as the pages and a way back to the cards.
 */
export default function NotFound() {
  return (
    <main className="min-h-[100svh] bg-[#f7f8f3] text-[#272a29]">
      <div className="mx-auto max-w-[48rem] px-6 pb-24">
        <div className="flex items-center justify-between gap-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] font-mono text-[12px] uppercase tracking-[0.1em] text-[#6a6e69]">
          <span className="flex items-center gap-2.5">
            <PEMark size={16} />
            <span>{site.name}</span>
          </span>
          <Link
            href="/"
            className="plain press pack-text-action pack-action-type inline-flex min-h-11 items-center text-[#272a29]"
          >
            <span aria-hidden="true">←&nbsp;</span>
            Back to the cards
          </Link>
        </div>
        <h1 className="mt-16 text-[32px] font-medium leading-[1.1] tracking-[-0.02em] sm:text-[40px]">
          Page not found.
        </h1>
        <p className="mt-5 text-[15px] leading-[1.6] text-[#6a6e69]">
          <Link href="/work">Work</Link>
          <span aria-hidden="true"> · </span>
          <Link href="/contact">Contact</Link>
        </p>
      </div>
    </main>
  );
}
