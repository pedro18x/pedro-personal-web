"use client";

import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cards, type Card } from "@/lib/cards";
import { giveFocus } from "@/lib/give-focus";
import { toTop } from "@/lib/page-top";
import {
  educationEntries,
  projects,
  site,
  collegeEntries,
  workEntries,
  type TimelineEntry,
} from "@/lib/content";
import { ProjectFigure } from "./project-figure";
import { ContactForm } from "@/components/contact-form";
import { PAGE_PICTURE } from "@/lib/pack/page-picture";
import { isDetailRoute, PAGE_LINKS, type DetailRoute } from "@/lib/pack/routes";
import { GESTURE, UNSEEN } from "@/lib/pack/tunables";
import { CopyButton } from "./collection-tools";
import { enterPage, leavePage, type PageLeave } from "./page-swap";
import { readyWipe } from "./picture-wipe";
import { ArrowLeft } from "lucide-react";

/** The lamp at the foot of the page swings a little as it comes into view, once. */
function swingOnce(lamp: HTMLElement | null) {
  const shade = lamp?.firstElementChild;
  if (!lamp || !shade) return;
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      lamp.dataset.swings = "";
      shade.addEventListener("animationend", () => delete lamp.dataset.swings, { once: true });
    },
    { threshold: 1, rootMargin: "0px 0px -6% 0px" },
  );
  seen.observe(shade);
}

interface UnfoldedPageProps {
  card: Card;
  route: DetailRoute;
  /** "entering" fades in after the card has filled the viewport; "leaving" fades out. */
  presence: "entering" | "present" | "leaving";
  /** The address was this page's own: nothing unfolded, so nothing takes focus. */
  direct: boolean;
  openingPress: { t: number; x: number; y: number } | null;
  /**
   * Opened from the top bar: the page is a sheet that slides over the stage,
   * and this is how long it takes (ms). Null for a page a card became.
   */
  sheet: number | null;
  /** What Back leads to. */
  backTo: "pack" | "cards";
  onReturn: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  /** Opens another page in this one's place (Write to me, from /work). */
  onSwap: (route: DetailRoute, leftAt: number) => void;
  /** Calls back once this page is all there: at once, or as its card, sped up, has landed. */
  whenIn: (then: () => void) => void;
  /** The stage's sound switch, beside Back (sounds play on the pages too). */
  soundToggle?: ReactNode;
}

/** The way from /work to the form, in card 01's own words. */
const CONTACT_LABEL =
  cards.find((c) => c.detailRoute === "/contact")?.primaryAction?.label ?? "Write to me";

const MONO_LABEL = "font-mono text-[0.75rem] uppercase tracking-[0.1em] text-[#5f635e]";

/** "Mar 2026 – Present" reads "Mar 2026 to now", as on the cards. */
const period = (p: string) => p.replace("Present", "now").split(/\s[–-]\s/);

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section
      id={`work-${label.toLowerCase()}`}
      aria-label={label}
      className="border-t border-[#d6ddd4] pt-5"
    >
      <h2 tabIndex={-1} className="paper-section outline-none">
        {label}
      </h2>
      <div className="mt-7 flex flex-col gap-9">{children}</div>
    </section>
  );
}

/** Date or tag column beside every entry, so titles share one left edge down the page. */
function Meta({ children }: { children: React.ReactNode }) {
  return (
    <p className={`${MONO_LABEL} leading-[1.7] sm:pt-1 [font-variant-numeric:tabular-nums]`}>
      {children}
    </p>
  );
}

/** A sentence with some of its words as a link. */
function Linked({ text, link }: { text: string; link: TimelineEntry["link"] }) {
  const at = link ? text.indexOf(link.words) : -1;
  const code = link?.url.startsWith("https://github.com/");
  if (!link || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        className="tall-link text-[#272a29] [--under:-12px]"
      >
        {link.words}
        <span className="sr-only">
          {code ? " (opens its code on GitHub, in a new tab)" : " (opens in a new tab)"}
        </span>
      </a>
      {text.slice(at + link.words.length)}
    </>
  );
}

/**
 * Where a project's name leads. The code on GitHub carries GitHub's own mark,
 * so a name that is also an address does not seem to open that address.
 */
function LeadsTo({ url }: { url: string }) {
  const code = url.startsWith("https://github.com/");
  return (
    <>
      <span aria-hidden="true" className="ml-1.5 text-[0.8em] text-[#5f635e]">
        {code ? (
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="relative -top-px inline size-[0.86em]"
          >
            <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.84 2.81 1.3 3.5 1 .1-.78.41-1.31.75-1.61-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.21.7.83.57A12 12 0 0 0 12 .3" />
          </svg>
        ) : (
          "↗"
        )}
      </span>
      <span className="sr-only">
        {code ? " (opens its code on GitHub, in a new tab)" : " (opens in a new tab)"}
      </span>
    </>
  );
}

const ENTRY_GRID = "grid gap-2 sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:gap-6";

function Entry({ entry }: { entry: TimelineEntry }) {
  const [start, end] = period(entry.period);
  return (
    <article className={ENTRY_GRID}>
      <Meta>
        <span className="sm:whitespace-nowrap">
          {start}
          {end && (
            <>
              {" to "}
              {/* The current role reads in ink, the rest of the history in grey. */}
              <span className={end === "now" ? "text-[#272a29]" : undefined}>{end}</span>
            </>
          )}
        </span>
      </Meta>
      <div>
        <h3 className="text-[1.1875rem] font-medium leading-[1.35] tracking-[-0.025em]">
          {entry.title}
        </h3>
        <p className="mt-1 text-[0.9375rem] leading-[1.5] text-[#5f635e]">
          {entry.orgUrl ? (
            <a
              href={entry.orgUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tall-link text-[#272a29] [--under:-14px]"
            >
              {entry.org}
              <LeadsTo url={entry.orgUrl} />
            </a>
          ) : (
            entry.org
          )}
        </p>
        <div className="mt-1.5 space-y-3 text-[1rem] leading-[1.55] text-[#4d524c]">
          {entry.paragraphs.map((paragraph) => (
            <p key={paragraph}>
              <Linked text={paragraph} link={entry.link} />
            </p>
          ))}
        </div>
      </div>
    </article>
  );
}

/** Still on the line as its page opens, it shows once all of it is there. */
function comeWhole(picture: HTMLImageElement | null) {
  if (!picture || picture.complete) return;
  picture.dataset.coming = "";
  const show = () => {
    delete picture.dataset.coming;
    picture.animate([{ opacity: UNSEEN }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
  };
  picture.decode().then(show, show);
}

/**
 * What a card becomes once you jump into it: the same paper and the card's
 * heading, then the long content the card only hinted at.
 */
export function UnfoldedPage({
  card,
  route,
  presence,
  direct,
  openingPress,
  sheet,
  backTo,
  onReturn,
  onSwap,
  whenIn,
  soundToggle,
}: UnfoldedPageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The heading takes focus when the page comes in from its card, not on a
  // direct load: a visitor already tabbing through a slowly loading page
  // would be pulled back to the top. The stage says which it was: this code
  // loads on demand, so a page from its card can mount already present.
  useEffect(() => {
    if (presence === "present" && !direct) giveFocus(heading.current);
  }, [presence, direct]);

  // The strokes that may draw the other page's picture over this one.
  useEffect(() => {
    if (presence !== "present") return;
    const picture = words.current?.querySelector<HTMLImageElement>(".paper-view img");
    const id = picture && setTimeout(() => void readyWipe(picture), 900);
    return () => clearTimeout(id ?? undefined);
  }, [presence]);

  // Measure from the press itself. Waiting for the lazy page to mount would
  // swallow deliberate taps on a different control after a slow unfold.
  const swapPoint = useRef(openingPress);
  useLayoutEffect(() => {
    if (presence === "entering") swapPoint.current = openingPress;
  }, [presence, openingPress]);
  const eatSecondClick = (e: React.MouseEvent) => {
    const point = swapPoint.current;
    if (
      point &&
      e.detail > 0 &&
      e.timeStamp - point.t < GESTURE.clickSuppressMs &&
      Math.abs(e.clientX - point.x) < 24 &&
      Math.abs(e.clientY - point.y) < 24
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  /** Page to page in place (page-swap.ts). The paper, the bar and the stage behind stay as they are. */
  const words = useRef<HTMLDivElement>(null);
  const leaving = useRef<PageLeave | null>(null);
  /** Where the page that comes is to be shown: null for a link's, which starts at its top. */
  const returnY = useRef<number | null>(null);
  const leave = (to: DetailRoute, pace: PageLeave["pace"], top: boolean) => {
    const place = (page: DetailRoute) => PAGE_LINKS.findIndex(([at]) => at === page);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    leaving.current =
      words.current &&
      leavePage(words.current, place(to) > place(route) ? 1 : -1, calm ? "still" : pace, top);
  };
  /** The page asked for while this one was still on its way in. */
  const next = useRef<DetailRoute | null>(null);
  useEffect(() => {
    if (presence === "leaving") next.current = null;
    if (presence === "entering") words.current?.toggleAttribute("data-passing", !!next.current);
  }, [presence]);
  /** Its words stay back while another page is already asked for: nobody sees them flash past. */
  const pass = (on: boolean) => words.current?.toggleAttribute("data-passing", on);
  /** The name of the page on screen leads back up to its title. */
  const toTitle = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    next.current = null;
    pass(false);
    toTop(true);
    giveFocus(heading.current);
  };
  const toPage = (e: React.MouseEvent<HTMLAnchorElement>, to: DetailRoute) => {
    // A new tab or window opens the page the browser's own way.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (presence === "leaving") return;
    const key = e.detail === 0;
    swapPoint.current = key ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
    next.current = to;
    pass(presence === "entering");
    whenIn(() => {
      if (next.current !== to) return;
      next.current = null;
      returnY.current = null;
      leave(to, key ? "key" : "press", true);
      pass(false);
      onSwap(to, window.scrollY);
    });
  };
  // Back and Forward between the two cross the same way. A swipe has shown the
  // move already. First of the listeners, while the old words still stand.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const to = window.location.pathname;
      if (presence === "leaving" || to === route || !isDetailRoute(to)) return;
      const y: number = window.history.state?.packY ?? 0;
      next.current = null;
      returnY.current = y;
      if (e.hasUAVisualTransition) leaving.current = null;
      else leave(to, "press", y < 80);
    };
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  });
  // The next page is in: it starts at the top and its heading takes focus, as
  // after an unfold. One come back to stands where it was left, on the link
  // that was pressed there.
  // Opened directly the bar's Back is simply there. It stays so on the way out,
  // where `direct` is over: put in then, the fade in would take it away at once.
  const [backFades] = useState(!direct);
  const shownRoute = useRef(route);
  useLayoutEffect(() => {
    if (shownRoute.current === route) return;
    const pressed = shownRoute.current;
    shownRoute.current = route;
    const y = returnY.current ?? 0;
    returnY.current = null;
    if (y) window.scrollTo({ top: y, behavior: "instant" });
    else toTop();
    // The link in the text if that is where the window stands, else the bar's.
    const links = [...document.querySelectorAll<HTMLElement>(`.pack-page a[href="${pressed}"]`)];
    const link = links.reverse().find((el) => {
      const { top, bottom, width } = el.getBoundingClientRect();
      return width > 0 && top >= 0 && bottom <= window.innerHeight;
    });
    giveFocus((y > 0 && link) || heading.current);
    if (leaving.current && words.current) enterPage(words.current, leaving.current);
    leaving.current = null;
  }, [route]);

  return (
    <div
      className="pack-page relative z-20 w-full text-[#272a29]"
      data-presence={presence}
      data-route={route}
      data-direct={direct ? "" : undefined}
      data-sheet={sheet === null ? undefined : ""}
      style={sheet === null ? undefined : ({ "--sheet-ms": `${sheet}ms` } as CSSProperties)}
      onClickCapture={eatSecondClick}
    >
      {/* The bar is the stage's own, in its place: the paper comes and goes under it. */}
      <div id={direct ? "page-bar" : undefined} className="page-bar pack-page-bar">
        <span className="pack-tools">
          {/* A link, so it leads there before the scripts have arrived, or without them. */}
          <a
            href={`/?card=${card.id}`}
            onClick={onReturn}
            className={`plain press pack-tool pack-back text-[#272a29]${backFades ? " pack-fade-in-place" : ""}`}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>
              Back
              <span className="max-sm:sr-only">
                {" to the "}
                {/* Before its scripts a page does not know yet that it was opened from the pack. */}
                {direct ? (
                  <>
                    <span className="[html[data-pack-over]_&]:hidden">cards</span>
                    <span className="hidden [html[data-pack-over]_&]:inline">pack</span>
                  </>
                ) : (
                  backTo
                )}
              </span>
            </span>
          </a>
          <nav aria-label="Pages" className="pack-links">
            {PAGE_LINKS.map(([to, label]) => (
              <a
                key={to}
                href={to}
                aria-current={to === route ? "page" : undefined}
                className="plain press pack-tool"
                onClick={(e) => (to === route ? toTitle(e) : toPage(e, to))}
              >
                {label}
              </a>
            ))}
          </nav>
          {soundToggle}
        </span>
      </div>
      <div className="page-paper">
        <div className="page-body">
          <span className="pack-page-lip" aria-hidden="true" />
          <div
            className={`mx-auto max-w-[48rem] px-(--column-side) ${route === "/contact" ? "pb-8" : "pb-16"}`}
          >
            <div className="pack-page-words">
              <div ref={words}>
                <header className="paper-intro">
                  <h1 ref={heading} tabIndex={-1} className="paper-title outline-none">
                    {route === "/contact" ? "Write to me." : card.reverseHeading}
                  </h1>

                  <div className="paper-lede">
                    {route === "/contact" ? (
                      <>
                        <p>I read everything and reply from</p>
                        <div className="flex items-center">
                          <a
                            className="tall-link min-w-0 [--under:-10px] [overflow-wrap:break-word]"
                            href={`mailto:${site.email}`}
                          >
                            {/* In one piece; where it cannot be, it parts after the @. */}
                            {site.email.replace(/@.*/, "@")}
                            <wbr />
                            {site.email.replace(/.*@/, "")}
                          </a>
                          <CopyButton />
                        </div>
                      </>
                    ) : (
                      <p>{(card.pageIntro ?? card.reverseBody).join(" ")}</p>
                    )}
                  </div>
                  <div
                    className="paper-view"
                    data-view={route === "/work" ? "city" : "sea"}
                    aria-hidden="true"
                  >
                    {/* In the document so the browser can fetch the horizon with the first line of text. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      ref={direct ? undefined : comeWhole}
                      src={PAGE_PICTURE[route].src}
                      width="720"
                      height="333"
                      alt=""
                      fetchPriority="high"
                    />
                  </div>
                </header>

                {/* The section links are controls: the text actions' sans, not the labels' mono. */}
                {route === "/work" && (
                  <nav
                    aria-label="Work sections"
                    className="mb-5 mt-4 flex flex-wrap gap-x-3.5 min-[360px]:gap-x-5 sm:mb-7 sm:mt-6 sm:gap-x-7"
                  >
                    {["Experience", "Projects", "Education"].map((label) => (
                      <a
                        key={label}
                        href={`#work-${label.toLowerCase()}`}
                        className="collection-link font-medium text-[#272a29]"
                        onClick={(event) => {
                          // Section shortcuts do not add a history entry between the page and its card.
                          event.preventDefault();
                          const section = document.getElementById(`work-${label.toLowerCase()}`);
                          giveFocus(section?.querySelector("h2"));
                          section?.scrollIntoView({ block: "start" });
                        }}
                      >
                        {label}
                        <span aria-hidden="true"> ↓</span>
                      </a>
                    ))}
                  </nav>
                )}

                {route === "/work" && (
                  <div className="flex flex-col gap-12">
                    <Section label="Experience">
                      {workEntries.map((e) => (
                        <Entry key={`${e.org}-${e.period}`} entry={e} />
                      ))}
                    </Section>
                    <Section label="Projects">
                      {projects.map((item) => (
                        <article key={item.name} className="project-entry">
                          <div className={ENTRY_GRID}>
                            <Meta>
                              {item.tags.map((tag, k) => (
                                <span key={tag} className="sm:block">
                                  {k > 0 && <span className="sm:hidden"> · </span>}
                                  {tag}
                                </span>
                              ))}
                            </Meta>
                            <div className="flex flex-col gap-2.5">
                              <h3 className="text-balance text-[1.1875rem] font-medium leading-[1.35] tracking-[-0.025em]">
                                <a
                                  className="project-link"
                                  href={item.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {/* "in" goes with what it is about, and the mark with the last word. */}
                                  {item.name.replace(/\S+$/, "").replace(" in ", " in\u00A0")}
                                  <span className="whitespace-nowrap">
                                    {item.name.match(/\S+$/)}
                                    <LeadsTo url={item.url} />
                                  </span>
                                </a>
                              </h3>
                              <p className="text-balance text-[1rem] leading-[1.55] text-[#4d524c]">
                                {item.description}
                              </p>
                            </div>
                          </div>
                          <ProjectFigure kind={item.art} />
                        </article>
                      ))}
                    </Section>
                    <Section label="Education">
                      {[...educationEntries, ...collegeEntries].map((e) => (
                        <Entry key={`${e.org}-${e.period}`} entry={e} />
                      ))}
                    </Section>
                  </div>
                )}

                {route === "/contact" && (
                  <div className="letter-page mt-5 flex flex-col gap-4 sm:mt-8 sm:gap-8">
                    <ContactForm />
                    <p className="text-[0.9375rem] leading-[1.55] text-[#5f635e]">
                      I’m also on{" "}
                      <a
                        href={site.github}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tall-link text-[#272a29]"
                      >
                        GitHub
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>{" "}
                      and{" "}
                      <a
                        href={site.linkedin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tall-link text-[#272a29]"
                      >
                        LinkedIn
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                      .
                    </p>
                  </div>
                )}

                {/* The page a recruiter reads last leads on to the form; the way
                back is the bar's, always on screen. */}
                {route === "/work" && (
                  <p ref={swingOnce} className="paper-light mt-14 border-t border-[#dfe3dd]">
                    <span className="paper-shade" aria-hidden="true" />
                    <a
                      href="/contact"
                      onClick={(e) => toPage(e, "/contact")}
                      className="collection-link font-medium text-[#272a29]"
                    >
                      {CONTACT_LABEL}
                      <span aria-hidden="true"> →</span>
                    </a>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
