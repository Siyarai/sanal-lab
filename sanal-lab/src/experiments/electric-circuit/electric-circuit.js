(function () {

const GRID = 40;
const SNAP = v => Math.round(v / GRID) * GRID;
const KEY  = (x, y) => `${x},${y}`;

const DEFAULTS = { wire: 0, resistor: 100, battery: 9, switch: 0, bulb: 60 };

let state = {
  components:  new Map(),
  nextId:      0,
  mode:        'select',
  selected:    null,
  hovered:     null,
  placing:     null,
  mouseGrid:   { x: 0, y: 0 },
  dragging:    null,
  ctxMenu:     null,
  analysis:    null,
  animOffset:  0,
  rafId:       null,
};

let el = {};

function addComp(type, x1, y1, x2, y2, value) {
  const id = state.nextId++;
  state.components.set(id, {
    id, type,
    x1: SNAP(x1), y1: SNAP(y1),
    x2: SNAP(x2), y2: SNAP(y2),
    value: value ?? DEFAULTS[type] ?? 0,
    closed: type === 'switch' ? false : undefined,
    broken: false,
  });
  return id;
}

function loadDefault() {
  state.components.clear();
  state.nextId = 0;
  addComp('battery',  80, 280,  80,  80, 9);
  addComp('wire',     80,  80, 360,  80);
  addComp('resistor',360,  80, 360, 280, 100);
  addComp('wire',    360, 280,  80, 280);
}

function createUF() {
  const p = {};
  return {
    add(k)    { if (!(k in p)) p[k] = k; },
    find(k)   { if (p[k] !== k) p[k] = this.find(p[k]); return p[k]; },
    union(a,b){ p[this.find(a)] = this.find(b); },
  };
}

function gaussElim(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let max = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[max][col])) max = r;
    }
    [M[col], M[max]] = [M[max], M[col]];
    if (Math.abs(M[col][col]) < 1e-12) return null;
    const piv = M[col][col];
    for (let k = col; k <= n; k++) M[col][k] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === col || Math.abs(M[r][col]) < 1e-15) continue;
      const f = M[r][col];
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k];
    }
  }
  return M.map(row => row[n]);
}

function pointOnWireSegment(px, py, w) {
  const { x1, y1, x2, y2 } = w;
  if ((px === x1 && py === y1) || (px === x2 && py === y2)) return false;
  const cross = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
  if (Math.abs(cross) > 1) return false;
  const dot = (px - x1) * (x2 - x1) + (py - y1) * (y2 - y1);
  const lenSq = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  return dot > 0 && dot < lenSq;
}

function runAnalysis() {
  const comps = [...state.components.values()];
  const batteries = comps.filter(c => c.type === 'battery');
  if (!batteries.length) { state.analysis = null; return; }

  const uf = createUF();
  comps.forEach(c => {
    uf.add(KEY(c.x1, c.y1));
    uf.add(KEY(c.x2, c.y2));
  });

  const wires = comps.filter(c => c.type === 'wire');
  comps.forEach(c => {
    if (c.type === 'wire' || (c.type === 'switch' && c.closed)) {
      uf.union(KEY(c.x1, c.y1), KEY(c.x2, c.y2));
    }
  });

  // Detect T-junction intersections: Merge nodes if a component's endpoint lies directly on a wire segment to maintain topological continuity
  comps.forEach(c => {
    [{x: c.x1, y: c.y1}, {x: c.x2, y: c.y2}].forEach(pt => {
      wires.forEach(w => {
        if (w === c) return;
        if (pointOnWireSegment(pt.x, pt.y, w)) {
          uf.add(KEY(pt.x, pt.y));
          uf.union(KEY(pt.x, pt.y), KEY(w.x1, w.y1));
        }
      });
    });
  });

  const canonSet = new Set();
  comps.forEach(c => {
    canonSet.add(uf.find(KEY(c.x1, c.y1)));
    canonSet.add(uf.find(KEY(c.x2, c.y2)));
  });
  const nodes = [...canonSet];
  const nodeMap = {};
  nodes.forEach((nd, i) => nodeMap[nd] = i);
  const N = nodes.length;

  const groundKey = uf.find(KEY(batteries[0].x1, batteries[0].y1));
  const ground = nodeMap[groundKey];

  const getNode = (x, y) => {
    const canon = uf.find(KEY(x, y));
    const nid = nodeMap[canon];
    if (nid === ground) return -1;
    return nid < ground ? nid : nid - 1;
  };

  const n = N - 1;
  const m = batteries.length;
  const size = n + m;
  if (size <= 0) { state.analysis = null; return; }

  const A = Array.from({ length: size }, () => new Array(size).fill(0));
  const b = new Array(size).fill(0);
  for (let i = 0; i < n; i++) A[i][i] += 1e-9;

  comps.forEach(c => {
    let R;
    if (c.broken) return;
    if (c.type === 'resistor' || c.type === 'bulb') R = Math.max(c.value, 0.001);
    else if (c.type === 'ammeter') R = 1e-5;
    else if (c.type === 'voltmeter') R = 1e9;
    else if (c.type === 'wire' || c.type === 'switch') return;
    else return;

    const ni = getNode(c.x1, c.y1);
    const nj = getNode(c.x2, c.y2);
    if (ni === nj) return;
    const G = 1 / R;
    if (ni >= 0) A[ni][ni] += G;
    if (nj >= 0) A[nj][nj] += G;
    if (ni >= 0 && nj >= 0) { A[ni][nj] -= G; A[nj][ni] -= G; }
  });

  batteries.forEach((c, k) => {
    const ni = getNode(c.x1, c.y1);
    const nj = getNode(c.x2, c.y2);
    const col = n + k;
    if (ni >= 0) { A[ni][col] -= 1; A[col][ni] -= 1; }
    if (nj >= 0) { A[nj][col] += 1; A[col][nj] += 1; }
    b[col] = c.value;
  });

  const x = gaussElim(A, b);
  if (!x) { state.analysis = null; return; }

  const nodeV = {};
  nodes.forEach(key => {
    const nid = nodeMap[key];
    if (nid === ground) { nodeV[key] = 0; return; }
    const idx = nid < ground ? nid : nid - 1;
    nodeV[key] = idx < x.length ? x[idx] : 0;
  });

  const getV = (px, py) => {
    const canon = uf.find(KEY(px, py));
    return nodeV[canon] ?? 0;
  };

  const currents = {};
  let circuitChanged = false;

  comps.forEach(c => {
    if (c.type === 'battery') {
      const k = batteries.indexOf(c);
      currents[c.id] = n + k < x.length ? -x[n + k] : 0;
    } else if (c.type === 'wire' || (c.type === 'switch' && c.closed)) {
      currents[c.id] = 0; // Deferred assignment
    } else {
      let R = 1e-5;
      if (c.broken) { currents[c.id] = 0; return; }
      if (c.type === 'resistor' || c.type === 'bulb') R = Math.max(c.value, 0.001);
      if (c.type === 'voltmeter') R = 1e9;
      if (c.type === 'switch' && !c.closed) { currents[c.id] = 0; return; }
      const v1 = getV(c.x1, c.y1);
      const v2 = getV(c.x2, c.y2);
      currents[c.id] = (v1 - v2) / R;
    }
    if (c.type === 'bulb' && !c.broken) {
      const I = currents[c.id] || 0;
      if (I * I * c.value > 200) { c.broken = true; circuitChanged = true; }
    }
  });

  // Approximate wire currents using the main battery loop current, which provides sufficient accuracy for the visual particle animation
  const batI = batteries.length > 0 ? (currents[batteries[0].id] || 0) : 0;
  comps.forEach(c => {
    if (c.type === 'wire' || (c.type === 'switch' && c.closed)) {
      currents[c.id] = batI;
    }
  });

  let mainI = Math.abs(batI);
  if (mainI < 1e-6) mainI = 0;

  state.analysis = { nodeV, currents, getV, mainI, mainV: batteries[0].value };
  if (circuitChanged) setTimeout(runAnalysis, 0);
}

function isDark() {
  return window.Lab?.Theme?.isDark?.() ?? window.matchMedia('(prefers-color-scheme:dark)').matches;
}

function draw() {
  const canvas = el.canvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const dark = isDark();

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = dark ? '#1c1c1a' : '#f8f8f6';
  ctx.fillRect(0, 0, W, H);

  drawGrid(ctx, W, H, dark);

  state.components.forEach(c => {
    drawComponent(ctx, c, dark, c.id === state.selected, c.id === state.hovered);
  });

  if (state.placing) drawPlacingPreview(ctx, dark);

  if (state.analysis?.mainI > 1e-6) drawCurrentFlow(ctx, dark);

  if (state.ctxMenu) drawCtxMenu(ctx, dark);

  updateDataBar();
}

function drawGrid(ctx, W, H, dark) {
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
  ctx.lineWidth = 0.5;
  for (let x = 0; x <= W; x += GRID) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += GRID) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)';
  for (let x = 0; x <= W; x += GRID) {
    for (let y = 0; y <= H; y += GRID) {
      ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawComponent(ctx, c, dark, selected, hovered) {
  const hasCurrent = state.analysis && Math.abs(state.analysis.currents[c.id] ?? 0) > 1e-6;
  let col;
  if (selected) col = '#378ADD';
  else if (hovered) col = dark ? 'rgba(200,200,200,0.85)' : 'rgba(0,0,0,0.7)';
  else if (hasCurrent) col = dark ? 'rgba(200,200,200,0.9)' : 'rgba(0,0,0,0.8)';
  else col = dark ? 'rgba(200,200,200,0.35)' : 'rgba(0,0,0,0.25)';

  ctx.strokeStyle = col;
  ctx.fillStyle   = col;
  ctx.lineWidth   = selected ? 2.5 : hasCurrent ? 2 : 1.5;

  if (c.type === 'wire')     drawWire(ctx, c);
  if (c.type === 'resistor') drawResistor(ctx, c, dark);
  if (c.type === 'battery')  drawBattery(ctx, c, dark);
  if (c.type === 'switch')   drawSwitch(ctx, c, dark);
  if (c.type === 'bulb')     drawBulb(ctx, c, dark, state.analysis?.currents[c.id] || 0, c);
  if (c.type === 'ammeter')  drawMeter(ctx, c, dark, 'A');
  if (c.type === 'voltmeter')drawMeter(ctx, c, dark, 'V');

  const I = state.analysis?.currents[c.id];
  if (I !== undefined && Math.abs(I) > 1e-6 && c.type !== 'wire') {
    const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
    const horiz = Math.abs(c.x2 - c.x1) > Math.abs(c.y2 - c.y1);
    ctx.fillStyle = '#D85A30';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      Math.abs(I).toFixed(3) + 'A',
      mx + (horiz ? 0 : -16),
      my + (horiz ? 14 : 4)
    );
  }
}

function unitVec(c) {
  const dx = c.x2 - c.x1, dy = c.y2 - c.y1;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  return { ux: dx / len, uy: dy / len, px: -dy / len, py: dx / len, len };
}

function drawWire(ctx, c) {
  ctx.beginPath();
  ctx.moveTo(c.x1, c.y1);
  ctx.lineTo(c.x2, c.y2);
  ctx.stroke();
}

function drawResistor(ctx, c, dark) {
  const { ux, uy, px, py, len } = unitVec(c);
  const bodyLen = Math.min(len * 0.6, 48);
  const bStart  = (len - bodyLen) / 2;
  const bW = 7, segs = 6;

  ctx.beginPath();
  ctx.moveTo(c.x1, c.y1);
  ctx.lineTo(c.x1 + ux * bStart, c.y1 + uy * bStart);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(c.x1 + ux * (bStart + bodyLen), c.y1 + uy * (bStart + bodyLen));
  ctx.lineTo(c.x2, c.y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(c.x1 + ux * bStart, c.y1 + uy * bStart);
  for (let i = 0; i <= segs; i++) {
    const t    = i / segs;
    const bx   = c.x1 + ux * (bStart + bodyLen * t);
    const by   = c.y1 + uy * (bStart + bodyLen * t);
    const sign = (i % 2 === 0) ? 1 : -1;
    if (i === 0 || i === segs) ctx.lineTo(bx, by);
    else ctx.lineTo(bx + px * bW * sign, by + py * bW * sign);
  }
  ctx.stroke();

  const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
  const horiz = Math.abs(c.x2 - c.x1) > Math.abs(c.y2 - c.y1);
  ctx.fillStyle = dark ? 'rgba(200,200,200,0.5)' : 'rgba(0,0,0,0.4)';
  ctx.font = '9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(c.value + 'Ω', mx + (horiz ? 0 : 16), my + (horiz ? -10 : 4));
}

function drawBattery(ctx, c, dark) {
  const { ux, uy, px, py, len } = unitVec(c);
  const m1 = len * 0.42, m2 = len * 0.58;

  ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x1 + ux * m1, c.y1 + uy * m1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(c.x1 + ux * m2, c.y1 + uy * m2); ctx.lineTo(c.x2, c.y2); ctx.stroke();

  const n1x = c.x1 + ux * m1, n1y = c.y1 + uy * m1;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(n1x + px * 6, n1y + py * 6);
  ctx.lineTo(n1x - px * 6, n1y - py * 6);
  ctx.stroke();

  const p1x = c.x1 + ux * m2, p1y = c.y1 + uy * m2;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p1x + px * 11, p1y + py * 11);
  ctx.lineTo(p1x - px * 11, p1y - py * 11);
  ctx.stroke();
  ctx.lineWidth = 1.5;

  ctx.fillStyle = dark ? 'rgba(200,200,200,0.5)' : 'rgba(0,0,0,0.4)';
  ctx.font = '9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('+', p1x + px * 17, p1y + py * 17 + 3);
  ctx.fillText('−', n1x - px * 17, n1y - py * 17 + 3);

  const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
  const horiz = Math.abs(c.x2 - c.x1) > Math.abs(c.y2 - c.y1);
  ctx.fillStyle = '#639922';
  ctx.font = '9px monospace';
  ctx.fillText(c.value + 'V', mx + (horiz ? 0 : 18), my + (horiz ? -12 : 4));
}

function drawSwitch(ctx, c, dark) {
  const { ux, uy, px, py, len } = unitVec(c);
  const gS = len * 0.35, gE = len * 0.65;

  ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x1 + ux * gS, c.y1 + uy * gS); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(c.x1 + ux * gE, c.y1 + uy * gE); ctx.lineTo(c.x2, c.y2); ctx.stroke();

  const p1x = c.x1 + ux * gS, p1y = c.y1 + uy * gS;
  const p2x = c.x1 + ux * gE, p2y = c.y1 + uy * gE;

  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath(); ctx.arc(p1x, p1y, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(p2x, p2y, 3, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = c.closed ? '#639922' : '#D85A30';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(p1x, p1y);
  if (c.closed) ctx.lineTo(p2x, p2y);
  else ctx.lineTo(p2x + px * 14, p2y + py * 14);
  ctx.stroke();
}

function drawBulb(ctx, c, dark, I, compState) {
  const { ux, uy, len } = unitVec(c);
  const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
  const r = 13;

  ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(mx - ux * r, my - uy * r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx + ux * r, my + uy * r); ctx.lineTo(c.x2, c.y2); ctx.stroke();

  if (compState.broken) {
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.8)' : 'rgba(50,50,50,0.8)';
    ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#666';
  } else {
    const P = I * I * compState.value;
    if (P > 0.1) {
      const brightness = Math.min(1, P / 200); // 200W max brightness
      ctx.fillStyle = `rgba(250, 200, 50, ${0.1 + brightness * 0.8})`;
      ctx.beginPath(); ctx.arc(mx, my, r + brightness * 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#EF9F27';
    }
  }

  ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.stroke();

  if (compState.broken) {
    ctx.beginPath();
    ctx.moveTo(mx - 5, my - 5); ctx.lineTo(mx + 5, my + 5);
    ctx.moveTo(mx + 5, my - 5); ctx.lineTo(mx - 5, my + 5);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.5, my - r * 0.5); ctx.lineTo(mx + r * 0.5, my + r * 0.5);
    ctx.moveTo(mx + r * 0.5, my - r * 0.5); ctx.lineTo(mx - r * 0.5, my + r * 0.5);
    ctx.stroke();
  }
}

function drawMeter(ctx, c, dark, label) {
  const { ux, uy, len } = unitVec(c);
  const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
  const r = 14;

  ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(mx - ux * r, my - uy * r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx + ux * r, my + uy * r); ctx.lineTo(c.x2, c.y2); ctx.stroke();

  ctx.fillStyle = dark ? '#2c2c2a' : '#ffffff';
  ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.fillStyle = ctx.strokeStyle;
  ctx.font = '12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, mx, my + 4);

  // Render the calculated simulation metrics onto the meter's digital display
  if (state.analysis) {
    let text = '';
    if (label === 'A') {
      const I = state.analysis.currents[c.id] ?? 0;
      text = Math.abs(I).toFixed(3) + 'A';
    } else {
      const v1 = state.analysis.getV(c.x1, c.y1);
      const v2 = state.analysis.getV(c.x2, c.y2);
      text = Math.abs(v1 - v2).toFixed(2) + 'V';
    }
    const horiz = Math.abs(c.x2 - c.x1) > Math.abs(c.y2 - c.y1);
    ctx.fillStyle = dark ? 'rgba(200,200,200,0.8)' : 'rgba(0,0,0,0.7)';
    ctx.font = '9px monospace';
    ctx.fillText(text, mx + (horiz ? 0 : 22), my + (horiz ? -18 : 4));
  }
}

function drawPlacingPreview(ctx, dark) {
  const { x1, y1 } = state.placing;
  const { x: x2, y: y2 } = state.mouseGrid;
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = dark ? 'rgba(55,138,221,0.5)' : 'rgba(55,138,221,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#378ADD';
  ctx.beginPath(); ctx.arc(x1, y1, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x2, y2, 4, 0, Math.PI * 2); ctx.fill();
}

function drawCurrentFlow(ctx, dark) {
  if (!state.analysis) return;
  const { currents, mainI } = state.analysis;
  ctx.globalAlpha = 0.75;
  state.components.forEach(c => {
    const I = currents[c.id];
    if (!I || Math.abs(I) < 1e-6) return;
    const dx = c.x2 - c.x1, dy = c.y2 - c.y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return;
    const dir   = I > 0 ? 1 : -1;
    const speed = Math.min(Math.abs(I) / mainI + 0.15, 1);
    for (let i = 0; i < 3; i++) {
      let t = ((i / 3) + state.animOffset * dir * speed) % 1;
      if (t < 0) t += 1;
      ctx.fillStyle = '#378ADD';
      ctx.beginPath();
      ctx.arc(c.x1 + dx * t, c.y1 + dy * t, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
}

function drawCtxMenu(ctx, dark) {
  const { x, y, compId, hoverIdx } = state.ctxMenu;
  const items = compId !== null
    ? (state.components.get(compId)?.type === 'switch' ? ['Anahtar aç/kapat', 'Sil'] : 
       state.components.get(compId)?.broken ? ['Tamir Et', 'Sil'] : ['Sil'])
    : ['Tel', 'Direnç', 'Pil', 'Anahtar', 'Ampul', 'Ampermetre', 'Voltmetre'];

  const iH = 28, mW = 140, mH = items.length * iH + 8;
  const mx = Math.min(x, el.canvas.width - mW - 4);
  const my = Math.min(y, el.canvas.height - mH - 4);

  ctx.fillStyle = dark ? '#2c2c2a' : '#ffffff';
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.rect(mx, my, mW, mH);
  ctx.fill(); ctx.stroke();

  items.forEach((item, i) => {
    const iy = my + 4 + i * iH;
    if (hoverIdx === i) {
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(mx + 2, iy, mW - 4, iH);
    }
    ctx.fillStyle = item === 'Sil' ? '#E24B4A' : (dark ? '#e8e7e2' : '#1a1a18');
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(item, mx + 12, iy + 18);
  });

  state.ctxMenu._data = { items, mx, my, iH, mW, mH };
}

function handleCtxClick(cx, cy) {
  if (!state.ctxMenu?._data) return false;
  const { items, mx, my, iH, mW, mH } = state.ctxMenu._data;
  const { compId, x, y } = state.ctxMenu;

  if (cx < mx || cx > mx + mW || cy < my || cy > my + mH) {
    state.ctxMenu = null; return true;
  }
  const i = Math.floor((cy - my - 4) / iH);
  if (i < 0 || i >= items.length) { state.ctxMenu = null; return true; }

  const action = items[i];
  if (compId !== null) {
    if (action === 'Sil') { state.components.delete(compId); state.selected = null; }
    if (action === 'Tamir Et') {
      const c = state.components.get(compId);
      if (c) c.broken = false;
    }
    if (action.includes('Anahtar')) {
      const c = state.components.get(compId);
      if (c) c.closed = !c.closed;
    }
  } else {
    const typeMap = { Tel: 'wire', Direnç: 'resistor', Pil: 'battery', Anahtar: 'switch', Ampul: 'bulb', Ampermetre: 'ammeter', Voltmetre: 'voltmeter' };
    const type = typeMap[action];
    if (type) {
      state.mode = 'place-' + type;
      state.placing = { x1: SNAP(x), y1: SNAP(y) };
      updatePalette();
    }
  }
  state.ctxMenu = null;
  runAnalysis();
  return true;
}

function findCompAt(px, py, threshold = 10) {
  let best = null, bestD = threshold;
  state.components.forEach(c => {
    const d = distSeg(px, py, c.x1, c.y1, c.x2, c.y2);
    if (d < bestD) { bestD = d; best = c.id; }
  });
  return best;
}

function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lsq = dx * dx + dy * dy;
  if (!lsq) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lsq));
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}

function updateDataBar() {
  const a = state.analysis;
  if (!a) {
    el.dV.innerHTML = '— <span class="data-unit">V</span>';
    el.dI.innerHTML = '— <span class="data-unit">A</span>';
    el.dR.innerHTML = '— <span class="data-unit">Ω</span>';
    el.dP.innerHTML = '— <span class="data-unit">W</span>';
    return;
  }
  const eqR = a.mainI > 1e-9 ? (a.mainV / a.mainI) : 0;
  el.dV.innerHTML = a.mainV.toFixed(1) + ' <span class="data-unit">V</span>';
  el.dI.innerHTML = a.mainI.toFixed(4) + ' <span class="data-unit">A</span>';
  el.dR.innerHTML = eqR.toFixed(1) + ' <span class="data-unit">Ω</span>';
  el.dP.innerHTML = (a.mainV * a.mainI).toFixed(3) + ' <span class="data-unit">W</span>';
}

function updatePropPanel(id) {
  if (!el.propPanel) return;
  if (id === null || !state.components.has(id)) { el.propPanel.style.display = 'none'; return; }
  const c = state.components.get(id);
  el.propPanel.style.display = 'block';
  const names = { resistor: 'Direnç', battery: 'Pil', wire: 'Tel', switch: 'Anahtar', bulb: 'Ampul', ammeter: 'Ampermetre', voltmeter: 'Voltmetre' };
  el.propType.textContent = names[c.type] || c.type;
  const hasVal = c.type === 'resistor' || c.type === 'battery' || c.type === 'bulb';
  el.propValueWrap.style.display = hasVal ? 'block' : 'none';
  if (hasVal) {
    const isBat = c.type === 'battery';
    el.propSlider.min = isBat ? 1 : 10;
    el.propSlider.max = isBat ? 24 : 1000;
    el.propSlider.value = c.value;
    el.propValDisplay.textContent = c.value + (isBat ? ' V' : ' Ω');
  }
}

function updatePalette() {
  document.querySelectorAll('.palette-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
}

function onMouseDown(e) {
  if (state.ctxMenu) {
    handleCtxClick(e.offsetX, e.offsetY);
    draw();
    return;
  }
  const gx = SNAP(e.offsetX), gy = SNAP(e.offsetY);

  if (state.mode === 'select') {
    const id = findCompAt(e.offsetX, e.offsetY);
    state.selected = id ?? null;
    if (id !== null) {
      const c = state.components.get(id);
      state.dragging = { id, ox: e.offsetX - c.x1, oy: e.offsetY - c.y1, dx: c.x2 - c.x1, dy: c.y2 - c.y1, tap: true };
    }
    updatePropPanel(state.selected);
  } else {
    if (!state.placing) {
      state.placing = { x1: gx, y1: gy };
    } else {
      const { x1, y1 } = state.placing;
      if (x1 !== gx || y1 !== gy) {
        const type = state.mode.replace('place-', '');
        addComp(type, x1, y1, gx, gy);
        runAnalysis();
      }
      state.placing = null;
      state.mode = 'select';
      updatePalette();
    }
  }
  draw();
}

function onMouseMove(e) {
  const gx = SNAP(e.offsetX), gy = SNAP(e.offsetY);
  state.mouseGrid = { x: gx, y: gy };

  if (state.ctxMenu?._data) {
    const { mx, my, iH, mH, items } = state.ctxMenu._data;
    const i = Math.floor((e.offsetY - my - 4) / iH);
    state.ctxMenu.hoverIdx = (i >= 0 && i < items.length && e.offsetX >= mx && e.offsetX <= mx + 140) ? i : -1;
  }

  if (state.dragging) {
    state.dragging.tap = false;
    const c = state.components.get(state.dragging.id);
    if (c) {
      c.x1 = SNAP(e.offsetX - state.dragging.ox);
      c.y1 = SNAP(e.offsetY - state.dragging.oy);
      c.x2 = c.x1 + state.dragging.dx;
      c.y2 = c.y1 + state.dragging.dy;
      runAnalysis();
    }
  } else {
    state.hovered = findCompAt(e.offsetX, e.offsetY);
  }
  draw();
}

function onMouseUp(e) {
  if (state.dragging) {
    if (state.dragging.tap) {
      const c = state.components.get(state.dragging.id);
      if (c?.type === 'switch') { c.closed = !c.closed; runAnalysis(); }
    }
    state.dragging = null;
    runAnalysis();
  }
  draw();
}

function onContextMenu(e) {
  e.preventDefault();
  const id = findCompAt(e.offsetX, e.offsetY);
  state.ctxMenu = { x: e.offsetX, y: e.offsetY, compId: id ?? null, hoverIdx: -1 };
  draw();
}

function onKeyDown(e) {
  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected !== null) {
    state.components.delete(state.selected);
    state.selected = null;
    runAnalysis(); draw();
  }
  if (e.key === 'Escape') {
    state.placing = null;
    state.mode = 'select';
    state.ctxMenu = null;
    updatePalette(); draw();
  }
}

function loop() {
  if (state.analysis?.mainI > 1e-6) {
    state.animOffset = (state.animOffset + 0.005) % 1;
  }
  draw();
  state.rafId = requestAnimationFrame(loop);
}

function bindElements() {
  el = {
    canvas:        document.getElementById('ec-canvas'),
    dV:            document.getElementById('ec-d-v'),
    dI:            document.getElementById('ec-d-i'),
    dR:            document.getElementById('ec-d-r'),
    dP:            document.getElementById('ec-d-p'),
    propPanel:     document.getElementById('ec-prop-panel'),
    propType:      document.getElementById('ec-prop-type'),
    propValueWrap: document.getElementById('ec-prop-value-wrap'),
    propSlider:    document.getElementById('ec-prop-slider'),
    propValDisplay:document.getElementById('ec-prop-val-display'),
    clearBtn:      document.getElementById('ec-clear'),
  };
}

function bindEvents() {
  el.canvas.addEventListener('mousedown',    onMouseDown);
  el.canvas.addEventListener('mousemove',    onMouseMove);
  el.canvas.addEventListener('mouseup',      onMouseUp);
  el.canvas.addEventListener('contextmenu',  onContextMenu);
  document.addEventListener('keydown',       onKeyDown);

  // Dynamically adjust the canvas resolution to match its parent container's physical dimensions
  function resizeCanvas() {
    const parent = el.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(Math.floor(rect.width) - 12, 300);
    const h = Math.max(Math.floor(rect.height) - 30, 250);
    el.canvas.width = w;
    el.canvas.height = h;
    // Synchronize CSS dimensions with the internal coordinate system to ensure accurate mouse tracking (offsetX/offsetY)
    el.canvas.style.width = w + 'px';
    el.canvas.style.height = h + 'px';
    draw();
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  // Cache the bound resize handler to ensure it can be cleanly unregistered during module teardown to prevent memory leaks
  state._resizeCanvas = resizeCanvas;

  document.querySelectorAll('.palette-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.mode    = btn.dataset.mode;
      state.placing = null;
      updatePalette();
    });
  });

  el.clearBtn.addEventListener('click', () => {
    state.components.clear();
    state.selected = null;
    state.placing  = null;
    state.mode     = 'select';
    state.analysis = null;
    state.ctxMenu  = null;
    updatePalette();
    updatePropPanel(null);
    draw();
  });

  el.propSlider.addEventListener('input', e => {
    if (state.selected === null) return;
    const c = state.components.get(state.selected);
    if (!c) return;
    c.value = +e.target.value;
    // Automatically repair broken components (e.g., blown bulbs) when their operational threshold is manually adjusted
    c.broken = false;
    el.propValDisplay.textContent = c.value + (c.type === 'battery' ? ' V' : ' Ω');
    runAnalysis();
  });
}

ExperimentRegistry.register('electric-circuit', {
  meta: {
    name:      'Elektrik Devresi',
    branch:    'Fizik — Elektrik',
    navBranch: 'fizik',
  },

  init(container) {
    state.components.clear();
    state.nextId    = 0;
    state.mode      = 'select';
    state.selected  = null;
    state.placing   = null;
    state.analysis  = null;
    state.ctxMenu   = null;
    state.animOffset= 0;

    fetch('src/experiments/electric-circuit/electric-circuit.html')
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then(html => {
        container.innerHTML = html;
        bindElements();
        bindEvents();
        loadDefault();
        runAnalysis();
        updatePalette();
        loop();
      })
      .catch(err => {
        console.error('[Lab] Elektrik Devresi yüklenemedi:', err);
        container.innerHTML = `<div class="loading-state"><div style="font-size:36px;margin-bottom:12px">⚠️</div><span class="loading-text" style="color:var(--color-red-text)">Deney yüklenemedi: ${err.message}</span></div>`;
      });
  },

  destroy() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    // Unbind all canvas interaction listeners to free memory and prevent ghost events after the experiment is unmounted
    if (el.canvas) {
      el.canvas.removeEventListener('mousedown',   onMouseDown);
      el.canvas.removeEventListener('mousemove',   onMouseMove);
      el.canvas.removeEventListener('mouseup',     onMouseUp);
      el.canvas.removeEventListener('contextmenu', onContextMenu);
    }
    document.removeEventListener('keydown', onKeyDown);
    if (state._resizeCanvas) {
      window.removeEventListener('resize', state._resizeCanvas);
      state._resizeCanvas = null;
    }
    state.rafId   = null;
    state.ctxMenu = null;
  },
});

})();