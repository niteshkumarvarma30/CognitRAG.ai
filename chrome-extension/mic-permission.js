const statusEl = document.getElementById("status");
const btn = document.getElementById("allowBtn");

async function requestMic() {
  statusEl.style.color = "#048f7d";
  statusEl.textContent = "Requesting microphone access...";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    statusEl.textContent = "Microphone enabled! You can close this tab and use the Side Panel mic.";
    btn.style.display = "none";
    setTimeout(() => window.close(), 1800);
  } catch (err) {
    statusEl.style.color = "#dc2626";
    statusEl.textContent = `Blocked (${err.name}): Click the lock/site-settings icon in the address bar and set Microphone to Allow.`;
  }
}

btn.addEventListener("click", requestMic);
requestMic();
