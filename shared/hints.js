/* 单动作提示。状态机不依赖 DOM；坐标和覆盖层只在 create 时接入。 */
(function (exports) {
  'use strict';

  function createState({ slug, hints, storage }) {
    const key = `hints:${slug}`;
    let enabled = true;
    const completed = new Set();
    const replay = new Set();
    try {
      if (storage === undefined) storage = globalThis.localStorage;
      const saved = JSON.parse(storage?.getItem(key) || '{}');
      enabled = saved?.enabled !== false;
      if (Array.isArray(saved?.completed)) {
        for (const hint of hints) if (saved.completed.includes(hint.id)) completed.add(hint.id);
      }
    } catch { /* 隐私模式或旧记录损坏时，仅在内存中记忆。 */ }

    function save() {
      try { storage?.setItem(key, JSON.stringify({ enabled, completed: [...completed] })); }
      catch { /* 存储配额不足不影响本次实验。 */ }
    }
    const seen = id => completed.has(id) && !replay.has(id);
    function complete(id) {
      if (seen(id) || !hints.some(h => h.id === id)) return;
      replay.delete(id);
      completed.add(id);
      save();
    }
    function setEnabled(on, mode) {
      if (enabled === !!on) return;
      enabled = !!on;
      replay.clear();
      // 主动重播只对当前模式生效，保留孩子在其他模式和下次访问的进度。
      if (enabled) for (const h of hints) if (!h.mode || h.mode === mode) replay.add(h.id);
      save();
    }
    function select(ctx) {
      if (!enabled || ctx.running || ctx.dragging || ctx.drawerOpen || ctx.interacting || ctx.hidden) return null;
      return hints.find(h => (!h.mode || h.mode === ctx.mode) && !seen(h.id) && (!h.when || h.when(ctx, seen))) || null;
    }
    function getState(ctx) {
      const h = select(ctx);
      return { enabled, staticVisible: enabled, completed: [...completed], visible: !!h,
        activeId: h?.id ?? null, type: h?.type ?? null, label: h?.label ?? null };
    }
    return { select, seen, complete, setEnabled, getState };
  }

  // 所有坐标均为视口 CSS 像素。锚点函数每次重新取元素，允许器材整组重绘。
  function rectAnchor(element) {
    const r = element?.getBoundingClientRect();
    if (!r?.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
  }
  function svgAnchor(element, x = 0, y = 0, radius = 0) {
    const m = element?.getScreenCTM();
    if (!m) return null;
    return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f,
      width: 2 * radius * Math.hypot(m.a, m.b), height: 2 * radius * Math.hypot(m.c, m.d) };
  }

  function createLayer(anchors) {
    const layer = document.createElement('div');
    layer.className = 'lab-hints';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = `<svg width="100%" height="100%" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <rect class="hint-glow"/>
      <path class="hint-path"/>
      <g class="hint-trail" fill="#ffc752"><circle r="6" opacity=".8"/><circle r="5" opacity=".55"/><circle r="4" opacity=".35"/><circle r="3" opacity=".18"/></g>
      <g class="hint-rings"><circle r="16"/><circle r="16"/></g>
      <g class="hint-finger"><g>
        <path d="M-5 22V5a5 5 0 0 1 10 0v10a5 5 0 0 1 9 2q6-2 8 4q7-1 7 7l-1 9q-1 6-7 9H6q-5-1-9-6l-11-14q-3-7 4-7Z" fill="#fffaf0" stroke="#ae7127" stroke-width="2"/>
        <path d="M5 15v6m9-4v6m8-2v4" stroke="#deb477" stroke-width="2"/>
      </g></g>
      <path class="hint-arrow" d="M-15 -6L-5 0L-15 6"/>
    </svg><span></span>`;
    document.body.appendChild(layer);
    // 样式离线缺失时，不能让无样式 SVG 占据页面或接收指针。
    if (getComputedStyle(layer).pointerEvents !== 'none') layer.hidden = true;
    const get = cls => layer.querySelector('.hint-' + cls);
    const path = get('path');
    const label = layer.querySelector('span');
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const move = (node, p, angle = 0) => node.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${angle})`);
    let active = null;
    let frame, started, length, geometry;

    function position(from, to, glow) {
      const ring = get('glow');
      const w = (glow.width || 28) + 10;
      const h = (glow.height || 28) + 10;
      for (const [key, val] of Object.entries({ x: glow.x - w / 2, y: glow.y - h / 2, width: w, height: h, rx: h / 2 })) {
        ring.setAttribute(key, val);
      }
      const left = Math.max(49, Math.min(innerWidth - 49, from.x));
      const above = from.y - from.height / 2 - 24;
      const below = from.y + from.height / 2 + (active.type === 'glow' ? 26 : 54);
      const top = active.below || above < 18 ? below : above;
      label.style.transform = `translate(${left}px,${top}px) translate(-50%,-50%)`;
      move(get('rings'), to);
      if (!active.to) {
        move(get('finger'), { x: from.x, y: from.y + 9 }, -18);
        move(get('arrow'), { x: from.x, y: from.y + from.height / 2 + 5 }, -90);
        return;
      }

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      // 圆弧从摆的最低点出发，弦长与上升高度确定半径。
      const r = (dx * dx + dy * dy) / (2 * Math.abs(dy));
      const arc = active.type === 'arc' && Number.isFinite(r);
      const command = arc ? `A${r} ${r} 0 0 ${dx < 0 ? 1 : 0}` : 'L';
      const d = `M${from.x} ${from.y}${command} ${to.x} ${to.y}`;
      if (path.getAttribute('d') !== d) {
        path.setAttribute('d', d);
        length = path.getTotalLength();
      }
      const end = path.getPointAtLength(Math.max(0, length - 6));
      move(get('arrow'), to, Math.atan2(to.y - end.y, to.x - end.x) * 180 / Math.PI);
    }
    function draw(now) {
      const from = anchors[active.from]?.();
      const to = active.to ? anchors[active.to]?.() : from;
      const glow = active.glow && active.glow !== active.to ? anchors[active.glow]?.() : to;
      layer.classList.toggle('visible', !!(from && to && glow));
      if (!from || !to || !glow) return;
      // 每帧重新取锚点，只有布局真的改变才改写路径和描边。
      const key = [innerWidth, from.x, from.y, from.height, to.x, to.y, glow.x, glow.y, glow.width, glow.height].join();
      if (key !== geometry) {
        position(from, to, glow);
        geometry = key;
      }
      if (!active.to || reduced?.matches) return;
      const phase = ((now - started) % 2400) / 2400;
      const t = Math.max(0, Math.min(1, (phase - .14) / .58));
      const progress = t * t * (3 - 2 * t);
      const finger = get('finger');
      move(finger, path.getPointAtLength(length * progress), -18);
      finger.style.opacity = Math.max(0, Math.min(1, phase * 12, (.92 - phase) * 8));
      const trail = get('trail');
      trail.style.opacity = Math.sin(Math.PI * t);
      const spacing = Math.min(12, length / 7);
      Array.from(trail.children).forEach((dot, i) => move(dot, path.getPointAtLength(Math.max(0, length * progress - spacing * (i + 1)))));
    }
    function tick(now) {
      draw(now);
      frame = requestAnimationFrame(tick);
    }
    function show(next) {
      if (active === next || layer.hidden) return;
      cancelAnimationFrame(frame);
      active = next;
      layer.classList.remove('visible');
      if (!next) return;
      geometry = null;
      layer.dataset.type = next.type;
      layer.dataset.hint = next.id;
      label.textContent = next.label;
      get('finger').style.opacity = '';
      started = performance.now();
      tick(started);
    }
    return { show, available: !layer.hidden, destroy() { show(null); layer.remove(); } };
  }

  function create({ slug, hints, anchors, context, storage }) {
    const state = createState({ slug, hints, storage });
    const layer = createLayer(anchors);
    const pointers = new Set();
    let quiet = false;
    let timer;
    function current() {
      const ctx = context();
      return { ...ctx, interacting: ctx.interacting || quiet || pointers.size > 0,
        hidden: ctx.hidden || document.hidden || !layer.available };
    }
    const refresh = () => layer.show(state.select(current()));
    function silence(event) {
      if (event.type === 'blur' && event.target !== window) return;
      if (event.type === 'pointerdown') pointers.add(event.pointerId);
      if (event.type === 'pointerup' || event.type === 'pointercancel') pointers.delete(event.pointerId);
      if (event.type === 'blur' || document.hidden) pointers.clear();
      quiet = true;
      clearTimeout(timer);
      refresh();
      timer = setTimeout(() => { quiet = false; refresh(); }, 150);
    }
    const events = ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'blur'];
    for (const name of events) window.addEventListener(name, silence, true);
    document.addEventListener('visibilitychange', silence);
    return {
      refresh,
      seen: state.seen,
      complete(id) { state.complete(id); refresh(); },
      setEnabled(on) { state.setEnabled(on, context().mode); refresh(); },
      getState: () => state.getState(current()),
      destroy() {
        clearTimeout(timer);
        for (const name of events) window.removeEventListener(name, silence, true);
        document.removeEventListener('visibilitychange', silence);
        layer.destroy();
      }
    };
  }

  exports.createState = createState;
  exports.rectAnchor = rectAnchor;
  exports.svgAnchor = svgAnchor;
  exports.create = create;
  if (typeof window !== 'undefined') window.LabHints = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
