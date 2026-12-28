// Extracts active page platform, ticket/PR IDs, and selected text for Cognitrag retrieval.
// Also bridges verified Clerk session tokens from /extension-auth to the Extension background worker.
(function () {
  const ID_REGEX = /([A-Z]{2,10}-\d+|PR\s*#?\d+|RFC-\d+|#[a-zA-Z][a-zA-Z0-9_\-]+)/gi;

  function detectPlatform(url) {
    if (url.includes("github.com")) return "github";
    if (url.includes("atlassian.net")) return "jira";
    if (url.includes("slack.com")) return "slack";
    if (url.includes("notion.so")) return "notion";
    return "web";
  }

  function extractIds(text) {
    const matches = (text || "").match(ID_REGEX) || [];
    return [...new Set(matches.map((m) => m.trim()))].slice(0, 6);
  }

  // Forward verified Clerk JWT from Cognitrag /extension-auth page ONLY
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (!event.data || event.data.type !== "COGNITRAG_EXTENSION_AUTH") return;
    if (!window.location.pathname.includes("/extension-auth")) return;
    if (!event.data.token) return;
    try {
      chrome.runtime.sendMessage({
        type: "EXTENSION_AUTH_TOKEN",
        token: event.data.token,
        email: event.data.email || "",
        userId: event.data.userId || "",
        flow: event.data.flow || "solo",
        action: event.data.action || "login",
      });
    } catch (_) {}
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "GET_PAGE_CONTEXT") {
      const url = window.location.href;
      const title = document.title || "";
      const selected = (window.getSelection()?.toString() || "").trim().slice(0, 400);
      const ids = extractIds(`${url} ${title} ${selected}`);
      sendResponse({
        platform: detectPlatform(url),
        url,
        title: title.slice(0, 120),
        identifiers: ids,
        selectedText: selected,
      });
    }
    return true;
  });
})();
