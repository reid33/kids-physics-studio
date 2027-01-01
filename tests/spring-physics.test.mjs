import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import K, { G, SPRINGS, mysteryMass, createSimulation, resetSimulation, stepExactSeconds } from '../lessons/05-spring/physics.js';
import lesson from '../lessons/05-spring/lesson.js';
import { createState } from '../shared/hints.js';

const directory = new URL('../lessons/05-spring/', import.meta.url);
const html = readFileSync(new URL('index.html', directory), 'utf8');
const close = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected} (误差 < ${tolerance})`);
const measure = params => stepExactSeconds(createSimulation(params), 6);

test('CJS 默认与 ESM 命名导出一致；空挂钩没有振动，拒绝非法参数', () => {
  assert.equal(createRequire(import.meta.url)('../lessons/05-spring/physics.js'), K);
  assert.equal(K.createSimulation, createSimulation);
  assert.deepEqual(SPRINGS, { soft: 125, stiff: 250 });
  assert.equal(G, 10);
  const empty = measure({ m: 0, x0: .15 });
  assert.ok(empty.settled);
  for (const field of ['x', 'v', 't', 'period', 'fGravity', 'fSpring', 'netForce']) assert.equal(empty[field], 0);
  for (const invalid of [{ m: -1 }, { m: 1.5 }, { m: 4 }, { springType: 'constructor' }, { x0: NaN },
    { x0: -.1 }, { damping: 'yes' }, { zeta: -.1 }, { zeta: 1 }]) assert.throws(() => createSimulation(invalid), RangeError);
  for (const dt of [-1, NaN, Infinity]) assert.throws(() => stepExactSeconds(empty, dt), RangeError);
});

test('1 · 胡克定律：软弹簧 1/2/3 kg 停稳伸长 8/16/24 cm，重复测量不重复记点', () => {
  const sim = createSimulation();
  for (const m of [1, 2, 3, 1]) {
    resetSimulation(sim, { m });
    assert.equal(sim.netForce, m * 10);
    assert.equal(sim.settled, false);
    stepExactSeconds(sim, 5);
    assert.equal(sim.k, 125);
    close(sim.x * 100, 8 * m, .05);
    assert.equal(sim.fSpring, sim.fGravity);
    assert.equal(sim.netForce, 0);
    assert.equal(sim.v, 0);
    assert.ok(sim.settled && sim.finished);
  }
  assert.deepEqual(sim.measurements.map(p => [p.extensionCm, p.force]), [[8, 10], [16, 20], [24, 30]]);
});

test('2 · 同挂 2 kg：硬弹簧只伸长软弹簧的一半；两种刚度独立记点', () => {
  const sim = measure({ m: 2 });
  const soft = sim.extensionCm;
  assert.equal(soft, 16);
  resetSimulation(sim, { springType: 'stiff' });
  stepExactSeconds(sim, 5);
  assert.equal(sim.extensionCm, 8);
  assert.equal(soft, sim.extensionCm * 2);
  assert.deepEqual(sim.measurements.map(p => [p.k, p.m]), [[125, 2], [250, 2]]);
  for (const m of [1, 2, 3]) assert.equal(measure({ springType: 'stiff', m }).extensionCm, m * 4);
});

test('3 · 无阻尼：一周期精确返回，任意相位机械能守恒、受力换向、过平衡点不记点', () => {
  const x0 = .22, m = 2;
  const sim = createSimulation({ m, x0, damping: false });
  const period = 2 * Math.PI * Math.sqrt(2 / 125);
  close(sim.period, .7948, .00005);
  close(sim.period, period);
  const energy = () => .5 * m * sim.v ** 2 + .5 * sim.k * (sim.x - sim.xEq) ** 2;
  const initialEnergy = energy();
  assert.ok(sim.netForce < 0);
  stepExactSeconds(sim, period / 4);
  close(sim.x, .16);
  close(sim.netForce, 0);
  assert.ok(sim.v < 0);
  stepExactSeconds(sim, period / 4);
  close(sim.x, .10);
  assert.ok(sim.netForce > 0);
  stepExactSeconds(sim, period / 2);
  close(sim.x, x0, 1e-6);
  close(sim.v, 0);
  for (let i = 1; i <= 200; i++) {
    stepExactSeconds(sim, i / 173);
    close(energy(), initialEnergy, 1e-12);
    close(sim.fSpring, 125 * sim.x);
  }
  assert.equal(sim.settled, false);
  assert.equal(sim.measurements.length, 0);
});

test('压缩区受力：大振幅无阻尼运动跨过原长，两侧合力都等于质量乘解析加速度', () => {
  const m = 2, x0 = .22;
  const sim = createSimulation({ springType: 'stiff', m, x0, damping: false });
  const omega = Math.sqrt(250 / m);
  let compressed = false;
  for (let i = 0; i <= 80; i++) {
    const phase = i * Math.PI / 40;
    stepExactSeconds(sim, phase / omega - sim.t);
    const a = -(omega ** 2) * (x0 - .08) * Math.cos(phase);
    close(sim.netForce, m * a, 1e-9);
    close(sim.fSpring, 250 * sim.x, 1e-9);
    if (sim.x < 0) {
      compressed = true;
      assert.ok(sim.fSpring < 0 && sim.netForce > sim.fGravity);
    }
  }
  assert.ok(compressed);
});

test('4 · 轻阻尼：3 s 内进入 1 mm 平衡误差带，位移和速度双达标才定格，跨帧步进等价', () => {
  const sim = createSimulation({ m: 2, x0: 0 });
  const w = Math.sqrt(125 / 2), a = .48 * w, b = w * Math.sqrt(1 - .48 ** 2);
  for (const t of [.1, .85, 1.2, 1.6]) {
    stepExactSeconds(sim, t - sim.t);
    close(sim.x, .16 - .16 * Math.exp(-a * t) * (Math.cos(b * t) + a / b * Math.sin(b * t)));
    close(sim.v, .16 * Math.exp(-a * t) * w ** 2 / b * Math.sin(b * t));
  }
  close(sim.extensionCm, 16, .1);
  assert.equal(sim.outcome, 'balanced');
  assert.equal(sim.settled, false);
  assert.deepEqual(sim.measurements, []);
  const before = createSimulation({ m: 2 });
  stepExactSeconds(before, sim.tEnd - 1e-6);
  assert.ok(Math.abs(before.x - .16) >= .0005 || Math.abs(before.v) >= .002);
  stepExactSeconds(sim, 3 - sim.t);
  assert.ok(sim.settled && sim.t < 3);
  assert.equal(sim.outcome, 'balanced');
  assert.equal(sim.x, .16);
  assert.equal(sim.v, 0);
  assert.deepEqual(sim, stepExactSeconds(before, 1e-5));
  assert.deepEqual(sim, measure({ m: 2 }));
});

test('5 · 改变质量和刚度，振动周期分别按 √m 和 1/√k 缩放', () => {
  const period = (m, springType) => createSimulation({ m, springType, damping: false }).period;
  close(period(2, 'stiff'), period(2, 'soft') / Math.sqrt(2));
  close(period(3, 'soft'), period(1, 'soft') * Math.sqrt(3));
});

test('6 · 称重：神秘砝码软簧 20 cm、硬簧 10 cm，都对应 25 N 和 2.5 kg', () => {
  assert.equal(mysteryMass, 2.5);
  for (const [springType, cm] of [['soft', 20], ['stiff', 10]]) {
    const sim = measure({ m: 'mystery', springType });
    assert.equal(sim.mystery, true);
    assert.equal(sim.extensionCm, cm);
    assert.equal(sim.fGravity, 25);
    assert.equal(sim.fSpring / G, 2.5);
  }
});

test('五步反馈根据实际读数和显示开关变化，未测量、未作答或答错不报答案', () => {
  const { STEPS, feedback } = lesson;
  assert.deepEqual(STEPS.map(s => s.id), ['predict', 'measure', 'stiffness', 'bounce', 'challenge']);
  assert.ok(STEPS.every(s => s.goal && s.question && s.principle && s.misconception));
  assert.match(lesson.THEORY.flat().join(''), /9\.8 m\/s²/);
  assert.match(lesson.THEORY.flat().join(''), /阻尼比 0\.48/);
  const [predict, measurement, compare, bounce, mystery] = STEPS.map(s => createSimulation(s.preset));
  assert.equal(feedback(0, predict, 16), '');
  stepExactSeconds(predict, 5);
  assert.match(feedback(0, predict, 16), /猜对.*16 cm/);
  assert.doesNotMatch(feedback(0, predict, 12), /猜对/);
  for (const m of [1, 2, 3]) stepExactSeconds(resetSimulation(measurement, { m }), 5);
  assert.match(feedback(1, measurement), /24 cm.*直线/);
  assert.match(feedback(1, measurement, null, null, false), /打开/);
  stepExactSeconds(compare, 5);
  assert.match(feedback(2, compare), /8 cm.*换一根/);
  stepExactSeconds(resetSimulation(compare, { springType: 'soft' }), 5);
  assert.match(feedback(2, compare), /16 cm.*8 cm/);
  stepExactSeconds(bounce, .12);
  assert.match(feedback(3, bounce), /弹力.*重力/);
  assert.match(feedback(3, bounce, null, null, false, false), /显示受力/);
  assert.equal(feedback(4, mystery, null, 2.5), '');
  stepExactSeconds(mystery, 5);
  for (const choice of [null, 1.5, 3.5]) assert.doesNotMatch(feedback(4, mystery, null, choice), /2\.5|25 N|成功/);
  assert.match(feedback(4, mystery, null, 2.5), /成功.*25 N.*2\.5 kg/);
});

test('防剧透：猜想与质量只做整组 glow，挑战只提示松手、选质量，目标与选项顺序及读数无关', () => {
  const state = createState({ slug: lesson.SLUG, hints: lesson.HINTS, storage: null });
  const ctx = { mode: 'spring', stepId: 'predict' };
  const guess = state.select(ctx);
  assert.deepEqual([guess.type, guess.from, guess.to], ['glow', 'guesses', undefined]);
  assert.equal(state.select({ ...ctx, collapsed: true }), null);
  for (const prediction of [12, 16, 20]) assert.equal(state.select({ ...ctx, prediction }), null);
  ctx.stepId = 'challenge';
  assert.deepEqual(lesson.HINTS.filter(h => h.when(ctx) || h.when({ ...ctx, settled: true })).map(h => h.label), ['点松手', '选个质量']);
  assert.equal(state.select(ctx).from, 'play');
  assert.equal(state.select({ ...ctx, started: true }), null);
  for (const m of [1.5, 2.5, 3.5]) {
    const hint = state.select({ ...ctx, initial: { m }, extensionCm: m * 8, settled: true });
    assert.deepEqual([hint.type, hint.from, hint.to, hint.glow], ['glow', 'choices', undefined, undefined]);
    assert.equal(state.select({ ...ctx, settled: true, answer: m }), null);
  }
});

// 依 HTML 的实际顺序载入经典脚本。用缩放、平移后的坐标测试指针，手动推进播放时钟。
function mount({ shared = true } = {}) {
  const nodes = new Map(), saved = new Map();
  const get = id => nodes.get(id);
  const scale = .75;
  let tick, weights, hintFrame;
  function node(id) {
    const attrs = new Map(), classes = new Set();
    return {
      id, dataset: {}, style: {}, children: [], open: false, hidden: false,
      classList: { toggle(k, on) { if (on) classes.add(k); else classes.delete(k); }, remove: k => classes.delete(k), contains: k => classes.has(k) },
      setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute: k => attrs.get(k), removeAttribute: k => attrs.delete(k),
      toggleAttribute(k, v) { this[k] = v; }, append(...children) { this.children.push(...children); },
      appendChild(child) { this.children.push(child); }, replaceChildren(...children) { this.children = children; },
      addEventListener(type, fn) {
        const prior = this[type];
        this[type] = (event = { type }) => { prior?.(event); fn(event); };
      },
      click() { if (!this.disabled) this.onclick(); }, closest() { return this; },
      getBoundingClientRect() {
        const index = get('stepActions').children.indexOf(this);
        if (index >= 0) return { left: 550 + (index % 2) * 120, top: 120 + 50 * Math.floor(index / 2), width: 110, height: 42 };
        return { left: 300, top: 730, width: id === 'massChoices' ? 280 : 100, height: 44 };
      },
      getScreenCTM() {
        const [, x, y] = attrs.get('transform')?.match(/translate\(([-\d.]+) ([-\d.]+)\)/) ?? [null, 0, 0];
        const e = 300 + x * scale, f = 210 + y * scale;
        return { a: scale, b: 0, c: 0, d: scale, e, f, inverse: () => (px, py) => ({ x: (px - e) / scale, y: (py - f) / scale }) };
      },
      createSVGPoint: () => ({ matrixTransform(fn) { return fn(this.x, this.y); } }),
      querySelector(selector) {
        if (!nodes.has(selector)) nodes.set(selector, node(selector));
        return get(selector);
      },
      getTotalLength: () => 100, getPointAtLength: x => ({ x, y: 0 }),
      setPointerCapture(id) { this.captured = id; }, hasPointerCapture(id) { return this.captured === id; },
      releasePointerCapture() { this.captured = null; },
      showModal() { this.open = true; }, close() { this.open = false; this.onclose(); }
    };
  }
  for (const [, id, rest] of html.matchAll(/\bid="([^"]+)"([^>]*)>/g)) {
    assert.ok(!nodes.has(id), `重复 ID：${id}`);
    const el = node(id);
    el.hidden = /\bhidden\b/.test(rest);
    for (const [, key, value] of rest.matchAll(/data-(view|spring)="([^"]+)"/g)) el.dataset[key] = value;
    nodes.set(id, el);
  }
  get('basket').ownerSVGElement = get('labSvg');
  const document = {
    ...node(), body: node(), createElement: () => node(), getElementById: get,
    querySelector: () => weights?.[0],
    querySelectorAll(selector) {
      if (selector === '[data-weight-mass]') {
        weights ??= Array.from(get('trayWeights').innerHTML.matchAll(/data-weight-mass="(\d)"/g), ([, weightMass]) =>
          Object.assign(node(), { dataset: { weightMass }, ownerSVGElement: get('weights') }));
        return weights;
      }
      if (selector === '[data-predict]') return get('stepActions').children.filter(b => b.dataset.predict);
      return [...nodes.values()].filter(n => Object.keys(n.dataset).some(k => selector === `[data-${k}]`));
    }
  };
  const window = { ...node(), document, requestAnimationFrame(fn) { tick = fn; return 1; }, cancelAnimationFrame() { tick = null; } };
  const env = vm.createContext({ window, document, performance, innerWidth: 1194, getComputedStyle: () => ({ pointerEvents: 'none' }),
    setTimeout(fn) { fn(); }, clearTimeout() {},
    requestAnimationFrame(fn) { hintFrame = fn; return 1; }, cancelAnimationFrame() { hintFrame = null; },
    localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) },
    setInterval(fn) { tick = fn; return 1; }, clearInterval() { tick = null; } });
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (!shared && src.startsWith('../../shared/')) continue;
    vm.runInContext(readFileSync(new URL(src, directory), 'utf8'), env, { filename: src });
  }
  hintFrame?.(performance.now());
  function pointer(type, target, clientX = 100, clientY = 300, pointerType = 'touch') {
    const event = { type, target, clientX, clientY, pointerType, pointerId: 1, button: 0, preventDefault() {} };
    window[type]?.(event);
    if (type === 'pointerdown') get('labStage').pointerdown(event);
  }
  const key = (target, key) => get('labStage').keydown({ target, key, preventDefault() {} });
  return { lab: window.__LAB__, window, get, weights, pointer, key, saved, frame: time => tick(time) };
}

test('双别名与第一步：1 kg 参照、2 kg 待挂，猜想换行仍只有一个光环；折叠和提示偏好独立', () => {
  const { lab, window, get, saved } = mount();
  assert.equal(lab, window.__SPRING_LAB__);
  assert.equal(window.SpringLesson.SLUG, '05-spring');
  assert.equal(window.SpringKernel.G, 10);
  assert.equal(get('referenceCard').hidden, false);
  assert.equal(lab.getSnapshot().initial.m, 2);
  assert.equal(lab.getSnapshot().x, 0);
  assert.equal(lab.getHintState().activeId, 'predict');
  assert.equal(get('.hint-glow').getAttribute('width'), '240');
  assert.equal(get('.hint-glow').getAttribute('height'), '102');
  lab.setGuideCollapsed(true);
  assert.equal(lab.getHintState().visible, false);
  lab.setHintsEnabled(false);
  lab.setGuideCollapsed(false);
  assert.equal(lab.getHintState().staticVisible, false);
  assert.equal(JSON.parse(saved.get('hints:05-spring')).enabled, false);
  lab.setHintsEnabled(true);
  const [correct, less, more, next] = get('stepActions').children;
  assert.deepEqual([correct, less, more].map(b => Number(b.dataset.predict)), [16, 12, 20]);
  less.click();
  assert.equal(lab.getHintState().visible, false);
  get('btnPlayPause').click();
  assert.ok(correct.disabled);
  lab.stepExactSeconds(6);
  assert.match(get('lessonFeedback').textContent, /16 cm/);
  assert.equal(lab.getSnapshot().prediction, 12);
  next.click();
  assert.equal(lab.getHintState().activeId, 'weight');
});

test('测量图只在停稳时连实测点；同值接口、重复选择、视图切换不丢记录，快照独立', () => {
  const { lab, get, key, weights, pointer } = mount();
  lab.selectLessonStep(1);
  assert.equal(get('chartCard').hidden, false);
  assert.equal(get('forces').hidden, true);
  assert.equal(get('btnPlayPause').disabled, true);
  for (const m of [3, 1, 2]) {
    key(weights[m - 1], 'Enter');
    assert.equal(lab.getSnapshot().running, true);
    const previous = get('chartPoints').innerHTML;
    lab.stepExactSeconds(.3);
    assert.equal(get('chartPoints').innerHTML, previous);
    lab.stepExactSeconds(6);
    assert.equal(get('extensionValue').textContent, `${8 * m}.0 cm`);
  }
  assert.match(get('chartLines').innerHTML, /M41 198L129 143L217 88L305 33/);
  assert.equal(get('chartPoints').innerHTML.match(/<circle/g).length, 3);
  const done = lab.getSnapshot();
  lab.setHangingMass(2);
  lab.setSpringType('soft');
  lab.setPullOffset(done.extensionCm);
  key(weights[1], ' ');
  pointer('pointerdown', weights[1]);
  pointer('pointerup', weights[1]);
  get('btnSoft').click();
  get('btnToggleChart').click();
  get('btnToggleChart').click();
  assert.deepEqual(lab.getSnapshot(), done);
  const copy = lab.getSnapshot();
  copy.measurements[1].m = copy.initial.m = copy.ui.stepIndex = -1;
  assert.deepEqual(lab.getSnapshot(), done);
  lab.setPullOffset(0);
  assert.equal(lab.getSnapshot().x, 0);
  assert.equal(lab.getSnapshot().settled, false);
  assert.deepEqual(lab.getSnapshot().measurements, done.measurements);
  get('btnEmpty').click();
  assert.equal(lab.getSnapshot().x, 0);
  assert.equal(get('chartPoints').innerHTML.match(/<circle/g).length, 3);
});

test('标尺量程：软弹簧挂 3 kg 从原长释放，含首个峰值的全程读数、指针和 ARIA 均在 0–30 cm', () => {
  const { lab, get } = mount();
  lab.selectLessonStep(1);
  lab.setHangingMass(3);
  const basket = get('basket');
  const initial = lab.getSnapshot();
  assert.equal(initial.x, 0);
  assert.equal(Number(basket.getAttribute('aria-valuemax')), 30);
  const peakTime = Math.PI / initial.omegaD;
  let snap = initial, peak = 0;
  // 速度首次回到零时达到最大伸长，按半周期分段，保证采到极值而不是刚好跳过。
  for (let i = 0; i <= 6 * 32; i++) {
    snap = lab.stepExactSeconds(peakTime / 32 * i - snap.t);
    assert.ok(snap.extensionCm >= 0 && snap.extensionCm <= 30, `伸长 ${snap.extensionCm} cm 超出量程`);
    const value = Number(basket.getAttribute('aria-valuenow'));
    assert.ok(value >= 0 && value <= 30);
    close(value, snap.extensionCm, .051);
    assert.equal(get('extensionValue').textContent, `${value.toFixed(1)} cm`);
    const y = Number(basket.getAttribute('transform').match(/translate\(\S+ (\S+)\)/)[1]);
    close(y, 164 + 8 * snap.extensionCm);
    peak = Math.max(peak, snap.extensionCm);
    if (snap.settled) break;
  }
  close(peak, 28.3, .05);
  assert.ok(snap.settled && snap.t < 3);
  assert.equal(snap.extensionCm, 24);
});

test('换簧保留同重读数，两条标定线斜率为 2 倍，停稳时两个受力箭头等长', () => {
  const { lab, get } = mount();
  lab.selectLessonStep(2);
  assert.equal(get('forces').hidden, false);
  assert.equal(lab.getSnapshot().initial.springType, 'stiff');
  assert.match(get('stiffnessValue').textContent, /250 N\/m/);
  assert.match(get('chartLines').innerHTML, /M41 198L305 33.*M41 198L173 33/);
  assert.equal(lab.stepExactSeconds(5).extensionCm, 8);
  assert.equal(lab.getHintState().activeId, 'switch');
  assert.equal(get('springArrow').getAttribute('d'), get('gravityArrow').getAttribute('d'));
  get('btnSoft').click();
  assert.equal(lab.getSnapshot().running, true);
  assert.match(get('stiffnessValue').textContent, /125 N\/m/);
  assert.equal(lab.stepExactSeconds(5).extensionCm, 16);
  assert.equal(lab.getSnapshot().measurements.length, 2);
  assert.equal(lab.getHintState().visible, false);
  assert.match(get('lessonFeedback').textContent, /16 cm.*8 cm/);
});

test('跳动默认半速，首次切换回常速；手拉松手自动播放，后台停表，键盘可调且边界不重置', () => {
  const { lab, get, window, key, pointer, frame } = mount();
  lab.selectLessonStep(3);
  const basket = get('basket');
  assert.equal(lab.getSnapshot().timeScale, .5);
  assert.equal(get('chartCard').hidden, true);
  assert.equal(lab.getHintState().activeId, 'pull');
  pointer('pointerdown', basket);
  pointer('pointermove', basket, 100, 324);
  assert.equal(get('extensionValue').textContent, '26.0 cm');
  pointer('pointerup', basket, 100, 324);
  assert.equal(lab.getSnapshot().initial.x0, .26);
  assert.ok(lab.getSnapshot().running);
  frame(0);
  frame(80);
  close(lab.getSnapshot().t, .03);
  for (const speed of [1, .5, .25, 1]) {
    get('btnSlowMo').click();
    assert.equal(lab.getSnapshot().timeScale, speed);
  }
  const same = lab.getSnapshot();
  lab.setPullOffset(same.extensionCm);
  assert.deepEqual(lab.getSnapshot(), same);
  window.document.hidden = true;
  window.document.visibilitychange();
  window.document.hidden = false;
  window.document.visibilitychange();
  assert.equal(lab.getSnapshot().running, false);
  const afterPeriod = lab.stepExactSeconds(same.period);
  close(afterPeriod.x, same.x);
  close(afterPeriod.v, same.v);
  key(basket, 'End');
  close(lab.getSnapshot().x, .3);
  key(basket, ' ');
  key(basket, 'ArrowDown');
  assert.ok(lab.getSnapshot().running);
  key(basket, 'ArrowUp');
  assert.equal(lab.getSnapshot().running, false);
  close(lab.getSnapshot().x, .29);
});

test('键盘回初值：从 22 cm 运行到 21 cm 后暂停，向下调一格重新准备；同值和零位越界保留播放', () => {
  const { lab, get, key } = mount();
  const basket = get('basket');
  get('btnPlayPause').click();
  const zero = lab.getSnapshot();
  key(basket, 'ArrowUp');
  lab.setPullOffset(0);
  assert.deepEqual(lab.getSnapshot(), zero);

  lab.selectLessonStep(3);
  const paused = lab.stepExactSeconds(Math.acos(5 / 6) / Math.sqrt(125 / 2));
  close(paused.extensionCm, 21);
  assert.ok(paused.t > 0 && !paused.running);
  key(basket, 'ArrowDown');
  const ready = lab.getSnapshot();
  assert.equal(ready.extensionCm, 22);
  assert.equal(ready.t, 0);
  assert.equal(ready.v, 0);
  assert.equal(get('extensionValue').textContent, '22.0 cm');
  get('btnPlayPause').click();
  lab.setPullOffset(22);
  assert.ok(lab.getSnapshot().running);
});

test('非法步进：抛出 RangeError 前不改变播放时钟，也不撤销正在进行的挂篮预览', () => {
  const { lab, get, frame, pointer } = mount();
  const invalid = seconds => assert.throws(() => lab.stepExactSeconds(seconds), {
    name: 'RangeError', message: '时间应为非负有限数'
  });
  get('btnPlayPause').click();
  frame(0);
  frame(20);
  const playing = lab.getSnapshot();
  assert.ok(playing.running);
  for (const seconds of [-1, NaN, Infinity]) {
    invalid(seconds);
    assert.deepEqual(lab.getSnapshot(), playing);
  }
  frame(40);
  close(lab.getSnapshot().t, .04);
  const basket = get('basket');
  pointer('pointerdown', basket);
  pointer('pointermove', basket, 100, 360);
  const preview = basket.getAttribute('transform');
  invalid(NaN);
  assert.equal(basket.getAttribute('transform'), preview);
  assert.ok(get('labSvg').hasPointerCapture(1));
  pointer('pointercancel', basket);
  assert.ok(lab.getSnapshot().running);
});

test('挑战只在停稳后允许选择，三个质量按钮整组呼吸，答错可重试，重置时隐藏旧测量', () => {
  const { lab, get } = mount();
  lab.selectLessonStep(4);
  assert.match(get('load').innerHTML, /\? kg/);
  assert.doesNotMatch(get('load').innerHTML, /2\.5/);
  assert.equal(get('btnToggleForces').disabled, true);
  assert.equal(get('chartPoints').innerHTML, '');
  assert.equal(lab.getHintState().activeId, 'challengeLaunch');
  const choices = get('massChoices').children;
  assert.deepEqual(choices.map(b => b.textContent), ['1.5 kg', '2.5 kg', '3.5 kg']);
  assert.ok(choices.every(b => b.disabled));
  choices[1].click();
  assert.equal(lab.getSnapshot().answer, null);
  get('btnPlayPause').click();
  assert.equal(lab.getHintState().visible, false);
  lab.stepExactSeconds(5);
  assert.equal(get('extensionValue').textContent, '20.0 cm');
  assert.equal(lab.getHintState().activeId, 'challengeChoice');
  assert.equal(lab.getHintState().type, 'glow');
  assert.equal(get('.hint-glow').getAttribute('width'), '290');
  assert.ok(choices.every(b => !b.disabled && b.getAttribute('aria-pressed') === 'false'));
  assert.match(get('chartPoints').innerHTML, /cx="261" cy="60.5"/);
  choices[0].click();
  assert.doesNotMatch(get('lessonFeedback').textContent, /2\.5/);
  choices[1].click();
  assert.match(get('lessonFeedback').textContent, /挑战成功/);
  assert.equal(lab.getHintState().visible, false);
  get('btnReset').click();
  assert.equal(get('chartPoints').innerHTML, '');
  assert.ok(choices.every(b => b.disabled));
  lab.setSpringType('stiff');
  assert.equal(lab.stepExactSeconds(5).extensionCm, 10);
});

test('家长抽屉撤销预览并停表，打开时切步同步关闭，再开仅展示新步骤原理', () => {
  const { lab, get, frame, pointer } = mount();
  const guide = get('btnParentGuide');
  get('btnPlayPause').click();
  frame(0);
  frame(40);
  const prior = lab.getSnapshot();
  pointer('pointerdown', get('basket'));
  pointer('pointermove', get('basket'), 100, 360);
  guide.click();
  pointer('pointerup', get('basket'), 100, 360);
  const snap = lab.getSnapshot();
  assert.equal(snap.parentDrawerOpen, true);
  assert.equal(snap.running, false);
  assert.equal(snap.t, .04);
  assert.equal(snap.x, prior.x);
  assert.equal(get('extensionValue').textContent, `${prior.extensionCm.toFixed(1)} cm`);
  assert.match(get('parentStepTitle').textContent, /先猜一猜/);
  assert.equal(lab.getHintState().visible, false);
  lab.selectLessonStep(3);
  assert.equal(lab.getSnapshot().parentDrawerOpen, false);
  assert.equal(guide.getAttribute('aria-expanded'), 'false');
  guide.click();
  assert.equal(get('parentStepTitle').textContent, '第 4 步 · 弹簧跳动');
  const sections = get('parentDrawerContent').children;
  assert.equal(sections.length, 4 + lesson.THEORY.length);
  assert.equal(sections[2].children[1].textContent, lesson.STEPS[3].principle);
  assert.ok(!sections.some(s => s.children[1].textContent === lesson.STEPS[0].principle));
  get('btnCloseParent').click();
  assert.equal(lab.getHintState().activeId, 'pull');
});

test('挂篮轻触、拖回、丢失捕获、取消、缩放或旋屏都恢复计时、猜想和播放，迟到松手不提交', () => {
  const { lab, window, get, pointer, frame } = mount();
  const basket = get('basket');
  get('stepActions').children[0].click();
  get('btnPlayPause').click();
  frame(0);
  frame(50);
  const before = lab.getSnapshot();
  const original = basket.getAttribute('transform');
  for (const type of ['tap', 'return', 'pointercancel', 'lostpointercapture', 'resize', 'orientationchange']) {
    pointer('pointerdown', basket);
    assert.equal(lab.getSnapshot().running, false);
    if (type !== 'tap') {
      pointer('pointermove', basket, 100, 360);
      assert.notEqual(basket.getAttribute('transform'), original);
    }
    if (type === 'resize' || type === 'orientationchange') window[type]();
    else pointer(type === 'tap' || type === 'return' ? 'pointerup' : type, basket);
    pointer('pointerup', basket, 100, 360);
    assert.equal(get('labSvg').captured, null);
    assert.equal(basket.getAttribute('transform'), original);
    assert.deepEqual(lab.getSnapshot(), before);
  }
});

test('砝码落空或旋屏恢复测量和时钟；触屏影子上移 52 px，影子或指尖命中均可挂上，鼠标不偏移', () => {
  const { lab, window, weights, get, pointer } = mount();
  lab.selectLessonStep(1);
  assert.equal(lab.getSnapshot().measurements.length, 0);
  lab.setHangingMass(1);
  lab.stepExactSeconds(6);
  get('btnPlayPause').click();
  const prior = lab.getSnapshot();
  for (const event of ['pointerup', 'orientationchange']) {
    pointer('pointerdown', weights[2]);
    pointer('pointermove', weights[2], 25, 400);
    assert.equal(get('dragGhost').style.top, '348px');
    if (event === 'orientationchange') window.orientationchange();
    pointer('pointerup', weights[2], 25, 400);
    assert.equal(get('dragGhost').hidden, true);
    assert.deepEqual(lab.getSnapshot(), prior);
  }
  pointer('pointerdown', weights[2]);
  pointer('pointermove', weights[2], 25, 400);
  lab.setGuideCollapsed(true);
  assert.equal(get('dragGhost').hidden, true);
  assert.equal(lab.getSnapshot().guideCollapsed, true);
  assert.equal(lab.getSnapshot().running, prior.running);
  assert.equal(lab.getSnapshot().t, prior.t);
  lab.setGuideCollapsed(false);
  assert.deepEqual(lab.getSnapshot(), prior);
  for (const [m, offset, device] of [[2, 132, 'touch'], [3, 5, 'touch'], [1, 30, 'mouse']]) {
    const { e, f } = get('basket').getScreenCTM();
    const w = weights[m - 1];
    pointer('pointerdown', w, 100, 300, device);
    pointer('pointermove', w, e, f + offset, device);
    assert.equal(get('dragGhost').style.top, `${f + offset - (device === 'touch' ? 52 : 0)}px`);
    assert.ok(get('basket').classList.contains('target'));
    pointer('pointerup', w, e, f + offset, device);
    assert.equal(lab.getSnapshot().initial.m, m);
    assert.ok(lab.getSnapshot().running);
    assert.equal(lab.stepExactSeconds(6).extensionCm, 8 * m);
  }
  assert.equal(get('chartPoints').innerHTML.match(/<circle/g).length, 3);
});

test('缺少公共脚本时保留静态讲解、切步、提示开关、计时器和称重操作', () => {
  const { lab, get, frame } = mount({ shared: false });
  assert.equal(get('btnParentGuide').hidden, true);
  assert.equal(get('lessonPrompt').textContent, lesson.STEPS[0].fallbackPrompt);
  get('btnToggleHints').click();
  assert.equal(lab.getHintState().staticVisible, false);
  get('stepTabs').children[4].click();
  get('btnPlayPause').click();
  frame();
  assert.equal(lab.getSnapshot().t, .02);
  lab.stepExactSeconds(6);
  get('massChoices').children[1].click();
  assert.match(get('lessonFeedback').textContent, /挑战成功/);
});
