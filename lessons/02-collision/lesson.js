(function () {
  'use strict';

  const SLUG = '02-collision';
  const equal = { m1: 1, v1: 4, m2: 1, v2: 0, e: 1 };
  const light = { ...equal, m2: 2 };
  const heavy = { ...equal, m1: 3 };
  const predictions = { stop: '蓝球会停住', together: '一起走', bounce: '反弹' };
  const choices = [{ label: '轻撞重', preset: light }, { label: '重撞轻', preset: heavy }];
  const next = { type: 'next', id: 'btnNextStep', label: '下一步 →', className: 'next' };
  const STEPS = [
    {
      id: 'predict', shortTitle: '先猜一猜', preset: equal, timeScale: .5,
      headline: '咔哒！两个一样重的球撞上，蓝球会怎样？',
      childPrompt: '橙球在等蓝球。先选一个猜想，再按「发射」看看吧！',
      fallbackPrompt: '先猜猜蓝球会怎么走，再按「发射」看看吧！',
      predictions,
      actions: [...Object.entries(predictions).map(([value, label]) => ({
        type: 'predict', label, value, data: { predict: value }, when: c => !c.free,
        pressed: c => c.prediction === value, disabled: c => c.running || c.started
      })), next],
      goal: '先说出猜想，再用慢放看清碰撞前后，分清“哪颗球在动”和“哪颗球一直在那儿”。',
      question: '用手指盯住蓝球。咔哒一声后，谁接过了它原来的速度？',
      principle: '两个等质量小球正碰，若完全弹性，速度恰好交换。橙球原来静止，所以蓝球停住，橙球以 4 m/s 离开。总动能前后都是 8 J。',
      misconception: '“蓝球把力交给了橙球。”力只在接触过程中成对出现，分开后，橙球靠惯性继续前进。'
    },
    {
      id: 'mass', shortTitle: '轻重对撞', preset: light, showVelocity: true,
      headline: '小球碰到大球，会掉头吗？',
      childPrompt: '试完「轻撞重」，再试「重撞轻」。留意绿色箭头指向哪边。',
      fallbackPrompt: '拖砝码给小球换个重量，再按「发射」看看绿色箭头指向哪边。',
      choices,
      actions: [...choices.map(choice => ({ ...choice, type: 'reset', pressed: c => matches(c.initial, choice.preset) })), next],
      goal: '只改质量组合，比较碰后方向和快慢。把向右说成正，向左说成负。',
      question: '刚才谁弹回来了？换成 3 kg 的蓝球，橙球会比出发的蓝球还快吗？',
      principle: '橙球静止时，蓝球的末速度是初速度的 (m₁−m₂)/(m₁+m₂) 倍。轻撞重为 −4/3、8/3 m/s；重撞轻为 2、6 m/s。两次碰撞各自守恒，但两组初始总动量不同。',
      misconception: '“重球推得更用力。”相互作用力大小相等、方向相反，作用时间相同；小球质量小，同样大小的冲量使它的速度改变更多。'
    },
    {
      id: 'stick', shortTitle: '粘在一起', preset: { ...equal, e: 0 }, showVelocity: true,
      headline: '给小球贴上软泥，这回它们能一起走吗？',
      childPrompt: '两颗球粘成一对，一共 2 kg。猜猜它们每秒能走几米？',
      actions: [next],
      goal: '对比第一步，发现质量翻倍、速度减半，质量和速度的乘积没变。',
      question: '把两个球当作一个大球。如果动量还是 4，这个 2 kg 的大球要跑多快？',
      principle: '完全非弹性碰撞 e = 0，两球不再相互分开。共同速度为总动量除以总质量。动能从 8 J 降到 4 J，减少的 4 J 转为形变、内能和声等。',
      misconception: '“变慢了，动量一定少了。”把两个球都算进去：1 × 4 = (1 + 1) × 2。动量守恒不要求动能也守恒。'
    },
    {
      id: 'momentum', shortTitle: '动量守恒', preset: light, showMomentum: true, showChart: true,
      headline: '换砝码、换碰法，金线会拐弯吗？',
      headlineWithoutChart: '换砝码、换碰法，总动量会变吗？',
      childPrompt: '质量乘速度叫动量。把两个球的动量加起来，看看撞前和撞后！',
      actions: [{ type: 'reset', label: '试试迎面粘合', className: 'experiment',
        preset: { m1: 2, m2: 2, v1: 3, v2: -3, e: 0 } }, next],
      goal: '从两条色带和 p–t 图像读出总动量守恒。先让蓝球反弹，再试两球等速迎面粘合。',
      question: '蓝球向左走，为什么要减掉一段？两个球都在动，总动量也可能是零吗？',
      principle: '向右为正。负动量在条上反向抵消。设两球各 2 kg，以 +3 和 −3 m/s 迎面碰撞，p总 = 6 − 6 = 0；若粘合，两球都停下。金线只描述从出发到初触挡板这段无水平外力的运动。',
      misconception: '“两球的速度加起来不变。”有方向的是速度，守恒的是带质量权重的动量和，并非一般的速度和。'
    },
    {
      id: 'challenge', shortTitle: '牛顿摆与挑战', preset: light, showVelocity: true,
      headline: '挑战：让 2 kg 的橙球刚好跑到 4.00 m/s！',
      childPrompt: '橙球先停着。拉动调速发射器，只改 1 kg 蓝球的出发速度，试试弹性碰撞！',
      actions: [{ type: 'reset', label: '恢复挑战', preset: light },
        { type: 'cradle', value: true, label: '玩牛顿摆 →', className: 'experiment' }],
      goal: '利用测量结果反推初始条件，再把双球的速度交换推广到五球接力。',
      question: '蓝球每快 3 m/s，橙球就快 2 m/s。要让橙球跑到 4 m/s，蓝球该多快？',
      principle: '这里的弹簧是调速发射器，直接设定初速，不模拟弹性势能。橙球起初静止，e = 1，于是 v₂′ = 2m₁v₁/(m₁+m₂) = ⅔v₁。令 v₂′ = 4，得 v₁ = 6 m/s，此时蓝球以 −2 m/s 反弹。',
      misconception: '“只要橙球最后是 4 就行。”请保留题目中的质量、弹性和橙球初速，体会控制变量。'
    }
  ];

  const CRADLE = {
    shortTitle: '牛顿摆', headline: '拉起几颗，另一边就荡出几颗？',
    childPrompt: '向左拉第 1、2 或 3 颗钢球，再松手。试试数一数！',
    actions: [{ type: 'cradle', value: false, label: '回到双球实验', className: 'experiment' }],
    goal: '观察最低点相同质量钢球间的速度接力。再比较两颗普通速度和一颗双倍速度。',
    question: '如果只弹出一颗，速度得变成几倍？它要用的动能又从哪里来？',
    principle: '理想化为等长、等质量、无摩擦的单摆。在最低点沿水平方向依次解相邻球的完全弹性正碰。离开最低点后有重力和悬线拉力，球群的水平动量并非整段摆动都守恒。',
    misconception: '“中间球没动，就没有传力。”短暂的相互挤压把冲量传递了过去。真实钢球还会有微小振动和能量损失。'
  };

  const THEORY = [
    ['从相互作用到动量守恒', '把两球当作一个系统。碰撞时两球受到的内力等大反向，对时间积分得 Δp₁ = −Δp₂。忽略水平外冲量，p总 = m₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′。'],
    ['怎样算出两球的速度？', '恢复系数 e 是分离速率与接近速率之比。令 u = e(v₁ − v₂) = v₂′ − v₁′，代入动量方程消元，得 v₁′ = (p总 − m₂u)/(m₁ + m₂)，v₂′ = (p总 + m₁u)/(m₁ + m₂)。e = 1 时动能也守恒；e = 0 时两球共速。'],
    ['牛顿摆：为什么不能两颗换一颗？', '两颗质量 m、速度 v 的球带来 2mv 的动量和 mv² 的动能。若只弹出一颗速度 2v 的球，动量虽对，动能却要 ½m(2v)² = 2mv²，凭空多了一倍。等质量钢球依次交换速度，两颗进、两颗出正好兼顾两种守恒。']
  ];

  function matches(initial, preset) {
    return Object.keys(preset).every(key => initial[key] === preset[key]);
  }

  function challengeIssue({ m1, m2, v2, e }) {
    const issues = [];
    if (m1 !== 1) issues.push('蓝球要用 1 kg 哦');
    if (m2 !== 2) issues.push('橙球要用 2 kg 哦');
    if (v2 !== 0) issues.push('橙球要先停着 0 m/s 哦');
    if (e !== 1) issues.push('要选弹性碰撞哦');
    return issues.join('，');
  }

  const challenge = c => c.stepId === 'challenge' && !challengeIssue(c.initial);
  const HINTS = [
    { id: 'predict', mode: 'collision', type: 'glow', label: '选个猜想', from: 'guesses', below: true,
      when: c => c.stepId === 'predict' && !c.started && !c.prediction && !c.free && !c.collapsed && c.canPredict !== false },
    { id: 'launch', mode: 'collision', type: 'tap', label: '点发射', from: 'play',
      when: c => c.stepId === 'predict' && !c.started && !!c.prediction },
    { id: 'weight', mode: 'collision', type: 'drag', label: '拖到球上', from: 'weight3', to: 'orange', glow: 'orange',
      when: c => !c.selectedMass && c.initial?.m2 !== 3 && (c.stepId === 'mass' || (c.stepId === 'predict' && c.observed)) },
    // 两个方向只代表一次调速手势，共用完成记录。仅在滑柄拉满时换向。
    { id: 'speed', mode: 'collision', type: 'slide', label: '向左拉', from: 'handle', to: 'pullLeft',
      when: c => challenge(c) && c.initial.v1 < 8 },
    { id: 'speed', mode: 'collision', type: 'slide', label: '向右推', from: 'handle', to: 'pullRight',
      when: c => challenge(c) && c.initial.v1 === 8 },
    { id: 'challengeLaunch', mode: 'collision', type: 'tap', label: '点发射', from: 'play',
      when: (c, seen) => challenge(c) && !c.started && seen('speed') },
    { id: 'swing', mode: 'cradle', type: 'arc', label: '拉起松手', from: 'bob1', to: 'lifted',
      when: c => !c.count },
    { id: 'pair', mode: 'cradle', type: 'tap', label: '拉2颗', from: 'bob2',
      when: (c, seen) => c.transfers > 0 || (!c.count && seen('swing')) }
  ];

  function cradleFeedback({ count, transferCount }) {
    if (!transferCount) return '';
    return ['', '拉起 1 颗，另一边也荡起 1 颗！试试拉 2 颗吧。',
      '拉起 2 颗，另一边也荡起 2 颗！它们一起接过了速度。',
      '拉起 3 颗，另一边也荡起 3 颗！中间那颗也跟着跑起来啦。'][count];
  }

  function cradleReading(count) {
    const amount = count ? ` ${count} 颗` : '几颗';
    return `拉起${amount} → 另一边荡起${amount} · 撞击传递动量`;
  }

  function feedback(index, sim, prediction, showChart = STEPS[index].showChart, hasActions = true) {
    const { initial, collision, finished } = sim;
    const step = STEPS[index];
    if (step.id === 'challenge') {
      const issue = challengeIssue(initial);
      if (issue) return `${issue}。` + (hasActions ? '点「恢复挑战」再试试！' : '点上方当前步骤重新开始。');
      if (finished && !collision) return '蓝球还没出发呢！先把蓝球的出发速度调大一点再试试。';
    }
    if (!collision) return finished ? '这次没碰上。让蓝球快一点，或让橙球朝左走试试！' : '';
    const { v1, v2, totalMomentum } = collision.after;
    if (step.id === 'challenge') {
      if (v2 === 4) return '挑战成功！蓝球用 6 m/s 出发，橙球刚好 4.00 m/s。再玩玩牛顿摆吧！';
      return `橙球跑到了 ${v2.toFixed(2)} m/s。把蓝球的出发速度调${v2 < 4 ? '大' : '小'}一点再试试！`;
    }
    if (step.id === 'predict' && matches(initial, equal)) {
      const intro = !prediction ? '看！' : prediction === 'stop' ? '猜对啦！' : '再慢放看一眼：';
      return intro + '蓝球停住了，橙球接过了 4 m/s 的速度，就像定身传功！';
    }
    if (step.id === 'momentum') return (showChart ? '看，金线平平的！' : '撞前撞后总动量一样大！') + `都是 ${totalMomentum.toFixed(2)} kg·m/s。`;
    if (matches(initial, STEPS[2].preset)) return '原来是 1 个球跑，现在 2 个球粘在一起跑（一共 2 kg），速度刚好变成一半！1 × 4 = 2 × 2！';
    if (sim.stuck) return v1 === 0 ? '两边的动量刚好抵消，粘在一起停住啦！' : `粘住啦！两球一起以 ${v1.toFixed(2)} m/s 滑行。`;
    let blue = v1 === 0 ? '蓝球停住啦' : '蓝球还在向右走';
    if (v1 < 0) {
      if (initial.v1 > 0) blue = '蓝球反弹啦';
      else if (initial.v1 === 0) blue = '静止的蓝球被撞向左滑出啦';
      else blue = '蓝球还在向左走';
    }
    return `${blue}！撞后蓝球 ${v1.toFixed(2)} m/s，橙球 ${v2.toFixed(2)} m/s。`;
  }

  const lesson = { SLUG, STEPS, CRADLE, THEORY, HINTS, feedback, cradleFeedback, cradleReading, matches };
  if (typeof window !== 'undefined') window.CollisionLesson = lesson;
  if (typeof module !== 'undefined' && module.exports) module.exports = lesson;
})();
