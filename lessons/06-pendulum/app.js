(function () {
  'use strict';

  const K = window.PendulumKernel;
  const lesson = window.PendulumLesson;
  const $ = id => document.getElementById(id);
  const all = selector => document.querySelectorAll(selector);
  const show = (id, on) => $(id).toggleAttribute('hidden', !on);
  const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
  const transform = (id, value) => $(id).setAttribute('transform', value);
  const translate = (id, x, y) => transform(id, `translate(${x} ${y})`);
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const snapLength = n => clamp(Math.round(n * 10), 4, 16) / 10;
  const snapAngle = n => clamp(Math.round(n / 5) * 5, 10, 45);
  const ui = {
    stepIndex: 0, selected: 'B', prediction: null, running: false, timeScale: 1,
    showTrail: false, showScale: true, hintsEnabled: true, collapsed: false
  };
  const currentStep = () => lesson.STEPS[ui.stepIndex];
  let sim = K.createSimulation(currentStep().preset);
  let shell, hints, fallbackTimer, drag = null;
  const playback = window.LabPlayback?.create?.({ advance, getScale: () => ui.timeScale, onHidden });

  // 1.6 m、45° 时每侧的球体包络半宽约 246，双摆挂点间距 508。
  // 立柱标尺独立于摆动半径，每调 0.1 m 仍沿现有刻度移动 20 个 SVG 单位。
  const pxPerMeter = 180, railPxPerMeter = 200, pivotY = 82, rad = Math.PI / 180;
  const radius = mass => 30 + 4 * mass;
  const position = (length, theta) => ({ x: length * Math.sin(theta), y: length * Math.cos(theta) });
  function arc(r, angle) {
    const { x, y } = position(r, angle * rad);
    return `M${-x} ${y}A${r} ${r} 0 0 0 ${x} ${y}`;
  }

  function dial(length, mass) {
    // 短绳时保留扇面，刻度只画在轴承外缘与球体内缘之间。
    const r = clamp(length - 46, 48, 145);
    const tickRadius = Math.min(r - 7, length - radius(mass) - 1);
    const majorSize = Math.min(15, tickRadius - 24);
    let face = `<path d="${arc(r, 54)}L0 0Z"/><path class="zero" d="M0 ${r}V${length}"/>
      <path fill="none" stroke="#d9b66f" stroke-width="5" d="${arc(r - 4, 54)}"/>`;
    for (let a = -45; a <= 45; a += 5) {
      const major = a % 15 === 0;
      const size = major ? majorSize : majorSize * 8 / 15;
      const tick = position(tickRadius, a * rad);
      const end = position(tickRadius - size, a * rad);
      face += `<path d="M${tick.x} ${tick.y}L${end.x} ${end.y}" stroke-width="${major ? 2.5 : 1.4}"/>`;
      if (major && (r >= 130 || (r >= 100 && a % 30 === 0))) {
        const label = position(r - 37, a * rad);
        face += `<text x="${label.x}" y="${label.y + 6}">${Math.abs(a)}</text>`;
      }
    }
    return face;
  }

  function drawFrame() {
    $('timerValue').textContent = `${sim.t.toFixed(2)} s`;
    transform('beatArm', `rotate(${sim.A.theta / rad} 17 29)`);
    for (const id of ['A', 'B']) {
      const bob = sim[id];
      if (!bob) continue;
      const { x, y } = position(pxPerMeter * bob.length, bob.theta);
      $('cord' + id).setAttribute('d', `M0 0L${x} ${y}`);
      translate('ball' + id, x, y);
    }
  }

  function drawReadings() {
    for (const id of ['A', 'B']) {
      const bob = sim[id];
      $('period' + id).textContent = bob?.measuredPeriod == null ? '—' : bob.measuredPeriod.toFixed(3);
      $('cycles' + id).textContent = `${bob?.cycles || 0} 次`;
    }
  }

  function drawSelection() {
    const { mass, length, angle } = sim[ui.selected];
    for (const id of ['A', 'B']) pressed($('btnSelect' + id), id === ui.selected);
    for (const weight of all('[data-weight-mass]')) pressed(weight, Number(weight.dataset.weightMass) === mass);
    $('lengthValue').textContent = `${length.toFixed(1)} m`;
    $('angleValue').textContent = `${angle}°`;
    $('trayHint').textContent = `拖到摆球上，或点按更换 ${ui.selected} 球`;
  }

  function drawSetup() {
    const { compare } = sim;
    for (const id of ['pendulumB', 'railB', 'lengthKnobB', 'readingB', 'selector']) show(id, compare);
    show('target', currentStep().id === 'challenge');
    pressed($('btnCompare'), compare);
    pressed($('btnSingle'), !compare);
    for (const button of all('[data-view]')) pressed(button, ui[button.dataset.view]);
    transform('frame', compare ? 'translate(0 0)' : 'translate(180 0) scale(.7 1)');
    translate('postA', compare ? 64 : 225, 0);
    translate('postB', compare ? 1136 : 975, 0);
    translate('pendulumA', compare ? 346 : 600, pivotY);
    translate('pendulumB', 854, pivotY);
    for (const id of ['A', 'B']) {
      const bob = sim[id];
      if (!bob) continue;
      const len = bob.length * pxPerMeter;
      show('dial' + id, ui.showScale);
      show('trail' + id, ui.showTrail);
      $('dial' + id).innerHTML = dial(len, bob.mass);
      $('trail' + id).setAttribute('d', arc(len, bob.angle));
      $('sphere' + id).setAttribute('r', radius(bob.mass));
      $('mass' + id).textContent = `${bob.mass} kg`;
      $('ball' + id).setAttribute('aria-valuenow', bob.angle);
      $('lengthKnob' + id).setAttribute('aria-valuenow', bob.length);
      translate('lengthKnob' + id, 0, pivotY + bob.length * railPxPerMeter);
      $('setup' + id).textContent = `${id}　${bob.length.toFixed(1)} m　·　${bob.angle}°`;
    }
    drawSelection();
    drawFrame();
    drawReadings();
    drawPlayback();
  }

  function context() {
    return {
      ...ui, mode: 'pendulum', stepId: currentStep().id, initial: sim.initial, compare: sim.compare,
      started: sim.t > 0, observed: !!sim.A.cycles && (!sim.B || !!sim.B.cycles),
      dragging: !!drag, drawerOpen: $('parentDrawer').open, canPredict: !!shell
    };
  }

  function getHintState() {
    const state = hints?.getState() || { enabled: ui.hintsEnabled, staticVisible: ui.hintsEnabled,
      completed: [], visible: false, activeId: null, type: null, label: null };
    return { ...state, guideCollapsed: ui.collapsed };
  }

  function setHintsEnabled(on) {
    ui.hintsEnabled = !!on;
    $('appShell').classList.toggle('hints-off', !ui.hintsEnabled);
    pressed($('btnToggleHints'), ui.hintsEnabled);
    hints?.setEnabled(ui.hintsEnabled);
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
    const onStep = index => { if (index !== ui.stepIndex) selectLessonStep(index); };
    shell = window.LabLessonShell?.create?.({
      steps: lesson.STEPS, theory: lesson.THEORY, onStep,
      onHints: setHintsEnabled, onCollapse: setGuideCollapsed,
      beforeOpen() { cancelDrag(); pause(); }, onDrawerChange: () => hints?.refresh(),
      handlers: {
        predict({ value }) {
          ui.prediction = value;
          hints?.complete('predict');
          window.LabAudio?.play?.('tap');
          drawFeedback();
        },
        next: () => selectLessonStep(ui.stepIndex + 1),
        reset: () => selectLessonStep(ui.stepIndex)
      }
    });
    if (!shell) {
      show('btnParentGuide', false);
      $('btnToggleHints').onclick = () => setHintsEnabled(!ui.hintsEnabled);
      $('btnCollapseGuide').onclick = () => setGuideCollapsed(!ui.collapsed);
      lesson.STEPS.forEach((step, index) => {
        const tab = document.createElement('button');
        tab.textContent = step.shortTitle;
        tab.onclick = () => onStep(index);
        $('stepTabs').appendChild(tab);
      });
    }
    const api = window.LabHints;
    hints = api?.create?.({ slug: lesson.SLUG, hints: lesson.HINTS, context, anchors: {
      guesses() {
        const boxes = Array.from(all('[data-predict]'), api.rectAnchor).filter(Boolean);
        if (!boxes.length) return null;
        const left = Math.min(...boxes.map(b => b.x - b.width / 2));
        const right = Math.max(...boxes.map(b => b.x + b.width / 2));
        const top = Math.min(...boxes.map(b => b.y - b.height / 2));
        const bottom = Math.max(...boxes.map(b => b.y + b.height / 2));
        return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
      },
      weight: () => api.svgAnchor($(sim.B?.mass === 3 ? 'weight2' : 'weight3'), 0, 0, 33),
      ballB: () => api.svgAnchor($('ballB'), 0, 0, radius(sim.B.mass)),
      knob: () => api.svgAnchor($('lengthKnob' + ui.selected), 0, 0, 34),
      slideKnob: () => api.svgAnchor($('lengthKnob' + ui.selected), 0, sim[ui.selected].length > 1.2 ? -70 : 70),
      angleControls: () => api.rectAnchor($('angleControls')),
      lengthControls: () => api.rectAnchor($('lengthControls')),
      play: () => api.rectAnchor($('btnPlayPause'))
    } });
    setHintsEnabled(getHintState().enabled);
  }

  function drawFeedback() {
    const text = lesson.feedback(ui.stepIndex, sim, ui.prediction);
    if (shell) shell.feedback(text, context());
    else {
      $('lessonFeedback').textContent = text;
      show('lessonFeedback', !!text);
      show('lessonPrompt', !text);
    }
  }

  function drawPlayback() {
    $('appShell').classList.toggle('running', ui.running);
    $('playIcon').setAttribute('d', ui.running ? 'M3 2H7V16H3ZM11 2H15V16H11Z' : 'M4 2L16 9L4 16Z');
    $('playText').textContent = ui.running ? '暂停' : sim.t ? '继续' : '松手';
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

  function advance(seconds) {
    const { A, B } = sim;
    K.stepExactSeconds(sim, seconds);
    drawFrame();
    if (A.cycles !== sim.A.cycles || B?.cycles !== sim.B?.cycles) {
      drawReadings();
      if (ui.running && A.cycles !== sim.A.cycles) window.LabAudio?.play?.('tap');
      if (!A.cycles || B?.cycles === 0) drawFeedback();
    }
  }

  function startClock() {
    if (drag || ui.running || document.hidden || $('parentDrawer').open) return;
    ui.running = true;
    drawPlayback();
    if (playback) playback.start();
    else fallbackTimer = setInterval(() => advance(.02 * ui.timeScale), 20);
  }

  function play() {
    if (drag || document.hidden || $('parentDrawer').open) return;
    const step = currentStep().id;
    const prerequisite = { challenge: 'challengeLength', mass: 'weight' }[step];
    const canComplete = step !== 'predict' && (step !== 'challenge' || !sim.compare);
    if (!sim.t && canComplete && (!prerequisite || hints?.seen(prerequisite))) {
      hints?.complete(step + 'Launch');
    }
    startClock();
  }

  function reset(initial) {
    cancelDrag();
    stopClock();
    sim = K.createSimulation(initial || sim.initial);
    ui.prediction = null;
    if (!sim.compare) ui.selected = 'A';
    drawSetup();
  }

  function selectLessonStep(index) {
    if ($('parentDrawer').open) {
      $('parentDrawer').close();
      // 原生 dialog 的 close 事件会异步派发，先同步切步后的按钮状态。
      $('btnParentGuide').setAttribute('aria-expanded', 'false');
    }
    cancelDrag();
    ui.stepIndex = clamp(Math.trunc(index) || 0, 0, lesson.STEPS.length - 1);
    const step = currentStep();
    ui.timeScale = step.timeScale ?? 1;
    ui.showTrail = step.showTrail;
    ui.showScale = true;
    ui.selected = step.preset.compare ? 'B' : 'A';
    if (shell) shell.render({ step, index: ui.stepIndex, context: context() });
    else {
      $('lessonHeadline').textContent = step.headline;
      $('lessonPrompt').textContent = step.fallbackPrompt || step.childPrompt;
      Array.from($('stepTabs').children).forEach((tab, i) => tab.setAttribute('aria-current', i === ui.stepIndex ? 'step' : 'false'));
    }
    reset(step.preset);
  }

  function setCompareMode(on) {
    cancelDrag(true);
    if (sim.compare === !!on) return;
    ui.selected = on ? 'B' : 'A';
    reset({ ...sim.initial, compare: !!on });
  }

  function edited(initial, which, key, value, side = initial.side) {
    return { ...initial, side, [which]: { ...initial[which], [key]: value } };
  }

  function change(which, key, value, side) {
    if (which !== 'A' && which !== 'B') throw new RangeError('请选择 A 或 B 摆');
    cancelDrag(true);
    const { initial } = sim;
    if (initial[which][key] === value && (side === undefined || side === initial.side)) return;
    if (sim[which]) ui.selected = which;
    reset(edited(initial, which, key, value, side));
    const step = currentStep().id;
    if (step === key) hints?.complete(key === 'mass' ? 'weight' : key);
    if (step === 'challenge' && !sim.compare && which === 'A' && key === 'length') hints?.complete('challengeLength');
    window.LabAudio?.play?.(key === 'mass' ? 'metal' : 'tap');
  }

  function setLength(which, length) {
    if (!Number.isFinite(length)) throw new RangeError('摆长应为有限数');
    change(which, 'length', snapLength(length));
  }

  function setAngle(which, angle) {
    if (!Number.isFinite(angle)) throw new RangeError('摆角应为有限数');
    change(which, 'angle', snapAngle(angle));
  }

  function setMass(which, mass) {
    if (![1, 2, 3].includes(mass)) throw new RangeError('请选择 1、2 或 3 kg 砝码');
    change(which, 'mass', mass);
  }

  function point(event, target = $('labSvg'), lift = 0) {
    const p = $('labSvg').createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY - lift;
    return p.matrixTransform(target.getScreenCTM().inverse());
  }

  function dropTarget(event) {
    for (const lift of [0, drag.lift]) {
      for (const id of ['A', 'B']) {
        if (!sim[id]) continue;
        const p = point(event, $('ball' + id), lift);
        if (Math.hypot(p.x, p.y) <= radius(sim[id].mass) + 14) return id;
      }
      if (!drag.lift) break;
    }
    return null;
  }

  function releaseDrag() {
    const { before, owner, id } = drag;
    drag = null;
    if (owner.hasPointerCapture(id)) owner.releasePointerCapture(id);
    show('dragGhost', false);
    for (const name of ['ballA', 'ballB']) $(name).classList.remove('target');
    sim = before.sim;
    ui.prediction = before.prediction;
    ui.selected = before.selected;
  }

  function cancelDrag(resume = false) {
    if (!drag) return;
    const { running } = drag.before;
    releaseDrag();
    drawSetup();
    if (resume && running) startClock();
  }

  function startDrag(event) {
    const target = event.target.closest('[data-weight-mass], [data-length], [data-ball]');
    if (!target || drag || event.button !== 0 || $('parentDrawer').open) return;
    event.preventDefault();
    const { weightMass, length, ball } = target.dataset;
    const which = length || ball || ui.selected;
    const owner = target.ownerSVGElement;
    const before = { sim, running: ui.running, prediction: ui.prediction, selected: ui.selected };
    owner.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId, owner, before, which, key: weightMass ? 'mass' : length ? 'length' : 'angle',
      start: point(event), x: event.clientX, y: event.clientY, moved: false,
      mass: weightMass ? Number(weightMass) : null, lift: event.pointerType === 'touch' ? 52 : 0
    };
    pause();
    if (weightMass) $('ghostLabel').textContent = `${weightMass} kg`;
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { start, before, which, key } = drag;
    const nearStart = Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5;
    if (!drag.moved && nearStart) return;
    drag.moved = true;
    if (key === 'mass') {
      $('dragGhost').style.left = `${event.clientX}px`;
      $('dragGhost').style.top = `${event.clientY - drag.lift}px`;
      show('dragGhost', true);
      const hit = dropTarget(event);
      for (const id of ['A', 'B']) $('ball' + id).classList.toggle('target', id === hit);
      return;
    }

    const p = point(event);
    const bob = before.sim[which];
    const initial = before.sim.initial;
    let value = bob[key], side = initial.side;
    if (!nearStart && key === 'length') {
      value = snapLength(bob.length + (p.y - start.y) / railPxPerMeter);
    } else if (!nearStart) {
      // 从按下时的球心出发，把指针位移投影到圆弧。两球总从同一侧静止释放。
      const center = position(bob.length * pxPerMeter, bob.theta);
      const theta = Math.atan2(center.x + p.x - start.x, center.y + p.y - start.y);
      value = snapAngle(Math.abs(theta) / rad);
      side = Math.sign(theta) || side;
    }
    if (sim.initial[which][key] === value && sim.initial.side === side) return;
    // 预览不推进旧时钟，也不写入提示记录。拖回原格点直接恢复原模拟对象。
    const original = value === bob[key] && side === initial.side;
    sim = original ? before.sim : K.createSimulation(edited(initial, which, key, value, side));
    ui.prediction = original ? before.prediction : null;
    ui.selected = original ? before.selected : which;
    drawSetup();
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type !== 'pointerup') return cancelDrag(true);
    moveDrag(event);
    const { before, key, mass, moved } = drag;
    const which = mass && moved ? dropTarget(event) : drag.which;
    if (!which) return cancelDrag(true);
    const value = mass || sim.initial[which][key];
    const side = sim.initial.side;
    if (value === before.sim.initial[which][key] && side === before.sim.initial.side) {
      cancelDrag(true);
      if (!mass && !moved) {
        ui.selected = which;
        drawSelection();
      }
      return;
    }
    releaseDrag();
    change(which, key, value, side);
    if (key === 'angle') play();
  }

  function handleKey(event) {
    if (drag) {
      if (event.key === 'Escape') cancelDrag(true);
      return;
    }
    const { weightMass, length, ball } = event.target.dataset;
    if (!weightMass && !length && !ball) return;
    if (['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      if (event.repeat) return;
      if (weightMass) setMass(ui.selected, Number(weightMass));
      else if (ui.running) pause();
      else play();
      return;
    }
    if (weightMass) return;
    const which = length || ball;
    const delta = length ? .1 : 5;
    const value = length ? sim[which].length : sim[which].angle;
    const next = {
      ArrowUp: value + (length ? -delta : delta), ArrowDown: value + (length ? delta : -delta),
      ArrowLeft: value - delta, ArrowRight: value + delta, Home: length ? .4 : 10, End: length ? 1.6 : 45
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (length) setLength(which, next);
    else setAngle(which, next);
  }

  function bindControls() {
    bindTeaching();
    for (const button of all('[data-view]')) button.onclick = () => {
      const key = button.dataset.view;
      ui[key] = !ui[key];
      drawSetup();
    };
    $('btnSingle').onclick = () => setCompareMode(false);
    $('btnCompare').onclick = () => setCompareMode(true);
    for (const id of ['A', 'B']) $('btnSelect' + id).onclick = () => {
      ui.selected = id;
      drawSelection();
    };
    $('btnLengthMinus').onclick = () => setLength(ui.selected, sim[ui.selected].length - .1);
    $('btnLengthPlus').onclick = () => setLength(ui.selected, sim[ui.selected].length + .1);
    $('btnAngleMinus').onclick = () => setAngle(ui.selected, sim[ui.selected].angle - 5);
    $('btnAnglePlus').onclick = () => setAngle(ui.selected, sim[ui.selected].angle + 5);
    $('btnPlayPause').onclick = () => ui.running ? pause() : play();
    $('btnSlowMo').onclick = () => {
      ui.timeScale = ui.timeScale === .25 ? 1 : ui.timeScale / 2;
      drawPlayback();
    };
    $('btnReset').onclick = () => reset();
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
    const { initial, A, B, compare, t } = sim;
    return {
      t, compare, A: { ...A }, B: B ? { ...B } : null,
      initial: { ...initial, A: { ...initial.A }, B: { ...initial.B } },
      mode: 'pendulum', stepIndex: ui.stepIndex, stepId: currentStep().id,
      running: ui.running, timeScale: ui.timeScale, prediction: ui.prediction, ui: { ...ui },
      guideCollapsed: ui.collapsed, parentDrawerOpen: $('parentDrawer').open
    };
  }

  window.LabTextures?.applyProceduralTextures?.();
  bindControls();
  selectLessonStep(0);
  window.__LAB__ = window.__PENDULUM_LAB__ = {
    getSnapshot, selectLessonStep, setLength, setAngle, setMass, setCompareMode,
    getHintState, setHintsEnabled, setGuideCollapsed,
    stepExactSeconds(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('时间应为非负有限数');
      if (seconds && !Number.isSafeInteger(Math.floor((sim.t + (seconds - sim.timeError)) * 480))) {
        throw new RangeError('时间超出计时范围');
      }
      cancelDrag();
      stopClock();
      advance(seconds);
      drawPlayback();
      return getSnapshot();
    }
  };
})();
