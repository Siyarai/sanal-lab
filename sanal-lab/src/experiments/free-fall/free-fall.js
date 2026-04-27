/* =============================================
   free-fall.js — Free Fall & Projectile Motion Module
   ============================================= */

(function () {

  /* ---------- Constants & Environment ---------- */
  const G = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--g')
  ) || 9.81;

  /* ---------- Application State ---------- */
  let state = {
    height: 50, mass: 1.0, v0: 0, angle: 0,
    dragOn: false, b: 0.5,
    posX: 0, posY: 0, velX: 0, velY: 0,
    time: 0, maxRange: 20,
    running: false, hasRun: false,
    rafId: null, lastTs: null, dataLog: []
  };

  /* ---------- DOM Node Caching ---------- */
  let el = {};

  function bindElements() {
    el = {
      hSlider:       document.getElementById('ff-h'),
      hVal:          document.getElementById('ff-h-val'),
      v0Slider:      document.getElementById('ff-v0'),
      v0Val:         document.getElementById('ff-v0-val'),
      angleSlider:   document.getElementById('ff-angle'),
      angleVal:      document.getElementById('ff-angle-val'),
      mSlider:       document.getElementById('ff-m'),
      mVal:          document.getElementById('ff-m-val'),
      dragToggle:    document.getElementById('ff-drag-toggle'),
      dragControls:  document.getElementById('ff-drag-controls'),
      bSlider:       document.getElementById('ff-b'),
      bVal:          document.getElementById('ff-b-val'),
      terminal:      document.getElementById('ff-terminal'),
      thT:           document.getElementById('ff-th-t'),
      thV:           document.getElementById('ff-th-v'),
      startBtn:      document.getElementById('ff-start'),
      resetBtn:      document.getElementById('ff-reset'),
      simCanvas:     document.getElementById('ff-sim-canvas'),
      graphCanvas:   document.getElementById('ff-graph-canvas'),
      dT:            document.getElementById('ff-d-t'),
      dY:            document.getElementById('ff-d-y'),
      dV:            document.getElementById('ff-d-v'),
      dA:            document.getElementById('ff-d-a'),
      impact:        document.getElementById('ff-impact'),
      dragFormula:   document.getElementById('ff-drag-formula'),
    };
  }

  /* ---------- Theoretical Kinematic Calculations ---------- */
  function updateTheory() {
    const rad = state.angle * Math.PI / 180;
    const v0y = state.v0 * Math.sin(rad);
    const v0x = state.v0 * Math.cos(rad);
    const th_t = (v0y + Math.sqrt(v0y * v0y + 2 * G * state.height)) / G;
    const v_hit_y = v0y - G * th_t;
    const th_v = Math.hypot(v0x, v_hit_y);
    el.thT.textContent = th_t.toFixed(3) + ' s';
    el.thV.textContent = th_v.toFixed(2) + ' m/s';
    let R = v0x * th_t;
    if (R < 20) R = 20;
    state.maxRange = R * 1.1;
    if (state.dragOn) {
      el.terminal.textContent = (state.mass * G / state.b).toFixed(2) + ' m/s';
    }
  }

  /* ---------- Telemetry UI Updates ---------- */
  function updateDataBar() {
    const speed = Math.hypot(state.velX, state.velY);
    const dragForce = state.dragOn ? state.b * speed : 0;
    const accelY = G + (state.dragOn && speed > 0 ? -(dragForce/state.mass) * (state.velY/speed) : 0);
    const accelX = state.dragOn && speed > 0 ? -(dragForce/state.mass) * (state.velX/speed) : 0;
    const accel = Math.hypot(accelX, accelY);
    el.dT.innerHTML = state.time.toFixed(3) + ' <span class="data-unit">s</span>';
    el.dY.innerHTML = `(${state.posX.toFixed(1)}, ${(state.height - state.posY).toFixed(1)}) <span class="data-unit">m</span>`;
    el.dV.innerHTML = speed.toFixed(2) + ' <span class="data-unit">m/s</span>';
    el.dA.innerHTML = accel.toFixed(2) + ' <span class="data-unit">m/s²</span>';
  }

  /* ---------- Simulation Canvas Rendering ---------- */
  function drawSim() {
    const canvas = el.simCanvas;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const isDark = window.Lab?.Theme?.isDark?.() ?? window.matchMedia('(prefers-color-scheme: dark)').matches;
    const colors = {
      bg:      isDark ? '#1c1c1a' : '#f8f8f6',
      grid:    isDark ? 'rgba(200,200,200,0.06)' : 'rgba(0,0,0,0.05)',
      ruler:   isDark ? 'rgba(200,200,200,0.3)'  : 'rgba(0,0,0,0.25)',
      ground:  isDark ? 'rgba(200,200,200,0.5)'  : 'rgba(0,0,0,0.4)',
      text:    isDark ? 'rgba(200,200,200,0.5)'  : 'rgba(0,0,0,0.4)',
      trail:   isDark ? 'rgba(55,138,221,0.25)'  : 'rgba(55,138,221,0.2)',
    };
    const pT = 28, pB = 28, pL = 35, pR = 20;
    const availH = H - pT - pB;
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = colors.grid; ctx.lineWidth = 0.5;
    for (let i = 0; i < W; i += 20) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke(); }
    for (let i = 0; i < H; i += 20) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(W, i); ctx.stroke(); }
    ctx.strokeStyle = colors.ruler; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(pL, pT); ctx.lineTo(pL, pT + availH); ctx.stroke();
    const stepSize = Math.ceil(state.height / 5 / 10) * 10 || 10;
    ctx.fillStyle = colors.text; ctx.font = '9px monospace'; ctx.textAlign = 'right';
    for (let h = 0; h <= state.height; h += stepSize) {
      const y = pT + (1 - h / state.height) * availH;
      ctx.beginPath(); ctx.moveTo(pL - 4, y); ctx.lineTo(pL, y); ctx.stroke();
      ctx.fillText(h + 'm', pL - 6, y + 3);
    }
    ctx.strokeStyle = colors.ground; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pL, pT + availH); ctx.lineTo(W - pR, pT + availH); ctx.stroke();
    ctx.fillStyle = colors.text; ctx.font = '9px monospace'; ctx.textAlign = 'left';
    ctx.fillText('ground', pL + 4, pT + availH - 4);
    const availW = W - pL - pR;
    const objX = pL + (state.posX / state.maxRange) * availW;
    const objY = pT + (state.posY / state.height) * availH;
    const r = 8;
    if (state.dataLog.length > 0 || state.posX > 0 || state.posY > 0) {
      ctx.strokeStyle = colors.trail; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pL, pT);
      state.dataLog.forEach(d => { ctx.lineTo(pL + (d.x / state.maxRange) * availW, pT + (d.y / state.height) * availH); });
      ctx.lineTo(objX, objY); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(objX, objY, r, 0, Math.PI * 2);
    ctx.fillStyle = '#378ADD'; ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    const speed = Math.hypot(state.velX, state.velY);
    if (speed > 0.5 && state.posY < state.height - 0.5) {
      const arrowLen = Math.min(speed * 1.5, 40);
      const vxn = state.velX / speed, vyn = state.velY / speed;
      const tipX = objX + vxn * (r + arrowLen), tipY = objY + vyn * (r + arrowLen);
      ctx.strokeStyle = '#D85A30'; ctx.fillStyle = '#D85A30'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(objX + vxn * r, objY + vyn * r); ctx.lineTo(tipX, tipY); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - vxn * 7 - vyn * 5, tipY - vyn * 7 + vxn * 5);
      ctx.lineTo(tipX - vxn * 7 + vyn * 5, tipY - vyn * 7 - vxn * 5);
      ctx.closePath(); ctx.fill();
    }
    if (state.running || state.hasRun) {
      ctx.fillStyle = colors.text; ctx.font = '9px monospace'; ctx.textAlign = 'right';
      ctx.fillText('↓ g', W - pR - 2, pT + 20);
    }
  }

  /* ---------- Telemetry Graph Rendering ---------- */
  function drawGraph() {
    const canvas = el.graphCanvas;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const isDark = window.Lab?.Theme?.isDark?.() ?? window.matchMedia('(prefers-color-scheme: dark)').matches;
    ctx.fillStyle = isDark ? '#1c1c1a' : '#f8f8f6'; ctx.fillRect(0, 0, W, H);
    if (state.dataLog.length < 2) return;
    const pL = 38, pR = 10, pT = 10, pB = 22;
    const plotW = W - pL - pR, plotH = H - pT - pB;
    const maxT = Math.max(...state.dataLog.map(d => d.t)) * 1.05 || 1;
    const maxY = state.height;
    const maxV = Math.max(...state.dataLog.map(d => Math.hypot(d.vx, d.vy)), 1) * 1.05;
    const grid = isDark ? 'rgba(200,200,200,0.07)' : 'rgba(0,0,0,0.06)';
    const axis = isDark ? 'rgba(200,200,200,0.3)' : 'rgba(0,0,0,0.3)';
    const text = isDark ? 'rgba(200,200,200,0.5)' : 'rgba(0,0,0,0.4)';
    ctx.strokeStyle = grid; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const x = pL + (i / 4) * plotW, y = pT + (i / 4) * plotH;
      ctx.beginPath(); ctx.moveTo(x, pT); ctx.lineTo(x, pT + plotH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pL, y); ctx.lineTo(pL + plotW, y); ctx.stroke();
    }
    ctx.strokeStyle = axis; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(pL, pT); ctx.lineTo(pL, pT + plotH); ctx.lineTo(pL + plotW, pT + plotH); ctx.stroke();
    ctx.fillStyle = text; ctx.font = '9px monospace'; ctx.textAlign = 'right';
    ctx.fillText(maxY.toFixed(0) + 'm', pL - 3, pT + 4);
    ctx.fillText('0', pL - 3, pT + plotH + 3);
    ctx.textAlign = 'center'; ctx.fillText(maxT.toFixed(2) + 's', pL + plotW, pT + plotH + 14);
    ctx.fillStyle = '#D85A30'; ctx.textAlign = 'left';
    ctx.fillText(maxV.toFixed(0) + 'm/s', pL + plotW + 2, pT + 4);
    // Height plot
    ctx.strokeStyle = '#378ADD'; ctx.lineWidth = 1.5; ctx.beginPath();
    state.dataLog.forEach((d, i) => {
      const x = pL + (d.t / maxT) * plotW;
      const y = pT + plotH - (Math.max(0, state.height - d.y) / maxY) * plotH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    // Velocity plot
    ctx.strokeStyle = '#D85A30'; ctx.lineWidth = 1.5; ctx.beginPath();
    state.dataLog.forEach((d, i) => {
      const x = pL + (d.t / maxT) * plotW;
      const y = pT + plotH - (Math.hypot(d.vx, d.vy) / maxV) * plotH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  /* ---------- Physics Engine Step Function ---------- */
  function step(ts) {
    // Safety: if paused between RAF scheduling and execution, bail out
    if (!state.running) return;
    if (!state.lastTs) state.lastTs = ts;
    const rawDt = Math.min((ts - state.lastTs) / 1000, 0.033);
    const speed = window.Lab?.TimeControl?.getSpeed?.() ?? 1;
    const dt = rawDt * speed;
    state.lastTs = ts;
    const spd = Math.hypot(state.velX, state.velY);
    const dragForce = state.dragOn ? state.b * spd : 0;
    const dragAcc = dragForce / state.mass;
    const ax = state.dragOn && spd > 0 ? -dragAcc * (state.velX / spd) : 0;
    const ay = G + (state.dragOn && spd > 0 ? -dragAcc * (state.velY / spd) : 0);
    state.velX += ax * dt; state.velY += ay * dt;
    state.posX += state.velX * dt; state.posY += state.velY * dt;
    state.time += dt;
    if (state.posY >= state.height) {
      state.posY = state.height; state.running = false;
      state.dataLog.push({ t: state.time, x: state.posX, y: state.posY, vx: state.velX, vy: state.velY });
      drawSim(); updateDataBar(); drawGraph();
      el.impact.style.display = 'block';
      el.impact.textContent = 'Impact!  v = ' + Math.hypot(state.velX, state.velY).toFixed(2) + ' m/s  |  t = ' + state.time.toFixed(3) + ' s';
      el.startBtn.disabled = false;
      window.Lab?.TimeControl?.setPlaying?.(false);
      return;
    }
    if (state.dataLog.length === 0 || state.time - state.dataLog[state.dataLog.length - 1].t >= 0.04) {
      state.dataLog.push({ t: state.time, x: state.posX, y: state.posY, vx: state.velX, vy: state.velY });
      drawGraph();
    }
    drawSim(); updateDataBar();
    state.rafId = requestAnimationFrame(step);
  }

  /* ---------- Simulation Lifecycle ---------- */
  function doStart() {
    if (state.running) return;
    doReset(false);
    state.running = true; state.hasRun = true; state.lastTs = null;
    el.startBtn.disabled = true; el.impact.style.display = 'none';
    state.rafId = requestAnimationFrame(step);
    window.Lab?.TimeControl?.setPlaying?.(true);
  }

  function doPause() {
    // Always cancel any pending RAF, even if state.running is already false
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    state.running = false; state.lastTs = null;
    el.startBtn.disabled = false;
  }

  function doResume() {
    if (state.running || state.posY >= state.height) return;
    if (!state.hasRun) { doStart(); return; }
    // Cancel any orphaned RAF before starting a fresh one
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    state.running = true; state.lastTs = null; el.startBtn.disabled = true;
    state.rafId = requestAnimationFrame(step);
  }

  function doStep(dir) {
    if (state.running) return;
    if (dir > 0 && state.posY < state.height) {
      if (!state.hasRun) { doReset(false); state.hasRun = true; el.impact.style.display = 'none'; }
      const fakeDt = 0.016 * (window.Lab?.TimeControl?.getSpeed?.() ?? 1);
      const spd = Math.hypot(state.velX, state.velY);
      const df = state.dragOn ? state.b * spd : 0, da = df / state.mass;
      state.velX += (state.dragOn && spd > 0 ? -da * (state.velX / spd) : 0) * fakeDt;
      state.velY += (G + (state.dragOn && spd > 0 ? -da * (state.velY / spd) : 0)) * fakeDt;
      state.posX += state.velX * fakeDt; state.posY += state.velY * fakeDt; state.time += fakeDt;
      if (state.posY >= state.height) state.posY = state.height;
      state.dataLog.push({ t: state.time, x: state.posX, y: state.posY, vx: state.velX, vy: state.velY });
      drawSim(); updateDataBar(); drawGraph();
    } else if (dir < 0 && state.dataLog.length > 1) {
      state.dataLog.pop();
      const p = state.dataLog[state.dataLog.length - 1];
      state.posX = p.x; state.posY = p.y; state.velX = p.vx; state.velY = p.vy; state.time = p.t;
      drawSim(); updateDataBar(); drawGraph();
    }
  }

  function doReset(full = true) {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.running = false; state.posX = 0; state.posY = 0;
    const rad = state.angle * Math.PI / 180;
    state.velX = state.v0 * Math.cos(rad);
    state.velY = -state.v0 * Math.sin(rad);
    state.time = 0; state.dataLog = []; state.lastTs = null;
    if (full) state.hasRun = false;
    el.startBtn.disabled = false; el.impact.style.display = 'none';
    updateDataBar(); drawSim(); drawGraph();
  }

  /* ---------- Interactive UI Bindings ---------- */
  function bindEvents() {
    el.startBtn.addEventListener('click', doStart);
    el.resetBtn.addEventListener('click', () => doReset(true));
    el.hSlider.addEventListener('input', e => { state.height = +e.target.value; el.hVal.textContent = state.height + ' m'; updateTheory(); doReset(true); });
    el.v0Slider.addEventListener('input', e => { state.v0 = +e.target.value; el.v0Val.textContent = state.v0 + ' m/s'; updateTheory(); doReset(true); });
    el.angleSlider.addEventListener('input', e => { state.angle = +e.target.value; el.angleVal.textContent = state.angle + '°'; updateTheory(); doReset(true); });
    el.mSlider.addEventListener('input', e => { state.mass = +e.target.value; el.mVal.textContent = state.mass.toFixed(1) + ' kg'; updateTheory(); doReset(true); });
    el.bSlider.addEventListener('input', e => { state.b = +e.target.value; el.bVal.textContent = state.b.toFixed(2); updateTheory(); doReset(true); });
    el.dragToggle.addEventListener('click', () => {
      state.dragOn = !state.dragOn;
      el.dragToggle.textContent = 'Air resistance: ' + (state.dragOn ? 'ON' : 'OFF');
      el.dragToggle.className = 'toggle-btn' + (state.dragOn ? ' active' : '');
      el.dragControls.style.display = state.dragOn ? 'block' : 'none';
      el.dragFormula.style.display = state.dragOn ? 'block' : 'none';
      updateTheory(); doReset(true);
    });
  }

  /* ---------- Time Control Integration ---------- */
  function mountTimeControl() {
    window.Lab.TimeControl.mount();
    window.Lab.TimeControl.bind({
      onPlay: () => doResume(),
      onPause: () => doPause(),
      onReset: () => doReset(true),
      onStep: (dir) => doStep(dir),
      onSpeedChange: () => {},
      getTime: () => state.time,
    });
  }

  /* ---------- Module Registration ---------- */
  ExperimentRegistry.register('free-fall', {
    meta: { name: 'Serbest Düşme', branch: 'Fizik — Mekanik', navBranch: 'fizik' },
    init(container) {
      fetch('src/experiments/free-fall/free-fall.html')
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
        .then(html => {
          container.innerHTML = html;
          bindElements(); bindEvents(); updateTheory(); drawSim(); drawGraph();
          mountTimeControl();
        })
        .catch(err => {
          console.error('[Lab] Free-fall load failed:', err);
          container.innerHTML = `<div class="loading-state"><div style="font-size:36px;margin-bottom:12px">⚠️</div><span class="loading-text" style="color:var(--color-red-text)">Failed to load: ${err.message}</span></div>`;
        });
    },
    destroy() {
      if (state.rafId) cancelAnimationFrame(state.rafId);
      window.Lab?.TimeControl?.unmount?.();
      state.running = false; state.hasRun = false;
      state.posX = 0; state.posY = 0; state.velX = 0; state.velY = 0;
      state.time = 0; state.dataLog = []; state.lastTs = null; state.rafId = null;
    }
  });

})();