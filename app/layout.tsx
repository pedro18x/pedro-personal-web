import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Alive } from "@/components/alive";
import { NOT_SENT } from "@/lib/contact-send";
import { site } from "@/lib/content";
import { DEALT_JS } from "@/lib/pack/dealt";
import { shareMetadata } from "@/lib/share";
import { cn } from "@/lib/utils";

// Keep the full Latin repertoire and every weight used by the cards and pages.
const GeistSans = localFont({
  src: "./fonts/Geist-latin.woff2",
  variable: "--font-geist-sans",
  weight: "400 900",
});

const GeistMono = localFont({
  src: "./fonts/GeistMono-latin.woff2",
  variable: "--font-geist-mono",
  adjustFontFallback: false,
  fallback: [
    "ui-monospace",
    "SFMono-Regular",
    "Roboto Mono",
    "Menlo",
    "Monaco",
    "Liberation Mono",
    "DejaVu Sans Mono",
    "Courier New",
    "monospace",
  ],
  weight: "400 900",
});

const title = `${site.name} | ${site.role}`;

/**
 * Metadata for search engines and link previews. The favicon comes from
 * `app/icon.svg` and the Apple touch icon from `app/apple-icon.png` (App
 * Router conventions). The share card is in lib/share.ts, which /work and
 * /contact use too.
 */
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    template: `%s | ${site.name}`,
    default: title,
  },
  description: site.description,
  ...shareMetadata(title, site.url),
};

/**
 * The browser's own chrome (address bar, status bar) in the pages' paper. The
 * page reaches the glass on every side: on its side, a phone kept the stage out
 * of the notch's strip, and it stood on the page as a grey box. Bars, buttons
 * and text keep clear of it by themselves (--inset-x in globals.css).
 */
export const viewport: Viewport = {
  themeColor: "#f7f8f3",
  viewportFit: "cover",
};

/**
 * Which Pedro Ernesto this is, for search engines: schema.org Person. No
 * email here; the contact page has it.
 */
const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: site.name,
  jobTitle: site.role,
  url: site.url,
  sameAs: [site.github, site.linkedin],
  address: { "@type": "PostalAddress", addressCountry: "BR" },
};

/**
 * Without JavaScript the home page reads as its plain list: the list is in
 * the HTML already (sr-only), while the sealed pack's poster and the controls
 * under it need the scene, and so do the cards a link or an opened session
 * starts on. Scoped to the poster's siblings, so only the home page changes;
 * /work and /contact render their own pages without it.
 * Tailwind's sr-only clips with clip-path, so that is undone too.
 */
const PLAIN_LIST_CSS =
  ".pack-poster~[data-pack-list]{position:relative;width:auto;height:auto;margin:0;padding:0;overflow:visible;clip:auto;clip-path:none;white-space:normal;color:#272a29;min-height:100svh;visibility:visible}" +
  ".pack-poster,.pack-poster~.pack-hud,.pack-poster~.pack-status,.pack-stage>.pack-dealing.pack-dealing,.pack-stage>.pack-dim{display:none}";
const NO_SCRIPT_CSS = `${PLAIN_LIST_CSS}.pack-status,.pack-page button,.pack-page form{display:none}`;

/**
 * A page that loads whole (Work from the list, a card from the page for
 * unknown addresses) is not swapped in one frame: the browser fades from one
 * to the other, and Work and Write to me slide up, and back down, as they do
 * over the stage. This only says which way (see "Whole page loads" in
 * globals.css); a browser without these transitions swaps as before.
 *
 * Safari moves the pages itself on a swipe back, and then would run this move
 * over it a second time, without a way to tell. So there (GestureEvent) only a
 * link or the page's own Back starts one: they set data-leaving.
 *
 * Inside one page Safari does tell. data-swiped is set here, ahead of the
 * router's own listener, for PackExperience to answer (see onPop there).
 *
 * A page that loads the entry under it (loadEntry) has that one's address by
 * then: it names itself in data-leaving, and leaves the entry's marks here.
 *
 * The last line reads a style on purpose. Chrome asks a page that is still
 * arriving whether it wants these transitions before it has applied the page's
 * styles, finds no answer, and drops the move: more than half of them.
 */
const PAGE_TURN = `(function(){
  var sheet=/^\\/(work|contact)\\/?$/,root=document.documentElement,key="page-turn";
  try{
    var kept=JSON.parse(sessionStorage.getItem("page-state"));
    sessionStorage.removeItem("page-state");
    if(kept&&kept[0]===location.href&&!history.state)history.replaceState(kept[1],"");
  }catch(e){}
  addEventListener("click",function(e){
    var a=!e.defaultPrevented&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&e.target.closest&&e.target.closest("a[href]");
    if(a&&!a.target&&a.origin===location.origin&&a.href.split("#")[0]!==location.href.split("#")[0])root.dataset.leaving="1";
  });
  addEventListener("pageshow",function(){delete root.dataset.leaving});
  addEventListener("popstate",function(e){if(e.hasUAVisualTransition)root.dataset.swiped="1";else delete root.dataset.swiped});
  addEventListener("pageswap",function(e){
    if(window.GestureEvent&&!root.dataset.leaving&&e.viewTransition){e.viewTransition.skipTransition();return}
    var at=root.dataset.leaving;
    try{sessionStorage.setItem(key,sheet.test(at)?at:location.pathname)}catch(e){}
  });
  addEventListener("unhandledrejection",function(e){
    if(/view transition/i.test(e.reason&&e.reason.message)){e.preventDefault();e.stopImmediatePropagation()}
  });
  addEventListener("pagereveal",function(e){
    var from="",turn=e.viewTransition;
    try{from=sessionStorage.getItem(key)||"";sessionStorage.removeItem(key)}catch(e){}
    if(!turn||!from)return;
    var here=sheet.test(location.pathname),there=sheet.test(from);
    if(here===there)return;
    root.dataset.turn=here?"up":"down";
    var done=function(){delete root.dataset.turn};
    turn.finished.then(done,done);
  });
  getComputedStyle(root).color;
})()`;

/**
 * The page before this one was ours: its bar and this one's are to be matched
 * in the first frame, so that frame waits until this one's has been read (a few
 * milliseconds; a first visit waits for nothing).
 */
const BAR_FIRST = `try{
  if(sessionStorage.getItem("page-turn")){
    var bar=document.createElement("link");
    bar.rel="expect";bar.href="#page-bar";bar.setAttribute("blocking","render");
    document.head.appendChild(bar);
    addEventListener("pagereveal",function(){bar.remove()},{once:true});
  }
}catch(e){}`;

/** The visitor's sound choice (lib/pack/sound.ts), before the first paint: the bar shows it. */
const SOUND_OFF = `try{
  if(localStorage.getItem("pack-sound")==="off")document.documentElement.setAttribute("data-muted","");
}catch(e){}`;

/**
 * The first screen comes first. The projects' pictures (half a megabyte on a
 * phone) are lazy, but a phone's browser counts them as near and fetches them
 * beside the header's. data-arriving keeps them out until the page has loaded
 * or the reader sets off (see .project-figure in globals.css).
 */
const ARRIVING = `(function(){
  var root=document.documentElement,done=function(){delete root.dataset.arriving};
  root.dataset.arriving="1";
  addEventListener("scroll",done,{once:true,passive:true});
  addEventListener("load",function(){(window.requestIdleCallback||setTimeout)(done,window.requestIdleCallback?{timeout:1000}:200)});
})()`;

/**
 * Until the page is alive (Alive below), and for when it never is.
 *
 * Send, pressed before the form listens, would post the page to itself and
 * lose the message: the press is kept, and the form sends once it is ready.
 * So is a press on any other button (Open the pack has its own, STILL_READY_JS):
 * it counts once the button can answer. A page the server drew (/work,
 * /contact) wakes after the rest of the stage: data-alive is 1 until then, and
 * 2 from there on. React may wake it under the press and answer it itself:
 * then it gets here awake, and is done.
 * And whether the keys are in use is noted for lib/give-focus.ts.
 * A few seconds after everything else has loaded without them, the scripts
 * are not coming: the form gives Send back and says so, a front page turns
 * into its plain list, instead of a pack nobody can open, and the pack on the
 * page for unknown addresses waits for its pictures no longer.
 */
const EARLY = `(function(){
  var root=document.documentElement,lost=false;
  var giveBack=function(form){
    var line=form.querySelector("[role=status]");
    form.removeAttribute("data-due");
    if(line){line.textContent=${JSON.stringify(NOT_SENT)};line.style.color="#272a29";line.style.fontWeight="500"}
  };
  addEventListener("submit",function(e){
    var form=e.target;
    if(form.hasAttribute("data-ready"))return;
    e.preventDefault();form.setAttribute("data-due","");
    if(lost)setTimeout(giveBack,700,form);
  },true);
  var held=[],pressed=function(e){
    return e.target.closest&&e.target.closest("button[type=button]:not(.pack-invitation)")};
  var asleep=function(b){
    return !root.dataset.alive||(root.dataset.alive==="1"&&!!b.closest(".pack-page"))};
  var hold=function(e){
    var b=pressed(e);
    if(b&&asleep(b)&&held.indexOf(b)<0)held.push(b);
  };
  var answered=function(e){
    var b=pressed(e);
    if(b&&!asleep(b))held=held.filter(function(h){return h!==b});
  };
  addEventListener("click",hold,true);
  addEventListener("click",answered);
  addEventListener("page-alive",function(){setTimeout(function(){
    if(root.dataset.alive==="2"){
      removeEventListener("click",hold,true);removeEventListener("click",answered);
    }
    var now=held.filter(function(b){return !asleep(b)});
    held=held.filter(asleep);
    now.forEach(function(b){if(b.isConnected)b.click()});
  })});
  addEventListener("keydown",function(e){
    if(!e.ctrlKey&&!e.altKey&&!e.metaKey)root.dataset.keyed="1"},true);
  addEventListener("pointerdown",function(){delete root.dataset.keyed},true);
  addEventListener("load",function(){setTimeout(function(){
    if(root.dataset.alive)return;
    lost=true;
    document.querySelectorAll("form[data-due]").forEach(giveBack);
    var plain=document.createElement("style");
    plain.id="plain-list";plain.textContent=${JSON.stringify(PLAIN_LIST_CSS)};
    document.head.appendChild(plain);
    var pack=document.querySelector(".lost-pack");
    if(pack)pack.setAttribute("data-ready","");
  },5000)});
})()`;

/** The app's root layout: every page renders inside it. */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The inline script below marks <html> before hydration by design, so the
  // attribute it adds is not a mismatch worth a warning.
  return (
    <html
      lang="en"
      className={cn("font-sans", GeistSans.variable, GeistMono.variable)}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SOUND_OFF }} />
        <script dangerouslySetInnerHTML={{ __html: BAR_FIRST }} />
      </head>
      <body className="text-base leading-[1.6]">
        <noscript>
          <style dangerouslySetInnerHTML={{ __html: NO_SCRIPT_CSS }} />
        </noscript>
        <script dangerouslySetInnerHTML={{ __html: PAGE_TURN }} />
        <script dangerouslySetInnerHTML={{ __html: ARRIVING }} />
        <script dangerouslySetInnerHTML={{ __html: EARLY }} />
        {/* Before the first paint: a direct card link or an already opened
            session must not show the sealed pack's poster at all. */}
        <script dangerouslySetInnerHTML={{ __html: DEALT_JS }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(person).replace(/</g, "\\u003c") }}
        />
        {children}
        <Alive />
      </body>
    </html>
  );
}
