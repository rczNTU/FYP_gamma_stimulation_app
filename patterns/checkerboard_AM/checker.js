(() => {
  // =========================
  // Small helpers + UI hooks
  // =========================
  const $ = (id) => document.getElementById(id);
  const canvas = $("canvas");
  const ui = $("ui");
  const backBtn = $("back");
  const scaleInput = $("scale");
  const scaleVal = $("val");

  const HOTSPOT_SIZE = 40;

  window.addEventListener("click", (e) => {
    if (e.clientX < HOTSPOT_SIZE && e.clientY < HOTSPOT_SIZE) {
      ui?.classList.toggle("hidden");
    }
  });

  backBtn?.addEventListener("click", () => {
    window.location.href = "../../index.html";
  });

  const ctx = canvas?.getContext("2d", { alpha: false });
  if (!ctx) {
    alert("Canvas 2D not supported");
    return;
  }

  // =========================
  // Stimulus parameters
  // =========================
  const TARGET_HZ = 40;
  const CONTRAST = 0.08;
  const GAMMA_DISPLAY = 2.2; // set 1.0 to disable gamma compensation

  const MODE = "forceSquare"; // "forceSquare" | "forceSine" | "auto"

  // Debug
  const DEBUG = true;
  const DEBUG_FRAME_EVERY_N = 60;

  // =========================
  // State
  // =========================
  let dpr = Math.max(1, window.devicePixelRatio || 1);
  let checkerScaleCssPx = Number(scaleInput?.value ?? 8);
  if (scaleVal) scaleVal.textContent = checkerScaleCssPx.toFixed(1);

  let imgA = null; // ImageData for polarity A
  let imgB = null; // ImageData for polarity B
  let dirtyStimulus = true; // rebuild checkerboard if size/scale changes

  let useSquare = false;
  let firstFrame = true;
  let lastNowSec = 0;
  let prevFrameMs = null;
  let perfFrameCount = 0;

  // =========================
  // Resize handling
  // =========================
  function resizeCanvasToDPR() {
    dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      dirtyStimulus = true;
    }
  }

  window.addEventListener("resize", () => {
    resizeCanvasToDPR();
  });

  // =========================
  // Slider handling
  // =========================
  scaleInput?.addEventListener("input", () => {
    checkerScaleCssPx = Number(scaleInput.value);
    if (scaleVal) scaleVal.textContent = checkerScaleCssPx.toFixed(1);
    dirtyStimulus = true;
  });

  // =========================
  // Refresh-rate estimation
  // =========================
  function detectRefreshRate(samples = 120) {
    return new Promise((resolve) => {
      let last = performance.now();
      const deltas = [];

      function step(now) {
        deltas.push(now - last);
        last = now;

        if (deltas.length < samples) return requestAnimationFrame(step);

        const sorted = deltas.slice().sort((a, b) => a - b);
        const cut = Math.floor(sorted.length * 0.1);
        const trimmed = sorted.slice(cut, sorted.length - cut);

        const avg = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
        resolve(1000 / avg);
      }

      requestAnimationFrame(step);
    });
  }

  // =========================
  // Timing utilities
  // =========================
  function onFractionSquareWave(t0, t1, hz) {
    const L = t1 - t0;
    if (L <= 0) return 0.5;

    const P = 1 / hz;
    const half = P / 2;

    let phase = ((t0 % P) + P) % P;
    let remaining = L;
    let on = 0;

    while (remaining > 0) {
      const inA = phase < half;
      const nextBoundary = inA ? half : P;
      const seg = Math.min(remaining, nextBoundary - phase);

      if (inA) on += seg;

      remaining -= seg;
      phase += seg;
      if (phase >= P) phase -= P;
    }

    return on / L;
  }

  function sineMix(t, hz) {
    return (Math.sin(2 * Math.PI * hz * t) + 1) / 2;
  }

  // =========================
  // Stimulus building (two buffers)
  // =========================
  function makeGammaLUT(gammaDisplay) {
    if (!gammaDisplay || Math.abs(gammaDisplay - 1.0) < 1e-6) return null;

    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) {
      const lum = i / 255;
      const pix = Math.pow(lum, 1.0 / gammaDisplay);
      lut[i] = Math.max(0, Math.min(255, Math.round(pix * 255)));
    }
    return lut;
  }

  function buildCheckerImageData(polarityA) {
    const w = canvas.width;
    const h = canvas.height;
    const data = new Uint8ClampedArray(w * h * 4);

    const scalePx = Math.max(1, Math.floor(checkerScaleCssPx * dpr));
    const lut = makeGammaLUT(GAMMA_DISPLAY);

    // polarityA=true uses +contrast, polarityA=false uses -contrast
    const pol = polarityA ? 1 : -1;

    let k = 0;
    for (let y = 0; y < h; y++) {
      const iy = Math.floor(y / scalePx);
      for (let x = 0; x < w; x++) {
        const ix = Math.floor(x / scalePx);
        const sgn = ((ix + iy) & 1) === 0 ? 1 : -1;

        // Same luminance model as your shader:
        // lum = 0.5 + sgn * (pol * contrast)
        let lum = 0.5 + sgn * (pol * CONTRAST);
        if (lum < 0) lum = 0;
        if (lum > 1) lum = 1;

        let v = Math.round(lum * 255);
        if (lut) v = lut[v];

        data[k++] = v;
        data[k++] = v;
        data[k++] = v;
        data[k++] = 255;
      }
    }

    return new ImageData(data, w, h);
  }

  function ensureStimulusUpToDate() {
    if (!dirtyStimulus) return;
    imgA = buildCheckerImageData(true);
    imgB = buildCheckerImageData(false);
    dirtyStimulus = false;
  }

  // =========================
  // Main render loop
  // =========================
  function draw(nowMs) {
    // dt logging
    let frameDt = null;
    if (prevFrameMs !== null) frameDt = nowMs - prevFrameMs;
    prevFrameMs = nowMs;

    resizeCanvasToDPR();
    ensureStimulusUpToDate();

    const nowSec = nowMs / 1000;

    if (firstFrame) {
      firstFrame = false;
      lastNowSec = nowSec;
      requestAnimationFrame(draw);
      return;
    }

    const t0 = lastNowSec;
    const t1 = nowSec;
    lastNowSec = nowSec;

    // Compute 0..1 "mix" value from square-interpolation OR sine fallback
    const mix = useSquare
      ? onFractionSquareWave(t0, t1, TARGET_HZ)
      : sineMix(nowSec, TARGET_HZ);

    // ✅ The key fix: binary polarity per frame (no averaging)
    const polarityA = mix > 0.5;
    ctx.putImageData(polarityA ? imgA : imgB, 0, 0);

    if (DEBUG && frameDt !== null && DEBUG_FRAME_EVERY_N > 0 && perfFrameCount % DEBUG_FRAME_EVERY_N === 0) {
      console.log(`dt=${frameDt.toFixed(2)} ms | polarity=${polarityA ? "A" : "B"} | mix=${mix.toFixed(3)}`);
    }
    perfFrameCount++;

    requestAnimationFrame(draw);
  }

  // =========================
  // Boot: pick timing mode based on refresh estimate
  // =========================
  detectRefreshRate(120)
    .then((hz) => {
      const is60ish = Math.abs(hz - 60) <= 2;
      useSquare = (MODE === "forceSquare") ? true : (MODE === "forceSine") ? false : is60ish;

      console.log("==== PATTERN 2 (Canvas2D) ====");
      console.log("Estimated refresh:", hz.toFixed(2), "Hz");
      console.log("Target:", TARGET_HZ, "Hz");
      console.log("Frames/cycle:", (hz / TARGET_HZ).toFixed(3));
      console.log("MODE:", MODE, "| useSquare:", useSquare);
      console.log("=============================");

      requestAnimationFrame(draw);
    })
    .catch((err) => {
      console.warn("Refresh detect failed, defaulting:", err);
      useSquare = (MODE === "forceSquare");
      requestAnimationFrame(draw);
    });
})();
