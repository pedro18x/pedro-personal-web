/**
 * Yield to the browser between heavy canvas draws: at most one a frame, and
 * only once that frame is on screen. Where there is no requestIdleCallback
 * (Safari, so every iPhone) the draws used to run back to back on a zero
 * timeout, the whole stage in one burst as the pack landed. The timeout
 * keeps a tab that stopped drawing frames from waiting for ever.
 */
export const idle = () =>
  new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(() => {
      if ("requestIdleCallback" in window)
        (window as Window).requestIdleCallback(finish, { timeout: 120 });
      else setTimeout(finish, 0);
    });
    setTimeout(finish, 400);
  });
