const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// Offscreen checker texture
const baseCanvas = document.createElement("canvas");
const baseCtx = baseCanvas.getContext("2d");

const freqSlider = document.getElementById("freq");
const freqVal = document.getElementById("freqVal");

const scaleInput = document.getElementById("scale");
const scaleVal = document.getElementById("val");

let CHECKER_SCALE = Number(scaleInput.value);
const CONTRAST = 0.08;

scaleInput.addEventListener("input", () => {
  CHECKER_SCALE = Number(scaleInput.value);
  scaleVal.textContent = CHECKER_SCALE.toFixed(1);
  buildCheckerTexture();
});

document.getElementById("back").addEventListener("click", () => {
  window.location.href = "../../index.html";
});

// ==============================
// Parameters
// ==============================

const WARMUP_CYCLES = 10;
const TARGET_CYCLES = 100;
const REFRESH_RATE = 60;

// ==============================
// State
// ==============================

let cycleFrames = [];
let cycleCount = 0;
let recording = false;
let lastCycleIndex = -1;
let frameIndex = 0;
let startTime = performance.now();
let frequency = Number(freqSlider.value);

// ==============================
// Helpers
// ==============================

function resetMeasurement() {
  cycleFrames.length = 0;
  cycleCount = 0;
  recording = false;
  lastCycleIndex = -1;
  frameIndex = 0;
  startTime = performance.now();
  console.log("Measurement reset");
}

function buildCheckerTexture() {
  baseCtx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);

  const light = 220;
  const dark  = 170;

  for (let y = 0; y < baseCanvas.height; y += CHECKER_SCALE) {
    for (let x = 0; x < baseCanvas.width; x += CHECKER_SCALE) {
      const ix = Math.floor(x / CHECKER_SCALE);
      const iy = Math.floor(y / CHECKER_SCALE);
      const v = (ix + iy) % 2 === 0 ? light : dark;

      baseCtx.fillStyle = `rgb(${v},${v},${v})`;
      baseCtx.fillRect(x, y, CHECKER_SCALE, CHECKER_SCALE);
    }
  }
}


function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  baseCanvas.width = canvas.width;
  baseCanvas.height = canvas.height;

  buildCheckerTexture();
}

window.addEventListener("resize", resize);
resize();

// ==============================
// Slider
// ==============================

freqVal.textContent = frequency.toFixed(1);

freqSlider.addEventListener("input", () => {
  frequency = Number(freqSlider.value);
  freqVal.textContent = frequency.toFixed(1);
});

freqSlider.addEventListener("change", resetMeasurement);

// Andersen–Müller frame-averaged brightness

function frameAveragedBrightness(n, f, R) {
  const t0 = n / R;
  const t1 = (n + 1) / R;
  const dt = 1 / R;

  const c0 = Math.cos(2 * Math.PI * f * t0);
  const c1 = Math.cos(2 * Math.PI * f * t1);

  const lum = 0.5 + (c0 - c1) / (4 * Math.PI * f * dt);
  return Math.min(1, Math.max(0, lum));
}

// Animation loop

let prevFrameMs = null;
let perfFrameCount = 0;
const LOG_EVERY_N = 60; // once per second


function animate() {
  const nowMs = performance.now();

  let frameDt = null;
  if (prevFrameMs !== null) {
    frameDt = nowMs - prevFrameMs;
  }
  prevFrameMs = nowMs;
  const t = (performance.now() - startTime) / 1000;
  const cycleIndex = Math.floor(t * frequency);

  const lum = frameAveragedBrightness(frameIndex, frequency, REFRESH_RATE);
  const v = Math.floor(lum * 255);
  const drawStart = performance.now();

  // background
  ctx.fillStyle = "grey";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // checker draw
  const amp = Math.abs(lum - 0.5) * 2;
  ctx.globalAlpha = amp * CONTRAST * 2;
  ctx.drawImage(baseCanvas, 0, 0);
  ctx.globalAlpha = 1;

  const drawEnd = performance.now();
  if (perfFrameCount % LOG_EVERY_N === 0) {
  console.log(
    `Canvas draw CPU time = ${(drawEnd - drawStart).toFixed(3)} ms`
  );
}



  if (cycleIndex !== lastCycleIndex) {
    cycleCount++;
    lastCycleIndex = cycleIndex;

    if (cycleCount === WARMUP_CYCLES) {
      recording = true;
      cycleFrames.length = 0;
      console.log("Recording started at cycle", cycleCount);
    }

    if (cycleCount === WARMUP_CYCLES + TARGET_CYCLES) {
      recording = false;
      console.log("Recording stopped at cycle", cycleCount);
      console.log("Recorded frames:", cycleFrames);
    }
  }

  if (recording) cycleFrames.push(v);
  perfFrameCount++;

  frameIndex++;
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
