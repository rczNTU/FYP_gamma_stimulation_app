// checker_webgl_clean_control_120hz.js
(() => {
  const $ = (id) => document.getElementById(id);

  const ui = $("ui");
  const HOTSPOT_SIZE = 40;
  window.addEventListener("click", (e) => {
    if (e.clientX < HOTSPOT_SIZE && e.clientY < HOTSPOT_SIZE) {
      ui?.classList.toggle("hidden");
    }
  });

  $("back")?.addEventListener("click", () => {
    window.location.href = "../../index.html";
  });

  const canvas = $("canvas");
  const gl = canvas?.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) {
    alert("WebGL not supported");
    return;
  }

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

  const vertSrc = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

  const fragSrc = `
precision mediump float;
uniform float u_checkerScale;
uniform float u_contrast;
uniform float u_mix;
uniform float u_gamma;

void main() {
  vec2 p = gl_FragCoord.xy;
  float ix = floor(p.x / u_checkerScale);
  float iy = floor(p.y / u_checkerScale);
  float sgn = (mod(ix + iy, 2.0) == 0.0) ? 1.0 : -1.0;

  float lumA = 0.5 + sgn *  1.0 * u_contrast;
  float lumB = 0.5 + sgn * -1.0 * u_contrast;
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
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  const program = gl.createProgram();
  gl.attachShader(program, makeShader(gl.VERTEX_SHADER, vertSrc));
  gl.attachShader(program, makeShader(gl.FRAGMENT_SHADER, fragSrc));
  gl.linkProgram(program);
  gl.useProgram(program);

  const quad = new Float32Array([-1,-1, 1,-1, -1,1,  -1,1, 1,-1, 1,1]);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

  const posLoc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const uCheckerScale = gl.getUniformLocation(program, "u_checkerScale");
  const uContrast = gl.getUniformLocation(program, "u_contrast");
  const uMix = gl.getUniformLocation(program, "u_mix");
  const uGamma = gl.getUniformLocation(program, "u_gamma");

  const scaleInput = $("scale");
  const scaleVal = $("val");
  let checkerScaleCssPx = Number(scaleInput?.value ?? 8);
  scaleVal && (scaleVal.textContent = checkerScaleCssPx.toFixed(1));
  scaleInput?.addEventListener("input", () => {
    checkerScaleCssPx = Number(scaleInput.value);
    scaleVal.textContent = checkerScaleCssPx.toFixed(1);
  });

  const TARGET_HZ = 40;
  const CONTRAST = 0.08;
  const GAMMA = 2.2;

  let frameCount = 0;
  let lastNowSec = 0;
  let firstFrame = true;

  let useNative120 = false; // *** CHANGED

  let framesPerCycleInt = 3;

  function draw(nowMs) {
    resize();
    const nowSec = nowMs / 1000;

    if (firstFrame) {
      firstFrame = false;
      lastNowSec = nowSec;
      requestAnimationFrame(draw);
      return;
    }

    lastNowSec = nowSec;

    let mix;
    if (useNative120) {
      const phase = frameCount % framesPerCycleInt;
      mix = phase < framesPerCycleInt / 2 ? 1.0 : 0.0;
    } else {
      mix = (Math.sin(2 * Math.PI * TARGET_HZ * nowSec) + 1) / 2;
    }


    const checkerScaleFbPx = checkerScaleCssPx * dpr;
    gl.uniform1f(uCheckerScale, checkerScaleFbPx);
    gl.uniform1f(uContrast, CONTRAST);
    gl.uniform1f(uMix, mix);
    gl.uniform1f(uGamma, GAMMA);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    frameCount++;
    requestAnimationFrame(draw);
  }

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
        const sorted = deltas.slice().sort((a,b)=>a-b);
        const cut = Math.floor(sorted.length * 0.1);
        const trimmed = sorted.slice(cut, sorted.length - cut);
        const avg = trimmed.reduce((a,b)=>a+b,0) / trimmed.length;
        resolve(1000 / avg);
      }
      requestAnimationFrame(step);
    });
  }

  detectRefreshRate().then((hz) => {
  const framesPerCycle = hz / TARGET_HZ;
  const rounded = Math.round(framesPerCycle);
  useNative120 = Math.abs(framesPerCycle - rounded) < 0.05;
  console.log(`Detected refresh rate: ${hz.toFixed(2)} Hz`);
  console.log(`Using native 120Hz mode: ${useNative120} (framesPerCycle: ${framesPerCycle.toFixed(2)})`);

  if (useNative120) {
    framesPerCycleInt = rounded;
  }

  requestAnimationFrame(draw);
});

})();
