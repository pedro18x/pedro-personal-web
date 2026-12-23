export interface Fonts {
  sans: string;
  mono: string;
}

/** Resolve the site's real font families and wait until they are usable. */
export async function loadFonts(): Promise<Fonts> {
  const root = getComputedStyle(document.documentElement);
  const sans =
    root.getPropertyValue("--font-geist-sans").trim() ||
    getComputedStyle(document.body).fontFamily ||
    "system-ui, sans-serif";
  const mono =
    root.getPropertyValue("--font-geist-mono").trim() ||
    'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  try {
    await Promise.all([
      document.fonts.load(`500 32px ${sans}`),
      document.fonts.load(`600 32px ${sans}`),
      document.fonts.load(`400 32px ${mono}`),
      document.fonts.load(`500 32px ${mono}`),
    ]);
    await document.fonts.ready;
  } catch {
    /* fall through: system fallback fonts still draw */
  }
  return { sans, mono };
}
