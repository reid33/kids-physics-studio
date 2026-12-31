import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import hints, { createState, rectAnchor, svgAnchor } from '../shared/hints.js';
import { create as createPlayback } from '../shared/playback.js';
import catalog from '../shared/catalog.js';
import kernel from '../lessons/02-collision/physics.js';
import lesson from '../lessons/02-collision/lesson.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const first = { mode: 'collision', stepId: 'predict', initial: lesson.STEPS[0].preset };
const challenge = { ...first, stepId: 'challenge', initial: lesson.STEPS[4].preset };
const cradle = { mode: 'cradle', count: 0, transfers: 0 };
const make = (storage, slug = lesson.SLUG) => createState({ slug, hints: lesson.HINTS, storage });

test('LabHints 可作浏览器全局对象、CJS 默认导出和 ESM 命名导出', () => {
  const window = {};
  vm.runInNewContext(read('shared/hints.js'), { window });
  assert.equal(typeof window.LabHints.create, 'function');
  assert.equal(typeof window.LabHints.createState, 'function');
  assert.equal(createRequire(import.meta.url)('../shared/hints.js'), hints);
  assert.equal(createState, hints.createState);
});

test('单点聚焦：只选首个可用动作，触摸、拖动、播放、后台或家长抽屉均让位', () => {
  const state = createState({ slug: 'demo', hints: [
    { id: 'one', type: 'glow', label: '看这里' }, { id: 'two', type: 'tap', label: '点一下' }
  ] });
  assert.equal(state.getState(first).activeId, 'one');
  for (const key of ['interacting', 'dragging', 'running', 'hidden', 'drawerOpen']) {
    assert.equal(state.select({ ...first, [key]: true }), null);
  }
  assert.deepEqual(state.getState(first).completed, []);
  state.complete('one');
  assert.equal(state.getState(first).activeId, 'two');
  state.complete('two');
  assert.equal(state.getState(first).visible, false);
});

test('猜想、发射、砝码和挑战按实际实验状态依次出现；折叠后不指向隐藏按钮', () => {
  const state = make();
  for (const { label } of lesson.HINTS) assert.ok([...label].length >= 2 && [...label].length <= 4);
  assert.equal(state.getState(first).label, '选个猜想');
  assert.equal(state.select({ ...first, collapsed: true }), null);
  assert.equal(state.select({ ...first, free: true }), null);
  state.complete('predict');
  assert.equal(state.getState({ ...first, prediction: 'stop' }).label, '点发射');
  state.complete('launch');
  assert.equal(state.select({ ...first, started: true }), null);
  const weight = state.select({ ...first, started: true, observed: true });
  assert.equal(weight.type, 'drag');
  assert.equal(weight.glow, 'orange');
  assert.equal(state.select({ ...first, stepId: 'mass', collapsed: true }), weight);
  state.complete('weight');
  assert.equal(state.select({ ...first, stepId: 'mass' }), null);
  assert.equal(state.select(challenge).type, 'slide');
  assert.equal(state.getState(challenge).label, '向左拉');
  assert.equal(state.select({ ...challenge, initial: { ...challenge.initial, e: 0 } }), null);
  state.complete('speed');
  const adjusted = { ...challenge, initial: { ...challenge.initial, v1: 6 } };
  assert.equal(state.getState(adjusted).label, '点发射');
  state.complete('challengeLaunch');
  assert.equal(state.select(adjusted), null);
});

test('按课持久化；关闭连静态提示一起隐藏，重新打开只重播当前模式', () => {
  const data = new Map();
  const storage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
  const state = make(storage);
  state.complete('predict');
  assert.equal(state.getState(cradle).type, 'arc');
  state.complete('swing');
  assert.equal(state.select({ ...cradle, count: 1 }), null);
  assert.equal(state.getState({ ...cradle, count: 1, transfers: 1 }).label, '拉2颗');
  state.complete('pair');
  assert.equal(make(storage).select(cradle), null);
  assert.equal(make(storage).select(first), null);
  assert.ok(data.has(`hints:${lesson.SLUG}`));
  assert.equal(make(storage, '03-energy').select(first).id, 'predict');
  state.setEnabled(false, 'cradle');
  const next = make(storage);
  for (const ctx of [cradle, first, challenge]) {
    assert.equal(next.getState(ctx).staticVisible, false);
    assert.equal(next.select(ctx), null);
  }
  next.setEnabled(true, 'cradle');
  assert.equal(next.select(cradle).id, 'swing');
  assert.equal(next.select(first), null);
  next.complete('swing');
  assert.equal(next.select(cradle).id, 'pair');
  assert.equal(make(storage).select(cradle), null);
});

test('隐私模式及损坏的存储记录降级为内存进度', () => {
  const blocked = () => { throw Error('blocked'); };
  for (const getItem of [blocked, () => '{']) {
    const state = make({ getItem, setItem: blocked });
    assert.equal(state.select(first).id, 'predict');
    state.complete('predict');
    assert.equal(state.select(first), null);
  }
});

test('HTML 和 SVG 锚点统一为视口坐标，独立缩放、旋转、重绘时重新取值', () => {
  const button = { getBoundingClientRect: () => ({ left: 10, top: 30, width: 80, height: 44 }) };
  assert.deepEqual(rectAnchor(button), { x: 50, y: 52, width: 80, height: 44 });
  let group = { getScreenCTM: () => ({ a: 0, b: 2, c: -2, d: 0, e: 300, f: 80 }) };
  const anchor = () => svgAnchor(group, 20, 10, 15);
  assert.deepEqual(anchor(), { x: 280, y: 120, width: 60, height: 60 });
  group = { getScreenCTM: () => ({ a: .5, b: 0, c: 0, d: .5, e: 60, f: 10 }) };
  assert.deepEqual(anchor(), { x: 70, y: 15, width: 15, height: 15 });
  group = null;
  assert.equal(anchor(), null);
});

test('播放截断长帧再慢放，后台自动停表，恢复时不补算后台时间', () => {
  let frame, scale = .5, pauses = 0;
  const host = {
    requestAnimationFrame(fn) { frame = fn; return 1; }, cancelAnimationFrame() { frame = null; },
    document: new EventTarget()
  };
  const deltas = [];
  const player = createPlayback({ host, getScale: () => scale, advance: dt => deltas.push(dt), onHidden: () => pauses++ });
  player.start();
  frame(0);
  frame(500);
  scale = 1;
  frame(520);
  host.document.hidden = true;
  host.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pauses, 1);
  host.document.hidden = false;
  host.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame, null);
  player.start();
  frame(10000);
  frame(10010);
  assert.deepEqual(deltas, [.03, .02, .01]);
  player.destroy();
  assert.equal(frame, null);
});

// 只替代 DOM 的输入输出端口，用真实控制器验证教学开关和拖动事务。
function mountLesson(withHints = false, { withShell = true, config = lesson } = {}) {
  const nodes = new Map();
  function node(id) {
    const attrs = new Map();
    return {
      id, dataset: {}, style: {}, children: [], classList: { toggle() {}, add() {}, remove() {} },
      setAttribute: (key, value) => attrs.set(key, value), getAttribute: key => attrs.get(key), removeAttribute: key => attrs.delete(key),
      toggleAttribute(key, value) { this[key] = value; },
      append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; },
      appendChild(item) { this.children.push(item); return item; },
      addEventListener(type, fn) { this[type] = fn; }, closest() { return this; },
      createSVGPoint: () => ({ matrixTransform() { return this; } }),
      getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse() {} }),
      getBoundingClientRect: () => ({ left: 20, top: 100, width: 100, height: 42 }),
      querySelector: get, getTotalLength: () => 50, getPointAtLength: x => ({ x, y: 0 }),
      setPointerCapture() {}, hasPointerCapture: () => false,
      showModal() { this.open = true; }, close() { this.open = false; this.onclose(); }
    };
  }
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, node(id));
    return nodes.get(id);
  }
  const document = { getElementById: get, querySelector: get, createElement: () => node(), addEventListener() {},
    body: { appendChild(layer) { nodes.set('layer', layer); } },
    querySelectorAll: selector => selector === '[data-predict]' ? get('stepActions').children.filter(b => b.dataset.predict) : [] };
  const saved = new Map();
  const window = { ...node(), document, CollisionKernel: kernel, CollisionLesson: config,
    location: { pathname: '/lab/lessons/from-folder/index.html' },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {} };
  const env = vm.createContext({ window, document, clearInterval, performance, innerWidth: 1280,
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    getComputedStyle: () => ({ pointerEvents: 'none' }),
    requestAnimationFrame: window.requestAnimationFrame, cancelAnimationFrame: window.cancelAnimationFrame });
  if (withHints) vm.runInContext(read('shared/hints.js'), env);
  if (withShell) vm.runInContext(read('shared/lessonShell.js'), env, { filename: 'shared/lessonShell.js' });
  for (const file of ['shared/playback.js', `lessons/${lesson.SLUG}/app.js`]) {
    vm.runInContext(read(file), env, { filename: file });
  }
  function pointer(type, target, x, y) {
    const handler = type === 'pointerdown' ? get('labStage')[type] : window[type];
    handler({ type, target, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', button: 0, preventDefault() {} });
  }
  return { lab: window.__COLLISION_LAB__, get, pointer, window, saved };
}

test('课程 SLUG 与正式目录一致；复制模板后提示按新 SLUG 隔离，缺省时取目录名', () => {
  assert.equal(lesson.SLUG, catalog.lessons.find(item => item.number === 2).slug);
  for (const slug of [lesson.SLUG, '03-copy', undefined]) {
    const { lab, saved } = mountLesson(true, { config: { ...lesson, SLUG: slug } });
    lab.setHintsEnabled(false);
    assert.deepEqual([...saved.keys()], [`hints:${slug || 'from-folder'}`]);
  }
});

test('缺少教学栏脚本时，猜想、轻重和挑战反馈只引用仍可用的控件', () => {
  const { lab, get } = mountLesson(true, { withShell: false });
  assert.equal(lab.getHintState().activeId, null);
  assert.doesNotMatch(get('lessonPrompt').textContent, /先选|选一个猜想/);
  assert.match(get('lessonPrompt').textContent, /发射/);
  const tabs = get('stepTabs').children;
  tabs[1].onclick();
  assert.doesNotMatch(get('lessonPrompt').textContent, /「轻撞重」|「重撞轻」/);
  assert.match(get('lessonPrompt').textContent, /拖砝码/);
  tabs[4].onclick();
  lab.setBallVelocity('B', 1);
  assert.match(get('lessonFeedback').textContent, /橙球要先停着.*当前步骤/);
  assert.doesNotMatch(get('lessonFeedback').textContent, /恢复挑战/);
  tabs[4].onclick();
  assert.equal(lab.getSnapshot().initial.v2, 0);
  assert.equal(get('lessonFeedback').hidden, true);
});

test('步骤 1：猜想只显示整组呼吸框，换行后仍覆盖全部选项，胶囊在下方居中', () => {
  const { lab, get } = mountLesson(true);
  const options = get('stepActions').children.filter(b => b.dataset.predict);
  assert.equal(options.length, 3);
  for (const wrapped of [false, true]) {
    lab.setGuideCollapsed(true);
    const positions = [[20, 100], [120, 100], wrapped ? [70, 152] : [220, 100]];
    options.forEach((button, i) => {
      const [left, top] = positions[i];
      button.getBoundingClientRect = () => ({ left, top, width: 90, height: 42 });
    });
    lab.setGuideCollapsed(false);
    assert.equal(lab.getHintState().type, 'glow');
    assert.equal(get('layer').dataset.type, 'glow');
    const ring = get('.hint-glow');
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(k => Number(ring.getAttribute(k)));
    for (const [left, top] of positions) {
      assert.ok(x < left && y < top && x + width > left + 90 && y + height > top + 42);
    }
    const label = get('span');
    assert.equal(label.textContent, '选个猜想');
    const [, cx, cy] = label.style.transform.match(/translate\(([\d.]+)px,([\d.]+)px\)/);
    assert.equal(Number(cx), wrapped ? 115 : 165);
    assert.ok(Number(cy) > y + height);
  }
});

test('步骤 2：按演示路径拖 3 kg 到橙球，两个轻重预设下质量和半径均增大', () => {
  for (const index of [0, 1]) {
    const { lab, get, pointer } = mountLesson(true);
    const weight = get('[data-weight-mass="3"]');
    weight.dataset.weightMass = '3';
    weight.ownerSVGElement = get('weights');
    weight.getScreenCTM = () => ({ a: 1, b: 0, c: 0, d: 1, e: 235, f: 440 });
    get('ballB').getScreenCTM = () => ({ a: 1, b: 0, c: 0, d: 1, e: 684, f: 136 });
    lab.selectLessonStep(1);
    get('stepActions').children[index].onclick();
    assert.equal(lab.getHintState().activeId, 'weight');
    const before = lab.getSnapshot().ballB;
    const path = get('.hint-path').getAttribute('d');
    const [x, y, endX, endY] = path.match(/-?[\d.]+/g).map(Number);
    assert.equal(x, 235);
    pointer('pointerdown', weight, x, y);
    pointer('pointerup', weight, endX, endY);
    const after = lab.getSnapshot().ballB;
    assert.equal(after.mass, 3);
    assert.ok(after.mass > before.mass && after.radius > before.radius);
    assert.equal(lab.getHintState().activeId, null);
  }
});

test('步骤 5：调速示范距离与答案无关，调高、调低、调到或越过目标均接力点发射', () => {
  const { lab, get } = mountLesson(true);
  lab.selectLessonStep(4);
  const demo = get('.hint-path').getAttribute('d');
  for (const v of [3, 5, 6, 7, 0]) {
    lab.setBallVelocity('A', v);
    assert.ok(lab.getHintState().completed.includes('speed'));
    assert.equal(lab.getHintState().activeId, 'challengeLaunch');
    assert.equal(lab.getHintState().label, '点发射');
    lab.setHintsEnabled(false);
    lab.setHintsEnabled(true);
    assert.equal(lab.getHintState().activeId, 'speed');
    assert.equal(get('.hint-path').getAttribute('d'), demo);
  }
});

test('步骤 5：8 m/s 到顶时重播改向右推，与左拉共用 speed 进度', () => {
  const { lab, get } = mountLesson(true);
  lab.selectLessonStep(4);
  lab.setBallVelocity('A', 8);
  assert.equal(lab.getHintState().activeId, 'challengeLaunch');
  lab.setHintsEnabled(false);
  lab.setHintsEnabled(true);
  assert.equal(lab.getHintState().activeId, 'speed');
  assert.equal(lab.getHintState().label, '向右推');
  const [x, y, endX, endY] = get('.hint-path').getAttribute('d').match(/-?[\d.]+/g).map(Number);
  assert.ok(endX > x && endY === y);
  assert.match(get('launcher').innerHTML, /向右推 · 减速/);
  get('btnVelocityAMinus').onclick();
  assert.equal(lab.getHintState().activeId, 'challengeLaunch');
  assert.match(get('launcher').innerHTML, /向左拉 · 加速/);
});

test('步骤 5：步骤 1 的发射、调速不消耗挑战提示，调回预设后发射也只提示一次', () => {
  const { lab, get } = mountLesson(true);
  get('stepActions').children[0].onclick();
  get('btnPlayPause').onclick();
  assert.ok(lab.getHintState().completed.includes('launch'));
  get('btnVelocityAPlus').onclick();
  lab.selectLessonStep(4);
  lab.setBallVelocity('A', 4);
  lab.setBallVelocity('B', 1);
  lab.setBallVelocity('B', 0);
  assert.equal(lab.getHintState().activeId, 'speed');
  get('btnVelocityAMinus').onclick();
  assert.equal(lab.getHintState().activeId, 'challengeLaunch');
  get('btnVelocityAPlus').onclick();
  assert.equal(lab.getSnapshot().initial.v1, 4);
  assert.equal(lab.getHintState().activeId, 'challengeLaunch');
  get('btnPlayPause').onclick();
  get('btnReset').onclick();
  assert.ok(lab.getHintState().completed.includes('challengeLaunch'));
  assert.equal(lab.getHintState().activeId, null);
});

test('步骤 5：只在发射器提交有效改速后完成 speed，轻触和拖回不计，左右拖均有效', () => {
  for (const dx of [-12, 12]) {
    const { lab, get, pointer } = mountLesson(true);
    const launcher = get('launcher');
    launcher.ownerSVGElement = get('labSvg');
    lab.selectLessonStep(4);
    pointer('pointerdown', launcher, 200, 100);
    pointer('pointerup', launcher, 201, 100);
    assert.equal(lab.getHintState().activeId, 'speed');
    pointer('pointerdown', launcher, 200, 100);
    pointer('pointermove', launcher, 176, 100);
    pointer('pointerup', launcher, 200, 100);
    assert.equal(lab.getHintState().activeId, 'speed');
    pointer('pointerdown', launcher, 200, 100);
    pointer('pointerup', launcher, 200 + dx, 100);
    assert.ok(lab.getHintState().completed.includes('speed'));
    assert.equal(lab.getHintState().activeId, 'challengeLaunch');
  }
});

test('步骤 1：默认半速一键回常速，手动半速后仍能切到四分之一速', () => {
  const { lab, get } = mountLesson();
  const slow = get('btnSlowMo');
  function clickAndCheck(expected) {
    slow.onclick();
    assert.equal(lab.getSnapshot().timeScale, expected);
    assert.equal(slow.getAttribute('aria-pressed'), String(expected !== 1));
    assert.equal(get('slowText').textContent, expected === 1 ? '慢放' : `${expected}×`);
  }
  assert.equal(lab.getSnapshot().timeScale, .5);
  get('btnPlayPause').onclick();
  for (const pace of [1, .5, .25, 1]) clickAndCheck(pace);
  assert.ok(lab.getSnapshot().running);
  lab.selectLessonStep(1);
  for (const pace of [.5, .25, 1]) clickAndCheck(pace);
  lab.selectLessonStep(0);
  assert.equal(lab.getSnapshot().timeScale, .5);
  clickAndCheck(1);
});

test('验收接口与真实引导联动：猜想、抽屉、发射、观察、关闭重播和牛顿摆', () => {
  const { lab, get } = mountLesson(true);
  const active = () => lab.getHintState().activeId;
  assert.equal(active(), 'predict');
  get('stepActions').children[1].onclick();
  assert.equal(active(), 'launch');
  assert.equal(get('layer').dataset.type, 'tap');
  get('btnParentGuide').onclick();
  assert.equal(active(), null);
  get('btnCloseParent').onclick();
  assert.equal(active(), 'launch');
  get('btnPlayPause').onclick();
  assert.equal(active(), null);
  lab.stepExactSeconds(.7);
  assert.equal(active(), 'weight');
  assert.equal(get('layer').dataset.type, 'drag');
  lab.setHintsEnabled(false);
  lab.setGuideCollapsed(true);
  lab.selectLessonStep(4);
  assert.equal(active(), null);
  lab.setHintsEnabled(true);
  assert.equal(active(), 'speed');
  assert.equal(get('layer').dataset.type, 'slide');
  assert.equal(lab.getHintState().guideCollapsed, true);
  lab.setBallVelocity('A', 6);
  assert.equal(active(), 'challengeLaunch');
  lab.toggleCradle(true);
  assert.equal(active(), 'swing');
  assert.equal(get('layer').dataset.type, 'arc');
  lab.pullCradleBalls(1);
  assert.equal(active(), null);
  lab.stepExactSeconds(1);
  assert.equal(active(), 'pair');
  lab.pullCradleBalls(2);
  lab.stepExactSeconds(1);
  assert.equal(active(), null);
  assert.match(get('transferLabel').textContent, /拉起 2 颗 → 另一边荡起 2 颗/);
});

test('教学栏双开关独立，缺少动效脚本仍可切换静态提示，换步骤恢复 1× 且不重置偏好', () => {
  const { lab, get } = mountLesson();
  assert.equal(lab.getSnapshot().timeScale, .5);
  assert.equal(get('btnSlowMo').getAttribute('aria-pressed'), 'true');
  assert.match(get('launcher').innerHTML, /向左拉/);
  get('btnToggleHints').onclick();
  assert.equal(get('trayHint').hidden, true);
  assert.doesNotMatch(get('launcher').innerHTML, /向左拉/);
  assert.equal(get('lessonBody').hidden, false);
  get('btnCollapseGuide').onclick();
  for (let i = 1; i < 5; i++) {
    get('stepTabs').children[i].onclick();
    assert.equal(lab.getSnapshot().timeScale, 1);
    assert.equal(lab.getSnapshot().guideCollapsed, true);
    assert.equal(lab.getHintState().enabled, false);
    assert.equal(get('lessonBody').hidden, true);
  }
  lab.toggleCradle(true);
  assert.equal(get('swingPath').innerHTML, '');
  lab.setHintsEnabled(true);
  assert.match(get('swingPath').innerHTML, /stroke-dasharray/);
  assert.equal(get('lessonBody').hidden, true);
  lab.setGuideCollapsed(false);
  assert.equal(get('lessonBody').hidden, false);
  assert.equal(get('btnToggleHints').getAttribute('aria-pressed'), 'true');
  lab.selectLessonStep(0);
  assert.equal(lab.getSnapshot().timeScale, .5);
});

test('声明式动作驱动猜想、下一步和迎面实验，家长抽屉打开即暂停', () => {
  const { lab, get } = mountLesson();
  const actions = get('stepActions');
  actions.children[0].onclick();
  assert.equal(lab.getSnapshot().prediction, 'stop');
  get('btnPlayPause').onclick();
  assert.ok(lab.getSnapshot().running);
  get('btnParentGuide').onclick();
  assert.ok(lab.getSnapshot().parentDrawerOpen);
  assert.equal(lab.getSnapshot().running, false);
  assert.equal(get('parentDrawerContent').children.length, 4 + lesson.THEORY.length);
  get('btnCloseParent').onclick();
  actions.children.at(-1).onclick();
  assert.equal(lab.getSnapshot().stepIndex, 1);
  lab.selectLessonStep(3);
  actions.children[0].onclick();
  assert.equal(lab.stepExactSeconds(1).collision.after.totalMomentum, 0);
});

test('发射器轻触、纵向移动、拖回原速度均完整保留已有碰撞与残影', () => {
  const { lab, get, pointer } = mountLesson();
  const before = lab.stepExactSeconds(.7);
  assert.ok(before.collision && before.ghosts.length);
  const launcher = get('launcher');
  launcher.ownerSVGElement = get('labSvg');
  for (const [dx, dy] of [[2, 1], [1, 18], [-36, 0]]) {
    pointer('pointerdown', launcher, 200, 100);
    assert.deepEqual(lab.getSnapshot().collision, before.collision);
    pointer('pointermove', launcher, 200 + dx, 100 + dy);
    pointer('pointerup', launcher, 200, 100);
    assert.deepEqual(lab.getSnapshot(), before);
  }
  for (const dx of [18, -48]) {
    pointer('pointerdown', launcher, 254, 100);
    pointer('pointerup', launcher, 254 + dx, 100);
    assert.deepEqual(lab.getSnapshot(), before);
  }
});

test('发射后再拉滑柄从可见零位逐档跟手，发射前仍相对当前初速调节', () => {
  const { lab, get, pointer } = mountLesson();
  lab.selectLessonStep(4);
  lab.setBallVelocity('A', 7);
  assert.ok(lab.stepExactSeconds(2).finished);
  const launcher = get('launcher');
  launcher.ownerSVGElement = get('labSvg');
  const handleX = () => Number(launcher.innerHTML.match(/id="launcherHandle" transform="translate\((\d+)/)[1]);
  assert.equal(handleX(), 254);
  pointer('pointerdown', launcher, 254, 100);
  for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 3]) {
    const x = 254 - 12 * v;
    pointer('pointermove', launcher, x, 100);
    assert.equal(handleX(), x);
    assert.equal(lab.getSnapshot().initial.v1, v);
  }
  pointer('pointerup', launcher, 218, 100);
  assert.equal(lab.getSnapshot().initial.v1, 3);
  assert.equal(lab.getSnapshot().collision, null);
  pointer('pointerdown', launcher, 218, 100);
  pointer('pointerup', launcher, 206, 100);
  assert.equal(lab.getSnapshot().initial.v1, 4);
  assert.equal(handleX(), 206);
});

test('缩放或旋转时撤销拖动、恢复播放，迟到的松手事件不再提交预览', () => {
  const { lab, get, pointer, window } = mountLesson();
  const launcher = get('launcher');
  launcher.ownerSVGElement = get('labSvg');
  lab.stepExactSeconds(.7);
  for (const event of ['resize', 'orientationchange']) {
    if (event === 'orientationchange') get('btnPlayPause').onclick();
    const before = lab.getSnapshot();
    pointer('pointerdown', launcher, 254, 100);
    pointer('pointermove', launcher, 230, 100);
    assert.equal(lab.getSnapshot().collision, null);
    assert.equal(lab.getSnapshot().running, false);
    window[event]();
    assert.deepEqual(lab.getSnapshot(), before);
    pointer('pointerup', launcher, 170, 100);
    assert.deepEqual(lab.getSnapshot(), before);
  }
});

test('键盘在 0 和 8 m/s 边界继续调节不清空碰撞，向有效方向调速才重置', () => {
  const { lab, get } = mountLesson();
  const keydown = key => get('labStage').keydown({ target: get('launcher'), key, preventDefault() {} });
  for (const v of [0, 8]) {
    lab.setBallVelocity('A', v);
    lab.setBallVelocity('B', v === 0 ? -3 : 0);
    const before = lab.stepExactSeconds(.7);
    assert.ok(before.collision && before.ghosts.length);
    for (const key of v === 0 ? ['ArrowRight', 'ArrowDown'] : ['ArrowLeft', 'ArrowUp']) {
      keydown(key);
      assert.deepEqual(lab.getSnapshot(), before);
    }
    keydown(v === 0 ? 'ArrowLeft' : 'ArrowRight');
    assert.equal(lab.getSnapshot().initial.v1, v === 0 ? 1 : 7);
    assert.equal(lab.getSnapshot().collision, null);
  }
});

test('触屏砝码上移 52px，落空恢复原播放状态，命中才换质量', () => {
  const { lab, get, pointer } = mountLesson();
  const weight = get('weight');
  weight.dataset.weightMass = '2';
  weight.ownerSVGElement = get('weights');
  lab.stepExactSeconds(.1);
  for (const running of [false, true]) {
    if (running) get('btnPlayPause').onclick();
    const before = lab.getSnapshot();
    pointer('pointerdown', weight, 150, 400);
    assert.equal(lab.getSnapshot().running, false);
    pointer('pointermove', weight, 100, 300);
    assert.equal(get('dragGhost').style.top, '248px');
    pointer('pointerup', weight, 100, 300);
    assert.deepEqual(lab.getSnapshot(), before);
  }
  pointer('pointerdown', weight, 150, 400);
  pointer('pointerup', weight, 684, 136);
  assert.equal(lab.getSnapshot().initial.m2, 2);
  assert.equal(lab.getSnapshot().running, false);
});

test('第 2 课同值操作（重复点弹性、重复选同质量砝码、同速度）不清空已有碰撞记录', () => {
  const { lab, get } = mountLesson();
  lab.stepExactSeconds(0.45);
  const before = lab.getSnapshot();
  assert.ok(before.t > 0.4);
  assert.ok(before.collision);
  const histLen = before.history.length;

  // 重复点击已选中的“弹性”、设相同质量、设相同速度，均保留完整实验记录
  get('btnElastic').onclick();
  lab.setBallMass('A', before.initial.m1);
  lab.setBallVelocity('A', before.initial.v1);
  const after = lab.getSnapshot();
  assert.equal(after.t, before.t);
  assert.deepEqual(after.collision, before.collision);
  assert.equal(after.history.length, histLen);
});

test('目录与预告无重叠且编号连续；全部正式课 SLUG、磁盘文件与离线清单完整一致', () => {
  const req = createRequire(import.meta.url);
  assert.ok(catalog.lessons.length >= 2);
  const openNums = catalog.lessons.map(l => l.number);
  const soonNums = catalog.upcoming.map(l => l.number);
  const allNums = [...openNums, ...soonNums].sort((a, b) => a - b);
  assert.equal(new Set(allNums).size, allNums.length, '正式课与预告编号不能重复');
  assert.deepEqual(allNums, Array.from({ length: allNums.length }, (_, i) => i + 1), '课程编号应连续');
  assert.ok(catalog.upcoming.every(l => !l.href && !l.files));

  const files = new Set(catalog.modules.flat().map(path => new URL(path, root).href));
  for (const url of files) assert.ok(existsSync(new URL(url)), url);
  for (const name of readdirSync(new URL('shared/', root))) assert.ok(files.has(new URL('shared/' + name, root).href));
  assert.ok([...files].every(u => !u.includes('/design/')), 'design 参考图不能进入离线预缓存清单');

  const homeHtml = read('index.html');
  for (const item of catalog.lessons) {
    assert.ok(homeHtml.includes(`data-lesson-art="${item.slug}"`), `首页缺少正式课插图模板: ${item.slug}`);
    const mod = req(`../lessons/${item.slug}/lesson.js`);
    assert.equal(mod.SLUG, item.slug, `lessons/${item.slug}/lesson.js 导出的 SLUG 必须与目录名一致`);
    const appSrc = read(`lessons/${item.slug}/app.js`);
    assert.match(appSrc, /window\.__LAB__\s*=/, `lessons/${item.slug}/app.js 必须导出统一验收别名 window.__LAB__`);
  }
  for (const item of catalog.upcoming) {
    assert.ok(homeHtml.includes(`data-preview-art="${item.number}"`), `首页缺少预告插图模板: ${item.number}`);
  }

  for (const path of ['index.html', ...catalog.lessons.map(l => l.href)]) {
    const html = read(path);
    const base = new URL(path, root);
    assert.ok(files.has(base.href));
    for (const [, ref] of html.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)="([^"]+)"/g)) {
      if (ref.startsWith('data:')) continue;
      assert.ok(files.has(new URL(ref, base).href), ref);
    }
    for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(script);
    assert.equal(new URL(html.match(/register\('([^']+)'\)/)[1], base).href, new URL('sw.js', root).href);
  }
});

function mountWorker() {
  const scope = 'https://example.test/lab/';
  const prefix = `little-physics:${scope}:`;
  const handlers = {};
  const cached = new Map(), groups = [], removed = [], failed = new Set();
  const status = { skipped: false, claimed: false };
  const self = {
    registration: { scope }, addEventListener(type, fn) { handlers[type] = fn; },
    skipWaiting() { status.skipped = true; }, clients: { claim() { status.claimed = true; } }
  };
  const cache = {
    async addAll(requests) {
      const urls = Array.from(requests, r => r.url);
      groups.push(urls);
      if (urls.some(url => failed.has(url))) throw Error('offline');
      urls.forEach(url => cached.set(url, url));
    },
    async add({ url }) {
      if (failed.has(url)) throw Error('offline');
      cached.set(url, url);
    },
    async put(url, response) { cached.set(url, await response.text()); },
    async match(url) { return cached.has(url) ? new Response(cached.get(url)) : null; }
  };
  const caches = {
    async open(name) {
      if (name === current) return cache;
      const entries = old.get(name);
      return { async match(url) { return entries.has(url) ? new Response(entries.get(url)) : null; } };
    },
    async keys() { return [...old.keys(), current]; },
    async delete(name) { removed.push(name); return old.delete(name); }
  };
  const env = vm.createContext({ self, caches, URL, Request, Response,
    importScripts(path) { vm.runInContext(read(path), env); }, fetch: async () => { throw Error('offline'); } });
  vm.runInContext(read('sw.js'), env);
  // 读取实际运行的版本号，升级缓存时不用同步修改测试中的版本字符串。
  const current = vm.runInContext('cacheName', env);
  assert.ok(current.startsWith(prefix));
  const version = current.slice(prefix.length);
  assert.match(version, /^v\d+$/);
  assert.ok(read('LESSON_TEMPLATE.md').includes(`little-physics:<注册作用域>:${version}`));
  const previous = prefix + 'v' + (Number(version.slice(1)) - 1);
  const older = prefix + 'v' + (Number(version.slice(1)) - 2);
  const old = new Map([[older, new Map()], [previous, new Map()], ['another-site', new Map()]]);
  function dispatch(type, request) {
    let result;
    const capture = promise => { result = promise; };
    handlers[type]({ request, waitUntil: capture, respondWith: capture });
    return result;
  }
  return { scope, dispatch, old, previous, older, failed, cached, groups, removed, status };
}

test('SW 核心底座原子性：shared 缺任一文件时拒绝安装并保留旧缓存', async () => {
  const { scope, dispatch, failed, status } = mountWorker();
  failed.add(scope + 'shared/hints.js');
  await assert.rejects(() => dispatch('install'), /offline/);
  assert.equal(status.skipped, false);
});

test('SW 单课首次缺文件且无旧版本完整快照时，不留残缺入口；其余课程与目录正常离线可用', async () => {
  const { scope, dispatch, previous, older, failed, cached, groups, removed, status } = mountWorker();
  const l1 = catalog.lessons[0];
  failed.add(scope + l1.files[l1.files.length - 1]); // 模拟第 1 课 app.js 拉取失败
  await dispatch('install');
  assert.ok(status.skipped);
  assert.deepEqual(groups, catalog.modules.map(files => files.map(f => scope + f)));
  // 第 1 课整组不应残留半套文件
  for (const file of l1.files) assert.equal(cached.has(scope + file), false);
  // 首页、shared 与第 2 课完整可用
  await dispatch('activate');
  assert.ok(status.claimed);
  assert.deepEqual(removed, [older, previous]);
  for (const path of ['', 'lessons/02-collision/', 'shared/hints.js']) {
    const response = await dispatch('fetch', new Request(scope + path + '?source=home'));
    assert.equal(await response.text(), scope + path + (path.endsWith('.js') ? '' : 'index.html'));
  }
  assert.equal(dispatch('fetch', new Request(scope + 'other.html')), undefined);
});

test('SW 升级中途断网：单课仅允许同版本整组原子继承，绝不跨版本混拼 HTML 与 JS', async () => {
  const { scope, dispatch, old, previous, older, failed, cached } = mountWorker();
  const l2 = catalog.lessons[1];
  const l2Urls = l2.files.map(file => scope + file);
  failed.add(l2Urls[l2Urls.length - 1]); // 新版第 2 课 app.js 断网失败

  // previous 仅存了半套旧文件（缺 app.js），不应被部分混拼；older 存了整套完整文件，应整组原子继承 older
  old.get(previous).set(l2Urls[0], '半套上版页');
  for (const url of l2Urls) old.get(older).set(url, `完整旧版:${url}`);
  old.get('another-site').set(l2Urls[0], '无关缓存');

  await dispatch('install');
  for (const url of l2Urls) assert.equal(cached.get(url), `完整旧版:${url}`);
  await dispatch('activate');
  assert.deepEqual([...old.keys()], ['another-site']);
  const offline = url => dispatch('fetch', new Request(url)).then(response => response.text());
  assert.equal(await offline(`${scope}lessons/${l2.slug}/?offline`), `完整旧版:${l2Urls[0]}`);
  assert.equal(await offline(l2Urls[l2Urls.length - 1]), `完整旧版:${l2Urls[l2Urls.length - 1]}`);
});
