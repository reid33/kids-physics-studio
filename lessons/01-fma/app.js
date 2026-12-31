/**
 * 主交互与高保真 SVG 渲染器：《为什么同样用力，轻车跑得更快？》
 * 融合五步循序渐进课程引导、儿童简短讲解、家长深度原理抽屉、拖拽砝码与实时物理仿真
 */
(function () {
  'use strict';

  const PK = window.PhysicsKernel;
  const LC = window.LessonContent;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const TRACK_X0 = 216;
  const TRACK_X1 = 1056;
  const PX_PER_M = (TRACK_X1 - TRACK_X0) / PK.TRACK_LENGTH_M; // 140 px/m
  const CART_WIDTH = 132;
  const CART_HEIGHT = 46;
  const WHEEL_R = 17;
  const MAX_CART_WEIGHTS = 3;
  const FORCE_MIN = 0;
  const FORCE_MAX = 6;

  const TRACK_LAYOUT = {
    A: {
      railY: 184,
      label: '蓝车',
      topGrad: 'url(#blueCartTop)',
      frontGrad: 'url(#blueCartFront)',
      stroke: '#275773',
      ghostStroke: '#4682A5',
      badgeBg: '#E6F2F8',
      badgeInk: '#255D7E'
    },
    B: {
      railY: 368,
      label: '橙车',
      topGrad: 'url(#coralCartTop)',
      frontGrad: 'url(#coralCartFront)',
      stroke: '#943D26',
      ghostStroke: '#C6664B',
      badgeBg: '#FBECE7',
      badgeInk: '#9C3E26'
    }
  };

  const sim = PK.createSimulation();
  const ui = {
    showForce: false,
    showVelocity: false,
    showChart: false,
    slowMoIndex: 0,
    slowMoSteps: [1.0, 0.5, 0.25],
    dragState: null,
    // 教学引导状态
    stepIndex: 0,
    prediction: null, // 'blue' | 'same' | 'coral'
    guideCollapsed: false,
    parentDrawerOpen: false,
    autoPauseAtT: null // 步骤 4“跑 1 秒停下细看”自动停表点
  };

  const accumulator = { value: 0 };
  let shell = null;
  let hints = null;
  let playback = null;
  let fallbackTimer = null;

  function playClink(type) {
    if (!window.LabAudio?.play) return;
    window.LabAudio.play(type === 'brass' ? 'metal' : type === 'remove' ? 'clay' : 'tap');
  }

  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function formatMass(m) {
    return (Number.isInteger(m) ? m.toFixed(0) : m.toFixed(1)) + ' kg';
  }

  function getSnapshot() {
    return {
      t: sim.t,
      running: sim.running,
      timeScale: sim.timeScale,
      syncForce: sim.syncForce,
      frictionEnabled: sim.frictionEnabled,
      surfaceId: sim.surfaceId,
      stepIndex: ui.stepIndex,
      stepId: LC.STEPS[ui.stepIndex].id,
      prediction: ui.prediction,
      guideCollapsed: ui.guideCollapsed,
      parentDrawerOpen: ui.parentDrawerOpen,
      ui: {
        showForce: ui.showForce,
        showVelocity: ui.showVelocity,
        showChart: ui.showChart
      },
      cartA: {
        mass: PK.getCartMass(sim.carts.A),
        weights: sim.carts.A.weights.slice(),
        pushForce: sim.carts.A.pushForce,
        frictionForce: sim.carts.A.frictionForce,
        netForce: sim.carts.A.netForce,
        a: sim.carts.A.a,
        v: sim.carts.A.v,
        x: sim.carts.A.x,
        finished: sim.carts.A.finished,
        finishTime: sim.carts.A.finishTime,
        motionState: sim.carts.A.motionState,
        ghostsCount: sim.carts.A.ghosts.length
      },
      cartB: {
        mass: PK.getCartMass(sim.carts.B),
        weights: sim.carts.B.weights.slice(),
        pushForce: sim.carts.B.pushForce,
        frictionForce: sim.carts.B.frictionForce,
        netForce: sim.carts.B.netForce,
        a: sim.carts.B.a,
        v: sim.carts.B.v,
        x: sim.carts.B.x,
        finished: sim.carts.B.finished,
        finishTime: sim.carts.B.finishTime,
        motionState: sim.carts.B.motionState,
        ghostsCount: sim.carts.B.ghosts.length
      }
    };
  }

  // ==================== 1. 绘制精密双轨 ====================
  function renderTracks() {
    ['A', 'B'].forEach(function (key) {
      const group = document.getElementById('trackGroup' + key);
      clearNode(group);
      const cfg = TRACK_LAYOUT[key];
      const y = cfg.railY;
      const trackLeft = 74;
      const trackRight = TRACK_X1 + CART_WIDTH + 40;
      const trackW = trackRight - trackLeft;

      svgEl('rect', {
        x: trackLeft + 6,
        y: y + 26,
        width: trackW - 8,
        height: 16,
        rx: 7,
        fill: 'rgba(54, 32, 12, 0.24)',
        filter: 'url(#softShadow)'
      }, group);

      svgEl('rect', {
        x: trackLeft - 6,
        y: y - 4,
        width: 14,
        height: 36,
        rx: 3,
        fill: 'url(#walnutGrad)',
        stroke: '#4A2C17',
        'stroke-width': 1
      }, group);
      svgEl('rect', {
        x: trackRight - 8,
        y: y - 4,
        width: 14,
        height: 36,
        rx: 3,
        fill: 'url(#walnutGrad)',
        stroke: '#4A2C17',
        'stroke-width': 1
      }, group);

      svgEl('rect', { x: trackLeft + 10, y: y + 29, width: 22, height: 6, rx: 3, fill: '#2B2926' }, group);
      svgEl('rect', { x: trackRight - 32, y: y + 29, width: 22, height: 6, rx: 3, fill: '#2B2926' }, group);

      let deckFill = 'url(#aluDeckGrad)';
      if (sim.frictionEnabled) {
        deckFill = sim.surfaceId === 'sandpaper' ? 'url(#sandTrackGrad)' : 'url(#woodTrackGrad)';
      }

      svgEl('polygon', {
        points:
          (trackLeft + 4) + ',' + (y - 12) + ' ' +
          (trackRight - 4) + ',' + (y - 12) + ' ' +
          trackRight + ',' + (y + 6) + ' ' +
          trackLeft + ',' + (y + 6),
        fill: deckFill,
        stroke: sim.frictionEnabled ? '#7A5B3C' : '#A9ABA7',
        'stroke-width': 1
      }, group);

      if (sim.frictionEnabled && sim.surfaceId === 'sandpaper') {
        svgEl('polygon', {
          points:
            (trackLeft + 4) + ',' + (y - 12) + ' ' +
            (trackRight - 4) + ',' + (y - 12) + ' ' +
            trackRight + ',' + (y + 6) + ' ' +
            trackLeft + ',' + (y + 6),
          fill: 'url(#sandGrainPat)'
        }, group);
      }

      svgEl('line', {
        x1: trackLeft + 14,
        y1: y - 5,
        x2: trackRight - 22,
        y2: y - 5,
        stroke: sim.frictionEnabled ? 'rgba(60,38,18,0.28)' : 'rgba(92,98,104,0.28)',
        'stroke-width': 2
      }, group);
      svgEl('line', {
        x1: trackLeft + 10,
        y1: y + 1,
        x2: trackRight - 18,
        y2: y + 1,
        stroke: sim.frictionEnabled ? 'rgba(60,38,18,0.22)' : 'rgba(92,98,104,0.22)',
        'stroke-width': 2
      }, group);

      svgEl('rect', {
        x: trackLeft,
        y: y + 6,
        width: trackW,
        height: 24,
        rx: 2,
        fill: 'url(#rulerLipGrad)',
        stroke: '#9E998F',
        'stroke-width': 1
      }, group);

      const totalSub = PK.TRACK_LENGTH_M * 10;
      for (let i = 0; i <= totalSub; i++) {
        const xm = i / 10;
        const tx = TRACK_X0 + xm * PX_PER_M;
        const isMajor = i % 10 === 0;
        const isHalf = i % 5 === 0 && !isMajor;
        const tickH = isMajor ? 10 : isHalf ? 7 : 4;
        svgEl('line', {
          x1: tx,
          y1: y + 6,
          x2: tx,
          y2: y + 6 + tickH,
          stroke: isMajor ? '#3E3730' : '#7D756B',
          'stroke-width': isMajor ? 1.5 : 0.9
        }, group);

        if (isMajor) {
          const txt = svgEl('text', {
            x: tx,
            y: y + 26,
            'text-anchor': 'middle',
            class: 'ruler-label'
          }, group);
          txt.textContent = xm + ' m';
        }
      }

      svgEl('line', {
        x1: TRACK_X1,
        y1: y - 12,
        x2: TRACK_X1,
        y2: y + 6,
        stroke: 'rgba(205, 84, 58, 0.48)',
        'stroke-width': 2,
        'stroke-dasharray': '3 2'
      }, group);

      const stopX = TRACK_X1 + CART_WIDTH + 6;
      svgEl('rect', {
        x: stopX + 10,
        y: y - 34,
        width: 12,
        height: 36,
        rx: 2,
        fill: 'url(#brassCylGrad)',
        stroke: '#6D501C',
        'stroke-width': 1
      }, group);
      svgEl('rect', { x: stopX - 1, y: y - 24, width: 14, height: 8, rx: 2, fill: 'url(#steelRodGrad)' }, group);
      svgEl('rect', { x: stopX - 8, y: y - 31, width: 9, height: 22, rx: 3, fill: '#2D2E32', stroke: '#16171A', 'stroke-width': 1 }, group);

      svgEl('rect', {
        x: trackLeft + 10,
        y: y - 36,
        width: 14,
        height: 38,
        rx: 2,
        fill: 'url(#brassCylGrad)',
        stroke: '#6D501C',
        'stroke-width': 1
      }, group);
      svgEl('rect', {
        x: trackLeft + 22,
        y: y - 26,
        width: stopX - (trackLeft + 12),
        height: 5,
        rx: 2.5,
        fill: 'url(#steelRodGrad)',
        opacity: 0.72
      }, group);
    });
  }

  // ==================== 2. 黄铜砝码 ====================
  function drawBrassWeight(parent, cx, bottomY, mass, interactiveMeta, styleOpts) {
    const isOneKg = mass >= 0.9;
    const w = isOneKg ? 42 : 34;
    const h = isOneKg ? 38 : 26;
    const topY = bottomY - h;
    const cylGrad = (styleOpts && styleOpts.cylGrad) || 'url(#brassCylGrad)';
    const topGrad = (styleOpts && styleOpts.topGrad) || 'url(#brassTopGrad)';
    const attrs = {};
    if (interactiveMeta) attrs.class = 'weight-draggable';
    const g = svgEl('g', attrs, parent);

    if (interactiveMeta) {
      g.setAttribute('data-weight-mass', String(mass));
      g.setAttribute('data-weight-source', interactiveMeta.source);
      if (interactiveMeta.index !== undefined) {
        g.setAttribute('data-weight-index', String(interactiveMeta.index));
      }
    }

    svgEl('ellipse', { cx: cx, cy: bottomY + 1, rx: w * 0.54, ry: 5, fill: 'rgba(42, 24, 8, 0.28)' }, g);

    svgEl('path', {
      d:
        'M ' + (cx - w / 2) + ' ' + topY +
        ' L ' + (cx - w / 2) + ' ' + (bottomY - 4) +
        ' A ' + (w / 2) + ' 5.5 0 0 0 ' + (cx + w / 2) + ' ' + (bottomY - 4) +
        ' L ' + (cx + w / 2) + ' ' + topY + ' Z',
      fill: cylGrad,
      stroke: '#6F5320',
      'stroke-width': 1
    }, g);

    svgEl('ellipse', {
      cx: cx,
      cy: topY,
      rx: w / 2,
      ry: 5.5,
      fill: topGrad,
      stroke: '#8D6C2C',
      'stroke-width': 0.9
    }, g);

    const neckW = isOneKg ? 11 : 9;
    const knobW = isOneKg ? 19 : 16;
    svgEl('rect', { x: cx - neckW / 2, y: topY - 8, width: neckW, height: 8, rx: 2, fill: cylGrad }, g);
    svgEl('ellipse', {
      cx: cx,
      cy: topY - 9,
      rx: knobW / 2,
      ry: 4.2,
      fill: topGrad,
      stroke: '#7E5E24',
      'stroke-width': 0.9
    }, g);

    const label = svgEl('text', {
      x: cx,
      y: topY + h * 0.62,
      'text-anchor': 'middle',
      fill: '#3A280C',
      'font-size': isOneKg ? '11.5' : '10.5',
      'font-weight': '800',
      'pointer-events': 'none'
    }, g);
    label.textContent = isOneKg ? '1 kg' : '0.5 kg';

    return g;
  }

  // 拖拽幽灵使用独立唯一渐变 ID，绝不克隆 #labSvg 的 <defs>，避免 Safari/WebKit 因重复 ID 销毁导致小车滤镜与渐变失效隐身。
  function buildDragGhostHtml(mass) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '70');
    svg.setAttribute('height', '74');
    svg.setAttribute('viewBox', '0 0 70 74');
    const defs = svgEl('defs', null, svg);

    const cyl = svgEl('linearGradient', { id: 'ghostBrassCylGrad', x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
    [['0%', '#7D6129'], ['22%', '#CFA957'], ['44%', '#F6E2A1'], ['68%', '#BE9541'], ['90%', '#8D6C2D'], ['100%', '#6A4F1E']]
      .forEach(function (pair) { svgEl('stop', { offset: pair[0], 'stop-color': pair[1] }, cyl); });

    const top = svgEl('linearGradient', { id: 'ghostBrassTopGrad', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
    [['0%', '#F9E9B4'], ['50%', '#D4AE59'], ['100%', '#9A7630']]
      .forEach(function (pair) { svgEl('stop', { offset: pair[0], 'stop-color': pair[1] }, top); });

    drawBrassWeight(svg, 35, 62, mass, null, {
      cylGrad: 'url(#ghostBrassCylGrad)',
      topGrad: 'url(#ghostBrassTopGrad)'
    });
    return svg.outerHTML;
  }

  function renderTrayWeights() {
    const layer = document.getElementById('trayWeightsLayer');
    clearNode(layer);
    drawBrassWeight(layer, 68, 72, 0.5, { source: 'tray', index: 0 });
    drawBrassWeight(layer, 154, 72, 1.0, { source: 'tray', index: 1 });
  }

  // ==================== 3. 恒力弹簧推力器 ====================
  function renderPusher(key) {
    const layer = document.getElementById('pusherLayer' + key);
    clearNode(layer);
    const cart = sim.carts[key];
    const cfg = TRACK_LAYOUT[key];
    const cartLeftX = TRACK_X0 + cart.x * PX_PER_M;
    const cy = cfg.railY - 24;

    const forceRatio = cart.pushForce / FORCE_MAX;
    const housingW = 82;
    const plungerGap = cart.pushForce > 0 ? 12 : 20;
    const housingRight = cartLeftX - plungerGap;
    const housingLeft = housingRight - housingW;

    const g = svgEl('g', {}, layer);

    if (cart.pushForce > 0) {
      svgEl('rect', { x: housingRight, y: cy - 3.5, width: plungerGap - 2, height: 7, rx: 2, fill: 'url(#steelRodGrad)' }, g);
      svgEl('rect', { x: cartLeftX - 5, y: cy - 9, width: 5, height: 18, rx: 2, fill: '#3A3A3D' }, g);
    }

    svgEl('rect', {
      x: housingLeft - 8,
      y: cy + 9,
      width: housingW + 14,
      height: 12,
      rx: 3,
      fill: 'url(#brassHorizGrad)',
      stroke: '#6D501C',
      'stroke-width': 1
    }, g);

    svgEl('rect', {
      x: housingLeft,
      y: cy - 12,
      width: housingW,
      height: 22,
      rx: 4,
      fill: '#EFEAE0',
      stroke: '#8D6C2C',
      'stroke-width': 1.6
    }, g);

    const springStart = housingLeft + 6;
    const springSpan = 34 - forceRatio * 10;
    const coils = 6;
    let d = 'M ' + springStart + ' ' + (cy - 1);
    for (let i = 0; i < coils; i++) {
      const sx1 = springStart + ((i + 0.25) / coils) * springSpan;
      const sx2 = springStart + ((i + 0.75) / coils) * springSpan;
      d += ' L ' + sx1.toFixed(1) + ' ' + (cy - 8) + ' L ' + sx2.toFixed(1) + ' ' + (cy + 6);
    }
    d += ' L ' + (springStart + springSpan).toFixed(1) + ' ' + (cy - 1);
    svgEl('path', {
      d: d,
      fill: 'none',
      stroke: '#4B5056',
      'stroke-width': 2.1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }, g);

    svgEl('rect', {
      x: housingLeft + 44,
      y: cy - 9,
      width: 32,
      height: 16,
      rx: 3,
      fill: '#FFFDF8',
      stroke: '#B99C63',
      'stroke-width': 1
    }, g);

    const fTxt = svgEl('text', {
      x: housingLeft + 60,
      y: cy + 3,
      'text-anchor': 'middle',
      fill: cart.pushForce > 0 ? '#B7432B' : '#8A7F72',
      'font-size': '11.5',
      'font-weight': '800'
    }, g);
    fTxt.textContent = cart.pushForce + ' N';

    svgEl('rect', {
      x: housingLeft - 14,
      y: cy - 6,
      width: 10,
      height: 12,
      rx: 2,
      fill: 'url(#brassHorizGrad)',
      stroke: '#6D501C',
      'stroke-width': 0.9
    }, g);
  }

  // ==================== 4. 立体小车与旋转车轮 ====================
  function drawWheel(parent, cx, cy, angleRad) {
    const g = svgEl('g', { transform: 'translate(' + cx.toFixed(2) + ',' + cy.toFixed(2) + ')' }, parent);
    svgEl('circle', { r: WHEEL_R, fill: 'url(#tireGrad)', stroke: '#15171A', 'stroke-width': 1.2 }, g);
    svgEl('circle', { r: WHEEL_R - 4.5, fill: '#3A3E44', stroke: '#8E969E', 'stroke-width': 1.4 }, g);
    const deg = (angleRad * 180) / Math.PI;
    const spokes = svgEl('g', { transform: 'rotate(' + deg.toFixed(2) + ')' }, g);
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 * Math.PI) / 180;
      svgEl('line', {
        x1: 0,
        y1: 0,
        x2: (Math.cos(a) * (WHEEL_R - 5.2)).toFixed(2),
        y2: (Math.sin(a) * (WHEEL_R - 5.2)).toFixed(2),
        stroke: '#C8CFD6',
        'stroke-width': 2.2,
        'stroke-linecap': 'round'
      }, spokes);
    }
    svgEl('circle', { r: 4.5, fill: 'url(#hubGrad)', stroke: '#4A5058', 'stroke-width': 0.9 }, g);
  }

  function renderCart(key) {
    const layer = document.getElementById('cartLayer' + key);
    clearNode(layer);
    const cart = sim.carts[key];
    const cfg = TRACK_LAYOUT[key];
    const mass = PK.getCartMass(cart);

    const x = TRACK_X0 + cart.x * PX_PER_M;
    const railY = cfg.railY;
    const wheelCy = railY - WHEEL_R + 1;
    const bodyBottom = wheelCy + 2;
    const bodyTop = bodyBottom - CART_HEIGHT;

    const g = svgEl('g', { class: 'cart-body-group' }, layer);

    svgEl('ellipse', {
      cx: x + CART_WIDTH / 2,
      cy: railY + 1,
      rx: CART_WIDTH * 0.52,
      ry: 5.5,
      fill: 'rgba(42, 24, 8, 0.25)'
    }, g);

    if (ui.dragState && ui.dragState.overCart === key) {
      svgEl('rect', {
        x: x - 10,
        y: bodyTop - 44,
        width: CART_WIDTH + 20,
        height: CART_HEIGHT + 52,
        rx: 14,
        class: 'cart-drop-highlight'
      }, g);
    }

    svgEl('polygon', {
      points:
        (x + 8) + ',' + (bodyTop - 11) + ' ' +
        (x + CART_WIDTH - 8) + ',' + (bodyTop - 11) + ' ' +
        (x + CART_WIDTH) + ',' + bodyTop + ' ' +
        x + ',' + bodyTop,
      fill: cfg.topGrad,
      stroke: cfg.stroke,
      'stroke-width': 1
    }, g);

    svgEl('polygon', {
      points:
        (x + 15) + ',' + (bodyTop - 7) + ' ' +
        (x + CART_WIDTH - 15) + ',' + (bodyTop - 7) + ' ' +
        (x + CART_WIDTH - 10) + ',' + (bodyTop + 2) + ' ' +
        (x + 10) + ',' + (bodyTop + 2),
      fill: 'url(#walnutTrayGrad)',
      stroke: '#4A2C17',
      'stroke-width': 1
    }, g);

    const count = cart.weights.length;
    if (count > 0) {
      const slotSpan = count === 1 ? 0 : count === 2 ? 44 : 36;
      const startCx = x + CART_WIDTH / 2 - ((count - 1) * slotSpan) / 2;
      for (let i = 0; i < count; i++) {
        drawBrassWeight(g, startCx + i * slotSpan, bodyTop + 3, cart.weights[i], {
          source: key,
          index: i
        });
      }
    }

    svgEl('rect', {
      x: x,
      y: bodyTop,
      width: CART_WIDTH,
      height: CART_HEIGHT,
      rx: 8,
      fill: cfg.frontGrad,
      stroke: cfg.stroke,
      'stroke-width': 1.2
    }, g);

    svgEl('line', {
      x1: x + 7,
      y1: bodyTop + 1.5,
      x2: x + CART_WIDTH - 7,
      y2: bodyTop + 1.5,
      stroke: 'rgba(255, 255, 255, 0.42)',
      'stroke-width': 1.6,
      'stroke-linecap': 'round'
    }, g);

    const badgeW = 54;
    const badgeH = 20;
    const badgeX = x + CART_WIDTH / 2 - badgeW / 2;
    const badgeY = bodyTop + 11;
    svgEl('rect', {
      x: badgeX,
      y: badgeY,
      width: badgeW,
      height: badgeH,
      rx: 10,
      fill: 'rgba(255, 253, 249, 0.9)',
      stroke: 'rgba(45, 38, 31, 0.14)',
      'stroke-width': 1
    }, g);
    const mTxt = svgEl('text', {
      x: x + CART_WIDTH / 2,
      y: badgeY + 14.5,
      'text-anchor': 'middle',
      fill: cfg.badgeInk,
      class: 'cart-tag-text'
    }, g);
    mTxt.textContent = formatMass(mass);

    const wheelAngle = (cart.x * PX_PER_M) / WHEEL_R;
    drawWheel(g, x + 28, wheelCy, wheelAngle);
    drawWheel(g, x + CART_WIDTH - 28, wheelCy, wheelAngle);
  }

  // ==================== 5. 残影与矢量标注 ====================
  function renderGhosts(key) {
    const layer = document.getElementById('ghostLayer' + key);
    clearNode(layer);
    if (!ui.showVelocity) return;

    const cart = sim.carts[key];
    const cfg = TRACK_LAYOUT[key];
    const railY = cfg.railY;
    const bodyBottom = railY - WHEEL_R + 3;
    const bodyTop = bodyBottom - CART_HEIGHT;

    for (let i = 0; i < cart.ghosts.length; i++) {
      const gh = cart.ghosts[i];
      const gx = TRACK_X0 + gh.x * PX_PER_M;
      const alpha = Math.max(0.24, 0.55 - (cart.ghosts.length - 1 - i) * 0.06);
      const gg = svgEl('g', { opacity: alpha.toFixed(2) }, layer);

      svgEl('rect', {
        x: gx,
        y: bodyTop,
        width: CART_WIDTH,
        height: CART_HEIGHT,
        rx: 8,
        fill: 'none',
        stroke: cfg.ghostStroke,
        'stroke-width': 1.5,
        'stroke-dasharray': '4 3'
      }, gg);
      svgEl('circle', {
        cx: gx + 28,
        cy: railY - WHEEL_R + 1,
        r: WHEEL_R - 1,
        fill: 'none',
        stroke: cfg.ghostStroke,
        'stroke-width': 1.2,
        'stroke-dasharray': '3 3'
      }, gg);
      svgEl('circle', {
        cx: gx + CART_WIDTH - 28,
        cy: railY - WHEEL_R + 1,
        r: WHEEL_R - 1,
        fill: 'none',
        stroke: cfg.ghostStroke,
        'stroke-width': 1.2,
        'stroke-dasharray': '3 3'
      }, gg);

      const cartNowX = TRACK_X0 + cart.x * PX_PER_M;
      if (cartNowX - gx > 88) {
        const tLbl = svgEl('text', {
          x: gx + CART_WIDTH / 2,
          y: bodyTop - 6,
          'text-anchor': 'middle',
          fill: cfg.ghostStroke,
          'font-size': '11',
          'font-weight': '700'
        }, gg);
        tLbl.textContent = gh.t.toFixed(1) + 's';
      }
    }
  }

  function drawCrispArrow(parent, x1, y, length, direction, color, strokeW) {
    if (length < 8) return;
    const x2 = x1 + direction * length;
    const headLen = 13;
    const headW = 8;
    const lineEnd = x2 - direction * (headLen - 2);

    svgEl('line', { x1: x1, y1: y, x2: lineEnd, y2: y, stroke: color, 'stroke-width': strokeW, 'stroke-linecap': 'round' }, parent);
    svgEl('polygon', {
      points:
        x2 + ',' + y + ' ' +
        (x2 - direction * headLen) + ',' + (y - headW) + ' ' +
        (x2 - direction * headLen) + ',' + (y + headW),
      fill: color
    }, parent);
  }

  function renderOverlays(key) {
    const layer = document.getElementById('overlayLayer' + key);
    clearNode(layer);
    const cart = sim.carts[key];
    const cfg = TRACK_LAYOUT[key];
    const x = TRACK_X0 + cart.x * PX_PER_M;
    const railY = cfg.railY;
    const bodyTop = railY - WHEEL_R + 3 - CART_HEIGHT;

    if (ui.showForce) {
      const fY = bodyTop + 23;
      if (cart.pushForce > 0 && !cart.finished) {
        const fLen = Math.min(138, 34 + cart.pushForce * 20);
        const startX = x + CART_WIDTH + 8;
        const maxRight = 1265;
        const clampedLen = Math.max(24, Math.min(fLen, maxRight - startX));
        drawCrispArrow(layer, startX, fY, clampedLen, 1, '#D95B43', 5);

        const labelX = Math.min(startX + 4, 1170);
        const fLbl = svgEl('text', {
          x: labelX,
          y: fY - 11,
          'text-anchor': 'start',
          class: 'vector-label-force'
        }, layer);
        fLbl.textContent = '推力 F = ' + cart.pushForce + ' N';
      }

      if (sim.frictionEnabled && cart.frictionForce > 0.001 && !cart.finished) {
        const frLen = Math.min(110, 26 + cart.frictionForce * 20);
        const frStart = x + CART_WIDTH * 0.56;
        const frY = railY + 2;
        drawCrispArrow(layer, frStart, frY, frLen, -1, '#9E6B34', 4.2);

        const kindTxt = cart.motionState === 'static-hold' ? '静摩擦' : '滑动摩擦';
        const pillCenterX = Math.max(150, frStart - frLen * 0.45);
        const pillY = railY + 46;
        svgEl('rect', {
          x: pillCenterX - 60,
          y: pillY - 13,
          width: 120,
          height: 20,
          rx: 10,
          fill: 'rgba(252, 245, 234, 0.94)',
          stroke: 'rgba(158, 107, 52, 0.42)',
          'stroke-width': 1
        }, layer);
        const frLbl = svgEl('text', {
          x: pillCenterX,
          y: pillY + 1,
          'text-anchor': 'middle',
          class: 'vector-label-friction'
        }, layer);
        frLbl.textContent = kindTxt + ' ' + cart.frictionForce.toFixed(2) + ' N';
      }
    }

    const showHoldBadge =
      sim.frictionEnabled && cart.motionState === 'static-hold' && cart.pushForce > 0 && sim.t > 0 && !cart.finished;

    if (ui.showVelocity) {
      const vNow = cart.finished ? cart.finishVelocity : cart.v;
      const baseLift = cart.weights.length > 0 ? 50 : 24;
      const vY = bodyTop - baseLift;
      const startX = x + 14;
      const vLen = Math.min(200, vNow * 28);

      if (vLen >= 10) {
        drawCrispArrow(layer, startX, vY, vLen, 1, '#2B8A78', 4.5);
      }

      const vLblX = showHoldBadge
        ? Math.min(x + CART_WIDTH + 12, 1140)
        : Math.min(startX + Math.max(vLen, 42) * 0.5, 1185);
      const vLblY = showHoldBadge ? bodyTop - 12 : vY - 10;
      const vLbl = svgEl('text', {
        x: vLblX,
        y: vLblY,
        'text-anchor': showHoldBadge ? 'start' : 'middle',
        class: 'vector-label-vel'
      }, layer);
      vLbl.textContent = '速度 v = ' + vNow.toFixed(2) + ' m/s';
    }

    if (cart.finished && cart.finishTime !== null) {
      const pillX = TRACK_X1 - 8;
      const pillY = bodyTop - 16;
      svgEl('rect', {
        x: pillX - 52,
        y: pillY - 15,
        width: 104,
        height: 22,
        rx: 11,
        fill: cfg.badgeBg,
        stroke: cfg.stroke,
        'stroke-width': 1
      }, layer);
      const finTxt = svgEl('text', {
        x: pillX,
        y: pillY,
        'text-anchor': 'middle',
        fill: cfg.badgeInk,
        class: 'status-callout'
      }, layer);
      finTxt.textContent = '到达 ' + cart.finishTime.toFixed(2) + ' s';
    } else if (showHoldBadge) {
      const pillX = x + CART_WIDTH / 2;
      const pillY = bodyTop - (cart.weights.length > 0 ? 48 : 22);
      svgEl('rect', {
        x: pillX - 66,
        y: pillY - 15,
        width: 132,
        height: 22,
        rx: 11,
        fill: '#F9EFE0',
        stroke: '#B57B3A',
        'stroke-width': 1
      }, layer);
      const holdTxt = svgEl('text', {
        x: pillX,
        y: pillY,
        'text-anchor': 'middle',
        fill: '#8A541C',
        class: 'status-callout'
      }, layer);
      holdTxt.textContent = '推力不足，尚未启动';
    }
  }

  // ==================== 6. 绘制 v-t 图表 ====================
  function renderChart() {
    if (!ui.showChart) return;
    const svg = document.getElementById('vtChartSvg');
    clearNode(svg);

    const padL = 42;
    const padR = 18;
    const padT = 18;
    const padB = 38;
    const plotW = 380 - padL - padR;
    const plotH = 185 - padT - padB;

    const maxT = Math.max(3.0, Math.ceil(sim.t + 0.2));
    let maxV = 6.0;
    for (let i = 0; i < sim.history.length; i++) {
      maxV = Math.max(maxV, sim.history[i].vA, sim.history[i].vB);
    }
    maxV = Math.ceil(maxV / 2) * 2;

    for (let g = 0; g <= 3; g++) {
      const gy = padT + (plotH * g) / 3;
      const vTick = ((3 - g) / 3) * maxV;
      svgEl('line', {
        x1: padL,
        y1: gy,
        x2: padL + plotW,
        y2: gy,
        stroke: 'rgba(130, 112, 92, 0.16)',
        'stroke-width': 1
      }, svg);
      const lbl = svgEl('text', {
        x: padL - 7,
        y: gy + 4,
        'text-anchor': 'end',
        fill: '#7A6F63',
        'font-size': '10.5'
      }, svg);
      lbl.textContent = vTick.toFixed(0);
    }

    svgEl('line', { x1: padL, y1: padT, x2: padL, y2: padT + plotH, stroke: '#7B6F62', 'stroke-width': 1.4 }, svg);
    svgEl('line', { x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH, stroke: '#7B6F62', 'stroke-width': 1.4 }, svg);

    const xUnit = svgEl('text', { x: padL + plotW / 2, y: padT + plotH + 31, 'text-anchor': 'middle', fill: '#6F6357', 'font-size': '10.5' }, svg);
    xUnit.textContent = '时间 t (s)';
    const yUnit = svgEl('text', { x: padL + 4, y: padT - 4, fill: '#6F6357', 'font-size': '10.5' }, svg);
    yUnit.textContent = '速度 v (m/s)';

    for (let ti = 0; ti <= 3; ti++) {
      const tVal = (ti / 3) * maxT;
      const tx = padL + (ti / 3) * plotW;
      const tLbl = svgEl('text', { x: tx, y: padT + plotH + 14, 'text-anchor': 'middle', fill: '#7A6F63', 'font-size': '10.5' }, svg);
      tLbl.textContent = tVal.toFixed(1);
    }

    function plotSeries(field, color) {
      if (sim.history.length < 2) return;
      let pts = '';
      for (let i = 0; i < sim.history.length; i++) {
        const pt = sim.history[i];
        const px = padL + (pt.t / maxT) * plotW;
        const py = padT + plotH - (pt[field] / maxV) * plotH;
        pts += px.toFixed(1) + ',' + py.toFixed(1) + ' ';
      }
      svgEl('polyline', {
        points: pts.trim(),
        fill: 'none',
        stroke: color,
        'stroke-width': 2.6,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }, svg);

      const last = sim.history[sim.history.length - 1];
      svgEl('circle', {
        cx: padL + (last.t / maxT) * plotW,
        cy: padT + plotH - (last[field] / maxV) * plotH,
        r: 4,
        fill: color,
        stroke: '#fff',
        'stroke-width': 1.5
      }, svg);
    }

    plotSeries('vB', '#D5694B');
    plotSeries('vA', '#3F84AB');

    const mA = PK.getCartMass(sim.carts.A);
    const mB = PK.getCartMass(sim.carts.B);
    const dynA = PK.evaluateCartDynamics(sim.carts.A, sim.frictionEnabled, sim.surfaceId);
    const dynB = PK.evaluateCartDynamics(sim.carts.B, sim.frictionEnabled, sim.surfaceId);

    document.getElementById('metricLabelA').textContent = '蓝车 · ' + formatMass(mA);
    document.getElementById('metricLabelB').textContent = '橙车 · ' + formatMass(mB);
    document.getElementById('metricAccA').textContent = (sim.carts.A.finished ? (sim.carts.A.pushForce / mA) : dynA.a).toFixed(2);
    document.getElementById('metricAccB').textContent = (sim.carts.B.finished ? (sim.carts.B.pushForce / mB) : dynB.a).toFixed(2);
    document.getElementById('metricVelA').textContent = (sim.carts.A.finished ? sim.carts.A.finishVelocity : sim.carts.A.v).toFixed(2);
    document.getElementById('metricVelB').textContent = (sim.carts.B.finished ? sim.carts.B.finishVelocity : sim.carts.B.v).toFixed(2);
  }

  // ==================== 7. 五步课程引导、透明提示与家长抽屉 ====================
  function hintContext() {
    const step = LC.STEPS[ui.stepIndex];
    return {
      mode: 'fma',
      stepId: step.id,
      running: sim.running,
      dragging: !!ui.dragState,
      drawerOpen: ui.parentDrawerOpen,
      started: sim.t > 0,
      prediction: ui.prediction,
      collapsed: ui.guideCollapsed,
      canPredict: !!shell,
      syncForce: sim.syncForce,
      forceB: sim.carts.B.pushForce,
      weightsBCount: sim.carts.B.weights.length,
      showChart: ui.showChart
    };
  }

  function groupAnchor(selector) {
    const boxes = Array.from(document.querySelectorAll(selector))
      .map(el => el.getBoundingClientRect())
      .filter(r => r.width > 0 && r.height > 0);
    if (!boxes.length) return null;
    const left = Math.min(...boxes.map(r => r.left));
    const right = Math.max(...boxes.map(r => r.right));
    const top = Math.min(...boxes.map(r => r.top));
    const bottom = Math.max(...boxes.map(r => r.bottom));
    return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
  }

  function syncHintsClass() {
    const enabled = hints ? hints.getState().enabled : true;
    document.body.classList.toggle('hints-off', !enabled);
    if (shell) shell.switches({ hintsEnabled: enabled, collapsed: ui.guideCollapsed });
  }

  function getHintState() {
    const base = hints
      ? hints.getState()
      : { enabled: true, staticVisible: true, completed: [], visible: false, activeId: null, type: null, label: null };
    return { ...base, guideCollapsed: ui.guideCollapsed };
  }

  function setHintsEnabled(on) {
    if (hints) hints.setEnabled(!!on);
    syncHintsClass();
  }

  function setGuideCollapsed(on) {
    ui.guideCollapsed = !!on;
    document.getElementById('benchSvgWrap').classList.toggle('guide-collapsed', ui.guideCollapsed);
    if (shell) {
      shell.switches({ hintsEnabled: hints ? hints.getState().enabled : true, collapsed: ui.guideCollapsed });
    } else {
      const body = document.getElementById('lessonBody');
      if (body) body.hidden = ui.guideCollapsed;
      const btn = document.getElementById('btnCollapseGuide');
      if (btn) {
        btn.setAttribute('aria-expanded', String(!ui.guideCollapsed));
        btn.textContent = ui.guideCollapsed ? '展开讲解' : '收起讲解';
      }
    }
    hints?.refresh();
  }

  function pauseSim() {
    sim.running = false;
    playback?.stop();
    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function startSim() {
    if (sim.running || ui.dragState || document.hidden) return;
    if (sim.carts.A.finished && sim.carts.B.finished) {
      PK.resetSimulation(sim);
      accumulator.value = 0;
    }
    sim.running = true;
    if (LC.STEPS[ui.stepIndex].id === 'predict') hints?.complete('launch');
    if (LC.STEPS[ui.stepIndex].id === 'fma-challenge' && hints?.seen?.('challengeForce')) {
      hints.complete('challengeLaunch');
    }
    renderScene();
    if (playback) {
      playback.start();
    } else {
      fallbackTimer = setInterval(() => advanceSim(0.02 * sim.timeScale), 20);
    }
  }

  function advanceSim(scaledDt) {
    if (!sim.running) return;
    accumulator.value += scaledDt;
    let guard = 0;
    while (accumulator.value >= PK.FIXED_DT && guard < 24 && sim.running) {
      PK.stepFixed(sim, PK.FIXED_DT);
      accumulator.value -= PK.FIXED_DT;
      guard++;
      if (ui.autoPauseAtT !== null && sim.t >= ui.autoPauseAtT) {
        ui.autoPauseAtT = null;
        pauseSim();
        break;
      }
    }
    if (!sim.running) pauseSim();
    renderScene();
  }

  function initTeachingModules() {
    const stepHandlers = {
      predict(action) {
        if (sim.running || sim.t > 0) return;
        ui.prediction = action.value;
        hints?.complete('predict');
        playClink('tick');
        renderScene();
      },
      next() {
        if (ui.stepIndex < LC.STEPS.length - 1) selectLessonStep(ui.stepIndex + 1);
      },
      runOneSec() {
        cancelDrag(false);
        pauseSim();
        PK.resetSimulation(sim);
        accumulator.value = 0;
        ui.showVelocity = true;
        ui.showChart = true;
        ui.autoPauseAtT = 1.0;
        hints?.complete('oneSec');
        startSim();
      },
      toggleChart() {
        ui.showChart = !ui.showChart;
        renderScene();
      }
    };

    if (window.LabHints?.create) {
      hints = window.LabHints.create({
        slug: LC.SLUG || '01-fma',
        hints: LC.HINTS || [],
        context: hintContext,
        anchors: {
          guesses: () => groupAnchor('#stepActions button[data-predict]'),
          play: () => window.LabHints.rectAnchor(document.getElementById('btnPlayPause')),
          weight1: () => window.LabHints.svgAnchor(document.getElementById('weightTrayGroup'), 154, 48, 22),
          cartB: () => window.LabHints.svgAnchor(
            document.getElementById('labSvg'),
            TRACK_X0 + sim.carts.B.x * PX_PER_M + CART_WIDTH / 2,
            TRACK_LAYOUT.B.railY - 40,
            44
          ),
          oneSec: () => window.LabHints.rectAnchor(document.getElementById('btnRunOneSec')),
          forceBPlus: () => window.LabHints.rectAnchor(document.getElementById('btnForceBPlus')),
          forceBMinus: () => window.LabHints.rectAnchor(document.getElementById('btnForceBMinus'))
        }
      });
    }

    if (window.LabLessonShell?.create) {
      shell = window.LabLessonShell.create({
        steps: LC.STEPS,
        theory: LC.THEORY || [],
        handlers: stepHandlers,
        onStep: selectLessonStep,
        onHints: setHintsEnabled,
        onCollapse: setGuideCollapsed,
        beforeOpen() {
          cancelDrag(false);
          pauseSim();
          renderScene();
        },
        onDrawerChange(open) {
          ui.parentDrawerOpen = !!open;
          hints?.refresh();
        }
      });
    }

    if (window.LabPlayback?.create) {
      playback = window.LabPlayback.create({
        advance: advanceSim,
        getScale: () => sim.timeScale,
        maxDt: 0.06,
        onHidden() {
          cancelDrag(false);
          pauseSim();
          renderScene();
        }
      });
    }
  }

  function renderLessonBanner() {
    const step = LC.STEPS[ui.stepIndex];
    const snap = getSnapshot();
    const ctx = hintContext();
    const fb = LC.feedback ? LC.feedback(ui.stepIndex, snap, ui.prediction, ui.showChart) : (step.getResultFeedback(snap, ui.prediction, ui.showChart) || '');

    document.getElementById('formulaChips').classList.toggle('hidden', !step.isChallenge);
    document.getElementById('benchSvgWrap').classList.toggle('guide-collapsed', ui.guideCollapsed);

    if (shell) {
      const headline = (!ui.showChart && step.headlineWithoutChart) ? step.headlineWithoutChart : step.headline;
      const headlineEl = document.getElementById('lessonHeadline');
      if (headlineEl) headlineEl.textContent = headline;
      shell.feedback(fb, ctx);
    } else {
      const headlineEl = document.getElementById('lessonHeadline');
      const promptEl = document.getElementById('lessonPrompt');
      const fbEl = document.getElementById('lessonFeedback');
      if (headlineEl) headlineEl.textContent = step.headline;
      if (promptEl) {
        promptEl.textContent = step.fallbackPrompt || step.childPrompt;
        promptEl.hidden = !!fb;
      }
      if (fbEl) {
        fbEl.textContent = fb;
        fbEl.hidden = !fb;
      }
    }
    syncHintsClass();
    hints?.refresh();
  }

  function selectLessonStep(idx) {
    cancelDrag(false);
    pauseSim();
    ui.stepIndex = Math.max(0, Math.min(LC.STEPS.length - 1, Math.trunc(idx) || 0));
    ui.autoPauseAtT = null;
    ui.prediction = null;

    const step = LC.STEPS[ui.stepIndex];
    const p = step.preset;
    sim.carts.A.weights = p.weightsA.slice();
    sim.carts.B.weights = p.weightsB.slice();
    sim.syncForce = p.syncForce;
    sim.carts.A.pushForce = p.forceA;
    sim.carts.B.pushForce = p.forceB;
    sim.frictionEnabled = p.frictionEnabled;
    ui.showForce = p.showForce;
    ui.showVelocity = p.showVelocity;
    ui.showChart = p.showChart;

    PK.resetSimulation(sim);
    accumulator.value = 0;
    renderTracks();
    if (shell) {
      const headline = (!ui.showChart && step.headlineWithoutChart) ? step.headlineWithoutChart : step.headline;
      shell.render({
        step,
        index: ui.stepIndex,
        context: { ...hintContext(), hintsEnabled: hints ? hints.getState().enabled : true },
        headline,
        prompt: step.childPrompt
      });
    }
    renderScene();
  }

  // ==================== 8. 同步控件与全局重绘 ====================
  function syncDomControls() {
    document.getElementById('timerValue').textContent = sim.t.toFixed(2) + ' s';
    document.getElementById('timerDot').classList.toggle('running', sim.running);

    const slowBadge = document.getElementById('slowBadge');
    const slowBtn = document.getElementById('btnSlowMo');
    const slowBtnText = document.getElementById('slowBtnText');
    if (sim.timeScale < 1.0) {
      slowBadge.classList.remove('hidden');
      slowBadge.textContent = sim.timeScale + '×';
      slowBtn.setAttribute('aria-pressed', 'true');
      slowBtnText.textContent = sim.timeScale + '×';
    } else {
      slowBadge.classList.add('hidden');
      slowBtn.setAttribute('aria-pressed', 'false');
      slowBtnText.textContent = '慢放';
    }

    const playBtn = document.getElementById('btnPlayPause');
    const playText = document.getElementById('playBtnText');
    const playIcon = document.getElementById('playIconSvg');
    if (sim.running) {
      playBtn.classList.add('paused-mode');
      playText.textContent = '暂停';
      playIcon.innerHTML = '<rect x="5" y="4" width="3.8" height="12" rx="1"></rect><rect x="11.2" y="4" width="3.8" height="12" rx="1"></rect>';
    } else {
      playBtn.classList.remove('paused-mode');
      playText.textContent = sim.t > 0 && !(sim.carts.A.finished && sim.carts.B.finished) ? '继续' : '开始';
      playIcon.innerHTML = '<path d="M6 4.2l10.2 5.8L6 15.8z"></path>';
    }

    document.getElementById('syncForceVal').textContent = sim.carts.A.pushForce + ' N';
    document.getElementById('forceAVal').textContent = sim.carts.A.pushForce + ' N';
    document.getElementById('forceBVal').textContent = sim.carts.B.pushForce + ' N';

    document.getElementById('btnForceSyncMinus').disabled = sim.carts.A.pushForce <= FORCE_MIN;
    document.getElementById('btnForceSyncPlus').disabled = sim.carts.A.pushForce >= FORCE_MAX;
    document.getElementById('btnForceAMinus').disabled = sim.carts.A.pushForce <= FORCE_MIN;
    document.getElementById('btnForceAPlus').disabled = sim.carts.A.pushForce >= FORCE_MAX;
    document.getElementById('btnForceBMinus').disabled = sim.carts.B.pushForce <= FORCE_MIN;
    document.getElementById('btnForceBPlus').disabled = sim.carts.B.pushForce >= FORCE_MAX;

    document.getElementById('syncForceStepper').classList.toggle('hidden', !sim.syncForce);
    document.getElementById('dualForceSteppers').classList.toggle('hidden', sim.syncForce);
    const syncBtn = document.getElementById('btnSyncForce');
    syncBtn.classList.toggle('active', sim.syncForce);
    syncBtn.setAttribute('aria-pressed', String(sim.syncForce));
    document.getElementById('syncLockLabel').textContent = sim.syncForce ? '同样用力' : '分别用力';
    document.getElementById('lockShackle').setAttribute(
      'd',
      sim.syncForce ? 'M6.5 8V5.8a2.5 2.5 0 0 1 5 0V8' : 'M6.5 8V5.5a2.5 2.5 0 0 1 4.6-1.3'
    );

    document.getElementById('btnToggleForce').setAttribute('aria-pressed', String(ui.showForce));
    document.getElementById('btnToggleVelocity').setAttribute('aria-pressed', String(ui.showVelocity));
    document.getElementById('btnToggleChart').setAttribute('aria-pressed', String(ui.showChart));
    document.getElementById('btnToggleFriction').setAttribute('aria-pressed', String(sim.frictionEnabled));

    document.getElementById('chartDrawer').classList.toggle('hidden', !ui.showChart);
    // 图表与摩擦栏都在右下角时，摩擦栏仅在关闭图表时显示或自动避让
    document.getElementById('frictionBar').classList.toggle('hidden', !sim.frictionEnabled || ui.showChart);

    document.querySelectorAll('.surface-pill').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-surface') === sim.surfaceId);
    });
  }

  function renderScene() {
    renderGhosts('A');
    renderGhosts('B');
    renderPusher('A');
    renderPusher('B');
    renderCart('A');
    renderCart('B');
    renderOverlays('A');
    renderOverlays('B');
    renderChart();
    renderLessonBanner();
    syncDomControls();
  }

  // ==================== 9. 拖拽砝码 ====================
  function clientToSvgPoint(clientX, clientY) {
    const svg = document.getElementById('labSvg');
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
  }

  function detectCartHit(svgPt) {
    const keys = ['A', 'B'];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const cart = sim.carts[key];
      const cfg = TRACK_LAYOUT[key];
      const cx = TRACK_X0 + cart.x * PX_PER_M;
      const bodyTop = cfg.railY - WHEEL_R + 3 - CART_HEIGHT;
      if (
        svgPt.x >= cx - 34 &&
        svgPt.x <= cx + CART_WIDTH + 34 &&
        svgPt.y >= bodyTop - 64 &&
        svgPt.y <= cfg.railY + 26
      ) {
        return key;
      }
    }
    return null;
  }

  function onMassChanged() {
    if (sim.t > 0) {
      ui.autoPauseAtT = null;
      PK.resetSimulation(sim);
      accumulator.value = 0;
    } else {
      PK.refreshStaticReadouts(sim);
    }
  }

  function addWeightToCart(key, mass) {
    const cart = sim.carts[key];
    if (cart.weights.length >= MAX_CART_WEIGHTS) return false;
    cart.weights.push(mass);
    hints?.complete('weight');
    onMassChanged();
    playClink('brass');
    renderScene();
    return true;
  }

  function removeWeightFromCart(key, index) {
    const cart = sim.carts[key];
    if (index < 0 || index >= cart.weights.length) return false;
    cart.weights.splice(index, 1);
    onMassChanged();
    playClink('remove');
    renderScene();
    return true;
  }

  function cancelDrag(resume = false) {
    if (!ui.dragState) return;
    const st = ui.dragState;
    ui.dragState = null;
    const svg = document.getElementById('labSvg');
    const dragGhost = document.getElementById('dragGhost');
    if (svg?.hasPointerCapture?.(st.pointerId)) {
      try { svg.releasePointerCapture(st.pointerId); } catch (err) {}
    }
    dragGhost.classList.add('hidden');
    dragGhost.innerHTML = '';
    renderScene();
    if (resume && st.wasRunning && !document.hidden) startSim();
  }

  function setupDragAndDrop() {
    const svg = document.getElementById('labSvg');
    const dragGhost = document.getElementById('dragGhost');

    svg.addEventListener('pointerdown', function (e) {
      if (ui.dragState || (e.button !== undefined && e.button !== 0)) return;
      const target = e.target.closest('.weight-draggable');
      if (!target) return;

      e.preventDefault();
      const mass = parseFloat(target.getAttribute('data-weight-mass'));
      const source = target.getAttribute('data-weight-source');
      const sourceIdx = parseInt(target.getAttribute('data-weight-index') || '0', 10);
      const wasRunning = sim.running;
      pauseSim();

      ui.dragState = {
        mass: mass,
        source: source,
        sourceIdx: sourceIdx,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lift: e.pointerType === 'touch' ? 52 : 0,
        wasRunning: wasRunning,
        moved: false,
        overCart: null
      };

      dragGhost.innerHTML = buildDragGhostHtml(mass);
      dragGhost.style.left = e.clientX + 'px';
      dragGhost.style.top = (e.clientY - ui.dragState.lift) + 'px';
      dragGhost.classList.remove('hidden');

      if (svg.setPointerCapture) {
        try { svg.setPointerCapture(e.pointerId); } catch (err) {}
      }
      hints?.refresh();
    });

    window.addEventListener('pointermove', function (e) {
      if (!ui.dragState || e.pointerId !== ui.dragState.pointerId) return;
      if (Math.hypot(e.clientX - ui.dragState.startX, e.clientY - ui.dragState.startY) > 8) {
        ui.dragState.moved = true;
      }
      dragGhost.style.left = e.clientX + 'px';
      dragGhost.style.top = (e.clientY - ui.dragState.lift) + 'px';

      const hit =
        detectCartHit(clientToSvgPoint(e.clientX, e.clientY - ui.dragState.lift)) ||
        detectCartHit(clientToSvgPoint(e.clientX, e.clientY));
      if (hit !== ui.dragState.overCart) {
        ui.dragState.overCart = hit;
        renderCart('A');
        renderCart('B');
      }
    });

    function finishDrag(e) {
      if (!ui.dragState || e.pointerId !== ui.dragState.pointerId) return;
      const st = ui.dragState;
      ui.dragState = null;
      if (svg.hasPointerCapture?.(st.pointerId)) {
        try { svg.releasePointerCapture(st.pointerId); } catch (err) {}
      }
      dragGhost.classList.add('hidden');
      dragGhost.innerHTML = '';

      const hit =
        detectCartHit(clientToSvgPoint(e.clientX, e.clientY - st.lift)) ||
        detectCartHit(clientToSvgPoint(e.clientX, e.clientY));

      if (!st.moved) {
        if (st.source === 'tray') {
          const targetKey = PK.getCartMass(sim.carts.A) <= PK.getCartMass(sim.carts.B) ? 'A' : 'B';
          addWeightToCart(targetKey, st.mass);
        } else {
          removeWeightFromCart(st.source, st.sourceIdx);
        }
        return;
      }

      if (st.source === 'tray') {
        if (hit) addWeightToCart(hit, st.mass);
        else {
          renderScene();
          if (st.wasRunning && !document.hidden) startSim();
        }
      } else {
        if (hit && hit !== st.source) {
          if (sim.carts[hit].weights.length < MAX_CART_WEIGHTS) {
            sim.carts[st.source].weights.splice(st.sourceIdx, 1);
            sim.carts[hit].weights.push(st.mass);
            hints?.complete('weight');
            onMassChanged();
            playClink('brass');
          }
          renderScene();
        } else if (!hit) {
          removeWeightFromCart(st.source, st.sourceIdx);
        } else {
          renderScene();
          if (st.wasRunning && !document.hidden) startSim();
        }
      }
    }

    function abortDrag(e) {
      if (!ui.dragState) return;
      if (e && e.pointerId !== undefined && e.pointerId !== ui.dragState.pointerId) return;
      cancelDrag(true);
    }

    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', abortDrag);
    window.addEventListener('lostpointercapture', abortDrag);
    window.addEventListener('resize', () => { if (ui.dragState) cancelDrag(true); });
    window.addEventListener('orientationchange', () => { if (ui.dragState) cancelDrag(true); });
  }

  // ==================== 10. 控件事件绑定 ====================
  function adjustForce(target, delta) {
    if (target === 'sync') {
      const next = Math.max(FORCE_MIN, Math.min(FORCE_MAX, sim.carts.A.pushForce + delta));
      if (next === sim.carts.A.pushForce && next === sim.carts.B.pushForce) return;
      sim.carts.A.pushForce = next;
      sim.carts.B.pushForce = next;
    } else {
      const cart = sim.carts[target];
      const next = Math.max(FORCE_MIN, Math.min(FORCE_MAX, cart.pushForce + delta));
      if (next === cart.pushForce) return;
      cart.pushForce = next;
      if (target === 'B' && LC.STEPS[ui.stepIndex].id === 'fma-challenge') {
        hints?.complete('challengeForce');
      }
    }
    PK.refreshStaticReadouts(sim);
    playClink('tick');
    renderScene();
  }

  function bindControls() {
    if (window.LabAudio?.unlock) {
      document.addEventListener('pointerdown', window.LabAudio.unlock, true);
      document.addEventListener('keydown', window.LabAudio.unlock, true);
    }

    document.getElementById('btnToggleForce').addEventListener('click', function () {
      ui.showForce = !ui.showForce;
      renderScene();
    });
    document.getElementById('btnToggleVelocity').addEventListener('click', function () {
      ui.showVelocity = !ui.showVelocity;
      renderScene();
    });
    document.getElementById('btnToggleChart').addEventListener('click', function () {
      ui.showChart = !ui.showChart;
      renderScene();
    });
    document.getElementById('btnCloseChart').addEventListener('click', function () {
      ui.showChart = false;
      renderScene();
    });
    document.getElementById('btnToggleFriction').addEventListener('click', function () {
      sim.frictionEnabled = !sim.frictionEnabled;
      PK.refreshStaticReadouts(sim);
      renderTracks();
      renderScene();
    });

    document.querySelectorAll('.surface-pill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const surface = btn.getAttribute('data-surface');
        if (surface === sim.surfaceId) return;
        sim.surfaceId = surface;
        PK.refreshStaticReadouts(sim);
        renderTracks();
        renderScene();
      });
    });

    if (!shell) {
      document.getElementById('btnToggleHints')?.addEventListener('click', function () {
        setHintsEnabled(this.getAttribute('aria-pressed') !== 'true');
      });
      document.getElementById('btnCollapseGuide')?.addEventListener('click', function () {
        setGuideCollapsed(!ui.guideCollapsed);
      });
    }

    // 推力步进
    document.getElementById('btnForceSyncMinus').addEventListener('click', function () { adjustForce('sync', -1); });
    document.getElementById('btnForceSyncPlus').addEventListener('click', function () { adjustForce('sync', 1); });
    document.getElementById('btnForceAMinus').addEventListener('click', function () { adjustForce('A', -1); });
    document.getElementById('btnForceAPlus').addEventListener('click', function () { adjustForce('A', 1); });
    document.getElementById('btnForceBMinus').addEventListener('click', function () { adjustForce('B', -1); });
    document.getElementById('btnForceBPlus').addEventListener('click', function () { adjustForce('B', 1); });

    document.getElementById('btnSyncForce').addEventListener('click', function () {
      sim.syncForce = !sim.syncForce;
      if (sim.syncForce) {
        sim.carts.B.pushForce = sim.carts.A.pushForce;
        PK.refreshStaticReadouts(sim);
      }
      renderScene();
    });

    // 播放 / 暂停 / 慢放 / 重置
    document.getElementById('btnPlayPause').addEventListener('click', function () {
      ui.autoPauseAtT = null;
      if (sim.running) {
        pauseSim();
        renderScene();
        return;
      }
      startSim();
    });

    document.getElementById('btnSlowMo').addEventListener('click', function () {
      ui.slowMoIndex = (ui.slowMoIndex + 1) % ui.slowMoSteps.length;
      sim.timeScale = ui.slowMoSteps[ui.slowMoIndex];
      renderScene();
    });

    document.getElementById('btnReset').addEventListener('click', function () {
      cancelDrag(false);
      pauseSim();
      ui.autoPauseAtT = null;
      PK.resetSimulation(sim);
      accumulator.value = 0;
      renderScene();
    });

    if (!playback) {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          cancelDrag(false);
          pauseSim();
          renderScene();
        }
      });
    }
  }

  // ==================== 11. 验收接口与初始化 ====================
  const labApi = {
    getSnapshot: getSnapshot,
    stepExactSeconds: function (sec) {
      cancelDrag(false);
      pauseSim();
      PK.stepExactSeconds(sim, sec);
      renderScene();
      return getSnapshot();
    },
    setCartWeights: function (key, weightsArr) {
      sim.carts[key].weights = weightsArr.slice();
      PK.refreshStaticReadouts(sim);
      renderScene();
    },
    setCartForce: function (key, force) {
      sim.carts[key].pushForce = Math.max(FORCE_MIN, Math.min(FORCE_MAX, force));
      PK.refreshStaticReadouts(sim);
      renderScene();
    },
    setFriction: function (enabled, surfaceId) {
      sim.frictionEnabled = !!enabled;
      if (surfaceId) sim.surfaceId = surfaceId;
      PK.refreshStaticReadouts(sim);
      renderTracks();
      renderScene();
    },
    selectLessonStep: selectLessonStep,
    getHintState: getHintState,
    setHintsEnabled: setHintsEnabled,
    setGuideCollapsed: setGuideCollapsed
  };
  window.__FMA_LAB__ = labApi;
  window.__LAB__ = labApi;

  function init() {
    if (window.LabTextures) window.LabTextures.applyProceduralTextures();
    initTeachingModules();
    renderTrayWeights();
    setupDragAndDrop();
    bindControls();
    selectLessonStep(0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
