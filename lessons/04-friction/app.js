(function () {
  'use strict';

  const K = window.FrictionKernel;
  const lesson = window.FrictionLesson;
  const $ = id => document.getElementById(id);
  const all = selector => document.querySelectorAll(selector);
  const show = (id, on) => $(id).toggleAttribute('hidden', !on);
  const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
  const snap = angle => clamp(Math.round(angle), 5, 45);
  const ui = {
    stepIndex: 0, prediction: null, showForces: false, showVelocity: false,
    timeScale: 1, running: false, hintsEnabled: true, collapsed: false
  };
  const currentStep = () => lesson.STEPS[ui.stepIndex];
  let sim = K.createSimulation(currentStep().preset);
  let drag = null;
  let shell, hints, fallbackTimer, defaultSlowMotion;
  const playback = window.LabPlayback?.create?.({ advance, getScale: () => ui.timeScale, onHidden });

  // 坡板局部原点在右端铰链。旋钮、标尺和板左端的销钉共用同一投影。
  const pivotX = 743, pivotY = 504, armLength = 555;
  const knobY = rad => pivotY - armLength * Math.sin(rad);
  const along = s => -488 + 424 * s / K.L;
  const textures = {
    aluminum: ['url(#steel)', 'url(#brushed)'], wood: ['url(#walnutTop)', 'url(#grain)'], sandpaper: ['#784434', 'url(#grit)']
  };

  function weight(mass) {
    const w = 21 + 3 * mass, h = 31 + 7 * mass;
    return `<g filter="url(#lift)">
      <path d="M${-w} -${h}V-6a${w} 7 0 0 0 ${2 * w} 0V-${h}Z" fill="url(#gold)" stroke="#694910"/>
      <path d="M${-w} -12a${w} 7 0 0 0 ${2 * w} 0M${-w} -9a${w} 7 0 0 0 ${2 * w} 0" fill="none" stroke="#704b18" opacity=".6"/>
      <g transform="translate(0 -${h})">
        <ellipse rx="${w}" ry="7.5" fill="url(#gilt)" stroke="#85611f"/>
        <ellipse rx="${w - 4}" ry="5.5" fill="none" stroke="#fff1b3"/>
        <rect x="-7" y="-13" width="14" height="14" rx="3" fill="url(#gold)"/>
        <rect x="-12" y="-19" width="24" height="11" rx="4" fill="url(#gold)" stroke="#896123"/>
        <ellipse cy="-19" rx="11.5" ry="4" fill="url(#gilt)" stroke="#926d2c"/>
      </g>
      <text y="${-h / 2 + 5}" fill="#483010" font-size="16">${mass} kg</text>
    </g>`;
  }

  function buildInstruments() {
    $('heightScale').innerHTML = repeat(41, i => {
      const angle = 5 + i, y = knobY(angle * Math.PI / 180);
      return `<path d="M61 ${y}h${i % 5 ? -7 : -14}" stroke="#6a5033" stroke-width="1.8"/>` +
        (i % 10 ? '' : `<text x="25" y="${y + 6}">${angle}°</text>`);
    });
    $('degreeTicks').innerHTML = repeat(91, angle => {
      const rad = angle * Math.PI / 180;
      // 顶端文字避开右侧竖边，75° 略向圆心收一格，给两行字留出间距。
      const radius = angle === 75 ? 124 : 133;
      const x = angle === 90 ? -18 : -radius * Math.cos(rad);
      const y = angle === 90 ? -132 : 6 - radius * Math.sin(rad);
      return `<path transform="rotate(${angle})" d="M-168 0h${angle % 5 ? 7 : 16}" stroke="#624828" stroke-width="${angle % 5 ? 1 : 2}"/>` +
        (angle % 15 || !angle ? '' : `<text x="${x}" y="${y}">${angle}°</text>`);
    });
    $('distanceScale').innerHTML = repeat(41, i =>
      `<path d="M${along(i * K.L / 40)} 2v${i % 10 ? 6 : 15}" stroke="#ffe5ac" stroke-width="${i % 10 ? 1 : 3}"/>`);
    $('weights').innerHTML = `
      <ellipse cx="150" cy="111" rx="150" ry="16" fill="url(#shadow)"/>
      <rect x="3" y="46" width="294" height="72" rx="15" fill="url(#walnut)" stroke="#53321d"/>
      <rect x="3" y="46" width="294" height="72" rx="15" fill="url(#grain)"/>
      <path d="M28 15H272Q285 15 287 29L296 91Q297 106 283 106H17Q2 106 4 91L13 29Q15 15 28 15Z" fill="url(#walnutTop)" stroke="#5c391f"/>
      <path d="M33 25H267Q276 25 277 36L283 84Q285 95 274 95H26Q15 95 17 84L23 36Q24 25 33 25Z" fill="url(#walnut)" stroke="#e0ad74" stroke-width="2"/>
      <rect x="24" y="28" width="252" height="67" rx="8" fill="url(#grain)"/>
      <use href="#screw" x="15" y="105"/><use href="#screw" x="285" y="105"/>
      ${repeat(3, i => `<g class="weight" transform="translate(${65 + i * 85} 85)" data-weight-mass="${i + 1}" role="button" tabindex="0" aria-label="选用 ${i + 1} kg 砝码">
        <ellipse rx="36" ry="10" fill="#321a0c" stroke="#ae7745"/>
        <rect x="-36" y="-77" width="72" height="86" rx="12" fill="transparent"/>
        <rect class="target-ring" x="-36" y="-77" width="72" height="86" rx="12"/>${weight(i + 1)}
      </g>`)}`;
  }

  // 箭尖坐标包含箭头本身：每牛顿恰好 10 个 SVG 单位，不对短箭头补长。
  function forceArrow(force) {
    const tip = force * 10;
    const neck = tip - Math.sign(tip) * Math.min(14, Math.abs(tip) * .55);
    return `M0 -4H${neck}V-10L${tip} 0L${neck} 10V4H0Z`;
  }

  function drawFrame() {
    const x = along(sim.s);
    $('block').setAttribute('transform', `translate(${x} -15)`);
    $('forces').setAttribute('transform', `translate(${x} -103)`);
    $('timerValue').textContent = `${sim.t.toFixed(2)} s`;
    $('speedValue').textContent = `${sim.v.toFixed(2)} m/s`;
    $('distanceValue').textContent = `${sim.s.toFixed(2)} m`;
  }

  function drawSetup() {
    const { initial: { angle, surface, m }, rad, fParallel, fFriction } = sim;
    const lift = `translate(87 ${knobY(rad)})`;
    $('angleKnob').setAttribute('transform', lift);
    $('angleKnob').setAttribute('aria-valuenow', angle);
    $('angleKnob').setAttribute('aria-valuetext', `${angle}°`);
    $('liftArm').setAttribute('transform', lift);
    $('armBar').setAttribute('width', pivotX - 87 - armLength * Math.cos(rad));
    $('ramp').setAttribute('transform', `rotate(${angle})`);
    $('angleSector').setAttribute('d', `M0 0H-167A167 167 0 0 1 ${-167 * Math.cos(rad)} ${-167 * Math.sin(rad)}Z`);
    $('angleValue').textContent = $('meterAngle').textContent = `${angle}°`;
    $('surfaceStrip').setAttribute('fill', textures[surface][0]);
    $('surfaceTexture').setAttribute('fill', textures[surface][1]);
    $('blockMass').textContent = `${m} kg`;
    $('block').setAttribute('aria-label', `${K.SURFACES[surface].name}上的 ${m} kg 木块`);
    $('parallelArrow').setAttribute('d', forceArrow(fParallel));
    $('frictionArrow').setAttribute('d', forceArrow(-fFriction));
    $('frictionValue').textContent = `${fFriction.toFixed(2)} N`;
    $('parallelValue').textContent = `${fParallel.toFixed(2)} N`;
    const meterWidth = ui.showVelocity ? 399 : 253;
    const forceX = (meterWidth - 299) / 2;
    $('meterBack').setAttribute('width', meterWidth);
    $('forceReadings').setAttribute('transform', `translate(${forceX} 95)`);
    // 双卡时固定下卡在舞台右上方，避免 45° 斜坡上的受力箭头被遮住。
    $('readings').setAttribute('transform', ui.showForces ? `translate(${591 - forceX} 12)` : 'translate(531 51)');
    show('velocity', ui.showVelocity);
    show('forces', ui.showForces);
    show('forceReadings', ui.showForces);
    all('[data-weight-mass]').forEach(el => {
      const selected = Number(el.dataset.weightMass) === m;
      el.classList.toggle('selected', selected);
      pressed(el, selected);
    });
    all('[data-surface]').forEach(b => pressed(b, b.dataset.surface === surface));
    all('[data-view]').forEach(b => pressed(b, ui[b.dataset.view]));
    drawFrame();
    drawPlayback();
  }

  function context() {
    return { ...ui, mode: 'friction', stepId: currentStep().id, initial: sim.initial, started: sim.t > 0,
      observed: !!sim.outcome, canPredict: !!shell, dragging: !!drag, drawerOpen: $('parentDrawer').open };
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
    for (const id of ['stageHints', 'trayHint', 'surfaceHint']) show(id, ui.hintsEnabled);
  }

  function setGuideCollapsed(on) {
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
        reset: action => reset(action.preset),
        next: () => selectLessonStep(ui.stepIndex + 1)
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
      knob: () => api.svgAnchor($('angleKnob'), 0, 0, 34),
      slideKnob: () => api.svgAnchor($('angleKnob'), 0, sim.initial.angle > 36 ? 55 : -55),
      surfaces: () => api.rectAnchor($('surfaceControls')),
      weight3: () => api.svgAnchor(document.querySelector('[data-weight-mass="3"]'), 0, -34, 35),
      block: () => api.svgAnchor($('block'), 0, -34, 47),
      play: () => api.rectAnchor($('btnPlayPause')),
      angleControls: () => api.rectAnchor($('angleControls'))
    } });
    setHintsEnabled(getHintState().enabled);
  }

  function drawFeedback() {
    const text = lesson.feedback(ui.stepIndex, sim, ui.prediction, ui.showForces, ui.showVelocity);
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
    $('playText').textContent = ui.running ? '暂停' : sim.finished ? '再松手' : sim.t ? '继续' : '松手';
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

  function reset(initial) {
    cancelDrag();
    stopClock();
    ui.prediction = null;
    sim = K.createSimulation(initial || sim.initial);
    drawSetup();
  }

  function selectLessonStep(index) {
    const drawer = $('parentDrawer');
    if (drawer.open) drawer.close();
    cancelDrag();
    ui.stepIndex = clamp(Math.trunc(index) || 0, 0, lesson.STEPS.length - 1);
    const step = currentStep();
    ui.showForces = step.showForces;
    ui.showVelocity = step.showVelocity;
    ui.timeScale = step.timeScale;
    defaultSlowMotion = ui.timeScale !== 1;
    if (shell) shell.render({ step, index: ui.stepIndex, context: context() });
    else {
      $('lessonHeadline').textContent = step.headline;
      $('lessonPrompt').textContent = step.fallbackPrompt || step.childPrompt;
      Array.from($('stepTabs').children).forEach((tab, i) => tab.setAttribute('aria-current', i === ui.stepIndex ? 'step' : 'false'));
    }
    reset(step.preset);
  }

  function advance(seconds) {
    const before = sim.finished;
    K.stepExactSeconds(sim, seconds);
    if (!before && sim.finished) {
      stopClock();
      window.LabAudio?.play?.(sim.outcome === 'slid' ? 'clay' : 'tap');
    }
    drawFrame();
    if (!ui.running) drawPlayback();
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
    if (sim.finished) reset();
    if (!sim.t) {
      const id = { predict: 'launch', forces: 'forcesLaunch', challenge: 'challengeLaunch' }[currentStep().id];
      if (id) hints?.complete(id);
    }
    startClock();
  }

  function change(key, value) {
    cancelDrag(true);
    if (sim.initial[key] === value) return;
    reset({ ...sim.initial, [key]: value });
    const step = currentStep().id;
    if (step === 'challenge' && key === 'angle') hints?.complete('challengeAngle');
    if (step === 'angle' && key === 'angle') hints?.complete('angle');
    if (step === 'surface' && key !== 'angle') hints?.complete(key === 'm' ? 'weight' : 'surface');
    window.LabAudio?.play?.(key === 'm' ? 'metal' : 'tap');
  }

  function setAngle(deg) {
    if (!Number.isFinite(deg)) throw new RangeError('倾角应为有限数');
    change('angle', snap(deg));
  }
  function setSurface(name) {
    if (!Object.keys(K.SURFACES).includes(name)) throw new RangeError('请选择 aluminum、wood 或 sandpaper');
    change('surface', name);
  }
  function setBlockMass(mass) {
    if (![1, 2, 3].includes(mass)) throw new RangeError('请选择 1、2 或 3 kg 砝码');
    change('m', mass);
  }

  function point(event, target = $('labSvg'), lift = 0) {
    const p = $('labSvg').createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY - lift;
    return p.matrixTransform(target.getScreenCTM().inverse());
  }

  function hitBlock(event) {
    const hit = p => Math.abs(p.x) <= 56 && Math.abs(p.y + 34) <= 48;
    return hit(point(event, $('block'))) || (drag.lift && hit(point(event, $('block'), drag.lift)));
  }

  function releaseDrag() {
    const { owner, id } = drag;
    drag = null;
    if (owner.hasPointerCapture(id)) owner.releasePointerCapture(id);
    $('block').classList.remove('target');
    show('dragGhost', false);
    $('dragGhost').replaceChildren();
  }

  function cancelDrag(resume = false) {
    if (!drag) return;
    const { before } = drag;
    releaseDrag();
    sim = before.sim;
    ui.prediction = before.prediction;
    drawSetup();
    if (resume && before.running) startClock();
  }

  function startDrag(event) {
    const target = event.target.closest('[data-weight-mass], #angleKnob');
    if (!target || drag || event.button !== 0) return;
    event.preventDefault();
    const owner = target.ownerSVGElement;
    const before = { sim, running: ui.running, prediction: ui.prediction };
    owner.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, owner, before, start: point(event), moved: false };
    pause();
    if (target.dataset.weightMass) {
      drag.mass = Number(target.dataset.weightMass);
      drag.lift = event.pointerType === 'touch' ? 52 : 0;
      $('dragGhost').innerHTML = weight(drag.mass);
    }
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { start, before } = drag;
    const p = point(event);
    const dy = p.y - start.y;
    if (!drag.moved && Math.hypot(p.x - start.x, dy) < 5) return;
    drag.moved = true;
    if (drag.mass) {
      $('dragGhost').style.left = `${event.clientX}px`;
      $('dragGhost').style.top = `${event.clientY - drag.lift}px`;
      show('dragGhost', true);
      $('block').classList.toggle('target', !!hitBlock(event));
      return;
    }
    const sin = Math.sin(before.sim.rad) - dy / armLength;
    const angle = snap(Math.asin(clamp(sin, 0, 1)) * 180 / Math.PI);
    if (angle === sim.initial.angle) return;
    // 预览只换引用，拖回原角度时连原来的计时、猜想和结果一并恢复。
    const original = angle === before.sim.initial.angle;
    sim = original ? before.sim : K.createSimulation({ ...before.sim.initial, angle });
    ui.prediction = original ? before.prediction : null;
    drawSetup();
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type !== 'pointerup') return cancelDrag(true);
    moveDrag(event);
    const { mass, moved, before } = drag;
    if (mass && moved && !hitBlock(event)) return cancelDrag(true);
    const key = mass ? 'm' : 'angle';
    const value = mass || sim.initial.angle;
    if (value === before.sim.initial[key]) return cancelDrag(true);
    releaseDrag();
    sim = before.sim;
    change(key, value);
  }

  function handleKey(event) {
    if (drag) return;
    const target = event.target;
    if (target.dataset.weightMass && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      setBlockMass(Number(target.dataset.weightMass));
    }
    if (target.id !== 'angleKnob') return;
    const { angle } = sim.initial;
    const next = { ArrowUp: angle + 1, ArrowDown: angle - 1, ArrowLeft: angle - 1,
      ArrowRight: angle + 1, Home: 5, End: 45 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setAngle(next);
  }

  function bindControls() {
    bindTeaching();
    all('[data-view]').forEach(b => b.onclick = () => {
      const key = b.dataset.view;
      ui[key] = !ui[key];
      drawSetup();
    });
    all('[data-surface]').forEach(b => b.onclick = () => setSurface(b.dataset.surface));
    $('btnPlayPause').onclick = () => ui.running ? pause() : play();
    $('btnSlowMo').onclick = () => {
      ui.timeScale = defaultSlowMotion || ui.timeScale === .25 ? 1 : ui.timeScale / 2;
      defaultSlowMotion = false;
      drawPlayback();
    };
    $('btnReset').onclick = () => reset();
    $('btnAngleMinus').onclick = () => setAngle(sim.initial.angle - 1);
    $('btnAnglePlus').onclick = () => setAngle(sim.initial.angle + 1);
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
      ...sim, initial: { ...sim.initial }, mode: 'friction', stepIndex: ui.stepIndex, stepId: currentStep().id,
      running: ui.running, timeScale: ui.timeScale, ui: { ...ui }, prediction: ui.prediction,
      guideCollapsed: ui.collapsed, parentDrawerOpen: $('parentDrawer').open
    };
  }

  window.LabTextures?.applyProceduralTextures?.();
  buildInstruments();
  bindControls();
  selectLessonStep(0);
  window.__LAB__ = window.__FRICTION_LAB__ = {
    getSnapshot, selectLessonStep, setAngle, setSurface, setBlockMass,
    getHintState, setHintsEnabled, setGuideCollapsed,
    stepExactSeconds(seconds) { cancelDrag(); stopClock(); advance(seconds); return getSnapshot(); }
  };
})();
