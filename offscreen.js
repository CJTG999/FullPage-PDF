let currentUrl = null;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "MAKE_PDF_BLOB") {
    try {
      const binary = atob(message.data);
      const chunks = [];
      const chunkSize = 1024 * 1024;
      for (let offset = 0; offset < binary.length; offset += chunkSize) {
        const part = binary.slice(offset, offset + chunkSize);
        const bytes = new Uint8Array(part.length);
        for (let i = 0; i < part.length; i++) bytes[i] = part.charCodeAt(i);
        chunks.push(bytes);
      }
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = URL.createObjectURL(new Blob(chunks, { type: "application/pdf" }));
      sendResponse({ ok: true, url: currentUrl });
    } catch (error) {
      sendResponse({ ok: false, error: error?.message || String(error) });
    }
    return true;
  }

  if (message?.type === "REVOKE_PDF_BLOB" && message.url === currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    sendResponse({ ok: true });
  }
});
