(async () => {
  if (window.__fullPagePdfCaptureRunning) return;
  window.__fullPagePdfCaptureRunning = true;
  window.__fullPagePdfCaptureDone = false;

  const originalX = window.scrollX;
  const originalY = window.scrollY;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  try {
    // Give the page a moment to settle before measuring.
    await wait(250);
    const root = document.documentElement;
    const body = document.body;
    const getHeight = () => Math.max(
      root?.scrollHeight || 0, body?.scrollHeight || 0,
      root?.offsetHeight || 0, body?.offsetHeight || 0
    );

    let previousHeight = 0;
    let stablePasses = 0;
    // Bound the scan so a never-ending feed can't keep the extension busy forever.
    for (let pass = 0; pass < 160; pass++) {
      const height = getHeight();
      const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
      for (let y = 0; y < height; y += step) {
        window.scrollTo(0, y);
        await wait(110);
      }
      await wait(350);
      const nextHeight = getHeight();
      if (nextHeight <= previousHeight) stablePasses++;
      else stablePasses = 0;
      previousHeight = nextHeight;
      if (stablePasses >= 2) break;
    }
  } finally {
    window.scrollTo(originalX, originalY);
    await wait(250);
    window.__fullPagePdfCaptureRunning = false;
    window.__fullPagePdfCaptureDone = true;
  }
})();
