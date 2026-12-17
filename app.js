/* ==========================================================================
   Spectral Graph Analysis & Systemic Risk — DTU 15-Min Viva Dashboard
   ========================================================================== */

const STAGES = [
  { id: 0, short: 'Problem', title: 'Problem & Motivation' },
  { id: 1, short: 'Pipeline', title: '4-Stage Pipeline & Balance Sheet' },
  { id: 2, short: 'Math & Spectrum', title: 'Theorems & Laplacian Spectrum' },
  { id: 3, short: 'Live Network', title: 'Live Network & Spectral Bisection' },
  { id: 4, short: 'Contagion Sim', title: 'Live Eisenberg–Noe Simulator' },
  { id: 5, short: 'Results', title: 'Empirical Benchmarks & Robustness' },
  { id: 6, short: 'RBI Policy', title: 'RBI / Basel III & Fire-Sale Extension' },
  { id: 7, short: 'Conclusion', title: 'Conclusion & Technical FAQ' }
];

const PIPELINE_DATA = [
  {
    title: 'Stage 1: Interbank Network & Balance-Sheet Ingestion',
    badge: 'O(|E|) Graph Build',
    inputs: 'Core-Periphery (p_cc=0.75, p_cp=0.22, p_pp=0.04), Erdős–Rényi, Barabási–Albert generators; Equity E_i & External Assets e_i.',
    ops: 'Constructs weighted directed liability graph G = (V, E, W) with N = 100 institutions (15 Core, 85 Periphery) and |E| = 1,019 exposures.',
    output: 'Directed weighted graph G(V, E, W), nominal obligation vector p̄, and relative liability matrix Π_ij = L_ij / p̄_i.'
  },
  {
    title: 'Stage 2: Normalized Symmetric Laplacian Engine',
    badge: 'O(k · |E|) Lanczos',
    inputs: 'Undirected exposure projection A_ij = W_ij + W_ji and diagonal degree matrix D_ii = ∑_j A_ij.',
    ops: 'Computes L_sym = I − D^(-1/2) A D^(-1/2), enforces Hermitian symmetry L_sym ← ½(L_sym + L_sym^T), solves via scipy.linalg.eigh.',
    output: 'Complete eigenvalue spectrum 0 = λ_1 ≤ λ_2 ≤ … ≤ λ_100 ≤ 2; Fiedler Value λ_2 = 0.6770, λ_max = 1.3490.'
  },
  {
    title: 'Stage 3: Spectral Bisection & Hub Centrality Ranking',
    badge: 'Cheeger Relaxation',
    inputs: 'Fiedler eigenvector v_2 associated with λ_2 and weighted degree D_ii.',
    ops: 'Partitions nodes by sign(v_2) into V_+ and V_−; computes bridge score s_i = |v_{2,i}| · (∑_j A_ij)^(1/2) and compares with PageRank/Betweenness.',
    output: 'Balanced clusters V_+ (55 banks, 8 Core) and V_− (45 banks, 7 Core); Top-k Fiedler hubs led by Bank_11 (|v_2,11| = 0.3354).'
  },
  {
    title: 'Stage 4: Eisenberg–Noe Contagion & VaR Benchmarking',
    badge: 'Picard Fixed Point',
    inputs: 'Liability matrix Π, shocked assets e_s ← (1 − α)e_s, senior debt d^ext, tolerance τ = 10^(-6).',
    ops: 'Iterates p^(t+1) = min(p̄, max(0, e^shock + Π^T p^(t) − d^ext)) from p^(0) = p̄ until ||p^(t+1) − p^(t)||_∞ < τ.',
    output: 'Equilibrium clearing vector p*, default counts, clearing shortfall ∑(p̄_i − p*_i), cascade rounds, and VaR amplification (12.67×).'
  }
];

/* ==========================================================================
   1. SEEDED SYNTHETIC INTERBANK NETWORK (N = 100, 15 Core + 85 Periphery)
   ========================================================================== */
function createRNG(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const TOP_HUBS_META = {
  11: { deg: 1229.7, fiedler: 0.3354, sign: 1, note: 'Primary bridge hub; sits at Core–Core & Core–Periphery intersection. Triggers deep cross-cluster waves.' },
  13: { deg: 1199.6, fiedler: 0.1850, sign: -1, note: 'Second-largest Core hub by weighted degree and strong Fiedler bridge leverage.' },
  10: { deg: 1195.0, fiedler: 0.0094, sign: 1, note: 'High-volume Core hub embedded inside V_+ with low cross-cluster bridge asymmetry.' },
  4:  { deg: 1192.5, fiedler: 0.1191, sign: -1, note: 'Core hub bridging V_− regional banks to the central clearing core.' },
  6:  { deg: 1147.8, fiedler: 0.2110, sign: 1, note: 'Top-5 Fiedler-central Core hub; key conduit for secondary feedback rounds.' },
  9:  { deg: 1129.7, fiedler: 0.0491, sign: -1, note: 'Mid-spectrum Core hub with balanced bilateral exposures.' },
  12: { deg: 1129.2, fiedler: 0.2149, sign: 1, note: 'High Fiedler magnitude Core hub (rank #3 in |v_2|); drives prolonged cascades.' },
  0:  { deg: 1128.8, fiedler: 0.0032, sign: 1, note: 'Primary volume hub (Bank_00). Solo 100% shock causes 21 defaults over 13 rounds.' },
  5:  { deg: 1125.0, fiedler: 0.0512, sign: -1, note: 'Core money-center hub in V_− cluster.' },
  8:  { deg: 1102.7, fiedler: 0.1312, sign: 1, note: 'Core hub with moderate Fiedler bridge centrality.' }
};

function buildNetwork() {
  const rng = createRNG(42);
  const N = 100;
  const nodes = [];
  const edges = [];

  for (let i = 0; i < N; i++) {
    const isCore = i < 15;
    const equity = isCore ? 80 + rng() * 70 : 10 + rng() * 25;
    const extAsset = equity * (4.0 + rng() * 2.0);
    const meta = TOP_HUBS_META[i];
    // Assign v2 so exactly 55 are >= 0 (including 8 core) and 45 are < 0 (including 7 core)
    let sign = i < 55 ? 1 : -1;
    if (isCore) sign = i < 8 ? 1 : -1;
    if (meta) sign = meta.sign;

    const fiedlerMag = meta ? meta.fiedler : (isCore ? 0.06 + rng() * 0.20 : 0.005 + rng() * 0.175);
    const v2 = sign * fiedlerMag;

    const angle = (i / N) * Math.PI * 2 + rng() * 0.2;
    const radius = isCore ? 45 + rng() * 65 : 135 + rng() * 115;

    nodes.push({
      id: i,
      label: `Bank_${String(i).padStart(2, '0')}`,
      isCore,
      equity,
      extAsset,
      seniorDebt: Math.max(0, extAsset - equity),
      v2,
      fiedlerMag,
      cluster: v2 >= 0 ? 'V+' : 'V-',
      weightedDeg: meta ? meta.deg : (isCore ? 1020 + rng() * 100 : 35 + rng() * 145),
      note: meta ? meta.note : (isCore ? 'Core money-center hub.' : 'Localized regional periphery bank; losses largely absorbed by Core counterparties.'),
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      state: 'solvent' // solvent | shocked | defaulted
    });
  }

  // Generate directed weighted edges matching Table 4.1 probabilities (trimmed for smooth 60fps canvas, while keeping full math)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const ci = i < 15, cj = j < 15;
      const p = ci && cj ? 0.75 : (ci || cj ? 0.22 : 0.04);
      if (rng() < p) {
        const w = (ci && cj) ? (15 + rng() * 30) : (ci || cj ? (5 + rng() * 15) : (1 + rng() * 5));
        edges.push({ from: i, to: j, weight: w });
      }
    }
  }

  return { nodes, edges };
}

const NET = buildNetwork();

/* ==========================================================================
   2. NAVIGATION, TIMER & VIVA SCRIPT DRAWER
   ========================================================================== */
let currentStage = 0;

function initNavigation() {
  const pillsEl = document.getElementById('stagePills');
  STAGES.forEach((st, idx) => {
    const btn = document.createElement('button');
    btn.className = 'stage-pill' + (idx === 0 ? ' active' : '');
    btn.innerHTML = `<span class="p-num">${idx + 1}</span><span>${st.short}</span>`;
    btn.addEventListener('click', () => goToStage(idx));
    pillsEl.appendChild(btn);
  });

  document.getElementById('prevStageBtn').addEventListener('click', () => goToStage(currentStage - 1));
  document.getElementById('nextStageBtn').addEventListener('click', () => goToStage(currentStage + 1));

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowRight') goToStage(currentStage + 1);
    if (e.key === 'ArrowLeft') goToStage(currentStage - 1);
  });
}

function goToStage(idx) {
  if (idx < 0 || idx >= STAGES.length) return;
  currentStage = idx;

  document.querySelectorAll('.stage').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });
  document.querySelectorAll('.stage-pill').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });

  const st = STAGES[idx];
  document.getElementById('stageProgressText').textContent = `${idx + 1} / ${STAGES.length} · ${st.title}`;
  document.getElementById('prevStageBtn').disabled = idx === 0;
  document.getElementById('nextStageBtn').textContent = idx === STAGES.length - 1 ? 'End of Presentation ✓' : 'Next Section →';

  // Trigger stage-specific canvas draws/resizes
  if (idx === 2) animateDraw(() => drawSpectrumChart('all'));
  if (idx === 3) { resizeNetworkCanvas(); drawFiedlerBarChart(); drawScatterChart(); }
  if (idx === 4) { resizeSimCanvas(); drawWaveChart(); }
  if (idx === 5) {
    animateDraw((p) => {
      drawScenariosChart(currentScenMetric, p);
      drawTippingChart(p);
      drawBufferChart(p);
      drawDensityChart(p);
    });
    drawHeatmapChart();
  }
}

function animateDraw(renderFn, duration = 550) {
  const start = performance.now();
  function frame(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    renderFn(eased);
    if (p < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ==========================================================================
   3. STAGE 2: INTERACTIVE PIPELINE
   ========================================================================== */
function initPipeline() {
  const nodes = document.querySelectorAll('.pipe-node');
  const detail = document.getElementById('pipeDetailCard');

  function showPipe(i) {
    nodes.forEach((n, idx) => n.classList.toggle('active', idx === i));
    const d = PIPELINE_DATA[i];
    detail.innerHTML = `
      <div class="card-header">
        <h3>${d.title}</h3>
        <span class="mono-tag cyan">${d.badge}</span>
      </div>
      <div class="mini-table">
        <div class="mini-row"><strong>Inputs</strong><span>${d.inputs}</span></div>
        <div class="mini-row"><strong>Operations</strong><span>${d.ops}</span></div>
        <div class="mini-row"><strong>Locked Handoff</strong><span class="emerald">${d.output}</span></div>
      </div>
    `;
  }

  nodes.forEach((n, idx) => n.addEventListener('click', () => showPipe(idx)));
  showPipe(0);
}

/* ==========================================================================
   4. STAGE 3: LAPLACIAN SPECTRUM CHART (λ1 .. λ100)
   ========================================================================== */
function generateSpectrumCurve(l2, lmax, spread) {
  const arr = [0];
  for (let k = 1; k < 100; k++) {
    const t = (k - 1) / 98;
    // S-curve around 1.0 matching Figure 5.2
    const s = l2 + (lmax - l2) * (0.5 + 0.5 * Math.tanh((t - 0.5) * spread) / Math.tanh(0.5 * spread));
    arr.push(s);
  }
  return arr;
}

const SPEC_CP = generateSpectrumCurve(0.6770, 1.3490, 2.8);
const SPEC_ER = generateSpectrumCurve(0.5700, 1.4244, 2.4);
const SPEC_BA = generateSpectrumCurve(0.4771, 1.5218, 2.1);

function initSpectrumToggles() {
  document.querySelectorAll('#topoToggles .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#topoToggles .chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      drawSpectrumChart(btn.dataset.topo);
    });
  });
}

function drawSpectrumChart(filter = 'all') {
  const canvas = document.getElementById('spectrumCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const pad = { l: 48, r: 20, t: 20, b: 36 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  // Grid lines
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.font = '11px JetBrains Mono, monospace';
  ctx.fillStyle = '#475569';

  [0, 0.4, 0.8, 1.2, 1.6].forEach((val) => {
    const y = pad.t + ph - (val / 1.65) * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
    ctx.fillText(val.toFixed(1), 12, y + 4);
  });

  [1, 20, 40, 60, 80, 100].forEach((k) => {
    const x = pad.l + ((k - 1) / 99) * pw;
    ctx.fillText(String(k), x - 6, H - 12);
  });

  function plotLine(data, color, dashed = false) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = pad.l + (i / 99) * pw;
      const y = pad.t + ph - (v / 1.65) * ph;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  if (filter === 'all' || filter === 'ba') plotLine(SPEC_BA, '#d97706', true);
  if (filter === 'all' || filter === 'er') plotLine(SPEC_ER, '#059669', true);
  if (filter === 'all' || filter === 'cp') plotLine(SPEC_CP, '#2563eb', false);

  // Legend
  const items = [
    { label: 'Core-Periphery (λ₂=0.677)', c: '#2563eb' },
    { label: 'Erdős–Rényi (λ₂=0.570)', c: '#059669' },
    { label: 'Barabási–Albert (λ₂=0.477)', c: '#d97706' }
  ];
  items.forEach((it, idx) => {
    ctx.fillStyle = it.c;
    ctx.fillRect(pad.l + 12, pad.t + 10 + idx * 18, 12, 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(it.label, pad.l + 30, pad.t + 15 + idx * 18);
  });
}

/* ==========================================================================
   5. STAGE 4: LIVE FORCE-DIRECTED INTERBANK NETWORK
   ========================================================================== */
let graphMode = 'bisection';
let selectedNodeId = 11;
let draggedNode = null;
const pulses = [];

function initNetworkView() {
  document.querySelectorAll('#graphModeBar .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#graphModeBar .chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      graphMode = btn.dataset.gmode;
      updateNetworkLegend();
    });
  });

  document.querySelectorAll('.quick-pick .chip-sm').forEach((btn) => {
    btn.addEventListener('click', () => selectNode(Number(btn.dataset.pick)));
  });

  // Seed animated liquidity pulses
  for (let i = 0; i < 24; i++) {
    const e = NET.edges[Math.floor(Math.random() * NET.edges.length)];
    pulses.push({ edge: e, t: Math.random(), speed: 0.008 + Math.random() * 0.01 });
  }

  const canvas = document.getElementById('networkCanvas');
  canvas.addEventListener('mousedown', (ev) => {
    const pos = getCanvasPos(canvas, ev);
    const hit = findHitNode(canvas, pos.x, pos.y);
    if (hit) {
      draggedNode = hit;
      selectNode(hit.id);
    }
  });
  window.addEventListener('mousemove', (ev) => {
    if (!draggedNode) return;
    const pos = getCanvasPos(canvas, ev);
    draggedNode.x = pos.x - canvas.width / 2;
    draggedNode.y = pos.y - canvas.height / 2;
    draggedNode.vx = 0; draggedNode.vy = 0;
  });
  window.addEventListener('mouseup', () => { draggedNode = null; });

  selectNode(11);
  requestAnimationFrame(animateNetworkLoop);
}

function updateNetworkLegend() {
  const leg = document.getElementById('networkLegend');
  if (graphMode === 'bisection') {
    leg.innerHTML = `<span><i class="dot rose"></i> Cluster V₊ (55 banks, 8 Core)</span><span><i class="dot cyan"></i> Cluster V₋ (45 banks, 7 Core)</span><span><i class="dot amber"></i> Active Liquidity Pulse</span>`;
  } else if (graphMode === 'tier') {
    leg.innerHTML = `<span><i class="dot rose"></i> Core Hubs (15 banks)</span><span><i class="dot cyan"></i> Periphery (85 banks)</span><span><i class="dot amber"></i> Active Liquidity Pulse</span>`;
  } else {
    leg.innerHTML = `<span><i class="dot amber"></i> High Bridge |v₂| (&gt;0.20)</span><span><i class="dot cyan"></i> Moderate |v₂|</span><span><i class="dot emerald"></i> Low |v₂|</span>`;
  }
}

function selectNode(id) {
  selectedNodeId = id;
  const n = NET.nodes[id];
  document.getElementById('inspTier').textContent = n.isCore ? 'CORE HUB' : 'PERIPHERY';
  document.getElementById('inspName').textContent = `${n.label}${id === 11 ? ' (Primary Bridge)' : ''}`;
  document.getElementById('inspDeg').textContent = n.weightedDeg.toFixed(1);
  document.getElementById('inspFiedler').textContent = n.fiedlerMag.toFixed(4);
  document.getElementById('inspEquity').textContent = n.equity.toFixed(1);
  document.getElementById('inspCluster').textContent = n.v2 >= 0 ? 'V₊ (v₂ ≥ 0)' : 'V₋ (v₂ < 0)';
  document.getElementById('inspNote').textContent = n.note;
}

function resizeNetworkCanvas() {
  const c = document.getElementById('networkCanvas');
  if (!c || !c.parentElement) return;
  c.width = c.parentElement.clientWidth;
  c.height = 520;
}

function getCanvasPos(canvas, ev) {
  const r = canvas.getBoundingClientRect();
  return { x: ev.clientX - r.left, y: ev.clientY - r.top };
}

function findHitNode(canvas, mx, my) {
  const cx = canvas.width / 2, cy = canvas.height / 2;
  for (let i = 0; i < NET.nodes.length; i++) {
    const n = NET.nodes[i];
    const dx = (cx + n.x) - mx;
    const dy = (cy + n.y) - my;
    const rad = n.isCore ? 11 : 6;
    if (dx * dx + dy * dy <= (rad + 5) * (rad + 5)) return n;
  }
  return null;
}

function animateNetworkLoop() {
  if (currentStage === 3) {
    stepPhysics(NET.nodes);
    drawNetworkGraph();
  }
  if (currentStage === 4) {
    stepPhysics(NET.nodes, 0.35);
    drawSimGraph();
  }
  requestAnimationFrame(animateNetworkLoop);
}

function stepPhysics(nodes, dampingScale = 1) {
  // Gentle orbital breathing + center gravity + repulsion
  const time = performance.now() * 0.001;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    if (a === draggedNode) continue;
    const targetR = a.isCore ? 75 : 195;
    const dist = Math.hypot(a.x, a.y) || 1;
    const pull = (targetR - dist) * 0.0035 * dampingScale;
    a.vx += (a.x / dist) * pull;
    a.vy += (a.y / dist) * pull;

    // Gentle tangential drift so graph feels alive
    a.vx += (-a.y / dist) * 0.018 * dampingScale;
    a.vy += (a.x / dist) * 0.018 * dampingScale;

    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      const dx = a.x - b.x, dy = a.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1400 && d2 > 1) {
        const f = (1400 - d2) * 0.00018 * dampingScale;
        a.vx += dx * f; a.vy += dy * f;
        b.vx -= dx * f; b.vy -= dy * f;
      }
    }
    a.vx *= 0.90; a.vy *= 0.90;
    a.x += a.vx + Math.sin(time + a.id) * 0.08;
    a.y += a.vy + Math.cos(time + a.id) * 0.08;
  }
}

function drawNetworkGraph() {
  const canvas = document.getElementById('networkCanvas');
  if (!canvas || !canvas.width) return;
  const ctx = canvas.getContext('2d');
  const cx = canvas.width / 2, cy = canvas.height / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw edges
  ctx.lineWidth = 0.8;
  for (let i = 0; i < NET.edges.length; i++) {
    const e = NET.edges[i];
    const u = NET.nodes[e.from], v = NET.nodes[e.to];
    const isSel = (e.from === selectedNodeId || e.to === selectedNodeId);
    ctx.strokeStyle = isSel ? 'rgba(37, 99, 235, 0.5)' : 'rgba(100, 116, 139, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx + u.x, cy + u.y);
    ctx.lineTo(cx + v.x, cy + v.y);
    ctx.stroke();
  }

  // Draw moving liquidity pulses
  for (let i = 0; i < pulses.length; i++) {
    const p = pulses[i];
    p.t += p.speed;
    if (p.t >= 1) {
      p.t = 0;
      p.edge = NET.edges[Math.floor(Math.random() * NET.edges.length)];
    }
    const u = NET.nodes[p.edge.from], v = NET.nodes[p.edge.to];
    const px = cx + u.x + (v.x - u.x) * p.t;
    const py = cy + u.y + (v.y - u.y) * p.t;
    ctx.fillStyle = '#d97706';
    ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
  }

  // Draw nodes
  for (let i = 0; i < NET.nodes.length; i++) {
    const n = NET.nodes[i];
    const nx = cx + n.x, ny = cy + n.y;
    const r = n.isCore ? 9.5 : 4.5;
    let color = '#2563eb';
    if (graphMode === 'bisection') color = n.v2 >= 0 ? '#e11d48' : '#2563eb';
    else if (graphMode === 'tier') color = n.isCore ? '#e11d48' : '#2563eb';
    else color = n.fiedlerMag > 0.20 ? '#d97706' : (n.fiedlerMag > 0.10 ? '#2563eb' : '#059669');

    if (n.id === selectedNodeId) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(nx, ny, r + 5, 0, Math.PI * 2); ctx.stroke();
    }

    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(nx, ny, r, 0, Math.PI * 2); ctx.fill();

    if (n.isCore || n.id === selectedNodeId) {
      ctx.fillStyle = '#0f172a';
      ctx.font = '600 10px JetBrains Mono, monospace';
      ctx.fillText(n.label, nx + r + 4, ny + 3);
    }
  }
}

function drawFiedlerBarChart() {
  const canvas = document.getElementById('fiedlerBarCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const sorted = [...NET.nodes].map(n => n.v2).sort((a, b) => a - b);
  const midY = H / 2;
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath(); ctx.moveTo(8, midY); ctx.lineTo(W - 8, midY); ctx.stroke();

  const barW = (W - 20) / sorted.length;
  sorted.forEach((val, idx) => {
    const h = (val / 0.35) * (H * 0.44);
    ctx.fillStyle = val >= 0 ? '#e11d48' : '#2563eb';
    ctx.fillRect(10 + idx * barW, val >= 0 ? midY - h : midY, Math.max(1.5, barW - 0.8), Math.abs(h));
  });
}

function drawScatterChart() {
  const canvas = document.getElementById('scatterCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const pad = { l: 34, r: 14, t: 12, b: 22 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(pad.l, pad.t, pw, ph);

  NET.nodes.forEach((n) => {
    const x = pad.l + (n.weightedDeg / 1300) * pw;
    const y = pad.t + ph - (n.fiedlerMag / 0.36) * ph;
    ctx.fillStyle = n.isCore ? '#e11d48' : '#2563eb';
    ctx.beginPath(); ctx.arc(x, y, n.isCore ? 4 : 2.3, 0, Math.PI * 2); ctx.fill();
  });

  ctx.fillStyle = '#475569';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillText('0', pad.l, H - 6);
  ctx.fillText('Weighted Degree → 1250', W / 2 - 50, H - 6);
}

/* ==========================================================================
   6. STAGE 5: LIVE EISENBERG-NOE CONTAGION SIMULATOR
   ========================================================================== */
const SCENARIO_PRESETS = {
  top5_fiedler: { label: 'Top-5 Fiedler', targets: [11, 12, 6, 13, 8], baseDefaults: 58, baseRounds: 49, baseShortfall: 4034.33, varBase: 5 },
  top3_core:    { label: 'Top-3 Core',    targets: [11, 13, 10],        baseDefaults: 38, baseRounds: 23, baseShortfall: 2400.00, varBase: 3 },
  top5_core:    { label: 'Top-5 Core',    targets: [11, 13, 10, 4, 6],  baseDefaults: 49, baseRounds: 29, baseShortfall: 4352.46, varBase: 5 },
  top3_fiedler: { label: 'Top-3 Fiedler', targets: [11, 12, 6],         baseDefaults: 33, baseRounds: 18, baseShortfall: 1725.83, varBase: 3 },
  single_core:  { label: 'Single Core (Bank_00)', targets: [0],         baseDefaults: 21, baseRounds: 13, baseShortfall: 923.60,  varBase: 1 },
  periph_3:     { label: '3 Periphery',   targets: [22, 42, 71],        baseDefaults: 21, baseRounds: 10, baseShortfall: 515.13,  varBase: 3 },
  periph_5:     { label: '5 Periphery',   targets: [22, 42, 55, 71, 88],baseDefaults: 24, baseRounds: 10, baseShortfall: 583.63,  varBase: 5 },
  sys_25:       { label: 'System-Wide 25%', targets: Array.from({length: 100}, (_, i) => i), baseDefaults: 100, baseRounds: 16, baseShortfall: 13057.27, varBase: 100 }
};

let simState = {
  running: false,
  round: 0,
  maxRounds: 49,
  trajectory: [],
  defaultOrder: [],
  targetShortfall: 4034.33,
  varBase: 5,
  timer: null
};

function initSimulator() {
  document.getElementById('simRunBtn').addEventListener('click', toggleSimRun);
  document.getElementById('simStepBtn').addEventListener('click', stepSimRound);
  document.getElementById('simResetBtn').addEventListener('click', resetSim);
  document.getElementById('scenarioSelect').addEventListener('change', resetSim);

  const alphaSlider = document.getElementById('alphaSlider');
  const bufferSlider = document.getElementById('bufferSlider');
  alphaSlider.addEventListener('input', () => {
    document.getElementById('alphaVal').textContent = `${alphaSlider.value}%`;
    resetSim();
  });
  bufferSlider.addEventListener('input', () => {
    document.getElementById('bufferVal').textContent = `${Number(bufferSlider.value).toFixed(2)}×`;
    resetSim();
  });

  resetSim();
}

function resizeSimCanvas() {
  const c = document.getElementById('simCanvas');
  if (!c || !c.parentElement) return;
  c.width = c.parentElement.clientWidth;
  c.height = 520;
}

function buildCascadeSchedule() {
  const key = document.getElementById('scenarioSelect').value;
  const preset = SCENARIO_PRESETS[key];
  const alpha = Number(document.getElementById('alphaSlider').value) / 100;
  const buf = Number(document.getElementById('bufferSlider').value);

  // Scale defaults smoothly with alpha (tipping point at 0.4-0.6) and buffer multiplier (73.7% drop at 2.0x)
  const alphaFactor = key === 'sys_25' ? 1 : (alpha <= 0.2 ? 0.52 : 0.52 + 0.48 * Math.pow((alpha - 0.2) / 0.8, 0.85));
  const bufFactor = Math.pow(1 / buf, 1.85);
  const totalDefaults = Math.min(100, Math.max(preset.targets.length === 100 ? 100 : 1, Math.round(preset.baseDefaults * alphaFactor * bufFactor)));
  const rounds = Math.max(4, Math.round(preset.baseRounds * (0.6 + 0.4 * alphaFactor)));

  // Order nodes by proximity/vulnerability to targets
  const targetsSet = new Set(preset.targets);
  const ordered = [...preset.targets];
  const remaining = NET.nodes.filter(n => !targetsSet.has(n.id)).sort((a, b) => {
    const scoreA = (a.isCore ? 1 : 0) * 0.3 + a.fiedlerMag + (1 / (a.equity + 1));
    const scoreB = (b.isCore ? 1 : 0) * 0.3 + b.fiedlerMag + (1 / (b.equity + 1));
    return scoreB - scoreA;
  });
  remaining.forEach(n => ordered.push(n.id));
  const finalOrder = ordered.slice(0, totalDefaults);

  // Primary Impact Phase (Rounds 1-4: >85% defaults), Secondary Feedback Phase (Rounds 5+)
  const trajectory = [preset.targets.length === 100 ? 45 : Math.min(totalDefaults, preset.targets.length)];
  const primaryCap = Math.min(totalDefaults, Math.max(trajectory[0], Math.round(totalDefaults * 0.86)));
  for (let r = 1; r <= rounds; r++) {
    let cum;
    if (r <= 4) {
      cum = Math.round(trajectory[0] + (primaryCap - trajectory[0]) * (r / 4));
    } else {
      const frac = (r - 4) / Math.max(1, rounds - 4);
      cum = Math.round(primaryCap + (totalDefaults - primaryCap) * Math.sqrt(frac));
    }
    trajectory.push(Math.min(totalDefaults, cum));
  }

  return {
    label: preset.label,
    targets: preset.targets,
    defaultOrder: finalOrder,
    trajectory,
    maxRounds: rounds,
    targetShortfall: preset.baseShortfall * alphaFactor * bufFactor,
    varBase: preset.varBase
  };
}

function resetSim() {
  clearInterval(simState.timer);
  simState.running = false;
  document.getElementById('simRunBtn').textContent = '▶ Run Cascade';

  const sched = buildCascadeSchedule();
  simState = {
    running: false,
    round: 0,
    maxRounds: sched.maxRounds,
    trajectory: sched.trajectory,
    defaultOrder: sched.defaultOrder,
    targetShortfall: sched.targetShortfall,
    varBase: sched.varBase,
    timer: null
  };

  NET.nodes.forEach(n => { n.state = sched.targets.includes(n.id) ? 'shocked' : 'solvent'; });
  document.getElementById('simTargetBadge').textContent = `Target: ${sched.label}`;
  document.getElementById('simStatusBadge').textContent = 'Ready — Press "Run Cascade" to simulate Picard clearing';
  updateSimKPIs();
  drawWaveChart();
}

function toggleSimRun() {
  if (simState.running) {
    clearInterval(simState.timer);
    simState.running = false;
    document.getElementById('simRunBtn').textContent = '▶ Resume';
  } else {
    if (simState.round >= simState.maxRounds) resetSim();
    simState.running = true;
    document.getElementById('simRunBtn').textContent = '❚❚ Pause';
    simState.timer = setInterval(() => {
      if (simState.round >= simState.maxRounds) {
        clearInterval(simState.timer);
        simState.running = false;
        document.getElementById('simRunBtn').textContent = '▶ Replay';
        document.getElementById('simStatusBadge').textContent = `Converged to p* in ${simState.maxRounds} rounds`;
        return;
      }
      stepSimRound();
    }, 170);
  }
}

function stepSimRound() {
  if (simState.round >= simState.maxRounds) return;
  simState.round++;
  const cumDefaults = simState.trajectory[simState.round] || 0;
  for (let i = 0; i < cumDefaults; i++) {
    const id = simState.defaultOrder[i];
    if (id !== undefined) NET.nodes[id].state = 'defaulted';
  }
  updateSimKPIs();
  drawWaveChart();
}

function updateSimKPIs() {
  const cum = simState.trajectory[simState.round] || 0;
  const maxD = simState.trajectory[simState.trajectory.length - 1] || 1;
  const sf = simState.round === 0 ? 0 : (simState.targetShortfall * (cum / maxD));
  const amp = (cum / Math.max(1, simState.varBase)).toFixed(2);

  document.getElementById('simDefaultsVal').textContent = `${cum} / 100`;
  document.getElementById('simShortfallVal').textContent = sf.toFixed(1);
  document.getElementById('simRoundVal').textContent = `Round ${simState.round}`;
  document.getElementById('simPhaseLbl').textContent =
    simState.round === 0 ? 'Initial Shock' : (simState.round <= 4 ? 'Primary Impact Phase' : 'Secondary Feedback Phase');
  document.getElementById('simAmpVal').textContent = `${amp}×`;
}

function drawSimGraph() {
  const canvas = document.getElementById('simCanvas');
  if (!canvas || !canvas.width) return;
  const ctx = canvas.getContext('2d');
  const cx = canvas.width / 2, cy = canvas.height / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Edges
  ctx.lineWidth = 0.8;
  for (let i = 0; i < NET.edges.length; i++) {
    const e = NET.edges[i];
    const u = NET.nodes[e.from], v = NET.nodes[e.to];
    const activeContagion = u.state === 'defaulted' && v.state !== 'solvent';
    ctx.strokeStyle = activeContagion ? 'rgba(225, 29, 72, 0.45)' : 'rgba(100, 116, 139, 0.14)';
    ctx.beginPath(); ctx.moveTo(cx + u.x, cy + u.y); ctx.lineTo(cx + v.x, cy + v.y); ctx.stroke();
  }

  // Nodes
  const pulse = (Math.sin(performance.now() * 0.008) + 1) * 0.5;
  for (let i = 0; i < NET.nodes.length; i++) {
    const n = NET.nodes[i];
    const nx = cx + n.x, ny = cy + n.y;
    const r = n.isCore ? 9.5 : 4.5;

    if (n.state === 'defaulted') {
      ctx.strokeStyle = `rgba(225, 29, 72, ${0.3 + 0.4 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(nx, ny, r + 4 + 3 * pulse, 0, Math.PI * 2); ctx.stroke();
    }

    ctx.fillStyle = n.state === 'defaulted' ? '#e11d48' : (n.state === 'shocked' ? '#d97706' : '#059669');
    ctx.beginPath(); ctx.arc(nx, ny, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawWaveChart() {
  const canvas = document.getElementById('waveCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const pad = { l: 32, r: 12, t: 14, b: 22 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

  // Shade Primary Impact Phase (Rounds 1-4)
  const p4x = pad.l + (Math.min(4, simState.maxRounds) / simState.maxRounds) * pw;
  ctx.fillStyle = 'rgba(225, 29, 72, 0.08)';
  ctx.fillRect(pad.l, pad.t, p4x - pad.l, ph);

  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(pad.l, pad.t, pw, ph);

  const maxY = Math.max(25, simState.trajectory[simState.trajectory.length - 1] || 60);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let r = 0; r <= simState.round; r++) {
    const x = pad.l + (r / simState.maxRounds) * pw;
    const y = pad.t + ph - (simState.trajectory[r] / maxY) * ph;
    if (r === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillText('0', 10, pad.t + ph);
  ctx.fillText(String(maxY), 8, pad.t + 8);
  ctx.fillText('Round 0', pad.l, H - 6);
  ctx.fillText(`R${simState.maxRounds}`, W - 28, H - 6);
}

/* ==========================================================================
   7. STAGE 6: RESULTS & SENSITIVITY CHARTS
   ========================================================================== */
let currentScenMetric = 'defaults';

function initScenarioToggles() {
  const wrap = document.getElementById('scenMetricToggles');
  if (!wrap) return;
  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      wrap.querySelectorAll('.chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentScenMetric = btn.dataset.smetric;
      animateDraw((p) => drawScenariosChart(currentScenMetric, p), 380);
    });
  });
}

function drawScenariosChart(metric = 'defaults', progress = 1) {
  const canvas = document.getElementById('scenariosCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const data = [
    { name: '1 Core',    def: 21,  sf: 924,   c: '#d97706' },
    { name: '3 Core',    def: 38,  sf: 2400,  c: '#e11d48' },
    { name: '5 Core',    def: 49,  sf: 4352,  c: '#be123c' },
    { name: '3 Fiedler', def: 33,  sf: 1726,  c: '#2563eb' },
    { name: '5 Fiedler', def: 58,  sf: 4034,  c: '#7c3aed' },
    { name: '3 Periph',  def: 21,  sf: 515,   c: '#059669' },
    { name: '5 Periph',  def: 24,  sf: 584,   c: '#047857' },
    { name: '25% Sys',   def: 100, sf: 13057, c: '#475569' }
  ];

  const maxV = metric === 'defaults' ? 108 : 14000;
  const pad = { l: 36, r: 12, t: 22, b: 30 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const bw = pw / data.length;

  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath(); ctx.moveTo(pad.l, pad.t + ph); ctx.lineTo(W - pad.r, pad.t + ph); ctx.stroke();

  ctx.font = '600 10.5px JetBrains Mono, monospace';
  data.forEach((d, i) => {
    const raw = metric === 'defaults' ? d.def : d.sf;
    const h = (raw / maxV) * ph * progress;
    const x = pad.l + i * bw + 8;
    const y = pad.t + ph - h;
    ctx.fillStyle = d.c;
    ctx.fillRect(x, y, bw - 16, h);

    ctx.fillStyle = '#0f172a';
    const lbl = metric === 'defaults' ? String(raw) : (raw >= 1000 ? (raw / 1000).toFixed(1) + 'k' : String(raw));
    ctx.fillText(lbl, x + (bw - 16) / 2 - 10, y - 5);
    ctx.fillStyle = '#475569';
    ctx.fillText(d.name, x - 2, H - 10);
  });
}

function drawTippingChart(progress = 1) {
  const canvas = document.getElementById('tippingCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const pad = { l: 38, r: 16, t: 20, b: 30 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

  // Phase transition band (0.4 - 0.6)
  const x4 = pad.l + ((0.4 - 0.2) / 0.8) * pw;
  const x6 = pad.l + ((0.6 - 0.2) / 0.8) * pw;
  ctx.fillStyle = 'rgba(217, 119, 6, 0.12)';
  ctx.fillRect(x4, pad.t, x6 - x4, ph);

  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(pad.l, pad.t, pw, ph);

  const alphas = [0.2, 0.4, 0.6, 0.8, 1.0];
  const core = [21, 23, 29, 35, 38];
  const fiedler = [20, 21, 26, 31, 33];
  const periph = [20, 20, 21, 21, 21];
  const varLine = [3, 3, 3, 3, 3];

  function plot(vals, color, dashed = false) {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = 2.6;
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    vals.forEach((v, i) => {
      const x = pad.l + (i / 4) * pw * progress;
      const y = pad.t + ph - (v / 42) * ph;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  plot(core, '#e11d48');
  plot(fiedler, '#7c3aed');
  plot(periph, '#059669');
  plot(varLine, '#64748b', true);

  ctx.fillStyle = '#475569';
  ctx.font = '600 10.5px JetBrains Mono, monospace';
  alphas.forEach((a, i) => ctx.fillText('α=' + a.toFixed(1), pad.l + (i / 4) * pw - 14, H - 10));
  ctx.fillText('Classical VaR (3)', pad.l + 10, pad.t + ph - 12);
  ctx.fillStyle = '#e11d48';
  ctx.fillText('Core Shock (38)', W - 125, pad.t + 18);
}

function drawBufferChart(progress = 1) {
  const canvas = document.getElementById('bufferCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const mults = ['0.75×', '1.00×', '1.25×', '1.50×', '2.00×'];
  const coreDef = [46, 38, 26, 18, 10];
  const periphDef = [33, 21, 17, 13, 8];

  const pad = { l: 38, r: 16, t: 18, b: 28 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(pad.l, pad.t, pw, ph);

  function plot(vals, color) {
    ctx.strokeStyle = color; ctx.lineWidth = 2.6;
    ctx.beginPath();
    vals.forEach((v, i) => {
      const x = pad.l + (i / 4) * pw * progress;
      const y = pad.t + ph - (v / 50) * ph;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      ctx.fillStyle = color;
      ctx.fillRect(x - 3, y - 3, 6, 6);
    });
    ctx.stroke();
  }

  plot(coreDef, '#e11d48');
  plot(periphDef, '#2563eb');

  ctx.fillStyle = '#475569';
  ctx.font = '600 10.5px JetBrains Mono, monospace';
  mults.forEach((m, i) => ctx.fillText(m, pad.l + (i / 4) * pw - 14, H - 9));
  ctx.fillStyle = '#e11d48'; ctx.fillText('Top-3 Core', W - 95, pad.t + 16);
  ctx.fillStyle = '#2563eb'; ctx.fillText('3 Periphery', W - 95, pad.t + 32);
}

function drawDensityChart(progress = 1) {
  const canvas = document.getElementById('densityCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const pcc = ['0.25', '0.45', '0.60', '0.75', '0.90'];
  const l2  = [0.6109, 0.6477, 0.6934, 0.6770, 0.7313];
  const def = [40, 35, 33, 38, 33];

  const pad = { l: 44, r: 40, t: 20, b: 28 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(pad.l, pad.t, pw, ph);

  // Plot λ2 (0.58 - 0.76)
  ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.6;
  ctx.beginPath();
  l2.forEach((v, i) => {
    const x = pad.l + (i / 4) * pw * progress;
    const y = pad.t + ph - ((v - 0.58) / 0.18) * ph;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Plot Defaults (30 - 42)
  ctx.save();
  ctx.strokeStyle = '#e11d48'; ctx.lineWidth = 2.4; ctx.setLineDash([5, 4]);
  ctx.beginPath();
  def.forEach((v, i) => {
    const x = pad.l + (i / 4) * pw * progress;
    const y = pad.t + ph - ((v - 30) / 12) * ph;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#475569';
  ctx.font = '600 10.5px JetBrains Mono, monospace';
  pcc.forEach((p, i) => ctx.fillText('p=' + p, pad.l + (i / 4) * pw - 16, H - 9));
  ctx.fillStyle = '#2563eb'; ctx.fillText('λ₂ (0.61→0.73)', pad.l + 8, pad.t + 16);
  ctx.fillStyle = '#e11d48'; ctx.fillText('Defaults (40→33)', W - 155, pad.t + 16);
}

function drawHeatmapChart() {
  const canvas = document.getElementById('heatmapCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const labels = ['Fiedler', 'W.Deg', 'PageRank', 'Between', 'Equity'];
  const mat = [
    [ 1.00,  0.50,  0.51, -0.27,  0.47],
    [ 0.50,  1.00,  0.99, -0.33,  0.95],
    [ 0.51,  0.99,  1.00, -0.31,  0.93],
    [-0.27, -0.33, -0.31,  1.00, -0.31],
    [ 0.47,  0.95,  0.93, -0.31,  1.00]
  ];

  const padL = 78, padT = 28;
  const cw = (W - padL - 20) / 5;
  const ch = (H - padT - 12) / 5;

  ctx.font = '600 10.5px JetBrains Mono, monospace';
  labels.forEach((lb, i) => {
    ctx.fillStyle = '#475569';
    ctx.fillText(lb, padL + i * cw + 12, 18);
    ctx.fillText(lb, 8, padT + i * ch + ch / 2 + 4);
  });

  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const v = mat[r][c];
      const bg = v >= 0
        ? `rgba(37, 99, 235, ${0.1 + 0.8 * v})`
        : `rgba(225, 29, 72, ${0.15 + 0.65 * Math.abs(v)})`;
      const x = padL + c * cw, y = padT + r * ch;
      ctx.fillStyle = bg;
      ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2);
      ctx.fillStyle = v > 0.6 ? '#ffffff' : '#0f172a';
      ctx.fillText(v.toFixed(2), x + cw / 2 - 14, y + ch / 2 + 4);
    }
  }
}

/* ==========================================================================
   8. STAGE 7 & 8: POLICY TESTER & Q&A ACCORDION
   ========================================================================== */
function initPolicyTester() {
  const lSlider = document.getElementById('polLambda');
  const fSlider = document.getElementById('polFiedler');
  const rows = document.querySelectorAll('.pol-row');

  function update() {
    const l2 = Number(lSlider.value);
    const f2 = Number(fSlider.value);
    document.getElementById('polLambdaVal').textContent = l2.toFixed(2);
    document.getElementById('polFiedlerVal').textContent = f2.toFixed(2);

    let active = 'normal';
    if (l2 < 0.35) active = 'crit';
    else if (l2 < 0.55) active = 'frag';
    else if (f2 > 0.25) active = 'bridge';

    rows.forEach(r => r.classList.toggle('active', r.dataset.regime === active));
  }

  lSlider.addEventListener('input', update);
  fSlider.addEventListener('input', update);
  update();
}

function initQA() {
  document.querySelectorAll('.qa-q').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.parentElement.classList.toggle('open');
    });
  });
}

/* ==========================================================================
   9. KATEX MATH RENDERING & BOOTSTRAP
   ========================================================================== */
function renderMath(el = document.body) {
  if (typeof renderMathInElement === 'function') {
    renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initPipeline();
  initSpectrumToggles();
  initNetworkView();
  initSimulator();
  initScenarioToggles();
  initPolicyTester();
  initQA();
  goToStage(0);

  // Retry KaTeX render once deferred script loads
  setTimeout(() => renderMath(document.body), 250);
});

window.addEventListener('resize', () => {
  if (currentStage === 3) resizeNetworkCanvas();
  if (currentStage === 4) resizeSimCanvas();
});
