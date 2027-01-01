/* 无阻力单摆。摆长指悬点到球心的距离 (m)，释放角用度，运动状态用 rad、s、kg。 */
(function (exports) {
  'use strict';

  const G = 10;
  const HZ = 480;
  const dtSub = 1 / HZ;
  const rad = Math.PI / 180;

  function parameters({ length = 1, angle = 20, mass = 1 } = {}) {
    if (!Number.isFinite(length) || length < .4 || length > 1.6 || !Number.isInteger(length * 10) ||
        !Number.isInteger(angle) || angle < 10 || angle > 45 || angle % 5 || ![1, 2, 3].includes(mass)) {
      throw new RangeError('摆长 0.4–1.6 m（每格 0.1 m），摆角 10–45°（每格 5°），质量 1、2 或 3 kg');
    }
    return { length, angle, mass };
  }

  function exactPeriod(length, angleDeg) {
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(angleDeg) || Math.abs(angleDeg) >= 180) {
      throw new RangeError('摆长须为正，摆角绝对值须小于 180°');
    }
    // 用算术几何平均求完整椭圆积分，保留 T₀(1 + θ₀²/16 + 11θ₀⁴/3072 + …) 的高阶项。
    let a = 1, b = Math.cos(angleDeg * rad / 2);
    while (a - b > Number.EPSILON) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
    return 2 * Math.PI * Math.sqrt(length / G) / a;
  }

  function release(p, side) {
    return { ...p, theta: side * p.angle * rad, omega: 0, cycles: 0, lastReturn: 0, measuredPeriod: null };
  }

  function integrate(bob, side, t, dt) {
    const { theta, omega, length } = bob;
    // RK4 同时积分 θ' = ω 和 ω' = −(g/L)sin θ，质量只出现在能量读数中。
    const k = -G / length;
    const a1 = k * Math.sin(theta);
    const w2 = omega + dt * a1 / 2;
    const a2 = k * Math.sin(theta + dt * omega / 2);
    const w3 = omega + dt * a2 / 2;
    const a3 = k * Math.sin(theta + dt * w2 / 2);
    const w4 = omega + dt * a3;
    const a4 = k * Math.sin(theta + dt * w3);
    bob.theta += dt * (omega + 2 * w2 + 2 * w3 + w4) / 6;
    bob.omega += dt * (a1 + 2 * a2 + 2 * a3 + a4) / 6;

    // 只计回到释放端的角速度过零，线性插值定位转向时刻，排除起点和另一个端点。
    if (side * omega > 0 && side * bob.omega <= 0) {
      const returned = t + dt * omega / (omega - bob.omega);
      bob.measuredPeriod = returned - bob.lastReturn;
      bob.lastReturn = returned;
      bob.cycles++;
    }
  }

  function sample(bob, side, t, remainder) {
    const view = { ...bob };
    // 不足一个子步的尾数只用于当前读数，不带入下一帧，分帧方式不影响积分网格。
    if (remainder > 0) integrate(view, side, t, remainder);
    view.potential = view.mass * G * view.length * (1 - Math.cos(view.theta));
    view.kinetic = .5 * view.mass * (view.length * view.omega) ** 2;
    view.energy = view.potential + view.kinetic;
    return view;
  }

  function createSimulation(options = {}) {
    const { compare = false, side = 1 } = options;
    if (typeof compare !== 'boolean' || ![1, -1].includes(side)) throw new RangeError('请指定对比模式及释放方向');
    const A = parameters(options.A ?? options);
    const B = parameters(options.B ?? A);
    const grid = { tick: 0, A: release(A, side), B: compare ? release(B, side) : null };
    return {
      initial: { compare, side, A, B }, compare, t: 0, timeError: 0, grid,
      A: sample(grid.A, side, 0, 0), B: compare ? sample(grid.B, side, 0, 0) : null
    };
  }

  function stepExactSeconds(sim, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
    if (!seconds) return sim;
    const { grid, initial: { side } } = sim;
    const elapsed = seconds - sim.timeError;
    const next = sim.t + elapsed;
    const ticks = Math.floor(next * HZ);
    if (!Number.isSafeInteger(ticks)) throw new RangeError('时间超出计时范围');
    sim.timeError = next - sim.t - elapsed;
    sim.t = next;
    while (grid.tick < ticks) {
      const t = grid.tick / HZ;
      integrate(grid.A, side, t, dtSub);
      if (grid.B) integrate(grid.B, side, t, dtSub);
      grid.tick++;
    }
    const t = grid.tick / HZ;
    sim.A = sample(grid.A, side, t, next - t);
    if (grid.B) sim.B = sample(grid.B, side, t, next - t);
    return sim;
  }

  exports.G = G;
  exports.dtSub = dtSub;
  exports.exactPeriod = exactPeriod;
  exports.createSimulation = createSimulation;
  exports.stepExactSeconds = stepExactSeconds;
  if (typeof window !== 'undefined') window.PendulumKernel = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
