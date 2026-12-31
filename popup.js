const button = document.getElementById("save");
const messagesButton = document.getElementById("saveMessages");
const status = document.getElementById("status");

async function save(mode) {
  button.disabled = true;
  messagesButton.disabled = true;
  status.textContent = mode === "messages" ? "Collecting all loaded messages…" : "Preparing the page…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Couldn't find the active tab.");
    const type = mode === "messages" ? "SAVE_MESSAGES" : "SAVE_FULL_PAGE";
    const result = await chrome.runtime.sendMessage({ type, tabId: tab.id, title: tab.title || "webpage" });
    if (!result?.ok) throw new Error(result?.error || "The PDF could not be created.");
    status.textContent = "PDF saved. You can find it in your Downloads folder.";
  } catch (error) {
    status.textContent = error.message || String(error);
  } finally {
    button.disabled = false;
    messagesButton.disabled = false;
  }
}

button.addEventListener("click", () => save("page"));
messagesButton.addEventListener("click", () => save("messages"));
