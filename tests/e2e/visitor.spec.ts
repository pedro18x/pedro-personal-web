import { expect, test } from "@playwright/test";

test("an open card keeps its playback controls together and the list stays accessible from the fan", async ({
  page,
}) => {
  await page.goto("/?card=interests");
  const header = page.locator(".pack-status");
  await expect(page.getByRole("button", { name: "Turn back", exact: true })).toBeVisible();
  await expect(header.getByRole("button")).toHaveCount(2);
  await expect(header.getByRole("button", { name: "Pause artwork" })).toBeVisible();
  await expect(header.getByRole("button", { name: "Sound" })).toBeVisible();
  await expect(header.getByRole("link")).toHaveText(["Work", "Write to me"]);
  await expect(page.locator(".pack-backdrop")).toHaveCSS("opacity", "0");
  const closingLine = "That last one got a little out of hand.";
  await expect(page.getByRole("status")).toContainText(closingLine);
  // The SSR collection stays in the document, but none of its hidden links takes focus.
  expect(
    await page
      .locator('section[aria-label="The five cards"] a')
      .evaluateAll((links) => links.every((link) => (link as HTMLAnchorElement).tabIndex === -1)),
  ).toBe(true);
  await page.getByRole("button", { name: "Put back", exact: true }).click();
  const list = page.getByRole("button", { name: "View as a list" });
  await list.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Five cards, as a list" })).toBeFocused();
  await expect(page.locator(".pack-list").getByText(closingLine)).toBeVisible();
  await expect(page.locator(".pack-backdrop")).toHaveCSS("opacity", "1");
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press("Escape");
  await expect(list).toBeFocused();
});

test("artwork pauses for reduced motion and the text view, then resumes", async ({
  page,
  isMobile,
}) => {
  // Observe real video elements in production, without relying on dev inspection hooks.
  await page.addInitScript(() => {
    const videos: HTMLVideoElement[] = [];
    // Touch uses a frame decoder and never plays a media element.
    const live = new Set<VideoDecoder>();
    if (typeof VideoDecoder !== "undefined") {
      const decode = VideoDecoder.prototype.decode;
      VideoDecoder.prototype.decode = function (chunk) {
        live.add(this);
        return decode.call(this, chunk);
      };
    }
    Object.assign(window, { visitorVideos: videos, live });
    const create = document.createElement.bind(document);
    document.createElement = ((name: string, options?: ElementCreationOptions) => {
      const el = create(name, options);
      if (name.toLowerCase() === "video") videos.push(el as HTMLVideoElement);
      return el;
    }) as typeof document.createElement;
  });
  const playing = () =>
    page.evaluate(() => {
      const { visitorVideos, live } = window as unknown as {
        visitorVideos: HTMLVideoElement[];
        live: Set<VideoDecoder>;
      };
      return [
        ...visitorVideos
          .filter((v) => !v.paused && v.readyState >= 2)
          .map((v) => new URL(v.currentSrc).pathname),
        ...Array.from(live)
          .filter((d) => d.state === "configured")
          .map(() => "frames"),
      ];
    });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?card=learning");
  await expect(page.getByRole("button", { name: "Turn back" })).toBeAttached();
  await expect.poll(playing, { timeout: 30000 }).toEqual([]);
  await expect(page.getByRole("button", { name: "Pause artwork" })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Reading the reverse and the list should both leave all loops asleep.
  await expect.poll(playing).toEqual([]);
  await page.getByRole("button", { name: "Turn back" }).click();
  // The open card's own loop, and the strip in step with it for the way back.
  await expect
    .poll(async () => (await playing()).sort())
    .toEqual(
      isMobile
        ? ["frames", "frames"]
        : ["/art/cover-fan.mp4", expect.stringMatching(/lecture(-60)?\.(mp4|webm)$/)],
    );
  await page.getByRole("button", { name: "Pause artwork" }).press("Space");
  await expect.poll(playing).toEqual([]);
  await expect(page.getByRole("button", { name: "Turn card", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Put back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume artwork" })).toBeVisible();
  await expect.poll(playing).toEqual([]);
  await page.getByRole("button", { name: "Resume artwork" }).click();
  await expect.poll(playing).toEqual([isMobile ? "frames" : "/art/cover-fan.mp4"]);
  await page.getByRole("button", { name: "View as a list" }).click();
  await expect.poll(playing).toEqual([]);
  await page.getByRole("button", { name: "Back to the cards" }).click();
  await expect.poll(playing).toEqual([isMobile ? "frames" : "/art/cover-fan.mp4"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(playing).toEqual([]);
});

test("contact explains sending, validates, and preserves a failed message", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/contact", async (route) => {
    requests++;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Sending is unavailable. Please email me instead." }),
    });
  });
  await page.goto("/contact");
  const send = page.getByRole("button", { name: "Send message", exact: true });
  await expect(send).toHaveAttribute("aria-describedby", "contact-send-help");
  await send.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  expect(requests).toBe(0);
  await page.getByLabel("Name", { exact: true }).fill("Local preview check");
  await page.getByLabel("Email", { exact: true }).fill("preview@example.com");
  await page.getByLabel("Message", { exact: true }).fill("A local intercepted test message.");
  await send.click();
  await expect(page.getByText("Sending is unavailable. Please email me instead.")).toBeVisible();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
    "A local intercepted test message.",
  );
  await expect(page.locator('a[href^="mailto:"]')).toBeVisible();
  expect(requests).toBe(1);
});

test("the sealed pack sleeps and the hand shares one loop until pickup", async ({
  page,
  isMobile,
}) => {
  const media = new Set<string>();
  const illustrations = new Set<string>();
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/art\/.*\.(mp4|webm|jpg)$/.test(path)) media.add(path);
    if (path.startsWith("/backs/") && path !== "/backs/kite.webp") illustrations.add(path);
  });
  await page.goto("/");
  await expect(page.locator('main[data-phase="sealed"][data-textures="ready"]')).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator(".pack-status a")).toHaveText(["Work", "Write to me"]);
  expect([...media]).toEqual([]);
  await page.getByRole("button", { name: "Open the pack" }).click();
  await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
  expect([...media]).toEqual(["/art/cover-fan.mp4"]);
  // The first card's reverse comes ahead, after everything else: it is picked first on a phone.
  const ahead = /^\/backs\/pedro(-m)?\.webp$/;
  expect([...illustrations].filter((path) => !ahead.test(path))).toEqual([]);
  if (isMobile) await page.locator(".pack-pill-primary").tap();
  else await page.keyboard.press("Enter");
  // A phone's hand runs on through to its first card.
  const [back, art] = isMobile ? ["pedro", "desk"] : ["interests", "trail"];
  await expect
    .poll(() => [...illustrations].filter((path) => isMobile || !ahead.test(path)))
    .toEqual([expect.stringMatching(new RegExp(`^/backs/${back}(-m)?\\.webp$`))]);
  // It comes up on its reverse there, and moves again on its front.
  if (isMobile) await page.getByRole("button", { name: "Turn back" }).tap();
  await expect
    .poll(() => [...media])
    .toContainEqual(expect.stringMatching(new RegExp(`^/art/${art}(-60)?\\.(mp4|webm)$`)));
  const loops = new RegExp(`^/art/(cover-fan|${art})[.-]`);
  expect([...media].every((path) => loops.test(path))).toBe(true);
});

test("a paper visit loads no hidden scene and returns to its own card", async ({ page }) => {
  const art: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    // pack-rest is this website's own picture among the projects.
    if (/^\/(pack-(?!rest)|backs\/)|\.(mp4|webm)$/.test(path)) art.push(path);
  });
  await page.goto("/work");
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("region", { name: "Projects" })).toBeInViewport();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(art).toEqual([]);
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page).toHaveURL(/\?card=work$/);
  await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible({ timeout: 30000 });
});

test("Back from Work still opens the card if the wrapper never loads", async ({ page }) => {
  let requested = false;
  await page.route("**/pack-print-back*", () => {
    requested = true;
    // Leave the request pending, with neither a load nor an error event.
  });
  await page.goto("/work");
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page).toHaveURL(/\?card=work$/);
  await expect(page.getByRole("button", { name: "Turn back", exact: true })).toBeVisible({
    timeout: 15000,
  });
  expect(requested).toBe(true);
  await expect(page.locator(".pack-dealing")).toHaveCount(0);
});

test("Back from Work still opens the card when a shader never reports ready", async ({ page }) => {
  await page.addInitScript(() => {
    // Hold one optional KHR completion notification, without slowing the actual draw.
    const proto = WebGL2RenderingContext.prototype;
    const read = proto.getProgramParameter;
    let stuck: WebGLProgram | undefined;
    proto.getProgramParameter = function (program, name) {
      if (name === 0x91b1) {
        stuck ??= program;
        if (program === stuck) return false;
      }
      return read.call(this, program, name);
    };
  });
  await page.goto("/work");
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page).toHaveURL(/\/\?card=work$/);
  await expect(page.locator('main[data-phase="inspecting"][data-textures="ready"]')).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator(".pack-dealing")).toHaveCount(0);
  await expect(page.locator(".pack-canvas")).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Turn back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Turn card", exact: true })).toBeVisible();
});

test("copy email works on the first tap after leaving Work", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  await page.goto("/work");
  await page
    .getByRole("link", { name: /Write to me/ })
    .last()
    .click();
  await page.getByRole("button", { name: "Copy email address" }).click();
  await expect(page.getByText("Email copied")).toBeVisible();
  const email = await page.locator('a[href^="mailto:"]').innerText();
  await expect(page.locator("body")).toHaveAttribute("data-copied", email);
});

test("the address bar follows the active card on both sides", async ({ page }) => {
  await page.goto("/?card=pedro");
  await page.getByRole("button", { name: "Turn back" }).click();
  await expect(page).toHaveURL(/\/\?card=pedro$/);
  await page.getByRole("button", { name: "Next card" }).click();
  await expect(page).toHaveURL(/\/\?card=learning$/);
  await page.getByRole("button", { name: "Turn card" }).click();
  await expect(page).toHaveURL(/\/\?card=learning$/);
  const header = page.locator(".pack-status");
  await expect(header.getByRole("button")).toHaveCount(2);
  await expect(header.getByRole("button", { name: "Pause artwork" })).toBeVisible();
  await expect(header.getByRole("button", { name: "Sound" })).toBeVisible();
});

test("the cards at the bottom are shortcuts that keep the side", async ({ page, isMobile }) => {
  test.skip(!!isMobile, "Only the desktop has space for the four other cards");
  await page.goto("/?card=interests");
  await expect(page.locator('main[data-textures="ready"]')).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
  // The other four come up behind the open card.
  await expect(async () => {
    await page.mouse.move(250, 870);
    await page.mouse.move(250, 875);
    await expect(page.locator("canvas")).toHaveCSS("cursor", "pointer", { timeout: 300 });
  }).toPass();
  await page.mouse.click(250, 875);
  await expect(page).toHaveURL(/card=pedro$/);
  await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
});

test("a slow kite does not block the first printed card or a returning hand", async ({ page }) => {
  await page.route("**/backs/kite.webp", () => {
    // Intentionally leave this single decorative asset pending.
  });
  await page.addInitScript(() => {
    const seen = new MutationObserver(() => {
      const main = document.querySelector("main");
      if (main && main.matches('[data-phase="inspecting"],[data-phase="hand"]')) {
        main.dataset.firstPrint = main.dataset.textures ?? "missing";
        seen.disconnect();
      }
    });
    seen.observe(document, { subtree: true, attributes: true, attributeFilter: ["data-phase"] });
  });
  for (const path of ["/?card=work", "/"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main")).toHaveAttribute("data-first-print", "ready", {
      timeout: 30000,
    });
  }
});

test("the pages and the sound control stand at the top while the pack loads", async ({ page }) => {
  await page.route("**/pack-print-front*.webp", () => {});
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const header = page.locator(".pack-status");
  await expect(header.getByRole("button", { name: "Sound" })).toBeInViewport();
  await expect(header.locator("a")).toHaveText(["Work", "Write to me"]);
});

test("the fan deals into the list and returns to the same hand after scrolling", async ({
  page,
  isMobile,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("pack-opened", "1"));
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "View as a list" });
  const paper = page.locator(".pack-list");
  const backdrop = page.locator(".pack-backdrop");
  const scene = page.locator(".pack-canvas");
  const sound = page.locator(".pack-status .pack-sound");
  await expect(trigger).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".pack-status a")).toHaveText(["Work", "Write to me"]);
  await expect(backdrop).toHaveCSS("opacity", "1");
  const headerPosition = await sound.boundingBox();
  const hasDeal = () =>
    paper.evaluate((el) => el.getAnimations().some((a) => a.id === "pack-list-deal"));
  if (isMobile) await page.getByRole("button", { name: "Next card" }).click();
  await trigger.click();
  await expect(paper).toBeVisible();
  expect(await hasDeal()).toBe(true);
  // Interrupt the deal and immediately reopen it. The second, deliberate
  // tap should never be swallowed by the double-click guard.
  await page.keyboard.press("Escape");
  await expect(paper).toHaveCount(0);
  await trigger.click();
  await expect(paper).toBeVisible();
  await paper.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
  });
  // Only the live cards are replaced. The studio and the header stay put.
  await expect(scene).toHaveCSS("opacity", "0");
  await expect(paper).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(backdrop).toHaveCSS("opacity", "1");
  await expect(paper.locator("canvas.mini-card")).toHaveCount(5);
  await expect(paper.getByRole("link", { name: /Write to me/ })).toHaveAttribute(
    "href",
    "/contact",
  );
  await expect(paper.getByRole("link", { name: /Work and projects/ })).toHaveAttribute(
    "href",
    "/work",
  );
  await page.evaluate(() =>
    window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
  );
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  // The bar tucks up as the list scrolls, as on the pages.
  expect((await sound.boundingBox())?.x).toBe(headerPosition?.x);
  const back = page.getByRole("button", { name: "Back to the cards" });
  if (isMobile) await back.tap();
  else {
    // A second press as Back disappears should leave focus on the list trigger.
    await back.dblclick({ delay: 40 });
  }
  await expect(paper).toHaveCount(0);
  await expect(scene).toHaveCSS("opacity", "1");
  expect(await sound.boundingBox()).toEqual(headerPosition);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  if (isMobile)
    await expect(page.locator(".pack-hand-controls .pack-pill-primary")).toHaveAccessibleName(
      /GitHub/,
    );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.click();
  await expect(paper).toBeVisible();
  expect(await hasDeal()).toBe(false);
  await page.keyboard.press("Escape");
  await expect(paper).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("the live scene gives the list its links and touch scrolling", async ({ page, isMobile }) => {
  await page.addInitScript(() => sessionStorage.setItem("pack-opened", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "View as a list" }).click();
  const list = page.locator(".pack-list");
  await expect(page.locator(".pack-canvas")).toHaveCSS("opacity", "0");
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    const point = (y: number) => [{ x: 180, y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(600) });
    for (let y = 580; y >= 220; y -= 20)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(y) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await list.getByRole("link", { name: /Work and projects/ }).tap();
    await expect(page).toHaveURL(/\/work$/);
  } else {
    await list.getByRole("link", { name: /Write to me/ }).click();
    await expect(page).toHaveURL(/\/contact$/);
  }
});

test("a print lifts out of a scrolled list and returns to its place and focus", async ({
  page,
  isMobile,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("pack-opened", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "View as a list" }).click();
  const list = page.locator(".pack-list");
  const print = list.getByRole("button", { name: "Pick up Work" });
  await expect(page.locator(".pack-canvas")).toHaveCSS("opacity", "0");
  await print.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(100);
  if (isMobile) await print.tap();
  else await print.click();
  await expect(page).toHaveURL(/card=work$/);
  await expect(list).toHaveCount(0);
  await page.getByRole("button", { name: "Turn card" }).click();
  await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
  await page.getByRole("button", { name: /Work and projects/ }).press("Enter");
  const work = page.locator('.pack-page[data-presence="present"]');
  await expect(work).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/card=work$/);
  await expect(work).toHaveCount(0);
  await page.goForward();
  await expect(work).toBeVisible();
  await page.getByRole("button", { name: /^Back/ }).click();
  await expect(page).toHaveURL(/card=work$/);
  await expect(page.locator(".pack-page")).toHaveCount(0);
  await page.getByRole("button", { name: "Put back", exact: true }).click();
  await expect(print).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
  await expect(page.locator(".pack-canvas")).toHaveCSS("opacity", "0");
  await page.goForward();
  await expect(page).toHaveURL(/card=work$/);
  await expect(list).toHaveCount(0);
  await page.goBack();
  await expect(print).toBeFocused();
  await expect(page.locator(".pack-canvas")).toHaveCSS("opacity", "0");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "View as a list" })).toBeFocused();
});
