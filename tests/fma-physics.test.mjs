import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import PK from '../lessons/01-fma/physics.js';
import lesson from '../lessons/01-fma/lesson.js';
import hints from '../shared/hints.js';

const near = (actual, expected, eps = 1e-3) => {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected} (±${eps})`);
};

test('第 1 课核心物理：2N 推 1kg 得 2m/s²，2N 推 2kg 得 1m/s²，1 秒末速度和位移精确', () => {
  const sim = PK.createSimulation();
  PK.resetSimulation(sim);
  PK.stepExactSeconds(sim, 1.0);
  near(sim.carts.A.a, 2.0, 1e-6);
  near(sim.carts.A.v, 2.0, 1e-3);
  near(sim.carts.A.x, 1.0, 1e-3);
  near(sim.carts.B.a, 1.0, 1e-6);
  near(sim.carts.B.v, 1.0, 1e-3);
  near(sim.carts.B.x, 0.5, 1e-3);
  assert.equal(sim.running, false);
});

test('第 1 课控制变量：固定质量 1kg，推力翻倍（2N vs 4N），加速度与速度精确翻倍', () => {
  const sim = PK.createSimulation();
  sim.carts.A.weights = [];
  sim.carts.B.weights = [];
  sim.carts.A.pushForce = 2;
  sim.carts.B.pushForce = 4;
  PK.resetSimulation(sim);
  PK.stepExactSeconds(sim, 1.0);
  near(sim.carts.A.a, 2.0, 1e-6);
  near(sim.carts.B.a, 4.0, 1e-6);
  near(sim.carts.B.v / sim.carts.A.v, 2.0, 1e-3);
  near(sim.carts.B.x / sim.carts.A.x, 2.0, 1e-3);
});

test('第 1 课库仑摩擦：推力不超过最大静摩擦时静止；滑动撤力后减速过零不倒退', () => {
  const sim = PK.createSimulation();
  sim.frictionEnabled = true;
  sim.surfaceId = 'wood'; // muS = 0.20, muK = 0.15
  sim.carts.A.weights = []; // 1 kg -> f_s_max = 1.96 N
  sim.carts.B.weights = [1.0]; // 2 kg -> f_s_max = 3.92 N
  sim.carts.A.pushForce = 2.0; // > 1.96 N -> 启动
  sim.carts.B.pushForce = 2.0; // <= 3.92 N -> 静止
  PK.resetSimulation(sim);
  PK.stepExactSeconds(sim, 1.0);
  assert.ok(sim.carts.A.x > 0.2);
  near(sim.carts.A.a, 2.0 - 0.15 * 9.8, 1e-4);
  assert.equal(sim.carts.B.x, 0);
  assert.equal(sim.carts.B.v, 0);
  assert.equal(sim.carts.B.motionState, 'static-hold');

  // 蓝车运动后撤去推力，应减速至 0 且绝不倒退
  sim.carts.A.pushForce = 0;
  PK.stepExactSeconds(sim, 2.0);
  assert.equal(sim.carts.A.v, 0);
  assert.ok(sim.carts.A.x > 0);
});

test('第 1 课教学配置、SLUG 与防剧透单动作提示状态机', () => {
  assert.equal(lesson.SLUG, '01-fma');
  assert.equal(lesson.STEPS.length, 5);

  const state = hints.createState({ slug: lesson.SLUG, hints: lesson.HINTS, storage: null });
  // 步骤 1：整组中立猜想呼吸，不指向任何具体答案
  const p1 = state.select({ mode: 'fma', stepId: 'predict', started: false, prediction: null, collapsed: false });
  assert.equal(p1.id, 'predict');
  assert.equal(p1.type, 'glow');
  assert.equal(p1.from, 'guesses');

  // 选定猜想后接力指向开始按钮
  state.complete('predict');
  const p2 = state.select({ mode: 'fma', stepId: 'predict', started: false, prediction: 'blue', collapsed: false });
  assert.equal(p2.id, 'launch');
  assert.equal(p2.type, 'tap');

  // 步骤 5 挑战：按当前推力是否到上限切加/减号，绝不判断答案 6N；完成一次调力即接力开始
  const c1 = state.select({ mode: 'fma', stepId: 'fma-challenge', started: false, syncForce: false, forceB: 2 });
  assert.equal(c1.id, 'challengeForce');
  assert.equal(c1.from, 'forceBPlus');
  const cMax = state.select({ mode: 'fma', stepId: 'fma-challenge', started: false, syncForce: false, forceB: 6 });
  assert.equal(cMax.id, 'challengeForce');
  assert.equal(cMax.from, 'forceBMinus');

  state.complete('challengeForce');
  const cNext = state.select({ mode: 'fma', stepId: 'fma-challenge', started: false, syncForce: false, forceB: 4 });
  assert.equal(cNext.id, 'challengeLaunch');
  assert.equal(cNext.from, 'play');
});

test('第 1 课反馈与拖拽取消防回归：3kg/6N 同步冲线判成功，pointercancel 走独立取消逻辑', () => {
  const winSnap = {
    t: 1.0,
    frictionEnabled: false,
    cartA: { mass: 1, pushForce: 2, finished: false },
    cartB: { mass: 3, pushForce: 6, finished: false }
  };
  assert.match(lesson.feedback(4, winSnap, null), /挑战成功/);

  const appSrc = readFileSync(new URL('../lessons/01-fma/app.js', import.meta.url), 'utf8');
  assert.match(appSrc, /addEventListener\('pointercancel',\s*abortDrag\)/);
  assert.doesNotMatch(appSrc, /addEventListener\('pointercancel',\s*finishDrag\)/);
  assert.match(appSrc, /window\.__LAB__\s*=\s*labApi/);
  // 防 Safari/WebKit 重复 SVG defs 导致小车隐身回归
  assert.doesNotMatch(appSrc, /defs'\)\.cloneNode/);
  assert.doesNotMatch(appSrc, /filter:\s*'url\(#cartShadow\)'/);
});
