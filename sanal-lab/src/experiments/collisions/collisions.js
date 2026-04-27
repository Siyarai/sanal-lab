(function () {

  let engine, render, runner, mouse, mouseConstraint;
  let globalRestitution = 0.8;
  let globalFriction = 0.05;
  let selectedBody = null;
  let isTopDown = false;
  let energyHistory = [];
  const maxHistory = 100;
  let chartCtx = null;
  let chartFrameCount = 0;
  let simTime = 0;
  let isPaused = false;

  let el = {};

  function bindElements() {
    el = {
      container: document.getElementById('col-canvas-container'),
      addBox: document.getElementById('col-add-box'),
      addCircle: document.getElementById('col-add-circle'),
      addRamp: document.getElementById('col-add-ramp'),
      addPulley: document.getElementById('col-add-pulley'),
      modeToggle: document.getElementById('col-mode-toggle'),
      gSlider: document.getElementById('col-g'),
      gVal: document.getElementById('col-g-val'),
      bSlider: document.getElementById('col-b'),
      bVal: document.getElementById('col-b-val'),
      fSlider: document.getElementById('col-f'),
      fVal: document.getElementById('col-f-val'),
      clearBtn: document.getElementById('col-clear'),
      selectedPanel: document.getElementById('col-selected-panel'),
      massInput: document.getElementById('col-sel-mass'),
      vxInput: document.getElementById('col-sel-vx'),
      vyInput: document.getElementById('col-sel-vy'),
      posxInput: document.getElementById('col-sel-posx'),
      posyInput: document.getElementById('col-sel-posy'),
      angleInput: document.getElementById('col-sel-angle'),
      fxInput: document.getElementById('col-sel-fx'),
      fyInput: document.getElementById('col-sel-fy'),
      applyBtn: document.getElementById('col-sel-apply'),
      explodeWrap: document.getElementById('col-sel-explode-wrap'),
      expRatio: document.getElementById('col-exp-ratio'),
      expRatioVal: document.getElementById('col-exp-ratio-val'),
      explodeBtn: document.getElementById('col-sel-explode'),
      pinBtn: document.getElementById('col-sel-pin'),
      deleteBtn: document.getElementById('col-sel-delete'),
      energyChart: document.getElementById('col-energy-chart'),
    };
  }

  function selectBody(body) {
    if (selectedBody) {
      selectedBody.render.lineWidth = 2;
      selectedBody.render.strokeStyle = selectedBody.circleRadius ? '#c2410c' : '#1d4ed8';
    }
    selectedBody = body;
    if (body) {
      body.render.lineWidth = 4;
      body.render.strokeStyle = '#22c55e';
      el.selectedPanel.style.display = 'block';
      el.massInput.value = body.mass.toFixed(2);
      el.vxInput.value = body.velocity.x.toFixed(2);
      el.vyInput.value = body.velocity.y.toFixed(2);
      el.posxInput.value = body.position.x.toFixed(2);
      el.posyInput.value = body.position.y.toFixed(2);
      el.angleInput.value = (body.angle * 180 / Math.PI).toFixed(1);
      el.fxInput.value = '';
      el.fyInput.value = '';
      el.pinBtn.textContent = body.isStatic ? '🔓 Serbest Bırak' : '📌 Sabitle';
      if (['ramp', 'pulley'].includes(body.label)) {
        el.explodeWrap.style.display = 'none';
      } else {
        el.explodeWrap.style.display = 'block';
      }
    } else {
      el.selectedPanel.style.display = 'none';
    }
  }

  function drawEnergyChart() {
    if (!el.energyChart) return;
    if (!chartCtx) {
      const rect = el.energyChart.parentElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        el.energyChart.width = rect.width;
        el.energyChart.height = rect.height;
      }
      chartCtx = el.energyChart.getContext('2d');
    }
    const width = el.energyChart.width;
    const height = el.energyChart.height;
    chartCtx.clearRect(0, 0, width, height);
    if (energyHistory.length === 0) return;
    let maxE = 0;
    for (let i = 0; i < energyHistory.length; i++) {
      if (energyHistory[i].me > maxE) maxE = energyHistory[i].me;
    }
    if (maxE < 100) maxE = 100;
    const drawLine = (key, color) => {
      chartCtx.beginPath();
      chartCtx.strokeStyle = color;
      chartCtx.lineWidth = 2;
      for (let i = 0; i < energyHistory.length; i++) {
        const x = (i / (maxHistory - 1)) * width;
        const val = energyHistory[i][key];
        const y = height - (val / maxE) * height;
        if (i === 0) chartCtx.moveTo(x, y);
        else chartCtx.lineTo(x, y);
      }
      chartCtx.stroke();
    };
    drawLine('ke', '#3b82f6');
    drawLine('pe', '#22c55e');
    drawLine('me', '#f97316');
  }

  function bindEvents() {
    el.modeToggle.addEventListener('click', () => {
      isTopDown = !isTopDown;
      if (isTopDown) {
        el.modeToggle.innerHTML = '🎱 Kuş Bakışı (Bilardo Modu)';
        el.modeToggle.style.background = 'var(--color-green)';
        engine.world.gravity.y = 0;
        el.container.style.backgroundColor = 'var(--color-green-bg)';
        handleResize();
      } else {
        el.modeToggle.innerHTML = '⬇️ Yandan Görünüm (Yerçekimli)';
        el.modeToggle.style.background = 'var(--color-blue)';
        engine.world.gravity.y = parseFloat(el.gSlider.value);
        el.container.style.backgroundColor = '';
        handleResize();
      }
    });

    el.addRamp.addEventListener('click', () => {
      const width = el.container.clientWidth;
      const ramp = Matter.Bodies.polygon(width / 2, 160, 3, 80, {
        isStatic: true, label: 'ramp', friction: 0.6,
        render: { fillStyle: '#64748b', strokeStyle: '#475569', lineWidth: 2 }
      });
      Matter.Body.scale(ramp, 3, 1);
      Matter.Body.setAngle(ramp, Math.PI * 0.1);
      Matter.World.add(engine.world, ramp);
    });

    el.addPulley.addEventListener('click', () => {
      const x = el.container.clientWidth / 2;
      const y = 120;
      const group = Matter.Body.nextGroup(true);
      const standPart = Matter.Bodies.rectangle(x, y + 110, 20, 220, { render: { fillStyle: '#475569' } });
      const wheelPart = Matter.Bodies.circle(x, y, 32, { render: { fillStyle: '#94a3b8', strokeStyle: '#64748b', lineWidth: 3 } });
      const pulleySystem = Matter.Body.create({ parts: [standPart, wheelPart], isStatic: true, label: 'pulley' });
      const segments = 20;
      const r = 5;
      const rope = Matter.Composites.stack(x - segments * r, y - 60, segments, 1, 1, 1, function (sx, sy) {
        return Matter.Bodies.circle(sx, sy, r, {
          collisionFilter: { group: group }, friction: 0.2, frictionAir: 0.05,
          density: 0.02, restitution: 0, render: { fillStyle: '#d1d5db' }
        });
      });
      Matter.Composites.chain(rope, 0.5, 0, -0.5, 0, { stiffness: 0.9, length: 0, render: { strokeStyle: '#9ca3af', lineWidth: 2 } });
      const box1 = Matter.Bodies.rectangle(x - 50, y + 60, 30, 30, {
        mass: 2, friction: globalFriction, frictionAir: 0.02,
        render: { fillStyle: '#3b82f6', strokeStyle: '#1d4ed8', lineWidth: 2 }
      });
      const box2 = Matter.Bodies.rectangle(x + 50, y + 60, 40, 40, {
        mass: 4, friction: globalFriction, frictionAir: 0.02,
        render: { fillStyle: '#f97316', strokeStyle: '#c2410c', lineWidth: 2 }
      });
      const c1 = Matter.Constraint.create({
        bodyA: rope.bodies[0], bodyB: box1,
        pointA: { x: -r, y: 0 }, pointB: { x: 0, y: -15 },
        stiffness: 0.9, render: { visible: true, strokeStyle: '#9ca3af' }
      });
      const c2 = Matter.Constraint.create({
        bodyA: rope.bodies[segments - 1], bodyB: box2,
        pointA: { x: r, y: 0 }, pointB: { x: 0, y: -20 },
        stiffness: 0.9, render: { visible: true, strokeStyle: '#9ca3af' }
      });
      Matter.World.add(engine.world, [pulleySystem, rope, box1, box2, c1, c2]);
    });

    el.addBox.addEventListener('click', () => {
      const size = 40 + Math.random() * 20;
      const x = el.container.clientWidth / 2 + (Math.random() - 0.5) * 100;
      const box = Matter.Bodies.rectangle(x, 50, size, size, {
        restitution: globalRestitution, friction: globalFriction,
        frictionAir: isTopDown ? 0.02 : 0.001,
        render: { fillStyle: '#3b82f6', strokeStyle: '#1d4ed8', lineWidth: 2 }
      });
      Matter.World.add(engine.world, box);
    });

    el.addCircle.addEventListener('click', () => {
      const r = 20 + Math.random() * 15;
      const x = el.container.clientWidth / 2 + (Math.random() - 0.5) * 100;
      const circle = Matter.Bodies.circle(x, 50, r, {
        restitution: globalRestitution, friction: globalFriction,
        frictionAir: isTopDown ? 0.02 : 0.001,
        render: { fillStyle: '#f97316', strokeStyle: '#c2410c', lineWidth: 2 }
      });
      Matter.World.add(engine.world, circle);
    });

    el.gSlider.addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      el.gVal.textContent = val.toFixed(1);
      if (!isTopDown) engine.world.gravity.y = val;
    });

    el.bSlider.addEventListener('input', e => {
      globalRestitution = parseFloat(e.target.value);
      el.bVal.textContent = globalRestitution.toFixed(1);
      engine.world.bodies.forEach(body => { if (!body.isStatic) body.restitution = globalRestitution; });
    });

    el.fSlider.addEventListener('input', e => {
      globalFriction = parseFloat(e.target.value);
      el.fVal.textContent = globalFriction.toFixed(2);
      engine.world.bodies.forEach(body => { if (!body.isStatic) body.friction = globalFriction; });
    });

    el.clearBtn.addEventListener('click', () => {
      const bodiesToKeep = engine.world.bodies.filter(b => ['floor', 'leftWall', 'rightWall', 'topWall'].includes(b.label));
      Matter.World.clear(engine.world);
      Matter.Engine.clear(engine);
      Matter.World.add(engine.world, bodiesToKeep);
      Matter.World.add(engine.world, mouseConstraint);
      selectBody(null);
    });

    el.pinBtn.addEventListener('click', () => {
      if (!selectedBody) return;
      Matter.Body.setStatic(selectedBody, !selectedBody.isStatic);
      el.pinBtn.textContent = selectedBody.isStatic ? '🔓 Serbest Bırak' : '📌 Sabitle';
    });

    el.deleteBtn.addEventListener('click', () => {
      if (!selectedBody) return;
      if (['floor', 'leftWall', 'rightWall', 'topWall'].includes(selectedBody.label)) return;
      Matter.World.remove(engine.world, selectedBody);
      selectBody(null);
    });

    el.applyBtn.addEventListener('click', () => {
      if (!selectedBody) return;
      const mass = parseFloat(el.massInput.value);
      if (!isNaN(mass) && mass > 0 && !selectedBody.isStatic) Matter.Body.setMass(selectedBody, mass);
      const px = parseFloat(el.posxInput.value);
      const py = parseFloat(el.posyInput.value);
      if (!isNaN(px) && !isNaN(py)) Matter.Body.setPosition(selectedBody, { x: px, y: py });
      const angleDeg = parseFloat(el.angleInput.value);
      if (!isNaN(angleDeg)) Matter.Body.setAngle(selectedBody, angleDeg * Math.PI / 180);
      const vx = parseFloat(el.vxInput.value);
      const vy = parseFloat(el.vyInput.value);
      if (!isNaN(vx) && !isNaN(vy)) Matter.Body.setVelocity(selectedBody, { x: vx, y: vy });
      const fx = parseFloat(el.fxInput.value);
      const fy = parseFloat(el.fyInput.value);
      if (!isNaN(fx) && !isNaN(fy) && (fx !== 0 || fy !== 0)) {
        Matter.Body.applyForce(selectedBody, selectedBody.position, { x: fx * 0.0008, y: fy * 0.0008 });
        el.fxInput.value = ''; el.fyInput.value = '';
      }
    });

    el.expRatio.addEventListener('input', e => {
      el.expRatioVal.textContent = `${parseInt(e.target.value)}% - ${100 - parseInt(e.target.value)}%`;
    });

    el.explodeBtn.addEventListener('click', () => {
      if (!selectedBody || ['ramp', 'pulley'].includes(selectedBody.label)) return;
      const pos = selectedBody.position;
      const V = selectedBody.velocity;
      const M = selectedBody.mass;
      const ratio1 = parseInt(el.expRatio.value) / 100;
      const ratio2 = 1 - ratio1;
      const m1 = M * ratio1, m2 = M * ratio2;
      let newBodies = [];
      if (selectedBody.circleRadius) {
        const r1 = selectedBody.circleRadius * Math.sqrt(ratio1);
        const r2 = selectedBody.circleRadius * Math.sqrt(ratio2);
        newBodies.push(Matter.Bodies.circle(pos.x - r1, pos.y, r1, { restitution: globalRestitution, friction: globalFriction, render: { fillStyle: '#f97316', strokeStyle: '#c2410c', lineWidth: 2 } }));
        newBodies.push(Matter.Bodies.circle(pos.x + r2, pos.y, r2, { restitution: globalRestitution, friction: globalFriction, render: { fillStyle: '#f97316', strokeStyle: '#c2410c', lineWidth: 2 } }));
      } else {
        const bounds = selectedBody.bounds;
        const w = bounds.max.x - bounds.min.x, h = bounds.max.y - bounds.min.y;
        const w1 = w * ratio1, w2 = w * ratio2;
        newBodies.push(Matter.Bodies.rectangle(pos.x - w / 2 + w1 / 2, pos.y, w1, h, { restitution: globalRestitution, friction: globalFriction, render: { fillStyle: '#3b82f6', strokeStyle: '#1d4ed8', lineWidth: 2 } }));
        newBodies.push(Matter.Bodies.rectangle(pos.x + w / 2 - w2 / 2, pos.y, w2, h, { restitution: globalRestitution, friction: globalFriction, render: { fillStyle: '#3b82f6', strokeStyle: '#1d4ed8', lineWidth: 2 } }));
      }
      Matter.Body.setMass(newBodies[0], m1);
      Matter.Body.setMass(newBodies[1], m2);
      const J_mag = M * (5 + Math.random() * 3);
      const angle = Math.random() * Math.PI * 2;
      const Jx = Math.cos(angle) * J_mag, Jy = Math.sin(angle) * J_mag;
      Matter.Body.setVelocity(newBodies[0], { x: V.x + Jx / m1, y: V.y + Jy / m1 });
      Matter.Body.setVelocity(newBodies[1], { x: V.x - Jx / m2, y: V.y - Jy / m2 });
      Matter.World.remove(engine.world, selectedBody);
      Matter.World.add(engine.world, newBodies);
      selectBody(null);
    });

    window.addEventListener('resize', handleResize);
  }

  function handleResize() {
    if (!render || !el.container) return;
    const width = el.container.clientWidth;
    const height = el.container.clientHeight;
    render.canvas.width = width;
    render.canvas.height = height;
    const thickness = 60;
    const bodies = engine.world.bodies;
    const floor = bodies.find(b => b.label === 'floor');
    const rightWall = bodies.find(b => b.label === 'rightWall');
    let topWall = bodies.find(b => b.label === 'topWall');
    if (floor) Matter.Body.setPosition(floor, { x: width / 2, y: height + thickness / 2 - (isTopDown ? 0 : 10) });
    if (rightWall) Matter.Body.setPosition(rightWall, { x: width + thickness / 2, y: height / 2 });
    if (isTopDown) {
      if (!topWall) {
        topWall = Matter.Bodies.rectangle(width / 2, -thickness / 2, width * 2, thickness, {
          isStatic: true, label: 'topWall', render: { fillStyle: floor?.render.fillStyle }
        });
        Matter.World.add(engine.world, topWall);
      } else {
        Matter.Body.setPosition(topWall, { x: width / 2, y: -thickness / 2 });
      }
    } else if (topWall) {
      Matter.World.remove(engine.world, topWall);
    }
  }

  function initMatter(container) {
    const { Engine, Render, Runner, Bodies, Composite, Mouse, MouseConstraint } = Matter;
    engine = Engine.create();
    engine.positionIterations = 20;
    engine.velocityIterations = 16;
    const width = container.clientWidth;
    const height = container.clientHeight;
    const isDark = window.Lab?.Theme?.isDark?.() ?? window.matchMedia('(prefers-color-scheme: dark)').matches;
    const bgColor = isDark ? '#0f172a' : '#ffffff';
    const wallColor = isDark ? '#1e293b' : '#e2e8f0';
    render = Render.create({
      element: container, engine: engine,
      options: { width, height, wireframes: false, background: bgColor, pixelRatio: window.devicePixelRatio }
    });
    const thickness = 60;
    const ground = Bodies.rectangle(width / 2, height + thickness / 2 - 10, width * 2, thickness, {
      isStatic: true, label: 'floor', render: { fillStyle: wallColor }
    });
    const leftWall = Bodies.rectangle(-thickness / 2, height / 2, thickness, height * 2, {
      isStatic: true, label: 'leftWall', render: { fillStyle: wallColor }
    });
    const rightWall = Bodies.rectangle(width + thickness / 2, height / 2, thickness, height * 2, {
      isStatic: true, label: 'rightWall', render: { fillStyle: wallColor }
    });
    Composite.add(engine.world, [ground, leftWall, rightWall]);
    mouse = Mouse.create(render.canvas);
    mouse.pixelRatio = window.devicePixelRatio;
    mouseConstraint = MouseConstraint.create(engine, {
      mouse, constraint: { stiffness: 0.2, render: { visible: false } }
    });
    Composite.add(engine.world, mouseConstraint);
    render.mouse = mouse;

    let staticDragOffset = null;
    Matter.Events.on(mouseConstraint, 'mousedown', function () {
      const body = mouseConstraint.body;
      if (body && !['floor', 'leftWall', 'rightWall', 'topWall'].includes(body.label)) {
        selectBody(body);
        if (body.isStatic) {
          staticDragOffset = {
            x: body.position.x - mouseConstraint.mouse.position.x,
            y: body.position.y - mouseConstraint.mouse.position.y
          };
        }
      } else {
        selectBody(null);
      }
    });
    Matter.Events.on(mouseConstraint, 'mouseup', function () { staticDragOffset = null; });

    Matter.Events.on(engine, 'beforeUpdate', function () {
      if (mouseConstraint.mouse.button === 0 && mouseConstraint.body && mouseConstraint.body.isStatic && staticDragOffset) {
        const b = mouseConstraint.body;
        Matter.Body.setPosition(b, {
          x: mouseConstraint.mouse.position.x + staticDragOffset.x,
          y: mouseConstraint.mouse.position.y + staticDragOffset.y
        });
        if (selectedBody === b) {
          el.posxInput.value = b.position.x.toFixed(2);
          el.posyInput.value = b.position.y.toFixed(2);
          el.angleInput.value = (b.angle * 180 / Math.PI).toFixed(1);
        }
      }

      // --- Energy Calculation ---
      let totalKE = 0, totalPE = 0;
      const gravityY = engine.world.gravity.y;
      const simHeight = render.canvas.height || 600;
      engine.world.bodies.forEach(b => {
        if (b.isStatic || ['floor', 'leftWall', 'rightWall', 'topWall'].includes(b.label)) return;
        const speedSq = b.velocity.x * b.velocity.x + b.velocity.y * b.velocity.y;
        totalKE += 0.5 * b.mass * speedSq + 0.5 * b.inertia * b.angularVelocity * b.angularVelocity;
        if (!isTopDown && gravityY > 0) {
          const h = Math.max(0, simHeight - b.position.y - 30);
          totalPE += b.mass * gravityY * h * 0.05;
        }
      });
      const totalME = totalKE + totalPE;
      energyHistory.push({ ke: totalKE, pe: totalPE, me: totalME });
      if (energyHistory.length > maxHistory) energyHistory.shift();
      chartFrameCount++;
      if (chartFrameCount % 5 === 0) drawEnergyChart();
    });

    // Accumulate simulation elapsed time (scales with speed via timeScale)
    Matter.Events.on(engine, 'afterUpdate', function () {
      if (!isPaused) {
        simTime += engine.timing.lastDelta / 1000;
      }
    });

    Render.run(render);
    runner = Runner.create();
    Runner.run(runner, engine);
  }

  /* ---------- Time Control Integration ---------- */
  function mountTimeControl() {
    simTime = 0;
    isPaused = false;

    window.Lab.TimeControl.mount();
    window.Lab.TimeControl.bind({
      onPlay: () => {
        if (!runner || !engine) return;
        isPaused = false;
        engine.timing.timeScale = window.Lab.TimeControl.getSpeed();
        runner.enabled = true;
      },
      onPause: () => {
        if (!runner) return;
        isPaused = true;
        runner.enabled = false;
      },
      onReset: () => {
        if (!engine) return;
        isPaused = false;
        simTime = 0;
        const walls = engine.world.bodies.filter(b => ['floor','leftWall','rightWall','topWall'].includes(b.label));
        Matter.World.clear(engine.world);
        Matter.Engine.clear(engine);
        Matter.World.add(engine.world, walls);
        Matter.World.add(engine.world, mouseConstraint);
        selectBody(null); energyHistory = [];
        engine.timing.timeScale = window.Lab.TimeControl.getSpeed();
        runner.enabled = true;
        window.Lab.TimeControl.setPlaying(true);
        handleResize();
      },
      onStep: (dir) => {
        if (!engine || !isPaused) return;
        if (dir > 0) {
          const speed = window.Lab.TimeControl.getSpeed();
          engine.timing.timeScale = speed;
          Matter.Engine.update(engine, 16.666);
          simTime += (16.666 * speed) / 1000;
        }
        // Step back not supported in physics simulations (no state history)
      },
      onSpeedChange: (speed) => {
        if (engine) engine.timing.timeScale = speed;
      },
      getTime: () => simTime,
    });
    window.Lab.TimeControl.setPlaying(true);
  }

  /* ---------- Module Registration ---------- */
  ExperimentRegistry.register('collisions', {
    meta: { name: 'Çarpışmalar ve Esneklik', branch: 'Fizik — Mekanik', navBranch: 'fizik' },
    init(container) {
      fetch('src/experiments/collisions/collisions.html')
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
        .then(html => {
          container.innerHTML = html;
          bindElements();
          setTimeout(() => {
            initMatter(el.container);
            bindEvents();
            mountTimeControl();
          }, 0);
        })
        .catch(err => {
          console.error('[Lab] Collisions load failed:', err);
          container.innerHTML = `<div class="loading-state"><div style="font-size:36px;margin-bottom:12px">⚠️</div><span class="loading-text" style="color:var(--color-red-text)">Failed to load: ${err.message}</span></div>`;
        });
    },
    destroy() {
      window.Lab?.TimeControl?.unmount?.();
      if (render) { Matter.Render.stop(render); render.canvas.remove(); render = null; }
      if (runner) { Matter.Runner.stop(runner); runner = null; }
      if (mouse) { Matter.Mouse.clearSourceEvents(mouse); mouse = null; }
      mouseConstraint = null;
      if (engine) { Matter.World.clear(engine.world); Matter.Engine.clear(engine); engine = null; }
      selectBody(null); energyHistory = []; chartCtx = null; chartFrameCount = 0;
      simTime = 0; isPaused = false;
      window.removeEventListener('resize', handleResize);
    }
  });

})();
