import { expect, test } from "@playwright/test";
import { loadSealed } from "./helpers";

async function openToHand(page: import("@playwright/test").Page) {
  await loadSealed(page);
  await page.mouse.click(720, 450);
  await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(400);
}

test.describe("cards", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("pick, turn, put back, and the pills follow the side", async ({ page }) => {
    await openToHand(page);
    await page.mouse.click(720, 430);
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn card" })).toBeVisible();
    await page.getByRole("button", { name: "Turn card" }).click();
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    await page.getByRole("button", { name: "Put back" }).click();
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
  });

  test("a grab past the edge lands on the back, upright; a small tip returns to the front", async ({
    page,
  }) => {
    await openToHand(page);
    await page.mouse.click(720, 430);
    await expect(page.getByRole("button", { name: "Turn card" })).toBeVisible();
    await page.waitForTimeout(600);
    await page.mouse.move(720, 400);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(720, 400 + i * 25);
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    await page.waitForTimeout(600);
    await page.mouse.move(720, 400);
    await page.mouse.down();
    // A pause after the press, so the tip's first velocity sample spans 30 ms, not 2 to 4 ms.
    await page.waitForTimeout(30);
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(720, 400 + i * 15);
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    await page.waitForTimeout(900);
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
  });

  test("keyboard: arrows move, Enter picks, focus returns on Escape", async ({ page }) => {
    await openToHand(page);
    await page.keyboard.press("Tab");
    const picks = page.getByRole("button", { name: /^Pick up / });
    await expect(picks.first()).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(picks.nth(1)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Turn card" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
    await expect(picks.nth(1)).toBeFocused();
  });

  test("previous and next keep the side while reading", async ({ page }) => {
    await openToHand(page);
    await page.mouse.click(720, 430);
    await page.getByRole("button", { name: "Turn card" }).click();
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    await page.getByRole("button", { name: "Next card" }).click();
    await page.waitForTimeout(700);
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    // The status line stays quiet while a card is open (the card prints its
    // own number and rarity), so the shareable URL names the card.
    await expect(page).toHaveURL(/card=github$/);
  });

  test("the work card unfolds to /work and history returns to it", async ({ page }) => {
    await openToHand(page);
    await page.mouse.click(1150, 430);
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    await page.getByRole("button", { name: "Turn card" }).click();
    // The action is printed on the reverse (and the print is a link); its
    // button is the keyboard's copy, shown when focused.
    await page.getByRole("button", { name: /Work and projects/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/work$/);
    await expect(page.getByRole("heading", { name: "Work.", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/\?card=work$/);
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/work$/);
  });

  test("direct links open the reverse; /work and /contact render their pages", async ({ page }) => {
    await page.goto("/?card=github");
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    await page.goto("/contact");
    await expect(page.getByRole("heading", { name: "Write to me." })).toBeVisible();
    await expect(page.getByLabel(/name/i)).toBeVisible();
    await page.goto("/work");
    await expect(page.getByRole("heading", { name: "Work.", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/$|\/\?card=work$/);
  });

  test("the list is real HTML and returns to the pack", async ({ page }) => {
    await openToHand(page);
    await page.getByRole("button", { name: "View as a list" }).click();
    await expect(page.getByRole("heading", { name: "Five cards, as a list" })).toBeFocused();
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(5);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "View as a list" })).toBeFocused();
  });

  test("the browser's Back closes the list and stays on the site", async ({ page }) => {
    await openToHand(page);
    await page.getByRole("button", { name: "View as a list" }).click();
    await expect(page.getByRole("heading", { name: "Five cards, as a list" })).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator(".pack-list")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "View as a list" })).toBeFocused();
    // Forward opens it again.
    await page.goForward();
    await expect(page.getByRole("heading", { name: "Five cards, as a list" })).toBeFocused();
  });

  test("the hand's and the card's hints give way once their move is made", async ({ page }) => {
    await openToHand(page);
    await expect(page.getByText("Pick a card up.", { exact: true })).toBeVisible();
    await page.mouse.click(720, 430);
    await expect(page.getByText("Drag to turn it over.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Turn card" }).click();
    await page.getByRole("button", { name: "Turn back" }).click();
    await expect(page.getByRole("button", { name: "Turn card" })).toBeVisible();
    await expect(page.getByText("Drag to turn it over.", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Put back" }).click();
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible();
    await expect(page.getByText("Pick a card up.", { exact: true })).toHaveCount(0);
  });

  test("Write to me on /work swaps in /contact; Back leads to /work, the bar's to card 01", async ({
    page,
  }) => {
    await page.goto("/?card=work");
    await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    await page.getByRole("button", { name: /Work and projects/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Work.", exact: true })).toBeFocused();
    await page
      .getByRole("link", { name: /Write to me/ })
      .last()
      .click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole("heading", { name: "Write to me." })).toBeFocused();
    // The way back is the bar's alone.
    await expect(page.getByRole("button", { name: /Back to the cards/ })).toHaveCount(1);
    // The browser's Back leads to the page before; the bar's, to the card.
    await page.goBack();
    await expect(page).toHaveURL(/\/work$/);
    await expect(page.getByRole("heading", { name: "Work.", exact: true })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/contact$/);
    await page.getByRole("button", { name: /Back to the cards/ }).click();
    await expect(page).toHaveURL(/\/\?card=pedro$/);
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
  });

  test("a row that is a link opens its page and leaves the card as it was", async ({ page }) => {
    // Nothing outside the site is loaded: only where the new tab points matters.
    await page.context().route(/maestro\.dev|github\.com/, (route) => route.abort());
    for (const [card, name, host] of [
      ["work", "Maestro", "maestro.dev"],
      ["github", "mobile-dev-inc/Maestro", "github.com/mobile-dev-inc/Maestro"],
    ]) {
      await page.goto(`/?card=${card}`);
      await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
      await page.waitForTimeout(800);
      // The keyboard's copy of the row.
      const copy = page.locator("a.pack-inspect-action", { hasText: name }).last();
      await expect(copy).toHaveAttribute("href", new RegExp(`^https://${host}`));
      // The printed one: the only row on the reverse's left that points.
      const x = page.viewportSize()!.width / 2 - 150;
      const pointsAt: number[] = [];
      for (let y = 180; y < 560; y += 6) {
        await page.mouse.move(x, y);
        await page.waitForTimeout(12);
        const cursor = await page.locator("canvas").evaluate((c) => c.style.cursor);
        if (cursor === "pointer") pointsAt.push(y);
      }
      // On the GitHub card the calendar above points too: take the last run.
      const y = pointsAt[pointsAt.length - 3];
      const [tab] = await Promise.all([
        page.context().waitForEvent("page"),
        page.mouse.click(x, y),
      ]);
      await tab.close();
      await expect(page.getByRole("button", { name: "Turn back" })).toBeVisible();
    }
  });
});
