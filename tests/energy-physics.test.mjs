import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import K, { G, track, startX, createSimulation, resetSimulation, stepExactSeconds } from '../lessons/03-energy/physics.js';
import lesson from '../lessons/03-energy/lesson.js';
import catalog from '../shared/catalog.js';
import { createState } from '../shared/hints.js';

const close = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} 应接近 ${expected}（误差 < ${tolerance}）`);

test('内核同时支持 CommonJS 和 ESM；两把标尺上的轨道在接缝处高度和斜率连续', () => {
  assert.equal(createRequire(import.meta.url)('../lessons/03-energy/physics.js'), K);
  assert.equal(K.createSimulation, createSimulation);
  assert.equal(G, 10);
  for (const h of [.8, 2.4, 3.6]) {
    for (const [x, y] of [[0, 4.3], [2, 2.15], [4, 0], [5.5, h / 2], [7, h], [8.3, h / 2], [9.6, 0], [10.6, 0]]) {
      close(track(x, h).y, y);
    }
    for (const x of [4, 7, 9.6]) {
      for (const d of [-1e-7, 0, 1e-7]) close(track(x + d, h).slope, 0, 1e-6);
    }
  }
  for (let i = 5; i <= 20; i++) {
    const h0 = i / 5;
    const { y, slope } = track(startX(h0), 2.4);
    close(y, h0);
    assert.ok(slope < 0);
    assert.ok(stepExactSeconds(createSimulation({ h0 }), .01).cart.v > 0);
  }
});

test('拒绝非格点、越界、无效系数和时间；重置保留未改的参数并清空历史', () => {
  for (const invalid of [{ h0: .8 }, { h0: 4.2 }, { h0: NaN }, { h0: 2.1 }, { hHill: .6 },
    { hHill: 3.8 }, { hHill: 2.5 }, { m: 0 }, { m: 4 }, { m: 1.5 }, { mu: -.1 }, { mu: .01 }]) {
    assert.throws(() => createSimulation(invalid), RangeError);
  }
  const sim = createSimulation({ m: 2 });
  for (const time of [-1, Infinity, NaN]) assert.throws(() => stepExactSeconds(sim, time), RangeError);
  stepExactSeconds(sim, .473);
  assert.ok(sim.trail.length > 1);
  assert.deepEqual(resetSimulation(sim, { h0: 4 }), createSimulation({ m: 2, h0: 4 }));
});

// 从轨道坐标独立取样，不用理论速度替代仿真值。逐子步核对整个来回的能量。
function observe(options) {
  const sim = createSimulation(options);
  let valley, summit, reversed = false, heat = 0;
  for (let i = 0; !sim.finished && i < 480 * 20; i++) {
    stepExactSeconds(sim, 1 / 480);
    const { x, y, v, mass } = sim.cart;
    const { E0, Ep, Ek, Eth } = sim.energy;
    close(y, track(x, sim.initial.hHill).y);
    close(Ep, mass * G * y);
    close(Ek, mass * v * v / 2);
    close(Ep + Ek + Eth, E0, options.mu ? 1e-2 : 1e-3);
    if (!options.mu) assert.equal(Eth, 0);
    assert.ok(Eth >= heat - 1e-7);
    heat = Eth;
    if (x >= 4) valley ??= v;
    if (x >= 7) summit ??= v;
    if (v < 0) reversed = true;
    if (options.h0 === options.hHill) assert.ok(x <= 7);
  }
  assert.ok(sim.finished);
  return { sim, valley, summit, reversed };
}

test('1 · 从 3 m 滑下，谷底和山顶速率符合能量差，抵达平直段止挡', () => {
  const { sim, valley, summit } = observe({ h0: 3, hHill: 2.4, m: 1, mu: 0 });
  assert.equal(sim.energy.E0, 30);
  close(valley, Math.sqrt(60), .02);
  close(summit, Math.sqrt(12), .02);
  assert.equal(sim.outcome, 'cleared');
  assert.equal(sim.cart.x, 10.5);
  const before = structuredClone(sim);
  stepExactSeconds(sim, 100);
  assert.deepEqual(sim, before);
});

test('2 · 光滑轨道上，2.4 m 起点只能爬回 2.4 m，随即倒滑', () => {
  const { sim, reversed, summit } = observe({ h0: 2.4, hHill: 3, m: 1, mu: 0 });
  assert.equal(sim.outcome, 'short');
  close(sim.peakHeight, 2.4, .02);
  assert.ok(reversed);
  assert.equal(summit, undefined);
});

test('3 · 等高临界不会靠舍入误差越过山顶', () => {
  for (const h of [1, 1.6, 2.4, 3.6]) {
    const { sim, reversed } = observe({ h0: h, hHill: h, m: 1, mu: 0 });
    assert.equal(sim.outcome, 'equal');
    assert.equal(sim.finished, true);
    assert.equal(reversed, false);
    assert.equal(sim.cart.x, 7);
    assert.equal(sim.cart.y, h);
    assert.equal(sim.cart.v, 0);
    assert.equal(sim.peakHeight, h);
    assert.equal(sim.energy.Ep, sim.energy.E0);
    for (const point of [sim.cart, sim.energy, ...sim.trail]) assert.ok(Object.values(point).every(Number.isFinite));
    const frozen = structuredClone(sim);
    assert.deepEqual(stepExactSeconds(sim, 10), frozen);
  }
});

test('等高临界：按 0.2 m 格数计算和直接给高度都定格在同一山顶', () => {
  const reference = stepExactSeconds(createSimulation({ h0: 2.4, hHill: 2.4 }), 20);
  for (const [h0, hHill] of [[12 * .2, 2.4], [2.4, 12 * .2]]) {
    const sim = stepExactSeconds(createSimulation({ h0, hHill }), 20);
    assert.equal(sim.outcome, 'equal');
    assert.deepEqual(sim.cart, reference.cart);
    assert.deepEqual(sim.energy, reference.energy);
  }
});

test('等高临界：峰顶附近提前过零时直接定格，毛毡耗能时仍会倒滑', () => {
  const sim = createSimulation({ h0: 2.4, hHill: 2.4 });
  // 在渐近定格区之外模拟极小的剩余速度，迫使下一子步走零速事件分支。
  const x = 7 - .0002;
  Object.assign(sim.cart, { x, y: track(x, 2.4).y, v: 1e-9 });
  stepExactSeconds(sim, 1 / 480);
  assert.equal(sim.outcome, 'equal');
  assert.ok(sim.finished && sim.t < 1 / 480);
  assert.deepEqual(sim.cart, { x: 7, y: 2.4, v: 0, mass: 1 });
  const felt = stepExactSeconds(createSimulation({ h0: 2.4, hHill: 2.4, mu: .1 }), 20);
  assert.equal(felt.outcome, 'short');
  assert.ok(felt.peakHeight < 2.4 && felt.energy.Eth > 0);
});

test('4 · 光滑轨道的速率与质量无关，但总能量成正比', () => {
  const run = m => observe({ h0: 3, hHill: 2.4, m, mu: 0 });
  const a = run(1), b = run(3);
  close(a.valley, b.valley, .01);
  close(a.summit, b.summit, .01);
  assert.deepEqual([a.sim.energy.E0, b.sim.energy.E0], [30, 90]);
});

test('5 · 毛毡使 3 m 出发的小车倒滑，最终静摩擦锁停', () => {
  const { sim, reversed } = observe({ h0: 3, hHill: 2.4, m: 1, mu: .1 });
  assert.equal(sim.outcome, 'short');
  assert.ok(sim.energy.Eth > 0 && sim.peakHeight < 2.4 && reversed);
  assert.ok(Math.abs(track(sim.cart.x, 2.4).slope) <= .1);
  assert.equal(sim.cart.v, 0);
});

test('6 · 3.8 m 出发能克服毛毡摩擦，带着剩余动能触挡', () => {
  const { sim } = observe({ h0: 3.8, hHill: 2.4, m: 1, mu: .1 });
  assert.equal(sim.outcome, 'cleared');
  assert.ok(sim.energy.Eth > 0 && sim.energy.Ek > 0);
  assert.equal(sim.cart.x, 10.5);
});

test('任意帧长与单次大步进共用时间网格，转向和残影不漂移', () => {
  for (const mu of [0, .1]) {
    const options = { h0: 2.4, hHill: 3.6, m: 3, mu };
    const a = createSimulation(options), b = createSimulation(options);
    for (let i = 0; i < 137; i++) stepExactSeconds(a, 1 / 53);
    stepExactSeconds(b, 137 / 53);
    close(a.cart.x, b.cart.x);
    close(a.cart.v, b.cart.v);
    assert.deepEqual(a.trail, b.trail);
    assert.deepEqual(stepExactSeconds(a, 100), stepExactSeconds(b, 100));
  }
});

test('五步教学按指定次序、条件、视图和节奏进入；抽屉解释取整的重力加速度', () => {
  assert.equal(lesson.SLUG, '03-energy');
  assert.equal(catalog.lessons[2].slug, lesson.SLUG);
  assert.equal(catalog.lessons[2].topic, '机械能转化');
  assert.deepEqual(lesson.STEPS.map(({ id, preset, showEnergy, showVelocity, timeScale }) =>
    [id, preset.h0, preset.hHill, preset.m, preset.mu, showEnergy, showVelocity, timeScale]), [
    ['predict', 2.4, 3, 1, 0, false, false, 1],
    ['height', 2.4, 3, 1, 0, false, true, 1],
    ['convert', 3, 2.4, 1, 0, true, true, .5],
    ['friction', 3, 2.4, 1, .1, true, true, 1],
    ['challenge', 2.8, 2.4, 1, .1, true, true, 1]
  ]);
  for (const step of lesson.STEPS) {
    for (const field of ['goal', 'question', 'principle', 'misconception']) assert.ok(step[field]);
    assert.equal(lesson.feedback(lesson.STEPS.indexOf(step), createSimulation(step.preset)), '');
  }
  assert.match(lesson.THEORY.flat().join(''), /10 m\/s².*9\.8 m\/s²/);
});

test('反馈依据实际实验，猜想不抢答；等高、换质量、摩擦和挑战条件分别检查', () => {
  const result = (i, changes = {}, guess) => {
    const sim = createSimulation({ ...lesson.STEPS[i].preset, ...changes });
    return lesson.feedback(i, stepExactSeconds(sim, 20), guess);
  };
  assert.equal(lesson.feedback(0, stepExactSeconds(createSimulation(lesson.STEPS[0].preset), .8), 'short'), '');
  assert.match(result(0, {}, 'short'), /猜对.*滑回/);
  assert.doesNotMatch(result(0, {}, 'cleared'), /猜对/);
  assert.match(result(0, { h0: 3.6 }, 'cleared'), /猜对.*冲过/);
  assert.match(result(1, { hHill: 2.4 }), /山顶.*没速度/);
  assert.match(result(2, { m: 3 }), /势能.*动能.*90 J/);
  assert.match(result(3), /摩擦.*热能/);
  assert.match(result(3, { mu: 0 }), /光滑.*热能一直是零/);
  assert.match(result(4), /再试/);
  for (const changes of [{ h0: 4, mu: 0 }, { h0: 4, hHill: 2.2 }]) {
    assert.match(result(4, changes), /保留毛毡.*至少 2.4/);
    assert.doesNotMatch(result(4, changes), /成功/);
  }
  assert.match(result(4, { h0: 3.8 }), /挑战成功/);
});

test('猜想只框整组；挑战提示仅依赖动作记录，不因高度、摩擦、结果而改变', () => {
  const state = createState({ slug: lesson.SLUG, hints: lesson.HINTS });
  const first = { mode: 'energy', stepId: 'predict' };
  for (const hint of lesson.HINTS) assert.ok([...hint.label].length >= 2 && [...hint.label].length <= 4);
  const guess = state.select(first);
  assert.equal(guess.type, 'glow');
  assert.equal(guess.from, 'guesses');
  assert.ok(!guess.to && !guess.glow);
  for (const flag of ['collapsed', 'dragging', 'running', 'drawerOpen', 'hidden', 'started']) {
    assert.equal(state.select({ ...first, [flag]: true }), null);
  }
  for (const prediction of Object.keys(lesson.STEPS[0].predictions)) {
    assert.equal(state.select({ ...first, prediction }).id, 'launch');
  }
  const challenge = { mode: 'energy', stepId: 'challenge' };
  for (const expected of ['challengeHeight', 'challengeLaunch', null]) {
    for (const h0 of [1, 2.6, 2.8, 3.8, 4]) {
      for (const mu of [0, .1]) {
        const ctx = { ...challenge, initial: { h0, mu, hHill: mu ? 2.4 : 1 }, outcome: h0 > 3 ? 'cleared' : 'short' };
        assert.equal(state.getState(ctx).activeId, expected);
      }
    }
    if (expected) state.complete(expected);
  }
  state.setEnabled(false, 'energy');
  assert.equal(state.getState(challenge).staticVisible, false);
  state.setEnabled(true, 'energy');
  assert.equal(state.select(challenge).id, 'challengeHeight');
});

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const directory = `lessons/${lesson.SLUG}/`;

// 只替代 DOM 的输入输出；用真实页面的 id 和经典脚本运行控制器、教学栏、提示及播放时钟。
function mount({ shared = true, withShell = shared } = {}) {
  const nodes = new Map();
  const get = id => nodes.get(id);
  function node(id) {
    const attrs = new Map();
    return {
      id, children: [], dataset: {}, style: {}, open: false, classList: { toggle() {}, remove() {} },
      setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute: k => attrs.get(k), removeAttribute: k => attrs.delete(k),
      toggleAttribute(k, v) { this[k] = v; }, append(...children) { this.children.push(...children); },
      appendChild(child) { this.children.push(child); }, replaceChildren(...children) { this.children = children; },
      addEventListener(type, fn) {
        const previous = this[type];
        this[type] = (event = { type }) => { previous?.(event); fn(event); };
      },
      closest() { return this; }, click() { if (!this.disabled) this.onclick(); },
      getBoundingClientRect() { return { left: this.left ?? 20, top: 100, width: 100, height: 42 }; },
      createSVGPoint: () => ({ matrixTransform(m) { return { x: this.x - m.x, y: this.y - m.y }; } }),
      getScreenCTM() {
        const [, x, y] = attrs.get('transform')?.match(/translate\(([\d.]+) ([\d.]+)\)/) || [null, 0, 0];
        return { a: 1, b: 0, c: 0, d: 1, e: +x, f: +y, inverse: () => ({ x: +x, y: +y }) };
      },
      querySelector(selector) {
        if (!nodes.has(selector)) nodes.set(selector, node(selector));
        return get(selector);
      },
      getTotalLength: () => 60, getPointAtLength: x => ({ x, y: 0 }),
      setPointerCapture(id) { this.captured = id; }, hasPointerCapture(id) { return this.captured === id; },
      releasePointerCapture() { this.captured = null; },
      showModal() { this.open = true; }, close() { this.open = false; this.onclose(); }
    };
  }
  const html = read(directory + 'index.html');
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    assert.ok(!nodes.has(id), `重复的 id: ${id}`);
    nodes.set(id, node(id));
  }
  for (const id of ['cart', 'hillKnob']) get(id).ownerSVGElement = get('labSvg');
  const weights = [1, 2, 3].map(m => Object.assign(node(), { dataset: { weightMass: String(m) }, ownerSVGElement: get('weights') }));
  const views = Array.from(html.matchAll(/id="([^"]+)" data-view="([^"]+)"/g), ([, id, key]) => {
    get(id).dataset.view = key;
    return get(id);
  });
  const document = {
    ...node(), hidden: false, getElementById: get, createElement: () => node(), body: node(),
    querySelector: () => weights[2],
    querySelectorAll(selector) {
      if (selector === '[data-weight-mass]') return weights;
      if (selector === '[data-view]') return views;
      if (selector === '[data-predict]') return get('stepActions').children.filter(b => b.dataset.predict);
      return [];
    }
  };
  let tick;
  const window = { ...node(), document, requestAnimationFrame(fn) { tick = fn; return 1; }, cancelAnimationFrame() { tick = null; } };
  const saved = new Map();
  const env = vm.createContext({ window, document, performance, innerWidth: 1194, getComputedStyle: () => ({ pointerEvents: 'none' }),
    setTimeout(fn) { fn(); }, clearTimeout() {},
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setInterval(fn) { tick = fn; return 1; }, clearInterval() { tick = null; } });
  for (const [, ref] of html.matchAll(/<script src="([^"]+)"/g)) {
    const file = ref.startsWith('../../') ? ref.slice(6) : directory + ref.slice(2);
    if (file.startsWith('shared/') && (!shared || /woodTexture|audio/.test(file) || (!withShell && file.endsWith('lessonShell.js')))) continue;
    vm.runInContext(read(file), env, { filename: file });
  }
  function pointer(type, target, clientX, clientY, pointerType = 'touch') {
    const host = type === 'pointerdown' ? get('labStage') : window;
    host[type]({ type, target, clientX, clientY, pointerId: 1, pointerType, button: 0, preventDefault() {} });
  }
  const key = (target, key) => get('labStage').keydown({ target, key, preventDefault() {} });
  return { lab: window.__ENERGY_LAB__, window, get, weights, saved, pointer, key, frame: time => tick(time) };
}

test('经典脚本验收接口：猜想整组描边、锁定猜想、抽屉停表、静态提示和记忆互相独立', () => {
  const { lab, window, get, saved, frame } = mount();
  assert.equal(window.EnergyKernel.G, 10);
  assert.equal(window.EnergyLesson.SLUG, lesson.SLUG);
  const choices = get('stepActions').children.filter(b => b.dataset.predict);
  assert.deepEqual(Array.from(choices, b => b.textContent), ['能冲过山丘', '刚好到山顶', '爬不到会滑回']);
  choices.forEach((button, i) => { button.left = 300 + i * 110; });
  lab.setHintsEnabled(false);
  lab.setHintsEnabled(true);
  assert.equal(lab.getHintState().activeId, 'predict');
  assert.equal(get('.hint-glow').getAttribute('width'), '330');
  choices[2].click();
  assert.equal(lab.getSnapshot().prediction, 'short');
  assert.equal(lab.getHintState().activeId, 'launch');
  get('btnPlayPause').click();
  assert.ok(choices.every(b => b.disabled));
  frame(0);
  frame(40);
  close(lab.getSnapshot().t, .04);
  get('btnParentGuide').click();
  assert.equal(lab.getSnapshot().running, false);
  assert.equal(lab.getSnapshot().parentDrawerOpen, true);
  assert.equal(get('parentDrawerContent').children.length, 4 + lesson.THEORY.length);
  assert.equal(lab.getHintState().visible, false);
  get('btnCloseParent').click();
  lab.stepExactSeconds(4);
  assert.match(get('lessonFeedback').textContent, /猜对/);
  get('btnToggleHints').click();
  for (const id of ['trayHint', 'stageHints', 'leverHint']) assert.equal(get(id).hidden, true);
  assert.equal(lab.getHintState().staticVisible, false);
  assert.equal(JSON.parse(saved.get('hints:03-energy')).enabled, false);
  assert.equal(get('lessonBody').hidden, false);
  get('btnCollapseGuide').click();
  lab.selectLessonStep(1);
  lab.setHintsEnabled(true);
  assert.equal(lab.getHintState().guideCollapsed, true);
  assert.equal(get('lessonBody').hidden, true);
  assert.equal(get('stageHints').hidden, false);
  lab.setGuideCollapsed(false);
  assert.equal(get('lessonBody').hidden, false);
});

test('家长抽屉打开时通过验收接口切步骤会关闭，重新打开只显示新步骤原理', () => {
  const { lab, get } = mount();
  const guide = get('btnParentGuide');
  guide.click();
  assert.equal(lab.getSnapshot().parentDrawerOpen, true);
  assert.match(get('parentStepTitle').textContent, /先猜一猜/);
  lab.selectLessonStep(3);
  const snapshot = lab.getSnapshot();
  assert.equal(snapshot.stepId, 'friction');
  assert.equal(snapshot.parentDrawerOpen, false);
  assert.equal(guide.getAttribute('aria-expanded'), 'false');
  guide.click();
  assert.equal(lab.getSnapshot().parentDrawerOpen, true);
  assert.equal(get('parentStepTitle').textContent, '第 4 步 · 轨道摩擦');
  const sections = get('parentDrawerContent').children;
  assert.equal(sections[2].children[1].textContent, lesson.STEPS[3].principle);
  assert.ok(!sections.some(section => section.children[1].textContent === lesson.STEPS[0].principle));
});

test('切步骤恢复预设，默认慢放先回常速，手动循环，前后台和精确步进均按仿真秒数', () => {
  const { lab, get, window, frame } = mount();
  for (const [index, step] of lesson.STEPS.entries()) {
    get('stepTabs').children[index].click();
    const snap = lab.getSnapshot();
    assert.equal(snap.stepIndex, index);
    assert.equal(snap.stepId, step.id);
    assert.equal(snap.timeScale, step.timeScale);
    assert.deepEqual(structuredClone(snap.initial), step.preset);
    assert.equal(get('energyCard').hidden, !step.showEnergy);
    assert.equal(get('velocity').hidden, !step.showVelocity);
  }
  lab.selectLessonStep(2);
  get('btnPlayPause').click();
  frame(0);
  frame(80);
  close(lab.getSnapshot().t, .03);
  for (const rate of [1, .5, .25, 1]) {
    get('btnSlowMo').click();
    assert.equal(lab.getSnapshot().timeScale, rate);
    assert.equal(get('btnSlowMo').getAttribute('aria-pressed'), String(rate !== 1));
    assert.ok(lab.getSnapshot().running);
  }
  window.document.hidden = true;
  window.document.visibilitychange();
  assert.equal(lab.getSnapshot().running, false);
  window.document.hidden = false;
  window.document.visibilitychange();
  assert.equal(lab.getSnapshot().running, false);
  get('btnSlowMo').click();
  const snap = lab.stepExactSeconds(.75);
  close(snap.t, .78);
  assert.equal(get('timerValue').textContent, '0.78 s');
  assert.ok(parseFloat(get('barEk').style.height) > 0);
  for (const k of ['Ep', 'Ek', 'Eth']) close(parseFloat(get('value' + k).textContent), snap.energy[k], .051);
  get('btnCloseEnergy').click();
  assert.equal(lab.getSnapshot().ui.showEnergy, false);
  get('btnToggleVelocity').click();
  assert.equal(get('velocity').hidden, true);
  const original = lab.getSnapshot(), copy = lab.getSnapshot();
  copy.initial.h0 = copy.energy.E0 = copy.cart.x = copy.trail[0].y = copy.ui.stepIndex = -1;
  assert.deepEqual(lab.getSnapshot(), original);
});

test('试调起点无论升降均完成挑战手势，轻触、回拖和其他参数不解锁提示', () => {
  for (const dy of [14, -70]) {
    const { lab, get, pointer } = mount();
    lab.setStartHeight(3.8);
    lab.selectLessonStep(4);
    lab.setHillHeight(2.6);
    lab.setFrictionMode('smooth');
    lab.setCartMass(3);
    lab.setStartHeight(2.8);
    const cart = get('cart');
    const active = () => lab.getHintState().activeId;
    assert.equal(active(), 'challengeHeight');
    pointer('pointerdown', cart, 245, 150);
    pointer('pointermove', cart, 245, 150 + dy);
    assert.equal(active(), null);
    pointer('pointerup', cart, 245, 150);
    assert.equal(active(), 'challengeHeight');
    pointer('pointerdown', cart, 245, 150);
    pointer('pointerup', cart, 245, 150 + dy);
    assert.equal(active(), 'challengeLaunch');
    lab.setStartHeight(2.8);
    assert.equal(active(), 'challengeLaunch');
    get('btnPlayPause').click();
    get('btnReset').click();
    assert.ok(lab.getHintState().completed.includes('challengeLaunch'));
    assert.equal(active(), null);
    get('stepActions').children[0].click();
    lab.setStartHeight(3.8);
    assert.equal(lab.stepExactSeconds(5).outcome, 'cleared');
    assert.match(get('lessonFeedback').textContent, /挑战成功/);
  }
});

test('两把标尺、轨道和水平线共用投影，旋钮、键盘与底栏按同样的高度格调节', () => {
  const { lab, get, pointer, key } = mount();
  lab.selectLessonStep(1);
  const cart = get('cart'), knob = get('hillKnob');
  key(cart, 'ArrowUp');
  assert.equal(lab.getHintState().activeId, 'hill');
  pointer('pointerdown', knob, 784, 193, 'mouse');
  pointer('pointerup', knob, 784, 221, 'mouse');
  assert.equal(lab.getHintState().activeId, 'weight');
  assert.equal(lab.getSnapshot().initial.hHill, 2.6);
  get('btnStartPlus').click();
  get('btnHillMinus').click();
  assert.equal(lab.getSnapshot().initial.h0, 2.8);
  assert.equal(lab.getSnapshot().initial.hHill, 2.4);
  const svg = get('rulers').innerHTML;
  for (const h of [0, 1, 2, 3, 4]) assert.equal(svg.split(` ${355 - 70 * h}h`).length - 1, 2);
  const rightZero = svg.match(/<text class="ruler-label" x="33" y="(\d+)">0 m<\/text>/);
  assert.ok(rightZero && Number(rightZero[1]) <= 355 - 8, '右尺零点文字应与平直轨面留出间距');
  for (const [h0, hHill] of [[1, .8], [3, 2.4], [4, 3.6]]) {
    lab.setStartHeight(h0);
    lab.setHillHeight(hHill);
    assert.equal(cart.getScreenCTM().f, 355 - 70 * h0);
    assert.ok(get('heightLines').innerHTML.includes(`M58 ${355 - 70 * h0}H1036`));
    assert.ok(get('heightLines').innerHTML.includes(`M784 ${355 - 70 * hHill}H1036`));
    assert.ok(get('trackGroup').innerHTML.includes(`784,${(355 - hHill * 70).toFixed(3)}`));
  }
  assert.equal(get('btnStartPlus').disabled, true);
  assert.equal(get('btnHillPlus').disabled, true);
  assert.throws(() => lab.setFrictionMode('ice'), /smooth/);
  assert.throws(() => lab.setCartMass(4), /kg/);
});

test('拖动取消、窗口缩放和旋屏还原时间、猜想、轨迹与播放；未改值和键盘边界保留结果', () => {
  const { lab, window, get, pointer, key } = mount();
  lab.setStartHeight(4);
  lab.setHillHeight(.8);
  get('stepActions').children[0].click();
  const result = lab.stepExactSeconds(4);
  assert.ok(result.finished && result.trail.length && result.prediction);
  key(get('cart'), 'ArrowUp');
  key(get('hillKnob'), 'ArrowDown');
  lab.setCartMass(1);
  lab.setFrictionMode('smooth');
  assert.deepEqual(lab.getSnapshot(), result);
  for (const id of ['cart', 'hillKnob']) {
    const target = get(id);
    pointer('pointerdown', target, 200, 100);
    pointer('pointerup', target, 202, 99);
    assert.deepEqual(lab.getSnapshot(), result);
    for (const type of ['resize', 'orientationchange', 'pointercancel', 'lostpointercapture']) {
      pointer('pointerdown', target, 200, 100);
      pointer('pointermove', target, 200, id === 'cart' ? 170 : 30);
      assert.equal(lab.getSnapshot().t, 0);
      if (type === 'resize' || type === 'orientationchange') window[type]();
      else pointer(type, target, 200, 170);
      pointer('pointerup', target, 200, 170);
      assert.deepEqual(lab.getSnapshot(), result);
      assert.equal(get('labSvg').captured, null);
    }
  }
  get('btnPlayPause').click();
  const running = lab.getSnapshot();
  pointer('pointerdown', get('cart'), 200, 100);
  pointer('pointermove', get('cart'), 200, 180);
  window.resize();
  assert.deepEqual(lab.getSnapshot(), running);
});

test('触屏砝码上移 52px，落空、旋屏不丢记录；命中、键盘、拨片和底栏同步', () => {
  const { lab, window, get, weights, pointer, key } = mount();
  lab.selectLessonStep(3);
  const before = lab.stepExactSeconds(.8);
  const weight = weights[2];
  for (const type of ['touch', 'mouse']) {
    pointer('pointerdown', weight, 120, 420, type);
    pointer('pointermove', weight, 130, 300, type);
    assert.equal(get('dragGhost').style.top, type === 'touch' ? '248px' : '300px');
    if (type === 'touch') window.orientationchange();
    pointer('pointerup', weight, 130, 300, type);
    assert.equal(get('dragGhost').hidden, true);
    assert.deepEqual(lab.getSnapshot(), before);
  }
  const { e, f } = get('cart').getScreenCTM();
  pointer('pointerdown', weight, 120, 420);
  pointer('pointerup', weight, e, f - 25 + 52);
  assert.equal(lab.getSnapshot().initial.m, 3);
  assert.equal(lab.getSnapshot().energy.E0, 90);
  key(weights[1], 'Enter');
  assert.equal(lab.getSnapshot().cart.mass, 2);
  const lever = get('frictionLever');
  pointer('pointerdown', lever, 440, 430);
  pointer('pointerup', lever, 390, 430);
  assert.equal(lab.getSnapshot().initial.mu, 0);
  assert.equal(get('btnSmooth').getAttribute('aria-pressed'), 'true');
  get('btnFelt').click();
  assert.equal(lever.getAttribute('aria-checked'), 'true');
  lever.click();
  assert.equal(lab.getSnapshot().initial.mu, 0);
});

test('公共模块未缓存时仍能操作、切步骤、收放讲解、切换静态提示和定时播放', () => {
  for (const shared of [true, false]) {
    const { lab, get, frame } = mount({ shared, withShell: false });
    assert.equal(get('btnParentGuide').hidden, true);
    assert.equal(lab.getHintState().activeId, null);
    assert.doesNotMatch(get('lessonPrompt').textContent, /选一个/);
    get('btnToggleHints').click();
    get('btnCollapseGuide').click();
    get('stepTabs').children[2].click();
    assert.equal(lab.getSnapshot().stepId, 'convert');
    assert.equal(get('lessonBody').hidden, true);
    assert.equal(lab.getHintState().staticVisible, false);
    get('btnPlayPause').click();
    frame(0);
    frame(20);
    assert.ok(lab.getSnapshot().t > 0);
    get('btnCollapseGuide').click();
    assert.equal(lab.stepExactSeconds(4).outcome, 'cleared');
    assert.match(get('lessonFeedback').textContent, /30 J/);
  }
});
