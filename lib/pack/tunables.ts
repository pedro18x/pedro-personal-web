/**
 * Every tunable value of the pack experience, named and with units.
 * World units are centimetres at the z = 0 plane (a card is 6.3 × 8.8).
 */
export const CARD = {
  width: 6.3, // cm
  height: 8.8, // cm
  thickness: 0.05, // cm; real stock is ~0.03, slightly thicker reads better
  cornerRadius: 0.3, // cm
  /** Texture pixels per centimetre for card faces. */
  texturePxPerCm: 100,
};

export const PACK = {
  width: 7.0, // cm (design: 70 × 100 mm at 8 px/mm)
  height: 10.0, // cm
  /** Height of the crimped seal at the bottom (zigzag + crimp band). */
  sealHeight: 0.7, // cm
  /**
   * The lid = top crimp (0.7) + the upper half of the tear strip, torn off
   * along the printed dashed line 0.95 cm below the top edge.
   */
  lidHeight: 0.95, // cm
  /** How far each lip of the mouth bows out once the lid is gone. */
  gape: 1.05, // cm
  /** Low dome of the front sheet around the card stack (a tight booster, not a pillow). */
  inflation: 0.2, // cm
  /** Fraction of the belly on the back sheet (the fin seal keeps it flatter). */
  backInflation: 0.8,
  segmentsX: 56,
  segmentsY: 80,
  /** Columns along the strip (a tear front needs a fine grid to run smoothly). */
  stripSegmentsX: 84,
  stripSegmentsY: 6,
};

/** The tear: a hand pinches the strip's left corner and pulls it across. */
export const TEAR = {
  /** cm above the face where the hand plane sits (the pointer moves in it). */
  handZ: 1.0,
  /** Largest fold behind the tear front, cm (the film doubles back over the front). */
  bend: 0.6,
  /** Torsion of the detached ribbon at its free end, radians: a hint, so it is not a plank (1.1 read as a swirl). */
  twist: 0.25,
  /** Critical spring response, per second: carries velocity with about 22 ms of tracking lag. */
  handFollow: 90,
  /** Where along the strip, cm from its left edge, the pinched corner starts to part. */
  bite: 0.15,
  /**
   * A drag starts with the seam at the corner and the finger further in. The
   * seam makes that up over at least this much of the way (cm), and then runs
   * this far ahead of the finger: the torn film rises right under it. Pulled
   * up instead, by the seal (`within` this share of the strip), the corner
   * peels as well: this much of the seam at most, over this much of a pull.
   */
  reach: { over: 1.4, ahead: 0.35, peel: { within: 0.4, most: 1.3, over: 3 } },
  /**
   * The automatic pull, in shares of its way and of its time: the corner parts
   * (`bite`, over by `biteBy`), the seal holds with only a `creep`, and from
   * `rip` it gives, gathering speed by this power.
   */
  pull: { bite: 0.11, biteBy: 0.28, creep: 0.08, rip: 0.27, gather: 2.3 },
  /**
   * How the pack answers it: degrees it leans after the hand and turns, and
   * pack heights it is drawn up; what is left of that (`give`) once the seal
   * rips, and how far back it kicks as the strip lets go.
   */
  lean: { roll: 2.4, turn: 4, up: 0.012, give: 0.6, kick: 0.45 },
  /**
   * The strip in a hand that drags it: how far past upright it folds over toward
   * the pull (radians), over how much of the tear it gets there, and the soft
   * spring its free end trails the hand on (per second, share of critical,
   * radians per cm behind per cm of strip, and the most of it).
   */
  held: { over: 0.78, by: 0.16, spring: 15, damping: 0.62, trail: 0.9, most: 0.6 },
  /** Tear progress that commits the opening on release: a seal torn a third of the way is torn. */
  commit: 0.33,
  /** Hand speed along the seam (cm/s) that commits regardless of progress. */
  flick: 22,
  /** Progress at which the strip lets go in the hand during a drag. */
  finish: 0.985,
  /** Where the hand ends after commitment, in pack units. */
  handEnd: { x: 5.4, y: 1.4, z: 1.6 },
};

/**
 * The pack pulled by its seal some other way than the seam tears
 * (lib/pack/tug.ts): the most it gives, cm, and the pull that takes half of
 * that; the share of the tear by which it has stopped; radians it rolls per
 * cm given and cm off its middle, and turns per cm given sideways; and its
 * springs, per second and share of critical, in the hand and let go.
 */
export const TUG = {
  most: 2.2,
  soft: 3.2,
  until: 0.5,
  roll: 0.016,
  turn: 0.07,
  held: { spring: 34, damping: 1 },
  back: { spring: 15, damping: 0.52 },
};

export const CAMERA = {
  fov: 24, // degrees
  distance: 34, // cm from the z = 0 plane
};

/** The wall behind the stage, which only shows shadows: how dark, and how far behind the middle (cm, per scale of the pack). */
export const WALL = { ink: "#2b332a", shade: 0.13, behind: 1.05 };

/** The sealed pack at rest: its turn (degrees) and its height above the stage's middle (cm). */
export const PACK_REST = { y: 0.4, rx: -6, ry: -14, rz: -4 };

/**
 * The opening scene: one continuous product shot from the whole suspended
 * pack seen at three quarters to the interactive framing. Seconds from
 * visual readiness; every beat is a label on one timeline.
 */
export const ENTRANCE = {
  /** How much quicker it runs for a visitor who has pressed the pack already. */
  awaited: 1.6,
  /**
   * Seconds from the first live frame. The weight and light settle during
   * the turn so there is no separate wait for the invitation. The turn starts
   * as the still's last trace goes (80 ms, .pack-poster[data-cut]): any sooner
   * and the pack is seen twice, a little apart. Until then both keep the
   * still's own move.
   *
   * One move from the first paint to rest: it is quickest as the pack comes
   * in and only slows from there. The turn used to crawl at a sixth of its top
   * speed until the scene came, then go round in a quarter of a second and
   * crawl again (Pedro, 2026-12-28: "the entrance animation is kinda rough").
   * So the still's own turn starts quick (`preroll.pace`) and the reveal is
   * long and sets off at about the speed the still has by then (`revealEase`,
   * a cubic-bezier). Change one and look at the speeds of both together.
   */
  beats: {
    material: 0.08,
    light: 0.08,
    reveal: 0.08,
    sway: 0.9,
    weight: 0.42,
    invite: 0.74,
    ready: 1.68,
  },
  /** How long the pull-back (reveal) and the settle (weight) take, from their beats. */
  revealDuration: 1.58,
  revealEase: [0.41, 0.33, 0.57, 1] as const,
  weightDuration: 1.1,
  /** The highlight travels with the turn. */
  lightDuration: 1.5,
  /** The drift of the first beat: a slow move that eases in at the cut, under the still's own. */
  driftDuration: 0.8,
  /**
   * A camera arc during the pull-back. Both ends meet their authored framing
   * exactly. Negative yaw swings toward the front, with the turn.
   */
  arc: { yaw: -5, lift: 0.04 },
  /**
   * The shot's start, per composition. `target` is the point on the pack the
   * camera looks at (pack-local cm; +x is the pack's right, +y its top).
   * `eye` is the direction from that point to the camera in pack-local
   * space (turned with the pack); `distance` is in pack heights.
   */
  // About 53 degrees off the face, a little from above, and further than the
  // rest so the pack comes toward the visitor. It began edge-on (eye x 1,
  // z 0.12), tipped 12 and rolled 10 degrees: for the 1.5 s before the scene
  // could render, the page showed a thin tilted sliver, and Pedro (2026-11-13):
  // "the boosterpack is tilted in this weird state that its ugly".
  desktop: {
    target: { x: 0, y: 0.1, z: 0.1 },
    eye: { x: 0.8, y: 0.12, z: 0.6 },
    distance: 4.2,
  },
  // (On a phone a little nearer the face: at 53 degrees the narrow pack read as a book's spine.)
  mobile: {
    target: { x: 0, y: 0.1, z: 0.1 },
    eye: { x: 0.72, y: 0.12, z: 0.69 },
    distance: 6.4,
  },
  /**
   * The pack at frame one, relative to its rest: turned a little further,
   * barely tipped, higher and off the wall. Angles in degrees, offsets in
   * pack heights (dx, dy) and cm (dz).
   */
  start: { turn: -14, pitch: 5, roll: -3, dx: 0.02, dy: 0.04, dz: 1.1 },
  /**
   * The first beat's own motion, easing in and out: the eye slides a little
   * along the crimp (cm, pack-local x), the pack turns a little further and
   * the camera dollies 3%.
   */
  drift: { pan: 0.2, turn: -2, dolly: 0.03 },
  /** Weight: the drop to the rest height (pack heights), the pitch of the one damped nod (degrees). */
  settle: { drop: 0.045, out: 0.9, nod: 1.6 },
  /**
   * Studio reflection: how far the environment is turned at frame one
   * (degrees, about vertical) and how far it turns during the light beat,
   * so the studio's tall panel slides across the crimp and the pouch.
   */
  env: { spin: 30, sweep: 38 },
  /**
   * The grazing light: a narrow source placed each frame where the studio
   * would put it to throw a highlight along the surface being looked at,
   * the crimp first (its ridges tilt up toward the seal), then the pouch
   * below it. `tilt` is the surface normal's pitch at the sweep's start and
   * end (degrees, toward the top edge); `across` its yaw (toward the fold).
   */
  graze: {
    tilt: { from: 24, to: -10 },
    across: { from: 36, to: -6 },
    peak: 1.2,
    rest: 0.24,
    /** Where the light rests after the scene: a faint rim on the strip from up and to the right. */
    restDirection: { x: 0.35, y: 0.75, z: 0.55 },
  },
  /** Shadow softness (VSM radius drive) at frame one and just before the settle. */
  shadow: { start: 0.85, lifted: 0.45 },
  /** A press or a key during the sequence finishes it from where it is. */
  earlySettle: 0.3,
  /**
   * The still's own move. The page shows the shot's first frame while the
   * scene loads (0.3 s on a fast laptop, seconds on a phone), and a frozen
   * frame followed by a shot that starts at speed read as stuck, then
   * started. A slow lens zoom alone still read as stuck, with the pack turned
   * away. So from its first paint the still comes round toward the visitor
   * (`turn`, degrees) and closer (`zoom`): lib/pack/preroll.ts. The scene
   * takes both over on the same pixels at the cut, wherever they have got to.
   * Fastest on the first frame and gentler from there: most of it (`share`) is
   * gone at the `quick` pace, the rest at the `slow` one (seconds), so a phone
   * that waits longer still sees it move. At rest by `duration`.
   * `knots`: the seconds the CSS has keyframes at.
   */
  preroll: {
    duration: 8,
    pace: { quick: 0.36, slow: 3.4, share: 0.89 },
    knots: [0, 0.08, 0.16, 0.25, 0.35, 0.46, 0.6, 0.8, 1.05, 1.4, 1.9, 2.6, 3.6, 5.2, 8],
    /** Still no scene when it has come to rest: the way round to the settled pack (seconds, slowLoad). */
    settle: 1,
    desktop: { turn: 24, zoom: { from: 1, to: 1.08 } },
    // (A phone's pack began at a third of the screen's width.)
    mobile: { turn: 19, zoom: { from: 1.15, to: 1.4 } },
  },
  /**
   * The pack comes in as soon as its picture has decoded: it fades in (`fade`,
   * the share of `duration` it takes) while it comes into focus, and rises to
   * its place from a little below (`from`, share of the window's height). The
   * lens, the rise and the live camera share a clock. The cut waits for the
   * focus; the rise goes on through it.
   */
  appear: {
    duration: 0.34,
    blur: 8,
    ease: [0.4, 0, 0.2, 1] as const,
    fade: 0.6,
    rise: { from: 0.055, duration: 1.15, ease: [0.16, 1, 0.3, 1] as const },
  },
};

/** Breakpoint below which the hand becomes a centred carousel. */
export const MOBILE_MAX_WIDTH = 600;
/** Where the hand holds one large card in front (layout.ts, oneCardHand). */
export const ONE_CARD_QUERY = `(max-width: ${MOBILE_MAX_WIDTH - 1}px), (max-aspect-ratio: 5/6)`;

/**
 * Marks <html data-pack-still> once the opening still's image has decoded, so
 * its arrival (PREROLL_CSS) starts from the image, not from the first paint:
 * over 3G the image lands seconds later, and the pull had already run.
 * Inline in the poster's markup, it runs as the HTML is parsed. A failed
 * image releases it too (nothing to show, nothing to wait for).
 *
 * The line is free from then on, so the pack's two prints start here rather
 * than once the app has run (first-images.ts asks for the same files and gets
 * these; the sizes follow textureDpr).
 *
 * A press on the still is kept from here too (`html[data-pack-eager]`, the
 * count of them), also before the app has run: the pack gives at once
 * (globals.css), and opens as soon as it has landed. Heard on the way down:
 * while React takes the page over it stops a click before it comes back up.
 * A pull at the seal counts once it is one, not where it ends: the live pack
 * may have come by then. So does Enter on Open the pack, its button. A press
 * that outlasts the still is the live pack's, told by a `pack-press` event; so
 * is one the scene says it was too new to feel (`pack-missed`).
 */
export const STILL_READY_JS =
  "(function(){var d=document.documentElement,i=document.querySelector('.pack-poster-motion img');" +
  "function print(f){var p=new Image();p.fetchPriority='low';p.src='/pack-print-'+f}" +
  `function prints(){var phone=Math.min(screen.width,screen.height)<${MOBILE_MAX_WIDTH},` +
  "m=Math.min(phone?1.5:2,devicePixelRatio||1)<=1.5?'-m':'';" +
  "print('front'+m+'.webp');print('back'+m+'.avif')}" +
  "function go(){d.dataset.packStill='1';if(!d.dataset.packSkip)prints()}" +
  "function ok(){i.decode?i.decode().then(go,go):go()}" +
  "function still(){return!!document.querySelector('[data-phase=loading]')&&!d.dataset.packSkip}" +
  "function keep(o,p){" +
  "var h=innerHeight,b=o.closest('a,button'),s=still();" +
  "if(!s&&(b||!l))return;" +
  "if(b?b.matches('.pack-invitation'):" +
  "Math.abs(p.clientX-innerWidth/2)<h*.25&&Math.abs(p.clientY-h*.472)<h*.33)" +
  "if(s)d.dataset.packEager=1+(+d.dataset.packEager||0)%2;else dispatchEvent(new Event('pack-press'))}" +
  // `t`: where the press went down; 0 once it has counted as a pull. `l`: on the still.
  "var t,l,o={capture:true,passive:true};" +
  "addEventListener('pack-missed',function(){l=1});" +
  "function pull(e,p){if(t&&Math.abs(p.clientX-t.clientX)>24){keep(e.target,t);t=0}}" +
  "addEventListener('pointerdown',function(e){t=e.isPrimary&&!e.button?e:0;l=still()},o);" +
  "addEventListener('touchmove',function(e){pull(e,e.touches[0])},o);" +
  "addEventListener('mousemove',function(e){if(e.buttons)pull(e,e)},o);" +
  "addEventListener('click',function(e){if(t!==0)keep(e.target,e);t=l=void 0},true);" +
  "if(!i)return go();if(i.complete)ok();else{i.addEventListener('load',ok);i.addEventListener('error',go)}})()";

/**
 * The sealed pack at rest never quite stops: a slow sway carried out of the
 * opening scene's settle. Four sines with unrelated periods (s), so the
 * motion never visibly loops. Angles in degrees; float in pack heights.
 * Each starts in the direction the scene ends moving: still turning toward
 * the front, still sinking.
 */
export const IDLE = {
  turn: 2.2,
  nod: 1.1,
  lean: 0.5,
  float: 0.018,
  periods: { turn: 7.4, nod: 5.9, lean: 9.1, float: 4.6 },
  /** Seconds to fade in (from the settle, or after a put-away) and out (a new phase). */
  fadeIn: 1.5,
  fadeOut: 0.25,
  /** Per-second rate at which the sway gives way to a hand on the pack, and comes back after. */
  yieldRate: 8,
  returnRate: 1.5,
  /**
   * The pack turns its face toward the mouse, so its light and its shadow
   * answer before it is touched: these degrees at most, reached this far from
   * the middle of the window (of half its size), so most of the turn happens
   * with the mouse over the pack. On a spring this quick (rad/s) and this damped.
   */
  toward: { turn: 15, nod: 9, reach: 0.62, spring: 6, damping: 0.8 },
};

/** Gesture thresholds (CSS px unless noted). */
export const GESTURE = {
  /** Movement below this is a tap, above it a drag. */
  dragThreshold: 8,
  /** Clicks within this window after a drag are ignored. */
  clickSuppressMs: 400,
  /** A press on a card this soon (ms) after it was picked or turned is the second of a double: not a new one. */
  againMs: 500,
  /** A finger resting this long (ms) on the calendar reads its days as it slides; sooner, it moves the card. */
  daysAfterMs: 220,
  /** A second finger landing this soon (ms) after the first is a pinch, and the page's. */
  pinchMs: 400,
  /** Horizontal swipe distance (px) that changes hand focus on mobile. */
  swipeDistance: 35,
  /** Pulled up this far (px), more up than sideways, a card comes out of the hand. */
  pullUp: 40,
  /** Until then it comes up with the finger, giving way less and less: nothing more at twice this (px)... */
  pullGive: 80,
  /** Finger speed (px per ms) that changes focus regardless of distance: a flick is enough. */
  flickVelocity: 0.11,
};

/** The trackball spin of the sealed pack. */
export const SPIN = {
  /** Radians of rotation per CSS px of drag. */
  perPx: 0.0075,
  /** Angular velocity decay per second (higher = stops sooner). */
  decay: 2.6,
  /** Below this angular speed (rad/s) the spin is considered settled. */
  rest: 0.02,
  /** Let go, the pack coasts down to this speed (rad/s), then comes round to its nearest face... */
  caught: 1.5,
  /** ...the one it will be turned to this many seconds on, its back only past this (its facing, 1 to -1)... */
  look: 0.35,
  backFrom: -0.15,
  /** ...on a spring this quick (rad/s) and this damped. */
  spring: 4.8,
  damping: 0.8,
  /** Dot product of the pack's +Z with the camera axis above which it counts as front-facing. */
  frontFacing: 0.75,
  /** The same for a pack already coming round to its front. */
  comingRound: 0.4,
  /** Seconds to ease a rotated pack back to the front before opening. */
  returnDuration: 0.3,
};

/** Tilt in degrees. */
export const TILT = {
  card: 12,
  /** Exponential damping rate per second (higher = snappier). */
  damping: 9,
};

/**
 * A card held where no pointer hovers (a phone, a tablet): it turns with the
 * device in the hand, and sways when nothing else moves it, so its light and
 * its finish never sit still (lib/pack/hold.ts). Angles in degrees; the
 * device's turn is limited to TILT.card.
 */
export const HOLD = {
  /** The resting sway: side to side and top to bottom. */
  yaw: 5,
  pitch: 3.2,
  /** Seconds each takes, and its finer part: unrelated, so the sway never visibly loops. */
  periods: { yaw: 6.1, pitch: 8.3, yawFine: 2.9, pitchFine: 3.7 },
  /** How much of the sway is the finer part. */
  fine: 0.22,
  /** Per-second rate at which the sway gives way to a finger or a turn of the device, and comes back after. */
  yieldRate: 8,
  returnRate: 1.2,
  /** The same rate at which it runs out when the page is paused. */
  stillRate: 5,
  /** Card degrees per degree the device turns. */
  gain: 1.5,
  /** Seconds over which a turn that is held eases back to level. */
  ease: 2,
  /** Exponential rate per second at which the card follows the device. */
  follow: 14,
  /** A turn smaller than this is the hand's own tremor: the sway keeps the card to itself. */
  tremor: 2.5,
  /** How much of the device's turn the sealed pack takes, of the open card's. */
  pack: 0.6,
  /** Degrees past the tilt's range a finger's lean and the device's turn may add up to. */
  over: 4,
  /**
   * Whether to ask for the device's motion where the browser only gives it
   * on request (Safari on an iPhone shows its own dialog). Off: there the
   * card answers the finger and sways. `?tilt=ask` turns it on for one visit.
   */
  ask: false,
};

/**
 * Card stock gives: a lifted card's far edges trail its turning, the way a
 * sheet does in a hand, and come flat again once it rests. Only the card held
 * up to the camera flexes; in the fan the cards lie 0.3 mm apart and a bend
 * would pass one through the next.
 */
export const FLEX = {
  /** Seconds an edge trails the turn: its deflection per cm/s of its own speed. */
  lag: 0.008,
  /** The most an edge bends, cm (approached, never reached). */
  max: 0.26,
  /** The bend's response, per second: a critical spring, so it follows through and never rings. */
  rate: 22,
  /** Turning faster than this (radians per second) bends no further. */
  cap: 16,
  /** A turn larger than this in one frame (radians) is a cut between poses, not a motion. */
  cut: 1.2,
  /**
   * Height off the wall (world z, cm) over which the flex comes in as a card
   * leaves the hand, and goes again as it flies into the page.
   */
  from: 0.5,
  full: 1.8,
  until: 4.2,
  gone: 7,
};

/**
 * The light on a card's face answers its facing. Facing the camera a card is
 * exactly as printed (every resting pose: the hand, the open card, the cards
 * set aside). Turned, it is shaded as by a lamp close by, along the key
 * light: the side that tips away falls into soft shade, so a card pressed
 * down at a corner darkens toward that corner, a card turning over goes into
 * shade edge-on and comes back, and a bent card shows its curve. Never
 * brighter than at rest: the approved look is the lit one.
 */
export const FORM = {
  /** Where the key light stands (the scene's shadow caster is at the same place). */
  from: [3, 5.5, 12] as const,
  /** How far along that line each card's lamp is, cm at the card's own size. */
  lamp: 6.5,
  /** How lit a face turned fully from the lamp still is (the room's own light). */
  floor: 0.68,
  /**
   * How soon the shade comes on as a face turns from the lamp: 1 is plain
   * diffuse light, which a small tilt hardly shows; 2 answers it twice as
   * soon and brings a card turning over into the light late, as it settles.
   */
  keen: 2,
  /** 0 to 1: how much of this shows. */
  strength: 1,
};

/**
 * The cards' shadows on the stage (lib/pack/cast.ts). Distances in cm.
 */
export const CAST = {
  /** The key lamp's size: how much wider a shadow's edge gets per cm the card stands off the stage. */
  lamp: 0.09,
  /** An edge's width where the card touches the stage. */
  least: 0.05,
  /** The room's light: how dark it gets right behind a card, how fast that spreads and how far it reaches. */
  room: 0.12,
  roomSpread: 0.3,
  roomLeast: 0.12,
  roomReach: 3.2,
  /**
   * The shade of a card on the card under it: how dark, how far apart they
   * count as held at the least (cm), the edge's width there and per cm, how
   * much of the deepest shade the paper around it lights again, and how fast
   * the room's light fills it as the card is lifted clear (per cm).
   */
  over: { dark: 0.76, gap: 0.9, least: 0.1, soft: 0.42, bounce: 0.6, fill: 0.3 },
  /** Seconds over which the stage goes from the pack's shadow map to the cards' own shadows. */
  handover: 0.35,
};

/** The wind itself, in seconds: how it comes and goes, the slow swing, the gust over it, and a leaf's own shiver. */
export const WIND = { breeze: 17, sway: 6.7, gust: 3.1, flutter: 1.3 };

/** The wind in the wrapper's picture (lib/pack/print-wind.ts). Lengths in thousands of the print's pixels: 1 is 5 cm. */
export const PRINT_WIND = {
  /** Seconds for the wind to get up once the pack is there, and to drop as it opens. */
  rise: 2.2,
  drop: 0.4,
  /** The kite's swing about the hands and its own rock (radians), and its pull along the string. */
  kite: { swing: 0.05, rock: 0.08, pull: 0.012 },
  /**
   * What a hand does to it: passing over the pack (per screen half) and turning
   * the pack (per radian) push the kite, which swings out, back and settles.
   */
  gust: { pass: 0.7, turn: 0.16, period: 1.7, damping: 0.2, most: 0.045 },
  tail: 0.024,
  water: 0.02,
  wash: 0.011,
  grass: 0.02,
};

/**
 * The wind in the picture the five cards make (lib/pack/coast-wind.ts). Lengths in the drawing's
 * own units: a card is 560 of them wide.
 */
export const COAST_WIND = {
  /** The palms and the grass: how slowly they swing, how soon that dies, and how far a full wind takes their tips. */
  palm: { period: 1.55, damping: 0.17, bend: 24, dip: 5, flutter: 2.8 },
  /** The boat leans (radians) and rides the swell. */
  boat: { period: 2.3, damping: 0.16, lean: 0.07, bob: 2.4 },
  /** The hanging lamp swings (radians). */
  lamp: { period: 1.35, damping: 0.07, swing: 0.06 },
  /** The lighthouse: seconds from one pair of flashes to the next, and how bright. */
  beacon: { every: 6.4, glow: 0.8 },
  water: 5.5,
  /** Seconds for the hands to take the kite over from the opening's flight, and to give it back. */
  take: 0.6,
  give: 0.35,
};

/** Depth in the cards' pictures as they turn (lib/pack/art-depth.ts). */
export const DEPTH = {
  /**
   * cm from the nearest thing in a picture to the furthest, for a card 6.3 cm wide: as it turns
   * sideways, and as it tips. Less for tipping, where rails, sills and horizons would sway.
   */
  reach: { turn: 2.1, tip: 0.9 },
  /** Where the person is, 0 far to 1 near: the depth that holds still. */
  focus: { pedro: 0.43, learning: 0.5, interests: 0.42, github: 0.54, work: 0.36 },
  /** How far in from the picture's own edge the slide is whole, as a share of the picture. */
  rim: 0.12,
  /** Sine of the widest angle it follows. Past it, as in a flip, the picture would fold over itself. */
  widest: 0.4,
  /** Lookups in the map for one point of the picture. */
  halvings: 8,
};

/** Choreography timings in seconds (GSAP). */
export const TIMING = {
  /** Automatic tear (tap, button, keyboard): the hand crosses the seam. */
  autoTear: 0.52,
  /** Playback rate of the compact deal when the panorama is unavailable. */
  openingRate: 1.45,
  /** After a drag commits: the rest of the seam rips. */
  tearRun: 0.24,
  /** The pouch's recoil after the strip lets go. */
  recoil: 0.55,
  /** Flight of the detached strip out of frame: up and out along the pull. */
  flight: 0.55,
  mouth: 0.46,
  /** How far the cards rise in pouch cm. The falling wrapper does the rest. */
  liftOut: 3.1,
  riseDelay: 0.24,
  rise: 0.56,
  riseStagger: 0.03,
  dropAfterRise: 0.24,
  withdraw: 0.8,
  /** Seconds the empty wrapper keeps falling after the stack breaks free. */
  dropTail: { wide: 0.2, phone: 0.14 },
  /** Wall-clock seconds for the printed opening, measured from stack lift. */
  coast: { riseDelay: 0.055, drop: 0.035, spread: 0.8, sky: 0.64, deal: 0.8 },
  /**
   * Torn open on a slow line, the pack holds its cards back until they are
   * printed: this much for the picture they make, and at most this long.
   */
  printWait: { picture: 0.185, most: 2.5 },
  /** The five-card picture stays this much longer the first time it is seen. */
  firstLook: 0.36,
  /** The hand joined into the picture again: the opening's last turn, run back. */
  join: 1.7,
  wideDeal: 0.94,
  /** The riffle starts mid-deal on desktop and at the end of the phone's small fan. */
  riffleAt: 0.45,
  fan: 0.62,
  fanStagger: 0.05,
  pickup: 0.37,
  putBack: 0.425,
  /** Fraction of the return when the card lies flat and the landing sounds. */
  putBackContact: 0.625,
  /** The wide hand coming up around it goes on a little longer, and comes to rest softly. */
  rejoin: { pointer: 0.54, keyboard: 0.34 },
  flip: 0.405,
  /** A hovered card's lift; its neighbours' spread takes 0.04 s longer, as a reaction. */
  hover: 0.19,
  /** A card losing hover sinks back faster than the next one rises (exits beat entrances). */
  hoverOut: 0.145,
  step: 0.285,
  /** The same step where the reverse is kept: the card turns over on its way. */
  stepTurned: 0.36,
  /** A step that cuts into a turn lays the turning card flat over this, before the two cards meet. */
  stepLevel: 0.08,
  /** The same for the one that leaves: the next one passes over it meanwhile. */
  stepLaid: 0.2,
  /** One arrow's turn of a phone's hand: the front card draws aside, goes behind, and the next comes in. */
  fanTurn: 0.42,
  /** A finger letting go of that hand: this long, and this much more per card still to go. */
  fanLand: 0.2,
  fanLandPer: 0.2,
  /**
   * Out of the pack that hand never stops on the middle card: it is already
   * going (cards a second) this long before the deal has landed, and comes
   * to rest on the first card this long after.
   */
  fanRun: { lead: 0.18, speed: 4.6, duration: 0.66 },
  /** The chosen card flying into the camera until its paper is the page. */
  unfold: 0.5,
  /** Cap on any move a key started: keys should not wait on pointer-paced motion. */
  keyboard: 0.22,
  /** Cap on the settle after a swipe: the cards are already most of the way. */
  gestureSettle: 0.3,
  reducedMotion: 0.2,
};

/**
 * A visit that starts on a card or on the hand (lib/pack/dealt.ts), from the
 * moment the scene takes the cards over. Seconds, world units.
 */
export const DEALT = {
  /**
   * The linked card starts to turn over this soon at the earliest, taken over
   * on its way up or at rest: its picture is still under it before.
   */
  turn: { up: 0.09, still: 0.34 },
  /** And takes this long back to its place from where its picture floated. */
  settle: 0.7,
  /** The others start up from this far below their places, one after the other. */
  others: 0.3,
  each: 0.045,
  rise: 0.62,
  below: 4,
  /** Cards come from the 404 gather their pace over this: their pictures are coming off them. */
  carried: 0.2,
};

/**
 * The picture a card shares with its page's header, on its way between them
 * (lib/pack/page-picture.ts). Seconds; a key's move is capped as ever.
 */
export const PAGE_TRIP = {
  /** The travelling picture comes up over the print it stands on. */
  lift: 0.08,
  out: 0.54,
  back: 0.3,
  /**
   * Back on its print's own card, that is still the sheet the page was: the
   * picture comes down onto its foot, and then the two get smaller as one.
   */
  sheet: { at: 0.09, back: 0.44 },
  /** Home again, it hands over to the card's own print. */
  land: 0.1,
  /**
   * Into Work a hand takes the card off the desk's monitor and that card is
   * the picture: it leaves while the hand still rises, comes close on its way
   * (times its own size) and lies down as the header, and the desk drops
   * below the window once it has let go. Back, the desk comes up from there
   * as it flies home.
   */
  held: {
    at: 0.29,
    out: 0.7,
    close: 0.75,
    back: 0.52,
    closeBack: 0.12,
    drop: { at: 0.37, over: 0.32 },
    rise: { at: 0.05, over: 0.5 },
  },
  /**
   * From the top bar the page's own card is drawn `up` out of the others and
   * `near`er as they part around it and drop below the window; `at` this
   * moment it goes on as the picture. Back, the others `rise` parted and
   * close around it, those that lie over it only as it lands (card widths,
   * world units, seconds).
   */
  front: {
    at: 0.1,
    lift: 0.08,
    out: 0.58,
    ease: "power1.inOut",
    close: 0.06,
    up: 1.5,
    near: 1.2,
    raise: 0.6,
    drop: 0.36,
    each: 0.012,
    part: 0.3,
    /** Under its neighbour it slides `by` card widths clear of it first; a key's trip waits `key` for that. */
    clear: { by: 0.19, over: 0.24, key: 0.07 },
    /**
     * Home it goes as the card it is: the picture is `whole` again early, over
     * the scene's own card, which comes up `under` it and takes over while
     * both are still on their way (`land`).
     */
    back: 0.85,
    whole: 0.26,
    under: 0.07,
    land: 0.034,
    /** It stays this far over the others until then (world units, seconds). */
    over: { by: 0.3, at: 0.16 },
    /**
     * Where it lies behind the one card a phone's hand shows, that one falls
     * clear of it first, and it straightens up meanwhile. It goes on from
     * there with speed on it: from a standstill it hung in the air a moment.
     */
    behind: {
      at: 0.27,
      lift: 0.04,
      out: 0.46,
      ease: (t: number) => t * t * (3 - 2 * t) + 0.8 * t * (1 - t) ** 2,
      drop: 0.3,
      up: 0.7,
      turn: 0.52,
      straight: 0.4,
    },
    rise: { at: 0.06, over: 0.8, part: 0.3, each: 0.018, shut: 0.3 },
  },
  /**
   * The title, where a card and its page have the same one: the card's own
   * way up sends it off, and this sees it to the page's head while the hand
   * takes the picture.
   */
  title: { at: 0.09, out: 0.6 },
  /** How far the hand's clock runs on while it lets go and comes down, and the desk's drift. */
  letGo: 1.5,
  /** When the page comes in under the picture, after the hand, and as the other cards leave (ms). */
  page: 250,
  pageAfterReach: 670,
  pageThrough: 390,
  ease: "power2.inOut",
} as const;

/** A page opened from the top bar: a sheet that slides up over the stage and back down (ms). */
export const SHEET = { up: 560, down: 380 } as const;

/**
 * The put-away takes a shorter path than the opening. The hand
 * closes into a stack above the pack's place, the open wrapper comes up
 * under it, the stack slides in through the mouth and the pack gives as it
 * lands, the lid flies back and the seam closes from its far end. Seconds
 * from the press; every beat starts before the one before it ends.
 */
export const PUT_AWAY = {
  /**
   * The hand closes into a stack: the back card is home after this, each next
   * one `stagger` later. They set off from rest (no jump on the first frame,
   * even when that frame is late) and are within a few percent of home by
   * the time the wrapper's mouth reaches them.
   */
  gather: 0.46,
  stagger: 0.016,
  /** The hand squares to the pack's tilt over this, as one body. */
  turn: 0.47,
  /** A card held turned comes back to its face over this; cards set aside and dimmed come back to full over `show`. */
  face: 0.34,
  show: 0.2,
  /** How far above its place in the pack the stack gathers, pack cm: its lower edge clear of the mouth until the wrapper has straightened. */
  above: 3.4,
  /** The stack slides in through the mouth, gathering pace (its way in goes as time to `slidePower`): it lands, it does not park. */
  slideAt: 0.395,
  slide: 0.425,
  slidePower: 1.7,
  /** The pack gives under the stack as it lands: a sink (pack heights) and a nod (degrees), in and back out (s). */
  give: { sink: 0.02, nod: 1.3, in: 0.1, out: 0.44 },
  /** The mouth closes behind the stack. */
  mouthAt: 0.66,
  mouth: 0.26,
  /** The lid flies back in along the path it left by, and lands as the mouth shuts. */
  lidAt: 0.62,
  lid: 0.3,
  /** The seam closes from its far end: the strip lies back down to the corner it was pinched at. */
  zip: 0.37,
  /** The film's shiver as the seam closes (0..1 of the tear's own recoil), in and back out (s). */
  shiver: { level: 0.4, in: 0.07, out: 0.4 },
  /** What is left of it takes this long at most when the pack is opened before it ends. */
  hurry: 0.3,
  /** From the kite's page: its print is on the card this long before the deck sets off. */
  handOver: 0.05,
};

const spring = (t: number) => 1 - (18.7 * Math.exp(-6.4 * t) - 6.4 * Math.exp(-18.7 * t)) / 12.3;

export const EASE = {
  out: "power3.out",
  inOut: "power2.inOut",
  fan: "power1.inOut",
  /** Take the weight immediately, without jumping a third of the way in one frame. */
  hover: (t: number) => 1 - (1 - t) ** 3 * (1 + 1.65 * t),
  /** An immediate lift, then acceleration across the gap and a soft landing. */
  travel: (t: number) => 1 - (1 - t) ** 3 * (1 + 2.4 * t),
  /**
   * A damped spring let go: it answers in the first frame, is fastest a tenth
   * of its time in, and slows down for all of the rest.
   */
  glide: (t: number) => spring(t) / spring(1),
  /**
   * Bring the wide hand up from below once its returning card is almost flat.
   * A tenth of the way at once: it answers the press with the card. It is
   * fastest as it passes the card and slows over the last two fifths.
   */
  rejoin: (t: number) => 0.1 * (1 - (1 - t) ** 3) + 0.9 * t ** 4 * (15 - 24 * t + 10 * t * t),
  /** Build speed into the edge-on part of the turn and brake as the print comes into view. */
  // A quintic smoothstep with an early push. The extra term vanishes
  // through the second derivative at rest, avoiding a snap in the flex.
  flip: (t: number) => t ** 3 * (10 - 15 * t + 6 * t * t) + t * (1 - t) ** 3 * (0.4 + t),
};

/**
 * The page's UI curve (`--ease-strong` in app/globals.css) for the HTML
 * layer's WAAPI calls, which cannot read a CSS variable. Change the two
 * together.
 */
export const CSS_EASE_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";

/** Hand hover and drag-to-flip feel. */
export const HAND = {
  /** How solid the cards set aside are while one is open (desktop). Real cards do not turn to glass. */
  aside: 1,
  /** World units a hovered card lifts. */
  hoverLift: 0.55,
  /**
   * A hovered card stays in its place in the fan, under the card on its
   * right and over the one on its left, as in a real hand: it never changes
   * places with them (coming forward over them and back through them read
   * as cards passing through cards). The card on its right slides off it by
   * this fraction of a card's width: it covers 0.224 at rest, up to 0.29
   * once the card is lifted along its tilt.
   */
  hoverPartRight: 0.3,
  /** The card on its left eases away too (fraction of a card's width), so the hand opens around it. */
  hoverPartLeft: 0.1,
  /**
   * The fan has just opened: the first card, that says whose they are, comes
   * up out of it by itself, as under a pointer but slower, and goes back
   * (seconds). Any card a pointer reaches takes over from it.
   */
  first: { after: 0, rise: 0.5, hold: 1.1, sink: 0.46, ease: "sine.inOut" },
  /** CSS px of drag for one half turn, on either axis (a grabbed card turns freely). */
  flipDragPx: 260,
  /** Seconds the flip keeps turning after release, per unit of velocity. */
  flipMomentum: 0.06,
  /** Seconds for the snap to the nearest face after a drag with a whole half turn left... */
  flipSnap: 0.5,
  /** ...and with almost nothing left: the snap scales with the angle that remains. */
  flipSnapMin: 0.2,
  /** How far past either end a phone's fan can be pulled, in cards. */
  overdrag: 0.2,
  /** Beyond the next card, how much of the finger's travel the fan still takes. */
  farther: 0.4,
  /** Milliseconds for a fan caught mid-step to come under the finger. */
  grabEase: 70,
  /** Degrees a card in a phone's fan gives under a finger, at its edge (the open card leans TILT.card). */
  touchLean: 5,
};

/**
 * What fades in starts here, not at nothing. A tap that ends while something
 * to press comes up from an opacity of 0 is a hover to Safari on a phone (it
 * opened a menu, Safari thinks) and the click is dropped, whatever was tapped.
 * A thousandth shows nowhere and counts as there. globals.css and postcard.css
 * write the same number.
 */
export const UNSEEN = 0.001;

/** A landscape phone's height: its rows stand nearer the edge. The same 480 px as in globals.css. */
export const SHORT_SCREEN_MAX_HEIGHT = 480;

/**
 * Where an open card has its words beside it, and its hint and link beside the
 * bottom row: a landscape phone, and the low window of a small or a zoomed-in
 * laptop, where the card itself is too small to read. Most are taller.
 * `wordsBeside` (layout.ts) is the same rule, and globals.css repeats it.
 */
export const WORDS_BESIDE_QUERY =
  "(min-width: 548px) and (max-height: 480px), (min-width: 480px) and (max-height: 700px) and (min-aspect-ratio: 3/2)";

/**
 * And in the smallest windows a zoomed page has. A laptop at 400% still has
 * them beside the card (`tinyWindow` in layout.ts). A phone at 150% and up has
 * no place beside it, so they lie over the card's lower half. globals.css
 * repeats both.
 */
export const WORDS_SHOWN_QUERY = `${WORDS_BESIDE_QUERY}, (min-width: 300px) and (max-height: 300px) and (min-aspect-ratio: 6/5), (max-width: 299px) and (max-height: 520px)`;
