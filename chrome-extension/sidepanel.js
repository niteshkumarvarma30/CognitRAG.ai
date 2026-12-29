const ENV_URLS = {
  local: {
    api: "http://localhost:8000",
    web: "http://localhost:5173",
  },
  prod: {
    api: "https://cognitrag-backend-1082948521029.us-central1.run.app",
    web: "https://cognitrag.com",
  },
};

let state = {
  env: "prod",
  tenantId: "9af0dd08-bd1f-5c7a-bde4-423f87b91700",
  role: "member",
  token: "",
  userEmail: "",
  workspaceName: "",
  approved: false,
  requestPending: false,
  mode: "voice",
  authFlow: "solo", // "solo" | "team_admin" | "team_member"
  authAction: "login", // "login" | "signup"
  pageContext: null,
  activeAbort: null,
  history: [],
  // Hands-free call state
  inCall: false,
  callStream: null,
  callRecorder: null,
  callAudioCtx: null,
  callTimerId: null,
  callSeconds: 0,
  vadFrameId: null,
  currentAudio: null,
};

const el = (id) => document.getElementById(id);

function updateAuthUI() {
  const authBtn = el("headerAuthBtn");
  const logoutBtn = el("logoutBtn");
  const settingsToggle = el("settingsToggle");
  const settingsPanel = el("settingsPanel");
  const wsBanner = el("workspaceBanner");
  const wsNameEl = el("workspaceNameText");
  const wsRoleEl = el("workspaceRoleText");
  const reqBox = el("requestAccessBox");
  const histBtn = el("openHistoryBtn");

  if (state.approved && state.userEmail) {
    const short = state.userEmail.split("@")[0];
    if (authBtn) {
      authBtn.textContent = short;
      authBtn.title = `Signed in as ${state.userEmail}`;
      authBtn.classList.remove("primary");
      authBtn.classList.add("secondary");
    }
    if (settingsToggle) settingsToggle.classList.remove("hidden");
    if (logoutBtn) logoutBtn.classList.remove("hidden");
    if (histBtn) histBtn.classList.remove("hidden");
    if (wsBanner) {
      wsBanner.classList.remove("hidden");
      wsBanner.style.display = "flex";
    }
    if (wsNameEl) wsNameEl.textContent = state.workspaceName || "Connected Workspace";
    if (wsRoleEl) wsRoleEl.textContent = state.role === "owner" ? "Owner" : state.role === "admin" ? "Admin" : "Member";
    if (reqBox) reqBox.classList.add("hidden");
    const gate = el("authGate");
    if (gate) gate.classList.add("hidden");
    if (!state.inCall && el("orbLabel")) {
      const labelName = (state.workspaceName || "COGNITRAG").toUpperCase();
      el("orbLabel").textContent = `${labelName} • STANDING BY`;
    }
  } else {
    if (authBtn) {
      authBtn.textContent = "Login / Sign Up";
      authBtn.title = "Sign in to unlock Voice & Text search";
      authBtn.classList.add("primary");
      authBtn.classList.remove("secondary");
    }
    if (settingsToggle) settingsToggle.classList.add("hidden");
    if (settingsPanel) settingsPanel.classList.add("hidden");
    if (logoutBtn) logoutBtn.classList.add("hidden");
    if (histBtn) histBtn.classList.add("hidden");
    if (wsBanner) {
      wsBanner.classList.add("hidden");
      wsBanner.style.display = "none";
    }
    if (!state.inCall && el("orbLabel")) {
      el("orbLabel").textContent = "COGNITRAG • STANDING BY";
    }
  }
}

function showAuthStep(step) {
  const sPlan = el("authStepPlan");
  const sRole = el("authStepTeamRole");
  const sForm = el("authStepForm");
  if (sPlan) {
    sPlan.classList.toggle("hidden", step !== "plan");
    sPlan.style.display = step === "plan" ? "flex" : "none";
  }
  if (sRole) {
    sRole.classList.toggle("hidden", step !== "team_role");
    sRole.style.display = step === "team_role" ? "flex" : "none";
  }
  if (sForm) {
    sForm.classList.toggle("hidden", step !== "form");
    sForm.style.display = step === "form" ? "flex" : "none";
  }
}

function setAuthFormMode(flow, action = "login") {
  state.authFlow = flow;
  // Solo and Team Admin are Log In ONLY inside the Extension
  state.authAction = flow === "team_member" ? action : "login";

  const title = el("authFormTitle");
  const sub = el("authFormSub");
  const toggle = el("memberModeToggle");
  const tabSignup = el("tabSignupBtn");
  const tabLogin = el("tabLoginBtn");
  const submitBtn = el("verifyAccessBtn");
  const webBtn = el("openWebAuthBtn");
  const reqBox = el("requestAccessBox");

  if (reqBox) reqBox.classList.add("hidden");

  if (flow === "solo") {
    title.textContent = "Lead Only — Log In";
    sub.textContent = "Single-seat plan. Complete payment on cognitrag.com, then log in with that email.";
    toggle.classList.add("hidden");
    toggle.style.display = "none";
    submitBtn.textContent = "Log In";
    webBtn.classList.remove("hidden");
    webBtn.textContent = "Web Sign Up";
  } else if (flow === "team_admin") {
    title.textContent = "Team Admin — Log In Only";
    sub.textContent = "Team Admins pay & connect apps on cognitrag.com. Log in with that email.";
    toggle.classList.add("hidden");
    toggle.style.display = "none";
    submitBtn.textContent = "Log In as Admin";
    webBtn.classList.add("hidden");
  } else {
    toggle.classList.remove("hidden");
    toggle.style.display = "grid";
    webBtn.classList.add("hidden");
    if (state.authAction === "signup") {
      title.textContent = "Team Member — Sign Up";
      sub.textContent = "Create your Team Member email entry first, then log in to access your workspace.";
      tabSignup.style.background = "#05AD98";
      tabSignup.style.color = "#ffffff";
      tabLogin.style.background = "transparent";
      tabLogin.style.color = "#94a3b8";
      submitBtn.textContent = "Sign Up";
    } else {
      title.textContent = "Team Member — Log In";
      sub.textContent = "Log in with your signed-up email to open your Team Admin's workspace.";
      tabLogin.style.background = "#05AD98";
      tabLogin.style.color = "#ffffff";
      tabSignup.style.background = "transparent";
      tabSignup.style.color = "#94a3b8";
      submitBtn.textContent = "Log In";
    }
  }
  showAuthStep("form");
  if (el("authEmailInput")) el("authEmailInput").focus();
}

function requireAuthOrPrompt() {
  if (state.approved && state.userEmail) return true;
  const gate = el("authGate");
  if (gate) gate.classList.remove("hidden");
  showAuthStep("plan");
  const status = el("authStatus");
  if (status) status.textContent = "";
  return false;
}

function handleAuthSubmit() {
  const webBase = ENV_URLS[state.env].web;
  const flow = state.authFlow || "solo";
  const action = flow === "team_member" ? state.authAction : "login";
  const url = `${webBase}/extension-auth?flow=${encodeURIComponent(flow)}&action=${encodeURIComponent(action)}`;
  const status = el("authStatus");
  if (status) {
    status.style.color = "#5eead4";
    status.textContent = "Complete sign-in in the Clerk tab that just opened. This panel will unlock automatically.";
  }
  chrome.tabs.create({ url });
}

async function verifyUserAccess(silent = false) {
  const status = el("authStatus");
  const reqBox = el("requestAccessBox");
  const reqBtn = el("requestAccessBtn");
  if (!state.token) {
    state.approved = false;
    await chrome.storage.local.set({ approved: false });
    updateAuthUI();
    if (!silent && status) {
      status.style.color = "#fbbf24";
      status.textContent = "Please log in via Clerk first (password, Google, or GitHub).";
    }
    return;
  }
  if (!silent && status) {
    status.style.color = "#5eead4";
    status.textContent = "Verifying your Clerk session...";
  }
  try {
    const apiBase = ENV_URLS[state.env].api;
    const resp = await fetch(`${apiBase}/api/v1/extension/check-access`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${state.token}`,
      },
      body: JSON.stringify({ tenant_id: state.tenantId }),
    });
    if (resp.status === 401) {
      let detail = "Your Clerk session expired. Please log in again.";
      try {
        const errData = await resp.json();
        if (errData?.detail) detail = errData.detail;
      } catch (_) {}
      state.approved = false;
      state.token = "";
      await chrome.storage.local.remove(["token", "approved"]);
      updateAuthUI();
      if (!silent && status) {
        status.style.color = "#f87171";
        status.textContent = detail;
      }
      return;
    }
    const data = await resp.json();
    const email = (data.email || state.userEmail || "").toLowerCase();
    if (resp.ok && data.approved) {
      state.userEmail = email;
      state.approved = true;
      state.requestPending = false;
      state.workspaceName = data.workspace_name || "";
      if (data.tenant_id) state.tenantId = data.tenant_id;
      if (data.role) {
        state.role = data.role;
      } else if (Array.isArray(data.permissions) && data.permissions.includes("admin")) {
        state.role = "admin";
      } else {
        state.role = "member";
      }
      await chrome.storage.local.set({
        userEmail: state.userEmail,
        workspaceName: state.workspaceName,
        approved: true,
        tenantId: state.tenantId,
        role: state.role,
      });
      if (el("roleSelect")) {
        el("roleSelect").value = state.role === "member" ? "member" : "admin";
      }
      if (status) {
        status.style.color = "#5eead4";
        status.textContent = state.workspaceName
          ? `Approved! Connected to ${state.workspaceName}.`
          : "Access approved!";
      }
      if (reqBox) reqBox.classList.add("hidden");
      updateAuthUI();
    } else {
      state.userEmail = email;
      state.approved = false;
      state.workspaceName = "";
      if (data.payment_required) {
        state.requestPending = false;
        await chrome.storage.local.set({ userEmail: state.userEmail, approved: false, workspaceName: "" });
        if (reqBox) reqBox.classList.add("hidden");
        if (status) {
          status.style.color = "#fbbf24";
          status.textContent = data.reason || "Subscription payment required on cognitrag.com before using the Extension.";
        }
        const webBtn = el("openWebAuthBtn");
        if (webBtn) {
          webBtn.classList.remove("hidden");
          webBtn.textContent = "Open Billing";
          webBtn.onclick = () => chrome.tabs.create({ url: `${ENV_URLS[state.env].web}/settings` });
        }
        updateAuthUI();
        return;
      }
      state.requestPending = Boolean(data.request_pending);
      await chrome.storage.local.set({
        userEmail: state.userEmail,
        approved: false,
        workspaceName: "",
      });

      if (state.authFlow === "team_member" && reqBox) {
        reqBox.classList.remove("hidden");
        if (reqBtn) {
          reqBtn.textContent = state.requestPending ? "Update Request" : "Request Access";
        }
      } else if (reqBox && !silent) {
        reqBox.classList.add("hidden");
      }
      if (!silent && status) {
        status.style.color = state.requestPending ? "#5eead4" : "#f87171";
        status.textContent = data.reason || "Verified via Clerk, but not approved for a workspace yet.";
      }
      updateAuthUI();
    }
  } catch (err) {
    if (!silent && status) {
      status.style.color = "#f87171";
      status.textContent = `Could not verify: ${err.message}`;
    }
  }
}

async function submitAccessRequest() {
  const email = (el("authEmailInput").value || state.userEmail || "").trim().toLowerCase();
  const target = (el("requestTargetInput").value || "").trim();
  const status = el("authStatus");
  if (!email || !email.includes("@")) {
    status.style.color = "#f87171";
    status.textContent = "Enter your email address first.";
    return;
  }
  status.style.color = "#5eead4";
  status.textContent = "Sending access request...";
  try {
    const apiBase = ENV_URLS[state.env].api;
    const resp = await fetch(`${apiBase}/api/v1/extension/request-access`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, target }),
    });
    const data = await resp.json();
    if (resp.ok) {
      state.requestPending = true;
      state.userEmail = email;
      await chrome.storage.local.set({ userEmail: email, approved: false });
      status.style.color = "#5eead4";
      status.textContent = data.message || "Request sent! Waiting for Team Admin approval.";
      el("requestAccessBtn").textContent = "Request Sent ✓";
    } else {
      status.style.color = "#f87171";
      status.textContent = data.detail || "Could not send request.";
    }
  } catch (err) {
    status.style.color = "#f87171";
    status.textContent = `Request failed: ${err.message}`;
  }
}

async function logoutUser() {
  endVoiceCall();
  stopPlayback();
  state.userEmail = "";
  state.workspaceName = "";
  state.approved = false;
  state.requestPending = false;
  state.token = "";
  state.history = [];
  state.callSeconds = 0;
  await chrome.storage.local.remove(["userEmail", "workspaceName", "approved", "token", "authFlow", "authUpdatedAt"]);
  if (el("settingsPanel")) el("settingsPanel").classList.add("hidden");
  if (el("authEmailInput")) el("authEmailInput").value = "";
  if (el("requestTargetInput")) el("requestTargetInput").value = "";
  if (el("authStatus")) el("authStatus").textContent = "";
  if (el("requestAccessBox")) el("requestAccessBox").classList.add("hidden");
  if (el("callTimer")) el("callTimer").textContent = "00:00";
  if (el("callCitations")) {
    el("callCitations").innerHTML = "";
    el("callCitations").classList.add("hidden");
  }
  if (el("historyList")) el("historyList").innerHTML = "";
  if (el("chatArea")) {
    el("chatArea").innerHTML = `<div class="empty-state">Ask your Microsoft Teams, Slack, Jira, Notion, or GitHub knowledge in <strong>English or Hinglish</strong>.</div>`;
  }
  setMode("voice");
  updateAuthUI();
}

function setMode(mode) {
  state.mode = mode;
  const isVoice = mode === "voice";
  const isHistory = mode === "history";
  el("callOverlay").classList.toggle("hidden", !isVoice);
  el("chatArea").classList.toggle("hidden", isVoice || isHistory);
  el("textComposerRow").classList.toggle("hidden", isVoice || isHistory);
  if (el("historyPanel")) {
    el("historyPanel").classList.toggle("hidden", !isHistory);
    el("historyPanel").style.display = isHistory ? "flex" : "none";
  }
  el("toggleTextModeBtn").textContent = isVoice ? "Switch to Text" : "Switch to Voice";
  if (!isVoice) {
    endVoiceCall();
    if (mode === "text") el("queryInput").focus();
  }
}

async function loadMyHistory() {
  const list = el("historyList");
  if (!list) return;
  if (!state.approved || !state.userEmail) {
    list.innerHTML = `<div style="color:#64748b;padding:10px;">Sign in to view your conversation history.</div>`;
    return;
  }
  list.innerHTML = `<div style="color:#64748b;padding:8px;">Loading history...</div>`;
  try {
    const apiBase = ENV_URLS[state.env].api;
    const url = `${apiBase}/api/v1/history/mine?tenant_id=${encodeURIComponent(state.tenantId)}&user_id=${encodeURIComponent(state.userEmail)}`;
    const res = await fetch(url);
    const data = await res.json();
    const sessions = data.sessions || [];
    if (!sessions.length) {
      list.innerHTML = `<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;color:#475569;">No saved conversations yet. Start a Voice or Text chat and it will appear here by date!</div>`;
      return;
    }
    list.innerHTML = "";
    for (const sess of sessions) {
      const group = document.createElement("div");
      group.style.cssText = "background:#ffffff;border:1.5px solid #cbd5e1;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;";
      const hdr = document.createElement("div");
      hdr.style.cssText = "display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:11px;color:#048F7D;border-bottom:1px solid #e2e8f0;padding-bottom:5px;";
      hdr.textContent = `${sess.date} • ${sess.count} ${sess.count === 1 ? "chat" : "chats"}`;
      group.appendChild(hdr);

      for (const turn of sess.turns || []) {
        const card = document.createElement("div");
        card.style.cssText = "padding:6px 8px;border-radius:8px;background:#f0fdf9;border:1px solid #a7f3d0;display:flex;flex-direction:column;gap:4px;";
        const meta = document.createElement("div");
        meta.style.cssText = "font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;";
        const t = turn.created_at ? turn.created_at.slice(11, 16) : "";
        meta.textContent = `${turn.mode || "voice"} • ${t}`;
        const qEl = document.createElement("div");
        qEl.style.cssText = "font-weight:700;color:#0A0A0A;font-size:11.5px;";
        qEl.textContent = `Q: ${turn.query}`;
        const aEl = document.createElement("div");
        aEl.style.cssText = "color:#334155;font-size:11px;line-height:1.4;";
        aEl.textContent = `A: ${turn.answer}`;
        card.appendChild(meta);
        card.appendChild(qEl);
        card.appendChild(aEl);
        group.appendChild(card);
      }
      list.appendChild(group);
    }
  } catch (err) {
    list.innerHTML = `<div style="color:#dc2626;padding:8px;">Could not load history: ${err.message}</div>`;
  }
}

async function loadSettings() {
  const saved = await chrome.storage.local.get(["env", "tenantId", "role", "token", "userEmail", "workspaceName", "approved"]);
  if (saved.env && ENV_URLS[saved.env]) state.env = saved.env;
  if (saved.tenantId) state.tenantId = saved.tenantId;
  if (saved.role) state.role = saved.role;
  if (saved.token) state.token = saved.token;
  if (saved.userEmail) state.userEmail = saved.userEmail;
  if (saved.workspaceName) state.workspaceName = saved.workspaceName;
  // Require real Clerk token to stay signed in
  state.approved = Boolean(saved.approved && saved.token);

  el("envSelect").value = state.env;
  el("roleSelect").value = state.role === "member" ? "member" : "admin";
  if (state.userEmail && el("authEmailInput")) {
    el("authEmailInput").value = state.userEmail;
  }
  updateAuthUI();
  if (state.token && !state.approved) {
    verifyUserAccess(true);
  }
}

async function saveSettings() {
  state.env = el("envSelect").value;
  state.role = el("roleSelect").value;
  await chrome.storage.local.set({ env: state.env, role: state.role });
  el("settingsStatus").textContent = `Saved (${state.env}, ${state.role}).`;
}

async function refreshPageContext() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;
    const ctx = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTEXT" });
    if (ctx) {
      state.pageContext = ctx;
      const ids = (ctx.identifiers || []).slice(0, 2).join(", ");
      const badge = el("contextBadge");
      if (badge) badge.textContent = ids ? `${ctx.platform} • ${ids}` : `${ctx.platform} tab`;
      return;
    }
  } catch (_) {}
  state.pageContext = null;
  const badge = el("contextBadge");
  if (badge) badge.textContent = "Workspace Mode";
}

function setVoiceStatus(msg, isError = false) {
  const s = el("voiceStatus");
  if (!s) return;
  if (!msg) {
    s.classList.add("hidden");
    s.textContent = "";
    return;
  }
  s.classList.remove("hidden");
  s.style.color = isError ? "#dc2626" : "#048f7d";
  s.textContent = msg;
}

function setOrbState(pill, label, sub, active = false) {
  el("callStatusPill").textContent = `● ${pill}`;
  el("callStatusPill").classList.toggle("active", active);
  el("orbRing").classList.toggle("active", active);
  el("orbBars").classList.toggle("active", active);
  el("orbLabel").textContent = `COGNITRAG • ${label}`;
  el("orbSub").innerHTML = sub;
}

function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function stopPlayback() {
  if (state.currentAudio) {
    state.currentAudio.pause();
    state.currentAudio = null;
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

async function speakText(text, lang = "en", forcePlay = false) {
  if (!text) return;
  stopPlayback();
  try {
    const apiBase = ENV_URLS[state.env].api;
    const resp = await fetch(`${apiBase}/api/v1/voice/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language: lang }),
    });
    if (resp.ok) {
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      state.currentAudio = audio;
      await new Promise((resolve) => {
        audio.onended = () => { URL.revokeObjectURL(url); resolve(); };
        audio.onerror = () => { URL.revokeObjectURL(url); resolve(); };
        audio.play().catch(() => resolve());
      });
      return;
    }
  } catch (_) {}

  try {
    if (!window.speechSynthesis) return;
    await new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05;
      u.onend = resolve;
      u.onerror = resolve;
      window.speechSynthesis.speak(u);
    });
  } catch (_) {}
}

function appendMessage(role, text) {
  const empty = el("chatArea").querySelector(".empty-state");
  if (empty) empty.remove();
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  el("chatArea").appendChild(div);
  el("chatArea").scrollTop = el("chatArea").scrollHeight;
  return div;
}

function renderCitations(container, citations) {
  if (!citations || !citations.length) return;
  const list = document.createElement("div");
  list.className = "cite-list";
  for (const c of citations) {
    const card = document.createElement("div");
    card.className = "cite";
    const meta = document.createElement("div");
    meta.className = "cite-meta";
    meta.textContent = `${(c.source_type || "source").toUpperCase()} • ${c.author || "Verified"}`;
    card.appendChild(meta);
    if (c.raw_ref_url) {
      const a = document.createElement("a");
      a.href = c.raw_ref_url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = (c.snippet || "Open source").slice(0, 110);
      card.appendChild(a);
    } else {
      const p = document.createElement("div");
      p.textContent = (c.snippet || "").slice(0, 120);
      card.appendChild(p);
    }
    list.appendChild(card);
  }
  container.appendChild(list);
}

function showCallCitations(citations) {
  const box = el("callCitations");
  box.innerHTML = "";
  if (!citations || !citations.length) {
    box.classList.add("hidden");
    return;
  }
  for (const c of citations.slice(0, 3)) {
    const d = document.createElement("div");
    d.className = "call-cite";
    const src = (c.source_type || "SOURCE").toUpperCase();
    const snip = (c.snippet || "").slice(0, 95);
    d.innerHTML = c.raw_ref_url
      ? `<strong>${src}</strong> • <a href="${c.raw_ref_url}" target="_blank" rel="noopener noreferrer">${snip}</a>`
      : `<strong>${src}</strong> • ${snip}`;
    box.appendChild(d);
  }
  box.classList.remove("hidden");
}

async function askQuery(rawQuery, fromCall = false) {
  const q = (rawQuery || "").trim();
  if (!q) return;

  if (state.activeAbort) state.activeAbort.abort();
  stopPlayback();

  let enriched = q;
  if (state.pageContext?.identifiers?.length) {
    const idStr = state.pageContext.identifiers[0];
    if (!q.toLowerCase().includes(idStr.toLowerCase())) {
      enriched = `${q} (${idStr})`;
    }
  }

  appendMessage("user", q);
  el("queryInput").value = "";
  const botMsg = appendMessage("bot", "");
  const textSpan = document.createElement("div");
  botMsg.appendChild(textSpan);

  if (fromCall) setOrbState("Listening", "LISTENING", "Listening...", true);

  const apiBase = ENV_URLS[state.env].api;
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  state.activeAbort = new AbortController();
  let answerBuf = "";
  let citations = [];
  let metrics = {};
  let detectedLang = "en";
  let ttsPromise = null;
  let startedFirstSentenceTts = false;

  try {
    const res = await fetch(`${apiBase}/api/v1/voice/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        tenant_id: state.tenantId,
        user_id: state.userEmail || "chrome_extension_user",
        message: enriched,
        user_permissions: state.role === "admin" || state.role === "owner" ? ["public", "admin"] : ["public"],
        chat_history: state.history.slice(-4),
        mode: fromCall ? "voice" : "text",
      }),
      signal: state.activeAbort.signal,
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const block of parts) {
        if (!block.startsWith("data: ")) continue;
        const evt = JSON.parse(block.slice(6));
        if (evt.event === "meta" && evt.language) {
          detectedLang = evt.language;
        } else if (evt.event === "token") {
          answerBuf += evt.token;
          textSpan.textContent = answerBuf;
          el("chatArea").scrollTop = el("chatArea").scrollHeight;
        } else if (evt.event === "first_sentence" && fromCall && !startedFirstSentenceTts && evt.text) {
          // Saanjh-style streaming TTS: start speaking sentence 1 immediately in the MATCHING language!
          startedFirstSentenceTts = true;
          setOrbState("Speaking", "SPEAKING", "Speaking answer...", true);
          ttsPromise = speakText(evt.text, detectedLang, true);
        } else if (evt.event === "done") {
          answerBuf = answerBuf || evt.answer || "";
          textSpan.textContent = answerBuf;
          citations = evt.citations || [];
          metrics = evt.metrics || {};
        }
      }
    }

    state.history = [
      ...state.history.slice(-4),
      { role: "user", content: q },
      { role: "assistant", content: answerBuf },
    ];

    // Wait for first-sentence TTS if already started; otherwise speak full reply now
    if (fromCall) {
      if (ttsPromise) {
        await ttsPromise;
      } else if (answerBuf) {
        setOrbState("Speaking", "SPEAKING", "Speaking answer...", true);
        await speakText(answerBuf, detectedLang, true);
      }
      showCallCitations(citations);
    } else if (answerBuf) {
      await speakText(answerBuf, detectedLang, false);
    }

    const replay = document.createElement("button");
    replay.className = "speak-replay";
    replay.type = "button";
    replay.textContent = "🔊 Play voice";
    replay.addEventListener("click", () => speakText(answerBuf, detectedLang, true));
    botMsg.appendChild(replay);
    renderCitations(botMsg, citations);
  } catch (err) {
    if (err.name !== "AbortError") textSpan.textContent = `Connection error: ${err.message}`;
  }
}

// Hands-Free Automatic Silence Detection (VAD) Loop — NO Double Tapping!
function listenHandsFreeTurn() {
  if (!state.inCall || !state.callStream) return;
  setOrbState("Listening", "LISTENING", "Speak naturally in English or Hinglish...", true);

  const chunks = [];
  const mr = new MediaRecorder(state.callStream, { mimeType: "audio/webm" });
  state.callRecorder = mr;

  const ctx = new AudioContext();
  state.callAudioCtx = ctx;
  const src = ctx.createMediaStreamSource(state.callStream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  src.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);

  let heardSpeech = false;
  let silenceStart = null;
  const THRESHOLD = 14;
  const SILENCE_MS = 1200; // Auto-send 1.2s after you stop speaking!

  const tick = () => {
    if (!state.inCall || mr.state !== "recording") return;
    analyser.getByteTimeDomainData(data);
    let maxDev = 0;
    for (let i = 0; i < data.length; i++) {
      const dev = Math.abs(data[i] - 128);
      if (dev > maxDev) maxDev = dev;
    }
    if (maxDev > THRESHOLD) {
      heardSpeech = true;
      silenceStart = null;
    } else if (heardSpeech) {
      if (!silenceStart) silenceStart = Date.now();
      else if (Date.now() - silenceStart > SILENCE_MS) {
        mr.stop();
        return;
      }
    }
    state.vadFrameId = requestAnimationFrame(tick);
  };

  mr.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  mr.onstop = async () => {
    if (state.vadFrameId) cancelAnimationFrame(state.vadFrameId);
    try {
      if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    } catch (_) {}
    if (!state.inCall) return;

    const blob = new Blob(chunks, { type: "audio/webm" });
    if (!blob.size || !heardSpeech) {
      listenHandsFreeTurn();
      return;
    }

    setOrbState("Listening", "LISTENING", "Listening...", true);
    const fd = new FormData();
    fd.append("file", blob, "turn.webm");
    try {
      const resp = await fetch(`${ENV_URLS[state.env].api}/api/v1/voice/stt`, { method: "POST", body: fd });
      const resData = await resp.json();
      if (resData.transcript && state.inCall) {
        await askQuery(resData.transcript, true);
      }
    } catch (_) {}

    // Automatically return to Listening for next turn!
    if (state.inCall) listenHandsFreeTurn();
  };

  mr.start();
  state.vadFrameId = requestAnimationFrame(tick);
}

// Phase 1 Real-Time Streaming STT (16kHz PCM -> FastAPI WebSocket -> Deepgram Nova-3 live)
// Automatically falls back to REST MediaRecorder if the WebSocket cannot connect.
function _floatTo16BitPCM(float32Array) {
  const buf = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32Array.length; i++) {
    let s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

function listenStreamingTurn() {
  if (!state.inCall || !state.callStream) return;
  setOrbState("Listening", "LISTENING", "Listening...", true);

  const apiBase = ENV_URLS[state.env].api;
  const wsUrl = apiBase.replace(/^http/, "ws") + "/api/v1/voice/stt/ws";
  let ws;
  let ctx;
  let proc;
  let src;
  let handled = false;
  let paused = false;

  const cleanup = () => {
    try { if (proc) proc.disconnect(); } catch (_) {}
    try { if (src) src.disconnect(); } catch (_) {}
    try {
      if (ctx && ctx.state !== "closed") {
        ctx.close().catch(() => {});
      }
    } catch (_) {}
    ctx = null;
    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "close" }));
        ws.close();
      }
    } catch (_) {}
    state.sttWs = null;
  };

  state.sttWsCleanup = cleanup;

  try {
    ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    state.sttWs = ws;
  } catch (_) {
    listenHandsFreeTurn();
    return;
  }

  ws.onopen = async () => {
    if (!state.inCall || !state.callStream) {
      cleanup();
      return;
    }
    try {
      ctx = new AudioContext({ sampleRate: 16000 });
      state.callAudioCtx = ctx;
      await ctx.audioWorklet.addModule(chrome.runtime.getURL("pcm-processor.js"));
      if (!state.inCall || !state.callStream || !ws || ws.readyState !== WebSocket.OPEN) {
        cleanup();
        return;
      }
      src = ctx.createMediaStreamSource(state.callStream);
      proc = new AudioWorkletNode(ctx, "pcm-processor");
      proc.port.onmessage = (e) => {
        if (!state.inCall || !ws || ws.readyState !== WebSocket.OPEN) return;
        const input = e.data;
        // Saanjh-style barge-in: if user speaks clearly while AI is speaking, interrupt immediately!
        if (paused) {
          let peak = 0;
          for (let i = 0; i < input.length; i += 16) {
            const v = Math.abs(input[i]);
            if (v > peak) peak = v;
          }
          if (peak > 0.14 && state.currentAudio) {
            stopPlayback();
            paused = false;
            setOrbState("Listening", "LISTENING", "Listening...", true);
            ws.send(_floatTo16BitPCM(input));
          }
          return;
        }
        ws.send(_floatTo16BitPCM(input));
      };
      src.connect(proc);
      proc.connect(ctx.destination);
    } catch (_) {
      cleanup();
      listenHandsFreeTurn();
    }
  };

  ws.onmessage = async (event) => {
    if (!state.inCall) return;
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === "final" && msg.transcript && !paused) {
        handled = true;
        paused = true;
        await askQuery(msg.transcript, true);
        paused = false;
        if (state.inCall) {
          setOrbState("Listening", "LISTENING", "Listening...", true);
        }
      } else if (msg.type === "error" && !handled) {
        cleanup();
        if (state.inCall) listenHandsFreeTurn();
      }
    } catch (_) {}
  };

  ws.onerror = () => {
    if (!handled) {
      cleanup();
      if (state.inCall) listenHandsFreeTurn();
    }
  };

  ws.onclose = () => {
    if (state.inCall && !handled && state.sttWs === ws) {
      listenStreamingTurn();
    }
  };
}

async function startVoiceCall() {
  if (!requireAuthOrPrompt()) return;
  el("callOverlay").classList.remove("hidden");
  el("callCitations").classList.add("hidden");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.callStream = stream;
    state.inCall = true;
    state.callSeconds = 0;
    el("callTimer").textContent = "00:00";
    el("startCallBtn").classList.add("hidden");
    el("endCallBtn").classList.remove("hidden");
    state.callTimerId = setInterval(() => {
      state.callSeconds += 1;
      el("callTimer").textContent = formatTimer(state.callSeconds);
    }, 1000);
    listenStreamingTurn();
  } catch (err) {
    if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
      chrome.tabs.create({ url: chrome.runtime.getURL("mic-permission.html") });
      setOrbState("Permission", "ALLOW MIC", "Click Allow in the new tab, then tap Start Voice Call.", false);
    } else {
      setOrbState("Error", "MIC ERROR", err.message || "Could not open mic", false);
    }
  }
}

function endVoiceCall() {
  state.inCall = false;
  if (state.sttWsCleanup) {
    try { state.sttWsCleanup(); } catch (_) {}
    state.sttWsCleanup = null;
  }
  if (state.vadFrameId) cancelAnimationFrame(state.vadFrameId);
  if (state.callTimerId) clearInterval(state.callTimerId);
  if (state.callRecorder && state.callRecorder.state === "recording") state.callRecorder.stop();
  if (state.callStream) {
    state.callStream.getTracks().forEach((t) => t.stop());
    state.callStream = null;
  }
  stopPlayback();
  el("startCallBtn").classList.remove("hidden");
  el("endCallBtn").classList.add("hidden");
  setOrbState("Voice ready", "STANDING BY", "Tap <strong>Start Voice</strong> for a hands-free Hinglish conversation.", false);
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadSettings();
  await refreshPageContext();
  setMode("voice");

  // Listen for verified Clerk JWT handed off by content.js from /extension-auth
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.authUpdatedAt && changes.token?.newValue) {
      state.token = changes.token.newValue;
      if (changes.userEmail?.newValue) state.userEmail = changes.userEmail.newValue;
      if (changes.authFlow?.newValue) state.authFlow = changes.authFlow.newValue;
      verifyUserAccess(false);
    }
  });

  el("settingsToggle").addEventListener("click", () => el("settingsPanel").classList.toggle("hidden"));
  el("headerAuthBtn").addEventListener("click", () => {
    if (state.approved && state.userEmail) {
      el("settingsPanel").classList.toggle("hidden");
    } else {
      el("authGate").classList.toggle("hidden");
      if (!el("authGate").classList.contains("hidden")) {
        showAuthStep("plan");
        el("authStatus").textContent = "";
      }
    }
  });
  el("chooseSoloBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    setAuthFormMode("solo", "login");
  });
  el("chooseTeamsBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    showAuthStep("team_role");
  });
  el("backToPlanBtn").addEventListener("click", () => showAuthStep("plan"));
  el("chooseTeamAdminBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    setAuthFormMode("team_admin", "login");
  });
  el("chooseTeamMemberBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    setAuthFormMode("team_member", "signup");
  });
  el("backFromFormBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    if (state.authFlow === "solo") showAuthStep("plan");
    else showAuthStep("team_role");
  });
  el("tabSignupBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    setAuthFormMode("team_member", "signup");
  });
  el("tabLoginBtn").addEventListener("click", () => {
    el("authStatus").textContent = "";
    setAuthFormMode("team_member", "login");
  });
  el("verifyAccessBtn").addEventListener("click", handleAuthSubmit);
  el("recheckAccessBtn").addEventListener("click", () => verifyUserAccess(false));
  el("requestAccessBtn").addEventListener("click", submitAccessRequest);
  el("authEmailInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleAuthSubmit();
  });
  el("logoutBtn").addEventListener("click", logoutUser);

  el("toggleTextModeBtn").addEventListener("click", () => {
    setMode(state.mode === "voice" ? "text" : "voice");
  });
  el("openHistoryBtn").addEventListener("click", () => {
    if (!requireAuthOrPrompt()) return;
    setMode("history");
    loadMyHistory();
  });
  el("closeHistoryBtn").addEventListener("click", () => setMode("voice"));
  el("refreshHistoryBtn").addEventListener("click", loadMyHistory);

  el("startCallBtn").addEventListener("click", startVoiceCall);
  el("endCallBtn").addEventListener("click", endVoiceCall);
  el("saveSettingsBtn").addEventListener("click", saveSettings);
  el("openWebAuthBtn").addEventListener("click", () => chrome.tabs.create({ url: `${ENV_URLS[state.env].web}/sign-up` }));
  el("sendBtn").addEventListener("click", () => {
    if (!requireAuthOrPrompt()) return;
    askQuery(el("queryInput").value, false);
  });
  el("queryInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (!requireAuthOrPrompt()) return;
      askQuery(el("queryInput").value, false);
    }
  });
  el("micBtn").addEventListener("click", () => {
    if (!requireAuthOrPrompt()) return;
    setMode("voice");
    if (state.inCall) endVoiceCall();
    else startVoiceCall();
  });
});
