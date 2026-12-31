(function () {
  'use strict';

  const SLUG = '04-friction';
  const low = { surface: 'wood', angle: 15, m: 1 };
  const middle = { ...low, angle: 25 };
  const challenge = { ...low, angle: 30 };
  const predictions = { slid: '马上滑下去', stuck: '稳稳停在坡上', uniform: '慢慢匀速滑下' };
  const next = { type: 'next', id: 'btnNextStep', label: '下一步 →', className: 'next' };
  const STEPS = [
    {
      id: 'predict', shortTitle: '先猜一猜', preset: low, showForces: false, showVelocity: false, timeScale: 1,
      headline: '一松手，木块会怎么动？',
      childPrompt: '选一个猜想，再按「松手」。盯住木块和坡上的刻度线。',
      fallbackPrompt: '说说你的猜想，再按「松手」观察木块。',
      predictions,
      actions: [...Object.entries(predictions).map(([value, label]) => ({
        type: 'predict', value, label, data: { predict: value },
        pressed: c => c.prediction === value, disabled: c => c.running || c.started
      })), next],
      goal: '先猜再验证，留意松手后木块相对刻度线的位置。',
      question: '没有手扶着，木块也可能在斜坡上停住吗？是什么在帮忙？',
      principle: '在 15° 胡桃木面上，1 kg 木块的下滑分力约 2.59 N，小于最大静摩擦力 3.38 N。静摩擦力恰好与下滑分力平衡。',
      misconception: '“只有滑动才有摩擦力。”两面接触又有相对滑动的趋势，就可能有静摩擦力。'
    },
    {
      id: 'angle', shortTitle: '抬高斜坡', preset: low, showForces: false, showVelocity: true, timeScale: 1,
      headline: '把斜坡抬高一点，会有什么不同？',
      childPrompt: '上下拖黄铜旋钮，每调一次就松手。能滑动后，再比比到坡底的速度。',
      actions: [next],
      goal: '只改变倾角，找到由静止变为滑动的分界，再比较坡底速率。',
      question: '把刚能滑动的斜坡调低一格，重新松手，还能滑吗？',
      principle: '坡越陡，重力沿坡的分力越大，垂直压向坡面的分力越小，最大静摩擦力也就越小。超过上限才会起滑。',
      misconception: '“坡越陡，地球拉得越用力。”重力没变，改变的是沿坡和垂直坡面的两个分量。'
    },
    {
      id: 'surface', shortTitle: '换种坡面', preset: middle, showForces: false, showVelocity: true, timeScale: 1,
      headline: '一样陡的坡，哪种坡面滑得快？',
      childPrompt: '保持倾角，轮流换三种坡面试试。再选同一种坡面，换个砝码比一比。',
      actions: [next],
      goal: '先只换坡面，再只换质量，比较能否起滑和滑到底用的时间。',
      question: '给木块加重时，往下拉的力变大了。木块压着坡面的力呢？',
      principle: '在 25° 时，铝面和木面能起滑，砂纸面上仍静止。质量变大时下滑分力和摩擦力同比例增大，加速度 a = g(sin θ − μₖ cos θ) 与质量无关。',
      misconception: '“重的总是滑得快。”在本模型中，换砝码不改变摩擦系数，同坡同面从静止松手，轻重木块同时到达。'
    },
    {
      id: 'forces', shortTitle: '看清受力', preset: middle, showForces: true, showVelocity: true, timeScale: .5,
      headline: '两个箭头，哪一个更长？',
      childPrompt: '慢放看蓝色下滑分力和橙色摩擦力。换到砂纸面，再比一次。',
      actions: [next],
      goal: '沿斜坡比较两个反向力的大小，联系合力与速度的变化。',
      question: '两个箭头一样长时，从静止松手，速度会变吗？',
      principle: '箭头只画沿坡方向的两个力，长度按牛顿数成比例。重力垂直坡面的分量与支持力平衡。下滑分力减去摩擦力就是沿坡合力。',
      misconception: '“有摩擦力就会越滑越慢。”下滑分力比摩擦力大时，木块仍会加速。'
    },
    {
      id: 'challenge', shortTitle: '停坡挑战', preset: challenge, showForces: true, showVelocity: true, timeScale: 1,
      headline: '挑战：能滑到坡底的最小倾角是多少？',
      childPrompt: '用胡桃木面，每次松手都从静止开始。找到能滑到底、再小 1° 就停住的倾角。',
      actions: [{ type: 'reset', label: '恢复挑战', preset: challenge }],
      goal: '用相邻的两个整度角验证起滑边界。',
      question: '只看到一次滑到底，就能说明这已经是最小的倾角了吗？',
      principle: '起滑需要 mg sin θ > μₛmg cos θ，即 tan θ > μₛ。胡桃木面 μₛ = 0.35，19° 仍能静止，20° 首次起滑。',
      misconception: '“推一下能滑，就说明松手也能滑。”滑动摩擦力小于最大静摩擦力，本实验每次都从静止释放。'
    }
  ];

  const THEORY = [
    ['斜坡上的重力', '取 g = 10 m/s²，地球表面实际约 9.8 m/s²。重力为 mg，下滑分力为 mg sin θ，坡面的支持力 N = mg cos θ。力的单位是牛顿（N）。'],
    ['静摩擦和滑动摩擦', '静摩擦力随需要增大，最大为 μₛN；一旦滑动，摩擦力为 μₖN。本实验设定的 μₛ / μₖ：铝面 0.15 / 0.10，木面 0.35 / 0.28，砂纸 0.60 / 0.50。实际数值与两种接触材料和表面状况都有关。'],
    ['怎样读表？', '木块从静止滑行 2 m，忽略空气阻力。匀加速时 s = ½at²，v = at。到坡底时定格在碰到挡块前的一瞬；若没有起滑，观察 0.8 秒后停表。慢放只改变观看速度。']
  ];

  const HINTS = [
    { id: 'predict', mode: 'friction', type: 'glow', label: '选个猜想', from: 'guesses', below: true,
      when: c => c.stepId === 'predict' && !c.started && !c.prediction && !c.collapsed && c.canPredict !== false },
    { id: 'launch', mode: 'friction', type: 'tap', label: '点松手', from: 'play',
      when: c => c.stepId === 'predict' && !c.started && !!c.prediction },
    { id: 'angle', mode: 'friction', type: 'slide', label: '调倾角', from: 'knob', to: 'slideKnob', glow: 'knob',
      when: c => c.stepId === 'angle' },
    { id: 'surface', mode: 'friction', type: 'glow', label: '换坡面', from: 'surfaces',
      when: c => c.stepId === 'surface' },
    { id: 'weight', mode: 'friction', type: 'drag', label: '拖到块上', from: 'weight3', to: 'block',
      when: c => c.stepId === 'surface' && c.initial?.m !== 3 },
    { id: 'forcesLaunch', mode: 'friction', type: 'tap', label: '点松手', from: 'play',
      when: c => c.stepId === 'forces' && !c.started },
    // 挑战只看动作进度，光环同时包围加、减两键。
    { id: 'challengeAngle', mode: 'friction', type: 'glow', label: '调倾角', from: 'angleControls',
      when: c => c.stepId === 'challenge' },
    { id: 'challengeLaunch', mode: 'friction', type: 'tap', label: '点松手', from: 'play',
      when: (c, seen) => c.stepId === 'challenge' && seen('challengeAngle') }
  ];

  function feedback(index, sim, prediction, showForces = STEPS[index].showForces, showVelocity = STEPS[index].showVelocity) {
    const { initial: { angle, surface, m }, outcome, v } = sim;
    const step = STEPS[index].id;
    if (step === 'challenge' && surface !== 'wood') return '挑战要用胡桃木面，换回来再试试！';
    if (!outcome) return '';
    const stuck = outcome === 'stuck';
    const result = stuck ? '木块稳稳停在坡上。' : '木块越滑越快，到了坡底！';
    if (step === 'predict') {
      const intro = !prediction ? '看！' : prediction === outcome ? '猜对啦！' : '再看一眼：';
      return intro + result + (stuck ? '静摩擦力帮它站稳了。' : '速度一直在变。');
    }
    if (step === 'challenge') {
      if (stuck) return `${angle}° 时木块停住了。把斜坡抬高一点再松手。`;
      if (angle === 20) return '挑战成功！20° 刚好能滑到底，再小 1°，木块就停住了。';
      return `${angle}° 能滑到底！再调低一点，看看是不是还能滑？`;
    }
    if (step === 'forces') {
      if (!showForces) return result + '打开「显示受力」，比比两个箭头。';
      return stuck ? '两个箭头一样长，静摩擦力刚好抵住下滑分力。' : '蓝箭头更长！下滑分力比摩擦力大，木块越滑越快。';
    }
    const speed = showVelocity && !stuck ? `坡底速度 ${v.toFixed(2)} m/s。` : result;
    if (step === 'surface') {
      const compare = m === 1 ? '保持坡面和倾角，换个砝码，比比结果。' : '同一坡面、同一倾角，换砝码不改变滑行速度。';
      return `${m} kg：${speed}${compare}`;
    }
    return `${angle}°：${speed}` + (stuck ? '再抬高一点试试。' : '试试相邻的倾角，有什么变化？');
  }

  const lesson = { SLUG, STEPS, THEORY, HINTS, feedback };
  if (typeof window !== 'undefined') window.FrictionLesson = lesson;
  if (typeof module !== 'undefined' && module.exports) module.exports = lesson;
})();
