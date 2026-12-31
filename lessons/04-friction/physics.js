/* 从静止松手，沿坡向下为正。单位：m、s、kg、N；输入倾角用度。 */
(function (exports) {
  'use strict';

  const G = 10;
  const L = 2;
  const OBSERVE = .8;
  const SURFACES = {
    aluminum: { name: '光滑铝面', muS: .15, muK: .10 },
    wood: { name: '胡桃木面', muS: .35, muK: .28 },
    sandpaper: { name: '粗砂纸面', muS: .60, muK: .50 }
  };

  function createSimulation({ angle = 15, surface = 'wood', m = 1 } = {}) {
    if (!Number.isInteger(angle) || angle < 5 || angle > 45 || ![1, 2, 3].includes(m) ||
        !Object.keys(SURFACES).includes(surface)) {
      throw new RangeError('倾角 5–45 整度，质量 1、2 或 3 kg，坡面 aluminum、wood 或 sandpaper');
    }
    const { muS, muK } = SURFACES[surface];
    const rad = angle * Math.PI / 180;
    const sin = Math.sin(rad), cos = Math.cos(rad);
    const fParallel = m * G * sin;
    const normal = m * G * cos;
    const fStaticMax = muS * normal;
    const stuck = fParallel <= fStaticMax + 1e-12;
    // 静摩擦只需抵消下滑分力；滑动后直接约去质量，三种砝码共用相同的运动解。
    const fFriction = stuck ? fParallel : muK * normal;
    const netForce = fParallel - fFriction;
    const a = stuck ? 0 : G * (sin - muK * cos);
    return {
      initial: { angle, surface, m }, rad, muS, muK, fParallel, normal, fStaticMax, fFriction, netForce, a,
      tEnd: stuck ? OBSERVE : Math.sqrt(2 * L / a), vEnd: Math.sqrt(2 * a * L),
      t: 0, timeError: 0, s: 0, v: 0, outcome: null, finished: false
    };
  }

  function resetSimulation(sim, changes = {}) {
    return Object.assign(sim, createSimulation({ ...sim.initial, ...changes }));
  }

  function stepExactSeconds(sim, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
    if (sim.finished || !seconds) return sim;
    // 补偿累加时钟（例如 8 次 0.1 s），位置和速率始终由总时间解析求得。
    const dt = seconds - sim.timeError;
    const next = sim.t + dt;
    if (next >= sim.tEnd) {
      sim.t = sim.tEnd;
      sim.timeError = 0;
      sim.s = sim.a ? L : 0;
      sim.v = sim.vEnd;
      sim.outcome = sim.a ? 'slid' : 'stuck';
      sim.finished = true;
    } else {
      sim.timeError = (next - sim.t) - dt;
      sim.t = next;
      sim.v = sim.a * next;
      sim.s = .5 * sim.a * next * next;
    }
    return sim;
  }

  exports.G = G;
  exports.L = L;
  exports.SURFACES = SURFACES;
  exports.createSimulation = createSimulation;
  exports.resetSimulation = resetSimulation;
  exports.stepExactSeconds = stepExactSeconds;
  if (typeof window !== 'undefined') window.FrictionKernel = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
