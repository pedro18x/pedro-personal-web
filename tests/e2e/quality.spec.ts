import { expect, test } from "@playwright/test";

test("long pages keep the stage viewport-sized and return to the same card", async ({ page }) => {
  await page.goto("/?card=work");
  await expect(page.getByRole("button", { name: "Turn back", exact: true })).toBeVisible();
  const canvas = page.locator(".pack-canvas canvas");
  const before = await canvas.boundingBox();
  // The keyboard's copy of the action printed on the reverse (shown when focused).
  await page.getByRole("button", { name: /Work and projects/ }).focus();
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { name: "Work.", exact: true });
  await expect(heading).toBeFocused();
  await expect.poll(async () => (await canvas.boundingBox())?.height).toBe(before!.height);
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("region", { name: "Projects" })).toBeInViewport();
  const returnButton = page.getByRole("link", { name: /^Back/ });
  await expect(returnButton).toBeInViewport();
  await returnButton.click();
  await expect(page.getByRole("button", { name: "Turn back", exact: true })).toBeFocused();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect.poll(async () => (await canvas.boundingBox())?.height).toBe(before!.height);
  await expect(page).toHaveURL(/card=work$/);
});

test("inspection navigation stays put across faces, actions and calendar controls", async ({
  page,
}) => {
  await page.goto("/?card=pedro");
  const flip = page.getByRole("button", { name: "Turn back", exact: true });
  await expect(flip).toBeVisible();
  const box = await flip.boundingBox();
  for (let i = 0; i < 5; i++) {
    for (const name of ["Turn back", "Turn card"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      const current = await button.boundingBox();
      expect(Math.abs(current!.x - box!.x)).toBeLessThan(1);
      expect(Math.abs(current!.y - box!.y)).toBeLessThan(1);
      await button.click();
    }
    if (i < 4) await page.getByRole("button", { name: "Next card", exact: true }).click();
  }
});

test("contact sends on one press, once, and keeps a failed message", async ({ page, isMobile }) => {
  let requests = 0;
  await page.route("**/api/contact", async (route) => {
    requests++;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Local test response. Your message is still here." }),
    });
  });
  await page.goto("/contact");
  await page.getByLabel("Name", { exact: true }).fill("Local preview check");
  await page.getByLabel("Email", { exact: true }).fill("preview@example.com");
  await page.getByLabel("Message", { exact: true }).fill("An intercepted local test.");
  // Direct pages never start the hidden 3D scene.
  await expect(page.locator("canvas")).toHaveCount(0);
  const send = page.getByRole("button", { name: "Send message", exact: true });
  await (isMobile ? send.tap() : send.click());
  await expect(page.getByText("Local test response. Your message is still here.")).toBeVisible();
  expect(requests).toBe(1);
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
    "An intercepted local test.",
  );
  // A double press sends once: the button is busy from the first press.
  if (!isMobile) {
    await send.dblclick();
    await expect.poll(() => requests).toBe(2);
    await page.waitForTimeout(400);
    expect(requests).toBe(2);
  }
});

test("the city and shore leave room for the entire introduction", async ({ page, isMobile }) => {
  for (const route of ["/work", "/contact"]) {
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 375, 599] : [600, 640, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 820 });
      const fits = await page.locator(".paper-intro").evaluate((intro) => {
        const art = intro.querySelector("img")!.getBoundingClientRect();
        const copy = intro.querySelector(".paper-lede")!.getBoundingClientRect();
        return copy.bottom <= art.top || copy.right + 10 <= art.left;
      });
      expect(fits, route + " at " + width).toBe(true);
    }
  }
});
