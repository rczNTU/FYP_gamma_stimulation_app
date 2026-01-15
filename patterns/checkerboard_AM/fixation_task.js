// ============================
// Fixation task — infinite, size change only
// ============================

const MIN_GAP = 5000;
const MAX_TARGET_TIME = 8000; // ms: auto-miss after 2s

const BASE_SCALE = 1.0;
const TARGET_SCALE = 1.6;

const cross = document.getElementById("cross");

let targetActive = false;
let lastTargetTime = 0;

let hits = 0, misses = 0;
let missTimer = null;

function maybeTriggerTarget(now) {
  if (!targetActive && now - lastTargetTime > MIN_GAP) {
    if (Math.random() < 0.01) triggerTarget(now);
  }

  requestAnimationFrame(maybeTriggerTarget);
}

function triggerTarget(now) {
  targetActive = true;
  lastTargetTime = now;

  cross.style.transform = `translate(-50%, -50%) scale(${TARGET_SCALE})`;

  missTimer = setTimeout(() => {
    if (targetActive) {
      misses++;
      console.log("MISS");
      endTarget();
    }
  }, MAX_TARGET_TIME);
}

function endTarget() {
  targetActive = false;

  cross.style.transform = `translate(-50%, -50%) scale(${BASE_SCALE})`;

  if (missTimer) clearTimeout(missTimer);
  missTimer = null;
}

window.addEventListener("keydown", (e) => {
  if (e.code !== "Space") return;

  if (targetActive) {
    hits++;
    console.log("HIT");
    endTarget();
  } else {
    console.log("False alarm");
  }
});

requestAnimationFrame(maybeTriggerTarget);
