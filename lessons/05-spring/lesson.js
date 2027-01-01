(function () {
  'use strict';

  const SLUG = '05-spring';
  const soft = { springType: 'soft', m: 2, x0: 0, damping: true };
  const next = { type: 'next', id: 'btnNextStep', label: '下一步 →', className: 'next' };
  const predictions = { 16: '刚好 2 倍：16 cm', 12: '比 2 倍少：12 cm', 20: '比 2 倍多：20 cm' };
  const STEPS = [
    {
      id: 'predict', shortTitle: '先猜一猜', preset: soft, showForces: false, showChart: false, timeScale: 1,
      headline: '挂上 2 倍重的 2 kg 砝码，弹簧会拉长多少？',
      childPrompt: '1 kg 拉长了 8 cm。选个猜想，再点「松手」验证。',
      fallbackPrompt: '1 kg 拉长了 8 cm。说说你的猜想，再点「松手」验证。',
      predictions,
      actions: [...[16, 12, 20].map(value => ({
        type: 'predict', label: predictions[value], value, data: { predict: value },
        pressed: c => c.prediction === value, disabled: c => c.started || c.running
      })), next],
      goal: '用 1 kg 的读数作参照，先猜想，再等砝码停稳验证。',
      question: '第一次荡到最低时，和最后停住时，指针指的是同一格吗？',
      principle: '同一根弹簧在弹性限度内，平衡伸长量与所挂砝码的重力成正比。比较时要用停稳的读数。',
      misconception: '“读的是整根弹簧的长度。”标尺的零刻度对准空挂钩，读出的是比原长多出来的部分。'
    },
    {
      id: 'measure', shortTitle: '挂重测量', preset: { ...soft, m: 0 }, showForces: false, showChart: true, timeScale: 1,
      headline: '每多挂 1 kg，指针就多走几格？',
      childPrompt: '把 1、2、3 kg 砝码轮流拖到挂篮上，等停稳后看图上的点。',
      actions: [next],
      goal: '从空挂钩开始，记录三次平衡读数，观察连线是否穿过原点。',
      question: '把砝码从 1 kg 换到 2 kg，和从 2 kg 换到 3 kg，指针多走的格数一样吗？',
      principle: '停稳时，弹力与重力平衡。软弹簧每增加 10 N 拉力，伸长量增加 8 cm，数据点连成穿过原点的直线。',
      misconception: '“最重的应该拉到标尺尽头。”标尺只是量具，读数由拉力和弹簧本身决定。'
    },
    {
      id: 'stiffness', shortTitle: '软硬弹簧', preset: { ...soft, springType: 'stiff' }, showForces: true, showChart: true, timeScale: 1,
      headline: '同一个砝码，哪根弹簧伸得更长？',
      childPrompt: '先点「松手」，再拨到软弹簧。对照两条线，比一比停稳的位置。',
      actions: [next],
      goal: '保持砝码相同，只换弹簧，比较两次伸长量。',
      question: '两次停稳时，向上的弹力一样大吗？为什么指针的位置不同？',
      principle: '图的横轴是伸长量，纵轴是拉力，斜率就是劲度系数 k。硬弹簧的 k 是软弹簧的两倍，同一拉力下只伸长一半。',
      misconception: '“硬弹簧停稳时向上拉得更用力。”同一个砝码停稳时，两次弹力大小都等于它的重力。'
    },
    {
      id: 'bounce', shortTitle: '弹簧跳动', preset: { ...soft, damping: false, x0: .22 }, showForces: true, showChart: false, timeScale: .5,
      headline: '弹簧一上一下，哪支箭头在变长？',
      childPrompt: '下拉挂篮再松手。经过平衡线时，比较弹力和重力。',
      actions: [next],
      goal: '用慢放追踪一个来回，观察位置、速度和受力的关系。',
      question: '两个箭头一样长时，砝码是停住，还是冲得最快？',
      principle: '本步去掉阻尼。平衡点处合力为零，速度最大；两端速度为零，合力指向平衡点。周期 T = 2π√(m/k)，质量越大越慢，弹簧越硬越快。',
      misconception: '“合力为零就不动。”合力决定速度怎么变，不决定此刻有没有速度。'
    },
    {
      id: 'challenge', shortTitle: '称重挑战', preset: { ...soft, m: 'mystery' }, showForces: false, showChart: true, timeScale: 1,
      headline: '不用秤，猜出神秘包裹有多重！',
      childPrompt: '点「松手」，等指针停稳，再沿图上的直线查拉力。每 10 N 对应 1 kg。',
      choices: [1.5, 2.5, 3.5], actions: [],
      goal: '从平衡伸长量反查拉力，再换算成质量。',
      question: '能从横轴向上找到直线，再向左找到拉力吗？',
      principle: '先从标尺读伸长量，再用对应弹簧的标定线查力。由平衡条件 kΔx = mg，质量 m = F/g。',
      misconception: '“多少厘米就是多少千克。”长度、力和质量是三个量，需要先看标定线，再换算。'
    }
  ];

  const THEORY = [
    ['为什么每千克是 10 N？', '取重力加速度 g = 10 m/s²，地球表面实际约 9.8 m/s²。质量用 kg，重力 mg 用牛顿（N）。忽略弹簧和挂篮自身质量。'],
    ['胡克定律', '在弹性限度内，弹力大小 F = kΔx。伸长量 Δx 用米，软弹簧 k = 125 N/m，硬弹簧 k = 250 N/m。标尺用厘米，100 cm = 1 m。'],
    ['为什么会停稳？', '测量时加入阻尼（阻尼比 0.48），振幅逐渐减小。箭头只比较弹力和重力。跳动时不计阻尼，动能和相对平衡点的势能之和不变。慢放只改变观看速度。']
  ];

  const HINTS = [
    { id: 'predict', mode: 'spring', type: 'glow', label: '选个猜想', from: 'guesses', below: true,
      when: c => c.stepId === 'predict' && !c.prediction && !c.started && !c.collapsed && c.canPredict !== false },
    { id: 'weight', mode: 'spring', type: 'drag', label: '拖到篮上', from: 'weight1', to: 'basket',
      when: c => c.stepId === 'measure' && !c.initial?.m },
    { id: 'switch', mode: 'spring', type: 'glow', label: '换弹簧', from: 'switches',
      when: c => c.stepId === 'stiffness' && c.settled },
    { id: 'pull', mode: 'spring', type: 'drag', label: '拉一拉', from: 'basket', to: 'pullTo', glow: 'basket',
      when: c => c.stepId === 'bounce' && !c.started && !!c.initial?.m },
    // 称重只看操作阶段，不读真实质量、伸长量或答案位置。
    { id: 'challengeLaunch', mode: 'spring', type: 'tap', label: '点松手', from: 'play',
      when: c => c.stepId === 'challenge' && !c.started && !c.settled },
    { id: 'challengeChoice', mode: 'spring', type: 'glow', label: '选个质量', from: 'choices',
      when: c => c.stepId === 'challenge' && c.settled && c.answer == null }
  ];

  function feedback(index, sim, prediction, answer, showChart = STEPS[index].showChart, showForces = STEPS[index].showForces) {
    const { initial: { m, springType }, settled, extensionCm, measurements } = sim;
    const step = STEPS[index].id;
    if (step === 'predict' && (m !== 2 || springType !== 'soft')) return '点「重置」，换回软弹簧和 2 kg 砝码验证猜想。';
    if (!m) return step === 'measure' ? '' : '空挂钩指向 0 cm。选一个砝码再试试。';
    if (step === 'bounce') {
      if (settled) return '正好在平衡点！把挂篮拉离平衡线再松手。';
      if (!sim.t) return '';
      return showForces ? '平衡线下方，弹力更大；上方，重力更大。经过平衡线时速度最快！' : '打开「显示受力」，看看上下跳动时哪支箭头在变。';
    }
    if (!settled) return '';
    if (step === 'challenge') {
      if (answer === m) return `挑战成功！${extensionCm} cm 对应 ${sim.fGravity} N，包裹是 ${m} kg。`;
      const lead = answer == null ? `停在 ${extensionCm} cm。` : '再试试！';
      return lead + (showChart ? '沿虚线读出拉力，再想想有几个 10 N。' : '打开「显示图表」，查查拉力是多少。');
    }
    const reading = `${m} kg 拉长 ${extensionCm} cm。`;
    if (step === 'predict') {
      return (!prediction ? '看！' : Number(prediction) === extensionCm ? '猜对啦！' : '再看一眼：') + reading + '重力加倍，伸长量也加倍。';
    }
    if (step === 'stiffness') {
      const other = measurements.find(p => p.m === m && p.springType !== springType);
      if (!other) return reading + '保持砝码不变，换一根弹簧比一比。';
      const [softCm, stiffCm] = springType === 'soft' ? [extensionCm, other.extensionCm] : [other.extensionCm, extensionCm];
      return `同挂 ${m} kg，软弹簧伸长 ${softCm} cm，硬弹簧只伸长 ${stiffCm} cm！`;
    }
    const count = measurements.filter(p => p.springType === springType && p.m > 0).length;
    if (!showChart) return reading + '打开「显示图表」看看测量点。';
    return reading + (count === 3 ? '三个点和原点排成一条直线！' : '换个砝码，再记一个点吧。');
  }

  const lesson = { SLUG, STEPS, THEORY, HINTS, feedback };
  if (typeof window !== 'undefined') window.SpringLesson = lesson;
  if (typeof module !== 'undefined' && module.exports) module.exports = lesson;
})();
