(() => {
  const canvas = document.getElementById("canvas");
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) return alert("WebGL not supported");

  function resize() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  addEventListener("resize", resize);
  resize();

  // ==============================
  // Refresh rate detection (inserted)
  // ==============================

  let last = performance.now();
  let frames = 0;
  let deltas = [];

  function measureRefresh(now) {
    const dt = now - last;
    last = now;

    if (frames > 0) deltas.push(dt);
    frames++;

    if (frames < 120) {
      requestAnimationFrame(measureRefresh);
    } else {
      const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      const hz = 1000 / avg;

      console.log("Avg frame time:", avg.toFixed(3), "ms");
      console.log("****Estimated refresh rate:", hz.toFixed(2), "Hz");

      window.__refreshHz = hz; // expose for later logic
    }
  }

  requestAnimationFrame(measureRefresh);

  // ==============================
  // Shaders
  // ==============================

  const vertSrc = `
attribute vec2 a_pos;
void main(){ gl_Position = vec4(a_pos,0.0,1.0); }
`;

  const fragSrc = `
precision mediump float;
void main(){ gl_FragColor = vec4(0.6,0.6,0.6,1.0); }
`;

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vertSrc));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fragSrc));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  // Fullscreen quad
  const quad = new Float32Array([
    -1, -1,  1, -1, -1,  1,
    -1,  1,  1, -1,  1,  1,
  ]);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

  const loc = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  gl.drawArrays(gl.TRIANGLES, 0, 6);
})();
