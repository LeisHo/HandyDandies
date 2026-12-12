// visibility-tick-loop.js: one shared requestAnimationFrame chain that stops while the page is hidden
// or unfocused, and reports a normal dt on resume. No dependencies. Vendored from the 3JS ENGINE
// project.
// Load as a PLAIN script before any caller: window.VisibilityTickLoop.registerTick((dt, now) => {})
// returns unregister().
// A cursor tracker should also skip input while window.VisibilityTickLoop.isPaused().
// see CLAUDE.md § Gotchas ("is a vendored copy")
(function () {
    if (window.VisibilityTickLoop) return; // idempotent if this file is ever included twice

    // Paused when hidden, or when unfocused (hasFocus() is the proxy for a window covering the page),
    // unless the predicate from setKeepRunningUnfocused() is true. A hidden tab is always paused.
    // Local addition, not in the 3JS ENGINE copy.
    // see CLAUDE.md § Gotchas ("has a local addition (2026-11-03)")
    let keepRunningUnfocused = null;
    function isPaused() {
        return document.hidden || (!document.hasFocus() && !(keepRunningUnfocused && keepRunningUnfocused()));
    }

    const callbacks = new Set();
    const resumeCallbacks = new Set();
    // null means "the next tick should report dt=0" -- true both before the
    // very first tick ever runs, and immediately after a resume-from-pause.
    let lastTime = null;
    let rafId = null;
    let wasPaused = isPaused();

    function tick(now) {
        rafId = null;
        // An already-queued frame can fire just after pausing: do no work and don't reschedule
        // (handlePauseStateChange() restarts the chain).
        if (isPaused()) { lastTime = null; return; } // (also when the keep-running predicate just turned false: the next tick after the chain restarts reports dt 0)
        const dt = lastTime === null ? 0 : Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;
        callbacks.forEach(cb => {
            try { cb(dt, now); } catch (err) { console.error('[VisibilityTickLoop] a registered tick callback threw', err); }
        });
        schedule();
    }

    function schedule() {
        if (rafId === null && !isPaused() && callbacks.size > 0) {
            rafId = requestAnimationFrame(tick);
        }
    }

    // For visibilitychange, blur and focus. Acts only on a real transition: one change can fire
    // several events (minimizing fires visibilitychange and blur).
    function handlePauseStateChange() {
        const paused = isPaused();
        if (paused === wasPaused) { if (!paused) schedule(); return; } // schedule(): the chain may have stopped itself without a state change (the keep-running predicate turned false while unfocused)
        wasPaused = paused;
        if (paused) return; // tick()/schedule() already stop themselves; nothing else to do
        // Drop the paused gap so the next tick doesn't see a huge dt.
        lastTime = null;
        resumeCallbacks.forEach(cb => {
            try { cb(); } catch (err) { console.error('[VisibilityTickLoop] a registered onResume callback threw', err); }
        });
        schedule();
    }

    document.addEventListener('visibilitychange', handlePauseStateChange);
    window.addEventListener('blur', handlePauseStateChange);
    window.addEventListener('focus', handlePauseStateChange);

    window.VisibilityTickLoop = {
        // cb(dt, now) runs each tick while active. Returns a function that unregisters only this
        // callback.
        registerTick(cb) {
            callbacks.add(cb);
            schedule();
            return () => callbacks.delete(cb);
        },
        // Fires when the loop becomes active again. Returns an unregister function.
        onResume(cb) {
            resumeCallbacks.add(cb);
            return () => resumeCallbacks.delete(cb);
        },
        // Exposed so other page work (e.g. cursor tracking) can stop under the same conditions.
        isPaused,
        // Keeps the loop running while the window is unfocused (never while the tab is hidden) as long as fn() returns true; fn is read on every tick and on every focus / blur / visibility event.
        setKeepRunningUnfocused(fn) { keepRunningUnfocused = typeof fn === "function" ? fn : null; handlePauseStateChange(); },
    };
})();
