(function () {
  'use strict';

  const SLUG = '03-energy';
  const low = { h0: 2.4, hHill: 3, m: 1, mu: 0 };
  const high = { h0: 3, hHill: 2.4, m: 1, mu: 0 };
  const felt = { ...high, mu: .1 };
  const challenge = { ...felt, h0: 2.8 };
  const predictions = { cleared: '能冲过山丘', equal: '刚好到山顶', short: '爬不到会滑回' };
  const next = { type: 'next', id: 'btnNextStep', label: '下一步 →', className: 'next' };
  const STEPS = [
    {
      id: 'predict', shortTitle: '先猜一猜', preset: low, showEnergy: false, showVelocity: false, timeScale: 1,
      headline: '松开小车，它能翻过前面的山丘吗？',
      childPrompt: '先选一个猜想，再按「出发」，盯住小车爬坡的那一刻。',
      fallbackPrompt: '先说说你的猜想，再按「出发」看看。',
      predictions,
      actions: [...Object.entries(predictions).map(([value, label]) => ({
        type: 'predict', label, value, data: { predict: value },
        pressed: c => c.prediction === value, disabled: c => c.running || c.started
      })), next],
      goal: '先提出一个能用实验检验的猜想，再比较小车出发和掉头的高度。',
      question: '如果给掉头的位置贴一颗星，它会在起点虚线的上面、下面，还是线上？',
      principle: '从静止释放，光滑轨道不耗散机械能。小车从 2.4 m 滑下，爬回 2.4 m 时速率降到零；此处仍有坡度，所以会倒滑。',
      misconception: '“下坡够快就能越爬越高。”这份速度来自刚才下降的高度，上坡时又会换回高度。'
    },
    {
      id: 'height', shortTitle: '改变高度', preset: low, showEnergy: false, showVelocity: true, timeScale: 1,
      headline: '起点和山顶一样高，又会怎样？',
      childPrompt: '沿左坡拖小车，或上下拖黄铜旋钮。再换个砝码，比比速度。',
      actions: [{ type: 'reset', label: '试试等高', preset: { ...low, hHill: 2.4 } }, next],
      goal: '分别改变起点、山顶和质量，每次只改一样，观察过顶需要的条件。',
      question: '从同一位置出发，1 kg 和 3 kg 的车，谁在谷底更快？',
      principle: '光滑轨道上 v² = 2g(h₀ − h)，质量约去。等高时理想小车无限接近山顶，速度趋近于零。画面在距离山顶不足 0.1 mm 时定格。',
      misconception: '“重车更有劲，一定冲得更高。”重车的初始能量多，爬高同样距离所需的能量也按相同比例增多。'
    },
    {
      id: 'convert', shortTitle: '能量转换', preset: high, showEnergy: true, showVelocity: true, timeScale: .5,
      headline: '下坡时，蓝色的势能去哪儿了？',
      childPrompt: '慢放到谷底，按暂停。看看橙色的动能，再继续上坡。',
      actions: [next],
      goal: '把高度、快慢与能量柱联系起来，理解机械能是重力势能与动能之和。',
      question: '出发时有 30 J。到了 2.4 m 高的山顶，哪两种能量合起来还是 30 J？',
      principle: '1 kg 小车从 3 m 出发，谷底动能为 30 J，速率约 7.75 m/s。山顶势能 24 J，动能还剩 6 J，速率约 3.46 m/s。',
      misconception: '“势能用完就没有能量了。”在谷底，以轨道最低点为零的势能恰好为零，此时动能最大。'
    },
    {
      id: 'friction', shortTitle: '轨道摩擦', preset: felt, showEnergy: true, showVelocity: true, timeScale: 1,
      headline: '铺上毛毡，小车还能冲过去吗？',
      childPrompt: '先在毛毡上跑一次，再拨到光滑。比比金色的热能柱。',
      actions: [next],
      goal: '保持起点和山丘不变，找出两次爬升高度不同的原因。',
      question: '用手搓一搓手心，会有什么感觉？轨道上也会发生类似的事吗？',
      principle: '摩擦力做负功，机械能减少，车与轨道的内能增加。这里把增加的内能统称为热能，数值等于初始能量减去当前机械能。',
      misconception: '“摩擦把能量吃掉了。”把车、轨道和地球都算进来，总能量并没有减少。'
    },
    {
      id: 'challenge', shortTitle: '过山车挑战', preset: challenge, showEnergy: true, showVelocity: true, timeScale: 1,
      headline: '挑战：带着毛毡冲过山丘！',
      childPrompt: '保留毛毡，山丘至少 2.4 m。试着调高起点，能到终点吗？',
      actions: [{ type: 'reset', label: '恢复挑战', preset: challenge }],
      goal: '在有摩擦的情况下，尝试用尽量低的起点越过指定高度的山丘。',
      question: '刚才最高爬到了哪儿？如果这次成功了，把起点降一格还能成功吗？',
      principle: '到达山顶还需要正的动能。重力势能的减少量既要补足沿途的摩擦损耗，还要留出过顶的动能。',
      misconception: '“起点只要高一点点就够了。”毛毡一路都在使机械能转化为热能，损耗还与速度和路径有关。'
    }
  ];

  const THEORY = [
    ['能量柱怎样读？', '高度从谷底起算。重力势能 Eₚ = mgh，动能 Eₖ = ½mv²，单位是焦耳（J）。为了方便口算，取 g = 10 m/s²，地球表面实际约 9.8 m/s²。虚线标出起点高度，也是从静止出发、不额外供能时能爬到的高度上限。'],
    ['毛毡和导轨', '小车受导轨约束，忽略轮子转动和空气阻力。光滑时 μ = 0，毛毡取 μ = 0.10。毛毡压力随坡角和曲率变化，最多承受两倍车重，超出部分由导轨承担。速率降到零且沿坡重力不足以克服静摩擦时，小车停住。'],
    ['实验为什么停表？', '冲过山丘时，读数定格在刚接触终点缓冲器的瞬间，不计随后止挡吸收的能量。光滑轨道上倒滑的车会来回运动，演示在第一次回到起点时停表。']
  ];

  const HINTS = [
    { id: 'predict', mode: 'energy', type: 'glow', label: '选个猜想', from: 'guesses', below: true,
      when: c => c.stepId === 'predict' && !c.started && !c.prediction && !c.collapsed && c.canPredict !== false },
    { id: 'launch', mode: 'energy', type: 'tap', label: '点出发', from: 'play',
      when: c => c.stepId === 'predict' && !c.started && !!c.prediction },
    { id: 'start', mode: 'energy', type: 'slide', label: '拖小车', from: 'cart', to: 'alongSlope', glow: 'cart',
      when: c => c.stepId === 'height' && !c.started },
    { id: 'hill', mode: 'energy', type: 'slide', label: '调山丘', from: 'knob', to: 'slideKnob', glow: 'knob',
      when: c => c.stepId === 'height' },
    { id: 'weight', mode: 'energy', type: 'drag', label: '拖到车上', from: 'weight3', to: 'cart',
      when: c => c.stepId === 'height' && c.initial?.m !== 3 },
    { id: 'convertLaunch', mode: 'energy', type: 'tap', label: '点出发', from: 'play',
      when: c => c.stepId === 'convert' && !c.started },
    { id: 'friction', mode: 'energy', type: 'tap', label: '拨一拨', from: 'lever',
      when: c => c.stepId === 'friction' && c.observed },
    // 只记录调过和出发过。光环始终框住一整组加减按钮，不给出方向、数值或目标位置。
    { id: 'challengeHeight', mode: 'energy', type: 'glow', label: '调起点', from: 'startControls',
      when: c => c.stepId === 'challenge' },
    { id: 'challengeLaunch', mode: 'energy', type: 'tap', label: '点出发', from: 'play',
      when: (c, seen) => c.stepId === 'challenge' && seen('challengeHeight') }
  ];

  function feedback(index, sim, prediction, showEnergy = STEPS[index].showEnergy) {
    const { initial, outcome, peakHeight, energy } = sim;
    const { h0, hHill, mu } = initial;
    const step = STEPS[index].id;
    if (step === 'challenge') {
      if (!mu || hHill < 2.4) return '挑战要保留毛毡，山丘至少 2.4 m。摆好再试试！';
      if (outcome === 'cleared') return `挑战成功！从 ${h0.toFixed(1)} m 出发，小车越过了 ${hHill.toFixed(1)} m 高的山丘！`;
      if (outcome) return `这次爬到 ${peakHeight.toFixed(2)} m。再试试别的起点吧！`;
    }
    if (!outcome) return '';
    const result = outcome === 'cleared' ? '冲过山丘啦！' : outcome === 'equal' ? '刚到山顶，没速度再往前了！'
      : `爬到 ${peakHeight.toFixed(2)} m，没能翻过去。`;
    if (step === 'predict') {
      const intro = !prediction ? '看！' : prediction === outcome ? '猜对啦！' : '再看一眼：';
      return intro + result + (outcome === 'short' && !mu ? '小车沿原路滑回来了。' : '');
    }
    if (mu) return result + (showEnergy ? '金色柱里装着摩擦产生的热能。' : '摩擦把一部分能量变成了热。');
    if (step === 'height') return result + '在光滑轨道上，换个砝码试试，能爬得更高吗？';
    if (step === 'convert') return result + `势能和动能加起来，一直是 ${energy.E0} J！`;
    return result + '光滑轨道上没有摩擦，热能一直是零。';
  }

  const lesson = { SLUG, STEPS, THEORY, HINTS, feedback };
  if (typeof window !== 'undefined') window.EnergyLesson = lesson;
  if (typeof module !== 'undefined' && module.exports) module.exports = lesson;
})();
