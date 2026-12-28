import { expect, test } from "@playwright/test";

test.describe("ui sounds", () => {
  test("the sound toggle is a pressed button that remembers its choice", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/?card=learning");
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    const toggle = page.getByRole("button", { name: "Sound", exact: true });
    // An icon now (a speaker, its waves or a stroke across); the name and the pressed state carry it.
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => localStorage.getItem("pack-sound"))).toBe("off");
    // Turning a card and putting it back with sound off must stay silent and error-free.
    await page.getByRole("button", { name: "Turn back", exact: true }).click();
    await page.getByRole("button", { name: "Put back", exact: true }).click();
    await expect(page.locator('main[data-phase="hand"]')).toBeVisible({ timeout: 15000 });
    await page.goto("/?card=learning");
    await expect(page.locator('main[data-phase="inspecting"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Sound", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(errors).toEqual([]);
  });

  test("nothing plays before the first gesture: the entrance has no audio context", async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, "desktop project only");
    const contexts: number[] = [];
    await page.addInitScript(() => {
      const Ctx = window.AudioContext;
      let count = 0;
      Object.assign(window, { __audioContexts: () => count });
      window.AudioContext = class extends Ctx {
        constructor(...args: ConstructorParameters<typeof AudioContext>) {
          super(...args);
          count++;
        }
      } as typeof AudioContext;
    });
    await page.goto("/");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Open the pack" })).toBeVisible({
      timeout: 30000,
    });
    await page.waitForTimeout(500);
    contexts.push(
      await page.evaluate(() =>
        (window as unknown as { __audioContexts: () => number }).__audioContexts(),
      ),
    );
    expect(contexts[0]).toBe(0);
  });
});
