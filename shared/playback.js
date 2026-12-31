(function (exports) {
  'use strict';

  function create({ advance, getScale = () => 1, maxDt = .06, onHidden, host = window }) {
    let frame = null;
    let last = null;
    function tick(now) {
      const previous = last;
      last = now;
      if (previous !== null) advance(Math.min((now - previous) / 1000, maxDt) * getScale());
      // advance 可以在触板等事件中同步停表。
      if (frame !== null) frame = host.requestAnimationFrame(tick);
    }
    function start() {
      if (frame === null && !host.document.hidden) frame = host.requestAnimationFrame(tick);
    }
    function stop() {
      if (frame !== null) host.cancelAnimationFrame(frame);
      frame = last = null;
    }
    function visibility() {
      if (host.document.hidden) {
        stop();
        onHidden?.();
      }
    }
    host.document.addEventListener('visibilitychange', visibility);
    return { start, stop, destroy() {
      stop();
      host.document.removeEventListener('visibilitychange', visibility);
    } };
  }

  exports.create = create;
  if (typeof window !== 'undefined') window.LabPlayback = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
