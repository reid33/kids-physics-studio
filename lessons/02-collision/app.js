(function () {
  'use strict';

  const K = window.CollisionKernel;
  const lesson = window.CollisionLesson;
  const $ = id => document.getElementById(id);
  const all = selector => document.querySelectorAll(selector);
  const show = (id, visible) => $(id).toggleAttribute('hidden', !visible);
  const pressed = (button, value) => button.setAttribute('aria-pressed', String(value));
  const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
  const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  const fixed = n => (Math.abs(n) < 1e-10 ? 0 : n).toFixed(2);
  const signed = n => (n > 0 ? '+' : '') + fixed(n);
  const blue = '#3f84ab';
  const coral = '#d5694b';
  const X0 = 264;
  const Y = 136;
  const handleStep = 12; // 每 1 m/s 对应的 SVG 滑柄行程
  const px = x => X0 + x * K.PX_PER_M;
  const radius = ball => ball.radius * K.PX_PER_M;
  let sim = K.createSimulation();
  let cradle = K.createCradle();
  const ui = {
    stepIndex: 0, prediction: null, collapsed: false, cradle: false, hintsEnabled: true,
    showMomentum: false, showVelocity: false, showChart: false,
    running: false, timeScale: 1, selectedMass: null
  };
  let drag = null;
  let defaultSlowMotion = false;
  let shell, hints;
  const playback = window.LabPlayback?.create?.({ advance, getScale: () => ui.timeScale, onHidden });
  let fallbackTimer;

  function impact(layer, x, y, soft) {
    window.LabAudio?.play?.(soft ? 'clay' : 'metal');
    $(layer).innerHTML = `<g transform="translate(${x} ${y})">
      <circle class="spark" r="66" fill="url(#flash)"/>
      <circle class="wave" r="55" stroke="#ffe69a" stroke-width="4" fill="none"/>
      <circle class="wave" r="43" stroke="#fff9cf" stroke-width="2.5" fill="none"/>
      <g class="spark" fill="#ffed95">${repeat(8, i => `<path transform="rotate(${i * 45 + 17})" d="M0 -37L3 -25L0 -20L-3 -25Z"/>`)}</g>
    </g>`;
  }

  // 水平标尺上的读数始终对应球心。台座、端挡和装配螺钉只绘制一次。
  function buildTrack() {
    $('trackGroup').innerHTML = `
      <ellipse cx="645" cy="267" rx="622" ry="30" fill="url(#shadow)" opacity=".62"/>
      <g filter="url(#lift)">
        ${[68, 1144].map(x => `<rect x="${x}" y="247" width="70" height="26" rx="6" fill="#3f3026"/>`).join('')}
        <rect x="53" y="221" width="1174" height="44" rx="6" fill="url(#walnut)" stroke="#53321c"/>
        <rect x="53" y="222" width="1174" height="42" rx="6" fill="url(#grain)"/>
      </g>
      <path d="M54 223L66 195H1214L1226 223Z" fill="url(#aluminum)" stroke="#888981"/>
      <path d="M65 201H1216M61 214H1221" stroke="#636969" stroke-width="5"/>
      <path d="M65 201H1216M61 214H1221" stroke="url(#steel)" stroke-width="3"/>
      <path d="M65 199H1216M61 212H1221M54 221H1226" stroke="white" stroke-width="1.6"/>
      <rect x="80" y="222" width="1120" height="36" rx="2" fill="url(#aluminum)" stroke="#8c8983"/>
      <rect x="80" y="222" width="1120" height="36" fill="url(#brushed)"/>
      <rect x="80" y="222" width="1120" height="36" fill="url(#shine)"/>
      <rect x="80" y="256" width="1120" height="6" fill="url(#steel)"/>
      ${repeat(61, i => {
        const x = px(i / 10);
        const major = i % 10 === 0;
        return `<path d="M${x} 223v${major ? 13 : i % 5 ? 5 : 9}" stroke="${major ? '#443f39' : '#76756f'}" stroke-width="${major ? 2 : 1}"/>` +
          (major ? `<text x="${x}" y="251" font-size="14" font-weight="700" fill="#48443d" text-anchor="middle">${i / 10} m</text>` : '');
      })}
      ${[52, 1160].map(x => `<g transform="translate(${x} 0)">
        <path d="M0 218L10 193H59L68 218Z" fill="url(#walnutTop)" stroke="#704627"/>
        <rect y="216" width="68" height="49" rx="6" fill="url(#walnut)" stroke="#52301b"/>
        <rect y="216" width="68" height="49" rx="6" fill="url(#grain)"/>
        <path d="M6 218H62" stroke="#d8a879" stroke-width="2"/>
        <use href="#screw" x="17" y="240"/><use href="#screw" x="51" y="240"/>
      </g>`).join('')}
      <g filter="url(#lift)">
        <rect x="1131" y="183" width="70" height="24" rx="4" fill="url(#walnut)" stroke="#613821"/>
        <path d="M1141 113L1151 103H1178L1189 113Z" fill="url(#walnutTop)" stroke="#7e5532"/>
        <rect x="1141" y="112" width="48" height="86" rx="6" fill="url(#walnut)" stroke="#543019"/>
        <rect x="1141" y="112" width="48" height="86" rx="6" fill="url(#grain)"/>
        <rect x="1113" y="129" width="44" height="14" rx="3" fill="url(#steel)"/>
        <rect x="1134" y="113" width="18" height="83" rx="5" fill="url(#gold)" stroke="#795422"/>
        <g id="endPad"><rect x="1109" y="111" width="13" height="50" rx="4" fill="url(#gold)" stroke="#795422"/>
          <rect x="1104" y="116" width="9" height="40" rx="4" fill="#353438" stroke="#232222"/></g>
        <use href="#screw" x="1170" y="128"/><use href="#screw" x="1170" y="180"/>
      </g>
      <rect x="125" y="229" width="99" height="22" rx="4" fill="url(#gilt)" stroke="#956e30"/>
      <text x="175" y="245" text-anchor="middle" font-size="13" letter-spacing="2" font-weight="750" fill="#6b4921">光滑轨道</text>`;
  }

  function drawLauncher() {
    const loaded = sim.t === 0;
    const v = sim.initial.v1;
    const travel = 1 - Math.min(1, sim.t / .12);
    const slide = 254 - handleStep * v * travel;
    const tip = X0 + (K.PX_PER_M - radius(sim.balls.A)) * travel;
    const pitch = (slide - 96) / 8;
    // 每圈在上、下转折点相接，后半圈被中央钢杆遮挡。
    const winding = (front) => repeat(8, i => {
      const x = 96 + i * pitch;
      const mid = x + pitch * .65;
      return front ? `<path d="M${x} 120C${x + 6} 120 ${mid - 6} 152 ${mid} 152"/>`
        : `<path d="M${mid} 152C${mid + 6} 152 ${x + pitch - 6} 120 ${x + pitch} 120"/>`;
    });
    const front = winding(true);
    $('launcher').setAttribute('aria-valuenow', v);
    $('launcher').setAttribute('aria-label', v === 8 ? '向右推调速发射器减小蓝球出发速度' : '向左拉调速发射器增加蓝球出发速度');
    $('launcher').innerHTML = `
      <rect x="64" y="88" width="210" height="123" fill="transparent"/>
      <g filter="url(#lift)">
        <rect x="72" y="180" width="192" height="28" rx="6" fill="url(#walnut)" stroke="#55341b"/>
        <rect x="72" y="181" width="192" height="26" rx="6" fill="url(#grain)"/>
        <rect x="70" y="176" width="194" height="9" rx="3" fill="url(#tube)" stroke="#825e25"/>
        <rect x="81" y="110" width="22" height="70" rx="5" fill="url(#gold)" stroke="#745223"/>
        <rect x="237" y="115" width="20" height="65" rx="5" fill="url(#gold)" stroke="#795422"/>
        <use href="#screw" x="87" y="195"/><use href="#screw" x="248" y="195"/>
        <rect x="130" y="186" width="77" height="18" rx="5" fill="#f7ecd4" stroke="#4b2b10"/>
        <text x="168" y="200" text-anchor="middle" font-size="14" font-weight="800" fill="#714118">${v} m/s</text>
        <g stroke="#916326" stroke-width="5" fill="none">${winding(false)}</g>
        <rect x="79" y="130" width="${tip - 84}" height="12" rx="3" fill="url(#steel)" stroke="#66696a"/>
        <g id="startPad"><rect x="${tip - 15}" y="115" width="12" height="42" rx="3" fill="url(#gold)" stroke="#7f5e24"/>
          <rect x="${tip - 7}" y="119" width="7" height="34" rx="3" fill="#393938"/></g>
        <g fill="none" stroke-linecap="round"><g stroke="#79501a" stroke-width="7">${front}</g><g stroke="url(#tube)" stroke-width="5">${front}</g></g>
        <g id="launcherHandle" transform="translate(${slide} 0)">
          <rect x="-7" y="104" width="15" height="57" rx="5" fill="url(#gold)" stroke="#6d511f"/>
          <rect x="-14" y="90" width="28" height="24" rx="7" fill="url(#gold)" stroke="#744d1d"/>
          <ellipse cy="91" rx="13" ry="4" fill="url(#gilt)" stroke="#9a7024"/>
          <path d="M-10 99H10M-10 103H10M-10 107H10" stroke="#795522" opacity=".6"/>
        </g>
      </g>
      ${loaded && ui.hintsEnabled ? `<g id="launcherHint"><path d="${v === 8 ? 'M150 75H254L246 68M254 75L246 82' : 'M254 75H150L158 68M150 75L158 82'}" fill="none" stroke="#957038" stroke-width="2" stroke-linecap="round"/>
        <text x="201" y="63" fill="#78522c" font-size="15" text-anchor="middle" font-weight="700">${v === 8 ? '向右推 · 减速' : '向左拉 · 加速'}</text></g>` : ''}`;
  }

  function buildBall(key) {
    const ball = sim.balls[key];
    const r = radius(ball);
    const a = key === 'A';
    const group = $('ball' + key);
    group.setAttribute('aria-label', `${a ? '蓝球' : '橙球'} ${ball.mass} kg，轻点换质量`);
    group.innerHTML = `
      <ellipse cx="12" cy="72" rx="${r * 1.62}" ry="11" fill="url(#shadow)"/>
      <ellipse cy="69" rx="${r}" ry="6" fill="#241505" opacity=".32"/>
      <rect x="-32" y="60" width="64" height="13" rx="4" fill="#43484a" stroke="#333536"/>
      <rect x="-39" y="53" width="78" height="15" rx="5" fill="url(#steel)" stroke="#595b5c"/>
      <rect x="-37" y="57" width="74" height="6" rx="2" fill="${a ? '#2d6285' : '#ac4a2a'}"/>
      <path d="M-31 ${r - 9}Q0 ${r + 7} 31 ${r - 9}L36 56Q0 61 -36 56Z" fill="url(#tube)" stroke="#805e23"/>
      <ellipse cy="${r - 1}" rx="29" ry="6" fill="url(#shadow)"/>
      <use href="#screw" x="-28" y="60"/><use href="#screw" x="28" y="60"/>
      <circle class="target-ring" r="${r + 6}"/>
      <circle r="${r}" fill="url(#${a ? 'blue' : 'coral'})" stroke="${a ? '#2a6082' : '#a34b31'}" stroke-width="1.3"/>
      <use href="#glaze" transform="scale(${r / 50})"/>
      <text y="-6" text-anchor="middle" fill="#fffff7" opacity=".86" font-size="13" font-weight="800">${key}</text>
      <text class="mass-label" text-anchor="middle" y="17">${ball.mass} kg</text>`;
  }

  function drawVelocity(key) {
    const { A, B } = sim.balls;
    const ball = sim.balls[key];
    const x = px(ball.x);
    const y = (B.x - A.x) * K.PX_PER_M < 210 ? (key === 'A' ? 30 : 65) : 54;
    const v = ball.v;
    const length = clamp(18 * Math.abs(v), 24, 160);
    return `<g transform="translate(${x} ${y})">
      <text class="velocity-label" y="-10" text-anchor="middle">${signed(v)} m/s</text>
      ${v ? `<g transform="scale(${Math.sign(v)} 1) translate(${-length / 2} 0)" fill="#278974">
        <rect x="0" y="-2.5" width="${length - 8}" height="5" rx="2.5"/><path d="M${length} 0l-13 -8v16Z"/></g>` : '<circle r="3.5" fill="#278974"/>'}
    </g>`;
  }

  function drawMotion() {
    const { A, B } = sim.balls;
    for (const key of ['A', 'B']) $('ball' + key).setAttribute('transform', `translate(${px(sim.balls[key].x)} ${Y})`);
    if (sim.stuck) {
      const x = px(A.x + A.radius);
      $('clayLayer').innerHTML = `<g transform="translate(${x} ${Y})">
        <path d="M-10 -25Q0 -31 11 -24Q3 -5 9 14Q17 31 -2 28Q-16 28 -9 10Q-4 -4 -10 -25" fill="url(#clay)" stroke="#ab6536"/>
        <ellipse cx="-2" cy="-22" rx="5" ry="3" fill="#fff2c9"/></g>`;
    } else $('clayLayer').replaceChildren();
    $('velocities').innerHTML = ui.showVelocity ? drawVelocity('A') + drawVelocity('B') : '';
    $('ghostLayer').innerHTML = ui.showVelocity ? sim.ghosts.map((g, i) => {
      const ghost = (x, ball, color) => Math.abs(x - ball.x) > .04 ?
        `<circle cx="${px(x)}" cy="${Y}" r="${radius(ball)}" stroke="${color}" stroke-width="2" stroke-dasharray="6 5" fill="none"/>` : '';
      return `<g opacity="${.16 + i * .07}">${ghost(g.x1, A, blue)}${ghost(g.x2, B, coral)}</g>`;
    }).join('') : '';
    $('finishLabel').textContent = sim.finished && sim.events.at(-1).type === 'boundary' ? '碰到挡板 · 到达瞬间定格' : '';
  }

  function weight(mass) {
    const w = 21 + mass * 3;
    const h = 31 + mass * 7;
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
      <text y="${-h / 2 + 5}" fill="#483010" font-size="15" font-weight="800" text-anchor="middle">${mass} kg</text>
    </g>`;
  }

  function buildTray() {
    $('weights').innerHTML = `
      <ellipse cx="152" cy="117" rx="152" ry="21" fill="url(#shadow)"/>
      <g filter="url(#lift)">
        <rect x="3" y="50" width="294" height="76" rx="15" fill="url(#walnut)" stroke="#53321d"/>
        <rect x="3" y="50" width="294" height="76" rx="15" fill="url(#grain)"/>
        <path d="M28 19H272Q285 19 287 33L296 95Q297 110 283 110H17Q2 110 4 95L13 33Q15 19 28 19Z" fill="url(#walnutTop)" stroke="#5c391f"/>
        <path d="M33 29H267Q276 29 277 40L283 88Q285 99 274 99H26Q15 99 17 88L23 40Q24 29 33 29Z" fill="url(#walnut)" stroke="#e0ad74" stroke-width="2"/>
        <rect x="24" y="32" width="252" height="67" rx="8" fill="url(#grain)"/>
        <use href="#screw" x="15" y="110"/><use href="#screw" x="285" y="110"/>
        <path d="M35 113H265" stroke="#e0a96b" opacity=".6"/>
      </g>
      ${repeat(3, i => `<g class="weight" transform="translate(${65 + i * 85} 89)" data-weight-mass="${i + 1}" role="button" tabindex="0" aria-label="选用 ${i + 1} kg 砝码">
        <ellipse rx="36" ry="10" fill="#321a0c" stroke="#ae7745"/>
        <rect x="-36" y="-77" width="72" height="86" rx="12" fill="transparent"/>
        <rect class="target-ring" x="-36" y="-77" width="72" height="86" rx="12"/>${weight(i + 1)}
      </g>`)}`;
  }

  // 双排横梁和钢丝按同一投影绘制。每根摆线的下端跟随球面上的吊耳。
  const hingeX = i => 412 + 84 * i;
  const hingeY = 69;
  const wireLength = 225;
  const bobY = hingeY + wireLength;

  function buildCradle() {
    $('cradleFrame').innerHTML = `
      <ellipse cx="590" cy="416" rx="569" ry="30" fill="url(#shadow)"/>
      <g filter="url(#lift)">
        <rect x="50" y="384" width="1060" height="37" rx="14" fill="url(#walnut)" stroke="#48250d" stroke-width="2"/>
        <rect x="50" y="384" width="1060" height="37" rx="14" fill="url(#grain)"/>
        <path d="M65 410H1095" stroke="#b38745" stroke-width="2"/>
        <path d="M85 344H1075Q1086 344 1090 353L1109 383Q1114 394 1096 394H64Q46 394 51 383L70 353Q74 344 85 344Z" fill="url(#walnutTop)" stroke="#6d4021" stroke-width="2"/>
        <path d="M87 349H1073L1098 387H62Z" fill="url(#grain)" stroke="#edc17b" stroke-width="1.5"/>
        <rect x="445" y="390" width="270" height="31" rx="6" fill="url(#gilt)" stroke="#765219"/>
        <use href="#screw" x="462" y="405"/><use href="#screw" x="698" y="405"/>
        <text x="580" y="411" text-anchor="middle" fill="#573715" font-size="16" font-weight="750" letter-spacing="2">牛顿摆　·　5 × 1 kg</text>
        <rect x="104" y="24" width="952" height="22" rx="10" fill="url(#tube)" stroke="#755220"/>
        ${[112, 1048].map(x => `<g transform="translate(${x} 0)">
          <rect x="-12" y="30" width="24" height="330" rx="7" fill="url(#gold)" stroke="#74511c"/>
          <rect x="-24" y="344" width="48" height="17" rx="5" fill="url(#tube)"/>
          <path d="M-21 56L-11 25H11L21 56Z" fill="url(#walnutTop)" stroke="#633619"/>
          <rect x="-21" y="51" width="42" height="312" rx="8" fill="url(#walnut)" stroke="#552e16" stroke-width="2"/>
          <rect x="-15" y="63" width="30" height="290" rx="4" fill="url(#grain)" stroke="#cc975f"/>
          <rect x="-9" y="65" width="18" height="288" rx="4" fill="url(#gold)" stroke="#65441b"/>
          <rect x="-25" y="337" width="50" height="23" rx="5" fill="url(#gold)" stroke="#67441b"/>
          <rect x="-34" y="354" width="68" height="18" rx="5" fill="url(#tube)" stroke="#67441b"/>
          <rect x="-42" y="367" width="84" height="13" rx="4" fill="url(#walnut)" stroke="#61401d"/>
          <rect x="-25" y="43" width="50" height="47" rx="7" fill="url(#gold)" stroke="#67441b"/>
        </g>`).join('')}
        <rect x="84" y="44" width="992" height="32" rx="8" fill="url(#walnut)" stroke="#55311b" stroke-width="2"/>
        <rect x="85" y="45" width="990" height="30" rx="8" fill="url(#grain)"/>
        <rect x="106" y="49" width="948" height="6" rx="3" fill="url(#tube)"/>
        ${[112, 1048].map(x => `<circle cx="${x}" cy="60" r="13" fill="url(#gilt)" stroke="#634219"/><use href="#screw" x="${x}" y="60"/>`).join('')}
        ${repeat(5, i => `<g transform="translate(${hingeX(i)} 0)">
          <rect x="-26" y="22" width="13" height="28" rx="4" fill="url(#gold)" stroke="#7f5620"/>
          <rect x="12" y="42" width="16" height="39" rx="5" fill="url(#gold)" stroke="#7f5620"/>
          <use href="#screw" x="20" y="63"/>
        </g>`)}
      </g>
      ${repeat(5, i => `<ellipse id="bobShade${i}" cy="365" rx="64" ry="13" fill="url(#shadow)"/>`)}`;
    $('wires').innerHTML = repeat(5, i => `<g fill="none"><path id="line${i}" stroke="#4a5151" stroke-width="2.6"/><use href="#line${i}" stroke="#fff" opacity=".6" transform="translate(-.9 0)"/></g>`);
    $('pendulums').innerHTML = repeat(5, i => `<g id="bob${i}" ${i < 3 ? `data-pull="${i + 1}" role="button" aria-label="拉起 ${i + 1} 颗" tabindex="0"` : ''}>
      <g id="hook${i}"><rect x="-8" y="-49" width="16" height="12" rx="4" fill="url(#gold)" stroke="#765324"/></g>
      <circle r="42" fill="url(#chrome)" stroke="#233f52" stroke-width="1.4"/>
      <path d="M-39 1Q-14 15 12 9L40 -1Q25 12 8 14Q-22 18 -39 1" fill="#ffdda5" opacity=".42"/>
      <use href="#glaze" transform="scale(.84)"/>
      <path d="M-31 20Q-12 33 25 22Q-6 45 -31 20" fill="#fff4da" opacity=".44"/>
    </g>`);
  }

  function drawCradle() {
    cradle.balls.forEach((ball, i) => {
      const sin = Math.sin(ball.angle);
      const cos = Math.cos(ball.angle);
      const x = hingeX(i) + wireLength * sin;
      const y = hingeY + wireLength * cos;
      const hx = x - 46 * sin;
      const hy = y - 46 * cos;
      $(`line${i}`).setAttribute('d', `M${hingeX(i) - 20} 76L${hx} ${hy}L${hingeX(i) + 20} 80`);
      $(`bob${i}`).setAttribute('transform', `translate(${x} ${y})`);
      $(`hook${i}`).setAttribute('transform', `rotate(${-ball.angle * 180 / Math.PI})`);
      $(`bobShade${i}`).setAttribute('cx', x + 5);
      $(`bobShade${i}`).setAttribute('opacity', .8 * cos ** 3);
    });
    const { count } = cradle;
    const pulling = drag?.kind === 'cradle';
    const pathIndex = pulling ? drag.count - 1 : 0;
    const arcX = hingeX(pathIndex);
    $('swingPath').innerHTML = ui.hintsEnabled && (pulling || !count) ? `<path d="M${arcX} ${bobY}a225 225 0 0 1 -207 -137" fill="none" stroke="#947749" stroke-width="2" stroke-dasharray="6 7" opacity=".65"/>
      <path d="M${arcX - 212} 171l5 -14 14 5" fill="none" stroke="#947749" stroke-width="3"/>` : '';
    $('transferLabel').textContent = lesson.cradleReading(count);
    all('[data-count]').forEach(button => pressed(button, Number(button.dataset.count) === count));
  }

  // 反向动量从已有色带的末端倒着画，虚线表示抵消，金标表示有符号总和。
  function drawMomentum() {
    const before = sim.history[0];
    const after = sim.collision?.after;
    function segments(row) {
      const parts = [{ value: row.p1, key: 'a' }, { value: row.p2, key: 'b' }];
      if (row.p1 < 0 && row.p2 > 0) parts.reverse();
      let start = 0;
      return parts.map(part => {
        const from = start;
        start += part.value;
        return { ...part, from, to: start };
      });
    }
    const extrema = [0, ...[before, after].filter(Boolean).flatMap(row => segments(row).map(s => s.to))];
    const min = Math.min(...extrema);
    const span = Math.max(...extrema) - min || 1;
    const pos = n => 4 + 92 * (n - min) / span;
    function bar(title, row) {
      const colors = row ? segments(row).map(s => `<i class="${s.key}${s.value < 0 ? ' negative' : ''}" style="left:${pos(Math.min(s.from, s.to))}%;width:${Math.abs(s.value) / span * 92}%"></i>`).join('') : '';
      const marker = row ? `<b style="left:${pos(row.totalMomentum)}%"></b>` : '';
      return `<div class="bar-row">${title}<div class="bar"><span style="position:absolute;left:${pos(0)}%;height:100%;border-left:1px solid #7d715f"></span>${colors}${marker}</div><strong>${row ? fixed(row.totalMomentum) : '—'}</strong></div>`;
    }
    $('momentumBars').innerHTML = bar('撞前', before) + bar('撞后', after);
    const now = after || before;
    const opposed = now.p1 * now.p2 < 0 || before.p1 * before.p2 < 0;
    const note = opposed ? '虚线抵消' : now.totalMomentum < 0 ? '负数向左' : after ? '总和相同' : '等待相撞';
    $('momentumNote').innerHTML = `<span class="blue-key">蓝 ${signed(now.p1)}</span>　<span class="coral-key">橙 ${signed(now.p2)}</span>　${note}`;
  }

  function drawChart(isMomentum) {
    const data = [...sim.history, K.sample(sim)];
    const fields = isMomentum ? ['p1', 'p2', 'totalMomentum'] : ['v1', 'v2'];
    const values = data.flatMap(point => fields.map(field => point[field]));
    const lo = Math.floor(Math.min(0, ...values));
    const hi = Math.ceil(Math.max(1, ...values));
    const end = Math.max(1, Math.ceil(sim.t * 2) / 2);
    const x = t => 31 + 181 * t / end;
    const y = v => 96 - 67 * (v - lo) / (hi - lo);
    const label = (x, y, text, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="#65594d" font-size="11.5">${text}</text>`;
    function plot(field, color, width, dashed = false) {
      const path = data.map(point => `${x(point.t).toFixed(3)},${y(point[field]).toFixed(3)}`).join(' ');
      return `<polyline points="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" ${dashed ? 'stroke-dasharray="5 3"' : ''}/>
        <circle cx="${x(sim.t)}" cy="${y(data.at(-1)[field])}" r="${width + .5}" fill="${color}"/>`;
    }
    const ticks = [...new Set([hi, lo < 0 ? 0 : hi / 2, lo])];
    $(isMomentum ? 'ptChartSvg' : 'vtChartSvg').innerHTML = `
      <text x="11" y="16" font-size="12.5" font-weight="700" fill="#4a4037">${isMomentum ? '动量 p–t  (kg·m/s)' : '速度 v–t  (m/s)'}</text>
      ${ticks.map(v => `<path d="M31 ${y(v)}H212" stroke="#d4cbbd"/>${label(25, y(v) + 4, v, 'end')}`).join('')}
      <path d="M31 23V97M31 ${y(0)}H212" fill="none" stroke="#998d7d"/>
      ${[0, end / 2, end].map(t => label(x(t), 114, t === end ? t + ' s' : t)).join('')}
      ${sim.collision ? `<path d="M${x(sim.collision.t)} 23V98" stroke="#ac8d66" stroke-dasharray="3 3"/>` : ''}
      ${isMomentum ? `<path d="M31 ${y(data[0].totalMomentum)}H212" stroke="#c7911b" stroke-dasharray="3 3" opacity=".65"/>` + plot('totalMomentum', '#d2a02b', 5.6) : ''}
      ${plot(fields[0], blue, 2.8)}${plot(fields[1], coral, 2.6, sim.stuck)}`;
  }

  function currentStep() {
    return ui.cradle ? lesson.CRADLE : lesson.STEPS[ui.stepIndex];
  }

  function context() {
    const step = currentStep();
    const free = !ui.cradle && step.id !== 'challenge' && step.id !== 'momentum' &&
      !lesson.matches(sim.initial, step.preset) && !step.choices?.some(c => lesson.matches(sim.initial, c.preset));
    return { ...ui, free, mode: ui.cradle ? 'cradle' : 'collision', stepId: step.id || 'cradle',
      initial: sim.initial, started: sim.t > 0, observed: !!sim.collision, canPredict: !!shell,
      count: cradle.count, transfers: cradle.transferCount, dragging: !!drag, drawerOpen: $('parentDrawer').open };
  }

  function drawFeedback() {
    const result = ui.cradle ? lesson.cradleFeedback(cradle) : lesson.feedback(ui.stepIndex, sim, ui.prediction, ui.showChart, !!shell);
    if (shell) shell.feedback(result, context());
    else {
      $('lessonFeedback').textContent = result;
      show('lessonFeedback', !!result);
      show('lessonPrompt', !result);
    }
  }

  function drawGuide() {
    const step = currentStep();
    const ctx = context();
    const headline = ctx.free ? '你配好了一组新实验！两颗球会怎么走呢？'
      : (!ui.showChart && step.headlineWithoutChart) || step.headline;
    const prompt = ctx.free ? '按「发射」看看，点上面的步骤可以摆回原样。' : (!shell && step.fallbackPrompt) || step.childPrompt;
    if (shell) shell.render({ step, index: ui.cradle ? -1 : ui.stepIndex, context: ctx, headline, prompt });
    else {
      $('lessonHeadline').textContent = headline;
      $('lessonPrompt').textContent = prompt;
    }
  }

  function getHintState() {
    const state = hints?.getState() || { enabled: ui.hintsEnabled, staticVisible: ui.hintsEnabled,
      completed: [], visible: false, activeId: null, type: null, label: null };
    return { ...state, guideCollapsed: ui.collapsed };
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

  function setHintsEnabled(on) {
    ui.hintsEnabled = !!on;
    hints?.setEnabled(on);
    pressed($('btnToggleHints'), ui.hintsEnabled);
    show('trayHint', ui.hintsEnabled);
    drawLauncher();
    drawCradle();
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
        reset: action => resetRail(action.preset),
        cradle: action => toggleCradle(action.value),
        next: () => selectLessonStep(ui.stepIndex + 1)
      }
    });
    if (!shell) {
      // 离线缺教学栏时仍能换实验、收起文字、操作器材。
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
    const slug = lesson.SLUG || window.location?.pathname.split('/').at(-2) || 'lesson';
    hints = api?.create?.({ slug, hints: lesson.HINTS, context, anchors: {
      guesses() {
        const choices = Array.from(all('[data-predict]'), api.rectAnchor).filter(Boolean);
        if (!choices.length) return null;
        // 窄屏换行时也框住所有猜想，避免暗示某一个答案。
        const left = Math.min(...choices.map(r => r.x - r.width / 2));
        const right = Math.max(...choices.map(r => r.x + r.width / 2));
        const top = Math.min(...choices.map(r => r.y - r.height / 2));
        const bottom = Math.max(...choices.map(r => r.y + r.height / 2));
        return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
      },
      play: () => api.rectAnchor($('btnPlayPause')),
      weight3: () => api.svgAnchor(document.querySelector('[data-weight-mass="3"]'), 0, -34, 32),
      orange: () => api.svgAnchor($('ballB'), 0, 0, radius(sim.balls.B)),
      handle: () => api.svgAnchor($('launcherHandle'), 0, 100, 15),
      // 只示范手势方向，距离固定，不把答案编码进滑动终点。
      pullLeft: () => api.svgAnchor($('launcherHandle'), -40, 100),
      pullRight: () => api.svgAnchor($('launcherHandle'), 40, 100),
      bob1: () => api.svgAnchor($('bob0'), 0, 0, 42),
      bob2: () => api.svgAnchor($('bob1'), 0, 0, 42),
      lifted: () => api.svgAnchor($('cradleSvg'), hingeX(0) - 207, bobY - 137, 42)
    } });
    ui.hintsEnabled = getHintState().enabled;
    show('trayHint', ui.hintsEnabled);
    pressed($('btnToggleHints'), ui.hintsEnabled);
  }

  function drawPlayback() {
    $('appShell').classList.toggle('running', ui.running);
    $('playIcon').setAttribute('d', ui.running ? 'M3 2H7V16H3ZM11 2H15V16H11Z' : 'M4 2L16 9L4 16Z');
    const idleLabel = ui.cradle ? (cradle.count ? '继续' : '摆一摆') : sim.finished ? '再发射' : sim.t ? '继续' : '发射';
    $('playText').textContent = ui.running ? '暂停' : idleLabel;
    $('slowText').textContent = ui.timeScale === 1 ? '慢放' : `${ui.timeScale}×`;
    pressed($('btnSlowMo'), ui.timeScale !== 1);
    drawFeedback();
    hints?.refresh();
  }

  function drawControls() {
    for (const [key, v, min, max] of [['A', sim.initial.v1, 0, 8], ['B', sim.initial.v2, -4, 4]]) {
      $('velocity' + key).textContent = `${v} m/s`;
      $(`btnVelocity${key}Minus`).disabled = v <= min;
      $(`btnVelocity${key}Plus`).disabled = v >= max;
    }
    pressed($('btnElastic'), sim.e === 1);
    pressed($('btnSticky'), sim.e === 0);
    pressed($('btnToggleCradle'), ui.cradle);
    all('[data-view]').forEach(b => {
      b.disabled = ui.cradle;
      pressed(b, !ui.cradle && ui[b.dataset.view]);
    });
    show('railControls', !ui.cradle);
    show('cradleControls', ui.cradle);
    show('collisionStage', !ui.cradle);
    show('cradleStage', ui.cradle);
    show('momentumCard', ui.showMomentum);
    show('chartDrawer', ui.showChart);
    $('collisionStage').classList.toggle('compact', !ui.showChart && !ui.showMomentum);
    drawPlayback();
  }

  function drawFrame() {
    $('timerValue').textContent = fixed(ui.cradle ? cradle.t : sim.t) + ' s';
    if (ui.cradle) {
      drawCradle();
    } else {
      drawMotion();
      if (ui.showChart) {
        drawChart(false);
        drawChart(true);
      }
    }
  }

  function redraw() {
    drawGuide();
    drawControls();
    if (!ui.cradle) {
      drawLauncher();
      buildBall('A');
      buildBall('B');
      if (ui.showMomentum) drawMomentum();
    }
    drawFrame();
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

  function resetRail(changes = {}) {
    cancelDrag();
    pause();
    ui.cradle = false;
    ui.prediction = null;
    chooseMass(null);
    K.resetSimulation(sim, changes);
    $('impact').replaceChildren();
    $('endPad').classList.remove('cushion');
    redraw();
  }

  function useDefaultPace(step) {
    ui.timeScale = step.timeScale ?? 1;
    defaultSlowMotion = ui.timeScale !== 1;
  }

  function selectLessonStep(idx) {
    ui.stepIndex = clamp(Math.trunc(idx) || 0, 0, lesson.STEPS.length - 1);
    const step = lesson.STEPS[ui.stepIndex];
    useDefaultPace(step);
    ui.showMomentum = !!step.showMomentum;
    ui.showChart = !!step.showChart;
    ui.showVelocity = !!step.showVelocity;
    resetRail(step.preset);
  }

  function toggleCradle(on) {
    cancelDrag();
    pause();
    chooseMass(null);
    ui.cradle = !!on;
    useDefaultPace(currentStep());
    cradle = K.createCradle();
    $('cradleImpact').replaceChildren();
    redraw();
  }

  function pullCradleBalls(count) {
    cancelDrag();
    if (!ui.cradle) toggleCradle(true);
    pause();
    K.pullCradleBalls(cradle, count);
    $('cradleImpact').replaceChildren();
    drawFrame();
    play();
  }

  function advance(seconds) {
    if (ui.cradle) {
      const count = cradle.transferCount;
      K.stepCradle(cradle, seconds);
      if (cradle.transferCount !== count) {
        if (count === 0) {
          hints?.complete('swing');
          if (cradle.count === 2) hints?.complete('pair');
        }
        const rightward = cradle.transferCount % 2;
        const split = rightward ? 5 - cradle.count : cradle.count;
        impact('cradleImpact', hingeX(split) - 42, bobY, false);
        drawFeedback();
      }
    } else {
      const before = sim.collision;
      const launching = sim.t < .12;
      K.stepExactSeconds(sim, seconds);
      if (launching) drawLauncher();
      if (!before && sim.collision) {
        impact('impact', px(sim.collision.x), Y, sim.stuck);
        if (ui.showMomentum) drawMomentum();
        drawFeedback();
      }
      if (sim.finished) {
        const end = sim.events.at(-1);
        if (end.type === 'boundary') {
          if (end.side !== 'right') $('startPad').classList.add('cushion');
          if (end.side !== 'left') $('endPad').classList.add('cushion');
        }
        pause();
      }
    }
    drawFrame();
    if (!ui.running) hints?.refresh();
  }

  function play() {
    if (ui.running || drag || document.hidden) return;
    if (ui.cradle && !cradle.count) K.pullCradleBalls(cradle, 1);
    if (!ui.cradle && sim.finished) resetRail();
    chooseMass(null);
    ui.running = true;
    if (!ui.cradle && !sim.t) {
      if (currentStep().id === 'predict') hints?.complete('launch');
      if (currentStep().id === 'challenge' && hints?.seen?.('speed')) hints.complete('challengeLaunch');
    }
    drawPlayback();
    if (playback) playback.start();
    else fallbackTimer = setInterval(() => advance(.02 * ui.timeScale), 20);
  }

  function ballNumber(which) {
    if (['A', 'a', 'blue', '1', 1].includes(which)) return 1;
    if (['B', 'b', 'orange', 'coral', '2', 2].includes(which)) return 2;
    throw new RangeError('请选择 A 或 B');
  }

  function setBallMass(which, mass) {
    const key = 'm' + ballNumber(which);
    if (sim.initial[key] === mass) {
      chooseMass(null);
      return;
    }
    resetRail({ [key]: mass });
  }

  function recordSpeedChange(before) {
    if (currentStep().id === 'challenge' && sim.initial.v1 !== before) hints?.complete('speed');
  }

  function setBallVelocity(which, v) {
    const n = ballNumber(which);
    const clamped = n === 1 ? clamp(v, 0, 8) : clamp(v, -4, 4);
    if (sim.initial['v' + n] === clamped) return;
    const before = sim.initial.v1;
    resetRail({ ['v' + n]: clamped });
    if (n === 1) recordSpeedChange(before);
  }

  function setRestitution(e) {
    if (![0, 1].includes(e)) throw new RangeError('请选择弹性（1）或粘合（0）');
    if (sim.initial.e === e) return;
    resetRail({ e });
  }

  function chooseMass(mass) {
    ui.selectedMass = mass;
    all('[data-weight-mass]').forEach(weight => {
      const selected = Number(weight.dataset.weightMass) === mass;
      weight.classList.toggle('selected', selected);
      pressed(weight, selected);
    });
    $('trayHint').textContent = mass ? `点一下球，把它换成 ${mass} kg` : '拖砝码到球上，或轻点球换质量';
    hints?.refresh();
  }

  function tapBall(key) {
    if (ui.selectedMass) hints?.complete('weight');
    setBallMass(key, ui.selectedMass || sim.balls[key].mass % 4 + 1);
  }

  // 指针在托盘和轨道两个 SVG 间移动；统一用目标 SVG 的逆变换命中，适应缩放和触屏。
  function point(svg, event) {
    const p = svg.createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }

  function hitBall(event) {
    const p = point($('labSvg'), event);
    let closest = null;
    let distance = Infinity;
    for (const [key, ball] of Object.entries(sim.balls)) {
      const d = Math.hypot(p.x - px(ball.x), p.y - Y);
      if (d < distance && d < radius(ball) + 34) {
        closest = key;
        distance = d;
      }
    }
    return closest;
  }

  function releaseDrag() {
    const active = drag;
    // releasePointerCapture 可能触发 lostpointercapture，先让旧指针失效。
    drag = null;
    if (active.svg.hasPointerCapture(active.id)) active.svg.releasePointerCapture(active.id);
    show('dragGhost', false);
    $('dragGhost').replaceChildren();
    all('.target').forEach(el => el.classList.remove('target'));
    return active;
  }

  function cancelDrag(resume = false) {
    if (!drag) return;
    const { before } = releaseDrag();
    sim = before.sim;
    cradle = before.cradle;
    ui.prediction = before.prediction;
    chooseMass(before.selectedMass);
    redraw();
    if (resume && before.running && !document.hidden) play();
  }

  function previewLauncher(v1) {
    const { before, baseV } = drag;
    sim = v1 === baseV ? before.sim : K.createSimulation({ ...before.sim.initial, v1 });
    ui.prediction = v1 === baseV ? before.prediction : null;
    $('impact').replaceChildren();
    $('endPad').classList.remove('cushion');
    redraw();
  }

  function startDrag(event) {
    const target = event.target.closest('[data-weight-mass], #launcher, [data-pull]');
    if (!target || drag || event.button !== 0) return;
    event.preventDefault();
    // 暂停原实验。拖动只操作新建的预览对象，松手提交，取消时直接取回原记录。
    const before = { sim, cradle, running: ui.running, prediction: ui.prediction, selectedMass: ui.selectedMass };
    pause();
    chooseMass(null);
    const svg = target.ownerSVGElement;
    svg.setPointerCapture(event.pointerId);
    const start = point(svg, event);
    drag = { id: event.pointerId, svg, start, before, moved: false };
    if (target.dataset.weightMass) {
      drag.kind = 'weight';
      drag.mass = Number(target.dataset.weightMass);
      drag.lift = event.pointerType === 'touch' ? 52 : 0;
      $('dragGhost').innerHTML = weight(drag.mass);
    } else if (target.id === 'launcher') {
      drag.kind = 'launcher';
      // 发射后滑柄已回到右端，历史初速只用于还原实验，不能作为拖动起点。
      drag.baseV = before.sim.t > 0 ? 0 : before.sim.initial.v1;
    } else {
      drag.kind = 'cradle';
      drag.count = Number(target.dataset.pull);
      const angle = cradle.balls[drag.count - 1].angle;
      drag.offsetX = start.x - hingeX(drag.count - 1) - wireLength * Math.sin(angle);
      drag.offsetY = start.y - hingeY - wireLength * Math.cos(angle);
      $('cradleImpact').replaceChildren();
    }
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const p = point(drag.svg, event);
    const dx = p.x - drag.start.x;
    if (!drag.moved && Math.hypot(dx, p.y - drag.start.y) < 5) return;
    drag.moved = true;
    if (drag.kind === 'weight') {
      $('dragGhost').style.left = `${event.clientX}px`;
      $('dragGhost').style.top = `${event.clientY - drag.lift}px`;
      show('dragGhost', true);
      const hit = hitBall(event);
      for (const key of ['A', 'B']) $('ball' + key).classList.toggle('target', key === hit);
    } else if (drag.kind === 'launcher') {
      const v = clamp(Math.round(drag.baseV - dx / handleStep), 0, 8);
      const visibleV = sim === drag.before.sim ? drag.baseV : sim.initial.v1;
      if (v !== visibleV) previewLauncher(v);
    } else {
      const left = hingeX(drag.count - 1) - p.x + drag.offsetX;
      const down = p.y - hingeY - drag.offsetY;
      const angle = Math.atan2(Math.max(0, left), Math.max(1, down));
      if (cradle === drag.before.cradle) cradle = K.createCradle();
      K.pullCradleBalls(cradle, drag.count, angle);
      drawFrame();
      drawFeedback();
    }
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type !== 'pointerup') return cancelDrag(true);
    moveDrag(event);
    // 未改变发射速度（包括拖出后又拖回）或砝码落空，都还原完整现场。
    if (drag.kind === 'launcher' && (!drag.moved || drag.before.sim.initial.v1 === sim.initial.v1)) return cancelDrag(true);
    const hit = drag.kind === 'weight' && drag.moved ? hitBall(event) : null;
    if (drag.kind === 'weight' && drag.moved && !hit) return cancelDrag(true);
    const finished = releaseDrag();
    if (finished.kind === 'weight') {
      if (!finished.moved) chooseMass(finished.mass);
      else {
        hints?.complete('weight');
        setBallMass(hit, finished.mass);
      }
    } else if (finished.kind === 'launcher') {
      recordSpeedChange(finished.before.sim.initial.v1);
    } else if (finished.kind === 'cradle') {
      if (finished.moved && !cradle.count) toggleCradle(true);
      else if (!finished.moved) pullCradleBalls(finished.count);
      else play();
    }
  }

  function bindControls() {
    bindTeaching();
    all('[data-view]').forEach(b => b.onclick = () => {
      ui[b.dataset.view] = !ui[b.dataset.view];
      redraw();
    });
    $('btnCloseChart').onclick = () => $('btnToggleChart').click();
    $('btnCloseMomentum').onclick = () => $('btnToggleMomentum').click();
    $('btnToggleCradle').onclick = () => toggleCradle(!ui.cradle);
    all('[data-count]').forEach(b => b.onclick = () => pullCradleBalls(Number(b.dataset.count)));
    $('btnElastic').onclick = () => setRestitution(1);
    $('btnSticky').onclick = () => setRestitution(0);
    $('btnPlayPause').onclick = () => ui.running ? pause() : play();
    $('btnSlowMo').onclick = () => {
      ui.timeScale = defaultSlowMotion || ui.timeScale === .25 ? 1 : ui.timeScale / 2;
      defaultSlowMotion = false;
      drawPlayback();
    };
    $('btnReset').onclick = () => ui.cradle ? toggleCradle(true) : resetRail();
    for (const key of ['A', 'B']) {
      const adjust = delta => {
        cancelDrag();
        setBallVelocity(key, sim.initial['v' + ballNumber(key)] + delta);
      };
      $(`btnVelocity${key}Minus`).onclick = () => adjust(-1);
      $(`btnVelocity${key}Plus`).onclick = () => adjust(1);
      $('ball' + key).onclick = () => tapBall(key);
    }
    if (window.LabAudio?.unlock) {
      document.addEventListener('pointerdown', window.LabAudio.unlock, true);
      document.addEventListener('keydown', window.LabAudio.unlock, true);
    }
    $('labStage').addEventListener('pointerdown', startDrag);
    window.addEventListener('pointermove', moveDrag);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(type, endDrag);
    const cancelOnResize = () => { if (drag) cancelDrag(true); };
    window.addEventListener('resize', cancelOnResize);
    window.addEventListener('orientationchange', cancelOnResize);
    $('labStage').addEventListener('keydown', event => {
      const target = event.target;
      if (target.id === 'launcher' && event.key.startsWith('Arrow')) {
        event.preventDefault();
        const nextV = clamp(sim.initial.v1 + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? 1 : -1), 0, 8);
        if (nextV !== sim.initial.v1) setBallVelocity('A', nextV);
      }
      if (!['Enter', ' '].includes(event.key) || !target.matches('g[role=button]')) return;
      event.preventDefault();
      if (target.dataset.weightMass) chooseMass(Number(target.dataset.weightMass));
      if (target.dataset.ball) tapBall(target.dataset.ball);
      if (target.dataset.pull) pullCradleBalls(Number(target.dataset.pull));
    });
    if (!playback) document.addEventListener('visibilitychange', () => { if (document.hidden) onHidden(); });
  }

  function getSnapshot() {
    const sample = K.sample(sim);
    const describe = ball => ({ ...ball, momentum: ball.mass * ball.v, kineticEnergy: ball.mass * ball.v ** 2 / 2 });
    const horizontal = cradle.balls.reduce((sum, b) => sum + b.mass * b.vx, 0);
    const kinetic = cradle.balls.reduce((sum, b) => sum + b.mass * b.v ** 2 / 2, 0);
    // 返回独立快照，外部验收脚本不能改变仿真历史。
    return JSON.parse(JSON.stringify({
      ...sample, t: ui.cradle ? cradle.t : sim.t, running: ui.running, timeScale: ui.timeScale,
      mode: ui.cradle ? 'cradle' : 'collision', stepIndex: ui.stepIndex, stepId: currentStep().id || 'cradle',
      ui, prediction: ui.prediction, guideCollapsed: ui.collapsed, parentDrawerOpen: $('parentDrawer').open,
      initial: sim.initial, e: sim.e, restitution: sim.e, stuck: !ui.cradle && sim.stuck, finished: !ui.cradle && sim.finished,
      totalMomentum: ui.cradle ? horizontal : sample.totalMomentum,
      totalKineticEnergy: ui.cradle ? kinetic : sample.totalKineticEnergy,
      ballA: describe(sim.balls.A), ballB: describe(sim.balls.B), collision: sim.collision,
      events: sim.events, history: [...sim.history, sample], ghosts: sim.ghosts,
      cradle: { ...cradle, totalMomentum: horizontal, totalKineticEnergy: kinetic }
    }));
  }

  window.LabTextures?.applyProceduralTextures?.();
  buildTrack();
  buildTray();
  buildCradle();
  bindControls();
  selectLessonStep(0);
  const labApi = {
    getSnapshot, selectLessonStep, setBallMass, setBallVelocity, setRestitution, toggleCradle, pullCradleBalls,
    getHintState, setHintsEnabled, setGuideCollapsed,
    stepExactSeconds(seconds) { cancelDrag(); pause(); advance(seconds); return getSnapshot(); }
  };
  window.__COLLISION_LAB__ = labApi;
  window.__LAB__ = labApi;
})();
