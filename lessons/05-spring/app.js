(function () {
  'use strict';

  const K = window.SpringKernel;
  const lesson = window.SpringLesson;
  const $ = id => document.getElementById(id);
  const all = selector => document.querySelectorAll(selector);
  const show = (id, on) => $(id).toggleAttribute('hidden', !on);
  const pressed = (node, on) => node.setAttribute('aria-pressed', String(on));
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const ui = {
    stepIndex: 0, prediction: null, answer: null, running: false, timeScale: 1,
    showForces: false, showChart: false, hintsEnabled: true, collapsed: false
  };
  const step = () => lesson.STEPS[ui.stepIndex];
  const challenge = () => step().id === 'challenge';
  const bounce = () => step().id === 'bounce';
  let sim = K.createSimulation(step().preset);
  let drag = null, shell, hints, fallbackTimer, defaultSlowMotion;
  const playback = window.LabPlayback?.create?.({ advance, getScale: () => ui.timeScale, onHidden });

  const axis = 276, zeroY = 164, unitsPerCm = 8, rulerMaxCm = 30;
  const chartX = cm => 41 + cm * 11;
  const chartY = force => 198 - force * 5.5;
  const colors = { soft: '#3F84AB', stiff: '#D5694B' };

  function massArt(m) {
    if (!m) return '';
    if (m === K.mysteryMass) return `
      <rect x="-35" y="-57" width="70" height="56" rx="5" fill="url(#walnutTop)" stroke="#704124" stroke-width="2"/>
      <path d="M0 -57V-1M-35 -32H35" stroke="#ffe0a5" stroke-width="8"/>
      <rect x="-25" y="-40" width="50" height="26" rx="6" fill="#fffbeb"/><text y="-21" fill="#704125">? kg</text>`;
    return `<use href="#brassMass"/><text class="mass-label" y="-15">${m} kg</text>`;
  }

  function buildInstruments() {
    $('trayWeights').innerHTML = [1, 2, 3].map((m, i) => `
      <g class="weight" data-weight-mass="${m}" transform="translate(${60 + i * 96} 86)" role="button" aria-label="挂上 ${m} kg 砝码" tabindex="0">
        <ellipse cy="-3" rx="48" ry="11" fill="url(#shadow)"/>
        <rect class="target-ring" x="-43" y="-72" width="86" height="81" rx="18"/>
        <g transform="scale(${.9 + i * .1})">${massArt(m)}</g>
        <rect x="-47" y="-80" width="94" height="98" fill="transparent"/>
      </g>`).join('');
    $('rulerTicks').innerHTML = repeat(rulerMaxCm + 1, cm => {
      const y = zeroY + cm * unitsPerCm;
      const major = cm % 5 === 0;
      return `<path d="M${major ? 161 : 177} ${y}H193" stroke="#484f4d" stroke-width="${major ? 2 : 1.3}"/>` +
        (major ? `<text x="141" y="${y + 6}">${cm}</text>` : '');
    });
    $('chartGrid').innerHTML = repeat(7, i => {
      const x = chartX(i * 4), y = chartY(i * 5);
      return `<path d="M41 ${y}H305M${x} 33V198"/><text x="22" y="${y + 5}">${i * 5}</text>` +
        `<text x="${x}" y="216">${i * 4}</text>`;
    });
    const choices = lesson.STEPS.find(s => s.id === 'challenge').choices;
    for (const value of choices) {
      const b = document.createElement('button');
      b.textContent = `${value} kg`;
      b.dataset.answer = value;
      b.onclick = () => {
        if (!challenge() || !sim.settled || drag) return;
        ui.answer = value;
        hints?.complete('challengeChoice');
        window.LabAudio?.play?.('tap');
        drawFeedback();
      };
      $('massChoices').appendChild(b);
    }
  }

  function drawChart() {
    if (!ui.showChart) return;
    let lines = '', points = '';
    const readings = sim.measurements.filter(p => p.m && (!challenge() || sim.settled));
    for (const [type, color] of Object.entries(colors)) {
      const data = readings.filter(p => p.springType === type).sort((a, b) => a.m - b.m);
      // 测量时只连接实测点；比较和称重另提供完整标定线，不伪造实测点。
      const calibrated = step().id === 'stiffness' || ((challenge() || bounce()) && type === sim.initial.springType);
      const line = calibrated ? [{ extensionCm: 3000 / K.SPRINGS[type], force: 30 }] : data;
      if (line.length) {
        const path = line.map(p => `L${chartX(p.extensionCm)} ${chartY(p.force)}`).join('');
        lines += `<path d="M41 198${path}" stroke="${color}"/>`;
      }
      for (const p of data) {
        const x = chartX(p.extensionCm), y = chartY(p.force);
        if (challenge()) points += `<path d="M${x} 198V${y}H41"/>`;
        points += `<circle cx="${x}" cy="${y}" r="6" fill="${color}"/>`;
      }
    }
    $('chartLines').innerHTML = lines;
    $('chartPoints').innerHTML = points;
    $('chart').setAttribute('aria-label', '拉力与伸长量。' + readings.map(p =>
      `${p.springType === 'soft' ? '软' : '硬'}弹簧 ${p.extensionCm} cm，${p.force} N`).join('；'));
  }

  function drawSpring(y) {
    // 每圈分前后两段，线径保持不变，只有螺距随伸长量变化。
    const count = sim.initial.springType === 'soft' ? 10 : 8;
    const pitch = (y - 82) / count;
    let back = `M276 57V62Q244 64 244 69`, front = '';
    for (let i = 0; i < count; i++) {
      const top = 69 + i * pitch;
      front += `M244 ${top}c0 5 64 ${pitch * .65 - 5} 64 ${pitch * .65}`;
      back += `M308 ${top + pitch * .65}c0 5 -64 ${pitch * .35 - 5} -64 ${pitch * .35}`;
    }
    $('coilBack').setAttribute('d', back);
    $('turns').setAttribute('d', front + `M244 ${y - 13}Q244 ${y - 7} 276 ${y - 6}V${y}`);
  }

  function forceArrow(force) {
    const length = force * 1.8;
    if (!length) return '';
    const head = Math.min(13, length * .6);
    return `M-4 0V${length - head}H-10L0 ${length}L10 ${length - head}H4V0Z`;
  }

  function drawFrame() {
    const cm = clamp(drag?.preview ?? sim.extensionCm, 0, rulerMaxCm);
    const y = zeroY + cm * unitsPerCm;
    drawSpring(y);
    $('basket').setAttribute('transform', `translate(${axis} ${y})`);
    $('basket').setAttribute('aria-valuenow', cm.toFixed(1));
    $('extensionValue').textContent = `${cm.toFixed(1)} cm`;
    $('timerValue').textContent = `${sim.t.toFixed(2)} s`;
    if (ui.showForces) {
      const spring = drag?.preview == null ? sim.fSpring : sim.k * cm / 100;
      $('forces').setAttribute('transform', `translate(360 ${y + 45})`);
      $('springArrow').setAttribute('d', forceArrow(spring));
      $('springArrow').setAttribute('transform', 'scale(1 -1)');
      $('gravityArrow').setAttribute('d', forceArrow(sim.fGravity));
      $('springValue').textContent = `${spring.toFixed(1)} N`;
      $('gravityValue').textContent = `${sim.fGravity.toFixed(1)} N`;
    }
  }

  // 理想振动的两端关于平衡点对称。限制手拉范围，让弹簧始终处在拉伸区。
  function pullRange() {
    const eq = sim.xEq * 100;
    const rebound = Math.exp(-sim.initial.zeta * Math.PI / Math.sqrt(1 - sim.initial.zeta ** 2));
    return bounce() ? [Math.max(0, 2 * eq - rulerMaxCm), Math.min(rulerMaxCm, 2 * eq)]
      : [0, Math.min(rulerMaxCm, eq + eq / rebound)];
  }

  function drawSetup() {
    const { m, springType } = sim.initial;
    const fixed = challenge() || step().id === 'predict';
    for (const b of all('[data-view]')) pressed(b, ui[b.dataset.view]);
    $('btnToggleForces').disabled = challenge();
    for (const b of all('[data-spring]')) {
      pressed(b, b.dataset.spring === springType);
      b.disabled = fixed;
    }
    for (const w of all('[data-weight-mass]')) {
      const selected = Number(w.dataset.weightMass) === m;
      w.classList.toggle('selected', selected);
      pressed(w, selected);
      w.setAttribute('aria-disabled', String(fixed));
      w.setAttribute('tabindex', fixed ? '-1' : '0');
    }
    $('trayHint').textContent = challenge() ? '神秘包裹 · ? kg' : fixed ? `已挂好 ${m} kg 砝码` : '轻点砝码，或拖到挂篮上';
    show('btnEmpty', !fixed);
    pressed($('btnEmpty'), !m);
    $('spring').classList.toggle('stiff', springType === 'stiff');
    $('load').innerHTML = massArt(m);
    const [min, max] = pullRange();
    $('basket').setAttribute('aria-valuemin', min);
    $('basket').setAttribute('aria-valuemax', max);
    $('basket').setAttribute('aria-disabled', String(!m));
    $('basket').setAttribute('tabindex', m ? '0' : '-1');
    $('balanceLine').setAttribute('transform', `translate(0 ${zeroY + sim.xEq * 100 * unitsPerCm})`);
    show('balanceLine', bounce() && m);
    show('forces', ui.showForces);
    show('forceReadings', ui.showForces);
    show('referenceCard', step().id === 'predict' && !ui.showChart);
    show('chartCard', ui.showChart);
    show('stiffnessValue', step().id === 'stiffness');
    $('stiffnessValue').textContent = `k = ${sim.k} N/m`;
    show('periodReading', bounce() && m);
    $('periodValue').textContent = `${sim.period.toFixed(3)} s`;
    show('basketHint', !challenge() && m);
    show('massChoices', challenge());
    drawFrame();
    drawChart();
    drawPlayback();
  }

  function context() {
    return { ...ui, mode: 'spring', stepId: step().id, initial: sim.initial, started: sim.t > 0 || (sim.settled && !!sim.initial.m),
      settled: sim.settled, canPredict: !!shell, dragging: !!drag, drawerOpen: $('parentDrawer').open };
  }

  function getHintState() {
    const state = hints?.getState() || { enabled: ui.hintsEnabled, staticVisible: ui.hintsEnabled,
      completed: [], visible: false, activeId: null, type: null, label: null };
    return { ...state, guideCollapsed: ui.collapsed };
  }

  function setHintsEnabled(on) {
    ui.hintsEnabled = !!on;
    hints?.setEnabled(ui.hintsEnabled);
    pressed($('btnToggleHints'), ui.hintsEnabled);
    $('appShell').classList.toggle('hints-off', !ui.hintsEnabled);
  }

  function setGuideCollapsed(on) {
    cancelDrag(true);
    ui.collapsed = !!on;
    if (shell) shell.switches(ui);
    else {
      show('lessonBody', !ui.collapsed);
      $('btnCollapseGuide').setAttribute('aria-expanded', String(!ui.collapsed));
      $('btnCollapseGuide').textContent = ui.collapsed ? '展开讲解' : '收起讲解';
    }
    hints?.refresh();
  }

  function bindTeaching() {
    const onStep = index => {
      if (index !== ui.stepIndex) selectLessonStep(index);
    };
    shell = window.LabLessonShell?.create?.({
      steps: lesson.STEPS, theory: lesson.THEORY, onStep,
      onHints: setHintsEnabled, onCollapse: setGuideCollapsed,
      beforeOpen() { cancelDrag(); pause(); }, onDrawerChange: () => hints?.refresh(),
      handlers: {
        predict({ value }) {
          ui.prediction = value;
          window.LabAudio?.play?.('tap');
          hints?.complete('predict');
          drawFeedback();
        },
        next: () => selectLessonStep(ui.stepIndex + 1)
      }
    });
    if (!shell) {
      show('btnParentGuide', false);
      $('btnToggleHints').onclick = () => setHintsEnabled(!ui.hintsEnabled);
      $('btnCollapseGuide').onclick = () => setGuideCollapsed(!ui.collapsed);
      lesson.STEPS.forEach((item, i) => {
        const tab = document.createElement('button');
        tab.textContent = item.shortTitle;
        tab.onclick = () => onStep(i);
        $('stepTabs').appendChild(tab);
      });
    }
    const api = window.LabHints;
    hints = api?.create?.({ slug: lesson.SLUG, hints: lesson.HINTS, context, anchors: {
      guesses() {
        // 只取三个猜想的并集，排除「下一步」，换行后仍是一个中立的光环。
        const boxes = Array.from(all('[data-predict]'), api.rectAnchor).filter(Boolean);
        if (!boxes.length) return null;
        const left = Math.min(...boxes.map(b => b.x - b.width / 2));
        const right = Math.max(...boxes.map(b => b.x + b.width / 2));
        const top = Math.min(...boxes.map(b => b.y - b.height / 2));
        const bottom = Math.max(...boxes.map(b => b.y + b.height / 2));
        return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
      },
      weight1: () => api.svgAnchor(document.querySelector('[data-weight-mass="1"]'), 0, -32, 36),
      switches: () => api.rectAnchor($('springControls')),
      basket: () => api.svgAnchor($('basket'), 0, 54, 55),
      pullTo: () => api.svgAnchor($('basket'), 0, 54 + (sim.extensionCm + 5 > pullRange()[1] ? -40 : 40)),
      play: () => api.rectAnchor($('btnPlayPause')),
      choices: () => api.rectAnchor($('massChoices'))
    } });
    setHintsEnabled(getHintState().enabled);
  }

  function drawFeedback() {
    const text = lesson.feedback(ui.stepIndex, sim, ui.prediction, ui.answer, ui.showChart, ui.showForces);
    if (shell) shell.feedback(text, context());
    else {
      $('lessonFeedback').textContent = text;
      show('lessonFeedback', !!text);
      show('lessonPrompt', !text);
    }
    for (const b of $('massChoices').children) {
      b.disabled = !challenge() || !sim.settled || !!drag;
      pressed(b, ui.answer === Number(b.dataset.answer));
    }
  }

  function drawPlayback() {
    $('appShell').classList.toggle('running', ui.running);
    $('btnPlayPause').disabled = !sim.initial.m;
    $('playIcon').setAttribute('d', ui.running ? 'M3 2H7V16H3ZM11 2H15V16H11Z' : 'M4 2L16 9L4 16Z');
    $('playText').textContent = ui.running ? '暂停' : sim.settled ? '再松手' : sim.t ? '继续' : '松手';
    $('slowText').textContent = ui.timeScale === 1 ? '慢放' : `${ui.timeScale}×`;
    pressed($('btnSlowMo'), ui.timeScale !== 1);
    drawFeedback();
    hints?.refresh();
  }

  function stopClock() {
    ui.running = false;
    playback?.stop();
    clearInterval(fallbackTimer);
  }

  function pause() {
    stopClock();
    drawPlayback();
  }

  function onHidden() {
    cancelDrag();
    pause();
  }

  function startClock() {
    if (drag || ui.running || sim.settled || document.hidden || $('parentDrawer').open) return;
    ui.running = true;
    drawPlayback();
    if (playback) playback.start();
    else fallbackTimer = setInterval(() => advance(.02 * ui.timeScale), 20);
  }

  function play() {
    if (drag || !sim.initial.m || document.hidden || $('parentDrawer').open) return;
    if (sim.settled) {
      const x0 = sim.tEnd === 0 ? (bounce() ? bounceStart(sim.xEq) : 0) : sim.initial.x0;
      prepare({ ...sim.initial, x0 });
    }
    if (challenge()) hints?.complete('challengeLaunch');
    startClock();
  }

  function advance(seconds) {
    const wasSettled = sim.settled, first = !sim.t;
    K.stepExactSeconds(sim, seconds);
    if (!wasSettled && sim.settled) {
      stopClock();
      drawChart();
      window.LabAudio?.play?.('tap');
    }
    drawFrame();
    if (!ui.running) drawPlayback();
    else if (first && bounce()) drawFeedback();
  }

  function reset() {
    cancelDrag();
    stopClock();
    ui.prediction = ui.answer = null;
    sim = K.createSimulation(step().preset);
    drawSetup();
  }

  function selectLessonStep(index) {
    const drawer = $('parentDrawer');
    if (drawer.open) {
      drawer.close();
      $('btnParentGuide').setAttribute('aria-expanded', 'false');
    }
    cancelDrag();
    ui.stepIndex = clamp(Math.trunc(index) || 0, 0, lesson.STEPS.length - 1);
    const item = step();
    ui.showForces = item.showForces;
    ui.showChart = item.showChart;
    ui.timeScale = item.timeScale;
    defaultSlowMotion = ui.timeScale !== 1;
    if (shell) shell.render({ step: item, index: ui.stepIndex, context: context() });
    else {
      $('lessonHeadline').textContent = item.headline;
      $('lessonPrompt').textContent = item.fallbackPrompt || item.childPrompt;
      Array.from($('stepTabs').children).forEach((tab, i) => tab.setAttribute('aria-current', i === ui.stepIndex ? 'step' : 'false'));
    }
    reset();
  }

  function prepare(initial) {
    stopClock();
    ui.answer = null;
    sim = K.createSimulation(initial, challenge() ? [] : sim.measurements);
    drawSetup();
  }

  function bounceStart(eq) {
    return Math.min(rulerMaxCm / 100, eq + Math.min(.06, eq));
  }

  function change(key, value) {
    cancelDrag(true);
    if (sim.initial[key] === value) return false;
    const initial = { ...sim.initial, [key]: value };
    initial.x0 = bounce() ? bounceStart(initial.m * K.G / K.SPRINGS[initial.springType]) : 0;
    prepare(initial);
    if (step().id === 'measure' && key === 'm' && value) hints?.complete('weight');
    if (step().id === 'stiffness' && key === 'springType') hints?.complete('switch');
    window.LabAudio?.play?.(key === 'm' ? 'metal' : 'tap');
    return true;
  }

  function setSpringType(type) {
    if (!Object.hasOwn(K.SPRINGS, type)) throw new RangeError('请选择 soft 或 stiff');
    return change('springType', type);
  }

  function setHangingMass(mass) {
    if (mass === 'mystery') mass = K.mysteryMass;
    if (challenge() ? mass !== K.mysteryMass : ![0, 1, 2, 3].includes(mass)) {
      throw new RangeError('选择 0、1、2、3 kg，称重挑战仅使用神秘包裹');
    }
    return change('m', mass);
  }

  function setPullOffset(cm) {
    if (!Number.isFinite(cm)) throw new RangeError('伸长量应为有限数');
    cancelDrag(true);
    const x0 = clamp(cm, ...pullRange()) / 100;
    if (Math.abs(x0 - sim.x) < 1e-10 || (sim.t === 0 && Math.abs(x0 - sim.initial.x0) < 1e-10)) return;
    prepare({ ...sim.initial, x0 });
    if (bounce()) hints?.complete('pull');
  }

  function point(event, target = $('labSvg'), lift = 0) {
    const p = $('labSvg').createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY - lift;
    return p.matrixTransform(target.getScreenCTM().inverse());
  }

  function hitBasket(event) {
    const hit = p => Math.abs(p.x) <= 65 && p.y >= -10 && p.y <= 108;
    return hit(point(event, $('basket'))) || (drag.lift && hit(point(event, $('basket'), drag.lift)));
  }

  function releaseDrag() {
    const { owner, id } = drag;
    drag = null;
    if (owner.hasPointerCapture(id)) owner.releasePointerCapture(id);
    $('basket').classList.remove('target');
    show('dragGhost', false);
    $('dragGhost').replaceChildren();
  }

  function cancelDrag(resume = false) {
    if (!drag) return;
    const { wasRunning } = drag;
    releaseDrag();
    drawFrame();
    if (resume && wasRunning) startClock();
    else drawPlayback();
  }

  function startDrag(event) {
    const target = event.target.closest('[data-weight-mass], #basket');
    if (!target || target.getAttribute('aria-disabled') === 'true' || drag || event.button !== 0) return;
    event.preventDefault();
    const owner = target.ownerSVGElement;
    owner.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, owner, wasRunning: ui.running, start: point(event), moved: false };
    pause();
    if (target.dataset.weightMass) {
      drag.mass = Number(target.dataset.weightMass);
      drag.lift = event.pointerType === 'touch' ? 52 : 0;
      $('dragGhost').innerHTML = massArt(drag.mass);
    }
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const p = point(event), dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(p.x - drag.start.x, dy) < 5) return;
    drag.moved = true;
    if (drag.mass) {
      $('dragGhost').style.left = `${event.clientX}px`;
      $('dragGhost').style.top = `${event.clientY - drag.lift}px`;
      show('dragGhost', true);
      $('basket').classList.toggle('target', !!hitBasket(event));
    } else {
      // 拖动只绘制预览，不提交模拟、测量点或提示进度。横移和拖回原位保留原始精度。
      drag.preview = Math.abs(dy) < 4 ? sim.extensionCm : clamp(Math.round(sim.extensionCm + dy / unitsPerCm), ...pullRange());
      drawFrame();
    }
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type !== 'pointerup') return cancelDrag(true);
    moveDrag(event);
    const { mass, moved, preview } = drag;
    if (mass) {
      if (mass === sim.initial.m || (moved && !hitBasket(event))) return cancelDrag(true);
      releaseDrag();
      setHangingMass(mass);
    } else {
      if (!moved || Math.abs(preview - sim.extensionCm) < 1e-8) return cancelDrag(true);
      releaseDrag();
      prepare({ ...sim.initial, x0: preview / 100 });
      if (bounce()) hints?.complete('pull');
    }
    if (challenge()) hints?.complete('challengeLaunch');
    startClock();
  }

  function handleKey(event) {
    const { target, key } = event;
    if (drag || target.getAttribute('aria-disabled') === 'true') return;
    const activate = key === 'Enter' || key === ' ';
    if (target.dataset.weightMass && activate) {
      event.preventDefault();
      if (setHangingMass(Number(target.dataset.weightMass))) startClock();
    }
    if (target.id !== 'basket') return;
    if (activate) {
      event.preventDefault();
      if (!event.repeat) ui.running ? pause() : play();
      return;
    }
    const [min, max] = pullRange(), cm = Math.round(sim.extensionCm);
    const next = { ArrowUp: cm - 1, ArrowDown: cm + 1, ArrowLeft: cm - 1, ArrowRight: cm + 1, Home: min, End: max }[key];
    if (next === undefined) return;
    event.preventDefault();
    if (clamp(next, min, max) !== sim.extensionCm) setPullOffset(next);
  }

  function bindControls() {
    bindTeaching();
    all('[data-view]').forEach(b => b.onclick = () => {
      cancelDrag(true);
      const key = b.dataset.view;
      ui[key] = !ui[key];
      drawSetup();
    });
    all('[data-spring]').forEach(b => b.onclick = () => {
      if (setSpringType(b.dataset.spring)) startClock();
    });
    $('btnEmpty').onclick = () => setHangingMass(0);
    $('btnPlayPause').onclick = () => ui.running ? pause() : play();
    $('btnSlowMo').onclick = () => {
      ui.timeScale = defaultSlowMotion || ui.timeScale === .25 ? 1 : ui.timeScale / 2;
      defaultSlowMotion = false;
      drawPlayback();
    };
    $('btnReset').onclick = reset;
    if (window.LabAudio?.unlock) {
      document.addEventListener('pointerdown', window.LabAudio.unlock, true);
      document.addEventListener('keydown', window.LabAudio.unlock, true);
    }
    $('labStage').addEventListener('keydown', handleKey);
    $('labStage').addEventListener('pointerdown', startDrag);
    window.addEventListener('pointermove', moveDrag);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(type, endDrag);
    for (const type of ['resize', 'orientationchange']) window.addEventListener(type, () => cancelDrag(true));
    if (!playback) document.addEventListener('visibilitychange', () => { if (document.hidden) onHidden(); });
  }

  function getSnapshot() {
    return {
      ...sim, initial: { ...sim.initial }, measurements: sim.measurements.map(p => ({ ...p })),
      mode: 'spring', stepIndex: ui.stepIndex, stepId: step().id, ui: { ...ui },
      running: ui.running, timeScale: ui.timeScale, prediction: ui.prediction, answer: ui.answer,
      guideCollapsed: ui.collapsed, parentDrawerOpen: $('parentDrawer').open
    };
  }

  window.LabTextures?.applyProceduralTextures?.();
  buildInstruments();
  bindControls();
  selectLessonStep(0);
  window.__LAB__ = window.__SPRING_LAB__ = {
    getSnapshot, selectLessonStep, setSpringType, setHangingMass, setPullOffset,
    getHintState, setHintsEnabled, setGuideCollapsed,
    stepExactSeconds(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
      cancelDrag();
      stopClock();
      advance(seconds);
      return getSnapshot();
    }
  };
})();
