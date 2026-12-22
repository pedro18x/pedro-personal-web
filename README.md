# Pedro Ernesto, Portfolio

> [pedroernesto.me](https://pedroernesto.me/)

The website is a booster pack. A sealed foil pouch opens into five trading cards about me, covering who I am, what I'm studying, what I like, what I build on GitHub, and what I do at work. You tear the pack (or spin it around first), pick a card, and drag to turn it over. You can open Work and Contact from the cards or the list. Direct visits to those pages skip the 3D scene entirely until you go back to the cards.

## Tech

- **Next.js 14** (App Router) with **TypeScript**, **Tailwind CSS 4**, Geist Sans and Geist Mono via `next/font`
- **Three.js** through **React Three Fiber** for the pack and the cards (real geometry, physical materials, video art), rendered on demand so the scene sleeps at rest
- **GSAP** for the opening choreography, pickup, flip and return
- The card reverse is printed on the card itself (a canvas texture drawn with the site's fonts) and stays a card while you read: it tilts, turns and follows the pointer; the printed action is a real link. The same five cards exist as plain HTML ("View as a list", and the no-WebGL fallback), and the unfolded pages are ordinary pages
- **Resend** for the contact form; the GitHub card reads the public contribution calendar server-side (or GraphQL with a token), regenerated hourly

## Structure

```
app/                page (the pack), work, contact, api/contact
components/pack/    experience (state + HTML layer), scene, pouch, cards, choreographer, unfolded page, PE mark
lib/cards.ts        the five cards: copy, rarity, art, actions
lib/pack/           reducer, layout math, textures, studio environment, geometry, gestures, tunables
public/art/         card loops, posters and the combined wrapper loop
docs/booster/       spec, progress notes, evidence, design brief
```

## Running locally

```bash
npm ci
cp .env.example .env.local   # both keys optional to build and run
npm run dev
```

`RESEND_API_KEY` is needed to send, not to build: without it the contact route answers 503 and the form says sending is off. `GITHUB_TOKEN` gives the GitHub card exact daily counts; without it the card reads the public profile.

## Wrapper artwork

The open hand plays one strip that holds all five pictures. Picking up a card loads its full-size loop and its reverse illustration. Both follow one clock (`lib/pack/art-clock.ts`), so the full-size loop takes over on the frame the strip is showing. Video pauses while you read the back or the text view. If the artwork changes, rebuild the strip in card order with FFmpeg.

```bash
ffmpeg -i public/art/desk.webm -i public/art/lecture.webm -i public/art/trail.webm \
  -i public/art/greenhouse.webm -i public/art/stack.webm \
  -filter_complex "hstack=inputs=5,scale=2560:640:flags=lanczos,format=yuv420p,setparams=colorspace=smpte170m,colormatrix=bt601:bt709,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -an -c:v libx264 -crf 32 -preset veryslow -refs 4 -level 4.1 -bf 2 -g 240 -sc_threshold 0 \
  -movflags +faststart public/art/cover-fan.mp4
```

Every loop says which colour matrix it was made with. Without that tag Chrome picks one by the video's height, and the full-size loops come out a few percent off their posters. The WebM loops are BT.601: `-c copy -bsf:v vp9_metadata=color_space=bt601 -colorspace smpte170m -color_primaries bt709 -color_trc bt709 -color_range tv` tags one without encoding it again. The MP4 loops, which phones decode frame by frame, are BT.709, because Safari reads those frames as BT.709 whatever the tag says.

## Accessibility and fallbacks

Use the arrow keys to browse, Enter to pick up a card, Space to turn it over and Escape to put it back. Screen readers get the card text and announcements when the view changes. With reduced motion enabled, the pack opens in one short transition and the illustrations stay still.

Once the fan opens, “View as a list” moves each card to its row on the same backdrop. Pick up a miniature to inspect the card. Putting it back restores the row’s scroll position and keyboard focus. “Back to the pack” returns to the fan. Without WebGL, the list opens automatically and the text and links still work.

The address bar updates as you browse. You can share a card directly with a link like `/?card=github`.

## Checks

```bash
npm run typecheck        # tsc
npm run lint             # next lint (app, components, lib, emails, tests)
npm run format:check     # prettier
npm run test:unit        # seconds, no browser: the reducer, the GitHub data path, the contact route, geometry
npm run test:e2e         # Playwright, against a running server (BASE_URL, default http://127.0.0.1:3457)
```

Every push runs the first four and a production build in CI (`.github/workflows/ci.yml`); the browser suite is heavy and runs by hand.

The end-to-end suite drives real pointer, touch and keyboard input (tear, cancel, flick, replay, grab, reading, history, the calendar) in headless Chrome. Point `BASE_URL` at a production build; it never builds or starts anything itself.
