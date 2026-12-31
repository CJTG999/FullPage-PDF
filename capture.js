(async () => {
  if (window.__fullPagePdfCaptureRunning) return;
  window.__fullPagePdfCaptureRunning = true;
  window.__fullPagePdfCaptureDone = false;

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const originalWindowX = window.scrollX;
  const originalWindowY = window.scrollY;

  // Find the main independently-scrollable content area. Discord's message
  // history is inside a nested scroller, so scrolling window alone misses it.
  function findMainScroller() {
    const all = [...document.querySelectorAll("body, body *")];
    const candidates = all.filter(el => {
      if (!(el instanceof HTMLElement)) return false;
      const style = getComputedStyle(el);
      const overflow = style.overflowY;
      return el.scrollHeight > el.clientHeight + 120 &&
        el.clientHeight > 180 &&
        (overflow === "auto" || overflow === "scroll" || el.scrollHeight > el.clientHeight);
    });

    // Prefer the largest visible content scroller, rather than small menus,
    // sidebars, or the member list. Discord's chat scroller is usually wide.
    const visible = candidates.map(el => {
      const rect = el.getBoundingClientRect();
      const area = Math.max(0, rect.width) * Math.max(0, rect.height);
      const widthFactor = rect.width / Math.max(1, window.innerWidth);
      return { el, score: area * widthFactor * Math.log2(el.scrollHeight + 1) };
    }).filter(x => x.el.getBoundingClientRect().width > window.innerWidth * 0.25)
      .sort((a, b) => b.score - a.score);

    return visible[0]?.el || null;
  }

  let scroller = null;
  let originalScrollTop = 0;
  let originalScrollLeft = 0;

  try {
    await wait(300);
    scroller = findMainScroller();

    const getHeight = () => scroller
      ? scroller.scrollHeight
      : Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);

    if (scroller) {
      originalScrollTop = scroller.scrollTop;
      originalScrollLeft = scroller.scrollLeft;
    }

    let previousHeight = 0;
    let stablePasses = 0;

    // Walk the selected scroll area to trigger lazy loading / infinite history.
    // Re-measure after each pass because feeds can grow while scrolling.
    for (let pass = 0; pass < 160; pass++) {
      const height = getHeight();
      const viewport = scroller ? scroller.clientHeight : window.innerHeight;
      const step = Math.max(300, Math.floor(viewport * 0.72));

      for (let y = 0; y < height; y += step) {
        if (scroller && scroller.isConnected) {
          scroller.scrollTop = y;
          scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
        } else {
          window.scrollTo(0, y);
        }
        await wait(140);
      }

      await wait(450);
      const nextHeight = getHeight();
      if (nextHeight <= previousHeight) stablePasses++;
      else stablePasses = 0;
      previousHeight = nextHeight;
      if (stablePasses >= 2) break;

      // The page may replace its scroller during navigation or re-rendering.
      if (!scroller?.isConnected) scroller = findMainScroller();
    }
  } finally {
    if (scroller?.isConnected) {
      scroller.scrollLeft = originalScrollLeft;
      scroller.scrollTop = originalScrollTop;
      scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
    }
    window.scrollTo(originalWindowX, originalWindowY);
    await wait(250);
    window.__fullPagePdfCaptureRunning = false;
    window.__fullPagePdfCaptureDone = true;
  }
})();
