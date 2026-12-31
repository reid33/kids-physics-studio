/**
 * 教学课程模块：《为什么同样用力，轻车跑得更快？》
 * 对齐示范课标准：唯一 SLUG、声明式步骤动作、防剧透单动作 HINTS、家长抽屉与 Node/浏览器双导出。
 */
(function (global) {
  'use strict';

  const SLUG = '01-fma';
  const predictions = { blue: '蓝车先到', same: '一样快', coral: '橙车先到' };
  const next = { type: 'next', id: 'btnNextStep', label: '下一步 →', className: 'next-step-btn' };

  const STEPS = [
    {
      id: 'predict',
      num: '1',
      shortTitle: '先猜一猜',
      headline: '同样用 2 N 的力推，谁会先冲到终点？',
      childPrompt: '蓝车只有 1 kg，橙车装着黄铜砝码一共 2 kg。先选出你的猜测，再按「开始」亲眼看看！',
      fallbackPrompt: '先猜猜蓝车和橙车谁先到终点，再按「开始」看看吧！',
      needsPrediction: true,
      predictions,
      preset: {
        weightsA: [],
        weightsB: [1.0],
        syncForce: true,
        forceA: 2,
        forceB: 2,
        showForce: false,
        showVelocity: false,
        showChart: false,
        frictionEnabled: false
      },
      actions: [
        ...Object.entries(predictions).map(([value, label]) => ({
          type: 'predict',
          label,
          value,
          className: 'predict-btn',
          data: { predict: value },
          pressed: c => c.prediction === value,
          disabled: c => c.running || c.started
        })),
        next
      ],
      goal: '用“先预测、后验证”制造认知冲突，激活孩子已有的牛顿第一定律直觉（惯性：物体保持原有运动状态的本领）。',
      question: '推空购物车和装满水的购物车时，哪一辆更容易从停着变成跑起来？两车推力一样大时，是什么让蓝车把橙车越拉越远？',
      principle: '质量 m 是物体惯性大小的定量度量：质量越大，改变其速度的难度越大。本步先不急于给公式，先建立“力引起速度变化，而质量阻碍这种变化”的直观因果链。',
      misconception: '7 岁孩子常把“推力大”直接等同于“速度大”，或觉得“推一下就会匀速走”。可提醒：恒力推杆一直在持续推着小车，所以两辆车都在不断变快，只是变快的快慢不同。',
      getResultFeedback(snap, prediction) {
        if (snap.t < 0.8 && !snap.cartA.finished) return '';
        const aAhead = snap.cartA.x > snap.cartB.x + 0.2 || snap.cartA.finished;
        if (!aAhead) return '';
        if (prediction === 'blue') {
          return '猜对啦！同样用 2 N 推，较轻的蓝车明显越拉越远，先冲向终点。下一步我们拆开来找规律！';
        }
        if (prediction === 'same') {
          return '很有意思的猜测！力一样大，但较轻的蓝车明显跑在前面，因为物体越重，越“不愿意”改变运动状态。';
        }
        if (prediction === 'coral') {
          return '实验给了我们一个意外答案：反而是轻的蓝车跑得更快！重车更沉，同样大小的力推起来更吃力。';
        }
        return '看到了吗？同样用 2 N 推，轻车（1 kg）把重车（2 kg）越甩越远。试试先点上面的猜测按钮，或进入下一步！';
      }
    },
    {
      id: 'vary-force',
      num: '2',
      shortTitle: '改推力',
      headline: '两车一样重，把推力加倍会怎样？',
      childPrompt: '现在蓝车和橙车都是 1 kg，蓝车用 2 N，橙车用 4 N（两倍力）。按「开始」看看，也可以自己改推力再试！',
      fallbackPrompt: '两车都是 1 kg，调调下方推力再按「开始」，看看推力变大后跑得快了多少。',
      needsPrediction: false,
      preset: {
        weightsA: [],
        weightsB: [],
        syncForce: false,
        forceA: 2,
        forceB: 4,
        showForce: true,
        showVelocity: false,
        showChart: false,
        frictionEnabled: false
      },
      actions: [next],
      goal: '运用“控制变量法”固定质量 m 不变，专门观察推力 F 与速度增加快慢的正比关系（a ∝ F）。',
      question: '两辆车一样重时，把推力从 2 N 变成 4 N，小车每一段路拉开的距离有什么规律？如果推力减到 0 N，它会动吗？',
      principle: '在固定质量 m = 1 kg 的水平无摩擦轨道上，a = F / m。F 从 2 N 增至 4 N 时，加速度从 2 m/s² 精确增至 4 m/s²；相同时刻的速度和位移都严格保持 2:1。',
      misconception: '如果孩子同时既加砝码又加推力，结果会混在一起。可温和提醒：“咱们每次只改一个条件，才看得清到底是谁起了作用。”',
      getResultFeedback(snap) {
        if (snap.t < 0.8 && !snap.cartB.finished) return '';
        if (snap.cartA.mass === snap.cartB.mass && snap.cartB.pushForce === snap.cartA.pushForce * 2 && snap.cartA.pushForce > 0) {
          return '发现了关键规律！质量相同时，橙车推力是蓝车的 2 倍，同样时间里增加的速度和跑出的距离也是整整 2 倍！';
        }
        return '很棒的自主探索！保持两车质量相同，试试 1 N 对 3 N，或 2 N 对 6 N，看看“力翻几倍，变快就翻几倍”是不是一直成立。';
      }
    },
    {
      id: 'vary-mass',
      num: '3',
      shortTitle: '改质量',
      headline: '同样用力推，给小车多加砝码会怎样？',
      childPrompt: '两车恢复同样用 2 N 推力。把左下角的黄铜砝码拖到橙车上（变 2 kg 或 3 kg），按「开始」对比轻车与重车！',
      fallbackPrompt: '把左下角的黄铜砝码拖到车上再按「开始」，对比轻车和重车的快慢。',
      needsPrediction: false,
      preset: {
        weightsA: [],
        weightsB: [1.0],
        syncForce: true,
        forceA: 2,
        forceB: 2,
        showForce: true,
        showVelocity: false,
        showChart: false,
        frictionEnabled: false
      },
      actions: [next],
      goal: '固定推力 F 不变，亲手拖放黄铜砝码改变质量 m，建立反比直觉（a ∝ 1/m）：质量翻倍，提速减半。',
      question: '拖上一块 1 kg 砝码后，橙车总重从 1 kg 变成 2 kg，它跑的距离刚好是蓝车的几分之几？加到 3 kg 呢？',
      principle: '质量 m 翻倍（1 kg → 2 kg）时，相同推力 F = 2 N 下的加速度减半（2 m/s² → 1 m/s²），同时间位移 x = ½at² 也减半；质量 3 kg 时，蓝车到 3 m 处，橙车刚好在 1 m 处。',
      misconception: '孩子有时只看车上的“1 kg 砝码”，忘了空车本身也有 1 kg。车身铭牌直接显示总质量，方便建立“总质量 = 车身 + 砝码”的观念。',
      getResultFeedback(snap) {
        if (snap.t < 0.8 && !snap.cartA.finished) return '';
        if (snap.cartA.pushForce === snap.cartB.pushForce && snap.cartB.mass > snap.cartA.mass) {
          const ratio = (snap.cartB.mass / snap.cartA.mass).toFixed(1).replace(/\.0$/, '');
          return `你看到了！推力一样时，橙车是蓝车质量的 ${ratio} 倍，提速快慢就变成了原来的 1/${ratio}。越重的小车，越难被推快！`;
        }
        if (snap.cartA.mass === snap.cartB.mass && snap.cartA.pushForce === snap.cartB.pushForce) {
          return '现在两车质量一样、推力也一样，它们齐头并进！拖一块黄铜砝码放到其中一辆车上再重置开跑试试。';
        }
        return '你已经自由调整了质量！让两车保持“同样用力”，给橙车加到 3 kg，看看它会比 1 kg 蓝车慢多少。';
      }
    },
    {
      id: 'delta-v',
      num: '4',
      shortTitle: '看每秒增速',
      headline: '同样过了 1 秒，两车的速度各涨了多少？',
      headlineWithoutChart: '同样过了 1 秒，两车的速度箭头差了多少？',
      childPrompt: '点右边「跑 1 秒停下细看」（或按开始），观察绿色速度箭头和虚线残影：每秒增加的速度就是「加速度」！',
      fallbackPrompt: '按「开始」跑大约 1 秒后停下，对比两车的绿色速度箭头和虚线残影间距。',
      needsPrediction: false,
      preset: {
        weightsA: [],
        weightsB: [1.0],
        syncForce: true,
        forceA: 2,
        forceB: 2,
        showForce: false,
        showVelocity: true,
        showChart: true,
        frictionEnabled: false
      },
      actions: [
        { type: 'runOneSec', id: 'btnRunOneSec', label: '跑 1 秒停下细看', className: 'step-action-btn' },
        next
      ],
      goal: '把“跑得快”的模糊直觉，精确提炼为“相同时间内速度增加了多少”，自然引入加速度 a = Δv / Δt 及 v–t 图像斜率。',
      question: '看 0.5 s 和 1.0 s 两个虚线残影，为什么蓝车相邻两个残影之间的空隙越来越宽？右边 v–t 图里谁的斜坡更陡？',
      principle: '加速度定义为速度对时间的变化率 a = Δv / Δt。恒力无摩擦运动中 a 为常数，v(t) = a·t 是过原点的直线，斜率正是加速度 a；等时间残影间距差满足 Δx = a(Δt)²。',
      misconception: '速度 v 是“现在多快”，加速度 a 是“每秒变快多少”。因为孩子已接触过函数图像，直接看 v–t 直线的斜率比死记定义直观得多。',
      getResultFeedback(snap, _prediction, showChart = true) {
        if (snap.t < 0.95) return '';
        const aA = (snap.cartA.pushForce / snap.cartA.mass).toFixed(2).replace(/\.00$/, '');
        const aB = (snap.cartB.pushForce / snap.cartB.mass).toFixed(2).replace(/\.00$/, '');
        const lead = showChart ? '看图里两条斜线！' : '看两车 1 秒后的速度！';
        return `${lead}蓝车每秒提速 +${aA} m/s（a = ${aA} m/s²），橙车每秒提速 +${aB} m/s（a = ${aB} m/s²）。斜线越陡，加速度越大！`;
      }
    },
    {
      id: 'fma-challenge',
      num: '5',
      shortTitle: '发现 F = ma',
      headline: '总结规律 F = m × a，来挑战「同步冲线」！',
      childPrompt: '推力 ÷ 质量 = 加速度（F = m × a）。挑战：橙车重 3 kg，把它的推力调成几牛，才能和「1 kg、2 N」的蓝车同时冲线？',
      fallbackPrompt: '橙车重 3 kg、蓝车 1 kg 用 2 N。调调下方橙车推力再按「开始」，让两车齐头并进同时冲线！',
      needsPrediction: false,
      isChallenge: true,
      preset: {
        weightsA: [],
        weightsB: [1.0, 1.0],
        syncForce: false,
        forceA: 2,
        forceB: 2,
        showForce: true,
        showVelocity: true,
        showChart: false,
        frictionEnabled: false
      },
      actions: [
        { type: 'toggleChart', id: 'btnOpenChartCompare', label: '对照 v–t 图像', className: 'step-action-btn', pressed: c => !!c.showChart }
      ],
      goal: '让孩子自己用 F = m × a 算出一组未做过的参数（3 kg 匹配 6 N），亲眼看到两车严丝合缝同步冲线，完成定量预测闭环。',
      question: '为什么 3 kg 的重车配 6 N 的推力，居然能和 1 kg 配 2 N 的轻车并排冲线？打开「加入摩擦」后又会发生什么？',
      principle: '牛顿第二定律完整形式为 F合 = m·a。打开“加入摩擦”后，静止时若 F ≤ μs·m·g，静摩擦力自动平衡推力，合力为 0；突破后滑动合力 F合 = F − μk·m·g。',
      misconception: '孩子算出 6 N 后，可能以为 F = ma 只看推力。打开「加入摩擦」能让他亲眼看到真正决定加速度的是“合力”，为后续受力分析打基础。',
      getResultFeedback(snap) {
        const mA = snap.cartA.mass;
        const mB = snap.cartB.mass;
        const fA = snap.cartA.pushForce;
        const fB = snap.cartB.pushForce;
        const sameAccel =
          !snap.frictionEnabled &&
          mA === 1 &&
          mB === 3 &&
          fA === 2 &&
          fB === 6 &&
          (snap.t >= 0.8 || (snap.cartA.finished && snap.cartB.finished));

        if (sameAccel) {
          return '挑战成功！3 kg × 2 m/s² = 6 N！质量变 3 倍、推力也变 3 倍，两车加速度都是 2 m/s²，稳稳同时冲线！你还可以打开「加入摩擦」继续探索。';
        }
        if (snap.t >= 0.8 && !snap.frictionEnabled && mB === 3 && fA === 2 && fB !== 6) {
          const hint = fB < 6 ? '橙车还落在了后面，试试给 3 kg 橙车再多加点推力！' : '橙车冲太快啦，把推力调小一点试试！';
          return hint + '（蓝车 2 N ÷ 1 kg = 2 m/s²，想想 3 kg 乘以 2 是几牛？）';
        }
        return '';
      }
    }
  ];

  const THEORY = [
    ['牛顿第二定律与合力', '牛顿第二定律写成 F合 = m·a，也等价于 a = F合 / m = Δv / Δt。质量不变时，加速度与合力成正比；合力不变时，加速度与质量成反比。'],
    ['进阶摩擦模型假设', '本课默认水平无摩擦轨道以突出 F = ma 主线；开启「加入摩擦」后，按经典库仑干摩擦计算（g = 9.8 m/s²）：静止时若推力 F ≤ μs·m·g 则保持静止，突破后滑动阻力恒为 f = μk·m·g。']
  ];

  // 单动作透明提示：严格防剧透（猜想只整组中立呼吸；挑战调力只记动作不判答案）。
  const HINTS = [
    {
      id: 'predict', mode: 'fma', type: 'glow', label: '选个猜想', from: 'guesses', below: true,
      when: c => c.stepId === 'predict' && !c.started && !c.prediction && !c.collapsed && c.canPredict !== false
    },
    {
      id: 'launch', mode: 'fma', type: 'tap', label: '点开始', from: 'play',
      when: c => c.stepId === 'predict' && !c.started && !!c.prediction
    },
    {
      id: 'weight', mode: 'fma', type: 'drag', label: '拖到车上', from: 'weight1', to: 'cartB', glow: 'cartB',
      when: c => c.stepId === 'vary-mass' && !c.started && c.weightsBCount < 3
    },
    {
      id: 'oneSec', mode: 'fma', type: 'tap', label: '看1秒', from: 'oneSec', below: true,
      when: c => c.stepId === 'delta-v' && !c.started && !c.collapsed
    },
    // 第 5 步挑战：只演示调橙车推力的手势，满值 6 N 时指向减号，绝不以是否调到 6 N 判完成。
    {
      id: 'challengeForce', mode: 'fma', type: 'tap', label: '调橙车力', from: 'forceBPlus',
      when: c => c.stepId === 'fma-challenge' && !c.started && !c.syncForce && c.forceB < 6
    },
    {
      id: 'challengeForce', mode: 'fma', type: 'tap', label: '调橙车力', from: 'forceBMinus',
      when: c => c.stepId === 'fma-challenge' && !c.started && !c.syncForce && c.forceB === 6
    },
    {
      id: 'challengeLaunch', mode: 'fma', type: 'tap', label: '点开始', from: 'play',
      when: (c, seen) => c.stepId === 'fma-challenge' && !c.started && seen('challengeForce')
    }
  ];

  function feedback(index, snap, prediction, showChart = STEPS[index]?.showChart) {
    const step = STEPS[index];
    if (!step) return '';
    return step.getResultFeedback(snap, prediction, showChart) || '';
  }

  const lesson = { SLUG, STEPS, THEORY, HINTS, feedback };
  if (global && typeof global === 'object') global.LessonContent = lesson;
  if (typeof module !== 'undefined' && module.exports) module.exports = lesson;
})(typeof window !== 'undefined' ? window : globalThis);
