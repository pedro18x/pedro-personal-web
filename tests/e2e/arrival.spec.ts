import { expect, test } from "@playwright/test";

test.describe("arrival", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("the pack is never shown unskinned: the poster holds, then the scene arrives and settles", async ({
    page,
  }) => {
    // The still's states are recorded from the document's first parse: the
    // scene can be ready (and the cut made) before an assertion gets to look.
    await page.addInitScript(() => {
      const seen: string[] = [];
      let openWhileStill = false;
      Object.assign(window, { __still: () => ({ seen, openWhileStill }) });
      new MutationObserver(() => {
        const shown = document.querySelector<HTMLElement>(".pack-poster")?.dataset.shown;
        if (shown && seen.at(-1) !== shown) seen.push(shown);
        if (shown === "1" && document.querySelector('button[aria-label^="Open the pack"]'))
          openWhileStill = true;
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    await page.goto("/");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/");
    await expect(
      page.locator('main[data-phase="arriving"], main[data-phase="sealed"]'),
    ).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator(".pack-poster")).toHaveAttribute("data-shown", "0");
    // The still was up from the first paint until the scene took over, and the
    // opening affordance never showed while it was.
    const still = await page.evaluate(() =>
      (
        window as unknown as { __still: () => { seen: string[]; openWhileStill: boolean } }
      ).__still(),
    );
    expect(still.seen).toEqual(["1", "0"]);
    expect(still.openWhileStill).toBe(false);
    // The invitation arrives while the pack settles, before the hand-over.
    const invite = page.getByRole("button", { name: "Open the pack" });
    await expect(invite).toBeVisible({ timeout: 15000 });
    await expect(page.locator('main[data-phase="sealed"]')).toBeVisible({ timeout: 15000 });
    await expect(invite).toHaveText("Drag the seal or click to open.");
    await expect(page.getByRole("button", { name: "View as a list" })).toHaveCount(0);
  });

  test("a key during the opening scene settles it and never opens the pack", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/");
    await expect(page.locator('main[data-phase="arriving"]')).toBeVisible({ timeout: 30000 });
    await page.keyboard.press("Enter");
    await expect(page.locator('main[data-phase="sealed"]')).toBeVisible({ timeout: 3000 });
    await page.waitForTimeout(600);
    expect(await page.locator("main").getAttribute("data-phase")).toBe("sealed");
  });

  test("a background press during the entrance settles it early", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/");
    await expect(page.locator('main[data-phase="arriving"]')).toBeVisible({ timeout: 30000 });
    await page.mouse.move(150, 500);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator('main[data-phase="sealed"]')).toBeVisible({ timeout: 3000 });
    await page.waitForTimeout(600);
    expect(await page.locator("main").getAttribute("data-phase")).toBe("sealed");
  });

  test("no entrance for a direct card link, an opened session, or reduced motion", async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto("/?card=github");
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".pack-poster")).toHaveAttribute("data-shown", "0");
    // opened this session: straight to the hand, no arriving phase
    await page.goto("/");
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 30000 });
    await page.close();
    const context = await browser.newContext({
      reducedMotion: "reduce",
      viewport: { width: 1440, height: 900 },
    });
    const rm = await context.newPage();
    await rm.goto("/");
    await rm.evaluate(() => sessionStorage.clear());
    await rm.goto("/");
    await expect(rm.locator('main[data-phase="sealed"]')).toBeVisible({ timeout: 30000 });
    await context.close();
  });
});

test("the first tap on the pack during the invitation opens it", async ({ page, isMobile }) => {
  await page.goto("/");
  const { width, height } = page.viewportSize()!;
  await page.getByRole("button", { name: "Open the pack" }).waitFor();
  if (isMobile) await page.touchscreen.tap(width / 2, height / 2);
  else await page.mouse.click(width / 2, height / 2);
  await expect(page.locator('main[data-phase="opening"]')).toBeVisible();
  // Only the complete landscape can be held. An early tap used to get
  // the emergency deal while the unrelated card faces were still drawing.
  await page.keyboard.down("Space");
  await page.waitForTimeout(3800);
  expect(await page.locator("main").getAttribute("data-phase")).toBe("opening");
  await page.keyboard.up("Space");
  await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
});

test.describe("asset failure", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("the pack still arrives and opens when the art and the poster fail to load", async ({
    page,
  }) => {
    await page.route("**/art/**", (route) => route.abort());
    await page.route("**/pack-*.webp", (route) => route.abort());
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/");
    await expect(page.locator('main[data-phase="sealed"]')).toBeVisible({ timeout: 30000 });
    await page.mouse.click(720, 450);
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 20000 });
    await page.mouse.click(720, 430);
    await expect(page.getByRole("button", { name: "Turn card" })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
