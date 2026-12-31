let currentCapture = false;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "SAVE_FULL_PAGE" && message?.type !== "SAVE_MESSAGES") return;
  if (currentCapture) {
    sendResponse({ ok: false, error: "A capture is already running." });
    return;
  }
  currentCapture = true;
  createPdf(message.tabId, message.title, message.type === "SAVE_MESSAGES" ? "messages" : "page")
    .then(() => sendResponse({ ok: true }))
    .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }))
    .finally(() => { currentCapture = false; });
  return true;
});

async function createPdf(tabId, title, mode = "page") {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || !/^https?:/i.test(tab.url)) {
    throw new Error("This page can't be captured. Try a regular website (not a Chrome internal page or extension page).");
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    func: value => {
      window.__fullPagePdfMode = value;
      window.__fullPagePdfCaptureDone = false;
      window.__fullPagePdfCaptureError = null;
    },
    args: [mode]
  });
  await chrome.scripting.executeScript({ target: { tabId }, files: ["capture.js"] });

  // File injection itself doesn't wait for the async scroll routine.
  // Wait for its explicit completion flag before asking Chrome to print.
  let captureFinished = false;
  for (let attempt = 0; attempt < 900; attempt++) {
    const check = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => Boolean(window.__fullPagePdfCaptureDone)
    });
    if (check?.[0]?.result) {
      captureFinished = true;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!captureFinished) throw new Error("Page preparation timed out. Try again on a shorter page.");
  const prep = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => ({ error: window.__fullPagePdfCaptureError })
  });
  if (prep?.[0]?.result?.error) throw new Error(prep[0].result.error);

  const target = { tabId };
  await chrome.debugger.attach(target, "1.3");
  let pdfData;
  try {
    await chrome.debugger.sendCommand(target, "Page.enable");
    const result = await chrome.debugger.sendCommand(target, "Page.printToPDF", {
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      scale: 1,
      marginTop: 0.35,
      marginBottom: 0.35,
      marginLeft: 0.35,
      marginRight: 0.35,
      transferMode: "ReturnAsBase64"
    });
    pdfData = result.data;
  } finally {
    try { await chrome.debugger.detach(target); } catch (_) {}
  }

  if (!pdfData) throw new Error("Chrome didn't return PDF data.");

  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      for (const item of (window.__fullPagePdfRestoreStyles || []).reverse()) {
        if (item.style === null) item.el.removeAttribute("style");
        else item.el.setAttribute("style", item.style);
      }
      delete window.__fullPagePdfRestoreStyles;
    }
  });

  // An offscreen document turns the PDF into a Blob so large pages don't need
  // to be placed inside a huge data: URL.
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["BLOBS"],
    justification: "Create a downloadable PDF Blob from the captured page."
  }).catch(error => {
    if (!String(error?.message || error).includes("Only a single offscreen")) throw error;
  });

  const blobResult = await chrome.runtime.sendMessage({ type: "MAKE_PDF_BLOB", data: pdfData });
  if (!blobResult?.ok || !blobResult.url) throw new Error(blobResult?.error || "Couldn't prepare the PDF download.");

  const safeName = sanitizeFilename(title || "webpage");
  try {
    await chrome.downloads.download({
      url: blobResult.url,
      filename: safeName + ".pdf",
      saveAs: false,
      conflictAction: "uniquify"
    });
  } finally {
    // Give Chrome a moment to begin reading the Blob URL before revoking it.
    setTimeout(() => chrome.runtime.sendMessage({ type: "REVOKE_PDF_BLOB", url: blobResult.url }).catch(() => {}), 60000);
  }
}

function sanitizeFilename(value) {
  return String(value).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "webpage";
}
