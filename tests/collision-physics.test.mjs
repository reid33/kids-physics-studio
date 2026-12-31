import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import K, { createSimulation, stepExactSeconds } from '../lessons/02-collision/physics.js';
import lesson from '../lessons/02-collision/lesson.js';

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
}

test('ESM 和 CommonJS 共用内核', () => {
  assert.equal(createRequire(import.meta.url)('../lessons/02-collision/physics.js'), K);
});

const cases = [
  ['等质量交换速度', {}, 0, 4, 4, 8, 8],
  ['轻撞重反弹', { m2: 2 }, -4 / 3, 8 / 3, 4, 8, 8],
  ['重撞轻', { m1: 3 }, 2, 6, 12, 24, 24],
  ['粘合减速', { e: 0 }, 2, 2, 4, 8, 4],
  ['迎面粘合静止', { m1: 2, m2: 2, v1: 3, v2: -3, e: 0 }, 0, 0, 0, 18, 0]
];

for (const [name, config, v1, v2, p, kBefore, kAfter] of cases) {
  test(name + '：接触时刻、速度、总动量与动能', () => {
    const sim = createSimulation(config);
    const { A, B } = sim.balls;
    const hitTime = (2 - A.radius - B.radius) / (A.v - B.v);
    stepExactSeconds(sim, hitTime - 1e-7);
    assert.equal(sim.collision, null);
    stepExactSeconds(sim, 1e-7);
    const { before, after, t } = sim.collision;
    near(t, hitTime);
    near(B.x - A.x, A.radius + B.radius);
    near(A.v, v1);
    near(B.v, v2);
    near(before.totalMomentum, p);
    near(after.totalMomentum, p);
    near(before.totalKineticEnergy, kBefore);
    near(after.totalKineticEnergy, kAfter);
    assert.equal(sim.stuck, config.e === 0);
    assert.equal(sim.history[1].t, sim.history[2].t);
    stepExactSeconds(sim, 0.1);
    near(B.x - A.x, A.radius + B.radius + (v2 - v1) * 0.1);
    assert.equal(sim.events.length, 1);
  });
}

test('全质量组合与相向速度下守恒；e 控制相对分离速度和动能差', () => {
  for (let m1 = 1; m1 <= 4; m1++) for (let m2 = 1; m2 <= 4; m2++) {
    for (let v1 = 0; v1 <= 8; v1++) for (let v2 = -4; v2 < v1 && v2 <= 4; v2++) {
      for (const e of [1, 0.5, 0]) {
        const { v1: a, v2: b } = K.solveCollision(m1, v1, m2, v2, e);
        near(m1 * a + m2 * b, m1 * v1 + m2 * v2);
        near(b - a, e * (v1 - v2));
        near(m1 * (v1 ** 2 - a ** 2) + m2 * (v2 ** 2 - b ** 2),
          (1 - e ** 2) * m1 * m2 / (m1 + m2) * (v1 - v2) ** 2);
      }
    }
  }
});

test('跨帧高速碰撞和左右端座：无漏撞、无穿透、触板停表不重复记事', () => {
  for (const [config, side] of [[{ v1: 4000 }, 'right'], [{ m2: 4, v1: 1, v2: -4 }, 'left'], [{ e: 0 }, 'right']]) {
    const sim = stepExactSeconds(createSimulation(config), 20);
    const { A, B } = sim.balls;
    assert.ok(sim.finished);
    assert.deepEqual(sim.events.map(e => e.type), ['collision', 'boundary']);
    assert.equal(sim.events[1].side, side);
    assert.ok(B.x - A.x >= A.radius + B.radius - 1e-12);
    near(side === 'right' ? 6 - B.x - B.radius : A.x - A.radius, 0);
    const end = structuredClone(sim);
    stepExactSeconds(sim, 1);
    assert.deepEqual(sim, end);
  }
});

test('追不上、先到端座、相对静止时不产生虚假碰撞', () => {
  for (const v1 of [0, 2, 4, 5]) {
    const sim = stepExactSeconds(createSimulation({ v1, v2: 4 }), 10);
    assert.equal(sim.collision, null);
    assert.equal(sim.events[0].type, 'boundary');
  }
  const sim = stepExactSeconds(createSimulation({ v1: 0 }), 10);
  assert.equal(sim.events[0].type, 'rest');
});

test('非整数步进等价、等时残影跨越速度突变、重置保留配置清除历史', () => {
  const config = { m2: 2, v2: -1 };
  const sim = createSimulation(config);
  const total = 0.62701;
  for (let i = 0; i < 137; i++) stepExactSeconds(sim, total / 137);
  const one = stepExactSeconds(createSimulation(config), total);
  for (const [key, value] of Object.entries(K.sample(sim))) near(value, K.sample(one)[key]);
  for (const [i, ghost] of sim.ghosts.entries()) {
    near(ghost.t, i * K.GHOST_INTERVAL);
    const moment = stepExactSeconds(createSimulation(config), ghost.t);
    near(ghost.x1, moment.balls.A.x);
    near(ghost.x2, moment.balls.B.x);
  }
  K.resetSimulation(sim);
  assert.deepEqual(sim, createSimulation(config));
  K.resetSimulation(sim, { e: 0 });
  assert.deepEqual(sim, createSimulation({ ...config, e: 0 }));
});

test('极低速大步进只采样最近六个有效时刻，超过安全整数范围不再递增索引', () => {
  const sim = createSimulation({ v1: 1e-18 });
  stepExactSeconds(sim, 1e12);
  assert.equal(sim.ghosts.length, 6);
  const latest = Math.floor(sim.t / K.GHOST_INTERVAL);
  sim.ghosts.forEach((ghost, i) => {
    assert.ok(Number.isSafeInteger(ghost.index));
    assert.equal(ghost.index, latest - 5 + i);
    assert.ok(ghost.t <= sim.t);
    near(ghost.x1, 1 + 1e-18 * ghost.t);
    near(ghost.x2, 3);
  });
  stepExactSeconds(sim, 1e18);
  assert.ok(sim.t / K.GHOST_INTERVAL > Number.MAX_SAFE_INTEGER);
  assert.equal(sim.finished, false);
  near(sim.balls.A.x, 2.000001);
  assert.equal(sim.ghosts.length, 0);
  stepExactSeconds(sim, 1e19);
  assert.deepEqual(sim.events.map(e => e.type), ['collision', 'boundary']);
  assert.ok(sim.ghosts.length <= 6);
});

test('非法输入不污染原实验', () => {
  const sim = createSimulation();
  for (const config of [{ m2: 0 }, { m1: 5 }, { v1: NaN }, { e: -1 }]) {
    assert.throws(() => K.resetSimulation(sim, config), RangeError);
  }
  assert.throws(() => stepExactSeconds(sim, Infinity), RangeError);
  assert.throws(() => K.pullCradleBalls(K.createCradle(), 4), RangeError);
  assert.deepEqual(sim, createSimulation());
});

for (const count of [1, 2, 3]) {
  test(`牛顿摆 ${count} 颗：最低点依次交换，右侧等数等高，回摆反向传递`, () => {
    const c = K.pullCradleBalls(K.createCradle(), count, 1.1);
    const speed = Math.sqrt(2 * K.G * K.LENGTH * (1 - Math.cos(1.1)));
    K.stepCradle(c, c.quarter);
    assert.equal(c.transferCount, 1);
    c.balls.forEach((b, i) => {
      near(b.angle, 0);
      near(b.v, i >= 5 - count ? speed : 0);
    });
    K.stepCradle(c, c.quarter);
    c.balls.forEach((b, i) => {
      near(b.angle, i >= 5 - count ? 1.1 : 0);
      near(b.v, 0);
    });
    K.stepCradle(c, c.quarter);
    c.balls.forEach((b, i) => near(b.v, i < count ? -speed : 0));
    K.stepCradle(c, 401 * c.quarter);
    assert.equal(c.transferCount, 202);
    c.balls.forEach((b, i) => near(b.angle, i < count ? -1.1 : 0));
  });
}

test('有限振幅单摆满足运动方程和机械能守恒，再次拉起清除旧传递', () => {
  const c = K.pullCradleBalls(K.createCradle(), 2, K.MAX_ANGLE);
  K.stepCradle(c, c.quarter * 0.53);
  const b = c.balls[0];
  const omega = b.omega;
  const angle = b.angle;
  K.stepCradle(c, 1e-6);
  near((b.angle - angle) / 1e-6, omega, 1e-5);
  near((b.omega - omega) / 1e-6, -K.G / K.LENGTH * Math.sin(angle), 2e-5);
  for (let i = 0; i < 500; i++) {
    K.stepCradle(c, 0.029);
    const energy = c.balls.reduce((sum, ball) => sum + ball.v ** 2 / 2 + K.G * K.LENGTH * (1 - Math.cos(ball.angle)), 0);
    near(energy, 2 * K.G * K.LENGTH * (1 - Math.cos(K.MAX_ANGLE)));
  }
  K.pullCradleBalls(c, 1, 0);
  assert.deepEqual(c, K.createCradle());
});

test('五步预设、猜想反馈及第四步显示选项', () => {
  const [first, second, third, fourth, fifth] = lesson.STEPS;
  assert.equal(lesson.STEPS.length, 5);
  assert.ok(!first.showMomentum && !first.showVelocity && !first.showChart);
  const sim = createSimulation(first.preset);
  assert.equal(lesson.feedback(0, sim, 'stop'), '');
  stepExactSeconds(sim, 0.6);
  assert.match(lesson.feedback(0, sim, 'stop'), /猜对/);
  assert.doesNotMatch(lesson.feedback(0, sim, 'bounce'), /猜对/);
  assert.deepEqual(second.choices.map(choice => stepExactSeconds(createSimulation(choice.preset), 0.5).balls.A.v), [-4 / 3, 2]);
  assert.equal(third.preset.e, 0);
  assert.ok(fourth.showChart && fourth.showMomentum);
  assert.equal(fifth.preset.m2, 2);
});

test('橙球向左撞上静止蓝球是撞动，只有蓝球由右转左才叫反弹', () => {
  const sim = stepExactSeconds(createSimulation({ v1: 0, v2: -3 }), 0.5);
  assert.equal(sim.balls.A.v, -3);
  assert.match(lesson.feedback(1, sim), /静止的蓝球被撞向左滑出啦/);
  assert.doesNotMatch(lesson.feedback(1, sim), /反弹/);
  K.resetSimulation(sim, { v1: 2 });
  stepExactSeconds(sim, 0.5);
  assert.match(lesson.feedback(1, sim), /蓝球反弹啦/);
});

test('挑战只在满足全部题设且撞后橙球为 4.00 m/s 时通过', () => {
  const sim = createSimulation(lesson.STEPS[4].preset);
  for (const v1 of [4, 5, 6, 7]) {
    K.resetSimulation(sim, { v1 });
    assert.doesNotMatch(lesson.feedback(4, sim), /成功/);
    stepExactSeconds(sim, 1);
    assert.equal(lesson.feedback(4, sim).includes('挑战成功'), v1 === 6);
  }
  K.resetSimulation(sim, { v1: 4, m2: 1 });
  stepExactSeconds(sim, 1);
  assert.equal(sim.balls.B.v, 4);
  assert.doesNotMatch(lesson.feedback(4, sim), /成功/);
});

test('首撞默认 0.5×，约 0.67 秒看见碰撞，物理钟与碰撞记录不变', () => {
  const [first] = lesson.STEPS;
  assert.equal(first.timeScale, .5);
  const sim = createSimulation(first.preset);
  stepExactSeconds(sim, .66 * first.timeScale);
  assert.equal(sim.collision, null);
  stepExactSeconds(sim, .02 * first.timeScale);
  near(sim.t, .34);
  near(sim.collision.t, 47 / 140);
  near(sim.collision.t / first.timeScale, .67, .002);
});

test('粘合反馈只在两颗 1 kg 的指定实验中说速度减半', () => {
  const sim = stepExactSeconds(createSimulation(lesson.STEPS[2].preset), .6);
  assert.equal(lesson.feedback(2, sim), '原来是 1 个球跑，现在 2 个球粘在一起跑（一共 2 kg），速度刚好变成一半！1 × 4 = 2 × 2！');
  K.resetSimulation(sim, { m2: 2 });
  stepExactSeconds(sim, .6);
  assert.doesNotMatch(lesson.feedback(2, sim), /一半/);
  assert.match(lesson.feedback(2, sim), /1\.33 m\/s/);
});

for (const count of [1, 2, 3]) {
  test(`牛顿摆 ${count} 颗的儿童反馈与实际传递时刻、颗数一致`, () => {
    const cradle = K.pullCradleBalls(K.createCradle(), count);
    assert.equal(lesson.cradleFeedback(cradle), '');
    K.stepCradle(cradle, cradle.quarter * 2);
    const outgoing = cradle.balls.filter(ball => ball.angle > 0).length;
    assert.equal(lesson.cradleReading(count), `拉起 ${count} 颗 → 另一边荡起 ${outgoing} 颗 · 撞击传递动量`);
    assert.match(lesson.cradleFeedback(cradle), new RegExp(`拉起 ${count} 颗.*荡起 ${outgoing} 颗`));
  });
}

test('步骤 4：同一次迎面粘合开关图表均正确描述总动量为零', () => {
  const action = lesson.STEPS[3].actions.find(a => a.type === 'reset');
  const sim = stepExactSeconds(createSimulation(action.preset), .6);
  assert.match(lesson.feedback(3, sim, null, true), /金线平平.*0\.00/);
  const hidden = lesson.feedback(3, sim, null, false);
  assert.match(hidden, /撞前撞后总动量一样大.*0\.00/);
  assert.doesNotMatch(hidden, /金线/);
});

test('步骤 5：零初速静止结束后只提示调大蓝球初速，不建议改变橙球', () => {
  const sim = createSimulation({ ...lesson.STEPS[4].preset, v1: 0 });
  assert.equal(lesson.feedback(4, sim), '');
  stepExactSeconds(sim, 1);
  assert.ok(sim.finished && !sim.collision);
  assert.equal(lesson.feedback(4, sim), '蓝球还没出发呢！先把蓝球的出发速度调大一点再试试。');
  assert.match(lesson.feedback(1, sim), /让橙球朝左走/);
});

test('步骤 5：逐项提醒误改的条件，多项错误同时可见，恢复后才判成功', () => {
  const preset = { ...lesson.STEPS[4].preset, v1: 6 };
  const changes = { m1: 3, m2: 4, v2: 1, e: 0 };
  const messages = { m1: /蓝球.*1 kg/, m2: /橙球.*2 kg/, v2: /橙球要先停着 0 m\/s/, e: /要选弹性碰撞/ };
  const allWrong = lesson.feedback(4, createSimulation({ ...preset, ...changes }));
  for (const [key, value] of Object.entries(changes)) {
    const sim = createSimulation({ ...preset, [key]: value });
    assert.match(lesson.feedback(4, sim), messages[key]);
    assert.match(allWrong, messages[key]);
    stepExactSeconds(sim, 1);
    assert.doesNotMatch(lesson.feedback(4, sim), /成功/);
    K.resetSimulation(sim, preset);
    stepExactSeconds(sim, 1);
    assert.match(lesson.feedback(4, sim), /挑战成功/);
  }
});
