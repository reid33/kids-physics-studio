/* 光滑轨道和理想牛顿摆。单位：m、s、kg、rad。与绘制帧率无关。 */
(function (exports) {
  'use strict';

  const TRACK_LENGTH_M = 6;
  const PX_PER_M = 140;
  const GHOST_INTERVAL = 0.15;
  const EPS = 1e-12;

  function checkTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
  }

  function solveCollision(m1, v1, m2, v2, e = 1) {
    if (![m1, v1, m2, v2, e].every(Number.isFinite) || m1 <= 0 || m2 <= 0 || e < 0 || e > 1) {
      throw new RangeError('质量应大于零，速度应为有限值，恢复系数应在 0 到 1 之间');
    }
    const p = m1 * v1 + m2 * v2;
    const separation = e * (v1 - v2);
    return { v1: (p - m2 * separation) / (m1 + m2), v2: (p + m1 * separation) / (m1 + m2) };
  }

  function makeBall(mass, v, x) {
    return { mass, x, v, radius: (46 + 4 * (mass - 1)) / PX_PER_M };
  }

  function sample(sim) {
    const { A, B } = sim.balls;
    const p1 = A.mass * A.v;
    const p2 = B.mass * B.v;
    return {
      t: sim.t, x1: A.x, x2: B.x, v1: A.v, v2: B.v, p1, p2,
      totalMomentum: p1 + p2, totalKineticEnergy: (p1 * A.v + p2 * B.v) / 2
    };
  }

  function createSimulation({ m1 = 1, m2 = 1, v1 = 4, v2 = 0, e = 1 } = {}) {
    if (![m1, m2].every(m => Number.isInteger(m) && m >= 1 && m <= 4) ||
        ![v1, v2, e].every(Number.isFinite) || e < 0 || e > 1) {
      throw new RangeError('请选用 1–4 kg 的球、有限的速度和 0–1 的恢复系数');
    }
    const sim = {
      initial: { m1, m2, v1, v2, e }, t: 0, e,
      balls: { A: makeBall(m1, v1, 1), B: makeBall(m2, v2, 3) },
      stuck: false, finished: false, collision: null, events: [], history: [], ghosts: []
    };
    sim.history.push(sample(sim));
    return sim;
  }

  function resetSimulation(sim, changes = {}) {
    return Object.assign(sim, createSimulation({ ...sim.initial, ...changes }));
  }

  // 每段都从上一个解析断点算位置，不累计逐帧位移误差。
  function advanceTo(sim, t) {
    const { A, B } = sim.balls;
    const origin = sim.history[sim.history.length - 1];
    A.x = origin.x1 + A.v * (t - origin.t);
    B.x = origin.x2 + B.v * (t - origin.t);
    sim.t = t;
    // 时间索引可能大到 i + 1 === i。用固定的六个偏移倒推，超出精度就跳过。
    const end = Math.floor((t + EPS) / GHOST_INTERVAL);
    if (sim.ghosts.at(-1)?.index === end) return;
    sim.ghosts = [];
    for (let offset = 0; offset < 6; offset++) {
      const index = end - offset;
      if (!Number.isSafeInteger(index) || index < 0) break;
      const time = index * GHOST_INTERVAL;
      if (time > t + EPS || (sim.ghosts.length && time >= sim.ghosts[0].t)) continue;
      const segment = time < origin.t ? sim.history[0] : origin;
      sim.ghosts.unshift({ index, t: time,
        x1: segment.x1 + segment.v1 * (time - segment.t), x2: segment.x2 + segment.v2 * (time - segment.t) });
    }
  }

  function collide(sim) {
    const { A, B } = sim.balls;
    const before = sample(sim);
    const result = solveCollision(A.mass, A.v, B.mass, B.v, sim.e);
    A.v = result.v1;
    B.v = result.v2;
    sim.stuck = sim.e === 0;
    const after = sample(sim);
    sim.collision = { type: 'collision', t: sim.t, x: A.x + A.radius, before, after };
    sim.events.push(sim.collision);
    // 同一时刻存左右极限，图表中的速度跃变不能画成缓慢加速。
    sim.history.push(before, after);
  }

  function stepExactSeconds(sim, seconds) {
    checkTime(seconds);
    if (sim.finished || seconds === 0) return sim;
    const { A, B } = sim.balls;
    const end = sim.t + seconds;
    // 取最早接触的事件。碰撞后继续用剩余时间，直到某球抵达端座。
    while (!sim.finished) {
      const left = A.v < 0 ? (A.radius - A.x) / A.v : Infinity;
      const right = B.v > 0 ? (TRACK_LENGTH_M - B.radius - B.x) / B.v : Infinity;
      const hit = !sim.collision && A.v > B.v ? (B.x - A.x - A.radius - B.radius) / (A.v - B.v) : Infinity;
      const rest = A.v === 0 && B.v === 0 ? (sim.collision?.t || 0) + 0.5 - sim.t : Infinity;
      const dt = Math.min(hit, left, right, rest);
      const time = sim.t + Math.max(0, dt);
      if (time > end + EPS) {
        advanceTo(sim, end);
        break;
      }
      advanceTo(sim, time);
      if (dt === hit) {
        collide(sim);
        continue;
      }
      // 挡板会施加外冲量：在初次触及的瞬间停表，保留到达速度供比较。
      if (dt === left || dt === right) {
        if (left === dt) A.x = A.radius;
        if (right === dt) B.x = TRACK_LENGTH_M - B.radius;
        sim.events.push({ type: 'boundary', t: sim.t, side: left === right ? 'both' : dt === left ? 'left' : 'right' });
      } else {
        sim.events.push({ type: 'rest', t: sim.t });
      }
      sim.finished = true;
    }
    return sim;
  }

  // 同质量、共线、完全弹性：只交换正在接近的邻球速度，直到没有闭合间隙。
  function resolveCradleContacts(incoming) {
    const speeds = incoming.slice();
    for (let end = speeds.length - 1; end > 0; end--) {
      for (let i = 0; i < end; i++) {
        if (speeds[i] > speeds[i + 1]) {
          [speeds[i], speeds[i + 1]] = [speeds[i + 1], speeds[i]];
        }
      }
    }
    return speeds;
  }

  const G = 9.8;
  const LENGTH = 0.84;
  const MAX_ANGLE = 75 * Math.PI / 180;

  function createCradle() {
    return {
      t: 0, count: 0, angle: 0, quarter: 0, ratios: [], bottomSpeed: 0,
      transferCount: 0, lastCollision: null,
      balls: Array.from({ length: 5 }, () => ({ mass: 1, angle: 0, omega: 0, v: 0, vx: 0 }))
    };
  }

  // 有限振幅单摆：用算术几何平均求 1/4 周期和 Jacobi 振幅的降阶系数。
  // 不用小角近似，也不逐帧积分，因此大角度、多次往返仍回到同一高度。
  function pullCradleBalls(cradle, count, angle = Math.PI / 4) {
    if (![1, 2, 3].includes(count) || !Number.isFinite(angle)) throw new RangeError('请拉起 1、2 或 3 颗球');
    const amplitude = Math.min(MAX_ANGLE, Math.abs(angle));
    Object.assign(cradle, createCradle());
    if (amplitude === 0) return cradle;
    const k = Math.sin(amplitude / 2);
    let a = 1;
    let b = Math.cos(amplitude / 2);
    const ratios = [];
    while (a - b > Number.EPSILON) {
      ratios.push((a - b) / (a + b));
      [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
    }
    Object.assign(cradle, {
      count, angle: amplitude, ratios, quarter: Math.PI / (2 * a) * Math.sqrt(LENGTH / G),
      bottomSpeed: 2 * Math.sqrt(G * LENGTH) * k
    });
    cradle.balls.slice(0, count).forEach(ball => { ball.angle = -amplitude; });
    return cradle;
  }

  function stepCradle(cradle, seconds) {
    checkTime(seconds);
    const { count, quarter, bottomSpeed, ratios } = cradle;
    if (!count || seconds === 0) return cradle;
    cradle.t += seconds;
    // 每过半个周期在最低点相撞。对称理想摆的输入只取决于方向，
    // 大步进时直接定位最后一次接触，按顺序求解全部相邻球对。
    const transfers = Math.floor(((cradle.t + EPS) / quarter + 1) / 2);
    if (transfers > cradle.transferCount) {
      const rightward = transfers % 2 === 1;
      const before = cradle.balls.map((_, i) => {
        if (rightward) return i < count ? bottomSpeed : 0;
        return i >= 5 - count ? -bottomSpeed : 0;
      });
      cradle.transferCount = transfers;
      cradle.lastCollision = { t: (2 * transfers - 1) * quarter, before, after: resolveCradleContacts(before) };
    }
    const progress = cradle.t / quarter - (2 * transfers - 1);
    let phi = progress * Math.PI / 2 * 2 ** ratios.length;
    for (let i = ratios.length - 1; i >= 0; i--) {
      phi = (phi + Math.asin(ratios[i] * Math.sin(phi))) / 2;
    }
    const angle = 2 * Math.asin(Math.sin(cradle.angle / 2) * Math.sin(phi));
    cradle.balls.forEach((ball, i) => {
      const initial = i < count ? -bottomSpeed : 0;
      const outgoing = cradle.lastCollision ? cradle.lastCollision.after[i] : initial;
      ball.angle = outgoing ? Math.sign(outgoing) * angle : 0;
      ball.v = outgoing ? outgoing * Math.cos(phi) : 0;
      ball.vx = ball.v * Math.cos(ball.angle);
      ball.omega = ball.v / LENGTH;
    });
    return cradle;
  }

  // 显式属性同时供 Node 的 CJS 和 ESM 命名导入识别。
  exports.TRACK_LENGTH_M = TRACK_LENGTH_M;
  exports.PX_PER_M = PX_PER_M;
  exports.GHOST_INTERVAL = GHOST_INTERVAL;
  exports.G = G;
  exports.LENGTH = LENGTH;
  exports.MAX_ANGLE = MAX_ANGLE;
  exports.solveCollision = solveCollision;
  exports.createSimulation = createSimulation;
  exports.resetSimulation = resetSimulation;
  exports.sample = sample;
  exports.stepExactSeconds = stepExactSeconds;
  exports.resolveCradleContacts = resolveCradleContacts;
  exports.createCradle = createCradle;
  exports.pullCradleBalls = pullCradleBalls;
  exports.stepCradle = stepCradle;
  if (typeof window !== 'undefined') window.CollisionKernel = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
