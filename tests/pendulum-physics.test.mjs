import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import K, { createSimulation, stepExactSeconds, exactPeriod, dtSub, G } from '../lessons/06-pendulum/physics.js';
import lesson from '../lessons/06-pendulum/lesson.js';
import hints from '../shared/hints.js';

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} 与 ${expected} 的差应小于 ${tolerance}`);
}

function measure(length, angle) {
  const sim = createSimulation({ length, angle });
  stepExactSeconds(sim, 3);
  return sim.A.measuredPeriod;
}

test('内核支持 CommonJS 与 ESM，拒绝越界、非格点和无效时间', () => {
  assert.equal(createRequire(import.meta.url)('../lessons/06-pendulum/physics.js'), K);
  assert.equal(K.createSimulation, createSimulation);
  assert.equal(G, 10);
  assert.equal(dtSub, 1 / 480);
  for (const p of [{ length: .3 }, { length: 1.7 }, { length: .95 }, { angle: 5 }, { angle: 17 },
    { angle: 50 }, { mass: 0 }, { mass: 2.5 }, { mass: 4 }, { length: NaN }]) {
    assert.throws(() => createSimulation(p), RangeError);
    assert.throws(() => createSimulation({ compare: true, B: p }), RangeError);
  }
  const sim = createSimulation();
  for (const dt of [Infinity, NaN, -1]) assert.throws(() => stepExactSeconds(sim, dt), RangeError);
  assert.throws(() => exactPeriod(0, 20), RangeError);
  assert.throws(() => exactPeriod(1, 180), RangeError);
  assert.equal(sim.t, 0);
  assert.equal(sim.B, null);
});

test('1 · 1 m、20°：1 kg 与 3 kg 在任意采样时刻的角度、角速度和实测周期完全相同', () => {
  const [light, heavy] = [1, 3].map(mass => createSimulation({ length: 1, angle: 20, mass }));
  for (let i = 1; i <= 300; i++) {
    for (const sim of [light, heavy]) stepExactSeconds(sim, i % 13 / 137);
    for (const key of ['theta', 'omega', 'measuredPeriod', 'cycles']) assert.equal(light.A[key], heavy.A[key]);
    near(heavy.A.energy, 3 * light.A.energy, 1e-12);
  }
  assert.ok(light.A.cycles >= 5);
});

test('2 · 15° 和 30° 近似等时，45° 明显变慢；插值周期符合完整椭圆积分', () => {
  const [small, middle, large] = [15, 30, 45].map(angle => measure(1, angle));
  near(small, 1.996, .002);
  near(middle, 2.022, .002);
  near(large, 2.065, .003);
  assert.ok(middle > small && (middle - small) / small < .015);
  assert.ok(large - middle > .04);
  for (const length of [.4, 1, 1.6]) {
    for (let angle = 10; angle <= 45; angle += 5) {
      const theta = angle * Math.PI / 180;
      const expansion = 2 * Math.PI * Math.sqrt(length / G) * (1 + theta ** 2 / 16 + 11 * theta ** 4 / 3072);
      near(exactPeriod(length, angle), expansion, .00016);
      near(measure(length, angle), exactPeriod(length, angle), 1e-8);
    }
  }
});

test('3 · 20° 时摆长从 0.4 m 到 1.6 m，周期恰好加倍', () => {
  near(measure(1.6, 20), 2 * measure(.4, 20), .005);
});

test('4 · 1 m、35°、2 kg 连续 10 秒，每个积分子步检验势能、动能及无量纲能量', () => {
  const sim = createSimulation({ length: 1, angle: 35, mass: 2 });
  const e0 = 1 - Math.cos(35 * Math.PI / 180);
  for (let i = 0; i < 4800; i++) {
    const { A } = stepExactSeconds(sim, dtSub);
    const potential = 1 - Math.cos(A.theta), kinetic = A.omega ** 2 / (2 * G);
    near((potential + kinetic) / e0, 1, 1e-4);
    near(A.potential, potential * 2 * G, 1e-12);
    near(A.kinetic, kinetic * 2 * G, 1e-12);
    near(A.energy, e0 * 2 * G, .001);
  }
  assert.equal(sim.t, 10);
  assert.equal(sim.grid.tick, 4800);
});

test('5 · 同长不同质量双摆同步；缩短 B 后 B 先回到起点，A、B 分别计时', () => {
  const A = { length: 1, angle: 15, mass: 1 }, B = { ...A, mass: 3 };
  const pair = createSimulation({ compare: true, A, B });
  for (let i = 0; i < 400; i++) {
    stepExactSeconds(pair, 1 / 60);
    for (const key of ['theta', 'omega', 'measuredPeriod', 'cycles']) assert.equal(pair.A[key], pair.B[key]);
  }
  const unequal = createSimulation({ compare: true, A, B: { ...B, length: .6 } });
  stepExactSeconds(unequal, 1.6);
  assert.equal(unequal.A.measuredPeriod, null);
  near(unequal.B.measuredPeriod, 1.54, .01);
  stepExactSeconds(unequal, 5);
  near(unequal.A.measuredPeriod, 1.99, .01);
  assert.equal(unequal.A.cycles, 3);
  assert.equal(unequal.B.cycles, 4);
});

test('6 · 节拍器挑战：完整来回之前没有读数，1.0 m、20° 实测落入 2.00 ± 0.05 s', () => {
  const sim = createSimulation({ length: 1, angle: 20 });
  stepExactSeconds(sim, 2);
  assert.equal(sim.A.measuredPeriod, null);
  stepExactSeconds(sim, .003);
  assert.equal(sim.A.cycles, 1);
  near(sim.A.measuredPeriod, 2, .05);
  near(sim.A.measuredPeriod, exactPeriod(1, 20), 1e-8);
});

test('不齐帧在半个子步处也能精确采样，固定网格与整段推进一致，反向释放镜像对称', () => {
  const config = { compare: true, A: { length: .4, angle: 45 }, B: { length: 1.6, angle: 10 } };
  const sim = createSimulation(config);
  stepExactSeconds(sim, dtSub / 2);
  assert.ok(sim.A.omega < 0);
  assert.equal(sim.grid.tick, 0);
  for (let i = 0; i < 1000; i++) stepExactSeconds(sim, .007);
  const direct = stepExactSeconds(createSimulation(config), sim.t);
  const reverse = stepExactSeconds(createSimulation({ ...config, side: -1 }), sim.t);
  for (const id of ['A', 'B']) {
    assert.deepEqual(sim[id], direct[id]);
    assert.equal(sim[id].theta, -reverse[id].theta);
    assert.equal(sim[id].omega, -reverse[id].omega);
    assert.equal(sim[id].measuredPeriod, reverse[id].measuredPeriod);
  }
});

const { SLUG, STEPS, THEORY, HINTS, feedback } = lesson;
test('五步预设、家长原理和实验反馈：一次来回完成后再评价，改变控制变量时不误判', () => {
  assert.equal(SLUG, '06-pendulum');
  assert.deepEqual(STEPS.map(step => step.id), ['predict', 'mass', 'angle', 'length', 'challenge']);
  assert.deepEqual(STEPS.map(step => step.preset.compare), [true, true, true, true, false]);
  assert.equal(STEPS[3].showTrail, true);
  assert.match(THEORY.flat().join(''), /9\.8 m\/s²/);
  const sims = STEPS.map(({ preset, ...step }, i) => {
    for (const key of ['goal', 'question', 'principle', 'misconception', 'headline', 'childPrompt']) assert.ok(step[key]);
    const sim = createSimulation(preset);
    stepExactSeconds(sim, 1);
    assert.equal(feedback(i, sim, 'same'), '');
    return stepExactSeconds(sim, 2);
  });
  const [guess, mass, angle, length, challenge] = sims;
  assert.deepEqual(guess.initial.A, { length: 1, mass: 1, angle: 25 });
  assert.deepEqual(guess.initial.B, { length: 1, mass: 3, angle: 25 });
  assert.deepEqual(Object.values(STEPS[0].predictions), ['3 kg 重球更快', '1 kg 轻球更快', '两个一样快']);
  assert.match(feedback(0, guess, 'same'), /猜对/);
  assert.match(feedback(0, guess, 'heavy'), /两个一样快/);
  assert.doesNotMatch(feedback(0, guess, 'light'), /猜对/);
  assert.match(feedback(1, mass), /换个砝码/);
  assert.match(feedback(1, guess), /不改变周期/);
  assert.deepEqual([angle.A.angle, angle.B.angle, angle.A.length, angle.B.length], [15, 30, 1, 1]);
  assert.match(feedback(2, angle), /小角度/);
  assert.deepEqual([length.A.length, length.B.length], [1.2, .6]);
  assert.match(STEPS[3].question, /0\.4 m.*1\.6 m.*两倍/);
  assert.match(feedback(3, length), /B 先回来/);
  assert.match(feedback(1, length), /摆长不同/);
  assert.match(feedback(3, angle), /摆角/);
  assert.equal(challenge.A.length, .6);
  assert.equal(challenge.A.angle, 20);
  assert.match(feedback(4, challenge), /偏快/);
  assert.match(feedback(4, stepExactSeconds(createSimulation({ length: 1.6 }), 3)), /偏慢/);
  assert.match(feedback(4, stepExactSeconds(createSimulation({ length: 1 }), 3)), /挑战成功/);
  for (const measuredPeriod of [1.94999, 1.95, 2.05, 2.05001]) {
    const text = feedback(4, { A: { measuredPeriod } });
    assert.equal(text.includes('成功'), [1.95, 2.05].includes(measuredPeriod));
  }
});

test('防剧透：猜想只框整组；挑战遍历所有摆长和成败结果，只按调节、松手的动作记录接力', () => {
  const state = hints.createState({ slug: SLUG, hints: HINTS, storage: null });
  const predict = { mode: 'pendulum', stepId: 'predict' };
  const first = state.select(predict);
  assert.equal(first.type, 'glow');
  assert.equal(first.from, 'guesses');
  assert.equal(first.to, undefined);
  assert.equal(state.select({ ...predict, collapsed: true }), null);
  for (const prediction of Object.keys(STEPS[0].predictions)) assert.equal(state.select({ ...predict, prediction }), null);
  for (const hint of HINTS) assert.match(hint.label, /^.{2,4}$/u);
  for (const expected of ['challengeLength', 'challengeLaunch', null]) {
    for (let n = 4; n <= 16; n++) {
      const sim = stepExactSeconds(createSimulation({ length: n / 10 }), 3);
      const ctx = { ...sim, stepId: 'challenge', mode: 'pendulum', started: true, observed: true };
      const action = state.select(ctx);
      assert.equal(action?.id ?? null, expected);
      if (action) {
        assert.equal(action.from, expected === 'challengeLength' ? 'lengthControls' : 'play');
        assert.equal(action.to, undefined);
        assert.equal(action.label, expected === 'challengeLength' ? '调摆长' : '点松手');
      }
    }
    if (expected) state.complete(expected);
  }
});

// 使用页面里的真实 ID、数据属性和脚本顺序。模拟缩放、平移后的 SVG 坐标及指针捕获。
const directory = new URL('../lessons/06-pendulum/', import.meta.url);
const html = readFileSync(new URL('index.html', directory), 'utf8');
function mount({ shared = true } = {}) {
  const nodes = new Map(), saved = new Map();
  const get = id => nodes.get(id);
  const scale = .7;
  function node(id = '') {
    const attrs = new Map(), classes = new Set();
    return {
      id, dataset: {}, style: {}, children: [], open: false,
      classList: {
        toggle(k, v) { if (v) classes.add(k); else classes.delete(k); },
        remove: k => classes.delete(k), contains: k => classes.has(k)
      },
      setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute: k => attrs.get(k), removeAttribute: k => attrs.delete(k),
      toggleAttribute(k, v) { this[k] = v; }, append(...children) { this.children.push(...children); },
      appendChild(child) { this.children.push(child); }, replaceChildren(...children) { this.children = children; },
      addEventListener(type, fn) {
        const prior = this[type];
        this[type] = (event = { type }) => { prior?.(event); fn(event); };
      },
      click() { if (!this.disabled) this.onclick(); }, closest() { return this; },
      getBoundingClientRect() { return { left: this.left ?? 20, top: this.top ?? 100, width: 100, height: 42 }; },
      createSVGPoint: () => ({ matrixTransform(fn) { return fn(this.x, this.y); } }),
      getScreenCTM() {
        const parent = id.startsWith('ball') ? get('pendulum' + id.at(-1)) : id.startsWith('lengthKnob') ? get('post' + id.at(-1)) : null;
        const { e: left, f: top } = parent?.getScreenCTM() || { e: 32, f: 231 };
        const [, x, y] = attrs.get('transform')?.match(/translate\(([-\d.]+) ([-\d.]+)\)/) ?? [null, 0, 0];
        const e = left + scale * x, f = top + scale * y;
        return { a: scale, b: 0, c: 0, d: scale, e, f, inverse: () => (px, py) => ({ x: (px - e) / scale, y: (py - f) / scale }) };
      },
      querySelector(selector) {
        if (!nodes.has(selector)) nodes.set(selector, node(selector));
        return get(selector);
      },
      getTotalLength: () => 80, getPointAtLength: x => ({ x, y: 0 }),
      setPointerCapture(id) { this.captured = id; }, hasPointerCapture(id) { return this.captured === id; },
      releasePointerCapture() { this.captured = null; },
      showModal() { this.open = true; }, close() { this.open = false; this.onclose(); }
    };
  }
  for (const [tag, id] of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    assert.ok(!nodes.has(id), `重复的 id: ${id}`);
    const el = node(id);
    for (const [, key, value] of tag.matchAll(/data-([a-z-]+)="([^"]+)"/g)) {
      el.dataset[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
    el.ownerSVGElement = get(el.dataset.weightMass ? 'weights' : 'labSvg');
    nodes.set(id, el);
  }
  let tick;
  const document = {
    ...node(), hidden: false, getElementById: get, createElement: () => node(), body: node(),
    querySelectorAll(selector) {
      if (selector === '[data-predict]') return get('stepActions').children.filter(b => b.dataset.predict);
      return [...nodes.values()].filter(n => Object.keys(n.dataset).some(k =>
        selector === `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`));
    }
  };
  const window = { ...node(), document, requestAnimationFrame(fn) { tick = fn; return 1; }, cancelAnimationFrame() { tick = null; } };
  const env = vm.createContext({ window, document, performance, innerWidth: 1194, getComputedStyle: () => ({ pointerEvents: 'none' }),
    setTimeout(fn) { fn(); }, clearTimeout() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) },
    setInterval(fn) { tick = fn; return 1; }, clearInterval() { if (!shared) tick = null; } });
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (!shared && src.startsWith('../../shared/')) continue;
    vm.runInContext(readFileSync(new URL(src, directory), 'utf8'), env, { filename: src });
  }
  function pointer(type, target, clientX = 100, clientY = 300, pointerType = 'touch') {
    const event = { type, target: get(target), clientX, clientY, pointerType, pointerId: 1, button: 0, preventDefault() {} };
    window[type]?.(event);
    if (type === 'pointerdown') get('labStage').pointerdown(event);
  }
  const key = (target, key) => get('labStage').keydown({ target: get(target), key, preventDefault() {} });
  return { lab: window.__LAB__, window, get, pointer, key, saved, scale, frame: time => tick(time) };
}

test('页面双别名、猜想光环包围全部换行选项，提示和讲解独立，实测后才评价猜想', () => {
  const { lab, window, get, saved } = mount();
  assert.equal(window.__PENDULUM_LAB__, lab);
  assert.equal(window.PendulumKernel.G, 10);
  assert.equal(lab.getSnapshot().stepId, 'predict');
  assert.equal(lab.getHintState().activeId, 'predict');
  assert.equal(lab.getHintState().type, 'glow');
  assert.equal(get('periodA').textContent, '—');
  const buttons = get('stepActions').children;
  buttons[1].left = 133;
  buttons[2].top = 151;
  buttons[3].left = 350; // 下一步在框外
  lab.setGuideCollapsed(true);
  assert.equal(lab.getHintState().visible, false);
  lab.setHintsEnabled(false);
  assert.equal(get('appShell').classList.contains('hints-off'), true);
  lab.setGuideCollapsed(false);
  assert.equal(lab.getHintState().staticVisible, false);
  lab.setHintsEnabled(true);
  const ring = get('.hint-glow');
  assert.deepEqual(['x', 'y', 'width', 'height'].map(k => +ring.getAttribute(k)), [15, 95, 223, 103]);
  buttons[0].click();
  assert.ok(JSON.parse(saved.get('hints:06-pendulum')).completed.includes('predict'));
  assert.equal(lab.getSnapshot().prediction, 'heavy');
  assert.equal(lab.getHintState().visible, false);
  lab.stepExactSeconds(1.95);
  assert.equal(get('lessonFeedback').hidden, true);
  assert.equal(buttons[2].disabled, true);
  const snap = lab.stepExactSeconds(.1);
  assert.equal(get('periodA').textContent, snap.A.measuredPeriod.toFixed(3));
  assert.equal(get('periodA').textContent, get('periodB').textContent);
  assert.match(get('lessonFeedback').textContent, /两个一样快/);
  buttons[3].click();
  assert.equal(lab.getSnapshot().stepId, 'mass');
  assert.equal(lab.getSnapshot().prediction, null);
  assert.equal(lab.getHintState().activeId, 'weight');
});

test('家长抽屉暂停并同步切步，重开显示当前步骤；慢放、切后台和切步恢复', () => {
  const { lab, window, get, frame } = mount();
  get('btnSlowMo').click();
  get('btnPlayPause').click();
  frame(0);
  frame(1000);
  near(lab.getSnapshot().t, .03, 1e-12);
  get('btnParentGuide').click();
  assert.equal(lab.getSnapshot().running, false);
  assert.equal(lab.getSnapshot().parentDrawerOpen, true);
  assert.equal(lab.getHintState().visible, false);
  assert.match(get('parentStepTitle').textContent, /先猜一猜/);
  assert.equal(get('parentDrawerContent').children[2].children[1].textContent, STEPS[0].principle);
  lab.setGuideCollapsed(true);
  lab.selectLessonStep(3);
  let snap = lab.getSnapshot();
  assert.equal(snap.parentDrawerOpen, false);
  assert.equal(get('btnParentGuide').getAttribute('aria-expanded'), 'false');
  assert.equal(snap.guideCollapsed, true);
  assert.equal(snap.timeScale, 1);
  assert.equal(get('trailB').hidden, false);
  get('btnParentGuide').click();
  assert.match(get('parentStepTitle').textContent, /第 4 步 · 改变摆长/);
  assert.equal(get('parentDrawerContent').children[2].children[1].textContent, STEPS[3].principle);
  get('btnCloseParent').click();
  get('btnPlayPause').click();
  for (const speed of [.5, .25, 1]) {
    get('btnSlowMo').click();
    assert.equal(lab.getSnapshot().timeScale, speed);
  }
  frame(0);
  frame(40);
  window.document.hidden = true;
  window.document.visibilitychange();
  window.document.hidden = false;
  window.document.visibilitychange();
  snap = lab.getSnapshot();
  assert.equal(snap.running, false);
  assert.equal(snap.t, .04);
});

test('实时播放分别更新两个节拍器，等较慢的摆也回来才下结论；暂停后再展示调长提示', () => {
  const { lab, get, frame } = mount();
  lab.selectLessonStep(3);
  get('btnPlayPause').click();
  for (let i = 0; i <= 32; i++) frame(i * 50);
  assert.equal(get('periodA').textContent, '—');
  assert.equal(get('cyclesA').textContent, '0 次');
  assert.equal(get('periodB').textContent, exactPeriod(.6, 20).toFixed(3));
  assert.equal(get('cyclesB').textContent, '1 次');
  assert.equal(get('lessonFeedback').hidden, true);
  for (let i = 33; i <= 45; i++) frame(i * 50);
  assert.equal(get('periodA').textContent, exactPeriod(1.2, 20).toFixed(3));
  assert.match(get('lessonFeedback').textContent, /B 先回来/);
  assert.equal(lab.getHintState().visible, false);
  get('btnPlayPause').click();
  assert.equal(lab.getHintState().activeId, 'length');
  get('btnLengthPlus').click();
  assert.equal(lab.getHintState().visible, false);
  assert.equal(get('periodB').textContent, '—');
  assert.equal(get('lessonFeedback').hidden, true);
});

test('验收接口拒绝非法时间时保持原时钟、按钮和拖动预览，之后仍可继续播放', () => {
  const { lab, get, frame, pointer } = mount();
  get('btnPlayPause').click();
  frame(0);
  frame(40);
  const before = lab.getSnapshot();
  assert.equal(before.running, true);
  const invalid = { name: 'RangeError', message: '时间应为非负有限数' };
  for (const dt of [-1, NaN, Infinity, '1']) {
    assert.throws(() => lab.stepExactSeconds(dt), invalid);
    assert.deepEqual(lab.getSnapshot(), before);
    assert.equal(get('playText').textContent, '暂停');
    assert.equal(get('timerValue').textContent, '0.04 s');
  }
  assert.throws(() => lab.stepExactSeconds(1e14), { name: 'RangeError', message: '时间超出计时范围' });
  assert.deepEqual(lab.getSnapshot(), before);
  assert.equal(get('playText').textContent, '暂停');
  frame(80);
  assert.equal(lab.getSnapshot().t, .08);
  pointer('pointerdown', 'lengthKnobA');
  pointer('pointermove', 'lengthKnobA', 100, 350);
  const preview = lab.getSnapshot();
  assert.notEqual(preview.A.length, before.A.length);
  assert.throws(() => lab.stepExactSeconds(NaN), invalid);
  assert.equal(get('labSvg').captured, 1);
  assert.deepEqual(lab.getSnapshot(), preview);
  pointer('pointercancel', 'lengthKnobA');
  assert.equal(lab.getSnapshot().running, true);
  assert.equal(lab.getSnapshot().t, .08);
});

test('同值、格点边界、视图开关和快照修改均不抹掉计时、猜想或播放状态；单双摆可切换', () => {
  const { lab, get, key, pointer } = mount();
  get('stepActions').children[2].click();
  const snapshot = lab.stepExactSeconds(5);
  snapshot.initial.A.length = -1;
  snapshot.B.mass = -1;
  snapshot.ui.showTrail = true;
  get('btnPlayPause').click();
  const before = lab.getSnapshot();
  assert.equal(before.initial.A.length, 1);
  assert.equal(before.B.mass, 3);
  assert.equal(before.ui.showTrail, false);
  lab.setLength('A', 1.02);
  lab.setAngle('B', 26);
  lab.setMass('B', 3);
  lab.setCompareMode(true);
  get('btnCompare').click();
  key('weight3', 'Enter');
  pointer('pointerdown', 'weight3');
  pointer('pointerup', 'weight3');
  assert.deepEqual(lab.getSnapshot(), before);
  get('btnToggleScale').click();
  get('btnToggleTrail').click();
  assert.equal(get('dialA').hidden, true);
  assert.equal(get('trailA').hidden, false);
  assert.equal(lab.getSnapshot().t, 5);
  assert.equal(lab.getSnapshot().prediction, 'same');
  assert.equal(lab.getSnapshot().running, true);
  get('btnSingle').click();
  assert.equal(get('pendulumB').hidden, true);
  assert.equal(get('selector').hidden, true);
  assert.equal(lab.getSnapshot().B, null);
  assert.equal(lab.getSnapshot().t, 0);
  key('lengthKnobA', 'Home');
  key('ballA', 'End');
  const boundary = lab.stepExactSeconds(4);
  assert.equal(boundary.A.length, .4);
  assert.equal(boundary.A.angle, 45);
  key('lengthKnobA', 'ArrowUp');
  key('ballA', 'ArrowRight');
  get('btnAnglePlus').click();
  get('btnLengthMinus').click();
  lab.setCompareMode(false);
  assert.deepEqual(lab.getSnapshot(), boundary);
  get('btnCompare').click();
  assert.equal(lab.getSnapshot().B.mass, 3);
  get('btnSelectA').click();
  get('btnAngleMinus').click();
  get('btnLengthPlus').click();
  assert.equal(lab.getSnapshot().A.length, .5);
  assert.equal(lab.getSnapshot().A.angle, 40);
  assert.equal(lab.getSnapshot().B.length, 1);
  assert.throws(() => lab.setMass('C', 1), /A 或 B/);
  assert.throws(() => lab.setAngle('B', NaN), /有限数/);
  assert.throws(() => lab.setLength('A', Infinity), /有限数/);
  assert.throws(() => lab.setMass('A', 4), /砝码/);
});

test('双摆最长、最大角、最重球的运动包络与两根立柱、另一球和底座均有间隙', () => {
  const { lab, get, scale } = mount();
  for (const id of ['A', 'B']) {
    lab.setLength(id, 1.6);
    lab.setAngle(id, 45);
    lab.setMass(id, 3);
  }
  const origin = get('labSvg').getScreenCTM();
  function bounds(id) {
    const { e, f } = get('ball' + id).getScreenCTM();
    const x = (e - origin.e) / scale, y = (f - origin.f) / scale;
    const radius = Number(get('sphere' + id).getAttribute('r'));
    return { left: x - radius, right: x + radius, bottom: y + radius };
  }
  // 两球同相释放，分别取右端和半周期后的左端，检验即使相向也不相交的包络。
  const rightA = bounds('A'), rightB = bounds('B');
  const quarter = exactPeriod(1.6, 45) / 4;
  lab.stepExactSeconds(quarter);
  const lowestA = bounds('A'), lowestB = bounds('B');
  lab.stepExactSeconds(quarter);
  const leftA = bounds('A'), leftB = bounds('B');
  // SVG 立柱直径 34，胡桃木底座上沿 y = 456，额外留出描边和可见空隙。
  const postX = id => (get('post' + id).getScreenCTM().e - origin.e) / scale;
  assert.ok(leftA.left - (postX('A') + 17) >= 10, 'A 左端距立柱过近');
  assert.ok(postX('B') - 17 - rightB.right >= 10, 'B 右端距立柱过近');
  assert.ok(leftB.left - rightA.right >= 10, '两球相向端点过近');
  assert.ok(456 - Math.max(lowestA.bottom, lowestB.bottom) >= 10, '最低点距底座过近');
});

test('0.4 m 量角器保留完整的 5° 分度，主次刻度均在轴承外且避开摆球', () => {
  const { lab, get, scale } = mount();
  for (const id of ['A', 'B']) {
    lab.setLength(id, .4);
    const face = get('dial' + id).innerHTML;
    assert.ok(Number(face.match(/A([\d.]+) /)[1]) >= 46);
    const pivot = get('pendulum' + id).getScreenCTM();
    const ball = get('ball' + id).getScreenCTM();
    const ballEdge = Math.hypot(ball.e - pivot.e, ball.f - pivot.f) / scale - Number(get('sphere' + id).getAttribute('r'));
    const ticks = [...face.matchAll(/<path d="M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)"/g)];
    assert.equal(ticks.length, 19);
    for (const [i, [, x, y, x2, y2]] of ticks.entries()) {
      const outer = Math.hypot(x, y), inner = Math.hypot(x2, y2);
      near(Math.atan2(x, y) * 180 / Math.PI, i * 5 - 45, 1e-8);
      assert.ok(inner > 22 && inner < outer, `第 ${i + 1} 条刻度被轴承遮挡`);
      assert.ok(outer < ballEdge, `第 ${i + 1} 条刻度与摆球相交`);
    }
  }
});

test('拖摆球按圆弧预览，松开两摆从静止出发；反向拉起和键盘调角共用 5° 格点', () => {
  const { lab, get, key, pointer, frame } = mount();
  lab.selectLessonStep(2);
  assert.equal(lab.getHintState().activeId, 'angleLaunch');
  const pivot = get('pendulumA').getScreenCTM();
  const start = get('ballA').getScreenCTM();
  const radius = Math.hypot(start.e - pivot.e, start.f - pivot.f);
  const onArc = angle => [pivot.e + radius * Math.sin(angle * Math.PI / 180),
    pivot.f + radius * Math.cos(angle * Math.PI / 180)];
  pointer('pointerdown', 'ballA', ...onArc(15));
  pointer('pointermove', 'ballA', ...onArc(44));
  assert.equal(lab.getSnapshot().A.angle, 45);
  assert.equal(lab.getSnapshot().running, false);
  assert.equal(lab.getHintState().visible, false);
  const center = get('ballA').getScreenCTM();
  near(Math.hypot(center.e - pivot.e, center.f - pivot.f), radius, 1e-10);
  pointer('pointerup', 'ballA', ...onArc(44));
  let snap = lab.getSnapshot();
  assert.equal(snap.running, true);
  assert.equal(snap.A.omega, 0);
  assert.equal(snap.B.omega, 0);
  assert.equal(snap.B.angle, 30);
  frame(0);
  frame(40);
  assert.ok(lab.getSnapshot().A.omega < 0);
  assert.ok(lab.getSnapshot().B.omega < 0);
  get('btnReset').click();
  pointer('pointerdown', 'ballA', ...onArc(45));
  pointer('pointerup', 'ballA', ...onArc(-21));
  snap = lab.getSnapshot();
  assert.equal(snap.A.angle, 20);
  assert.ok(snap.A.theta < 0 && snap.B.theta < 0);
  key('ballA', 'ArrowLeft');
  assert.equal(lab.getSnapshot().A.angle, 15);
  assert.equal(lab.getSnapshot().running, false);
  key('ballA', ' ');
  assert.equal(lab.getSnapshot().running, true);
});

test('触控影子上移 52px，落空恢复，指尖与影子均可换砝码；鼠标无偏移，键盘点按选中摆球', () => {
  const { lab, get, pointer, key } = mount();
  lab.selectLessonStep(1);
  get('btnPlayPause').click(); // 换球前的松手不消耗换球后的提示
  lab.stepExactSeconds(3);
  get('btnPlayPause').click();
  const before = lab.getSnapshot();
  const A = get('ballA').getScreenCTM(), B = get('ballB').getScreenCTM();
  pointer('pointerdown', 'weight3');
  pointer('pointermove', 'weight3', 900, 500);
  assert.equal(get('dragGhost').style.top, '448px');
  assert.equal(get('dragGhost').hidden, false);
  assert.equal(lab.getSnapshot().running, false);
  pointer('pointerup', 'weight3', 900, 500);
  assert.equal(get('dragGhost').hidden, true);
  assert.deepEqual(lab.getSnapshot(), before);
  assert.equal(lab.getHintState().completed.includes('weight'), false);
  pointer('pointerdown', 'weight3');
  pointer('pointermove', 'weight3', B.e, B.f + 52);
  assert.equal(get('ballB').classList.contains('target'), true);
  pointer('pointerup', 'weight3', B.e, B.f + 52);
  assert.equal(lab.getSnapshot().B.mass, 3);
  assert.equal(lab.getSnapshot().t, 0);
  assert.equal(lab.getHintState().activeId, 'massLaunch');
  assert.equal(get('ballB').classList.contains('target'), false);
  const rest = get('ballA').getScreenCTM();
  pointer('pointerdown', 'weight2');
  pointer('pointerup', 'weight2', rest.e, rest.f);
  assert.equal(lab.getSnapshot().A.mass, 2);
  key('weight3', ' ');
  assert.equal(lab.getSnapshot().A.mass, 3);
  pointer('pointerdown', 'weight1', 100, 300, 'mouse');
  pointer('pointermove', 'weight1', rest.e, rest.f, 'mouse');
  assert.equal(get('dragGhost').style.top, `${rest.f}px`);
  pointer('pointerup', 'weight1', rest.e, rest.f, 'mouse');
  assert.equal(lab.getSnapshot().A.mass, 1);
  assert.ok(A.e < B.e);
  const after = lab.stepExactSeconds(3);
  assert.equal(after.A.measuredPeriod, after.B.measuredPeriod);
  assert.match(get('lessonFeedback').textContent, /不改变周期/);
});

test('取消、丢失捕获、缩放和旋屏撤销三种拖拽，保留猜想、计时及播放，迟到的松手不提交预览', () => {
  const { lab, get, window, pointer } = mount();
  get('stepActions').children[0].click();
  lab.stepExactSeconds(2.4);
  get('btnPlayPause').click();
  const original = lab.getSnapshot();
  for (const target of ['ballA', 'lengthKnobB', 'weight2']) {
    const owner = get(target).ownerSVGElement;
    for (const exit of ['pointercancel', 'lostpointercapture', 'resize', 'orientationchange']) {
      pointer('pointerdown', target);
      assert.equal(owner.captured, 1);
      pointer('pointermove', target, 300, 380);
      assert.equal(lab.getSnapshot().running, false);
      if (target === 'weight2') assert.equal(get('dragGhost').hidden, false);
      else assert.equal(lab.getSnapshot().t, 0);
      if (exit === 'resize' || exit === 'orientationchange') window[exit]();
      else pointer(exit, target);
      assert.equal(owner.captured, null);
      assert.equal(get('dragGhost').hidden, true);
      assert.deepEqual(lab.getSnapshot(), original);
      pointer('pointerup', target, 300, 380);
      assert.deepEqual(lab.getSnapshot(), original);
    }
  }
  for (const target of ['ballA', 'lengthKnobA']) {
    pointer('pointerdown', target);
    pointer('pointermove', target, 300, 380);
    pointer('pointerup', target);
    assert.deepEqual(lab.getSnapshot(), original);
    pointer('pointerdown', target);
    pointer('pointerup', target, 102, 301);
    assert.equal(lab.getSnapshot().t, original.t);
    assert.equal(lab.getSnapshot().prediction, original.prediction);
    get('btnSelectB').click();
  }
  pointer('pointerdown', 'lengthKnobA');
  pointer('pointermove', 'lengthKnobA', 100, 350);
  get('btnParentGuide').click();
  pointer('pointerup', 'lengthKnobA', 100, 350);
  assert.equal(lab.getSnapshot().running, false);
  assert.equal(lab.getSnapshot().A.length, 1);
  assert.equal(lab.getSnapshot().t, original.t);
});

test('挑战切到双摆只提示切回单摆，调长或播放均不消耗两个阶段的单摆提示', () => {
  const { lab, get, saved } = mount();
  lab.selectLessonStep(4);
  for (const expected of ['challengeLength', 'challengeLaunch']) {
    const before = lab.getHintState();
    const progress = saved.get('hints:06-pendulum');
    assert.equal(before.activeId, expected);
    lab.setCompareMode(true);
    assert.equal(lab.getHintState().visible, false);
    assert.match(get('lessonFeedback').textContent, /切回「单摆」/);
    get('btnLengthPlus').click();
    lab.setLength('A', .9);
    assert.equal(lab.getHintState().activeId, null);
    get('btnPlayPause').click();
    lab.stepExactSeconds(3);
    assert.equal(lab.getHintState().activeId, null);
    assert.match(get('lessonFeedback').textContent, /切回「单摆」/);
    assert.deepEqual(lab.getHintState().completed, before.completed);
    assert.equal(saved.get('hints:06-pendulum'), progress);
    lab.setCompareMode(false);
    assert.equal(lab.getHintState().activeId, expected);
    if (expected === 'challengeLength') get('btnLengthMinus').click();
  }
  get('btnPlayPause').click();
  assert.ok(lab.getHintState().completed.includes('challengeLaunch'));
});

test('挑战提示只在提交有效摆长后接力，增减、命中、越过、重播相同；松手并完整测量才判成功', () => {
  const { lab, get, pointer, scale } = mount();
  lab.selectLessonStep(3);
  lab.setLength('B', 1);
  get('btnPlayPause').click();
  lab.selectLessonStep(4);
  assert.equal(lab.getHintState().activeId, 'challengeLength');
  assert.equal(get('pendulumB').hidden, true);
  assert.equal(get('lengthValue').textContent, '0.6 m');
  get('btnPlayPause').click();
  get('btnPlayPause').click();
  assert.equal(lab.getHintState().activeId, 'challengeLength');
  assert.equal(lab.getHintState().completed.includes('challengeLaunch'), false);
  for (const length of [.5, .7, 1.3, 1]) {
    lab.selectLessonStep(4);
    lab.setHintsEnabled(false);
    lab.setHintsEnabled(true);
    lab.setAngle('A', 20);
    lab.setLength('A', .6);
    const y = 300 + (length - .6) * 200 * scale;
    pointer('pointerdown', 'lengthKnobA');
    pointer('pointermove', 'lengthKnobA', 100, y);
    assert.equal(lab.getSnapshot().A.length, length);
    pointer('pointerup', 'lengthKnobA');
    assert.equal(lab.getHintState().activeId, 'challengeLength');
    pointer('pointerdown', 'lengthKnobA');
    pointer('pointerup', 'lengthKnobA', 100, y);
    assert.equal(lab.getSnapshot().A.length, length);
    assert.equal(lab.getHintState().activeId, 'challengeLaunch');
    assert.equal(get('lessonFeedback').hidden, true);
    get('btnPlayPause').click();
    assert.equal(lab.getHintState().visible, false);
    lab.stepExactSeconds(1.1);
    assert.equal(lab.getHintState().activeId, null);
    assert.equal(get('lessonFeedback').hidden, true);
    const result = lab.stepExactSeconds(1.5);
    assert.equal(get('lessonFeedback').textContent.includes('成功'), length === 1);
    assert.equal(get('periodA').textContent, result.A.measuredPeriod.toFixed(3));
  }
  get('stepActions').children[0].click();
  assert.equal(lab.getSnapshot().A.length, .6);
  assert.equal(lab.getSnapshot().t, 0);
});

test('公共脚本缺失时仍有简化步骤、静态提示、定时器和测量反馈', () => {
  const { lab, get, frame } = mount({ shared: false });
  assert.equal(get('btnParentGuide').hidden, true);
  assert.equal(get('lessonPrompt').textContent, STEPS[0].fallbackPrompt);
  get('btnToggleHints').click();
  assert.equal(lab.getHintState().staticVisible, false);
  get('btnCollapseGuide').click();
  get('stepTabs').children[3].click();
  assert.equal(lab.getSnapshot().guideCollapsed, true);
  get('btnPlayPause').click();
  for (let i = 0; i < 120; i++) frame();
  get('btnPlayPause').click();
  assert.equal(lab.getSnapshot().t, 2.4);
  assert.match(get('lessonFeedback').textContent, /B 先回来/);
});
