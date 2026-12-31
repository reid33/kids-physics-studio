/**
 * 首页和各课共用的蜂蜜橡木台面。固定种子，纯前端、离线生成。
 */
(function (global) {
  'use strict';

  function mulberry32(seed) {
    return function () {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateOakWoodDataUrl() {
    const w = 512;
    const h = 384;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const rand = mulberry32(202607);

    // 温暖蜂蜜橡木底色渐变
    const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0, '#DFBE92');
    baseGrad.addColorStop(0.45, '#D4AC7A');
    baseGrad.addColorStop(1, '#C59862');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // 宽木板拼接微妙色差
    const plankHeights = [96, 98, 94, 96];
    let py = 0;
    for (let p = 0; p < plankHeights.length; p++) {
      const ph = plankHeights[p];
      const tint = p % 2 === 0 ? 'rgba(255, 240, 215, 0.08)' : 'rgba(130, 82, 36, 0.06)';
      ctx.fillStyle = tint;
      ctx.fillRect(0, py, w, ph);

      // 细密水平橡木年轮与木纤维
      for (let i = 0; i < 65; i++) {
        const y = py + rand() * ph;
        const amp = 0.6 + rand() * 2.2;
        const freq = 0.008 + rand() * 0.015;
        const phase = rand() * Math.PI * 2;
        const dark = rand() > 0.35;
        ctx.strokeStyle = dark
          ? 'rgba(132, 84, 38, ' + (0.04 + rand() * 0.09).toFixed(3) + ')'
          : 'rgba(252, 232, 198, ' + (0.04 + rand() * 0.07).toFixed(3) + ')';
        ctx.lineWidth = 0.6 + rand() * 1.6;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const offset = Math.sin(x * freq + phase) * amp;
          if (x === 0) ctx.moveTo(x, y + offset);
          else ctx.lineTo(x, y + offset);
        }
        ctx.stroke();
      }

      // 细腻木射线微孔
      for (let k = 0; k < 140; k++) {
        const rx = rand() * w;
        const ry = py + rand() * ph;
        const rw = 4 + rand() * 18;
        ctx.fillStyle = 'rgba(116, 72, 30, ' + (0.04 + rand() * 0.06).toFixed(3) + ')';
        ctx.fillRect(rx, ry, rw, 0.9);
      }

      // 极淡木板接缝线
      if (p > 0) {
        ctx.fillStyle = 'rgba(112, 68, 28, 0.14)';
        ctx.fillRect(0, py, w, 1);
        ctx.fillStyle = 'rgba(255, 244, 224, 0.16)';
        ctx.fillRect(0, py + 1, w, 1);
      }
      py += ph;
    }

    return canvas.toDataURL('image/png');
  }

  function applyProceduralTextures() {
    try {
      const woodUrl = generateOakWoodDataUrl();
      if (woodUrl) {
        document.documentElement.style.setProperty('--oak-wood-url', 'url("' + woodUrl + '")');
      }
    } catch (e) {
      // 保留 CSS 渐变降级方案
    }
  }

  global.LabTextures = {
    applyProceduralTextures: applyProceduralTextures
  };
})(window);
