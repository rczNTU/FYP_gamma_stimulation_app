// ===== UI toggle (top-left hotspot) =====
const ui = document.getElementById("ui");
const HOTSPOT_SIZE = 40; // px in top-left corner

window.addEventListener("click", (e) => {
  if (e.clientX < HOTSPOT_SIZE && e.clientY < HOTSPOT_SIZE) {
    ui.classList.toggle("hidden");
  }
});

// ===== WebGL setup =====
const canvas = document.getElementById("canvas");
const gl = canvas.getContext("webgl");
if (!gl) alert("WebGL not supported");

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  gl.viewport(0, 0, canvas.width, canvas.height);
}
window.addEventListener("resize", resize);
resize();

// ===== Shaders =====
const vertSrc = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const fragSrc = `
precision mediump float;

uniform float u_v;
uniform float u_checkerScale;
uniform float u_contrast;

void main() {
  vec2 p = gl_FragCoord.xy;

  float ix = floor(p.x / u_checkerScale);
  float iy = floor(p.y / u_checkerScale);

  float sgn = (mod(ix + iy, 2.0) == 0.0) ? 1.0 : -1.0;

  // Max-contrast friendly: clamp final luminance
  float lum = 0.5 + sgn * u_v * u_contrast;
  lum = clamp(lum, 0.0, 1.0);

  gl_FragColor = vec4(vec3(lum), 1.0);
}
`;

function makeShader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw gl.getShaderInfoLog(s);
  }
  return s;
}

const vs = makeShader(gl.VERTEX_SHADER, vertSrc);
const fs = makeShader(gl.FRAGMENT_SHADER, fragSrc);

const program = gl.createProgram();
gl.attachShader(program, vs);
gl.attachShader(program, fs);
gl.linkProgram(program);
gl.useProgram(program);

// ===== Fullscreen quad =====
const quad = new Float32Array([
  -1, -1,
   1, -1,
  -1,  1,
  -1,  1,
   1, -1,
   1,  1,
]);

const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

const posLoc = gl.getAttribLocation(program, "a_pos");
gl.enableVertexAttribArray(posLoc);
gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

// ===== Uniforms =====
const vLoc = gl.getUniformLocation(program, "u_v");
const checkerScaleLoc = gl.getUniformLocation(program, "u_checkerScale");
const contrastLoc = gl.getUniformLocation(program, "u_contrast");

// ===== UI: checker scale =====
const scaleInput = document.getElementById("scale");
const scaleVal = document.getElementById("val");

let CHECKER_SCALE = Number(scaleInput.value);
scaleVal.textContent = CHECKER_SCALE.toFixed(1);

scaleInput.addEventListener("input", () => {
  CHECKER_SCALE = Number(scaleInput.value);
  scaleVal.textContent = CHECKER_SCALE.toFixed(1);
});

document.getElementById("back").addEventListener("click", () => {
  window.location.href = "../../index.html";
});

// ===== Timing =====
const TARGET_HZ = 40;
let lastTime = performance.now();
let frame = 0;
let phaseAngle = 0;
let is60Hz = false;

// ===== Positive control: MAX contrast =====
// With your current 40Hz seq (±0.5), setting CONTRAST=1.0 yields true black/white at peaks.
// For the sine path (other Hz), clamping in shader prevents over/underflow.
const CONTRAST = 1.0;

// ---- Instrumentation ----
let lastFrameStart = performance.now();
let lastPhaseSign = 0;
let zeroCrossings = 0;
let freqWindowStart = performance.now();

// Detect refresh rate once
function detectRefreshRate(samples = 60) {
  return new Promise((resolve) => {
    let last = performance.now();
    let deltas = [];

    function step(now) {
      deltas.push(now - last);
      last = now;

      if (deltas.length < samples) {
        requestAnimationFrame(step);
      } else {
        const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        const hz = 1000 / avg;
        resolve(hz);
      }
    }

    requestAnimationFrame(step);
  });
}

detectRefreshRate().then((hz) => {
  console.log("Estimated refresh:", hz.toFixed(1), "Hz");
  is60Hz = Math.abs(hz - 60) <= 2;
});

// ===== Temporal modulation =====
function temporalValue(dt) {
  if (TARGET_HZ === 40 && is60Hz) {
    // Your current sequence (note: includes 0, which can reduce zero-cross counts)
    const seq = [0.5, 0.0, -0.5];
    return seq[frame % 3];
  } else {
    phaseAngle += 2 * Math.PI * TARGET_HZ * dt;
    return Math.sin(phaseAngle);
  }
}

// ===== Render loop =====
function loop(now) {
  const frameStart = performance.now();
  const frameDelay = frameStart - lastFrameStart;
  lastFrameStart = frameStart;

  const dt = (now - lastTime) / 1000;
  lastTime = now;

  const v = temporalValue(dt);
  frame++;

  // --- Estimate frequency from zero-crossings (rough) ---
  const s = Math.sign(v);
  if (s !== 0 && s !== lastPhaseSign) {
    zeroCrossings++;
    lastPhaseSign = s;
  }

  const tNow = performance.now();
  if (tNow - freqWindowStart > 2000) {
    const seconds = (tNow - freqWindowStart) / 1000;
    const estFreq = (zeroCrossings / 2) / seconds;
    console.log(`Estimated output frequency: ${estFreq.toFixed(2)} Hz`);
    console.log(`Frame delay (last): ${frameDelay.toFixed(2)} ms`);
    zeroCrossings = 0;
    freqWindowStart = tNow;
  }

  // --- Draw ---
  gl.uniform1f(vLoc, v);
  gl.uniform1f(checkerScaleLoc, CHECKER_SCALE);
  gl.uniform1f(contrastLoc, CONTRAST); // <<< MAX CONTRAST HERE
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
