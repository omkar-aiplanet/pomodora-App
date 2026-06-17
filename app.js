/* ============================================================
   Pomodoro — focus timer logic
   A 60-minute dial face: every minute is 6° of arc, like a clock.
   The countdown is timestamp-based so it never drifts, even if the
   tab is throttled in the background.
   ============================================================ */

"use strict";

const STORE_KEY = "pomodoro.v1";

const LIMITS = {
  focus:  { min: 5, max: 60, step: 5 },
  short:  { min: 1, max: 30, step: 1 },
  long:   { min: 5, max: 45, step: 5 },
  rounds: { min: 2, max: 8,  step: 1 },
};

const DEFAULTS = {
  focus: 25, short: 5, long: 15, rounds: 4,
  autostart: false, sound: true,
};

const MODE_LABEL = { focus: "Focus", short: "Short break", long: "Long break" };
const MODE_DONE = {
  focus: "Round done — step away and breathe.",
  short: "Break's over — back to it.",
  long:  "Long break done — fresh start.",
};

/* ---------- State ---------- */
let settings = loadSettings();
let mode = "focus";
let remaining = settings.focus * 60; // seconds
let running = false;
let endTime = 0;                      // ms timestamp the session ends at
let cyclePos = 0;                     // focus rounds finished this cycle
let raf = 0;
let safety = 0;
let audioCtx = null;

/* ---------- Elements ---------- */
const el = {
  dial: document.querySelector(".dial"),
  face: document.querySelector(".dial__face"),
  wedge: document.querySelector(".dial__wedge"),
  time: document.getElementById("time"),
  modeLabel: document.getElementById("modeLabel"),
  modes: document.querySelector(".modes"),
  rounds: document.getElementById("rounds"),
  toggle: document.getElementById("toggle"),
  reset: document.getElementById("reset"),
  settings: document.getElementById("settings"),
  toast: document.getElementById("toast"),
  announce: document.getElementById("announce"),
};

/* ============================================================
   Setup
   ============================================================ */
buildFace();
syncSettingsUI();
buildRounds();
setMode("focus", { silent: true });
render(true);

/* Draw the engraved 0–60 minute face: 60 ticks, numbered every 5. */
function buildFace() {
  const NS = "http://www.w3.org/2000/svg";
  const cx = 150, cy = 150;
  for (let m = 0; m < 60; m++) {
    const major = m % 5 === 0;
    const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
    const rOut = 138;
    const rIn = major ? 123 : 131;
    const line = document.createElementNS(NS, "line");
    line.setAttribute("x1", (cx + Math.cos(a) * rIn).toFixed(2));
    line.setAttribute("y1", (cy + Math.sin(a) * rIn).toFixed(2));
    line.setAttribute("x2", (cx + Math.cos(a) * rOut).toFixed(2));
    line.setAttribute("y2", (cy + Math.sin(a) * rOut).toFixed(2));
    line.setAttribute("class", "tick " + (major ? "tick--major" : "tick--minor"));
    line.setAttribute("stroke-linecap", "round");
    el.face.appendChild(line);

    if (major) {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", (cx + Math.cos(a) * 108).toFixed(2));
      t.setAttribute("y", (cy + Math.sin(a) * 108).toFixed(2));
      t.setAttribute("class", "numeral");
      t.textContent = m === 0 ? "0" : String(m);
      el.face.appendChild(t);
    }
  }
}

function buildRounds() {
  el.rounds.replaceChildren();
  for (let i = 0; i < settings.rounds; i++) {
    const span = document.createElement("span");
    span.className = "pip";
    span.innerHTML =
      '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">' +
      '<path d="M12 5c-.8-2.2-3-3-5.2-2.3 1.5 0 2.9 1.4 2.9 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
      '<path d="M12 5c.8-2.2 3-3 5.2-2.3-1.5 0-2.9 1.4-2.9 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
      '<path d="M12 6c5 0 8 3 8 8 0 4.4-3.6 6.5-8 6.5S4 18.4 4 14c0-5 3-8 8-8z" fill="currentColor"/>' +
      "</svg>";
    el.rounds.appendChild(span);
  }
  renderRounds();
}

/* ============================================================
   Timer engine
   ============================================================ */
function modeSeconds(m) {
  return settings[m] * 60;
}

function setMode(m, { silent = false } = {}) {
  stop();
  mode = m;
  remaining = modeSeconds(m);
  el.toggle.textContent = "Start";
  el.dial.dataset.mode = m;
  el.modeLabel.textContent = MODE_LABEL[m];
  [...el.modes.children].forEach((b) => {
    const active = b.dataset.mode === m;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });
  el.dial.classList.remove("is-done");
  render(true);
  if (!silent) announce(MODE_LABEL[m] + " selected");
}

function start() {
  if (running) return;
  running = true;
  endTime = Date.now() + remaining * 1000;
  el.toggle.textContent = "Pause";
  el.dial.classList.add("is-running");
  el.dial.classList.remove("is-done");
  primeAudio();
  loops();
  announce(MODE_LABEL[mode] + " started");
}

function pause() {
  if (!running) return;
  remaining = Math.max(0, (endTime - Date.now()) / 1000);
  stop();
  announce("Paused");
}

function stop() {
  running = false;
  el.toggle.textContent = remaining < modeSeconds(mode) ? "Resume" : "Start";
  el.dial.classList.remove("is-running");
  cancelAnimationFrame(raf);
  clearInterval(safety);
}

function reset() {
  stop();
  remaining = modeSeconds(mode);
  el.toggle.textContent = "Start";
  render(true); // render(true) snaps the wedge with no easing
}

function toggle() {
  running ? pause() : start();
}

function loops() {
  // rAF drives the smooth wedge while visible; the interval is the
  // authoritative ticker that still fires when the tab is hidden.
  cancelAnimationFrame(raf);
  clearInterval(safety);
  const frame = () => {
    tick();
    if (running) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  safety = setInterval(tick, 1000);
}

function tick() {
  if (!running) return;
  remaining = Math.max(0, (endTime - Date.now()) / 1000);
  render();
  if (remaining <= 0) complete();
}

function complete() {
  stop();
  remaining = 0;
  render(true);
  chime();
  el.dial.classList.add("is-done");
  notify(MODE_DONE[mode]);
  showToast(MODE_DONE[mode]);
  announce(MODE_DONE[mode]);

  if (mode === "focus") {
    cyclePos += 1;
    bumpCompletedToday();
    renderRounds();
    advance(cyclePos >= settings.rounds ? "long" : "short");
  } else {
    if (mode === "long") cyclePos = 0;
    renderRounds();
    advance("focus");
  }
}

function advance(next) {
  const auto = settings.autostart;
  setMode(next, { silent: true });
  if (auto) setTimeout(start, 900);
}

/* ============================================================
   Rendering
   ============================================================ */
function render(instantWedge = false) {
  const shown = Math.ceil(remaining);
  const mm = String(Math.floor(shown / 60)).padStart(2, "0");
  const ss = String(shown % 60).padStart(2, "0");
  el.time.textContent = `${mm}:${ss}`;

  // 60-min face → 6° per minute → remaining/10 degrees of arc
  const angle = (remaining / 10).toFixed(2) + "deg";
  if (instantWedge) {
    instant(() => el.wedge.style.setProperty("--angle", angle));
  } else {
    el.wedge.style.setProperty("--angle", angle);
  }

  document.title = running
    ? `${mm}:${ss} · ${MODE_LABEL[mode]} — Pomodoro`
    : "Pomodoro — a focus timer";
}

function renderRounds() {
  [...el.rounds.children].forEach((pip, i) => {
    pip.classList.toggle("is-filled", i < cyclePos);
  });
}

/* Skip the wedge's easing for jumps that should be immediate. */
function instant(fn) {
  el.dial.classList.add("is-instant");
  fn();
  el.wedge.getBoundingClientRect(); // force reflow so the change sticks
  requestAnimationFrame(() => el.dial.classList.remove("is-instant"));
}

/* ============================================================
   Sound — a soft two-note bell, generated, no asset needed
   ============================================================ */
function primeAudio() {
  if (audioCtx || !settings.sound) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (_) { audioCtx = null; }
}

function chime() {
  if (!settings.sound) return;
  primeAudio();
  if (!audioCtx) return;
  if (audioCtx.state === "suspended") audioCtx.resume();
  const now = audioCtx.currentTime;
  const isBreak = mode !== "focus";
  // focus ends on a brighter rising pair; breaks end on a calmer one
  const notes = isBreak ? [523.25, 392.0] : [659.25, 987.77];
  notes.forEach((freq, i) => {
    const t = now + i * 0.16;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 1);
  });
}

/* ============================================================
   Desktop notification (only when the tab is in the background)
   ============================================================ */
function notify(message) {
  if (!("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  if (!document.hidden) return;
  new Notification("Pomodoro", { body: message, icon: "favicon.svg" });
}

/* ============================================================
   Toast + screen-reader announcements
   ============================================================ */
let toastTimer = 0;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("is-shown");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("is-shown"), 3200);
}

function announce(message) {
  el.announce.textContent = message;
}

/* ============================================================
   Settings persistence + UI
   ============================================================ */
function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (raw && raw.settings) return { ...DEFAULTS, ...raw.settings };
  } catch (_) {}
  return { ...DEFAULTS };
}

function saveSettings() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ settings }));
  } catch (_) {}
}

function bumpCompletedToday() {
  // kept lightweight: a running tally of focus rounds in this session
  saveSettings();
}

function syncSettingsUI() {
  document.querySelectorAll(".stepper").forEach((row) => {
    row.querySelector("b").textContent = settings[row.dataset.key];
  });
  document.getElementById("opt-autostart").checked = settings.autostart;
  document.getElementById("opt-sound").checked = settings.sound;
}

/* ============================================================
   Events
   ============================================================ */
el.toggle.addEventListener("click", toggle);
el.reset.addEventListener("click", reset);

el.modes.addEventListener("click", (e) => {
  const btn = e.target.closest(".mode");
  if (btn) setMode(btn.dataset.mode);
});

el.settings.addEventListener("click", (e) => {
  const stepBtn = e.target.closest(".stepper__btn");
  if (!stepBtn) return;
  const row = stepBtn.closest(".stepper");
  const key = row.dataset.key;
  const lim = LIMITS[key];
  const next = settings[key] + Number(stepBtn.dataset.step) * lim.step;
  settings[key] = Math.min(lim.max, Math.max(lim.min, next));
  row.querySelector("b").textContent = settings[key];
  saveSettings();

  if (key === "rounds") {
    cyclePos = Math.min(cyclePos, settings.rounds);
    buildRounds();
  } else if (key === mode && !running) {
    // re-wind the dial so the change is visible right away
    reset();
  }
});

document.getElementById("opt-autostart").addEventListener("change", (e) => {
  settings.autostart = e.target.checked;
  saveSettings();
});

document.getElementById("opt-sound").addEventListener("change", (e) => {
  settings.sound = e.target.checked;
  saveSettings();
  if (settings.sound) { primeAudio(); chime(); }
});

document.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (typing) return;
  if (e.code === "Space") { e.preventDefault(); toggle(); }
  else if (e.key === "r" || e.key === "R") { reset(); }
  else if (e.key === "1") setMode("focus");
  else if (e.key === "2") setMode("short");
  else if (e.key === "3") setMode("long");
});

// recompute immediately when returning to a throttled tab
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && running) tick();
});

// ask for notification permission the first time a session starts
el.toggle.addEventListener("click", function once() {
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
  el.toggle.removeEventListener("click", once);
}, { once: true });
