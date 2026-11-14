const DAY_MS = 86400000;

// Source time stays exact. Decorative motion uses a logarithmic scale so each
// timeline speed remains visibly different without turning a stroll into a blur.
export function illustrationRate(speed) {
  const value = Number.isFinite(speed) ? Math.max(0, speed) : 1;
  return value <= 1 ? value : Math.min(8, 1 + Math.log10(value));
}

export function createSceneClock({reducedMotion = false, now = () => performance.now()} = {}) {
  let state = {timeMs: 0, sourceTimeMs: null, playing: true, speed: 1, historical: false, anchoredAt: now()};
  function timeMs(at = now()) {
    const elapsed = state.playing && !reducedMotion ? Math.max(0, at - state.anchoredAt) * illustrationRate(state.speed) : 0;
    return state.timeMs + elapsed;
  }
  return {
    timeMs,
    state: () => ({...state}),
    update({timeMs: source, playing = true, speed = 1, historical = false, reason} = {}, at = now()) {
      const current = timeMs(at);
      const sourceTimeMs = Number.isFinite(source) ? source : state.sourceTimeMs;
      const reset = Boolean(historical) !== state.historical || ['seek', 'restart', 'step', 'load'].includes(reason)
        || (!state.playing && sourceTimeMs !== state.sourceTimeMs);
      // A seek picks a repeatable daily pose; regular updates never reset its
      // phase. Settle the previous rate before accepting a changed speed.
      state = {timeMs: reset && sourceTimeMs !== null ? ((sourceTimeMs % DAY_MS) + DAY_MS) % DAY_MS : current,
        sourceTimeMs, playing: Boolean(playing), speed: Number.isFinite(speed) ? Math.max(0, speed) : 1,
        historical: Boolean(historical), anchoredAt: at};
      return {reset, state: {...state}};
    },
  };
}
