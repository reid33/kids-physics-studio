/**
 * 纯物理仿真内核：《为什么同样用力，轻车跑得更快？》
 * 国际单位制 (SI)：质量 kg，力 N，加速度 m/s²，速度 m/s，位移 m，时间 s
 * 默认：水平无摩擦轨道；进阶：显式静摩擦/滑动摩擦库仑模型 (g = 9.8 m/s²)
 */
(function (global) {
  'use strict';

  const FIXED_DT = 1 / 240; // 240 Hz 固定子步长，保证数值稳定与精确过零
  const TRACK_LENGTH_M = 6.0; // 轨道有效行程 0 m ~ 6.0 m
  const G_ACCEL = 9.8; // 重力加速度 (m/s²)
  const BASE_CART_MASS = 1.0; // 空小车质量 1.0 kg
  const GHOST_INTERVAL_S = 0.5; // 等时间间隔残影采样周期 0.5 s
  const CHART_SAMPLE_INTERVAL_S = 0.05; // 图表采样间隔 0.05 s

  const FRICTION_SURFACES = {
    wood: {
      id: 'wood',
      label: '实木桌面',
      muS: 0.20,
      muK: 0.15,
      desc: '最大静摩擦因数 μs = 0.20，滑动摩擦因数 μk = 0.15'
    },
    sandpaper: {
      id: 'sandpaper',
      label: '细砂轨道',
      muS: 0.35,
      muK: 0.28,
      desc: '最大静摩擦因数 μs = 0.35，滑动摩擦因数 μk = 0.28'
    }
  };

  function createCartState(id, name, colorKey, initialWeights, initialForce) {
    return {
      id: id,
      name: name,
      colorKey: colorKey,
      baseMass: BASE_CART_MASS,
      weights: initialWeights.slice(), // e.g. [] or [1.0]
      pushForce: initialForce, // N
      x: 0, // m
      v: 0, // m/s
      a: 0, // m/s²
      netForce: 0, // N
      frictionForce: 0, // N (大小，方向与运动趋势/运动方向相反)
      maxStaticFriction: 0, // N
      motionState: 'ready', // 'ready' | 'moving' | 'static-hold' | 'stopped' | 'finished'
      finished: false,
      finishTime: null,
      finishVelocity: null,
      ghosts: [], // [{ t, x, v }]
      nextGhostTime: GHOST_INTERVAL_S
    };
  }

  function getCartMass(cart) {
    let total = cart.baseMass;
    for (let i = 0; i < cart.weights.length; i++) {
      total += cart.weights[i];
    }
    return Math.round(total * 1000) / 1000;
  }

  /**
   * 计算瞬时受力与加速度（显式静摩擦 / 滑动摩擦模型）
   */
  function evaluateCartDynamics(cart, frictionEnabled, surfaceId) {
    const m = getCartMass(cart);
    const F = Math.max(0, cart.pushForce);

    if (!frictionEnabled) {
      const a = F / m;
      return {
        mass: m,
        pushForce: F,
        frictionForce: 0,
        maxStaticFriction: 0,
        netForce: F,
        a: a,
        motionState: cart.finished ? 'finished' : (F > 0 || cart.v > 0 ? 'moving' : 'ready')
      };
    }

    const surface = FRICTION_SURFACES[surfaceId] || FRICTION_SURFACES.wood;
    const normalForce = m * G_ACCEL;
    const fStaticMax = surface.muS * normalForce;
    const fKinetic = surface.muK * normalForce;

    if (cart.finished) {
      return {
        mass: m,
        pushForce: F,
        frictionForce: 0,
        maxStaticFriction: fStaticMax,
        netForce: 0,
        a: 0,
        motionState: 'finished'
      };
    }

    // 静止判据：|v| === 0 时需克服最大静摩擦力 μs·m·g 才会启动
    if (cart.v <= 1e-9) {
      if (F <= fStaticMax + 1e-9) {
        return {
          mass: m,
          pushForce: F,
          frictionForce: F, // 静摩擦力等于外推力，合力为 0
          maxStaticFriction: fStaticMax,
          netForce: 0,
          a: 0,
          motionState: F > 0 ? 'static-hold' : 'ready'
        };
      }
      // 突破最大静摩擦，转入滑动摩擦阶段
      const netF = F - fKinetic;
      return {
        mass: m,
        pushForce: F,
        frictionForce: fKinetic,
        maxStaticFriction: fStaticMax,
        netForce: netF,
        a: netF / m,
        motionState: 'moving'
      };
    }

    // 滑动阶段：恒定滑动摩擦力 f_k = μk·m·g 反向作用
    const netF = F - fKinetic;
    return {
      mass: m,
      pushForce: F,
      frictionForce: fKinetic,
      maxStaticFriction: fStaticMax,
      netForce: netF,
      a: netF / m,
      motionState: 'moving'
    };
  }

  function createSimulation() {
    const sim = {
      t: 0,
      running: false,
      timeScale: 1.0,
      syncForce: true,
      frictionEnabled: false,
      surfaceId: 'wood',
      carts: {
        A: createCartState('A', '蓝车（轻）', 'blue', [], 2.0),
        B: createCartState('B', '橙车（重）', 'coral', [1.0], 2.0)
      },
      history: [], // [{ t, vA, vB, xA, xB, aA, aB }]
      nextChartSampleTime: 0
    };
    refreshStaticReadouts(sim);
    return sim;
  }

  function refreshStaticReadouts(sim) {
    ['A', 'B'].forEach(function (key) {
      const cart = sim.carts[key];
      const dyn = evaluateCartDynamics(cart, sim.frictionEnabled, sim.surfaceId);
      cart.netForce = dyn.netForce;
      cart.frictionForce = dyn.frictionForce;
      cart.maxStaticFriction = dyn.maxStaticFriction;
      cart.a = dyn.a;
      if (!sim.running && sim.t === 0) {
        cart.motionState = dyn.motionState === 'static-hold' ? 'static-hold' : 'ready';
      }
    });
  }

  function recordChartSample(sim) {
    sim.history.push({
      t: sim.t,
      vA: sim.carts.A.finished ? sim.carts.A.finishVelocity : sim.carts.A.v,
      vB: sim.carts.B.finished ? sim.carts.B.finishVelocity : sim.carts.B.v,
      xA: sim.carts.A.x,
      xB: sim.carts.B.x,
      aA: sim.carts.A.a,
      aB: sim.carts.B.a
    });
  }

  function resetSimulation(sim) {
    sim.t = 0;
    sim.running = false;
    sim.history = [];
    sim.nextChartSampleTime = 0;

    ['A', 'B'].forEach(function (key) {
      const cart = sim.carts[key];
      cart.x = 0;
      cart.v = 0;
      cart.finished = false;
      cart.finishTime = null;
      cart.finishVelocity = null;
      cart.ghosts = [];
      cart.nextGhostTime = GHOST_INTERVAL_S;
    });
    refreshStaticReadouts(sim);
    recordChartSample(sim);
  }

  function stepSingleCart(cart, dt, tAfter, frictionEnabled, surfaceId) {
    if (cart.finished) {
      cart.a = 0;
      cart.netForce = 0;
      cart.frictionForce = 0;
      cart.motionState = 'finished';
      return;
    }

    const dyn = evaluateCartDynamics(cart, frictionEnabled, surfaceId);
    cart.netForce = dyn.netForce;
    cart.frictionForce = dyn.frictionForce;
    cart.maxStaticFriction = dyn.maxStaticFriction;
    cart.a = dyn.a;
    cart.motionState = dyn.motionState;

    if (dyn.motionState === 'static-hold' || (cart.v === 0 && dyn.a === 0)) {
      return;
    }

    let dx;
    let vNext;

    // 滑动摩擦减速时，处理子步长内精确过零停止（避免倒退）
    if (frictionEnabled && dyn.a < 0 && cart.v + dyn.a * dt <= 0) {
      const dtStop = -cart.v / dyn.a;
      dx = cart.v * dtStop + 0.5 * dyn.a * dtStop * dtStop;
      vNext = 0;
      cart.a = 0;
      cart.motionState = 'stopped';
    } else {
      // 恒加速度子步精确解析积分：无截断误差
      dx = cart.v * dt + 0.5 * dyn.a * dt * dt;
      vNext = Math.max(0, cart.v + dyn.a * dt);
    }

    const xNext = cart.x + dx;

    // 终点挡板精确到达时刻插值
    if (xNext >= TRACK_LENGTH_M) {
      const remain = Math.max(0, TRACK_LENGTH_M - cart.x);
      let dtHit = dt;
      if (Math.abs(dyn.a) > 1e-9) {
        const disc = Math.max(0, cart.v * cart.v + 2 * dyn.a * remain);
        dtHit = Math.min(dt, Math.max(0, (-cart.v + Math.sqrt(disc)) / dyn.a));
      } else if (cart.v > 1e-9) {
        dtHit = Math.min(dt, remain / cart.v);
      }
      const vHit = cart.v + dyn.a * dtHit;
      cart.x = TRACK_LENGTH_M;
      cart.v = 0;
      cart.a = 0;
      cart.finished = true;
      cart.finishTime = (tAfter - dt) + dtHit;
      cart.finishVelocity = vHit;
      cart.motionState = 'finished';
      return;
    }

    cart.x = xNext;
    cart.v = vNext;

    // 等时间间隔残影采样 (0.5s, 1.0s, 1.5s, ...)
    if (tAfter + 1e-9 >= cart.nextGhostTime && cart.x > 0.02) {
      cart.ghosts.push({
        t: cart.nextGhostTime,
        x: cart.x,
        v: cart.v
      });
      cart.nextGhostTime = Math.round((cart.nextGhostTime + GHOST_INTERVAL_S) * 1000) / 1000;
    }
  }

  function stepFixed(sim, dt) {
    if (!sim.running) return;

    if (sim.history.length === 0) {
      recordChartSample(sim);
    }

    sim.t += dt;
    stepSingleCart(sim.carts.A, dt, sim.t, sim.frictionEnabled, sim.surfaceId);
    stepSingleCart(sim.carts.B, dt, sim.t, sim.frictionEnabled, sim.surfaceId);

    if (sim.t + 1e-9 >= sim.nextChartSampleTime + CHART_SAMPLE_INTERVAL_S) {
      sim.nextChartSampleTime = sim.t;
      recordChartSample(sim);
    }

    // 两车都到达终点，或两车都静止不动且超时自动停表
    const bothFinished = sim.carts.A.finished && sim.carts.B.finished;
    const bothStuck =
      sim.t >= 0.4 &&
      sim.carts.A.v === 0 &&
      sim.carts.B.v === 0 &&
      sim.carts.A.a === 0 &&
      sim.carts.B.a === 0;

    if (bothFinished || bothStuck) {
      recordChartSample(sim);
      sim.running = false;
    }
  }

  function advanceByRealSeconds(sim, realDtSeconds, accumulatorRef) {
    if (!sim.running) return;
    const clampedRealDt = Math.min(realDtSeconds, 0.05);
    accumulatorRef.value += clampedRealDt * sim.timeScale;

    let guard = 0;
    while (accumulatorRef.value >= FIXED_DT && guard < 24 && sim.running) {
      stepFixed(sim, FIXED_DT);
      accumulatorRef.value -= FIXED_DT;
      guard++;
    }
  }

  function stepExactSeconds(sim, seconds) {
    const steps = Math.round(seconds / FIXED_DT);
    const wasRunning = sim.running;
    sim.running = true;
    for (let i = 0; i < steps && sim.running; i++) {
      stepFixed(sim, FIXED_DT);
    }
    if (!wasRunning) {
      sim.running = false;
    }
  }

  const kernel = {
    FIXED_DT: FIXED_DT,
    TRACK_LENGTH_M: TRACK_LENGTH_M,
    G_ACCEL: G_ACCEL,
    BASE_CART_MASS: BASE_CART_MASS,
    FRICTION_SURFACES: FRICTION_SURFACES,
    createSimulation: createSimulation,
    resetSimulation: resetSimulation,
    refreshStaticReadouts: refreshStaticReadouts,
    getCartMass: getCartMass,
    evaluateCartDynamics: evaluateCartDynamics,
    stepFixed: stepFixed,
    advanceByRealSeconds: advanceByRealSeconds,
    stepExactSeconds: stepExactSeconds
  };

  if (global && typeof global === 'object') global.PhysicsKernel = kernel;
  if (typeof module !== 'undefined' && module.exports) module.exports = kernel;
})(typeof window !== 'undefined' ? window : globalThis);
