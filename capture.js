(async () => {
  if (window.__fullPagePdfCaptureRunning) return;
  window.__fullPagePdfCaptureRunning = true;
  window.__fullPagePdfCaptureDone = false;
  const mode = window.__fullPagePdfMode || "page";
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const originalWindowX = window.scrollX, originalWindowY = window.scrollY;
  const changedStyles = [];

  function setTemporaryStyle(el, styles) {
    changedStyles.push({ el, style: el.getAttribute("style") });
    Object.assign(el.style, styles);
  }

  function prepareMessages() {
    const feed = document.querySelector("#messageFeed");
    if (!feed) throw new Error('Could not find an element with id="messageFeed".');
    const messages = [...feed.querySelectorAll(".message")];
    if (!messages.length) throw new Error('Found #messageFeed, but no elements with class="message" inside it.');

    // Expand the feed and any clipping scroll ancestors so Chrome can paginate
    // every already-loaded message while keeping the site's existing CSS.
    setTemporaryStyle(feed, {
      height: "auto", minHeight: "0", maxHeight: "none",
      overflow: "visible", overflowY: "visible", contain: "none"
    });
    let parent = feed.parentElement;
    while (parent && parent !== document.body) {
      const cs = getComputedStyle(parent);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflowY) ||
          parent.scrollHeight > parent.clientHeight + 80) {
        setTemporaryStyle(parent, {
          height: "auto", maxHeight: "none",
          overflow: "visible", overflowY: "visible", contain: "none"
        });
      }
      parent = parent.parentElement;
    }

    for (const msg of messages) setTemporaryStyle(msg, { breakInside: "avoid", pageBreakInside: "avoid" });
    window.__fullPagePdfRestoreStyles = changedStyles;
    window.__fullPagePdfMessageCount = messages.length;
  }

  function isScrollable(el) {
    if (!(el instanceof HTMLElement)) return false;
    const style = getComputedStyle(el);
    return el.scrollHeight > el.clientHeight + 80 && el.clientHeight > 120 &&
      /(auto|scroll|overlay)/.test(style.overflowY);
  }
  function findDiscordScroller() {
    const list = document.querySelector('[data-list-id="chat-messages"]');
    let el = list?.parentElement;
    while (el && el !== document.body) {
      if (isScrollable(el)) return el;
      el = el.parentElement;
    }
    return null;
  }
  function findMainScroller() {
    const d = findDiscordScroller();
    if (d) return d;
    return [...document.querySelectorAll("body, body *")].filter(isScrollable)
      .map(el => {
        const rect = el.getBoundingClientRect();
        return { el, score: Math.max(0, rect.width) * Math.max(0, rect.height) * Math.log2(el.scrollHeight + 1) };
      }).filter(x => x.el.getBoundingClientRect().width > innerWidth * .25)
      .sort((a,b) => b.score-a.score)[0]?.el || null;
  }

  let scroller = null, originalScrollTop = 0, originalScrollLeft = 0;
  try {
    await wait(350);
    if (mode === "messages") {
      prepareMessages();
    } else {
      scroller = findMainScroller();
      if (scroller) {
        originalScrollTop = scroller.scrollTop;
        originalScrollLeft = scroller.scrollLeft;
      }
      const isDiscord = Boolean(document.querySelector('[data-list-id="chat-messages"]'));
      if (isDiscord && scroller) {
        let unchangedAtTop = 0, previousTop = Number.NaN;
        for (let pass=0; pass<240; pass++) {
          if (!scroller.isConnected) scroller = findDiscordScroller();
          if (!scroller) break;
          const before = scroller.scrollTop;
          scroller.scrollTo({top:Math.max(0,before-Math.max(240,Math.floor(scroller.clientHeight*.65))),behavior:"instant"});
          scroller.dispatchEvent(new Event("scroll",{bubbles:true}));
          await wait(650);
          const after = scroller.scrollTop;
          unchangedAtTop = after<=2 && Math.abs(after-before)<2 ? unchangedAtTop+1 : 0;
          if (after<=2) {
            await wait(900);
            if (scroller.scrollTop<=2 && previousTop===scroller.scrollTop) unchangedAtTop++;
            previousTop=scroller.scrollTop;
            if (unchangedAtTop>=4) break;
          }
        }
      } else {
        let lastHeight=0, stable=0;
        for(let pass=0;pass<8;pass++){
          const height=scroller?scroller.scrollHeight:Math.max(document.documentElement.scrollHeight,document.body?.scrollHeight||0);
          const viewport=scroller?scroller.clientHeight:innerHeight, step=Math.max(300,Math.floor(viewport*.72));
          for(let y=0;y<=height;y+=step){
            if(scroller?.isConnected){scroller.scrollTo({top:y,behavior:"instant"});scroller.dispatchEvent(new Event("scroll",{bubbles:true}));}
            else window.scrollTo(0,y);
            await wait(180);
          }
          await wait(500);
          const next=scroller?.isConnected?scroller.scrollHeight:Math.max(document.documentElement.scrollHeight,document.body?.scrollHeight||0);
          stable=next<=lastHeight?stable+1:0; lastHeight=next;
          if(stable>=2) break;
          if(!scroller?.isConnected) scroller=findMainScroller();
        }
      }
    }
  } catch (error) {
    window.__fullPagePdfCaptureError = error.message || String(error);
  } finally {
    if (scroller?.isConnected) {
      scroller.scrollLeft=originalScrollLeft; scroller.scrollTop=originalScrollTop;
      scroller.dispatchEvent(new Event("scroll",{bubbles:true}));
    }
    window.scrollTo(originalWindowX,originalWindowY);
    await wait(200);
    window.__fullPagePdfCaptureRunning=false;
    window.__fullPagePdfCaptureDone=true;
  }
})();