"use client";

import { useStore, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { loadFonts } from "@/lib/pack/fonts";
import { idle, rests, unpackedFile } from "@/lib/pack/idle";
import { layInStrips } from "@/lib/pack/strips";
import { refreshPeriod } from "@/lib/pack/refresh";
import { artSrc, cards } from "@/lib/cards";
import { clearArtDepth, setArtDepth } from "@/lib/pack/art-depth";
import { createArtClock, type ArtClock } from "@/lib/pack/art-clock";
import { ArtLoop } from "./art-loop";
import { readyScratch } from "./picture-wipe";
import { coastUniforms } from "@/lib/pack/coast-wind";
import {
  coastPicture,
  fetchAheadOfHand,
  fetchReverse,
  picture,
  requestCards,
  requestFirstImages,
  reverseAsked,
  reverseFirst,
  reversePicture,
} from "@/lib/pack/first-images";
import { lowPowerDevice, oneCardHand, portraitCoast, textureDpr } from "@/lib/pack/layout";
import type { GithubSnapshot } from "@/lib/pack/github-card";
import type { DetailRoute } from "@/lib/pack/routes";
import { inksUnderLight, PAGE_PICTURE } from "@/lib/pack/page-picture";
import {
  drawArtMask,
  drawBackScene,
  drawCardBack,
  drawCardFront,
  drawFinishMasks,
  drawPouch,
  pouchAlpha,
  type PouchPrint,
} from "@/lib/pack/textures";

/** What the sealed pack needs before it may be seen: its two prints. */
export interface PouchTextures {
  map: THREE.CanvasTexture;
  /** Height (R), roughness (G), metalness (B). */
  surface: THREE.CanvasTexture;
  /** Holographic film strength (R) and thickness (G). */
  film: THREE.CanvasTexture;
  backMap: THREE.CanvasTexture;
  backSurface: THREE.CanvasTexture;
  backFilm: THREE.CanvasTexture;
  /** The film's outline: the crimp teeth are cut (G), shared by every sheet. */
  alpha: THREE.CanvasTexture;
}

/** Everything the cards need; drawn after the pack is on stage, a card at a time. */
export interface CardTextures {
  /** Five panels in one video frame, in collector order. */
  fan: ArtLoop;
  /** Where the art is in its loop: the strip and every card's own loop follow it. */
  clock: ArtClock;
  /** One looping, muted video per card (may still be loading). */
  videos: ArtLoop[];
  /** The poster frame of each video: the art until the video has a frame. */
  posters: (THREE.Texture | null)[];
  /** White where the art shows through the front; the art plane's alpha map. */
  artMasks: THREE.CanvasTexture[];
  fronts: THREE.CanvasTexture[];
  backs: THREE.CanvasTexture[];
  /** Fetch and lay down the illustration, while the front is still showing. The open card's comes before all others. */
  illustrate: (index: number, open?: boolean) => void;
  /** Only fetch it, right behind the open card's. */
  expect: (index: number) => void;
  /** Fetch those nobody has turned to yet, one after the other. */
  expectRest: () => Promise<void>;
  /** The pictures the pages open on, ready for a press in the top bar. */
  readyPages: () => void;
  /** The On GitHub reverse with the earlier half year; null on every other card. */
  backsEarlier: (THREE.CanvasTexture | null)[];
  blanks: THREE.CanvasTexture[];
  /** The Interests reverse's kite, its sail; null if it never loads. */
  kite: THREE.Texture | null;
  masks: {
    metal: THREE.CanvasTexture;
    rough: THREE.CanvasTexture;
    irid: THREE.CanvasTexture;
    bump: THREE.CanvasTexture | null;
    thickness: THREE.CanvasTexture | null;
    foil: THREE.CanvasTexture | null;
    emboss: THREE.CanvasTexture | null;
    clearcoat: THREE.CanvasTexture | null;
  }[];
}

export interface PackTextures {
  /** One image and GPU allocation, five differently cropped views. */
  coast: THREE.Texture[] | null;
  pouch: PouchTextures | null;
  cards: CardTextures | null;
}

/** What the kite's page waits at most for the picture on the card it goes back to. */
const SOUVENIR_WAIT_MS = 300;
/** And a page opened directly, whose own picture goes into its card's. */
const PAGE_WAIT_MS = 1500;

/** What the turn of a card a link opens waits at most for the picture it turns to. */
const LINK_WAIT_MS = 1200;
/** A picture that comes this long after its card was picked comes up in so many steps, this far apart. */
const LATE = { after: 300, steps: 6, every: 40 };

/** The joined picture's finer print is laid down this long after the press, when the cards lie still. */
const FINE_AFTER_MS = 1100;

/**
 * Draws the canvas textures in two stages. The pouch print comes first and
 * is uploaded to the GPU straight away, so the pack can be revealed as soon
 * as its skin is real. The cards (five fronts, reverses, masks, the videos)
 * follow one card per idle slot: they stay hidden inside the pack until the
 * visitor opens it, so nothing waits for them.
 */
export function usePackTextures(
  github: GithubSnapshot | null,
  /** False while the pack is entering: the cards' textures wait so the entrance keeps its frames. */
  cardsMayDraw: boolean,
  souvenir: boolean,
  /** The card whose page is open over the stage as it is set out. */
  under: number | null,
  /** The visitor put the five together again to look at the picture. */
  joined: boolean,
  /** The card held up, or -1. */
  held: number,
): PackTextures {
  const store = useStore();
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const [pouch, setPouch] = useState<PouchTextures | null>(null);
  const [landscape, setLandscape] = useState<THREE.Texture[] | null>(null);
  const [cardTex, setCardTex] = useState<CardTextures | null>(null);
  const mayDraw = useRef(cardsMayDraw);
  const resume = useRef<(() => void) | null>(null);
  const inHand = useRef({ card: -1, since: 0 });
  useEffect(() => {
    inHand.current = { card: held, since: performance.now() };
  }, [held]);
  /** The coast's finer print: fetched when the cards are joined, laid down once they lie still. */
  const refine = useRef<(() => void) | null>(null);
  const fine = useRef<"no" | "fetch" | "show">("no");
  useEffect(() => {
    if (!joined) return;
    if (fine.current === "no") fine.current = "fetch";
    refine.current?.();
    const settled = setTimeout(() => {
      fine.current = "show";
      refine.current?.();
    }, FINE_AFTER_MS);
    return () => clearTimeout(settled);
  }, [joined]);
  // Let go a frame early, a picture went up to the graphics card once more.
  useEffect(() => () => landscape?.forEach((tile) => tile.dispose()), [landscape]);
  useEffect(() => {
    mayDraw.current = cardsMayDraw;
    if (cardsMayDraw) resume.current?.();
  }, [cardsMayDraw]);

  useEffect(() => {
    let alive = true;
    let pouchMade: PouchTextures | null = null;
    let cardsMade: CardTextures | null = null;
    let kite: THREE.Texture | null = null;
    let depth: THREE.Texture | null = null;
    let coast: THREE.Texture[] | null = null;
    let stopWatching: (() => void) | undefined;
    const dpr = textureDpr();
    const aniso = gl.capabilities.getMaxAnisotropy();
    const wrap = (c: HTMLCanvasElement, srgb = true) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(8, aniso);
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    };
    const period = refreshPeriod();
    // Nothing but the cards is waited for: a link to one of them, the hand come back to.
    const awaited = mayDraw.current && under === null;
    if (souvenir) requestCards("interests");
    (async () => {
      // Stage one: the pack's skin, drawn and uploaded before anything else.
      // The prints start loading alongside the scene module.
      const [fonts, first] = await Promise.all([loadFonts(), requestFirstImages()]);
      if (!alive) return;
      let print = first.print;
      const front = drawPouch(fonts, dpr, true, print, souvenir);
      const back = drawPouch(fonts, dpr, false, first.backPrint);
      const skin: PouchTextures = {
        map: wrap(front.map),
        surface: wrap(front.surface, false),
        film: wrap(front.film, false),
        backMap: wrap(back.map),
        backSurface: wrap(back.surface, false),
        backFilm: wrap(back.film, false),
        alpha: wrap(pouchAlpha(), false),
      };
      pouchMade = skin;
      for (const t of Object.values(skin)) gl.initTexture(t);
      setPouch(skin);
      invalidate();
      // The cards did not wait for a slow wrapper. Its print is laid over the
      // plain film when it comes, before the pack is next in sight.
      if (!print || !first.backPrint)
        void first.wrapper.then(async ([lateFront, lateBack]) => {
          await idle();
          if (!alive) return;
          const lay = (sheet: PouchPrint, [map, surface, film]: THREE.Texture[]) => {
            map.image = sheet.map;
            surface.image = sheet.surface;
            film.image = sheet.film;
            map.needsUpdate = surface.needsUpdate = film.needsUpdate = true;
          };
          if (lateFront && !print) {
            print = lateFront;
            lay(drawPouch(fonts, dpr, true, print, souvenir), [skin.map, skin.surface, skin.film]);
            void loadCoast();
            await idle();
            if (!alive) return;
          }
          if (lateBack && !first.backPrint)
            lay(drawPouch(fonts, dpr, false, lateBack), [
              skin.backMap,
              skin.backSurface,
              skin.backFilm,
            ]);
          invalidate();
        });

      // A first tap can beat the card drawings. The reverse sheet is a
      // single upload, independent of those drawings and ready during arrival.
      // Fetch only the print cut for this stage. A resize within one
      // composition is free. On rotation keep the last sheet until its
      // replacement is ready, and discard late responses from old sizes.
      let wantedPortrait: boolean | undefined;
      const loadCoast = async () => {
        const tall = portraitCoast(store.getState().size);
        if (!print || tall === wantedPortrait) return;
        wantedPortrait = tall;
        const name = coastPicture(tall);
        const [sea, wind] = await Promise.all([
          picture(`${name}.webp`),
          picture(`${name}-wind.webp`),
        ]);
        const wanted = () => alive && tall === wantedPortrait;
        if (!sea || !wanted() || !(await layCoast(sea, wanted))) return;
        // Where its wind blows (lib/pack/coast-wind.ts). Without it the picture stands still.
        coastUniforms.uCoastMap.value?.dispose();
        coastUniforms.uCoastMap.value = null;
        if (wind) {
          const map = new THREE.Texture(wind);
          map.generateMipmaps = false;
          map.minFilter = THREE.LinearFilter;
          map.needsUpdate = true;
          coastUniforms.uCoastMap.value = map;
        }
        finer.name = "";
        refine.current?.();
      };
      const layCoast = async (print: HTMLImageElement, wanted: () => boolean) => {
        const sheet = new THREE.Texture(print);
        sheet.colorSpace = THREE.SRGBColorSpace;
        sheet.anisotropy = Math.min(4, aniso);
        sheet.repeat.x = 1 / cards.length;
        const tiles = cards.map((_, i) => {
          const tile = i ? sheet.clone() : sheet;
          tile.offset.x = i / cards.length;
          tile.needsUpdate = true;
          return tile;
        });
        // Room for all of it first, then the picture itself.
        sheet.source.dataReady = false;
        gl.initTexture(sheet);
        const whole = await unpackedFile(print);
        const laid = await layInStrips(gl, sheet, whole, wanted);
        sheet.source.dataReady = true;
        if (whole !== print) (whole as ImageBitmap).close();
        if (!laid) sheet.dispose();
        else {
          // The one before is let go once no card shows it (above).
          coast = tiles;
          setLandscape(tiles);
          invalidate();
        }
        return laid;
      };
      // In the opening the picture is up for a second and moving. Joined, it
      // stays to be looked at: the same print again with nearly twice the grain.
      const finer = {
        name: "",
        laid: false,
        print: Promise.resolve<HTMLImageElement | null>(null),
      };
      refine.current = () => {
        if (fine.current === "no" || !coast) return;
        const name = `${coastPicture(!!wantedPortrait)}-fine.avif`;
        if (finer.name !== name)
          Object.assign(finer, {
            name,
            laid: false,
            print: picture(name).then(async (img) => {
              await img?.decode().catch(() => {});
              return img;
            }),
          });
        if (fine.current !== "show" || finer.laid) return;
        void finer.print.then((print) => {
          if (!alive || !print || finer.name !== name || finer.laid) return;
          finer.laid = true;
          void layCoast(print, () => alive && finer.name === name);
        });
      };
      void loadCoast();
      stopWatching = store.subscribe((state, last) => {
        if (state.size !== last.size) void loadCoast();
      });

      // Stage two: the cards, once the entrance is over, one texture per idle
      // slot, each uploaded as it is drawn so no single frame pays for all of them.
      // The small posters load in parallel. Use them until the cards
      // actually come out, including when a browser blocks autoplay.
      if (!mayDraw.current)
        await new Promise<void>((resolve) => {
          resume.current = resolve;
        });
      resume.current = null;
      if (!alive) return;
      const rest = rests(awaited);
      const linked = first.linked;
      // The card a link opens has the line to itself.
      const after = (now: boolean, src: string) =>
        now ? picture(src) : Promise.all(first.posters).then(() => (alive ? picture(src) : null));
      after(linked < 0, "/art/depth.webp").then((map) => {
        if (!alive || !map) return;
        depth = setArtDepth(map, gl, invalidate);
      });
      after(linked < 0 || cards[linked].id === "interests", "/backs/kite.webp").then((sail) => {
        if (!alive || !sail) return;
        kite = new THREE.Texture(sail);
        kite.colorSpace = THREE.SRGBColorSpace;
        kite.anisotropy = Math.min(8, aniso);
        kite.needsUpdate = true;
        gl.initTexture(kite);
        if (cardsMade) {
          cardsMade = { ...cardsMade, kite };
          setCardTex(cardsMade);
          invalidate();
        }
      });
      await rest();
      if (!alive) return;
      const fronts: THREE.CanvasTexture[] = [];
      const backs: THREE.CanvasTexture[] = [];
      const backsEarlier: (THREE.CanvasTexture | null)[] = [];
      const blanks: THREE.CanvasTexture[] = [];
      const artMasks: THREE.CanvasTexture[] = [];
      const masks: CardTextures["masks"] = [];
      const made = (t: THREE.CanvasTexture) => {
        gl.initTexture(t);
        return t;
      };
      const bail = () => {
        [...fronts, ...backs, ...new Set(blanks), ...artMasks].forEach((t) => t.dispose());
        backsEarlier.forEach((t) => t?.dispose());
        masks.forEach((mm) => Object.values(mm).forEach((t) => t?.dispose()));
      };
      // The blank reverse (the clean sheet that flies into the camera as a
      // card becomes a page) reads nothing from its card: one sheet serves all
      // five, drawn and uploaded once (about 12 MB of GPU memory each at 2x).
      const blank = made(wrap(drawCardBack(cards[0], fonts, dpr, true)));
      blanks.push(blank);
      await rest();
      if (!alive) return bail();
      // Text, links and both calendar ranges are immediately usable. The
      // decorative scene is shared between ranges and never gates a turn.
      const reverse = (c: (typeof cards)[number], range: 0 | 1 = 0) => {
        const face = drawCardBack(c, fonts, dpr, false, github, range);
        drawBackScene(face, c, fonts, null);
        return made(wrap(face));
      };
      const requested = new Set<number>();
      const expect = async (index: number) => {
        if (cards[index] && !requested.has(index)) await fetchReverse(cards[index]);
      };
      const expectRest = async () => {
        for (let i = 0; alive && i < cards.length; i++) await expect(i);
      };
      // A card's print turns into its page's header picture (page-picture).
      const opened = new Set<DetailRoute>();
      const readyPage = async (route: DetailRoute) => {
        if (!alive || opened.has(route)) return;
        opened.add(route);
        const img = await picture(PAGE_PICTURE[route].src);
        if (alive && img) await readyScratch(img);
      };
      const readyPages = () => void readyPage("/work").then(() => readyPage("/contact"));
      const illustrate = (index: number, open = false) => {
        const card = cards[index];
        const asked = requested.has(index);
        requested.add(index);
        const coming = asked ? null : picture(reversePicture(card), open ? "high" : "auto");
        if (open) reverseFirst(card);
        if (!coming) return;
        reverseAsked(coming);
        const laid = coming.then(async (img) => {
          if (!alive) return null;
          if (!img) {
            // Not here this time: the next turn of the card asks again.
            requested.delete(index);
            return null;
          }
          const { card: open, since } = inHand.current;
          // Its card is being read already: it comes up out of the paper.
          if (open === index && performance.now() - since > LATE.after) {
            const face = backs[index];
            const before = document.createElement("canvas");
            before.width = face.image.width;
            before.height = face.image.height;
            before.getContext("2d")!.drawImage(face.image, 0, 0);
            for (let step = 1; step < LATE.steps; step++) {
              drawBackScene(face.image, card, fonts, img, step / LATE.steps, before);
              face.needsUpdate = true;
              invalidate();
              await new Promise((resolve) => setTimeout(resolve, LATE.every));
              if (!alive) return null;
            }
            face.image.getContext("2d")!.drawImage(before, 0, 0, 504, 704);
          }
          for (const t of [backs[index], backsEarlier[index]]) {
            if (!t) continue;
            const top = drawBackScene(t.image, card, fonts, img);
            // Up already, it is there at once; in the hand or on its way there
            // nobody sees its reverse, and nothing is held up.
            if (inHand.current.card === index) {
              t.needsUpdate = true;
              gl.initTexture(t);
            } else if (!(await layInStrips(gl, t, t.image, () => alive, top))) return null;
            t.userData.hasScene = true;
          }
          invalidate();
          return img;
        });
        const { detailRoute } = card;
        if (detailRoute) void laid.then(() => readyPage(detailRoute));
        // Its page turns into this print, or the sky that is drawn on.
        const lit = laid.then(async (img) => {
          if (!img || (!card.detailRoute && card.id !== "interests")) return;
          await idle();
          const print = await inksUnderLight(img);
          if (alive) backs[index].userData.print = print;
        });
        return { laid, lit };
      };
      for (const c of cards) {
        fronts.push(made(wrap(drawCardFront(c, fonts, dpr))));
        await rest();
        if (!alive) return bail();
        backs.push(reverse(c));
        await rest();
        if (!alive) return bail();
        backsEarlier.push(c.id === "github" && github ? reverse(c, 1) : null);
        if (c !== cards[0]) blanks.push(blank);
        artMasks.push(wrap(drawArtMask(c), false));
        const m = drawFinishMasks(c);
        masks.push({
          metal: wrap(m.metal, false),
          rough: wrap(m.rough, false),
          irid: wrap(m.irid, false),
          bump: m.bump ? wrap(m.bump, false) : null,
          thickness: m.thickness ? wrap(m.thickness, false) : null,
          foil: m.foil ? wrap(m.foil, false) : null,
          emboss: m.emboss ? wrap(m.emboss, false) : null,
          clearcoat: m.clearcoat ? wrap(m.clearcoat, false) : null,
        });
        await rest();
        if (!alive) return bail();
      }
      // From a page a card shows its reverse from the first frame: it comes
      // with its picture, unless that keeps the page waiting.
      const shown = souvenir ? cards.findIndex((c) => c.id === "interests") : (under ?? linked);
      if (shown >= 0) {
        const linkOnly = !souvenir && under === null;
        const wait = souvenir ? SOUVENIR_WAIT_MS : linkOnly ? LINK_WAIT_MS : PAGE_WAIT_MS;
        const print = illustrate(shown);
        await Promise.race([
          linkOnly ? print?.laid : print?.lit,
          new Promise((resolve) => setTimeout(resolve, wait)),
        ]);
        if (!alive) return bail();
      }
      // The scene samples each video once per screen refresh. A loop plays
      // evenly when every frame is held for two refreshes; at one refresh a
      // frame, a video whose clock sits near the screen's skips and doubles
      // frames. So the 60 fps cut goes to screens of 100 Hz and up, and the
      // 30 fps one to the rest and to phones.
      // Preview switch: ?loops=30 or ?loops=60 forces one cut, to compare them.
      const forced = new URLSearchParams(window.location.search).get("loops");
      const [refresh, images] = await Promise.all([
        period,
        // On a phone the other four are out of sight behind a linked card, and follow.
        linked < 0 || !oneCardHand(store.getState().size)
          ? Promise.all(first.posters)
          : first.posters[linked].then((own) => cards.map((_, i) => (i === linked ? own : null))),
      ]);
      if (!alive) return bail();
      const touch =
        lowPowerDevice() ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia("(any-pointer: coarse)").matches;
      const fast = forced === "60" || (forced !== "30" && refresh < 10);
      const clock = createArtClock();
      const fan = new ArtLoop("/art/cover-fan.mp4", undefined, touch, aniso, clock);
      // Each front supplies its own slice on uv1, leaving uv free for the print.
      fan.texture.channel = 1;
      const videos = cards.map((c) => {
        const src = artSrc(c.artAsset);
        return new ArtLoop(src.mp4, fast ? src.webmFast : src.webm, touch, aniso, clock);
      });
      if (process.env.NODE_ENV !== "production") {
        (window as unknown as { __packVideos?: HTMLVideoElement[] }).__packVideos = videos.flatMap(
          (loop) => (loop.video ? [loop.video] : []),
        );
      }
      const posterTexture = (img: HTMLImageElement) => {
        const t = new THREE.Texture(img);
        t.colorSpace = THREE.SRGBColorSpace;
        t.minFilter = THREE.LinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        t.needsUpdate = true;
        return t;
      };
      const posters = images.map((img) => (img ? posterTexture(img) : null));
      cardsMade = {
        fan,
        clock,
        videos,
        posters,
        artMasks,
        fronts,
        backs,
        backsEarlier,
        illustrate,
        expect,
        expectRest,
        readyPages,
        blanks,
        kite,
        masks,
      };
      if (process.env.NODE_ENV !== "production") {
        (window as unknown as { __packTex?: unknown }).__packTex = cardsMade;
      }
      setCardTex(cardsMade);
      invalidate();
      // A front the cards did not wait for is laid into its window when it comes.
      const layLate = () =>
        first.late.forEach((whole, i) => {
          void whole.then((img) => {
            if (!alive || !img || !cardsMade || cardsMade.posters[i]) return;
            const posters = [...cardsMade.posters];
            posters[i] = posterTexture(img);
            cardsMade = { ...cardsMade, posters };
            setCardTex(cardsMade);
            invalidate();
          });
        });
      if (linked < 0) {
        layLate();
        return void fetchAheadOfHand();
      }
      const all = await Promise.all(first.posters);
      if (!alive) return;
      const own = cardsMade.posters[linked];
      cardsMade = {
        ...cardsMade,
        posters: all.map((img, i) => (i === linked ? own : img ? posterTexture(img) : null)),
      };
      setCardTex(cardsMade);
      invalidate();
      layLate();
    })();
    return () => {
      alive = false;
      resume.current?.();
      refine.current = null;
      stopWatching?.();
      kite?.dispose();
      if (depth) clearArtDepth(depth);
      if (pouchMade) Object.values(pouchMade).forEach((t) => t.dispose());
      if (cardsMade) {
        cardsMade.fan.dispose();
        cardsMade.videos.forEach((loop) => loop.dispose());
        cardsMade.posters.forEach((t) => t?.dispose());
        cardsMade.artMasks.forEach((t) => t.dispose());
        cardsMade.masks.forEach((m) => Object.values(m).forEach((t) => t?.dispose()));
        [...cardsMade.fronts, ...cardsMade.backs, ...new Set(cardsMade.blanks)].forEach((t) =>
          t.dispose(),
        );
        cardsMade.backsEarlier.forEach((t) => t?.dispose());
      }
    };
  }, [gl, invalidate, github, souvenir, under, store]);

  return { pouch, cards: cardTex, coast: landscape };
}
