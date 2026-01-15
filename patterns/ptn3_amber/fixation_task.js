const cross = document.getElementById("cross");

const MIN_GAP = 5000;        // ms between events
const MAX_TARGET_TIME = 2000; // ms before auto-miss
const BLOCK_DURATION = 30_000;

let targetActive = false;
let lastTargetTime = 0;
let blockStart = performance.now();

let hits = 0;
let misses = 0;
let missTimer = null;

function maybeTriggerTarget(now) {
  if (now - blockStart > BLOCK_DURATION) {
    console.log("Fixation task finished:", { hits, misses });
    return;
  }

  if (!targetActive && now - lastTargetTime > MIN_GAP) {
    if (Math.random() < 0.01) triggerTarget(now);
  }

  requestAnimationFrame(maybeTriggerTarget);
}

function triggerTarget(now) {
  targetActive = true;
  lastTargetTime = now;
  cross.classList.add("target");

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
  cross.classList.remove("target");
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
