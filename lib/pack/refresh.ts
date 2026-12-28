let measured: Promise<number> | null = null;

/**
 * The screen's refresh period in ms, from the gaps in a short run of frames.
 * A busy frame only ever makes a gap longer, so the period is near the
 * shortest; the lower quartile keeps one stray short gap from deciding it.
 * Infinity if no frames come (a background tab), which is measured again.
 */
export function refreshPeriod(): Promise<number> {
  measured ??= new Promise<number>((resolve) => {
    const gaps: number[] = [];
    let last = 0;
    const done = () => {
      gaps.sort((x, y) => x - y);
      if (!gaps.length) measured = null;
      resolve(gaps.length ? gaps[Math.floor(gaps.length / 4)] : Infinity);
    };
    const tick = (now: number) => {
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < 10) requestAnimationFrame(tick);
      else done();
    };
    requestAnimationFrame(tick);
    setTimeout(done, 500);
  });
  return measured;
}
