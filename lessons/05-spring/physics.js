/* 从弹簧原长向下为正。内核用 m、kg、s、N；标尺与图表用 cm。 */
(function (exports) {
  'use strict';

  const G = 10;
  const SPRINGS = { soft: 125, stiff: 250 };
  const mysteryMass = 2.5;
  const positionTolerance = .0005, speedTolerance = .002;

  // y 是相对平衡点的位移。将速度的两项合并，避免在转折点相减。
  function motion({ omega, omegaD, decay }, amplitude, t) {
    const envelope = amplitude * Math.exp(-decay * t);
    const sine = Math.sin(omegaD * t) / omegaD;
    return {
      y: envelope * (Math.cos(omegaD * t) + decay * sine),
      v: -envelope * omega * omega * sine
    };
  }

  // 只对解析曲线求过阈值的时刻，不按屏幕帧长积分或采样判停。
  function firstTrue(lo, hi, test) {
    for (let i = 0; i < 52; i++) {
      const mid = (lo + hi) / 2;
      if (test(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  function settlingTime(sim, amplitude) {
    if (!amplitude) return 0;
    if (!sim.decay) return Infinity;
    if (amplitude < positionTolerance) return 0;
    const { decay, omegaD } = sim;
    const half = Math.PI / omegaD;
    const speedPeak = Math.atan2(omegaD, decay) / omegaD;
    const zero = half - speedPeak;

    // 每半周期从静止出发，|y| 先下降到零，|v| 先增后减。
    // 首次同时达标只可能在进入位移带时，或随后速度降回阈值时。
    function entry(n) {
      const a = amplitude * Math.exp(-decay * n * half);
      if (a < positionTolerance) return 0;
      const at = t => motion(sim, a, t);
      const slow = t => Math.abs(at(t).v) < speedTolerance;
      const inside = firstTrue(0, zero, t => at(t).y < positionTolerance);
      if (slow(inside)) return inside;
      const stopped = firstTrue(speedPeak, half, slow);
      return Math.abs(at(stopped).y) < positionTolerance ? stopped : Infinity;
    }

    // 后一个半周期的位移和速度同比缩小，二分定位首个达标的半周期。
    let lo = -1, hi = Math.ceil(Math.log(amplitude / positionTolerance) / (decay * half));
    if (!Number.isSafeInteger(hi)) return Infinity;
    while (hi - lo > 1) {
      const mid = Math.floor((hi + lo) / 2);
      if (Number.isFinite(entry(mid))) hi = mid;
      else lo = mid;
    }
    return hi * half + entry(hi);
  }

  function updateForces(sim) {
    // 弹力以向上为正；压缩时变为负值，向下推，与解析解的回复力一致。
    sim.fSpring = sim.k * sim.x;
    sim.netForce = sim.fGravity - sim.fSpring;
    sim.extensionCm = sim.x * 100;
  }

  function settle(sim) {
    sim.x = sim.xEq;
    sim.v = 0;
    sim.settled = sim.finished = true;
    sim.outcome = 'balanced';
    updateForces(sim);
    const { springType, m } = sim.initial;
    if (m > 0 && !sim.measurements.some(p => p.k === sim.k && p.m === m)) {
      sim.measurements.push({ springType, k: sim.k, m, x: sim.x, extensionCm: sim.extensionCm, force: sim.fGravity });
    }
  }

  function createSimulation({ springType = 'soft', m = 1, x0 = 0, damping = true, zeta = .48 } = {}, measurements = []) {
    if (m === 'mystery') m = mysteryMass;
    if (!Object.hasOwn(SPRINGS, springType) || ![0, 1, 2, 3, mysteryMass].includes(m) ||
        !Number.isFinite(x0) || x0 < 0 || typeof damping !== 'boolean' ||
        !Number.isFinite(zeta) || zeta < 0 || zeta >= 1) {
      throw new RangeError('请选择软或硬弹簧、有效砝码、非负初始伸长量和 0 ≤ ζ < 1 的阻尼比');
    }
    if (!m) x0 = 0;
    const k = SPRINGS[springType];
    const fGravity = m * G, xEq = fGravity / k;
    const omega = m ? Math.sqrt(k / m) : 0;
    const ratio = damping ? zeta : 0;
    const sim = {
      initial: { springType, m, x0, damping, zeta }, mystery: m === mysteryMass,
      k, fGravity, xEq, omega, omegaD: omega * Math.sqrt(1 - ratio * ratio), decay: ratio * omega,
      period: omega ? 2 * Math.PI / omega : 0,
      t: 0, timeError: 0, x: x0, v: 0, settled: false, finished: false, outcome: null, measurements
    };
    sim.tEnd = settlingTime(sim, Math.abs(x0 - xEq));
    if (!sim.tEnd) settle(sim);
    else updateForces(sim);
    return sim;
  }

  function resetSimulation(sim, changes = {}) {
    return Object.assign(sim, createSimulation({ ...sim.initial, ...changes }, sim.measurements));
  }

  function stepExactSeconds(sim, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
    if (sim.settled || !seconds) return sim;
    const dt = seconds - sim.timeError;
    const next = sim.t + dt;
    if (next >= sim.tEnd) {
      sim.t = sim.tEnd;
      sim.timeError = 0;
      settle(sim);
      return sim;
    }
    sim.timeError = (next - sim.t) - dt;
    sim.t = next;
    const amplitude = sim.initial.x0 - sim.xEq;
    const { y, v } = motion(sim, amplitude, next);
    sim.x = sim.xEq + y;
    sim.v = v;
    updateForces(sim);
    // 剩余振幅包络小于 1 mm 时，读数已进入平衡误差带；仍须双阈值达标才定格、记点。
    if (sim.decay && Math.abs(amplitude) * Math.exp(-sim.decay * next) * sim.omega / sim.omegaD < .001) {
      sim.outcome = 'balanced';
    }
    return sim;
  }

  exports.G = G;
  exports.SPRINGS = SPRINGS;
  exports.mysteryMass = mysteryMass;
  exports.createSimulation = createSimulation;
  exports.resetSimulation = resetSimulation;
  exports.stepExactSeconds = stepExactSeconds;
  if (typeof window !== 'undefined') window.SpringKernel = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
