/* =============================================
   free-fall.js — Free Fall & Projectile Motion Module
   ============================================= */

(function () {

  /* ---------- Constants & Environment ---------- */
  // Dynamically read the local gravitational acceleration from CSS custom properties to allow global environment toggling (e.g., Earth vs Moon), falling back to standard gravity (9.81 m/s^2)
  const G = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--g')
  ) || 9.81;

  /* ---------- Application State ---------- */
  let state = {
    height: 50,
    mass: 1.0,
    v0: 0,
    angle: 0,
    dragOn: false,
    b: 0.5,
    posX: 0,
    posY: 0,
    velX: 0,
    velY: 0,
    time: 0,
    maxRange: 20,
    running: false,
    hasRun: false,
    rafId: null,
    lastTs: null,
    dataLog: []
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
    const v0y = state.v0 * Math.sin(rad); // Standard Cartesian system: positive Y points upward for physics calculations
    const v0x = state.v0 * Math.cos(rad);
    
    // Solve the kinematic equation for time of flight (t) using the quadratic formula: 0.5*g*t^2 - v0y*t - H = 0
    const th_t = (v0y + Math.sqrt(v0y * v0y + 2 * G * state.height)) / G;
    
    const v_hit_y = v0y - G * th_t;
    const th_v = Math.hypot(v0x, v_hit_y);
    
    el.thT.textContent = th_t.toFixed(3) + ' s';
    el.thV.textContent = th_v.toFixed(2) + ' m/s';
    
    let R = v0x * th_t;
    if (R < 20) R = 20;
    state.maxRange = R * 1.1;

    if (state.dragOn) {
      const vt = (state.mass * G / state.b).toFixed(2);
      el.terminal.textContent = vt + ' m/s';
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
    el.dV.innerHTML = speed.toFixed(2)  + ' <span class="data-unit">m/s</span>';
    el.dA.innerHTML = accel.toFixed(2)       + ' <span class="data-unit">m/s²</span>';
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
      startLine: isDark ? 'rgba(55,138,221,0.3)' : 'rgba(55,138,221,0.4)',
    };

    const pT = 28, pB = 28, pL = 35, pR = 20;
    const availH = H - pT - pB;
    const cx = pL + (W - pL - pR) / 2;

    // Clear and fill the background to prevent rendering artifacts from previous frames
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, W, H);

    // Draw a reference grid to provide spatial scale for the user
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 0.5;
    for (let i = 0; i < W; i += 20) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke();
    }
    for (let i = 0; i < H; i += 20) {
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(W, i); ctx.stroke();
    }

    // Draw a vertical ruler to visually map the logical height parameter to canvas coordinates
    ctx.strokeStyle = colors.ruler;
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(pL, pT); ctx.lineTo(pL, pT + availH); ctx.stroke();

    const stepSize = Math.ceil(state.height / 5 / 10) * 10 || 10;
    ctx.fillStyle = colors.text;
    ctx.font = '9px monospace';
    ctx.textAlign = 'right';
    for (let h = 0; h <= state.height; h += stepSize) {
      const y = pT + (1 - h / state.height) * availH;
      ctx.beginPath(); ctx.moveTo(pL - 4, y); ctx.lineTo(pL, y); ctx.stroke();
      ctx.fillText(h + 'm', pL - 6, y + 3);
    }

    // Draw the impact plane (ground) to visually anchor the bottom of the simulation
    ctx.strokeStyle = colors.ground;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pL, pT + availH); ctx.lineTo(W - pR, pT + availH); ctx.stroke();
    ctx.fillStyle = colors.text;
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('zemin', pL + 4, pT + availH - 4);

    // Map the logical physical coordinates to the pixel coordinate space of the canvas
    const availW = W - pL - pR;
    const objX = pL + (state.posX / state.maxRange) * availW;
    const objY = pT + (state.posY / state.height) * availH;
    const r = 8;

    // Render the historical trajectory path to help visualize the parabolic motion and effects of air resistance
    if (state.dataLog.length > 0 || state.posX > 0 || state.posY > 0) {
      ctx.strokeStyle = colors.trail;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pL, pT); // start is always (0, 0) in simulation coordinates, which is (pL, pT)
      state.dataLog.forEach(d => {
        const tx = pL + (d.x / state.maxRange) * availW;
        const ty = pT + (d.y / state.height) * availH;
        ctx.lineTo(tx, ty);
      });
      ctx.lineTo(objX, objY);
      ctx.stroke();
    }

    // Render the physical body
    ctx.beginPath();
    ctx.arc(objX, objY, r, 0, Math.PI * 2);
    ctx.fillStyle = '#378ADD';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Draw a dynamic velocity vector arrow to visualize instantaneous direction and magnitude
    const speed = Math.hypot(state.velX, state.velY);
    if (speed > 0.5 && state.posY < state.height - 0.5) {
      const arrowLen = Math.min(speed * 1.5, 40);
      const vx_norm = state.velX / speed;
      const vy_norm = state.velY / speed;
      
      const tipX = objX + vx_norm * (r + arrowLen);
      const tipY = objY + vy_norm * (r + arrowLen);

      ctx.strokeStyle = '#D85A30';
      ctx.fillStyle = '#D85A30';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(objX + vx_norm * r, objY + vy_norm * r);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      
      // Calculate and draw the arrow head polygon using the normalized velocity components
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - vx_norm * 7 - vy_norm * 5, tipY - vy_norm * 7 + vx_norm * 5);
      ctx.lineTo(tipX - vx_norm * 7 + vy_norm * 5, tipY - vy_norm * 7 - vx_norm * 5);
      ctx.closePath();
      ctx.fill();
    }

    // Indicate the direction of the gravitational vector
    if (state.running || state.hasRun) {
      ctx.fillStyle = colors.text;
      ctx.font = '9px monospace';
      ctx.textAlign = 'right';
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
    const bg     = isDark ? '#1c1c1a' : '#f8f8f6';
    const grid   = isDark ? 'rgba(200,200,200,0.07)' : 'rgba(0,0,0,0.06)';
    const axis   = isDark ? 'rgba(200,200,200,0.3)'  : 'rgba(0,0,0,0.3)';
    const text   = isDark ? 'rgba(200,200,200,0.5)'  : 'rgba(0,0,0,0.4)';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (state.dataLog.length < 2) return;

    const pL = 38, pR = 10, pT = 10, pB = 22;
    const plotW = W - pL - pR, plotH = H - pT - pB;

    const maxT = Math.max(...state.dataLog.map(d => d.t)) * 1.05 || 1;
    const maxY = state.height;
    const maxV = Math.max(...state.dataLog.map(d => d.v), 1) * 1.05;

    // Draw the primary axes and grid for the time-series plots
    ctx.strokeStyle = grid;
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const x = pL + (i / 4) * plotW;
      const y = pT + (i / 4) * plotH;
      ctx.beginPath(); ctx.moveTo(x, pT); ctx.lineTo(x, pT + plotH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pL, y); ctx.lineTo(pL + plotW, y); ctx.stroke();
    }

    ctx.strokeStyle = axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pL, pT); ctx.lineTo(pL, pT + plotH); ctx.lineTo(pL + plotW, pT + plotH);
    ctx.stroke();

    // Render axis scales based on the calculated theoretical maximums to ensure the data fits within the view
    ctx.fillStyle = text;
    ctx.font = '9px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(maxY.toFixed(0) + 'm', pL - 3, pT + 4);
    ctx.fillText('0', pL - 3, pT + plotH + 3);
    ctx.textAlign = 'center';
    ctx.fillText(maxT.toFixed(2) + 's', pL + plotW, pT + plotH + 14);

    ctx.fillStyle = '#D85A30';
    ctx.textAlign = 'left';
    ctx.fillText(maxV.toFixed(0) + 'm/s', pL + plotW + 2, pT + 4);

    // Plot the altitude over time, mapping height to the Y-axis and inverting the coordinates for standard Cartesian display
    ctx.strokeStyle = '#378ADD';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    state.dataLog.forEach((d, i) => {
      const x = pL + (d.t / maxT) * plotW;
      const y_h = Math.max(0, state.height - d.y);
      const y = pT + plotH - (y_h / maxY) * plotH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Plot the magnitude of the velocity vector over time to demonstrate acceleration and terminal velocity curves
    ctx.strokeStyle = '#D85A30';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    state.dataLog.forEach((d, i) => {
      const speed = Math.hypot(d.vx, d.vy);
      const x = pL + (d.t / maxT) * plotW;
      const y = pT + plotH - (speed / maxV) * plotH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  /* ---------- Physics Engine Step Function ---------- */
  function step(ts) {
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min((ts - state.lastTs) / 1000, 0.033);
    state.lastTs = ts;

    const speed = Math.hypot(state.velX, state.velY);
    const dragForce = state.dragOn ? state.b * speed : 0;
    const dragAcc = dragForce / state.mass;

    const ax = state.dragOn && speed > 0 ? -dragAcc * (state.velX / speed) : 0;
    const ay = G + (state.dragOn && speed > 0 ? -dragAcc * (state.velY / speed) : 0);

    state.velX += ax * dt;
    state.velY += ay * dt;
    state.posX += state.velX * dt;
    state.posY += state.velY * dt;
    state.time += dt;

    if (state.posY >= state.height) {
      state.posY = state.height;
      state.running = false;
      state.dataLog.push({ t: state.time, x: state.posX, y: state.posY, vx: state.velX, vy: state.velY });
      drawSim();
      updateDataBar();
      drawGraph();
      el.impact.style.display = 'block';
      const finalSpeed = Math.hypot(state.velX, state.velY);
      el.impact.textContent =
        'Çarpma!  v = ' + finalSpeed.toFixed(2) + ' m/s  |  ' +
        't = ' + state.time.toFixed(3) + ' s  |  ' +
        (state.dragOn ? 'Hava direnci: açık' : 'Hava direnci yok');
      el.startBtn.disabled = false;
      return;
    }

    const logInterval = 0.04;
    if (
      state.dataLog.length === 0 ||
      state.time - state.dataLog[state.dataLog.length - 1].t >= logInterval
    ) {
      state.dataLog.push({ t: state.time, x: state.posX, y: state.posY, vx: state.velX, vy: state.velY });
      drawGraph();
    }

    drawSim();
    updateDataBar();
    state.rafId = requestAnimationFrame(step);
  }

  /* ---------- Simulation Lifecycle Controls ---------- */
  function doStart() {
    if (state.running) return;
    doReset(false);
    state.running  = true;
    state.hasRun   = true;
    state.lastTs   = null;
    el.startBtn.disabled = true;
    el.impact.style.display = 'none';
    state.rafId = requestAnimationFrame(step);
  }

  function doReset(full = true) {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.running  = false;
    state.posX     = 0;
    state.posY     = 0;
    
    const rad = state.angle * Math.PI / 180;
    state.velX     = state.v0 * Math.cos(rad);
    state.velY     = -state.v0 * Math.sin(rad); // Canvas Y-axis is inverted (0 is at the top), so upward velocity must be negative
    
    state.time     = 0;
    state.dataLog  = [];
    state.lastTs   = null;
    if (full) state.hasRun = false;
    el.startBtn.disabled = false;
    el.impact.style.display = 'none';
    updateDataBar();
    drawSim();
    drawGraph();
  }

  /* ---------- Interactive UI Bindings ---------- */
  function bindEvents() {
    el.startBtn.addEventListener('click', doStart);
    el.resetBtn.addEventListener('click', () => doReset(true));

    el.hSlider.addEventListener('input', e => {
      state.height = +e.target.value;
      el.hVal.textContent = state.height + ' m';
      updateTheory(); doReset(true);
    });

    el.v0Slider.addEventListener('input', e => {
      state.v0 = +e.target.value;
      el.v0Val.textContent = state.v0 + ' m/s';
      updateTheory(); doReset(true);
    });

    el.angleSlider.addEventListener('input', e => {
      state.angle = +e.target.value;
      el.angleVal.textContent = state.angle + '°';
      updateTheory(); doReset(true);
    });

    el.mSlider.addEventListener('input', e => {
      state.mass = +e.target.value;
      el.mVal.textContent = state.mass.toFixed(1) + ' kg';
      updateTheory(); doReset(true);
    });

    el.bSlider.addEventListener('input', e => {
      state.b = +e.target.value;
      el.bVal.textContent = state.b.toFixed(2);
      updateTheory(); doReset(true);
    });

    el.dragToggle.addEventListener('click', () => {
      state.dragOn = !state.dragOn;
      el.dragToggle.textContent   = 'Hava direnci: ' + (state.dragOn ? 'açık' : 'kapalı');
      el.dragToggle.className     = 'toggle-btn' + (state.dragOn ? ' active' : '');
      el.dragControls.style.display = state.dragOn ? 'block' : 'none';
      el.dragFormula.style.display  = state.dragOn ? 'block' : 'none';
      updateTheory(); doReset(true);
    });
  }

  /* ---------- Experiment Module Registration ---------- */
  ExperimentRegistry.register('free-fall', {

    meta: {
      name:      'Serbest Düşme',
      branch:    'Fizik — Mekanik',
      navBranch: 'fizik',
    },

    init(container) {
      // Asynchronously fetch and inject the component's HTML template to keep the initial DOM footprint lightweight until activated
      fetch('src/experiments/free-fall/free-fall.html')
        .then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .then(html => {
          container.innerHTML = html;
          bindElements();
          bindEvents();
          updateTheory();
          drawSim();
          drawGraph();
        })
        .catch(err => {
          console.error('[Lab] Serbest Düşme yüklenemedi:', err);
          container.innerHTML = `<div class="loading-state"><div style="font-size:36px;margin-bottom:12px">⚠️</div><span class="loading-text" style="color:var(--color-red-text)">Deney yüklenemedi: ${err.message}</span></div>`;
        });
    },

    destroy() {
      if (state.rafId) cancelAnimationFrame(state.rafId);
      state.running  = false;
      state.hasRun   = false;
      state.posX     = 0;
      state.posY     = 0;
      state.velX     = 0;
      state.velY     = 0;
      state.time     = 0;
      state.dataLog  = [];
      state.lastTs   = null;
      state.rafId    = null;
    }
  });

})();