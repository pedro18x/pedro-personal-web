import { expect, test } from "@playwright/test";
import { loadSealed } from "./helpers";

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone project only");

  test("tap opens, swipe browses, the pill picks up and turns", async ({ page }) => {
    await loadSealed(page);
    const controlsTop = () =>
      page.locator(".pack-hud").evaluate((el) => el.getBoundingClientRect().top);
    const start = await controlsTop();
    const box = page.viewportSize()!;
    await page.touchscreen.tap(box.width / 2, box.height / 2);
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
    const pick = page.locator(".pack-pill-primary");
    // The label stays "Pick up" while the hand moves; the name carries the card.
    await expect(pick).toHaveText("Pick up");
    await expect(pick).toHaveAccessibleName(/^Pick up \S/);
    expect(await controlsTop()).toBe(start);
    // the pill picks up the focused card; the pills follow the side
    await pick.click();
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible({ timeout: 8000 });
    await page.getByRole("button", { name: "Turn card" }).click();
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    await page.getByRole("button", { name: "Put back" }).click();
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
  });

  test("tapping the centre card picks it up without an error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await loadSealed(page);
    const box = page.viewportSize()!;
    await page.touchscreen.tap(box.width / 2, box.height / 2);
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500);
    // A real touch: the pointer ends before the hand's hit regions unmount.
    await page.touchscreen.tap(box.width / 2, box.height / 2);
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: "Turn card" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a flick steps the hand; a slow short drag settles back", async ({ page }) => {
    await loadSealed(page);
    const box = page.viewportSize()!;
    await page.touchscreen.tap(box.width / 2, box.height / 2);
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
    const pick = page.locator(".pack-pill-primary");
    await expect(pick).toHaveAccessibleName(/^Pick up \S/);
    // The focused card is in the pill's name (its label stays "Pick up").
    const first = await pick.getAttribute("aria-label");
    const cx = box.width / 2;
    const cy = box.height / 2;
    // Slow and short (24 px over about half a second): under both thresholds.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(cx - 4 * i, cy);
      await page.waitForTimeout(80);
    }
    await page.mouse.up();
    await page.waitForTimeout(600);
    await expect(pick).toHaveAccessibleName(first!);
    // The same 24 px as a flick, with explicit 8 ms timestamps: speed commits.
    const cdp = await page.context().newCDPSession(page);
    let t = Date.now() / 1000;
    const send = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number) =>
      cdp.send("Input.dispatchMouseEvent", {
        type,
        x,
        y: cy,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: type === "mouseMoved" ? 0 : 1,
        timestamp: (t += 0.008),
      });
    await send("mousePressed", cx);
    for (let i = 1; i <= 4; i++) await send("mouseMoved", cx - 6 * i);
    await send("mouseReleased", cx - 24);
    await cdp.detach();
    await expect(pick).not.toHaveAccessibleName(first!, { timeout: 3000 });
    await expect(pick).toHaveAccessibleName(/^Pick up \S/);
    await expect(pick).toHaveText("Pick up");
  });

  test("a long drag lands on the card it brought to the middle, and the fan follows the finger", async ({
    page,
  }) => {
    await loadSealed(page);
    const box = page.viewportSize()!;
    await page.touchscreen.tap(box.width / 2, box.height / 2);
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
    const pick = page.locator(".pack-pill-primary");
    // The hand opens on the middle card of five.
    await expect(pick).toHaveAccessibleName("Pick up Interests");
    const cy = box.height / 2;
    // Two cards' worth, slowly, then held still: distance decides, not speed.
    await page.mouse.move(box.width - 20, cy);
    await page.mouse.down();
    for (let i = 1; i <= 19; i++) {
      await page.mouse.move(box.width - 20 - 10 * i, cy);
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(200);
    await page.mouse.up();
    await expect(pick).toHaveAccessibleName("Pick up Work", { timeout: 3000 });
    // Pulled past the last card it gives, then comes back to it.
    await page.mouse.move(box.width - 20, cy);
    await page.mouse.down();
    for (let i = 1; i <= 15; i++) {
      await page.mouse.move(box.width - 20 - 10 * i, cy);
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(200);
    await page.mouse.up();
    await page.waitForTimeout(600);
    await expect(pick).toHaveAccessibleName("Pick up Work");
  });

  test("no horizontal overflow with a card open", async ({ page }) => {
    await page.goto("/?card=work");
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("a tap shows the portrait coast and a cancelled hold releases the hand", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Touch input on a phone");
  const prints: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/art/coast-")) prints.push(path);
  });
  await loadSealed(page);
  await expect(page.locator('main[data-textures="ready"]')).toBeVisible();
  expect(new Set(prints)).toEqual(new Set(["/art/coast-tall.webp"]));

  const { width, height } = page.viewportSize()!;
  await page.touchscreen.tap(width / 2, height / 2);
  const opening = page.locator('main[data-phase="opening"]');
  await expect(opening).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  const finger = { x: width * 0.4, y: height * 0.57 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger] });
  // Wait past the end of a normal tap, as in the keyboard hold test.
  await page.waitForTimeout(3400);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ ...finger, x: width * 0.71 }],
  });
  await expect(opening).toBeVisible();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Pick up Interests", exact: true })).toBeEnabled();
});

test.describe("touch artwork", () => {
  test.skip(({ isMobile }) => !isMobile, "Touch input on a phone");
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      // Detached video elements can present a native player even though
      // the DOM and document.fullscreenElement look completely normal.
      Object.assign(window, { playerStarts: 0 });
      HTMLVideoElement.prototype.play = async () => {
        (window as unknown as { playerStarts: number }).playerStarts++;
      };
    });
  });
  test.afterEach(async ({ page, isMobile }) => {
    if (!isMobile) return;
    expect(
      await page.evaluate(() => (window as unknown as { playerStarts: number }).playerStarts),
    ).toBe(0);
  });

  test("the actual prints keep moving through pickup and stay inside the cards", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      // Count actual frames delivered to WebGL, including the shared strip.
      const counts = { fan: 0, print: 0 };
      Object.assign(window, { counts });
      const proto = WebGL2RenderingContext.prototype;
      const upload = proto.texImage2D;
      proto.texImage2D = function (
        this: WebGL2RenderingContext,
        ...args: Parameters<typeof upload>
      ) {
        const frame = args.at(-1);
        if (frame instanceof VideoFrame) counts[frame.displayWidth === 1280 ? "fan" : "print"]++;
        return upload.apply(this, args);
      } as typeof upload;
    });
    const frames = (name: "fan" | "print") =>
      page.evaluate(
        (k) => (window as unknown as { counts: Record<string, number> }).counts[k],
        name,
      );
    await loadSealed(page);
    const { width, height } = page.viewportSize()!;
    await page.touchscreen.tap(width / 2, height / 2);
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
    await expect.poll(() => frames("fan")).toBeGreaterThan(2);
    await page.touchscreen.tap(width / 2, height / 2);
    const step = (name: string) => page.getByRole("button", { name, exact: true }).tap();
    await expect(page.getByRole("button", { name: "Turn card" })).toBeVisible();
    for (const move of [
      "",
      "Previous card",
      "Previous card",
      "Next card",
      "Next card",
      "Next card",
      "Next card",
    ]) {
      if (move) await step(move);
      const from = await frames("print");
      await expect.poll(() => frames("print")).toBeGreaterThan(from + 3);
    }
    await step("Turn card");
    await step("Put back");
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
    const at = await frames("fan");
    await expect.poll(() => frames("fan")).toBeGreaterThan(at + 2);
  });

  test("without a frame decoder the sharp print still turns and returns", async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, "VideoDecoder", { value: undefined }),
    );
    const media: string[] = [];
    page.on("request", (r) => {
      if (/\.(webm|mp4)$/.test(r.url())) media.push(r.url());
    });
    await page.goto("/?card=interests");
    const print = page.waitForResponse("**/art/trail.jpg");
    await page.getByRole("button", { name: "Turn back" }).tap();
    expect((await print).ok()).toBe(true);
    await page.getByRole("button", { name: "Turn card" }).tap();
    await page.getByRole("button", { name: "Put back", exact: true }).tap();
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
    expect(media).toEqual([]);
  });
});
