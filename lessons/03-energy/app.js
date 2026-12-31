(function () {
  'use strict';

  const K = window.EnergyKernel;
  const lesson = window.EnergyLesson;
  const $ = id => document.getElementById(id);
  const all = selector => document.querySelectorAll(selector);
  const show = (id, visible) => $(id).toggleAttribute('hidden', !visible);
  const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  // 两把尺、虚线、轨面、车轮接触点和拖动共享同一投影，角度也按投影后的切线计算。
  const scaleX = 100, scaleY = 70;
  const X = x => 84 + x * scaleX;
  const Y = h => 355 - h * scaleY;
  const angle = x => -Math.atan(scaleY / scaleX * K.track(x, sim.initial.hHill).slope) * 180 / Math.PI;
  const limits = { h0: [1, 4], hHill: [.8, 3.6] };
  const snap = (key, value) => clamp(Math.round(value * 5) / 5, ...limits[key]);
  const ui = {
    stepIndex: 0, prediction: null, collapsed: false, hintsEnabled: true,
    showEnergy: false, showVelocity: false, running: false, timeScale: 1
  };
  const currentStep = () => lesson.STEPS[ui.stepIndex];
  let sim = K.createSimulation(currentStep().preset);
  let drag = null;
  let shell, hints, fallbackTimer, defaultSlowMotion;
  const playback = window.LabPlayback?.create?.({ advance, getScale: () => ui.timeScale, onHidden });

  function ruler(x, side) {
    return `<g transform="translate(${x} 0)">
      <rect x="-11" y="55" width="22" height="316" rx="5" fill="url(#aluminum)" stroke="#7f817d"/>
      <rect x="-11" y="55" width="22" height="316" rx="5" fill="url(#brushed)"/>
      <use href="#screw" y="64"/>
      ${repeat(41, i => {
        const y = Y(i / 10);
        const major = i % 10 === 0;
        // 右尺零刻线与平直轨面齐平，只将文字移到轨面上方。
        const labelY = side > 0 && i === 0 ? y - 10 : y + 5;
        return `<path d="M${side * 11} ${y}h${-side * (major ? 21 : i % 2 === 0 ? 12 : 7)}" stroke="#585348" stroke-width="${major ? 2 : 1}"/>` +
          (major ? `<text class="ruler-label" x="${side * 33}" y="${labelY}">${i / 10} m</text>` : '');
      })}
    </g>`;
  }

  let drawnHill, drawnMu;
  function drawTrack() {
    const { hHill, mu } = sim.initial;
    if (drawnHill === hHill && drawnMu === mu) return;
    drawnHill = hHill;
    drawnMu = mu;
    const railY = x => Y(K.track(x, hHill).y);
    // 各个拼接点恰好在采样网格上。用同一路径逐层绘制钢轨截面与毛毡。
    const path = 'M' + repeat(425, i => `${X(i / 40)},${railY(i / 40).toFixed(3)} `);
    $('trackGroup').innerHTML = `
      <defs><path id="rail" d="${path}"/></defs>
      <use href="#rail" y="10" stroke="#484944" stroke-width="18"/>
      <use href="#rail" y="9" stroke="url(#steel)" stroke-width="14"/>
      <use href="#rail" y="12" stroke="#414c53" stroke-width="4"/>
      <use href="#rail" y="10" stroke="#fcffff" stroke-width="1.5"/>
      <use href="#rail" y="4" stroke="${mu ? '#8b4e38' : '#899599'}" stroke-width="8"/>
      <use href="#rail" y="3" stroke="${mu ? '#d88860' : '#fbffff'}" stroke-width="${mu ? 5 : 3}" ${mu ? 'stroke-dasharray="1 6"' : ''}/>`;
    const posts = [.14, 1.18, 2.22, 3.15, 4.86, 5.91, 7, 8.09, 9.05];
    $('supports').innerHTML = posts.map((x, i) => {
      const top = railY(x) + 9;
      const wide = x === 7;
      const w = wide ? 17 : 10;
      const h = 369 - top;
      const prev = posts[i - 1];
      const brace = i && i !== 4 ? `M${X(prev)} ${railY(prev) + 15}L${X(x)} 363M${X(prev)} 363L${X(x)} ${top + 6}` : '';
      return `
        ${brace ? `<path d="${brace}" stroke="#754924" stroke-width="9"/><path d="${brace}" stroke="#dbaf63" stroke-width="5"/>` : ''}
        <g transform="translate(${X(x)} ${top})">
          <rect x="${-w}" width="${w * 2}" height="${h}" rx="4" fill="url(#${wide ? 'walnut' : 'gold'})" stroke="#69421e"/>
          <rect x="-5" width="10" height="${h}" fill="url(#aluminum)"/>
          <rect x="${-w - 5}" y="${h - 9}" width="${2 * w + 10}" height="12" rx="3" fill="url(#tube)" stroke="#7a5224"/>
          ${h > 40 ? '<use href="#screw" y="18"/>' : ''}
        </g>`;
    }).join('');
    $('hillKnob').setAttribute('transform', `translate(${X(7)} ${Y(hHill) + 48})`);
  }

  function drawHeights() {
    const { h0, hHill } = sim.initial;
    function marker(id, value, start, end, color, center, label) {
      const y = Y(value);
      return `<g fill="${color}">
        <path id="${id}" d="M${start} ${y}H${end}" stroke="${color}" stroke-width="2.4" stroke-dasharray="8 6"/>
        <circle cx="${id === 'startLine' ? start : end}" cy="${y}" r="5" stroke="#fffaf2" stroke-width="2"/>
        <rect x="${center - 61}" y="${y - 35}" width="122" height="29" rx="14" fill="#fffdf6" stroke="${color}"/>
        <text x="${center}" y="${y - 15}">${label} ${value.toFixed(1)} m</text>
      </g>`;
    }
    $('heightLines').innerHTML = marker('startLine', h0, 58, 1036, '#246c95', X(4), '起点') +
      marker('hillLine', hHill, X(7), 1036, '#ae492c', X(8.65), '山顶');
    for (const [name, id, key] of [['Start', 'cart', 'h0'], ['Hill', 'hillKnob', 'hHill']]) {
      const value = sim.initial[key];
      const [min, max] = limits[key];
      $(id).setAttribute('aria-valuenow', value);
      $(id).setAttribute('aria-valuetext', `${value.toFixed(1)} 米`);
      $(`btn${name}Minus`).disabled = value <= min;
      $(`btn${name}Plus`).disabled = value >= max;
      $(name === 'Start' ? 'startHeight' : 'hillHeight').textContent = `${value.toFixed(1)} m`;
    }
  }

  function weight(mass) {
    const w = 21 + 3 * mass;
    const h = 31 + 7 * mass;
    return `<g filter="url(#lift)">
      <path d="M${-w} ${-h}V-6a${w} 7 0 0 0 ${2 * w} 0V${-h}Z" fill="url(#gold)" stroke="#694910"/>
      <path d="M${-w} -12a${w} 7 0 0 0 ${2 * w} 0M${-w} -9a${w} 7 0 0 0 ${2 * w} 0" fill="none" stroke="#704b18" opacity=".6"/>
      <g transform="translate(0 ${-h})">
        <ellipse rx="${w}" ry="7.5" fill="url(#gilt)" stroke="#85611f"/>
        <ellipse rx="${w - 4}" ry="5.5" fill="none" stroke="#fff1b3"/>
        <rect x="-7" y="-13" width="14" height="14" rx="3" fill="url(#gold)"/>
        <rect x="-12" y="-19" width="24" height="11" rx="4" fill="url(#gold)" stroke="#896123"/>
        <ellipse cy="-19" rx="11.5" ry="4" fill="url(#gilt)" stroke="#926d2c"/>
      </g>
      <text y="${-h / 2 + 5}" fill="#483010">${mass} kg</text>
    </g>`;
  }

  function buildTray() {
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

  function drawFrame() {
    const { x, y, v } = sim.cart;
    const pose = `translate(${X(x)} ${Y(y)}) rotate(${angle(x)})`;
    $('cart').setAttribute('transform', pose);
    $('timerValue').textContent = `${sim.t.toFixed(2)} s`;
    const arrived = sim.outcome === 'cleared';
    $('labSvg').classList.toggle('arrived', arrived);
    $('finishLabel').textContent = arrived ? '触挡瞬间 · 定格' : sim.outcome === 'equal' ? '山顶 · 定格'
      : sim.finished ? (sim.initial.mu ? '小车停住了' : '回到起点') : '';
    if (ui.showVelocity) {
      $('speedValue').textContent = `${Math.abs(v).toFixed(2)} m/s`;
      const length = 12 + Math.abs(v) * 8;
      $('velocityArrow').setAttribute('transform', `${pose} scale(${v < 0 ? -1 : 1} 1) translate(43 -24)`);
      $('velocityArrow').setAttribute('d', Math.abs(v) < .05 || arrived ? '' : `M0 -3H${length - 11}V-9L${length} 0L${length - 11} 9V3H0Z`);
    }
    $('trail').innerHTML = ui.showVelocity ? sim.trail.map((p, i) =>
      `<circle cx="${X(p.x)}" cy="${Y(p.y) - 8}" r="4" fill="#238470" opacity="${(i + 1) / 20}"/>`).join('') : '';
    if (ui.showEnergy) {
      const { E0 } = sim.energy;
      $('totalEnergy').textContent = `${E0} J`;
      for (const key of ['Ep', 'Ek', 'Eth']) {
        $('bar' + key).style.height = `${clamp(sim.energy[key] / E0 * 100, 0, 100)}%`;
        $('value' + key).textContent = `${sim.energy[key].toFixed(1)} J`;
      }
    }
  }

  function drawSetup() {
    drawTrack();
    drawHeights();
    const { mu, m } = sim.initial;
    $('cartMass').textContent = `${m} kg`;
    $('cart').setAttribute('aria-label', `${m} kg 小车起点高度`);
    all('[data-weight-mass]').forEach(el => {
      const selected = Number(el.dataset.weightMass) === m;
      el.classList.toggle('selected', selected);
      pressed(el, selected);
    });
    $('frictionLever').setAttribute('aria-checked', String(!!mu));
    pressed($('btnSmooth'), !mu);
    pressed($('btnFelt'), !!mu);
    all('[data-view]').forEach(b => pressed(b, ui[b.dataset.view]));
    show('energyCard', ui.showEnergy);
    show('velocity', ui.showVelocity);
    drawFrame();
    drawPlayback();
  }

  function context() {
    return { ...ui, mode: 'energy', stepId: currentStep().id, initial: sim.initial, started: sim.t > 0,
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
    for (const id of ['stageHints', 'trayHint', 'leverHint']) show(id, ui.hintsEnabled);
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
    shell = window.LabLessonShell?.create?.({
      steps: lesson.STEPS, theory: lesson.THEORY, onStep: selectLessonStep,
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
        tab.onclick = () => selectLessonStep(index);
        $('stepTabs').appendChild(tab);
      });
    }
    const api = window.LabHints;
    hints = api?.create?.({ slug: lesson.SLUG, hints: lesson.HINTS, context, anchors: {
      guesses() {
        // 包围全部猜想，即使按钮折行也不描出单个答案。
        const boxes = Array.from(all('[data-predict]'), api.rectAnchor).filter(Boolean);
        if (!boxes.length) return null;
        const left = Math.min(...boxes.map(b => b.x - b.width / 2));
        const right = Math.max(...boxes.map(b => b.x + b.width / 2));
        const top = Math.min(...boxes.map(b => b.y - b.height / 2));
        const bottom = Math.max(...boxes.map(b => b.y + b.height / 2));
        return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
      },
      cart: () => api.svgAnchor($('cart'), 0, -25, 40),
      alongSlope: () => api.svgAnchor($('cart'), sim.initial.h0 > 3.4 ? 60 : -60, -25),
      knob: () => api.svgAnchor($('hillKnob'), 0, 0, 26),
      slideKnob: () => api.svgAnchor($('hillKnob'), 0, sim.initial.hHill > 3 ? 52 : -52),
      weight3: () => api.svgAnchor(document.querySelector('[data-weight-mass="3"]'), 0, -34, 32),
      lever: () => api.rectAnchor($('frictionLever')),
      play: () => api.rectAnchor($('btnPlayPause')),
      startControls: () => api.rectAnchor($('startControls'))
    } });
    setHintsEnabled(getHintState().enabled);
  }

  function drawFeedback() {
    const result = lesson.feedback(ui.stepIndex, sim, ui.prediction, ui.showEnergy);
    if (shell) shell.feedback(result, context());
    else {
      $('lessonFeedback').textContent = result;
      show('lessonFeedback', !!result);
      show('lessonPrompt', !result);
    }
  }

  function drawPlayback() {
    $('appShell').classList.toggle('running', ui.running);
    $('playIcon').setAttribute('d', ui.running ? 'M3 2H7V16H3ZM11 2H15V16H11Z' : 'M4 2L16 9L4 16Z');
    $('playText').textContent = ui.running ? '暂停' : sim.finished ? '再出发' : sim.t ? '继续' : '出发';
    $('slowText').textContent = ui.timeScale === 1 ? '慢放' : `${ui.timeScale}×`;
    pressed($('btnSlowMo'), ui.timeScale !== 1);
    drawFeedback();
    hints?.refresh();
  }

  function pause() {
    ui.running = false;
    playback?.stop();
    clearInterval(fallbackTimer);
    drawPlayback();
  }

  function onHidden() {
    cancelDrag();
    pause();
  }

  function reset(initial) {
    cancelDrag();
    pause();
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
    ui.showEnergy = step.showEnergy;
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
    const before = sim.outcome;
    K.stepExactSeconds(sim, seconds);
    if (!before && sim.outcome) {
      window.LabAudio?.play?.(sim.outcome === 'cleared' ? 'metal' : 'tap');
      drawFeedback();
    }
    if (sim.finished) pause();
    drawFrame();
    if (!ui.running) drawPlayback();
  }

  function play() {
    if (drag || ui.running || document.hidden || $('parentDrawer').open) return;
    if (sim.finished) reset();
    ui.running = true;
    if (!sim.t) {
      const id = { predict: 'launch', convert: 'convertLaunch', challenge: 'challengeLaunch' }[currentStep().id];
      if (id) hints?.complete(id);
    }
    drawPlayback();
    if (playback) playback.start();
    else fallbackTimer = setInterval(() => advance(.02 * ui.timeScale), 20);
  }

  function recordChange(key) {
    const step = currentStep().id;
    if (step === 'challenge' && key === 'h0') hints?.complete('challengeHeight');
    if (step === 'friction' && key === 'mu') hints?.complete('friction');
    if (step === 'height' && key !== 'mu') hints?.complete({ h0: 'start', hHill: 'hill', m: 'weight' }[key]);
    window.LabAudio?.play?.(key === 'm' ? 'metal' : 'tap');
  }

  function change(key, value) {
    cancelDrag(true);
    if (limits[key]) {
      if (!Number.isFinite(value)) throw new RangeError('高度应为有限数');
      value = snap(key, value);
    }
    if (sim.initial[key] === value) return;
    reset({ ...sim.initial, [key]: value });
    recordChange(key);
  }

  function setStartHeight(h0) { change('h0', h0); }
  function setHillHeight(hHill) { change('hHill', hHill); }
  function setCartMass(mass) {
    if (![1, 2, 3].includes(mass)) throw new RangeError('请选择 1、2 或 3 kg 砝码');
    change('m', mass);
  }
  function setFrictionMode(mode) {
    if (!['smooth', 'felt'].includes(mode)) throw new RangeError('请选择 smooth 或 felt');
    change('mu', mode === 'felt' ? .1 : 0);
  }

  // 砝码、指尖、车体可能分属不同 SVG，统一从视口坐标变换到目标的局部坐标。
  function point(event, target = $('labSvg'), lift = 0) {
    const p = $('labSvg').createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY - lift;
    return p.matrixTransform(target.getScreenCTM().inverse());
  }

  function hitCart(event) {
    const hit = p => Math.abs(p.x) <= 57 && Math.abs(p.y + 25) <= 48;
    return hit(point(event, $('cart'))) || (drag.lift && hit(point(event, $('cart'), drag.lift)));
  }

  function releaseDrag() {
    const active = drag;
    drag = null;
    if (active.owner.hasPointerCapture(active.id)) active.owner.releasePointerCapture(active.id);
    $('cart').classList.remove('target');
    show('dragGhost', false);
    $('dragGhost').replaceChildren();
    return active;
  }

  function cancelDrag(resume = false) {
    if (!drag) return;
    const { before } = releaseDrag();
    sim = before.sim;
    ui.prediction = before.prediction;
    drawSetup();
    if (resume && before.running) play();
  }

  function startDrag(event) {
    const target = event.target.closest('[data-weight-mass], #cart, #hillKnob, #frictionLever');
    if (!target || drag || event.button !== 0) return;
    event.preventDefault();
    const owner = target.ownerSVGElement || target;
    const key = target.dataset.weightMass ? 'm' : { cart: 'h0', hillKnob: 'hHill', frictionLever: 'mu' }[target.id];
    const before = { sim, running: ui.running, prediction: ui.prediction };
    owner.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, key, owner, before, start: point(event), moved: false };
    pause();
    if (key === 'm') {
      drag.mass = Number(target.dataset.weightMass);
      drag.lift = event.pointerType === 'touch' ? 52 : 0;
      $('dragGhost').innerHTML = weight(drag.mass);
    }
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { start, key, before } = drag;
    const p = point(event);
    const dx = p.x - start.x, dy = p.y - start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (key === 'm') {
      $('dragGhost').style.left = `${event.clientX}px`;
      $('dragGhost').style.top = `${event.clientY - drag.lift}px`;
      show('dragGhost', true);
      $('cart').classList.toggle('target', !!hitCart(event));
      return;
    }
    const base = before.sim.initial[key];
    let value;
    if (key === 'mu') value = Math.abs(dx) < 8 ? base : dx > 0 ? .1 : 0;
    else if (key === 'h0' && Math.abs(dx) > Math.abs(dy)) {
      const x = clamp(K.startX(base) + dx / scaleX, 0, 4);
      value = snap(key, K.track(x, sim.initial.hHill).y);
    } else value = snap(key, base - dy / scaleY);
    if (value === sim.initial[key]) return;
    // 拖动预览只替换引用，保留原时间、预测、能量与残影，直到有效松手才记入提示进度。
    sim = value === base ? before.sim : K.createSimulation({ ...before.sim.initial, [key]: value });
    ui.prediction = value === base ? before.prediction : null;
    drawSetup();
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type !== 'pointerup') return cancelDrag(true);
    moveDrag(event);
    const { key, moved, mass, before } = drag;
    if (key === 'm' || (key === 'mu' && !moved)) {
      if (key === 'm' && moved && !hitCart(event)) return cancelDrag(true);
      const value = key === 'm' ? mass : sim.initial.mu ? 0 : .1;
      if (value === before.sim.initial[key]) return cancelDrag(true);
      releaseDrag();
      change(key, value);
    } else {
      if (sim === before.sim) return cancelDrag(true);
      releaseDrag();
      recordChange(key);
      hints?.refresh();
    }
  }

  function handleKey(event) {
    if (drag) return;
    const target = event.target;
    if (target.dataset.weightMass && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      setCartMass(Number(target.dataset.weightMass));
      return;
    }
    const key = { cart: 'h0', hillKnob: 'hHill' }[target.id];
    if (!key) return;
    const [min, max] = limits[key];
    const value = sim.initial[key];
    const horizontal = key === 'h0' ? -.2 : .2;
    const next = { ArrowUp: value + .2, ArrowDown: value - .2, ArrowLeft: value - horizontal,
      ArrowRight: value + horizontal, Home: min, End: max }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    change(key, next);
  }

  function bindControls() {
    bindTeaching();
    all('[data-view]').forEach(button => button.onclick = () => {
      const key = button.dataset.view;
      ui[key] = !ui[key];
      drawSetup();
    });
    $('btnCloseEnergy').onclick = () => $('btnToggleEnergy').click();
    $('btnPlayPause').onclick = () => ui.running ? pause() : play();
    $('btnSlowMo').onclick = () => {
      ui.timeScale = defaultSlowMotion || ui.timeScale === .25 ? 1 : ui.timeScale / 2;
      defaultSlowMotion = false;
      drawPlayback();
    };
    $('btnReset').onclick = () => reset();
    $('btnSmooth').onclick = () => setFrictionMode('smooth');
    $('btnFelt').onclick = () => setFrictionMode('felt');
    // 手指和鼠标已在 pointerup 提交；原生按钮的键盘激活产生 detail = 0 的 click。
    $('frictionLever').onclick = event => { if (!event?.detail) change('mu', sim.initial.mu ? 0 : .1); };
    for (const [name, key] of [['Start', 'h0'], ['Hill', 'hHill']]) {
      $(`btn${name}Minus`).onclick = () => change(key, sim.initial[key] - .2);
      $(`btn${name}Plus`).onclick = () => change(key, sim.initial[key] + .2);
    }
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
    const { initial, t, cart, energy, outcome, peakHeight, finished, trail } = sim;
    return JSON.parse(JSON.stringify({
      t, running: ui.running, timeScale: ui.timeScale, stepIndex: ui.stepIndex, stepId: currentStep().id,
      ui, prediction: ui.prediction, guideCollapsed: ui.collapsed, parentDrawerOpen: $('parentDrawer').open,
      initial, cart, energy, outcome, peakHeight, finished, trail
    }));
  }

  window.LabTextures?.applyProceduralTextures?.();
  $('rulers').innerHTML = ruler(58, -1) + ruler(1036, 1);
  buildTray();
  bindControls();
  selectLessonStep(0);
  window.__LAB__ = window.__ENERGY_LAB__ = {
    getSnapshot, selectLessonStep, setStartHeight, setHillHeight, setCartMass, setFrictionMode,
    getHintState, setHintsEnabled, setGuideCollapsed,
    stepExactSeconds(seconds) { cancelDrag(); pause(); advance(seconds); return getSnapshot(); }
  };
})();
