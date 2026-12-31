const button = document.getElementById("save");
const status = document.getElementById("status");

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "Preparing the page…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Couldn't find the active tab.");
    const result = await chrome.runtime.sendMessage({ type: "SAVE_FULL_PAGE", tabId: tab.id, title: tab.title || "webpage" });
    if (!result?.ok) throw new Error(result?.error || "The PDF could not be created.");
    status.textContent = "PDF saved. You can find it in your Downloads folder.";
  } catch (error) {
    status.textContent = error.message || String(error);
  } finally {
    button.disabled = false;
  }
});
