/* 在首次用户手势中唤醒 iPad 的音频上下文。没有 Web Audio 时静音运行。 */
(function () {
  'use strict';
  let audio;
  const sounds = {
    metal: [[1150, 1040, .054, .105], [2670, 2500, .027, .063], [4750, 4050, .018, .026]],
    clay: [[185, 69, .105, .14], [380, 89, .03, .06]],
    tap: [[680, 420, .032, .045]]
  };

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || audio?.state === 'running') return;
    try {
      if (!audio) {
        audio = new Audio();
        const silent = audio.createBufferSource();
        silent.buffer = audio.createBuffer(1, 1, audio.sampleRate);
        silent.connect(audio.destination);
        silent.start();
      }
      if (audio.state !== 'running') audio.resume().catch(() => {});
    } catch { audio = null; }
  }

  function play(name) {
    if (audio?.state !== 'running') return;
    const now = audio.currentTime;
    for (const [hz, end, level, duration] of sounds[name] || []) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.setValueAtTime(hz, now);
      tone.frequency.exponentialRampToValueAtTime(end, now + duration);
      gain.gain.setValueAtTime(.0001, now);
      gain.gain.linearRampToValueAtTime(level, now + .002);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      tone.connect(gain).connect(audio.destination);
      tone.start(now);
      tone.stop(now + duration);
    }
  }

  window.LabAudio = { unlock, play };
})();
