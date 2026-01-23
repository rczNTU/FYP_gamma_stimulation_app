// checker_webgl_clean.js
// Cleaned + verified structure:
// - single timing source (rAF nowMs)
// - waits for refresh detection before starting (auto-mode)
// - devicePixelRatio-safe sizing + checker scale in CSS px
// - optional debug logs (off by default)

(() => {
  // ==============================
  // Helpers
  // ==============================
  const $ = (id) => document.getElementById(id);

  // ==============================
  // UI toggle hotspot
  // ==============================
  const ui = $("ui");
  const HOTSPOT_SIZE = 40; // px in top-left corner

  window.addEventListener("click", (e) => {
    if (e.clientX < HOTSPOT_SIZE && e.clientY < HOTSPOT_SIZE) {
      ui?.classList.toggle("hidden");
    }
  });

  $("back")?.addEventListener("click", () => {
    window.location.href = "../../index.html";
  });

  // ==============================
  // WebGL setup
  // ==============================
  const canvas = $("canvas");
  const gl = canvas?.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) {
    alert("WebGL not supported");
    return;
  }

  // Keep DPR updated for sizing + scale conversion
  let dpr = Math.max(1, window.devicePixelRatio || 1);

  function resize() {
    dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }
  window.addEventListener("resize", resize);
  resize();

  // ==============================
  // Shaders
  // ==============================
  const vertSrc = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

  // NOTE:
  // u_mix is the fraction of time in this frame interval that the *ideal* square wave is in state A.
  // Gamma-correct mixing is applied to approximate time-averaged luminance.
  const fragSrc = `
precision mediump float;

uniform float u_checkerScale; // framebuffer pixels
uniform float u_contrast;

uniform float u_mix;          // [0,1], 1 => pure A, 0 => pure B
uniform float u_gamma;        // 2.2 typical; 1.0 disables gamma correction

void main() {
  vec2 p = gl_FragCoord.xy;

  float ix = floor(p.x / u_checkerScale);
  float iy = floor(p.y / u_checkerScale);

  float sgn = (mod(ix + iy, 2.0) == 0.0) ? 1.0 : -1.0;

  float lumA = 0.5 + sgn *  1.0 * u_contrast; // polarity A
  float lumB = 0.5 + sgn * -1.0 * u_contrast; // polarity B (inverted)

  lumA = clamp(lumA, 0.0, 1.0);
  lumB = clamp(lumB, 0.0, 1.0);

  float g = max(u_gamma, 0.0001);
  float linA = pow(lumA, g);
  float linB = pow(lumB, g);

  float lin = mix(linB, linA, clamp(u_mix, 0.0, 1.0));
  float lum = pow(lin, 1.0 / g);

  gl_FragColor = vec4(vec3(lum), 1.0);
}
`;

  function makeShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(err || "Shader compile failed");
    }
    return s;
  }

  const program = gl.createProgram();
  gl.attachShader(program, makeShader(gl.VERTEX_SHADER, vertSrc));
  gl.attachShader(program, makeShader(gl.FRAGMENT_SHADER, fragSrc));
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const err = gl.getProgramInfoLog(program);
    throw new Error(err || "Program link failed");
  }
  gl.useProgram(program);

  // ==============================
  // Fullscreen quad
  // ==============================
  const quad = new Float32Array([
    -1, -1,  1, -1, -1,  1,
    -1,  1,  1, -1,  1,  1,
  ]);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

  const posLoc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  // ==============================
  // Uniform locations
  // ==============================
  const uCheckerScale = gl.getUniformLocation(program, "u_checkerScale");
  const uContrast = gl.getUniformLocation(program, "u_contrast");
  const uMix = gl.getUniformLocation(program, "u_mix");
  const uGamma = gl.getUniformLocation(program, "u_gamma");

  // ==============================
  // UI values
  // ==============================
  const scaleInput = $("scale");
  const scaleVal = $("val");

  let checkerScaleCssPx = Number(scaleInput?.value ?? 8);
  if (scaleVal) scaleVal.textContent = checkerScaleCssPx.toFixed(1);

  scaleInput?.addEventListener("input", () => {
    checkerScaleCssPx = Number(scaleInput.value);
    if (scaleVal) scaleVal.textContent = checkerScaleCssPx.toFixed(1);
  });

  // ==============================
  // Settings
  // ==============================
  const TARGET_HZ = 40;
  const CONTRAST = 0.08;
  const GAMMA = 2.2;

  // Mode:
  // - "auto": square-wave interpolation if detected ~60 Hz, else sine fallback
  // - "forceSquare": always square interpolation
  // - "forceSine": always sine
 const MODE = "forceSquare";



  // Debug toggles
  const DEBUG_REFRESH = true;
  const DEBUG_FRAME_EVERY_N = 60;  // e.g. 60 to log dt every 1s; 0 disables
  const DEBUG_MIX_EST = false;    // estimates crossing rate of (mix-0.5); not "true light freq"

  // ==============================
  // Refresh detection (once)
  // ==============================
  function detectRefreshRate(samples = 120) {
    return new Promise((resolve) => {
      let last = performance.now();
      const deltas = [];

      function step(now) {
        deltas.push(now - last);
        last = now;

        if (deltas.length < samples) {
          requestAnimationFrame(step);
          return;
        }

        // robust-ish average: drop top/bottom 10% to reduce spikes
        const sorted = deltas.slice().sort((a, b) => a - b);
        const cut = Math.floor(sorted.length * 0.1);
        const trimmed = sorted.slice(cut, sorted.length - cut);

        const avg = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
        const hz = 1000 / avg;
        resolve(hz);
      }

      requestAnimationFrame(step);
    });
  }

  // ==============================
  // Interpolation core
  // ==============================
  // Returns fraction of [t0,t1] where a 50% duty square wave is in State A.
  // t0,t1 in seconds, hz in Hz.
  function onFractionSquareWave(t0, t1, hz) {
    const L = t1 - t0;
    if (L <= 0) return 0.5;

    const P = 1 / hz;
    const half = P / 2;

    // phase in [0,P)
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

    return on / L; // [0,1]
  }

  // Sine fallback / debugging (not Andersen square interpolation)
  function sineMix(t, hz) {
    return (Math.sin(2 * Math.PI * hz * t) + 1) / 2;
  }

  // ==============================
  // Render loop
  // ==============================
  let useSquare = false;

  // timing uses rAF nowMs only
  let lastNowSec = 0;
  let firstFrame = true;

  // optional debug: dt + mix crossing estimate
  let frameCount = 0;
  let lastDebugMs = 0;
  let perfFrameCount = 0;

  let lastSign = 0;
  let zeroCrossings = 0;
  let mixWindowStartMs = 0;
  let prevFrameMs = null;


  function draw(nowMs) {
  if (prevFrameMs !== null) {
    const frameInterval = nowMs - prevFrameMs;
    console.log(`Frame interval: ${frameInterval.toFixed(2)} ms`);
  }
prevFrameMs = nowMs;
    if (frameCount < 10) {
  console.log(`frame ${frameCount} nowMs=${nowMs.toFixed(2)}`);
}
    resize(); // keep viewport + DPR correct if user drags window

    const nowSec = nowMs / 1000;

    if (firstFrame) {
      firstFrame = false;
      lastNowSec = nowSec;
      lastDebugMs = nowMs;
      mixWindowStartMs = nowMs;
      requestAnimationFrame(draw);
      return;
    }

    const t0 = lastNowSec;
    const t1 = nowSec;
    lastNowSec = nowSec;

    // pick mix
    let mix = 0.5;
    if (useSquare) {
      mix = onFractionSquareWave(t0, t1, TARGET_HZ);
    } else {
      mix = sineMix(nowSec, TARGET_HZ);
    }
    if (frameCount < 60) {
  console.log(`frame ${frameCount} t0=${t0.toFixed(4)} t1=${t1.toFixed(4)} mix=${mix.toFixed(4)}`);
}


    // uniforms
    const checkerScaleFbPx = checkerScaleCssPx * dpr;

    gl.uniform1f(uCheckerScale, checkerScaleFbPx);
    gl.uniform1f(uContrast, CONTRAST);
    gl.uniform1f(uMix, mix);
    gl.uniform1f(uGamma, GAMMA);

    const cpuStart = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const cpuEnd = performance.now();

    if (prevFrameMs !== null && perfFrameCount % 60 === 0) {
    const frameDt = nowMs - prevFrameMs;
    console.log(
      `Frame dt=${frameDt.toFixed(2)} ms | CPU draw=${(cpuEnd - cpuStart).toFixed(3)} ms`
        );
    }
    prevFrameMs = nowMs;
    perfFrameCount++;

    if (DEBUG_FRAME_EVERY_N > 0 && frameCount % DEBUG_FRAME_EVERY_N === 0) {
      const dt = nowMs - lastDebugMs;
      lastDebugMs = nowMs;
      console.log(
        `[frame ${frameCount}] dt over ${DEBUG_FRAME_EVERY_N} frames: ${dt.toFixed(2)} ms`
      );
    }

    if (DEBUG_MIX_EST) {
  const centered = mix - 0.5;
  const s = Math.sign(centered);

  if (s !== 0 && s !== lastSign) {
    zeroCrossings++;
    lastSign = s;
  }

  if (nowMs - mixWindowStartMs > 2000) {
    const seconds = (nowMs - mixWindowStartMs) / 1000;
    const estFreq = (zeroCrossings / 2) / seconds;
    console.log(
      `mix freq ≈ ${estFreq.toFixed(2)} Hz | zeroCross=${zeroCrossings} | square=${useSquare}`
    );
    zeroCrossings = 0;
    mixWindowStartMs = nowMs;
  }
}


    requestAnimationFrame(draw);
  }
  detectRefreshRate(120)
    .then((hz) => {
      const is60ish = Math.abs(hz - 60) <= 2;

      if (MODE === "forceSquare") useSquare = true;
      else if (MODE === "forceSine") useSquare = false;
      else useSquare = is60ish; // auto
      console.log("==== WAVE SANITY CHECK ====");
      console.log("Refresh rate:", hz.toFixed(2), "Hz");
      console.log("Target freq:", TARGET_HZ, "Hz");
      console.log("Frames per cycle:", framesPerCycle.toFixed(3));
      console.log("Divisible:", divisible);
      console.log("MODE:", MODE);
      console.log("useSquare (interpolation):", useSquare);
      console.log("===========================");

      if (DEBUG_REFRESH) {
        console.log(`Estimated refresh: ${hz.toFixed(2)} Hz`);
        console.log(`Mode=${MODE} | useSquare=${useSquare} | is60ish=${is60ish}`);
      }

      requestAnimationFrame(draw);
    })
    .catch((err) => {
      console.warn("Refresh detection failed, defaulting to sine mode:", err);
      useSquare = (MODE === "forceSquare");
      requestAnimationFrame(draw);
    });
})();
