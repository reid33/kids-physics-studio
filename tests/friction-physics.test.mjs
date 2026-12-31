import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import K, { G, L, SURFACES, createSimulation, resetSimulation, stepExactSeconds } from '../lessons/04-friction/physics.js';
import lesson from '../lessons/04-friction/lesson.js';
import { createState } from '../shared/hints.js';

const close = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} 应接近 ${expected}（误差 < ${tolerance}）`);
const run = (angle, surface = 'wood', m = 1) => stepExactSeconds(createSimulation({ angle, surface, m }), 10);

test('内核支持 CommonJS 默认与 ESM 命名导入；拒绝非法格点、材质、质量和时间', () => {
  assert.equal(createRequire(import.meta.url)('../lessons/04-friction/physics.js'), K);
  assert.equal(K.createSimulation, createSimulation);
  assert.equal(G, 10);
  assert.equal(L, 2);
  for (const invalid of [{ angle: 4 }, { angle: 46 }, { angle: 19.5 }, { angle: NaN }, { surface: 'ice' },
    { surface: 'constructor' }, { surface: null }, { m: 0 }, { m: 4 }, { m: 1.5 }]) {
    assert.throws(() => createSimulation(invalid), RangeError);
  }
  const sim = run(25, 'aluminum', 2);
  for (const dt of [NaN, Infinity, -1]) assert.throws(() => stepExactSeconds(sim, dt), RangeError);
  assert.equal(resetSimulation(sim, { angle: 5 }), sim);
  assert.deepEqual(sim, createSimulation({ angle: 5, surface: 'aluminum', m: 2 }));
});

test('1 · 胡桃木 15° 静摩擦小于上限，观察满 0.8 秒才判停住', () => {
  const sim = createSimulation({ angle: 15, surface: 'wood', m: 1 });
  close(sim.fParallel, 2.588190451);
  close(sim.normal, 9.659258263, 1e-9);
  close(sim.fStaticMax, .35 * sim.normal);
  assert.ok(sim.fFriction < sim.fStaticMax);
  assert.equal(sim.fFriction, sim.fParallel);
  assert.deepEqual([sim.netForce, sim.a, sim.s, sim.v], [0, 0, 0, 0]);
  for (let i = 0; i < 7; i++) stepExactSeconds(sim, .1);
  assert.equal(sim.outcome, null);
  assert.equal(sim.finished, false);
  stepExactSeconds(sim, .1);
  assert.deepEqual([sim.t, sim.s, sim.v, sim.outcome, sim.finished], [.8, 0, 0, 'stuck', true]);
  assert.deepEqual(stepExactSeconds(sim, 10), run(15));
});

test('2 · 木面 19° 和 20° 分别落在起滑临界两侧，切换到动摩擦后精确定格', () => {
  assert.ok(Math.tan(19 * Math.PI / 180) < .35 && Math.tan(20 * Math.PI / 180) > .35);
  assert.equal(run(19).outcome, 'stuck');
  const sim = createSimulation({ angle: 20 });
  assert.ok(sim.fParallel > sim.fStaticMax);
  close(sim.fFriction, .28 * sim.normal);
  close(sim.a, .789, 1e-3);
  close(sim.tEnd, 2.251, 1e-2);
  stepExactSeconds(sim, sim.tEnd / 2);
  close(sim.s, .5);
  close(sim.v, sim.vEnd / 2);
  assert.equal(sim.outcome, null);
  stepExactSeconds(sim, sim.tEnd / 2);
  assert.deepEqual([sim.t, sim.s, sim.v, sim.outcome, sim.finished], [sim.tEnd, 2, sim.vEnd, 'slid', true]);
  assert.deepEqual(stepExactSeconds(sim, 100), run(20));
});

test('3 · 木面 30° 解析解：任意帧长下位置、速率和到达时刻不漂移', () => {
  const sim = createSimulation({ angle: 30 });
  close(sim.a, 2.575, 1e-3);
  close(sim.tEnd, 1.246, 1e-2);
  close(sim.vEnd, 3.209, 1e-2);
  for (let i = 0; i < 10000; i++) stepExactSeconds(sim, .0001);
  assert.equal(sim.t, 1);
  close(sim.s, sim.a / 2);
  close(sim.v, sim.a);
  stepExactSeconds(sim, .023456);
  close(sim.v ** 2, 2 * sim.a * sim.s);
  assert.deepEqual(stepExactSeconds(sim, 1e6), run(30));
  assert.equal(sim.t, Math.sqrt(2 * L / sim.a));
  assert.equal(sim.v, Math.sqrt(2 * sim.a * L));
  assert.equal(sim.s, L);
});

test('4 · 木面 30° 从 1 kg 换到 3 kg，运动相同，受力放大三倍', () => {
  const light = run(30), heavy = run(30, 'wood', 3);
  for (const key of ['a', 'tEnd', 'vEnd', 't', 's', 'v']) assert.equal(light[key], heavy[key]);
  for (const key of ['fParallel', 'fFriction', 'normal', 'fStaticMax', 'netForce']) close(heavy[key], 3 * light[key]);
});

test('5 · 25° 铝面最快、木面次之、砂纸静止', () => {
  const al = run(25, 'aluminum'), wood = run(25), sand = run(25, 'sandpaper');
  close(al.a, 3.320, 1e-3);
  close(wood.a, 1.689, 1e-3);
  assert.ok(al.a > wood.a && wood.a > sand.a);
  assert.ok(al.t < wood.t && al.v > wood.v);
  assert.deepEqual([al.outcome, wood.outcome, sand.outcome, sand.a], ['slid', 'slid', 'stuck', 0]);
});

test('6 · 砂纸 30° 停住、31° 起滑；遍历全部倾角和质量，核对三种坡面的分界和受力', () => {
  assert.equal(run(30, 'sandpaper').outcome, 'stuck');
  assert.equal(run(31, 'sandpaper').outcome, 'slid');
  for (const [surface, muS, muK, threshold] of [['aluminum', .15, .1, 9], ['wood', .35, .28, 20], ['sandpaper', .6, .5, 31]]) {
    assert.equal(SURFACES[surface].muS, muS);
    assert.equal(SURFACES[surface].muK, muK);
    for (const m of [1, 2, 3]) {
      for (let angle = 5; angle <= 45; angle++) {
        const sim = run(angle, surface, m);
        assert.equal(sim.outcome, angle < threshold ? 'stuck' : 'slid');
        close(Math.hypot(sim.fParallel, sim.normal), m * G);
        close(sim.netForce, m * sim.a);
        close(sim.fFriction, angle < threshold ? sim.fParallel : muK * sim.normal);
      }
    }
  }
});

test('五步预设、节奏、家长原理与猜想选项齐全；反馈按实际结果，不提前宣布答案', () => {
  const { STEPS, THEORY, feedback } = lesson;
  assert.equal(lesson.SLUG, '04-friction');
  assert.deepEqual(STEPS.map(s => [s.id, s.shortTitle, s.preset.angle, s.showForces, s.showVelocity, s.timeScale]), [
    ['predict', '先猜一猜', 15, false, false, 1], ['angle', '抬高斜坡', 15, false, true, 1],
    ['surface', '换种坡面', 25, false, true, 1], ['forces', '看清受力', 25, true, true, .5],
    ['challenge', '停坡挑战', 30, true, true, 1]
  ]);
  assert.deepEqual(Object.values(STEPS[0].predictions), ['马上滑下去', '稳稳停在坡上', '慢慢匀速滑下']);
  assert.match(THEORY.flat().join(''), /10 m\/s².*9\.8 m\/s²/);
  for (const [i, step] of STEPS.entries()) {
    assert.equal(step.preset.surface, 'wood');
    assert.equal(step.preset.m, 1);
    for (const key of ['goal', 'question', 'principle', 'misconception']) assert.ok(step[key]);
    assert.equal(feedback(i, createSimulation(step.preset), 'stuck'), '');
  }
  assert.match(feedback(0, run(15), 'stuck'), /猜对.*静摩擦/);
  assert.match(feedback(0, run(30), 'slid'), /猜对.*越滑越快/);
  assert.doesNotMatch(feedback(0, run(15), 'uniform'), /猜对/);
  assert.match(feedback(1, run(19)), /停在.*抬高/);
  assert.match(feedback(1, run(30)), /3\.21 m\/s/);
  assert.match(feedback(2, run(25, 'aluminum', 3)), /3 kg.*3\.64 m\/s.*换砝码不改变滑行速度/);
  assert.match(feedback(2, run(25, 'sandpaper')), /停在/);
  assert.match(feedback(3, run(25)), /蓝箭头更长/);
  assert.match(feedback(3, run(15)), /一样长/);
  assert.match(feedback(3, run(25), null, false), /打开「显示受力」/);
  assert.match(feedback(4, run(20, 'aluminum')), /胡桃木面/);
  assert.match(feedback(4, run(19)), /停住/);
  assert.match(feedback(4, run(21)), /调低/);
  assert.doesNotMatch(feedback(4, stepExactSeconds(createSimulation({ angle: 20 }), 2)), /成功|20°/);
  for (const m of [1, 2, 3]) assert.match(feedback(4, run(20, 'wood', m)), /挑战成功.*20°/);
});

test('猜想只框整组；挑战只依赖调角和松手记录，与角度、砝码、材质和结果无关', () => {
  const hints = createState({ slug: lesson.SLUG, hints: lesson.HINTS, storage: null });
  const predict = { mode: 'friction', stepId: 'predict' };
  const guess = hints.select(predict);
  assert.deepEqual([guess.id, guess.from, guess.type, guess.to], ['predict', 'guesses', 'glow', undefined]);
  assert.equal(hints.select({ ...predict, collapsed: true }), null);
  assert.equal(hints.select({ ...predict, canPredict: false }), null);
  for (const prediction of Object.keys(lesson.STEPS[0].predictions)) {
    assert.equal(hints.select({ ...predict, prediction }).from, 'play');
  }
  const challenge = { mode: 'friction', stepId: 'challenge' };
  for (const id of ['challengeAngle', 'challengeLaunch', null]) {
    for (const sim of [run(5), run(19), run(20), run(21), run(20, 'sandpaper', 3), run(45, 'aluminum')]) {
      const hint = hints.select({ ...challenge, ...sim, observed: true });
      assert.equal(hint?.id ?? null, id);
      if (!hint) continue;
      assert.equal(hint.from, id === 'challengeAngle' ? 'angleControls' : 'play');
      assert.doesNotMatch(hint.label, /\d|升|降|高|低/);
      assert.equal(hint.to, undefined);
    }
    if (id) hints.complete(id);
  }
});

// 按页面顺序执行经典脚本，使用带缩放、平移和坡板旋转的 SVG 坐标系模拟触控。
const directory = new URL('../lessons/04-friction/', import.meta.url);
const html = readFileSync(new URL('index.html', directory), 'utf8');
function mount({ shared = true } = {}) {
  const nodes = new Map(), saved = new Map();
  const get = id => nodes.get(id);
  const scale = .75;
  function matrix(x, y, rad = 0) {
    const a = Math.cos(rad) * scale, b = Math.sin(rad) * scale;
    const e = 30 + x * scale, f = 220 + y * scale;
    return { a, b, c: -b, d: a, e, f, inverse: () => (px, py) => ({
      x: (a * (px - e) + b * (py - f)) / scale ** 2,
      y: (a * (py - f) - b * (px - e)) / scale ** 2
    }) };
  }
  function node(id) {
    const attrs = new Map(), classes = new Set();
    return {
      id, children: [], dataset: {}, style: {}, open: false,
      classList: { toggle(k, v) { if (v) classes.add(k); else classes.delete(k); }, remove: k => classes.delete(k), contains: k => classes.has(k) },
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
        const [, x, y] = attrs.get('transform')?.match(/translate\(([-\d.]+) ([-\d.]+)\)/) ?? [null, 0, 0];
        if (id !== 'block') return matrix(+x, +y);
        const angle = Number(get('ramp').getAttribute('transform').match(/\d+/)[0]) * Math.PI / 180;
        return matrix(743 + x * Math.cos(angle) - y * Math.sin(angle), 504 + x * Math.sin(angle) + y * Math.cos(angle), angle);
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
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    assert.ok(!nodes.has(id), `重复的 id: ${id}`);
    nodes.set(id, node(id));
  }
  get('angleKnob').ownerSVGElement = get('labSvg');
  for (const [, id, key, value] of html.matchAll(/id="([^"]+)" data-(view|surface)="([^"]+)"/g)) get(id).dataset[key] = value;
  let weights, tick;
  const document = {
    ...node(), hidden: false, getElementById: get, createElement: () => node(), body: node(),
    querySelector: () => weights[2],
    querySelectorAll(selector) {
      if (selector === '[data-weight-mass]') {
        weights ??= Array.from(get('weights').innerHTML.matchAll(/data-weight-mass="(\d)"/g), ([, weightMass]) =>
          Object.assign(node(), { dataset: { weightMass }, ownerSVGElement: get('weights') }));
        return weights;
      }
      if (selector === '[data-predict]') return get('stepActions').children.filter(b => b.dataset.predict);
      return [...nodes.values()].filter(n => Object.keys(n.dataset).some(k => selector === `[data-${k}]`));
    }
  };
  const window = { ...node(), document, requestAnimationFrame(fn) { tick = fn; return 1; }, cancelAnimationFrame() { tick = null; } };
  const env = vm.createContext({ window, document, performance, innerWidth: 1194, getComputedStyle: () => ({ pointerEvents: 'none' }),
    setTimeout(fn) { fn(); }, clearTimeout() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) },
    setInterval(fn) { tick = fn; return 1; }, clearInterval() { tick = null; } });
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (!shared && src.startsWith('../../shared/')) continue;
    vm.runInContext(readFileSync(new URL(src, directory), 'utf8'), env, { filename: src });
  }
  function pointer(type, target, clientX = 100, clientY = 300, pointerType = 'touch') {
    const event = { type, target, clientX, clientY, pointerType, pointerId: 1, button: 0, preventDefault() {} };
    window[type]?.(event);
    if (type === 'pointerdown') get('labStage').pointerdown(event);
  }
  const key = (target, key) => get('labStage').keydown({ target, key, preventDefault() {} });
  return { lab: window.__LAB__, window, get, weights, pointer, key, saved, frame: time => tick(time) };
}

test('页面挂载双别名，整组猜想换行后仍只画一个光环；开关提示、讲解与猜想锁定独立', () => {
  const { lab, window, get, saved } = mount();
  assert.equal(lab, window.__FRICTION_LAB__);
  assert.equal(window.FrictionKernel.L, 2);
  assert.equal(window.FrictionLesson.SLUG, lesson.SLUG);
  const choices = get('stepActions').children.filter(b => b.dataset.predict);
  assert.deepEqual(choices.map(b => b.textContent), Object.values(lesson.STEPS[0].predictions));
  choices[1].left = 140;
  choices[2].top = 150;
  lab.setGuideCollapsed(true);
  assert.equal(lab.getHintState().visible, false);
  lab.setGuideCollapsed(false);
  assert.equal(lab.getHintState().activeId, 'predict');
  assert.equal(get('.hint-glow').getAttribute('width'), '230');
  assert.equal(get('.hint-glow').getAttribute('height'), '102');
  choices[1].click();
  assert.equal(lab.getHintState().activeId, 'launch');
  get('btnPlayPause').click();
  assert.ok(choices.every(b => b.disabled));
  choices[0].click();
  assert.equal(lab.stepExactSeconds(1).prediction, 'stuck');
  assert.match(get('lessonFeedback').textContent, /猜对/);
  get('btnToggleHints').click();
  assert.equal(JSON.parse(saved.get('hints:04-friction')).enabled, false);
  assert.equal(lab.getHintState().staticVisible, false);
  assert.equal(get('lessonBody').hidden, false);
  get('btnCollapseGuide').click();
  lab.selectLessonStep(1);
  for (const id of ['stageHints', 'trayHint', 'surfaceHint']) assert.equal(get(id).hidden, true);
  lab.setHintsEnabled(true);
  assert.equal(lab.getHintState().guideCollapsed, true);
  assert.equal(get('lessonBody').hidden, true);
  assert.equal(get('stageHints').hidden, false);
  assert.equal(lab.getHintState().activeId, 'angle');
});

test('家长抽屉暂停播放，打开时切步同步关闭，再开仅展示新步骤原理', () => {
  const { lab, get, frame } = mount();
  get('btnPlayPause').click();
  frame(0);
  frame(40);
  const guide = get('btnParentGuide');
  guide.click();
  assert.equal(lab.getSnapshot().running, false);
  assert.equal(lab.getSnapshot().t, .04);
  assert.equal(lab.getSnapshot().parentDrawerOpen, true);
  assert.equal(lab.getHintState().visible, false);
  assert.match(get('parentStepTitle').textContent, /先猜一猜/);
  lab.selectLessonStep(3);
  assert.equal(lab.getSnapshot().parentDrawerOpen, false);
  assert.equal(guide.getAttribute('aria-expanded'), 'false');
  guide.click();
  assert.equal(get('parentStepTitle').textContent, '第 4 步 · 看清受力');
  const sections = get('parentDrawerContent').children;
  assert.equal(sections.length, 4 + lesson.THEORY.length);
  assert.equal(sections[2].children[1].textContent, lesson.STEPS[3].principle);
  assert.ok(!sections.some(s => s.children[1].textContent === lesson.STEPS[0].principle));
  get('btnCloseParent').click();
  assert.equal(lab.getHintState().activeId, 'forcesLaunch');
});

test('逐步切换恢复视图、预设与节奏；首次慢放一键回常速，切后台停表，快照独立', () => {
  const { lab, get, frame, window } = mount();
  for (const [index, step] of lesson.STEPS.entries()) {
    get('stepTabs').children[index].click();
    const snap = lab.getSnapshot();
    assert.equal(snap.stepId, step.id);
    assert.deepEqual(structuredClone(snap.initial), step.preset);
    assert.equal(snap.timeScale, step.timeScale);
    assert.equal(get('velocity').hidden, !step.showVelocity);
    assert.equal(get('forces').hidden, !step.showForces);
    assert.equal(get('forceReadings').hidden, !step.showForces);
    lab.setBlockMass(3);
    lab.setSurface('aluminum');
  }
  lab.selectLessonStep(3);
  get('btnPlayPause').click();
  frame(0);
  frame(80);
  close(lab.getSnapshot().t, .03);
  for (const speed of [1, .5, .25, 1]) {
    get('btnSlowMo').click();
    assert.equal(lab.getSnapshot().timeScale, speed);
    assert.equal(get('btnSlowMo').getAttribute('aria-pressed'), String(speed !== 1));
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
  assert.equal(get('speedValue').textContent, `${snap.v.toFixed(2)} m/s`);
  const copy = lab.getSnapshot();
  copy.initial.angle = copy.ui.stepIndex = copy.s = -1;
  assert.deepEqual(lab.getSnapshot(), snap);
});

test('受力开启时反复切换速度，两卡水平居中，受力卡不移入 45° 箭头路径', () => {
  const { lab, get } = mount();
  lab.selectLessonStep(3);
  lab.setAngle(45);
  const [, width, height, radius] = html.match(/id="forceReadings"[^>]*>\s*<rect width="(\d+)" height="(\d+)" rx="(\d+)"/).map(Number);
  const position = id => get(id).getAttribute('transform').match(/-?\d+(?:\.\d+)?/g).map(Number);
  let center;
  for (const velocity of [true, false, true]) {
    if (lab.getSnapshot().ui.showVelocity !== velocity) get('btnToggleVelocity').click();
    assert.equal(get('velocity').hidden, !velocity);
    assert.equal(get('forceReadings').hidden, false);
    const [x, y] = position('forceReadings');
    const [originX, originY] = position('readings');
    assert.deepEqual([x, y], [velocity ? 50 : -23, 95]);
    assert.equal(x + width / 2, Number(get('meterBack').getAttribute('width')) / 2);
    center ??= originX + x + width / 2;
    assert.equal(originX + x + width / 2, center);
    // 左下圆角到 45° 箭头轴线的垂距应大于箭头半宽（10）及描边。
    const dx = originX + x + radius - 743, dy = originY + y + height - radius - 504;
    assert.ok((dx - dy) / Math.SQRT2 - radius - 103 > 12);
  }
});

test('量角器六个标签都在扇形内部，90° 留出右边距且不与 75° 相撞', () => {
  const { get } = mount();
  const labels = Array.from(get('degreeTicks').innerHTML.matchAll(/<text x="([^"]+)" y="([^"]+)">(\d+)°<\/text>/g),
    ([, x, y, angle]) => ({ x: Number(x), y: Number(y), angle: Number(angle) }));
  assert.deepEqual(labels.map(l => l.angle), [15, 30, 45, 60, 75, 90]);
  // 以居中的 30 × 16 字框检查边线、长刻度内缘和相邻标签之间的间距。
  for (const [i, { x, y, angle }] of labels.entries()) {
    assert.ok(x + 15 <= -2 && y + 2 < 0, `${angle}° 压边`);
    assert.ok(Math.hypot(x - 15, y - 14) < 152, `${angle}° 压刻度`);
    const prev = labels[i - 1];
    if (prev) assert.ok(Math.abs(x - prev.x) >= 30 || Math.abs(y - prev.y) >= 16, `${angle}° 与上一标签重叠`);
  }
});

test('旋钮透明热区在中心两侧对称，窄至 280px 的舞台上仍至少有 40px', () => {
  const viewWidth = Number(html.match(/id="labSvg" viewBox="0 0 (\d+)/)[1]);
  const hit = html.match(/id="angleKnob"[^>]*>\s*<rect ([^>]+)>/)[1];
  const [, x, y, width, height] = hit.match(/x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)"/).map(Number);
  assert.match(hit, /fill="transparent"/);
  assert.deepEqual([width, height], [140, 140]);
  assert.equal(x + width / 2, 0);
  assert.equal(y + height / 2, 0);
  assert.ok(Math.min(width, height) * 280 / viewWidth >= 40);
});

test('受力箭头与木块共用坡板方向，按实际力等比例伸缩；切显示与重复选材质、砝码保留结果', () => {
  const { lab, get, pointer, weights, key } = mount();
  lab.selectLessonStep(3);
  const tip = id => Number(get(id).getAttribute('d').match(/L([-\d.]+) 0/)[1]);
  for (const angle of [5, 19, 20, 30, 45]) {
    lab.setAngle(angle);
    for (const mass of [1, 3]) {
      lab.setBlockMass(mass);
      const sim = lab.stepExactSeconds(10);
      assert.equal(get('ramp').getAttribute('transform'), `rotate(${angle})`);
      close(tip('parallelArrow'), sim.fParallel * 10);
      close(tip('frictionArrow'), -sim.fFriction * 10);
      assert.equal(get('block').getAttribute('transform').split(' ')[0], get('forces').getAttribute('transform').split(' ')[0]);
      assert.equal(get('distanceValue').textContent, `${sim.s.toFixed(2)} m`);
      get('stepTabs').children[3].click();
      get('btnWood').click();
      key(weights[mass - 1], 'Enter');
      pointer('pointerdown', weights[mass - 1]);
      pointer('pointerup', weights[mass - 1]);
      lab.setAngle(angle + .1);
      get('btnToggleForces').click();
      assert.equal(get('forces').hidden, true);
      get('btnToggleForces').click();
      assert.deepEqual(lab.getSnapshot(), sim);
    }
  }
  get('btnSandpaper').click();
  assert.equal(lab.getSnapshot().t, 0);
  assert.equal(get('surfaceTexture').getAttribute('fill'), 'url(#grit)');
  get('btnAluminum').click();
  assert.equal(get('surfaceTexture').getAttribute('fill'), 'url(#brushed)');
  assert.equal(get('btnAluminum').getAttribute('aria-pressed'), 'true');
});

test('调角器与加减键同一格点；到达边界、轻触和拖回原位都保留计时和结论', () => {
  const { lab, get, pointer, key } = mount();
  const knob = get('angleKnob');
  for (const [angle, direction, button] of [[5, 'ArrowDown', 'btnAngleMinus'], [45, 'ArrowUp', 'btnAnglePlus']]) {
    lab.setAngle(angle);
    const result = lab.stepExactSeconds(5);
    key(knob, direction);
    get(button).click();
    pointer('pointerdown', knob);
    pointer('pointerup', knob);
    assert.deepEqual(lab.getSnapshot(), result);
    pointer('pointerdown', knob);
    pointer('pointermove', knob, 100, angle === 5 ? 230 : 370);
    assert.equal(lab.getSnapshot().outcome, null);
    pointer('pointermove', knob);
    pointer('pointerup', knob);
    assert.deepEqual(lab.getSnapshot(), result);
  }
  key(knob, 'ArrowLeft');
  assert.equal(lab.getSnapshot().initial.angle, 44);
  assert.equal(lab.getSnapshot().t, 0);
  key(knob, 'Home');
  get('btnAnglePlus').click();
  assert.equal(get('angleValue').textContent, '6°');
  key(knob, 'End');
  assert.equal(get('angleKnob').getAttribute('aria-valuenow'), '45');
});

test('取消、丢失捕获、缩放、旋屏一律撤销旋钮预览和砝码影子，恢复猜想与播放且忽略迟到松手', () => {
  const { lab, get, pointer, window, weights, frame } = mount();
  get('stepActions').children[0].click();
  get('btnPlayPause').click();
  frame(0);
  frame(30);
  const original = lab.getSnapshot();
  assert.equal(original.prediction, 'slid');
  assert.equal(original.running, true);
  for (const target of [get('angleKnob'), weights[2]]) {
    for (const event of ['pointercancel', 'lostpointercapture', 'resize', 'orientationchange']) {
      pointer('pointerdown', target);
      pointer('pointermove', target, 350, 190);
      assert.equal(lab.getSnapshot().running, false);
      if (target === get('angleKnob')) {
        assert.ok(lab.getSnapshot().initial.angle > 15);
        assert.equal(lab.getSnapshot().prediction, null);
      } else assert.equal(get('dragGhost').hidden, false);
      if (event === 'resize' || event === 'orientationchange') window[event]();
      else pointer(event, target);
      pointer('pointerup', target, 350, 190);
      assert.equal(get('dragGhost').hidden, true);
      assert.equal(target.ownerSVGElement.captured, null);
      assert.deepEqual(lab.getSnapshot(), original);
    }
  }
  frame(1000);
  frame(1020);
  close(lab.getSnapshot().t, .05);
  const finished = lab.stepExactSeconds(1);
  pointer('pointerdown', get('angleKnob'));
  pointer('pointermove', get('angleKnob'), 100, 170);
  get('btnParentGuide').click();
  get('btnCloseParent').click();
  assert.deepEqual(lab.getSnapshot(), finished);
});

test('砝码触控影子上移 52px，落空不丢记录，旋转后的木块接受指尖或影子命中，鼠标不偏移', () => {
  const { lab, weights, get, key, pointer } = mount();
  lab.selectLessonStep(2);
  get('btnAluminum').click();
  assert.equal(lab.getHintState().activeId, 'weight');
  const before = lab.stepExactSeconds(10);
  pointer('pointerdown', weights[2], 1000, 610);
  pointer('pointermove', weights[2], 100, 230);
  assert.equal(get('dragGhost').style.top, '178px');
  assert.equal(get('block').classList.contains('target'), false);
  pointer('pointerup', weights[2], 100, 230);
  assert.deepEqual(lab.getSnapshot(), before);
  for (const [mass, type, offset] of [[3, 'touch', 52], [2, 'touch', 0], [1, 'mouse', 0]]) {
    const { c, d, e, f } = get('block').getScreenCTM();
    const x = e - 34 * c, y = f - 34 * d + offset;
    const weight = weights[mass - 1];
    pointer('pointerdown', weight, 1000, 610, type);
    pointer('pointermove', weight, x, y, type);
    close(parseFloat(get('dragGhost').style.top), y - (type === 'touch' ? 52 : 0));
    assert.ok(get('block').classList.contains('target'));
    pointer('pointerup', weight, x, y, type);
    assert.equal(lab.getSnapshot().initial.m, mass);
    assert.equal(lab.getSnapshot().t, 0);
    assert.equal(get('blockMass').textContent, `${mass} kg`);
    assert.equal(weight.getAttribute('aria-pressed'), 'true');
    assert.equal(get('dragGhost').hidden, true);
    assert.equal(lab.getHintState().visible, false);
  }
  key(weights[1], ' ');
  assert.equal(lab.getSnapshot().initial.m, 2);
});

test('挑战只在有效调角后接力提示松手，向上、向下和命中临界角的手势相同', () => {
  for (const targetAngle of [35, 25, 20, 19]) {
    const { lab, get, pointer } = mount();
    const knob = get('angleKnob');
    lab.selectLessonStep(1);
    lab.setAngle(20);
    lab.selectLessonStep(4);
    const start = lab.stepExactSeconds(5);
    assert.equal(start.outcome, 'slid');
    assert.equal(lab.getHintState().activeId, 'challengeAngle');
    const y = 300 + .75 * 555 * (.5 - Math.sin(targetAngle * Math.PI / 180));
    pointer('pointerdown', knob);
    pointer('pointermove', knob, 100, y);
    assert.equal(lab.getSnapshot().initial.angle, targetAngle);
    pointer('pointerup', knob);
    assert.deepEqual(lab.getSnapshot(), start);
    assert.equal(lab.getHintState().activeId, 'challengeAngle');
    lab.setBlockMass(3);
    lab.setSurface('sandpaper');
    assert.equal(lab.getHintState().activeId, 'challengeAngle');
    lab.setSurface('wood');
    pointer('pointerdown', knob);
    pointer('pointerup', knob, 100, y);
    assert.equal(lab.getHintState().activeId, 'challengeLaunch');
    assert.equal(lab.getSnapshot().initial.angle, targetAngle);
    get('btnPlayPause').click();
    assert.ok(lab.getHintState().completed.includes('challengeLaunch'));
    assert.equal(lab.stepExactSeconds(5).outcome, targetAngle === 19 ? 'stuck' : 'slid');
    assert.equal(get('lessonFeedback').textContent.includes('挑战成功'), targetAngle === 20);
    assert.equal(lab.getHintState().activeId, null);
  }
});

test('公共脚本不可用时保留静态讲解、步骤、操作与定时器播放', () => {
  const { lab, get, frame } = mount({ shared: false });
  assert.equal(get('btnParentGuide').hidden, true);
  assert.doesNotMatch(get('lessonPrompt').textContent, /选一个/);
  get('btnToggleHints').click();
  assert.equal(get('stageHints').hidden, true);
  get('btnCollapseGuide').click();
  get('stepTabs').children[3].click();
  assert.equal(lab.getSnapshot().stepId, 'forces');
  assert.equal(lab.getSnapshot().guideCollapsed, true);
  get('btnPlayPause').click();
  frame();
  close(lab.getSnapshot().t, .01);
  assert.equal(lab.stepExactSeconds(3).outcome, 'slid');
  assert.match(get('lessonFeedback').textContent, /越滑越快/);
});
