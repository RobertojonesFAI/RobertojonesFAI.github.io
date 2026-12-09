// Hero illustration: wind around an isolated dome with a recirculating lee wake.
// Potential flow around a cylinder of radius 1 plus a pair of counter-rotating
// wake vortices. Streaks are drawn orange where the flow runs backwards (u < 0).
(() => {
  const hero = document.querySelector(".hero");
  const terrainCanvas = document.querySelector(".hero-terrain");
  const flowCanvas = document.querySelector(".hero-flow");
  if (!hero || !terrainCanvas || !flowCanvas) return;

  const terrainCtx = terrainCanvas.getContext("2d");
  const flowCtx = flowCanvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let width = 0;
  let height = 0;
  let dpr = 1;
  let cx = 0;
  let cy = 0;
  let scale = 1;
  let narrow = false;
  let colors = {};
  let particles = [];
  let running = false;
  let visible = true;
  let time = 0;
  let frameId = 0;

  const WAKE_X = 2.0;
  const WAKE_Y = 0.68;
  const WAKE_CORE2 = 0.18;
  const WAKE_STRENGTH = 3.6;

  function readColors() {
    const style = getComputedStyle(document.documentElement);
    colors = {
      wind: style.getPropertyValue("--route").trim(),
      lee: style.getPropertyValue("--accent").trim(),
      contour: style.getPropertyValue("--contour").trim(),
    };
  }

  // Velocity in world units (free stream = 1, dome radius = 1). Returns null inside the dome.
  function velocity(x, y, t) {
    const r2 = x * x + y * y;
    if (r2 < 1) return null;
    const r4 = r2 * r2;
    let u = 1 - (x * x - y * y) / r4;
    let v = (-2 * x * y) / r4;

    const gTop = WAKE_STRENGTH * (1 + 0.18 * Math.sin(t * 0.55));
    const gBottom = WAKE_STRENGTH * (1 + 0.18 * Math.sin(t * 0.55 + Math.PI));

    // Upper wake vortex, clockwise.
    let dx = x - WAKE_X;
    let dy = y - WAKE_Y;
    let d2 = dx * dx + dy * dy + WAKE_CORE2;
    u += (gTop * dy) / (2 * Math.PI * d2);
    v -= (gTop * dx) / (2 * Math.PI * d2);

    // Lower wake vortex, counterclockwise.
    dy = y + WAKE_Y;
    d2 = dx * dx + dy * dy + WAKE_CORE2;
    u -= (gBottom * dy) / (2 * Math.PI * d2);
    v += (gBottom * dx) / (2 * Math.PI * d2);

    return [u, v];
  }

  const toScreenX = (x) => cx + x * scale;
  const toScreenY = (y) => cy - y * scale;
  const toWorldX = (px) => (px - cx) / scale;
  const toWorldY = (py) => (cy - py) / scale;

  function smoothstep(a, b, value) {
    const t = Math.min(1, Math.max(0, (value - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // Keep the streaks away from the text block.
  let textRight = 0;
  let textTop = 0;

  function fade(px, py) {
    const belowNav = smoothstep(56, 110, py);
    if (narrow) return belowNav * (1 - smoothstep(textTop - 120, textTop - 20, py));
    return belowNav * smoothstep(textRight - 40, textRight + 140, px);
  }

  function layout() {
    const rect = hero.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    narrow = width < 760;
    const text = hero.querySelector(".hero-text").getBoundingClientRect();
    textRight = text.right - rect.left;
    textTop = text.top - rect.top;

    for (const canvas of [terrainCanvas, flowCanvas]) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    terrainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    flowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (narrow) {
      cx = width * 0.5;
      cy = height * 0.24;
      scale = width * 0.16;
    } else {
      // Fit the dome and its wake between the text block and the right edge.
      scale = Math.max(40, Math.min((width - textRight - 40) / 5.6, height * 0.17));
      cx = textRight + scale * 2.1;
      cy = height * 0.42;
    }
  }

  function drawTerrain() {
    terrainCtx.clearRect(0, 0, width, height);
    terrainCtx.strokeStyle = colors.contour;
    const levels = [1.0, 0.86, 0.72, 0.58, 0.44, 0.3, 0.17];
    levels.forEach((level, index) => {
      terrainCtx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        const wobble = 1 + 0.05 * Math.sin(3 * a + index) + 0.03 * Math.sin(5 * a - index * 0.7);
        const r = level * wobble;
        const x = toScreenX(r * Math.cos(a));
        const y = toScreenY(r * Math.sin(a));
        if (i === 0) terrainCtx.moveTo(x, y);
        else terrainCtx.lineTo(x, y);
      }
      terrainCtx.lineWidth = level === 1.0 ? 1.4 : 0.8;
      terrainCtx.stroke();
    });
    terrainCtx.globalAlpha = 1;
  }

  function spawn(fromEdge) {
    if (!fromEdge && Math.random() < 0.3) {
      // Seed some streaks inside the lee wake so the recirculation shows.
      let x;
      let y;
      do {
        x = 1 + Math.random() * 2.2;
        y = (Math.random() * 2 - 1) * 1.1;
      } while (x * x + y * y < 1.05);
      return { x, y, age: 0, life: 120 + Math.random() * 160 };
    }
    const left = toWorldX(narrow ? -20 : Math.max(0, textRight - 200));
    const right = toWorldX(width);
    const top = toWorldY(0);
    const bottom = toWorldY(narrow ? height * 0.6 : height);
    let x;
    let y;
    do {
      x = fromEdge ? left - Math.random() * 0.3 : left + Math.random() * (right - left);
      y = bottom + Math.random() * (top - bottom);
    } while (x * x + y * y < 1.05);
    return { x, y, age: 0, life: 140 + Math.random() * 220 };
  }

  function resetParticles() {
    const count = Math.round(Math.min(520, (width * height) / 2300));
    particles = Array.from({ length: count }, () => spawn(false));
  }

  function step() {
    const dt = 0.016;
    time += dt;

    // Fade old streaks so they leave short trails.
    flowCtx.globalCompositeOperation = "destination-out";
    flowCtx.fillStyle = "rgba(0, 0, 0, 0.11)";
    flowCtx.fillRect(0, 0, width, height);
    flowCtx.globalCompositeOperation = "source-over";
    flowCtx.lineWidth = 1.3;

    const right = toWorldX(width + 20);
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const v1 = velocity(p.x, p.y, time);
      if (!v1) {
        particles[i] = spawn(true);
        continue;
      }
      const mx = p.x + v1[0] * dt * 0.5 * 2.2;
      const my = p.y + v1[1] * dt * 0.5 * 2.2;
      const v2 = velocity(mx, my, time) || v1;
      const nx = p.x + v2[0] * dt * 2.2;
      const ny = p.y + v2[1] * dt * 2.2;

      const sx0 = toScreenX(p.x);
      const sy0 = toScreenY(p.y);
      const sx1 = toScreenX(nx);
      const sy1 = toScreenY(ny);
      const alpha = fade(sx1, sy1) * Math.min(1, p.age / 20, (p.life - p.age) / 20);
      if (alpha > 0.02) {
        const reversed = v2[0] < 0;
        flowCtx.globalAlpha = alpha * (reversed ? 1 : 0.8);
        flowCtx.lineWidth = reversed ? 1.8 : 1.3;
        flowCtx.strokeStyle = reversed ? colors.lee : colors.wind;
        flowCtx.beginPath();
        flowCtx.moveTo(sx0, sy0);
        flowCtx.lineTo(sx1, sy1);
        flowCtx.stroke();
      }

      p.x = nx;
      p.y = ny;
      p.age += 1;
      if (p.age > p.life || p.x > right || sy1 < -20 || sy1 > height + 20) {
        particles[i] = spawn(Math.random() < 0.6);
      }
    }
    flowCtx.globalAlpha = 1;
  }

  // Static version for people who prefer reduced motion: integrate streamlines once.
  function drawStill() {
    flowCtx.clearRect(0, 0, width, height);
    flowCtx.lineWidth = 1;
    const seeds = [];
    const top = toWorldY(0);
    const bottom = toWorldY(narrow ? height * 0.6 : height);
    const left = toWorldX(narrow ? 0 : Math.max(0, textRight - 200));
    for (let k = 0; k < 34; k++) seeds.push([left, bottom + ((k + 0.5) / 34) * (top - bottom)]);
    for (let k = 0; k < 8; k++) seeds.push([WAKE_X + (k % 2 ? 0.25 : -0.25), (k < 4 ? 1 : -1) * (0.35 + 0.12 * (k % 4))]);

    for (const [sx, sy] of seeds) {
      let x = sx;
      let y = sy;
      for (let n = 0; n < 1400; n++) {
        const vel = velocity(x, y, 0);
        if (!vel) break;
        const speed = Math.hypot(vel[0], vel[1]) || 1;
        const nx = x + (vel[0] / speed) * 0.02;
        const ny = y + (vel[1] / speed) * 0.02;
        const px = toScreenX(nx);
        const py = toScreenY(ny);
        if (px > width || py < 0 || py > height) break;
        flowCtx.globalAlpha = fade(px, py) * 0.7;
        flowCtx.strokeStyle = vel[0] < 0 ? colors.lee : colors.wind;
        flowCtx.beginPath();
        flowCtx.moveTo(toScreenX(x), toScreenY(y));
        flowCtx.lineTo(px, py);
        flowCtx.stroke();
        x = nx;
        y = ny;
      }
    }
    flowCtx.globalAlpha = 1;
  }

  function loop() {
    if (!running) return;
    step();
    frameId = requestAnimationFrame(loop);
  }

  function start() {
    if (running || reduceMotion.matches || !visible || document.hidden) return;
    running = true;
    frameId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(frameId);
  }

  function render() {
    stop();
    readColors();
    layout();
    drawTerrain();
    flowCtx.clearRect(0, 0, width, height);
    if (reduceMotion.matches) {
      drawStill();
    } else {
      resetParticles();
      start();
    }
  }

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  });
  reduceMotion.addEventListener("change", render);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));

  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    if (visible) start();
    else stop();
  }).observe(hero);

  render();
})();
