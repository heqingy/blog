/* ============================================================================
 * 00012_rubik_layer.js
 * Compact 3D Canvas Rubik's Cube Layer-by-Layer (层先法) Subgroup-Reduction Demo
 * Powered by the exact CubeCore + Software 3D Canvas Renderer from rubik-beginner.html.
 * ============================================================================ */
(() => {
  'use strict';

  /* ---------- CubeCore (adapted directly from rubik-beginner.html) ---------- */
  const NORMAL = { R: [1, 0, 0], L: [-1, 0, 0], U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1] };
  const DEFS = {
    U: [1, [1], -1], D: [1, [-1], 1], E: [1, [0], 1], y: [1, [-1, 0, 1], -1],
    R: [0, [1], -1], L: [0, [-1], 1], M: [0, [0], 1], x: [0, [-1, 0, 1], -1],
    F: [2, [1], -1], B: [2, [-1], 1], S: [2, [0], -1], z: [2, [-1, 0, 1], -1],
  };
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  const faceOfNormal = (n) => {
    for (const k in NORMAL) {
      const m = NORMAL[k];
      if (m[0] === n[0] && m[1] === n[1] && m[2] === n[2]) return k;
    }
    return null;
  };

  function rotMat(axis, q) {
    const a = ((q % 4) + 4) % 4;
    const c = [1, 0, -1, 0][a], s = [0, 1, 0, -1][a];
    if (axis === 0) return [1, 0, 0, 0, c, -s, 0, s, c];
    if (axis === 1) return [c, 0, s, 0, 1, 0, -s, 0, c];
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }
  const mulMat = (A, B) => {
    const C = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
    return C;
  };
  const mulVec = (A, v) => [
    A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
    A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
    A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
  ];
  const T3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
  function rotF(axis, deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    if (axis === 0) return [1, 0, 0, 0, c, -s, 0, s, c];
    if (axis === 1) return [c, 0, s, 0, 1, 0, -s, 0, c];
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  const key = (p) => p[0] + ',' + p[1] + ',' + p[2];
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function solved() {
    const cubies = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const home = [x, y, z];
      const stickers = [];
      if (x) stickers.push(x > 0 ? 'R' : 'L');
      if (y) stickers.push(y > 0 ? 'U' : 'D');
      if (z) stickers.push(z > 0 ? 'F' : 'B');
      cubies.push({ home, pos: home.slice(), rot: ID.slice(), stickers, id: cubies.length });
    }
    return cubies;
  }
  const clone = (st) => st.map((c) => ({ ...c, pos: c.pos.slice(), rot: c.rot.slice() }));

  function parse(str) {
    if (!str) return [];
    const tokens = str.replace(/[’′]/g, "'").trim().split(/\s+/).filter(Boolean);
    return tokens.map((tok) => {
      const f = tok[0];
      let q = 1;
      if (tok.includes('2')) q = 2;
      else if (tok.includes("'")) q = -1;
      return { f, q, text: tok.replace(/'/g, '′') };
    });
  }
  function fmt(m) {
    if (m.q === 1) return m.f;
    if (m.q === -1) return m.f + "'";
    return m.f + '2';
  }
  const invert = (moves) => moves.slice().reverse().map((m) => ({ f: m.f, q: -m.q, text: fmt({ f: m.f, q: -m.q }).replace(/'/g, '′') }));
  function moveInfo(m) {
    const d = DEFS[m.f];
    return { axis: d[0], layers: d[1], q: d[2] * m.q };
  }
  function apply(st, moves) {
    for (const m of moves) {
      const { axis, layers, q } = moveInfo(m);
      const R = rotMat(axis, q);
      for (const c of st) {
        if (layers.includes(c.pos[axis])) {
          c.pos = mulVec(R, c.pos);
          c.rot = mulMat(R, c.rot);
        }
      }
    }
    return st;
  }

  const MASKS = {
    full: () => true,
    f1l: (c) => c.stickers.length === 1 || c.stickers.includes('D'),
    f2l: (c) => c.stickers.length === 1 || !c.stickers.includes('U'),
  };

  /* ---------- 3D Canvas Renderer (same aesthetic as rubik-beginner.html) ---------- */
  const COL = {
    U: [255, 210, 0], D: [250, 250, 248], F: [200, 22, 52],
    B: [255, 106, 0], R: [0, 160, 92], L: [0, 82, 190], X: [162, 156, 148],
  };
  const BODY = [28, 26, 25];
  const LIGHT = norm([-0.42, 0.78, 0.62]);

  function shade(rgb, k) {
    return 'rgb(' + rgb.map((v) => Math.round(v * k)).join(',') + ')';
  }

  const FACES = (() => {
    const defs = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const ins = 0.075, half = 0.5 - ins, rad = 0.135, seg = 4;
    const round = [];
    const cs = [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]];
    for (const [sx, sy, a0] of cs) {
      for (let i = 0; i <= seg; i++) {
        const a = (a0 + (90 * i) / seg) * Math.PI / 180;
        round.push([sx * (half - rad) + rad * Math.cos(a), sy * (half - rad) + rad * Math.sin(a)]);
      }
    }
    return defs.map(([n, t1, t2]) => {
      const P = (u, v) => [0.5 * n[0] + u * t1[0] + v * t2[0], 0.5 * n[1] + u * t1[1] + v * t2[1], 0.5 * n[2] + u * t1[2] + v * t2[2]];
      return { n, face: faceOfNormal(n), quad: [P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)], round: round.map(([u, v]) => P(u, v)) };
    });
  })();

  class RubikCanvas {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.state = solved();
      this.pitch = 26;
      this.yaw = -36;
      this.mask = MASKS.full;
      this.anim = null;
      this.gen = 0;
      this.D = 8.4;
      this.W = 0;
      this.H = 0;
    }
    setMask(name) { this.mask = MASKS[name] || MASKS.full; }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
      if (W !== this.W || H !== this.H) { this.canvas.width = W; this.canvas.height = H; this.W = W; this.H = H; }
      return true;
    }
    view() { return mulMat(rotF(0, this.pitch), rotF(1, this.yaw)); }
    project(w) {
      const s = this.f / (this.D - w[2]);
      return [this.cx + w[0] * s, this.cy - w[1] * s];
    }
    draw() {
      if (!this.W && !this.resize()) return;
      const ctx = this.ctx, W = this.W, H = this.H;
      const S = Math.min(W, H);
      this.f = S * 0.5 * 0.80 * (this.D - 1.7) / 2.55;
      this.cx = W / 2;
      this.cy = H / 2 - S * 0.02;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const g = ctx.createRadialGradient(this.cx, this.cy + S * 0.40, 1, this.cx, this.cy + S * 0.40, S * 0.35);
      g.addColorStop(0, 'rgba(35,28,20,0.20)');
      g.addColorStop(1, 'rgba(35,28,20,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(this.cx, this.cy + S * 0.40);
      ctx.scale(1, 0.22);
      ctx.translate(-this.cx, -(this.cy + S * 0.40));
      ctx.beginPath();
      ctx.arc(this.cx, this.cy + S * 0.40, S * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const V = this.view();
      const eyeC = mulVec(T3(V), [0, 0, this.D]);
      const a = this.anim;
      let groups;
      if (!a) {
        groups = [{ cubies: this.state, M: V, eye: eyeC, moving: false }];
      } else {
        const A = rotF(a.axis, a.angle), MA = mulMat(V, A), eyeA = mulVec(T3(A), eyeC);
        if (a.layers.length === 3) {
          groups = [{ cubies: this.state, M: MA, eye: eyeA, moving: true }];
        } else {
          const ea = eyeC[a.axis];
          groups = [-1, 0, 1].sort((s1, s2) => Math.abs(s2 - ea) - Math.abs(s1 - ea)).map((s) => {
            const m = a.layers.includes(s);
            return { cubies: this.state.filter((c) => c.pos[a.axis] === s), M: m ? MA : V, eye: m ? eyeA : eyeC, moving: m };
          });
        }
      }
      const occ = { true: new Set(), false: new Set() };
      for (const gr of groups) for (const c of gr.cubies) occ[gr.moving].add(key(c.pos));
      ctx.lineJoin = 'round';
      for (const gr of groups) {
        const e = gr.eye;
        const d = (p) => Math.abs(p[0] - e[0]) + Math.abs(p[1] - e[1]) + Math.abs(p[2] - e[2]);
        const list = gr.cubies.slice().sort((p, q) => d(q.pos) - d(p.pos));
        for (const c of list) this.drawCubie(c, gr, occ[gr.moving]);
      }
    }
    drawCubie(c, gr, occ) {
      const ctx = this.ctx;
      const RM = mulMat(gr.M, c.rot), PM = mulVec(gr.M, c.pos);
      const tw = (q) => [
        PM[0] + RM[0] * q[0] + RM[1] * q[1] + RM[2] * q[2],
        PM[1] + RM[3] * q[0] + RM[4] * q[1] + RM[5] * q[2],
        PM[2] + RM[6] * q[0] + RM[7] * q[1] + RM[8] * q[2],
      ];
      const e = gr.eye;
      for (const F of FACES) {
        const N = mulVec(c.rot, F.n);
        if (occ.has(key([c.pos[0] + N[0], c.pos[1] + N[1], c.pos[2] + N[2]]))) continue;
        const fc = [c.pos[0] + 0.5 * N[0], c.pos[1] + 0.5 * N[1], c.pos[2] + 0.5 * N[2]];
        if (N[0] * (e[0] - fc[0]) + N[1] * (e[1] - fc[1]) + N[2] * (e[2] - fc[2]) <= 1e-6) continue;
        const nv = mulVec(gr.M, N);
        const lam = Math.max(0, nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2]);
        const k = 0.58 + 0.42 * lam;
        const quad = F.quad.map((q) => this.project(tw(q)));
        ctx.beginPath();
        ctx.moveTo(quad[0][0], quad[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(quad[i][0], quad[i][1]);
        ctx.closePath();
        const body = shade(BODY, 0.75 + 0.35 * lam);
        ctx.fillStyle = body;
        ctx.fill();
        ctx.strokeStyle = body;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const h = c.stickers.includes(F.face) ? F.face : null;
        if (!h) continue;
        const show = this.mask(c, h);
        const col = show ? COL[h] : COL.X;
        const poly = F.round.map((q) => this.project(tw(q)));
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
        ctx.closePath();
        ctx.fillStyle = shade(col, show ? k : 0.52 + 0.48 * k);
        ctx.fill();
      }
    }
    animate(move, ms) {
      const { axis, layers, q } = moveInfo(move);
      const gen = ++this.gen;
      return new Promise((resolve) => {
        if (ms <= 0) { apply(this.state, [move]); this.anim = null; this.draw(); resolve(true); return; }
        const t0 = performance.now();
        this.anim = { axis, layers, angle: 0 };
        const step = (now) => {
          if (gen !== this.gen) { resolve(false); return; }
          const t = Math.min(1, (now - t0) / ms);
          this.anim.angle = q * 90 * ease(t);
          if (t < 1) { this.draw(); requestAnimationFrame(step); }
          else { this.anim = null; apply(this.state, [move]); this.draw(); resolve(true); }
        };
        requestAnimationFrame(step);
      });
    }
    cancel() { this.gen++; this.anim = null; }
  }

  /* ---------- Layer-by-Layer Demo Controller ---------- */
  function initRubikLayerDemo() {
    const canvas = document.getElementById('rubikLayerCanvas');
    if (!canvas) return;

    const renderer = new RubikCanvas(canvas);
    let focusMaskMode = false;

    // Mathematically verified 3-phase layer-by-layer sequence (built backwards from solved):
    // Phase 1 (Bottom Layer F1L): White cross drops + bottom corners insert -> white layer 100% solved!
    // Phase 2 (Middle Layer F2L): Two 2nd-layer edge insertions (preserves bottom layer 100%!)
    // Phase 3 (Top Layer LL): Yellow cross (F R U R' U' F') -> Fish 1 (R' U' R U' R' U2 R) -> 3-edge cycle -> 100% SOLVED!
    const PHASES = [
      {
        id: 1,
        name: '① 锁死底层（白十字 + 四个底角）',
        alg: "U F2 U R2 U R U' R' F' U' F",
        mask: 'f1l',
        desc: '先把最底层的白十字和四个白角归位（对应滑块拼图先锁死最远的首行），状态空间从 4.3×10¹⁹ 骤降到约 1.7 × 10⁹。',
      },
      {
        id: 2,
        name: '② 锁死中层（前两层归位）',
        alg: "U R U' R' U' F' U F U2 U' L' U L U F U' F'",
        mask: 'f2l',
        desc: '用「远切回回 + 接孩子放学」把第二层棱块塞入槽位，做完后底层丝毫不乱，前两层彻底锁死（剩余仅 62,208 种顶层状态）。',
      },
      {
        id: 3,
        name: '③ 顶层微扰（黄十字 → 小鱼 1 + y2 + 小鱼 2）',
        alg: "F R U R' U' F' R' U' R U' R' U2 R y2 F U F' U F U2 F' y2",
        mask: 'full',
        desc: '只用对前两层「扰动为零」的顶层公式：先翻出黄十字，再用「小鱼 1 + 转半圈 + 小鱼 2」微调顶面与顶棱——全盘复原！',
      },
    ];

    const phaseMoves = PHASES.map((p) => parse(p.alg));
    const allMoves = phaseMoves.flat();

    // Compute exact phase checkpoints by working backwards from solved()
    const stateAt = [];
    const s0 = apply(solved(), invert(allMoves));
    stateAt.push(clone(s0));
    let cur = clone(s0);
    for (const mvs of phaseMoves) {
      cur = apply(clone(cur), mvs);
      stateAt.push(clone(cur));
    }

    let currentPhase = 0; // 0=scrambled, 1=after bottom, 2=after middle, 3=solved
    let runToken = 0;

    const badgeEl = document.getElementById('rkPhaseBadge');
    const moveEl = document.getElementById('rkMoveText');
    const noteEl = document.getElementById('rkNarration');
    const maskBtn = document.getElementById('rkMaskBtn');
    const ladders = [0, 1, 2, 3].map((i) => document.getElementById('rkLad' + i));

    function syncMask(phaseIdx) {
      if (!focusMaskMode) {
        renderer.setMask('full');
      } else {
        renderer.setMask(phaseIdx === 1 ? 'f1l' : phaseIdx === 2 ? 'f2l' : 'full');
      }
    }

    function updateUI(phaseIdx, moveText, customNote) {
      currentPhase = phaseIdx;
      ladders.forEach((el, i) => {
        if (!el) return;
        el.classList.toggle('active', i === phaseIdx);
        el.classList.toggle('done', i < phaseIdx && phaseIdx > 0);
      });
      const titles = [
        '打乱状态 · 4.3×10¹⁹ 种可能',
        '阶段 ① · 底层已锁死（F1L）',
        '阶段 ② · 前两层已锁死（F2L）',
        '阶段 ③ · 顶层微扰收尾 · 复原！',
      ];
      if (badgeEl) badgeEl.textContent = titles[phaseIdx];
      if (moveEl) moveEl.textContent = moveText || '拖动魔方可 360° 查看各层';
      if (noteEl) {
        noteEl.textContent = customNote || (
          phaseIdx === 0
            ? '点击「一键演示层先法」或下方阶段按钮，看魔方如何像滑块拼图一样逐层锁死。'
            : PHASES[phaseIdx - 1].desc
        );
      }
    }

    function jumpTo(phaseIdx) {
      runToken++;
      renderer.cancel();
      renderer.state = clone(stateAt[phaseIdx]);
      syncMask(phaseIdx);
      renderer.draw();
      updateUI(phaseIdx, phaseIdx === 3 ? '✅ 六面完整复原' : '拖动魔方可 360° 查看各层');
    }

    async function playPhase(phaseNum, token) {
      const idx = phaseNum - 1;
      const p = PHASES[idx];
      const moves = phaseMoves[idx];
      syncMask(phaseNum);
      updateUI(phaseNum, `正在执行：${p.name}`, p.desc);
      for (let i = 0; i < moves.length; i++) {
        if (token !== runToken) return false;
        const m = moves[i];
        if (moveEl) moveEl.textContent = `${p.name} · 第 ${i + 1}/${moves.length} 步：${m.text}`;
        const ms = Math.abs(m.q) === 2 ? 290 : 215;
        const ok = await renderer.animate(m, ms);
        if (!ok || token !== runToken) return false;
        await new Promise((r) => setTimeout(r, 45));
      }
      return true;
    }

    async function runAll() {
      const token = ++runToken;
      renderer.cancel();
      renderer.state = clone(stateAt[0]);
      syncMask(0);
      renderer.draw();
      updateUI(0, '从打乱态开始逐层归约…');
      await new Promise((r) => setTimeout(r, 320));

      for (let p = 1; p <= 3; p++) {
        if (token !== runToken) return;
        const ok = await playPhase(p, token);
        if (!ok) return;
        if (p < 3) await new Promise((r) => setTimeout(r, 650));
      }
      if (token === runToken) {
        syncMask(3);
        renderer.draw();
        updateUI(3, '✅ 层先法全流程完成（4.3×10¹⁹ → 1）');
      }
    }

    async function runSinglePhase(phaseNum) {
      const token = ++runToken;
      renderer.cancel();
      renderer.state = clone(stateAt[phaseNum - 1]);
      syncMask(phaseNum);
      renderer.draw();
      const ok = await playPhase(phaseNum, token);
      if (ok && token === runToken) {
        updateUI(phaseNum, phaseNum === 3 ? '✅ 六面完整复原！' : `✅ ${PHASES[phaseNum - 1].name} 完成`);
      }
    }

    // Orbit dragging on canvas
    let drag = null;
    canvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      renderer.yaw += (ev.clientX - drag.x) * 0.45;
      renderer.pitch = Math.max(-85, Math.min(85, renderer.pitch + (ev.clientY - drag.y) * 0.45));
      drag.x = ev.clientX;
      drag.y = ev.clientY;
      if (!renderer.anim) renderer.draw();
    });
    const endDrag = (ev) => { if (drag && ev.pointerId === drag.id) drag = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('dblclick', () => {
      renderer.pitch = 26;
      renderer.yaw = -36;
      if (!renderer.anim) renderer.draw();
    });

    // ResizeObserver wrapped in rAF to avoid ResizeObserver loop warnings
    new ResizeObserver(() => {
      requestAnimationFrame(() => {
        if (renderer.resize() && !renderer.anim) renderer.draw();
      });
    }).observe(canvas.parentElement);

    // Wire buttons
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('rkRunAll', runAll);
    on('rkReset', () => jumpTo(0));
    on('rkStep1', () => runSinglePhase(1));
    on('rkStep2', () => runSinglePhase(2));
    on('rkStep3', () => runSinglePhase(3));
    if (maskBtn) {
      maskBtn.addEventListener('click', () => {
        focusMaskMode = !focusMaskMode;
        maskBtn.textContent = focusMaskMode ? '🎯 聚焦当前层：开' : '🎨 聚焦当前层：关';
        syncMask(currentPhase);
        if (!renderer.anim) renderer.draw();
      });
    }
    ladders.forEach((el, i) => {
      if (!el) return;
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        if (i === 0) jumpTo(0);
        else runSinglePhase(i);
      });
    });

    // Initial render
    renderer.state = clone(stateAt[0]);
    requestAnimationFrame(() => {
      renderer.resize();
      renderer.draw();
    });
    updateUI(0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRubikLayerDemo);
  } else {
    initRubikLayerDemo();
  }
})();
