// Opens Cognitrag Side Panel when clicking the toolbar icon
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (err) {
    console.error("Failed to open side panel:", err);
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("setPanelBehavior error:", err));
});

// Receives real verified Clerk JWT from content.js on /extension-auth
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "EXTENSION_AUTH_TOKEN" && msg.token) {
    chrome.storage.local.set(
      {
        token: msg.token,
        userEmail: (msg.email || "").toLowerCase().trim(),
        authFlow: msg.flow || "solo",
        authUpdatedAt: Date.now(),
      },
      () => sendResponse({ ok: true })
    );
    return true;
  }
});
