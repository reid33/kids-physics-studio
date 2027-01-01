(function () {
  'use strict';

  const SLUG = '06-pendulum';
  const bob = (length, angle, mass = 1) => ({ length, angle, mass });
  const pair = (A, B) => ({ compare: true, A, B });
  const predictions = { heavy: '3 kg 重球更快', light: '1 kg 轻球更快', same: '两个一样快' };
  const next = { type: 'next', id: 'btnNextStep', label: '下一步 →', className: 'next' };
  const STEPS = [
    {
      id: 'predict', shortTitle: '先猜一猜', preset: pair(bob(1, 25), bob(1, 25, 3)), showTrail: false,
      headline: '同时松手，哪个球先摆回来？',
      childPrompt: '选一个猜想，再点「松手」。看谁先回到出发的地方。',
      fallbackPrompt: '说出你的猜想，再点「松手」。看谁先回到出发的地方。',
      predictions,
      actions: [...Object.entries(predictions).map(([value, label]) => ({
        type: 'predict', value, label, data: { predict: value },
        pressed: c => c.prediction === value, disabled: c => c.running || c.started
      })), next],
      goal: '先猜想，再用一次完整来回的计时验证。',
      question: '如果两个小朋友分别坐在这两架秋千上，什么时候算摆完一个来回？',
      principle: '两摆同时从静止释放，摆长和摆角相同。重球受到的切向力更大，但质量也更大，加速度相同，因此两个球同步。',
      misconception: '“从这头到那头就算一次。”到对面只走了半个周期，回到原来那头才算一个周期。'
    },
    {
      id: 'mass', shortTitle: '换重摆球', preset: pair(bob(1, 25), bob(1, 25)), showTrail: false,
      headline: '只换一个摆球，节拍会变吗？',
      childPrompt: '把托盘里的砝码拖到一个球上，再松手。多看几个来回。',
      actions: [next],
      goal: '固定摆长和释放角，只改变质量，比较两个球的周期。',
      question: '记下两个读数。把轻球和重球交换位置，你猜会怎样？',
      principle: '沿圆弧切线的运动方程是 mLθ″ = −mg sin θ。两边同时除以 m，质量便约掉了。',
      misconception: '“质量大一定摆得快。”这里的摆长量到球心，更换摆球不会改变摆长。'
    },
    {
      id: 'angle', shortTitle: '改变摆角', preset: pair(bob(1, 15), bob(1, 30)), showTrail: false,
      headline: '一个拉得高，一个拉得低，谁先回来？',
      childPrompt: '先比 15° 和 30°。再沿圆弧把一个球拉到 45°，松开试试。',
      actions: [next],
      goal: '区分近似等时与完全相等，留意多次摆动积累的差距。',
      question: '拉得高的球要走更远的路。它经过最低点时，速度也一样吗？',
      principle: '拉得更高，下降时重力做功更多，经过最低点时更快。小角度时路程和速率的变化大致抵消。1 m 的摆从 15°、30°、45° 松手，周期约为 2.00、2.02、2.07 秒。',
      misconception: '“不管拉多高都一样快。”小角等时只是近似，摆角越大，周期增大的效果越明显。'
    },
    {
      id: 'length', shortTitle: '改变摆长', preset: pair(bob(1.2, 20), bob(.6, 20)), showTrail: true,
      headline: '长绳和短绳，哪一根摆得更快？',
      childPrompt: '松手看两条弧线。再上下拖黄铜滑钮改摆长，数一数来回次数。',
      actions: [next],
      goal: '保持摆角一致，找出最能改变节拍的因素。',
      question: '把两根绳分别调到 0.4 m 和 1.6 m，从同一摆角松手。长绳是短绳的四倍，它的周期恰好是短绳的两倍吗？',
      principle: '重力场和释放角相同时，周期与摆长的平方根成正比。摆长增加到四倍，周期增加到两倍。',
      misconception: '“绳长两倍，一次就要两倍时间。”两倍摆长对应约 1.41 倍周期。'
    },
    {
      id: 'challenge', shortTitle: '节拍器挑战', preset: { compare: false, A: bob(.6, 20) }, showTrail: false,
      headline: '造一个一次来回刚好 2.0 秒的秒摆！',
      childPrompt: '调摆长，再松手。一次来回用时在 1.95～2.05 秒就成功。',
      actions: [{ type: 'reset', label: '恢复挑战' }],
      goal: '利用实测周期反复调节摆长，把一次完整来回调到 2 秒左右。',
      question: '如果一个来回用 2 秒，从左边摆到右边要用几秒？',
      principle: '秒摆从一端到另一端约用 1 秒，回到原处约用 2 秒。每次只调一格，观察读数与目标的差距。',
      misconception: '“慢放可以延长周期。”慢放只改变观看速度，表上记录的是实验中的时间。'
    }
  ];

  const THEORY = [
    ['摆球为什么走圆弧？', '轻绳长度固定，球心到悬点的距离始终是摆长 L。绳的拉力和重力沿绳的分量共同提供向心力，沿切线的重力分量让摆球加速或减速。'],
    ['小角近似和真实摆角', '取 g = 10 m/s²，地球表面实际约 9.8 m/s²。小角度时 T ≈ 2π√(L/g)。本实验按 θ″ = −(g/L)sin θ 积分，不把 sin θ 直接当成 θ。'],
    ['怎样测周期？', '忽略空气阻力和轴摩擦，动能和重力势能相互转化，总机械能不变。每次回到释放端、角速度再次变号时记一次来回。两摆互不牵动，分别计时。']
  ];

  const HINTS = [
    { id: 'predict', mode: 'pendulum', type: 'glow', label: '选个猜想', from: 'guesses', below: true,
      when: c => c.stepId === 'predict' && !c.started && !c.prediction && !c.collapsed && c.canPredict !== false },
    { id: 'weight', mode: 'pendulum', type: 'drag', label: '拖到球上', from: 'weight', to: 'ballB', glow: 'ballB',
      when: c => c.stepId === 'mass' && c.compare },
    { id: 'massLaunch', mode: 'pendulum', type: 'tap', label: '点松手', from: 'play',
      when: (c, seen) => c.stepId === 'mass' && !c.started && seen('weight') },
    { id: 'angleLaunch', mode: 'pendulum', type: 'tap', label: '点松手', from: 'play',
      when: c => c.stepId === 'angle' && !c.started },
    { id: 'angle', mode: 'pendulum', type: 'glow', label: '调摆角', from: 'angleControls',
      when: c => c.stepId === 'angle' && c.observed },
    { id: 'lengthLaunch', mode: 'pendulum', type: 'tap', label: '点松手', from: 'play',
      when: c => c.stepId === 'length' && !c.started },
    { id: 'length', mode: 'pendulum', type: 'slide', label: '调摆长', from: 'knob', to: 'slideKnob', glow: 'knob',
      when: c => c.stepId === 'length' && c.observed },
    // 单摆挑战只记录是否调节过、是否松过手；光环同时围住减、加两键。
    { id: 'challengeLength', mode: 'pendulum', type: 'glow', label: '调摆长', from: 'lengthControls',
      when: c => c.stepId === 'challenge' && !c.compare },
    { id: 'challengeLaunch', mode: 'pendulum', type: 'tap', label: '点松手', from: 'play',
      when: (c, seen) => c.stepId === 'challenge' && !c.compare && seen('challengeLength') }
  ];

  function feedback(index, sim, prediction) {
    const { A, B } = sim;
    const step = STEPS[index].id;
    if (step === 'challenge') {
      if (B) return '切回「单摆」，用一个摆球完成挑战。';
      const t = A.measuredPeriod;
      if (t == null) return '';
      const result = `实测 ${t.toFixed(3)} 秒。`;
      if (t >= 1.95 && t <= 2.05) return `挑战成功！${result}摆到另一头正好约 1 秒。`;
      return result + (t < 1.95 ? '节拍偏快，试试加长绳子。' : '节拍偏慢，试试缩短绳子。');
    }
    if (!B) return '切回「双摆对比」，同时松手比一比。';
    if (A.measuredPeriod == null || B.measuredPeriod == null) return '';
    if (step !== 'length' && A.length !== B.length) return '两个摆长不同。调成一样长，再来比一比。';
    if (step !== 'angle' && A.angle !== B.angle) return '先把两个摆角调成一样大，再松手比较。';
    if (step === 'predict' || step === 'mass') {
      if (A.mass === B.mass) return '两个球一样重。给一个球换个砝码，再松手试试。';
      const intro = step !== 'predict' || !prediction ? '' : prediction === 'same' ? '猜对啦！' : '再看一眼：';
      return intro + '两个一样快！摆长、摆角相同时，换重球也不改变周期。';
    }
    if (step === 'angle') {
      if (A.angle === B.angle) return '两个摆角一样大。把一个球拉得更高再松开。';
      const delta = Math.abs(A.measuredPeriod - B.measuredPeriod).toFixed(3);
      return `一次相差 ${delta} 秒。小角度时差得很少，摆角越大，周期越长。`;
    }
    if (A.length === B.length) return '两个摆一样长。上下拖动一边的滑钮，再比一比。';
    return `${A.measuredPeriod < B.measuredPeriod ? 'A' : 'B'} 先回来！摆角相同，绳越短，周期越短。`;
  }

  const lesson = { SLUG, STEPS, THEORY, HINTS, feedback };
  if (typeof window !== 'undefined') window.PendulumLesson = lesson;
  if (typeof module !== 'undefined' && module.exports) module.exports = lesson;
})();
