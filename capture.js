(async () => {
  if (window.__fullPagePdfCaptureRunning) return;
  window.__fullPagePdfCaptureRunning = true;
  window.__fullPagePdfCaptureDone = false;

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const originalWindowX = window.scrollX;
  const originalWindowY = window.scrollY;

  function isScrollable(el) {
    if (!(el instanceof HTMLElement)) return false;
    const style = getComputedStyle(el);
    return el.scrollHeight > el.clientHeight + 80 &&
      el.clientHeight > 120 &&
      /(auto|scroll|overlay)/.test(style.overflowY);
  }

  function findDiscordScroller() {
    const messageList = document.querySelector('[data-list-id="chat-messages"]');
    if (!messageList) return null;
    let el = messageList.parentElement;
    while (el && el !== document.body) {
      if (isScrollable(el)) return el;
      el = el.parentElement;
    }
    return null;
  }

  function findMainScroller() {
    const discordScroller = findDiscordScroller();
    if (discordScroller) return discordScroller;

    const candidates = [...document.querySelectorAll("body, body *")]
      .filter(isScrollable)
      .map(el => {
        const rect = el.getBoundingClientRect();
        const area = Math.max(0, rect.width) * Math.max(0, rect.height);
        return { el, score: area * Math.log2(el.scrollHeight + 1) };
      })
      .filter(x => x.el.getBoundingClientRect().width > window.innerWidth * 0.25)
      .sort((a, b) => b.score - a.score);

    return candidates[0]?.el || null;
  }

  let scroller = null;
  let originalScrollTop = 0;
  let originalScrollLeft = 0;

  try {
    await wait(500);
    scroller = findMainScroller();

    if (scroller) {
      originalScrollTop = scroller.scrollTop;
      originalScrollLeft = scroller.scrollLeft;
    }

    const isDiscord = Boolean(document.querySelector('[data-list-id="chat-messages"]'));

    if (isDiscord && scroller) {
      // Discord loads older messages when the chat scroller approaches its
      // upper edge. Start at the current position and walk upward gradually.
      // Jumping to scrollTop=0 and then back down can trigger only one load.
      let unchangedAtTop = 0;
      let previousTop = Number.NaN;

      for (let pass = 0; pass < 240; pass++) {
        if (!scroller.isConnected) {
          scroller = findDiscordScroller();
          if (!scroller) break;
        }

        const before = scroller.scrollTop;
        const step = Math.max(240, Math.floor(scroller.clientHeight * 0.65));
        scroller.scrollTo({ top: Math.max(0, before - step), behavior: "instant" });
        scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
        await wait(650);

        const after = scroller.scrollTop;
        if (after <= 2 && Math.abs(after - before) < 2) {
          unchangedAtTop++;
        } else {
          unchangedAtTop = 0;
        }

        // Give Discord time to fetch older history after reaching the top.
        if (after <= 2) {
          await wait(900);
          if (scroller.scrollTop <= 2 && previousTop === scroller.scrollTop) {
            unchangedAtTop++;
          }
          previousTop = scroller.scrollTop;
          if (unchangedAtTop >= 4) break;
        }
      }
    } else {
      // For ordinary pages, visit each vertical section to trigger lazy assets.
      let lastHeight = 0;
      let stablePasses = 0;
      for (let pass = 0; pass < 8; pass++) {
        const height = scroller
          ? scroller.scrollHeight
          : Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);
        const viewport = scroller ? scroller.clientHeight : window.innerHeight;
        const step = Math.max(300, Math.floor(viewport * 0.72));

        for (let y = 0; y <= height; y += step) {
          if (scroller?.isConnected) {
            scroller.scrollTo({ top: y, behavior: "instant" });
            scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
          } else {
            window.scrollTo(0, y);
          }
          await wait(180);
        }

        await wait(500);
        const nextHeight = scroller?.isConnected
          ? scroller.scrollHeight
          : Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);
        if (nextHeight <= lastHeight) stablePasses++;
        else stablePasses = 0;
        lastHeight = nextHeight;
        if (stablePasses >= 2) break;
        if (!scroller?.isConnected) scroller = findMainScroller();
      }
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