/**
 * 教学课程模块：《为什么同样用力，轻车跑得更快？》
 * 面向 7 岁已初步理解牛顿三大定律的儿童：
 * 1. 先猜一猜（双车预测与验证）
 * 2. 同质量改推力（感受推力翻倍 → 提速翻倍）
 * 3. 同推力改质量（亲手拖放砝码，感受质量翻倍 → 提速减半）
 * 4. 比较相同时间速度变化（1 秒快照，自然引出“加速度”）
 * 5. 发现 F = ma（由实测数字水到渠成引出公式 + 3 kg 同步冲线挑战）
 * 每个步骤均配简短儿童讲解 + 家长可展开深度原理与引导建议。
 */
(function (global) {
  'use strict';

  const STEPS = [
    {
      id: 'predict',
      num: '1',
      shortTitle: '先猜一猜',
      headline: '同样用 2 N 的力推，谁会先冲到终点？',
      childPrompt: '蓝车只有 1 kg，橙车装着黄铜砝码一共 2 kg。先选出你的猜测，再按「开始」亲眼看看！',
      needsPrediction: true,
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
      actionHint: null,
      getResultFeedback: function (snap, prediction) {
        if (snap.t < 0.8 && !snap.cartA.finished) return null;
        const aAhead = snap.cartA.x > snap.cartB.x + 0.2 || snap.cartA.finished;
        if (!aAhead) return null;
        if (prediction === 'blue') {
          return '猜对啦！同样用 2 N 推，较轻的蓝车明显越拉越远，先冲向终点。为什么轻车更容易提速呢？下一步我们拆开来试！';
        }
        if (prediction === 'same') {
          return '很有意思的猜测！你可能会想“力一样大，跑得也一样快”，但实验里较轻的蓝车明显跑在前面。因为物体越重，越“不愿意”改变运动状态。';
        }
        if (prediction === 'coral') {
          return '实验给了我们一个意外答案：反而是轻的蓝车跑得更快！重车虽然更沉，但要让它从静止快起来，同样大小的力会更吃力。';
        }
        return '看到了吗？同样用 2 N 推，轻车（1 kg）把重车（2 kg）越甩越远。试试先点上面的猜测按钮，或进入下一步探究原因！';
      },
      parentGuide: {
        goal: '用“先预测、后验证”制造认知冲突，激活孩子已有的牛顿第一定律直觉（惯性：物体保持原有运动状态的本领）。',
        questions: [
          '“你推空购物车和装满水的购物车时，哪一辆更容易从停着变成跑起来？”',
          '“如果两辆车刚才推力一样大，是什么让蓝车把橙车越拉越远？”'
        ],
        deepPhysics: '根据牛顿第一定律，任何有质量的物体都有惯性。质量 m 本质上是物体惯性大小的定量度量：质量越大，改变其速度的难度越大。本步先不急于给公式，让孩子建立“力引起速度变化，而质量阻碍这种变化”的直观因果链。',
        misconception: '7 岁孩子常把“推力大”直接等同于“速度大”，或觉得“推一下就会匀速走”。可提醒：此时无摩擦轨道上的恒力推杆一直在持续推着小车，所以两辆车都在不断变快，只是变快的快慢不同。'
      }
    },
    {
      id: 'vary-force',
      num: '2',
      shortTitle: '改推力',
      headline: '两车一样重，把推力加倍会怎样？',
      childPrompt: '现在蓝车和橙车都是 1 kg，蓝车用 2 N，橙车用 4 N（两倍力）。按「开始」看看橙车比蓝车快了多少！你也可以自己调下面推力再试。',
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
      actionHint: null,
      getResultFeedback: function (snap) {
        if (snap.t < 0.8 && !snap.cartB.finished) return null;
        if (snap.cartA.mass === snap.cartB.mass && snap.cartB.pushForce === snap.cartA.pushForce * 2 && snap.cartA.pushForce > 0) {
          return '发现了关键规律！质量相同时，橙车推力是蓝车的 2 倍，它冲得快得多——同样时间内走过的距离和增加的速度都是蓝车的整整 2 倍！';
        }
        return '很棒的自主探索！你可以保持两车质量相同，试着把推力调成 1 N vs 3 N，或者 2 N vs 6 N，看看“力翻几倍，变快就翻几倍”是不是一直成立。';
      },
      parentGuide: {
        goal: '运用“控制变量法”固定质量 m 不变，专门观察推力 F 与速度增加快慢的正比关系（a ∝ F）。',
        questions: [
          '“两辆车一样重时，把推力从 2 N 变成 4 N，小车每一段路拉开的距离有什么规律？”',
          '“如果把其中一辆车的推力减到 0 N，它会动吗？为什么？”'
        ],
        deepPhysics: '在固定质量 m = 1 kg 的水平无摩擦轨道上，a = F / m。因此 F 从 2 N 增至 4 N 时，加速度从 2 m/s² 精确增至 4 m/s²；在任意相同时刻 t，速度 v = at 与位移 x = ½at² 的比值都严格保持 2:1。',
        misconception: '注意区分“控制变量”：如果孩子同时既加砝码又加推力，结果会混在一起。可以温和提醒：“咱们每次只改一个条件，才看得清到底是谁起了作用。”'
      }
    },
    {
      id: 'vary-mass',
      num: '3',
      shortTitle: '改质量',
      headline: '同样用力推，给小车多加砝码会怎样？',
      childPrompt: '两车恢复同样用 2 N 推力。试着把左下角的黄铜砝码拖到橙车上（变 2 kg 或 3 kg），按「开始」对比轻车与重车！',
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
      actionHint: null,
      getResultFeedback: function (snap) {
        if (snap.t < 0.8 && !snap.cartA.finished) return null;
        if (snap.cartA.pushForce === snap.cartB.pushForce && snap.cartB.mass > snap.cartA.mass) {
          const ratio = (snap.cartB.mass / snap.cartA.mass).toFixed(1).replace(/\.0$/, '');
          return '你看到了！推力一样时，橙车是蓝车质量的 ' + ratio + ' 倍，变快的速度就变成了原来的 1/' + ratio + '。越重的小车，越难被推快！';
        }
        if (snap.cartA.mass === snap.cartB.mass && snap.cartA.pushForce === snap.cartB.pushForce) {
          return '现在两车质量一样、推力也一样，它们齐头并进！试着拖一块黄铜砝码放到其中一辆车上再重置开跑。';
        }
        return '你已经自由调整了质量！试着让两车保持“同样用力”，给橙车加到 3 kg，看看它会比 1 kg 蓝车慢多少。';
      },
      parentGuide: {
        goal: '固定推力 F 不变，通过亲手拖放黄铜砝码改变质量 m，建立反比直觉（a ∝ 1/m）：质量翻倍，提速减半。',
        questions: [
          '“拖上一块 1 kg 砝码后，橙车总重从 1 kg 变成 2 kg，它跑的距离刚好是蓝车的几分之几？”',
          '“如果再加一块 1 kg 砝码变成 3 kg，你猜蓝车跑到 3 米时，橙车会跑到几米？”'
        ],
        deepPhysics: '质量 m 翻倍（1 kg → 2 kg）时，相同推力 F = 2 N 下的加速度减半（2 m/s² → 1 m/s²），同时间位移 x = ½at² 也减半；当质量变为 3 kg 时，蓝车到 3 m 处，橙车刚好在 1 m 处。',
        misconception: '孩子有时只看车上的“1 kg 砝码”，忘了空车本身也有 1 kg 质量（总重 2 kg）。车身铭牌直接显示总质量，方便帮孩子建立“总质量 = 车身 + 砝码”的严谨观念。'
      }
    },
    {
      id: 'delta-v',
      num: '4',
      shortTitle: '看每秒增速',
      headline: '同样过了 1 秒，两车的速度各涨了多少？',
      childPrompt: '点右边「跑 1 秒停下细看」（或按开始），观察绿色速度箭头和等时间虚线残影：每秒速度增加的多少，在物理里就叫「加速度」！',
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
      actionHint: {
        id: 'runOneSec',
        label: '跑 1 秒停下细看'
      },
      getResultFeedback: function (snap) {
        if (snap.t < 0.95) return null;
        const aA = (snap.cartA.pushForce / snap.cartA.mass).toFixed(2).replace(/\.00$/, '');
        const aB = (snap.cartB.pushForce / snap.cartB.mass).toFixed(2).replace(/\.00$/, '');
        return '看图里两条斜线！蓝车每过 1 秒，速度就增加 +' + aA + ' m/s（加速度 ' + aA + ' m/s²）；橙车每秒只增加 +' + aB + ' m/s（加速度 ' + aB + ' m/s²）。斜线越陡，加速度越大！';
      },
      parentGuide: {
        goal: '把“跑得快”的模糊直觉，精确提炼为“相同时间内速度增加了多少”，自然引入加速度概念 a = Δv / Δt 及 v–t 图像斜率。',
        questions: [
          '“看 0.5s 和 1.0s 两个虚线残影，为什么蓝车相邻两个残影之间的空隙越来越宽？”',
          '“右边的 v–t 图里，为什么两条线都是笔直斜向上的？谁的坡度更陡？”'
        ],
        deepPhysics: '加速度定义为速度对时间的变化率 a = Δv / Δt（微积分中即 dv/dt）。在恒力无摩擦运动中，a 为常数，因此 v(t) = a·t 是一条过原点的直线，其斜率正是加速度 a；而等时间间隔 Δt 内的位移差满足 Δx = a(Δt)²，这就是残影间距等差增大的数学根源。',
        misconception: '这是从小学直觉迈向中学物理最关键的一步：速度 v 是“现在多快”，加速度 a 是“每秒变快多少”。因为孩子已接触过函数图像，直接看 v–t 直线的斜率比死记定义直观得多。'
      }
    },
    {
      id: 'fma-challenge',
      num: '5',
      shortTitle: '发现 F = ma',
      headline: '总结规律 F = m × a，来挑战「同步冲线」！',
      childPrompt: '把刚才的数字连起来：推力 ÷ 质量 = 加速度（a = F/m），也就是 F = m × a。挑战：橙车重 3 kg，把它的推力调成几牛，才能和「1 kg、2 N」的蓝车齐头并进同时冲线？',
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
      actionHint: {
        id: 'openChartCompare',
        label: '对照 v–t 图像'
      },
      getResultFeedback: function (snap) {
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
          return '挑战成功！3 kg × 2 m/s² = 6 N！质量变成 3 倍，推力也变成 3 倍，两车加速度都是 2 m/s²，所以稳稳齐头并进同时冲线！你还可以点右上角「加入摩擦」继续探索更真实的桌面。';
        }
        if (snap.t >= 0.8 && mB === 3 && fA === 2 && fB !== 6) {
          const hint = fB < 6 ? '橙车还落在了后面，试试给 3 kg 橙车再多加点推力！' : '橙车冲太快啦，把推力调小一点试试！';
          return hint + '（想想：蓝车 2 N ÷ 1 kg = 2 m/s²，那 3 kg 乘以 2 等于几牛？）';
        }
        return null;
      },
      parentGuide: {
        goal: '让孩子自己用 F = m × a 算出一组未做过的参数（3 kg 匹配 6 N），并在实验台上亲眼看到两辆质量悬殊的小车“严丝合缝同步冲线”，完成从观察到定量预测的闭环。',
        questions: [
          '“为什么 3 kg 的重车配 6 N 的推力，居然能和 1 kg 配 2 N 的轻车并排冲线？”',
          '“如果打开右上角『加入摩擦』，同样用 2 N 推 1 kg 和 2 kg 小车，为什么 2 kg 的车纹丝不动？”'
        ],
        deepPhysics: '牛顿第二定律完整形式为 F合 = m·a（矢量式，更一般地 F合 = dp/dt）。在“加入摩擦”进阶模式中，外推力 F 不再等于合力：静止时若 F ≤ μs·m·g，静摩擦力自动平衡推力，合力为 0；只有 F > μs·m·g 后车才启动，滑动中合力 F合 = F − μk·m·g，加速度 a = (F − μk·m·g) / m。',
        misconception: '孩子算出 6 N 后，可能会觉得 F = ma 只适用于理想光滑轨道。此时正好打开“加入摩擦”，让他看到真正决定加速度的是“合力”而不仅仅是“推力”，为后续受力分析埋下伏笔。'
      }
    }
  ];

  global.LessonContent = {
    STEPS: STEPS
  };
})(window);
