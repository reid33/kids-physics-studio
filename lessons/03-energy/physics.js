/* 过山车沿轨道的有向速率 v = ds/dt，向右为正。单位：m、s、kg、J。 */
(function (exports) {
  'use strict';

  const G = 10;
  const HZ = 480;
  const STOP = 10.5;
  const PI = Math.PI;

  // 三段余弦共用 y = a + b cos(k u)。渲染、切向重力与法向力取同一条曲线。
  function track(x, hHill) {
    if (x >= 9.6) return { y: 0, slope: 0, curvature: 0 };
    const a = x < 4 ? 2.15 : hHill / 2;
    const b = x >= 4 && x < 7 ? -a : a;
    const k = PI / (x < 4 ? 4 : x < 7 ? 3 : 2.6);
    const angle = k * (x < 4 ? x : x < 7 ? x - 4 : x - 7);
    const offset = b * Math.cos(angle);
    const slope = -b * k * Math.sin(angle);
    return { y: a + offset, slope, curvature: -offset * k * k / (1 + slope * slope) ** 1.5 };
  }

  function startX(h0) {
    return 4 / PI * Math.acos(h0 / 2.15 - 1);
  }

  function createSimulation({ h0 = 3, hHill = 2.4, m = 1, mu = 0 } = {}) {
    if (![h0, hHill].every(h => Number.isFinite(h) && Math.abs(h * 5 - Math.round(h * 5)) < 1e-10) ||
        h0 < 1 || h0 > 4 || hHill < .8 || hHill > 3.6 || ![1, 2, 3].includes(m) || ![0, .1].includes(mu)) {
      throw new RangeError('起点 1–4 m，山丘 0.8–3.6 m（每格 0.2 m），质量 1–3 kg，摩擦系数 0 或 0.10');
    }
    // 校验后统一格点表示，避免 12 × 0.2 比 2.4 多出的舍入尾差变成过顶动能。
    h0 = Math.round(h0 * 5) / 5;
    hHill = Math.round(hHill * 5) / 5;
    const E0 = m * G * h0;
    const x = startX(h0);
    return {
      initial: { h0, hHill, m, mu }, t: 0, cart: { x, y: h0, v: 0, mass: m },
      energy: { E0, Ep: E0, Ek: 0, Eth: 0 }, outcome: null, peakHeight: 0, finished: false,
      trail: [{ t: 0, x, y: h0, v: 0 }], partial: null
    };
  }

  function resetSimulation(sim, changes = {}) {
    return Object.assign(sim, createSimulation({ ...sim.initial, ...changes }));
  }

  function rates(x, v, direction, { hHill, mu }) {
    const { slope, curvature } = track(x, hHill);
    const cos = 1 / Math.sqrt(1 + slope * slope);
    // 弹性毛毡的承载封顶于两倍车重，谷底多出的法向力由导轨承担。
    const load = Math.min(2 * G, Math.max(0, G * cos + curvature * v * v));
    return { dx: v * cos, dv: -G * slope * cos - direction * mu * load };
  }

  function rk4({ x, v }, initial, direction, dt) {
    const a = rates(x, v, direction, initial);
    const b = rates(x + a.dx * dt / 2, v + a.dv * dt / 2, direction, initial);
    const c = rates(x + b.dx * dt / 2, v + b.dv * dt / 2, direction, initial);
    const d = rates(x + c.dx * dt, v + c.dv * dt, direction, initial);
    return {
      x: x + dt / 6 * (a.dx + 2 * b.dx + 2 * c.dx + d.dx),
      v: v + dt / 6 * (a.dv + 2 * b.dv + 2 * c.dv + d.dv)
    };
  }

  function integrate(sim, dt) {
    const { cart, initial } = sim;
    const { h0, hHill, mu } = initial;
    const direction = Math.sign(cart.v) || -Math.sign(track(cart.x, hHill).slope);
    const sample = time => rk4(cart, initial, direction, time);
    let { x, v } = sample(dt);
    const returning = direction * v <= 0;
    const atStop = x >= STOP;
    let rest = 0;
    if (returning || atStop) {
      // 先定位零速或初触止挡的时刻，剩余时间才可使用相反的摩擦方向。
      let lo = 0, hi = dt;
      for (let i = 0; i < 32; i++) {
        const mid = (lo + hi) / 2;
        const p = sample(mid);
        if (returning ? direction * p.v <= 0 : p.x >= STOP) hi = mid;
        else lo = mid;
      }
      rest = dt - hi;
      ({ x, v } = sample(hi));
    }
    // 等高解渐近趋于峰顶。进入亚毫米范围或提前算到零速都直接定格，不进入倒滑分支。
    if (!mu && h0 === hHill && (returning || x >= 7 - .0001)) {
      x = 7;
      v = 0;
      sim.outcome = 'equal';
      sim.finished = true;
    } else if (returning) {
      v = 0;
      sim.outcome = 'short';
      if (!mu) {
        // 光滑轨道只演示一个来回，返回起点时停表。
        const cos = Math.max(-1, Math.min(1, 1 - 2 * h0 / hHill));
        x = direction > 0 ? 4 + 3 / PI * Math.acos(cos) : startX(h0);
        sim.finished = direction < 0;
      } else {
        sim.finished = Math.abs(track(x, hHill).slope) <= mu;
      }
    } else if (atStop) {
      x = STOP;
      // 定格在缓冲器受力前，保留到达速率和动能，止挡做功不计入轨道热量。
      sim.finished = true;
      sim.outcome = 'cleared';
    }
    const y = track(x, hHill).y;
    // 接缝处曲率可跳变。投影回可用机械能，避免 RK4 的微小误差让已散出的热量倒流。
    const available = mu ? cart.v ** 2 + 2 * G * (cart.y - y) : 2 * G * (h0 - y);
    if (v && (!mu || v * v > available)) v = direction * Math.sqrt(Math.max(0, available));
    Object.assign(cart, { x, v, y });
    if (x >= 4 && x <= 7) sim.peakHeight = Math.max(sim.peakHeight, y);
    if (x > 7) sim.peakHeight = hHill;
    sim.t += dt - rest;
    if (rest > 0 && !sim.finished) integrate(sim, rest);
  }

  function stepExactSeconds(sim, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
    if (sim.finished || !seconds) return sim;
    const end = sim.t + seconds;
    // 整步始终落在同一时间网格上。帧尾不足一步只做预览，下帧从网格点重算。
    if (sim.partial) {
      Object.assign(sim, sim.partial);
      sim.partial = null;
    }
    let tick = Math.round(sim.t * HZ);
    while (!sim.finished && sim.t < end) {
      const next = ++tick / HZ;
      if (next > end + 1e-12) {
        sim.partial = { t: sim.t, cart: { ...sim.cart }, peakHeight: sim.peakHeight, outcome: sim.outcome };
        integrate(sim, end - sim.t);
      } else {
        integrate(sim, 1 / HZ);
        if (!sim.finished) sim.t = next;
      }
      if (sim.finished || (!sim.partial && tick % 24 === 0)) {
        const { x, y, v } = sim.cart;
        sim.trail.push({ t: sim.t, x, y, v });
        if (sim.trail.length > 14) sim.trail.shift();
      }
      if (sim.partial || next >= end - 1e-12) break;
    }
    const { m, mu } = sim.initial;
    const Ep = m * G * sim.cart.y;
    const Ek = .5 * m * sim.cart.v ** 2;
    Object.assign(sim.energy, { Ep, Ek, Eth: mu ? Math.max(0, sim.energy.E0 - Ep - Ek) : 0 });
    return sim;
  }

  exports.G = G;
  exports.track = track;
  exports.startX = startX;
  exports.createSimulation = createSimulation;
  exports.resetSimulation = resetSimulation;
  exports.stepExactSeconds = stepExactSeconds;
  if (typeof window !== 'undefined') window.EnergyKernel = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
