# HANDY DANDIES — Project Progress

**This is a live document, not a log.** It holds only the current picture —
what's being worked on right now, what's recently done, and what's next. It
does **not** accumulate a running history of every past session; that
history already lives in `CHANGELOG.txt` (the append-only, authoritative
record — see CLAUDE.md §4a/§4). When something here is finished and no
longer relevant to understand what's current, remove it from this file
rather than leaving it to pile up. Rewrite the sections below in place at
each real update — don't append a new dated block underneath the old one.

This doc functionally doubles as a handoff document (CLAUDE.md §4c): a
brand-new AI chat with no prior context should be able to read this file
alone and know exactly where the project currently stands, and pick up the
work seamlessly from there.

--------------------------------------------------------------------------------

## Currently working on

**2026-12-05: fixed the desktop showing 3-6 columns: this touchscreen PC was classified Landscape whenever the window was under 768 px tall (b724d2d0).** Confirmed fixed by the user after a hard refresh. What flipped the classification that day is unknown.

**2026-11-30: every hand's crop point (crop x whichever bone it cuts) is pinned to ground 0 by a final per-frame pass; Offset, Offset To Camera, startup rise, Pose Offset and velocity displacement still move hands from there (afcb18fa, main.js?v=623).** Checked by node only, not in the app.

**2026-11-30: the point where the crop cuts the arm now sits on the hand's field position (b5f88bfe, main.js?v=622).** Less crop pushes the hand further out; applies to cursor-tracked and click-function crop. Checked by node only, not in the app.

**2026-11-29: Wrist Crop now shows the cursor-tracked crop until the progression value passes it (b5c95324, main.js?v=620).** The value rises from 0 or falls from 100 toward the function's Wrist Crop; at full progress the function wins whatever the cursor does. Checked by node only, not in the app.

**2026-11-28: click functions have a Wrist Crop group (9651f249, main.js?v=618).** Sets the crop value with a distance curve, progression curve and loop retransition. Checked by node only, not in the app. The model item selectors (2026-11-19) and slider multi-select (2026-11-27) were committed and pushed afterwards (e23c0e56, main.js?v=619), also not checked on screen.

**2026-11-19: model selectors are item selectors (Hands group, Loading Preview, Render Skeleton In Front).** Hand Models gained Rename / + Group / Sort by (name, date uploaded, date modified) and a size + triangles text on every row; the Loading Preview Model and Skeleton Model dropdowns are now item selectors of their own (the old selects are hidden backing controls). Numbers for built-ins come from data/processed/hand-models-meta.json (re-run scripts/active/build-hand-model-meta.js after adding or re-exporting a model). Small Scale Models' per-level dropdowns and Crop Geometry are still dropdowns. Checked in the Browser pane by DOM only (the local startup is too slow to see the panel), not committed. See CHANGELOG 2026-11-19.

**2026-10-15: Small Scale Models shipped (Hands group > "Small Scale Models", default off).** 9 lower-res models (HD-300 ... HD-8k, 366 ... 8,144 tris, same rig) are in data/processed/HAND3D/; the subgroup has an on/off checkbox, + Add Level, and per level a Z slider + model dropdown + delete; a hand uses the deepest level whose Z >= its world Z. Verified through the real controls in the page; NOT yet checked on the user's real saved layout (HANDS group restore), imported local models as levels, or real frame time. See CHANGELOG.txt / CLAUDE.md 2026-10-15.

**2026-10-15: off-screen finger-curl skip shipped (Quality / Performance > "Skip Finger Curls For Off-Screen Hands", default on).** Hands outside every camera's view (plus a margin) keep all their pose numbers current but skip the finger-curl bone writes until they are back in view; verified bit-identical on return in the page, real frame-time gain NOT yet measured (check with the Frame Rate Log PROFILE lines, toggling the checkbox, on a real device). Next planned: distance-based low-poly hand models (user is preparing 2-3 lower-res versions of the GLB with the same skeleton); not started. See CHANGELOG.txt / CLAUDE.md 2026-10-15.

**Nothing in progress right now.** Most recent work (2026-10-11): all 3 curve-editor widgets now have bezier handles -- Arm Length and Wrist
Splay's own curve widgets were deliberately separate, older code that never got the interaction layer `buildGenericCurveWidget()` already had;
ported it in verbatim (UI-only, the underlying curve math already read a point's h1/h2 override unconditionally). Verified live via real
Alt-drag/Shift-drag `PointerEvent` dispatch on a real saved curve. See CLAUDE.md's and CHANGELOG.txt's matching 2026-10-11 entries. `main.js`
`?v=319` -> `?v=320`.

**2026-10-04 -- Playback speed: pose pass 3.2x faster (`main.js` `?v=302`).**
Finger-curl matrix refresh no longer recomputes descendants, one wrist refresh per hand,
Tip Twist direction from current matrices, generated `lerpPoseValues`. Oracle-verified
(max 0.000074 deg). "Pop after the 2nd click" not reproducible as a pose discontinuity;
most likely the mass-event frame fixed in v=301. Waiting on a real-machine frame profile.
See CHANGELOG.txt.

**2026-10-04 -- Mass-event frame spikes fixed (log-label DOM query memoized).** Profile log: idle 41 fps (was ~10),
playback 12-19 fps, spikes of 87-117 ms hand logic at mass trigger/interrupt events -- caused by an unconditional
DOM query per hand per event (400 ms for 312 lookups), now cached. `main.js` `?v=301`. Remaining playback cost:
finger-curl pose pass + per-hand pose-object allocation.

**2026-10-04 -- Log Frame Profile added; waiting on a profile log from the user's machine.** Post-optimisation
logs: playback ~100-170 ms frames (was 180-380), idle still ~100+ ms -- not the hand logic. `main.js` `?v=300`.

**2026-10-04 -- Finger-curl math 2.15x faster; idle hands skip it when unchanged.** Pose pass 47 -> 21.7 ms
(156 hands, sandbox); idle frame 47 -> 2 ms; verified bone-for-bone against the kept reference
implementation (5.5e-5 deg worst of 400 trials). `main.js` `?v=299`. Next: user to confirm the real-machine
frame rate. See CHANGELOG.txt.

**2026-10-04 -- "Flash after the 2nd click": not reproduced; Pose Jump Log added.** Likely-but-unconfirmed
cause: Trigger 1 has Pause 0 ms + Retransition (fist and straight back). New Debug-group Pose Jump Log
records one-frame bone/position pops with the active functions/phases. Waiting on the user's log.
`main.js` `?v=298`. See CHANGELOG.txt.

**2026-10-04 -- Glide To Pose 1 (default OFF) + First Transition Time Scale.** Off = the current pose
is Pose 1; on = glide to Pose 1, optionally time-scaled. Existing sequence functions now default to
off. `main.js` `?v=297`. See CHANGELOG.txt.

**2026-10-04 -- Reverse Sequence checkbox (Sequence mode click functions + Multi Trigger).**
`${p}ReverseSequence`; `selectedSequenceEntries()` feeds trigger start. `main.js` `?v=296`.

**2026-10-04 -- Loading animation smoothness: dev-mode panel build sliced to ~10 ms steps.**
Long tasks during startup: ~15 x 70-280 ms -> 3 (max 83 ms before the reveal). Field build starts
in parallel with the restore. `main.js` `?v=295`. See CHANGELOG.txt.

**2026-10-04 -- Loading preview stays up through the loading screen.** The restore's
Show Loading Preview=OFF no longer hides it, and camera read-back sliders no longer force a
post-restore rebuild. `main.js` `?v=293`. See CHANGELOG.txt.

**2026-10-04 -- New field hands start already facing the cursor (no visible settle).**
`currentArmRotationQuat` is seeded at the cursor-facing orientation instead of the base
orientation. Not verified live (animate loop paused in this sandbox). `main.js` `?v=292`.

**2026-10-04 -- Startup: no white screen, loading hand first, field built behind it.**
localStorage startup cache applied before the scene exists + head-script background;
preview builds at model-ready; hand field and custom-function restore are built in
frame slices; `rebuildField()` no longer runs during the restore. Normal visitors: no
long tasks. Dev mode: short 70-280 ms hitches from live panel DOM. Also fixed the
settings endpoint serving CDN-stale data (why "Show Loading Preview" seemed not to
save) and Multi Trigger's position in hold-kind functions. `main.js` `?v=291`,
`devPanel.js` `?v=59`. See CHANGELOG.txt.

**2026-10-04 -- Startup 26 s -> 4 s (dev mode); Loading Preview log + fixes; Save keeps
panel geometry.** Dev mode ran the whole settings restore twice (custom-function
rebuild 5.9 s + 9.6 s, with duplicate registrations); now once (1.5 s). Startup
loading preview now waits for restored settings (it was showing code defaults),
uses the app background while loading, and has a Debug-group log. Save now writes
panel size/position (it silently didn't with the remote endpoint). `main.js`
`?v=287`, `devPanel.js` `?v=57`. "Show Loading Preview" checkbox could not be
reproduced as broken -- see CHANGELOG.txt.

**2026-10-04 -- Hand Axes Offset mode, Multi Trigger add-duplicates-base, Tween Stop
now decelerates a looping hand.** Third Offset Mode rotates the offset by the
hand's own frozen orientation; "+ Add Trigger" copies the base function's
settings; a hold released during loop 2+ now slows to a stop instead of freezing.
`main.js` `?v=283`, `devPanel.js` `?v=55`; 16-assert test + load check pass; not
run in a browser. See CHANGELOG.txt.

**2026-10-04 -- Easing Curve redesigned as a SPEED PROFILE.** X = 0-100% of the
transition, Y = speed from slowest to fastest, with the bounds taken from the
function's own speed settings (its Animation Speed Curve range if on, else the
speed slider's min/max). The transition's total time now comes from the
profile. Forward ramp + hold stopping phase only. Default curve is flat 0.5.
`main.js` at `?v=282`; 24-assert profile test + load check pass; not run in a
browser. See CHANGELOG.txt for the limits.

**2026-10-04 -- Click-function distance-from-cursor settings now use world X/Y
only.** Start time / speed / start-distance / retransition / tween-stop curves
and the offset curves ignore Z. Cursor-tracking features (arm length, wrist
splay, arm/palm rotation, render order) intentionally stay 3D. `main.js` at
`?v=281`; load check passes; not run in a browser. See CHANGELOG.txt.

**2026-10-04 -- FIXED: Loading Preview was drawing a hand ~100x too small.**
The HandipantsOL.glb swap changed model units by 100x (bounds radius 0.2295
vs the 22.97 the saved preview cameras were tuned for), so presets framed
empty space. With a preset applied the preview hand is now scaled back up and
centred on the preset's target. Verified by simulating the formula on the live
page (0% -> 2.96% coverage, in frame); the patched build itself is not yet run
in a browser. `main.js` at `?v=280`. See CHANGELOG.txt.

**2026-10-04 -- FIXED production outage (pause button missing, hands not
loading).** The curve-editor-extras round declared 3 module-level consts ~4,000
lines below the top-level code that builds the curve widgets -> TDZ
ReferenceError aborted the module. Consts moved to the early-state block.
New `tests/top-level-load-check.js` reproduces the crash on the broken commit
and passes on the fix; run it before pushing any `main.js` change (it cannot
catch async-path or logic bugs). `main.js` at `?v=279`. Needs a hard refresh.

**2026-10-04 -- Curve editor extras ported from the dev panel template.**
All 3 curve widgets now have an interpolation-method dropdown (10 methods),
a Graph Opacity slider and Mirror X / Mirror Y buttons, backed by method
support in `evaluateArmLengthCurve()`. Method/opacity are stored on the first
point of the saved JSON array, omitted at defaults, so existing curves are
unchanged. The other 2 requested items (plain-slider click-to-edit bounds,
range-bar bounds at each end) were already in the project and were left
alone. `main.js` at `?v=278`; 255-assert evaluator test passes; **the UI is
not verified live** (local-server truncation, 3 attempts). See CHANGELOG.txt.

**2026-10-04 -- Offset To Camera redone to the user's exact spec; same-function
interruption snap fixed.** X/Y/Z are WORLD axes; each switched-on axis moves
the hand along that axis only, toward (+) / away (-) the camera's own
coordinate on it (sign of camera-hand on that axis, full slider amount).
Curve X = distance from cursor, measured once at trigger time (frozen, so it
doesn't follow the cursor mid-move); Y = the axis's Min..Max. The earlier
line-of-sight Z was reverted. Re-triggering the same function mid-ramp now
banks the in-flight offset/rotation first (no snap back). `main.js` at
`?v=277`; logic tests pass; **not live-verified** (local-server truncation).
Open call: full slider amount along the axis, not cosine-scaled.

**2026-10-04 -- Click-function group order now follows "Click Offset Test".**
Both reference layouts list Offset, Offset To Camera, Rotation, Easing,
Animation Speed Curve, Start Time Curve, Start Distance Curve,
Retransition, (Multi Trigger / Tween Stop) -- verified identical to
custom18's saved order. Applies to new and existing functions and Multi
Trigger sub-triggers on next load. `main.js` at `?v=276`; not live-verified
(local-server truncation). Collapsed defaults for the new groups unchanged.

**2026-10-04 -- Offset To Camera REBUILT as a real-camera move; offset-curve
snap fixed; Reset button added.** Offset To Camera now moves hands along
their line of sight to the actual 3js camera (Z) and camera right/up (X/Y),
with NO cursor input -- each axis's curve X is transition progress, shown
amount = net change from the start (so Min/Max set the amplitude, Max-Min).
The "jump backwards" was the cursor-distance curves measuring from the
offset-including position (a ~9.5-unit snap at every ramp end with the real
saved ranges); they now measure from the hand's rest position. New Reset
button (right of Pause) calls `resetAllHands()` (in-place reset, no field
rebuild). `main.js` at `?v=275`; logic tests pass; **not live-verified**
(local-server truncation, 5/5) -- the Reset button has never been clicked.
Open interpretation: Min no longer an absolute start value. See CHANGELOG.txt.

**ADDED 2026-10-04 -- per-axis on/off for Offset To Camera, and the
Animation Speed Curve for every click function in every mode.** Three
default-on checkboxes (X/Y/Z) gate Offset To Camera's axes. The Speed
Curve group is no longer Single-Pose-only: it now drives Tween Speed in
Sequence/Chain mode too (forward, hold stopping, hold looping segment,
pose lap phases) via one `animSpeedMs()` helper. `main.js` at `?v=273`;
`node --check` + a 12-assert logic test pass; **not live-verified in
browser** (local-server truncation quirk, 5/5). See CHANGELOG.txt.

**ADDED 2026-10-02 -- "Offset To Camera" group, per-axis Cursor Offset
inputs, and Offset Z slider (all click functions + Multi Trigger).**
Offset To Camera is a new stackable on/off group with a Curve + Min/Max
pair per axis (camera-local right/up/forward; curve X = live distance to
the cursor). Cursor Offset mode gained a Curve + Min/Max pair per axis,
added to the shared distance (0..0 default = unchanged behavior). XYZ
Offset gained an Offset Z slider (+ = toward camera). All three offset
paths go through one `computeCombinedOffset()` used by the live apply
and both bake paths. Open interpretation (flagged to the user, easy to
change): "to Camera" = camera-local axes. `main.js` at `?v=272`.
`node --check` + a 7-case logic test pass. **Not live-verified in
browser** (local-server truncation quirk, 5/5 attempts). See
CHANGELOG.txt for full detail.

**ADDED 2026-10-02 -- Easing Curve for every click function's own
forward pose transition, including Multi Trigger sub-triggers.** Direct
request: a curve editor (X = 0-100% of the transition, Y = eased
output) plus its own on/off checkbox, for every click function. Added
`${p}EasingCurveEnabled`/`${p}EasingCurve` to both factories, wrapped
in their own mandatory gated "Easing" subgroup (matching Offset/
Rotation/Animation Speed Curve/etc.'s own established pattern), NOT
Mode-gated (applies to Single Pose and Tween/Sequence alike). Applied
to the one transition every function has in common -- both families'
`'forward'` phase, where raw `progress` now gets curve-evaluated into
`easedProgress` before feeding `cappedT`/the wrist-splay ramp, while
raw `progress` itself stays completely untouched for phase-transition
checks and Offset/Rotation (same frozen-timing/scaled-value split
Start Distance Curve already established). Multi Trigger coverage
needed no separate plumbing -- confirmed `registerMultiTriggerTrigger()`
already calls every function this round touched, for its own
sub-trigger prefix. **Disclosed scoping choice:** does NOT yet reshape
each subsequent lap in Loop/Oscillate/Count mode (only the initial
ramp) -- deliberately scoped out rather than risking a subtly wrong
implementation across the smooth-wrap-back's cumulative case; the next
extension point if a future request asks for every lap to ease
identically. Verified via a 4-case isolated logic reproduction (all
passed) and `node --check`. **Not live-verified in browser** -- same
documented network-truncation quirk, failed all 5 navigation attempts
on `main.js?v=271`. See CHANGELOG.txt's matching entry for full detail.

**Everything below this point is prior session work, already shipped
and pushed -- kept here as recent context, not active work.**

**ADDED 2026-10-02 -- Cursor Offset mode now uses all 3 axes (not just
camera right/up).** `computeOffsetXY()` now projects onto camera-right,
camera-up, AND camera-forward. `hand._customOffsetAccum` extended from
`{x,y}` to `{x,y,z}` at all 5 real touchpoints. `main.js` cache-buster
at `?v=270`. See CHANGELOG.txt's matching entry for full detail.

**ADDED 2026-10-02 -- "Invert All Colors" checkbox in the Toon Shading
group.** A full-screen post-process (`invertColorsPass`, a `ShaderPass`
before `OutputPass`) rather than inverting individual toon material
colors. See CHANGELOG.txt's matching entry for full detail.

**ADDED/CORRECTED/EXTENDED 2026-10-01 -- Offset Mode dropdown ("XYZ
Offset" / "Cursor Offset") for every custom click function (pose-kind
and hold-kind, plus Multi Trigger sub-triggers of either), now with an
optional per-hand distance curve.** Direct request: a dropdown with the
pre-existing OffsetX/OffsetY behavior as one option, and a new "Cursor
Offset" mode as the other -- a signed distance that displaces the hand
toward (positive) or away (negative) from the cursor, along both
camera-local axes (right + up, excluding only camera-forward/depth --
corrected same day from an initial horizontal-only version per direct
report: "which ever axis is perp to the camera, thats the one we dont
offset in"). A shared `computeOffsetXY(hand, p)` helper replaces the 3
previously-separate `cfg[OffsetX]`/`cfg[OffsetY]` reads in
`applyOffsetRotationToHand()`/`bakeOffsetRotationIntoAccum()`/
`bakeInFlightOffsetRotation()` -- all 3 needed to agree, or Cursor
Offset would snap/drift on interruption, exactly the class of bug this
project's own 10-round "jump investigation" exists to prevent.

**Extended same day, direct request ("provide me an offset min max, as
well as the curve, with x as distance from cursor"):** the flat
`CursorOffsetDistance` slider can now optionally be driven by a curve
instead -- `${p}CursorOffsetDistanceCurveEnabled`/`Curve`/`CurveRange`,
X = each hand's own LIVE distance to the cursor (recomputed fresh every
frame, not frozen at trigger time -- deliberate, since Offset applies
continuously for as long as a trigger ramps), Y rescaled into the
Range's world-unit min/max. Implementation note: `computeOffsetXY()`
had no access to the live field's min/max distance (only available as
local variables inside `updateRenderOrder()`'s per-frame pre-pass, and
threading them through would have meant touching 15+ call sites
including `releaseHandFromOtherFunctions()`, which has no distance
info in its signature at all) -- resolved by mirroring those 2 values
into module-level cache variables (`liveFieldMinDist`/`liveFieldDistRange`)
at the exact point they're already computed, read directly by
`computeOffsetXY()` instead of threaded as parameters. All of
`MULTI_TRIGGER_ALLOWED_SUFFIXES`, the "Offset" `wrapGatedSubgroup()`
member list, `parseClickHoldConfig()`/`parseClickPoseConfig()`'s curve-
parse caches, both trigger-registry default shapes, and
`NEW_CUSTOM_FUNCTION_TEMPLATE` (also backfilled a pre-existing
`OffsetMode`/`CursorOffsetDistance` gap from earlier the same day)
updated to match.

Verified via 2 isolated logic reproductions (axis-correction: 4 cases;
curve normalize+rescale: 5 cases, all passed) and `node --check`.
`main.js` cache-buster at `?v=268`. **Not live-verified in browser for
either the axis fix or the curve extension** -- the local static
server's own documented network-truncation quirk failed all 5
navigation attempts the round the curve feature was built (the
standing retry cap); `src/main.js` itself fetched cleanly in isolation
(889,344 bytes) but the full page never reached `window.__debug`
readiness. Needs a real browser reload past this sandbox's flakiness,
or verification against the live Vercel deployment, to confirm end to
end -- see CHANGELOG.txt's matching entries for full detail.

**RESOLVED 2026-10-01 -- "click functions don't really work on mobile"
(a real regression from this session's own earlier round-37 fix).**
Confirmed via direct user report ("it does register the multi clicks" --
the separate Mouse Tracking Log classifier works fine) that the problem
was specifically in dispatch, not input detection. Root cause:
`MOUSE_LOG_MOVE_THRESHOLD_PX` (10px) is used to tell "a clean click/
release" apart from "a genuine hold/drag" in 2 dispatch-affecting call
sites (the click-hold chain listener's own pre-existing "moved" check,
and this session's own round-37 debounce fix's "chainMoved" check) -- a
real finger tap's natural touch jitter commonly exceeds 10px, so on
mobile this silently misclassified ordinary multi-click releases as
drags, zeroing the click count / cancelling the pending resolution
before the custom function ever fired. The Mouse Tracking Log's OWN
identical-shaped check (a 3rd call site) only affects a LOG LABEL, which
is exactly why the log still correctly showed "Double-Click" while real
dispatch silently failed underneath it. Fixed with a new
`moveThresholdForEvent(e)` helper (30px for `e.pointerType === 'touch'`,
unchanged 10px for mouse/pen -- the 30px figure is a disclosed judgment
call, not measured touch-slop data for this specific app/device) applied
at all 3 call sites. Verified via an isolated logic reproduction (15px
touch jitter no longer misclassified as moved; a genuine 50px touch drag
still correctly detected; mouse threshold unchanged). `node --check`
passes. **Not live-verified on a real device.**

**RESOLVED 2026-10-01 -- "when I enable click functions in mobile tab
through checkbox, I hit save, it doesn't get saved." A real, SYSTEMIC
bug, confirmed live against the deployed app, not just read in code.**
`commit()`'s own store-write logic (checked first) was fine -- the value
really does land in `store.mobile`/`devIndependence.mobile` in memory.
The actual bug: `remoteSaveSnapshot()`'s own GET-merge-POST (the
function that actually talks to `/api/save-settings`) only ever forwarded
`values`/`order`/`textOverrides` into the merged payload --
`devVisibility`, `devIndependence`, AND `devHotkeys` (this same session's
own Set Hotkey feature!) were silently left out, so EVERY remote save
reverted them to whatever the OLD remote file already had, no matter
what changed in the current session. Confirmed by direct live testing:
captured `devIndependence.mobile.custom7Enabled === true` via Copy
Settings immediately before clicking Save; Save returned `{ok:true}`
with a real commit sha; pulling that exact commit showed the field still
`undefined`. Fixed 2 things: (1) `saveSettings()`'s own snapshot was
missing `devHotkeys` entirely (a separate, smaller gap -- added
alongside the pre-existing devVisibility/devIndependence); (2)
`remoteSaveSnapshot()`'s merge now does `{ ...base, ...snapshot }`
instead of hand-picking 3 fields, so every field the snapshot actually
carries (including `extra`, another field the old hand-picked list
missed) survives the round-trip; only a field the snapshot doesn't carry
at all (a host-specific field in the pre-existing remote file) still
falls back to `base`. **This bug affected every feature backed by
devVisibility/devIndependence/devHotkeys remotely** -- not just this one
checkbox -- so the Set Hotkey feature built earlier this session was
ALSO silently not persisting remotely until this fix. `node --check`
passes. Pushed; re-verifying live against the redeployed fix next.

**RESOLVED 2026-10-01 -- the "flashing" cluster, root-caused per direct
user narrowing ("it only happens when retransiton speed curve is on").**
Confirmed by reading `updateClickHoldPoseForHand()`/`endClickHoldPose()`
directly: `chp.retransitionSpeedMs` (read by the 'retransition' phase as
`Math.max(chp.retransitionSpeedMs, 1)`) was only ever COMPUTED in the
direct release-to-retransition path (no Tween Stop Delay) -- never in
the Tween-Stop-Delay path, which instead transitions into 'retransition'
later, from the "Tween Stop decay finished" block, without recomputing
it. Every flashing hand in the original log went through Tween Stop
Delay (confirmed by its own "Tween Stop decay finished -> retransition
begins" line), so `chp.retransitionSpeedMs` carried a stale/undefined
value into retransition -- `Math.max(undefined, 1)` is `NaN`, corrupting
that hand's retransition progress specifically once Retransition Speed
Curve made this field's value matter (with the curve off, `speedMs`
falls back to a plain flat cfg value instead, which is exactly why
disabling the curve "fixed" it for the user). Fixed by freezing
`chp.retransitionSpeedMsForStop` at release time in the Tween-Stop-Delay
branch (mirroring `retransitionDelayForStop`'s own existing pattern) and
reading it into the real `chp.retransitionSpeedMs` at the actual
stopping->retransition transition. Confirmed pose-kind has no equivalent
split path (`cp.retransitionSpeedMs` is computed directly, once, at its
own single retransition-entry point) -- this bug was isolated to
hold-kind. `node --check` passes. **Not live-verified in browser** --
confidence rests on the code-level trace matching the reported
on/off toggle behavior exactly, not a live reproduction.

**RESOLVED 2026-10-01 -- "when i try to set hotkeys, i cant type into
the text box."** Root cause: the OTHER concurrent session's own
"modifier key support" addition to `startHotkeyEdit()`'s keydown
handler (`devpanel/devPanel.js`, commit `6ef7697`) ran its
`preventDefault()` + `input.value = capturedKey` override for EVERY key
that wasn't Enter/Escape -- including a plain letter with no modifier
held, where `modPrefix` is `''` and the override set `input.value` back
to `''` on every keystroke. Fixed by gating that whole branch behind
`ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey` -- a plain
letter/number now falls through to the browser's own normal text
insertion untouched; a real modifier combo (Ctrl+S etc.) still gets
captured exactly as that session intended. Verified via an isolated
logic reproduction of both cases. `node --check` passes.

**KNOWN ISSUE, logged not fixed, 2026-10-01 -- "flashing" on a spatially-
clustered patch of hands (described: hands 14-17/27-30/40-42/53-55, a
rectangular region in the upper-left of the 13-column grid) during a
Click+Hold-release followed by a plain Click shortly after.** Confirmed
from a real pasted log: every hand in that specific cluster shows 2
state transitions landing in the SAME tick -- `CLICK + HOLD -- Tween
Stop decay finished -> retransition begins` immediately followed by
`CLICK -- interrupted CLICK + HOLD (was mid-"retransition")` ->
`triggered -> pose "..."` -- while hands outside that cluster have the
same 2 events spaced further apart. **Working hypothesis, NOT
confirmed:** the old Click+Hold's own decay-to-retransition timing and
the new Click's own per-hand Start Time Curve delay are 2 independent
stagger curves; for hands in this particular distance band from the
cursor, both happen to resolve within the same frame or two, so the
hand briefly shows the just-started-retransition pose before being
immediately overwritten -- if that intermediate pose differs visibly
from both neighbors, it would read as a flash. Explicitly NOT verified
further -- this project's own "jump" investigation history (10 rounds,
see CLAUDE.md) shows multiple plausible-sounding theories for this bug
CLASS turned out wrong before the real cause was found each time, so
this hypothesis should be re-tested against real live data, not
trusted as-is, before building a fix. **Logged per explicit user
choice** (asked whether to dig in now or log and move on) -- revisit
when there's bandwidth for a proper live investigation, ideally
reproducing the EXACT cursor position/field-size/function combination
from the original report first.

**IN PROGRESS 2026-10-01 (40th round) -- multiple queued requests:
missing custom click functions, min/max slider rescale, Start Distance
single-slider, and Multi Trigger extended to hold-kind/Sequence-mode
functions.** Status per item:

1. **Missing custom click functions ("I added 2, saved, now I can't
   see them") -- INVESTIGATED, NOT RECOVERABLE from this project's own
   git-tracked data.** `customClickFunctionIds` currently holds
   custom7/8/9/10/13/14/15 -- gaps at 11/12/16/17 are confirmed OLD
   (last referenced in commits dated 2026-09-22 through 09-28, days
   before this report) via `git log -S`, not from a recent session.
   No trace of any custom function beyond 15 anywhere in the current
   file (`values`, `order`, or otherwise). If the 2 functions the user
   means were created and never successfully synced (e.g. a failed
   `/api/save-settings` call), their data would only ever have existed
   in that browser session's own live state, which this project has no
   way to recover after the fact. **Needs the user's own input** to
   proceed further: which IDs/titles, and whether Save/Sync was
   actually clicked and confirmed to succeed at the time.
2. **"Disappeared when switching Sequence -> Single Pose with 3rd
   click count" -- NOT YET ROOT-CAUSED.** Read `${p}Mode`'s own
   onChange (4 visibility-update calls only, nothing that touches
   `customClickFunctionIds` or deletes a DOM group) -- no obvious bug
   found there. Needs either a live repro or the specific function's
   current settings to keep investigating; not productive to keep
   guessing further without one.
3. **RESOLVED -- min/max range-bar sliders now rescale when you edit
   the min/max numbers.** `trackMin`/`trackMax` (the widget's own
   drawable scale) used to be fixed at build time; editing `current.min`/
   `current.max` outside that scale just clamped the handle to the
   edge. Fixed with the same "expand by 20% over" convention §12h
   already uses for a plain slider's own click-to-edit bound.
4. **RESOLVED -- Start Distance Min/Max is now a single dual-handle
   slider**, for both hold-kind and pose-kind custom functions. Kept
   the 2 real underlying settings/cfg keys unchanged (no schema
   migration, no risk to already-tuned values on custom7-15) --
   only the visual presentation merges into one row; dragging either
   handle writes back to both real `<input type=range>` elements the
   same way every other main.js-driven devPanel.js control already
   does.
5. **PARTIALLY DONE -- Multi Trigger extended to hold-kind functions.**
   `registerMultiTriggerTrigger()`/`buildMultiTriggerControlsForPrefix()`/
   `setupMultiTriggerGroupForFunction()`/`addMultiTriggerTrigger()` now
   all take a `kind` param and branch between `makeClickHoldPoseGroup()`/
   `CLICK_HOLD_KEYS`/`clickHoldPoseTriggers` and `makeClickPoseGroup()`/
   `CLICK_POSE_KEYS`/`clickPoseTriggers`. Hold-kind dispatch wired into
   `startCustomHoldFunctions()`/`endCustomHoldFunctions()` via a new
   `customHoldMultiTriggerActivePrefix` cache (resolves the cycle ONCE
   at press-start, reuses the same prefix at release -- verified via an
   isolated logic reproduction that start/end always agree and the
   cycle advances exactly once per press, not per start+end). Sequence
   mode (TweenSelector/Mode) was already in `MULTI_TRIGGER_ALLOWED_SUFFIXES`,
   so this also covers "trigger a sequence... should still have multi
   trigger" for pose-kind, which already worked -- the real gap was
   hold-kind specifically. **NOT YET DONE: the pose-match-skip-to-next-
   target logic** (if a trigger's target pose already matches a hand's
   current pose, skip to the next target or don't fire) -- deferred
   deliberately, not forgotten. This needs a genuinely new "compare a
   hand's live pose values against a target" mechanism that doesn't
   exist anywhere in this codebase yet, PLUS a real design resolution
   for the tension between Multi Trigger's existing per-FUNCTION shared
   cycle index and a per-HAND skip decision (different hands could want
   to skip to different next-targets after the same click). Given this
   session already shipped 2 real production outages from rushed
   hold-kind dispatch changes, building this on the same turn as the
   hold-kind port above was judged too much at once -- next round.
6. **A pasted "buggy test" log was reviewed** -- the behavior shown
   (a single click resolving Multi Trigger's shared per-function cycle
   counter, firing the SAME resolved trigger for every hand that
   function drives) matches this feature's own documented, intentional
   design ("a single shared counter per function, not per-hand -- one
   user click advances the cycle once, for every hand"). Nothing in
   that specific log looks like a NEW bug distinct from items 1/2/5
   above.

**RESOLVED 2026-09-30 (39th round) -- real production outage on the
live Vercel deployment: "pause button is blank and nothing is loading"
(same symptom signature as the 2026-09-29 TDZ outage, different cause).**
Root cause: `buildDevPanel(groupsEl)` and `initDevPanel()` are separate,
sibling top-level functions in `devpanel/devPanel.js` (confirmed: both
declared at column 0, not nested) -- `buildDevPanel()` has no lexical
access to anything local to `initDevPanel()`. The 38th round's Set
Hotkey port added a call to `refreshHotkeysListSubgroup()` (a function
local to `initDevPanel()`) from inside `buildDevPanel()`, which threw an
uncaught `ReferenceError` the instant the panel built, aborting
everything after it in the same call chain. Fixed by only creating the
empty `#dpHotkeysListContainer` inside `buildDevPanel()`, and calling
`refreshHotkeysListSubgroup()` from inside `initDevPanel()` itself
instead, right after its own Set Hotkey state is declared. Also noticed
and reviewed 2 concurrent commits from the user's own other session
(`6ef7697`/`8d244e1`, modifier-key hotkey support + a header-button
reorder) that landed on `main` between my own port and this outage --
confirmed both are entirely inside `initDevPanel()`'s own body, don't
touch `buildDevPanel()`, and don't conflict with this fix. `node --check`
passes on both edited files; pushed immediately as commit `f7d640c`
given this was a live outage, docs/ETA logged after. **Not independently
live-verified against the deployed app this round either** -- same
reasoning as the 38th round (direct code/scope analysis, not browser
testing); the next real signal is whether the user's own reload of the
live URL shows the app working again.

**ADDED 2026-09-30 (38th round) -- Set Hotkey feature (per-control
custom keyboard shortcuts), ported from HANDYSET's own `devPanel.js`.**
Direct request: "i have a hotkey dev panel system. check it here...
implement." D-key toggle and Undo/Redo already existed here; the
genuinely new piece was the full Set-Hotkey system (bind a 1-2 letter
sequential key combo to any checkbox/button/slider; a HUD-driven
arrow-key "slider hotkey mode"; a live-updating "Hotkeys" listing with
double-click-to-edit / double-right-click-to-delete; mutual exclusion
with Add Group/Delete Group). Re-derived against this file's own DOM
conventions rather than copy-pasted -- HANDYSET looks controls up via a
real DOM `id` (`document.getElementById`); this file's own `buildRow()`
never assigns one, so every lookup here keys off `ctrl.key` via
`.dp-row[data-key="..."]` instead. `devHotkeys` wired into
`captureFullPanelState()`/`applyFullPanelState()`, so it persists via
Save/Sync/Reset/Undo/Redo/Named-Setting-States automatically, the same
way every other piece of panel state already does. Per direct
instruction, NOT independently live-verified this round (only
`node --check` on both edited files) -- the user explicitly said not to
spend time on that. See CHANGELOG.txt's 38th-round entry for the full
account, and CLAUDE.md's matching gotcha for the structural differences
future ports from HANDYSET/the template need to re-check, not assume.

**RESOLVED 2026-09-30 (37th round) -- "only a few of the hands get
triggered" during Double-Click+Hold, caught via a real pasted log.**
Root cause: the fire-and-forget Click-count debounce timer
(`clickPoseClickTimer`) is a plain `setTimeout` armed by press #1's
release, with no awareness that press #2 might currently be a HELD
press (part of a Click+Hold chain). Since a real hold lasts seconds --
far longer than `multiClickWindowMs` -- the timer fired WHILE press #2
was still down, resolved to "just 1 click," and fired the ordinal-1
fire-and-forget Click function (a Multi Trigger sub-trigger, "Trigger
1") for nearly every hand, racing against and overwriting the real
Click+Hold-chain function's result for all but a handful of hands.
Fixed with 2 changes to the same listener: (1) a new `leftPointerDown`
flag defers resolution (reschedules rather than fires) while any
button-0 press is physically down; (2) the SAME heldMs/moved
classification the click-hold-chain listener itself uses (via the
shared `clickHoldChainDownInfo`) now also runs in this listener, so a
release that turns out to be a genuine hold resets/cancels the pending
count instead of counting it as another click. Verified via an
isolated logic reproduction using the EXACT timings from the user's own
pasted log (heldMs:6888, multiClickWindowMs 250) -- zero spurious
firings, while a legitimate quick double-click (no hold) still resolves
correctly. `node --check` passes. **Not live-verified against the real
app this round** -- the local static server's own documented
`net::ERR_CONNECTION_RESET` truncation quirk failed all 5 navigation
attempts (the standing retry cap), unlike the prior round which
succeeded on the 5th. See CHANGELOG.txt's 37th-round entry.

**ADDED 2026-09-30 (36th round) -- "Pause Logs"/"Resume Logs" toggle
button in the Debug group.** A single button (dynamic label, same
pattern as the main app's own Pause Button) that flips a new
`logsPaused` flag; while paused, all 3 append functions
(`logMouseTrackingEvent`/`appendHandBehaviourLogLine`/
`appendFrameRateLogLine`) drop new entries at the source instead of
just skipping the DOM write, so a long pause doesn't silently keep
growing the in-memory arrays. Each log's own individual enable
checkbox is untouched by this -- pausing/resuming never flips them.
Session-only (not a persisted dev-panel value, matching the main Pause
Button's own convention). Live-verified against the real running app
(5th navigation attempt succeeded past the local server's own
documented truncation quirk): button confirmed inside the Debug group,
clicking it flips the label Pause Logs <-> Resume Logs correctly and
reverts cleanly, no console errors introduced. The log-suppression
itself (that a click during the paused window produces no new entry)
was verified via an isolated logic-level reproduction rather than live
DOM inspection of the log widget's own `<pre>` content, which didn't
grow from a synthetic click either way in this sandbox and wasn't worth
chasing further since that widget's click-routing is pre-existing,
unrelated code this round didn't touch.

**RESOLVED 2026-09-30 (35th round) -- "close hands do a single click,
far hands do the double click hold" during Double-Click+Hold.** Root
cause found by reading both pointerdown listeners directly: the
always-fires ordinal-1 listener (`chp`/any ordinal-1 custom Click+Hold,
e.g. custom8) and the chain-continuation listener (ordinal-2/3/4, e.g.
custom10 "Click 2 + Hold") are two separate, unconditional listeners on
the same native pointerdown -- both fired on the SAME 2nd press. Each
has its own independently-shaped Start Time Curve (distance -> per-hand
commit delay), so whichever armed trigger committed LAST for a given
hand won via `releaseHandFromOtherFunctions()`'s "last commit wins"
rule -- and since the two curves can cross over at different distances,
the visible winner flipped by distance. This concretely confirms (not
just discloses) the gap the `CLICK_HOLD_CHAIN_KEYS` section's own "no
cross-suppression" comment already flagged. Presented the finding +
3 fix options via AskUserQuestion rather than silently picking one
(architectural behavior change, CLAUDE.md §0a) -- user chose "suppress
ordinal-1 on a chain-continuation press." Fixed via a new
`isClickHoldChainContinuation(now)` helper, checked by the always-fires
listener before arming `chp`/ordinal-1 -- a chain-continuation press now
arms ONLY the matching chain ordinal. Right Click+Hold (button 2) is
untouched -- the chain mechanism is left-button-only by design. Verified
via an isolated logic-level reproduction (no DOM/three.js needed, pure
control-flow): a fresh press still arms ordinal-1 normally; a chain-
continuation press suppresses ordinal-1/`chp` and still arms the
matching ordinal. **Not live-verified against the real running app** --
the local static server hit its own documented network-truncation quirk
5 times in a row this round (the standing retry cap), so this could not
be confirmed against real three.js hand rendering/actual mouse gestures.
`node --check` passed on the edited file. See CHANGELOG.txt's 35th-round
entry.

**RESOLVED 2026-09-30 (34th round) -- Tween Retransition Speed Curve's
missing interactive widget, caught by direct follow-up on the 32nd
round's own work.** The new Tween-mode Speed Curve controls were added
as correct data (raw JSON text fields) but never got the actual
curve-editor UI (slider+toggle+draggable graph) every other curve
control in this file has. Fixed by adding the matching
`buildGenericCurveWidget()`/`buildGenericRangeBarWidget()` calls to
`buildClickHoldPoseWidgets(p)`, mirroring the existing Single-Pose
pair exactly. See CHANGELOG.txt's 34th-round entry.

**RESOLVED 2026-09-30 (33rd round) -- Clear All Logs button added;
hold-commit timing fix for the "single click briefly triggers during a
triple click" report.** Read the full click/hold dispatch chain before
changing anything: fire-and-forget clicks and hold-kind's own Start
Time were both already correctly deferred until after their relevant
confirm window (multiClickWindowMs / holdConfirmMs), by construction.
The one real gap: `updateClickHoldPoseForHand()`'s shared commit gate
(used by every hold-kind trigger) only checked `holdConfirmMs`, not
`multiClickWindowMs` -- confirmed via real saved settings
(holdConfirmMs 520ms vs. multiClickWindowMs 200ms) that a single held
press could legitimately cross holdConfirmMs and briefly commit before
a 2nd/3rd click arrived. Fixed by widening that one gate to the max of
both windows -- deliberately a narrow numeric fix, not a broader
cross-awareness redesign. See CHANGELOG.txt's 33rd-round entry.

**ADDED 2026-09-30 (32nd round) -- Retransition Speed Curve/Start Time
Curve now available in any mode with Retransition on.** Investigated
"Click 2 + Hold" (custom10) empty Retransition groups: traced to
`RetransitionEnabled` being off (by design), then a separate real gap
once turned on -- `RetransitionSpeedCurveEnabled` was Single-Pose-mode-
only with no Tween-mode fallback. Fixed as 2 changes: hold-kind (chp)
functions got a genuine new Tween-mode Speed Curve pair (mirroring the
already-existing Start Time Curve's own mode-split pattern); pose-kind
(cp) functions got a pure visibility fix (their own Speed/Start Time
Curve math was already mode-independent, only the UI hid it in
Sequence mode). Live-verified: toggled the checkbox on custom10,
confirmed the new curve rows appeared, reverted the test toggle
(never saved). See CHANGELOG.txt's 32nd-round entry.

**LIKELY ROOT CAUSE FOUND 2026-09-29 (31st round) -- the freeze
investigation's real breakthrough, using the user's own real Hand
Behaviour Log data.** A single click firing Multi Trigger's "Trigger 1"
on 100+ hands at once produced ~200 synchronous Hand Behaviour Log
appends in one tick -- each one doing a full array-join +
`.textContent` write + `.scrollTop` read (forces a synchronous browser
layout). ~200 forced reflows in one burst, matching a measured
1483.7ms frame almost exactly. Fixed by coalescing all 3 log widgets
(Mouse Tracking/Hand Behaviour/Frame Rate -- confirmed all 3 had the
identical anti-pattern) into a single `requestAnimationFrame`-batched
DOM flush via a new shared `scheduleLogDomFlush()`. This is a much
stronger, more directly-evidenced explanation than the earlier per-
frame-allocation fixes (which were real improvements but never fully
explained multi-second stalls). Not yet confirmed against a fresh
round of real user data. See CHANGELOG.txt's 31st-round entry.

**IN PROGRESS 2026-09-29 (30th round) -- freeze investigation
continued with real post-fix data.** Confirmed real improvement (Frame
Rate Log drops now 71-330ms, down from 1000-4600ms before the 29th
round). Real `[frame-profile]` data surfaced a NEW clue: a window with
`fps=4.2` but both measured components (`avgUpdateRenderOrder`/
`avgComposerRender`) normal -- ~220ms/frame going somewhere unmeasured.
Found and fixed a 3rd per-frame allocation source (`computeRollQuat()`,
same treatment as the 29th round's fixes). Extended `__frameProfiler`
itself with `cursorTrackingMs`/`animateTotalMs` + a derived `avgOther`
bucket so the NEXT round of real console data will show directly
whether the missing time is the cursor-tracking loop or something
entirely outside `animate()`. Not yet resolved -- see CHANGELOG.txt's
30th-round entry.

**PARTIALLY RESOLVED 2026-09-29 (29th round) -- diagnosed the "freezes
a lot for a lot of click functions" report using the Frame Rate Log's
own real production data.** Fixed 2 real inefficiencies in `animate()`'s
cursor-tracking loop: per-frame `new THREE.Matrix4()`/`new THREE.Quaternion()`
allocation (156 hands x 60fps) replaced with reused scratch objects;
an O(n^2) field-wide min/max distance recompute (Arm Rotation curve /
Palm Rotation Distance Curve, both currently off but a real latent
landmine) hoisted to once per frame, matching this file's own
established pattern everywhere else. **The likely bigger lever is a
SETTING, not code**: live-measured `updateRenderOrder()` at 36.6ms
avg per call while completely IDLE (156 hands, nothing triggered) --
already over the 60fps budget from bookkeeping alone. Traced to
`wristSplayReposeStagger` ("Reactive Splay Update Stagger," default 4,
max 8) reading **1** (off) in the real saved settings, matching an
already-on-record measurement in this file's own history almost
exactly ("~38ms/frame at 255 hands, the actual lag bottleneck"). Not
changed -- it's the user's own setting to raise if they want to try it.
**Honestly unresolved**: neither fix, nor the stagger finding, was
confirmed to fully explain the reported SEVERITY (freezes up to 4.6
SECONDS, 30-100x the measured idle baseline) -- a real active-trigger
reproduction was deliberately not attempted on live production this
round (too risky this same session, after the 27th round's own
outage). See CHANGELOG.txt's 29th-round entry for the full account and
the recommended next step (a real Chrome DevTools Performance
recording from the user's own device during an actual freeze).

**ADDED 2026-09-29 (28th round) -- "Copy All Logs" button in the Debug
group**, direct request. Concatenates Mouse Tracking Log/Hand Behaviour
Log/Frame Rate Log into one clipboard payload. Live-verified (no crash,
real click dispatched, no new console error) -- the clipboard write
itself couldn't be directly confirmed in this sandbox (a focus
limitation of the browser tool, not the code). See CHANGELOG.txt's
28th-round entry.

**RESOLVED 2026-09-29 (27th round) -- a real production outage caused
by the 26th round's own commit, found and fixed within minutes of the
user's live report ("the pause button is missing and the hands arent
sshowing... its all broken looking").** 2 temporal-dead-zone crashes,
same mistake made twice: new state for the Frame Rate Log feature
(`lastTrackedActionText`, `frameRateLogEl`, and 5 others) was declared
next to its own functions, further down the file, but those functions
are called at module TOP LEVEL -- referencing a `let`/`const` before its
own declaration line has executed throws, aborting the entire script
before the hand field ever builds or the Pause button gets styled.
Fixed by moving all 7 variables to the file's own established
early-state block (2 emergency commits, each verified against a real
Vercel deploy before the next). Confirmed fixed via 3 independent
signals (not just `read_console_messages`, which kept reporting the
same 2 stale pre-fix errors even after the real fix was live): a fresh
network request for the new `main.js` version, `window.__debug` fully
populated with 156 real hands, and 2 screenshots showing the Pause
button and the hand field both rendering correctly. See CHANGELOG.txt's
27th-round entry for the full account, including the standing lesson
for any future module-level state added to this file.

**ADDED 2026-09-29 (26th round) -- new "Frame Rate Log" Debug feature,
direct request after "it freezes alot for alot of click functions":
a toggle, a Frame Rate Drop Threshold (Fps) slider, and a log that
records when instantaneous fps drops below that threshold plus a
best-effort "likely cause" (the most recent tracked click or dev-panel
setting change).** Measures real per-frame wall-clock time at the top
of `animate()`'s own body (not the existing windowed-average
`__frameProfiler`), edge-triggered (one DROP line, one RECOVERED line,
not a line per frame). Caught and fixed a real false-positive before
shipping: the tick right after this tab regains focus (or a manual
pause ends) would otherwise register one huge fake "drop" spanning the
whole hidden/paused gap -- fixed by gating on `!isPaused` (which already
covers the tab-hidden case via `syncPauseWithVisibility()`) plus an
explicit re-seed on the first tick after any pause/resume. Now
confirmed live and working after the 27th round's own fix -- see that
entry above for the outage this shipped with and how it was resolved.

**ROOT-CAUSED, FIXED, AND CONFIRMED DEPLOYED 2026-09-28 (25th round) --
the "hands spin 360
when the cursor crosses under them on the X axis" report, which
survived the 23rd round's own Arm Rotation fix because it's a genuinely
DIFFERENT bug.** Round 23 fixed a flip in the Arm Rotation LEAN
(`hand.currentArmRotationQuat`); this is a separate bug in Palm Rotation
(`hand.currentPalmRollDeg`), both producing the same "spins 360 to keep
tracking" symptom. Root cause: `computeRadialRollDeg()`'s `atan2(dx,-dy)`
formula has a branch cut (jumps from +180 to -180) exactly when the
cursor crosses under a hand on the X axis -- a true ~1 deg angular
change, but the old code lerped `currentPalmRollDeg` toward it with a
PLAIN linear subtraction (no angle-wrap), computing a ~359 deg delta
instead and visibly spinning the long way around over many frames.
First ruled out a different, textbook-looking hypothesis (a Matrix4.lookAt
up-vector gimbal flip in Arm Rotation's own `lookAtDesired`) via a real
THREE.Quaternion sweep against this project's own live field geometry --
found completely smooth, no discontinuity anywhere. Then found and
confirmed the REAL mechanism the same rigorous way: real field geometry,
real `cfg.trackingDamping` (0.16), real hand position for one of the
user's own reported hands (row 2, hand index 33) via `window.__debug` --
the old formula reproduced a `180 -> 90.72 -> 47.57 -> ... -> -178.71`
spin over ~40 simulated frames; the fix (wrap the delta to the shortest
path before damping) converges smoothly instead. Confirmed deployed:
fetched the live production `main.js` after redeploy and verified the
exact fixed formula is what's actually served -- not yet confirmed via
a real-time visual watch of the hand mesh itself (this sandbox's
rendering-loop tools have a documented rAF-reliability history), so
that's the one remaining open confirmation if a future report says the
spin persists. See CHANGELOG.txt's 25th-round entry.

**ADDED 2026-09-28 (24th round) -- new Debug checkbox "Log Hand
Behaviour - Detailed".** With it on, a new independent timer (reusing
the existing Cursor Position Log's own interval slider,
`cfg.cursorLogIntervalMs`, per direct request -- no new interval
control added) appends one `DETAILED`-tagged line per hand, per tick,
into the SAME Hand Behaviour Log display the existing event-driven log
already writes to -- purely additive; the existing trigger/commit/
interrupt/retransition-start entries are unaffected. Each line reports
that hand's current curl/wrist pose values (`hand._lastPoseValues`),
splay, and whichever trigger (if any) currently governs it. Disclosed,
not fixed: the log's own 200-entry cap can be exceeded by a single tick
at this project's default 156-hand field size, so older entries get
pushed out fast once this checkbox is on -- left as-is pending a
decision on whether to raise the cap or switch to one consolidated
multi-line entry per tick. NOT live-verified this round -- hit this
sandbox's own documented network-truncation quirk 5 times in a row
(this project's own established retry cap) across 2 different
static-server processes, `window.__debug` never populated. Confidence
rests on the syntax check plus direct tracing against the already-
proven `restartCursorLogTimer()`/`logHandBehaviourEvent()` patterns
this was built to mirror. See CHANGELOG.txt's 24th-round entry.

**FIXED 2026-09-28 (23rd round) -- Arm Rotation no longer flips 360 deg
at its own rotation limit; the limit itself is gone.** Root cause:
`Quaternion.angleTo()` (used to measure the angle from a static neutral
reference to the live lookAt target) is inherently capped at 180 deg,
so crossing that point flipped the "shortest path" to the opposite
rotational direction -- no degree-bound clamp could fix this, it's
fundamental to computing a fresh angle from a fixed reference every
frame. Fixed by making Arm Rotation a PERSISTENT per-hand quaternion
that takes a small slerp step toward the live target every frame
(same pattern this file's own wrapper-rotation cursor-tracking has
always used) instead of one big slerp from a fixed reference -- this
accumulates smoothly past 180/360 deg with no cap. Removed Min/Max Arm
Rotation (Deg), the now-meaningless control that used to enforce the
limit. NOT live-verified this round -- the local static server hit a
new, consistent (not the usual intermittent) truncation of `main.js`
at 783,360 of 817,793 bytes, reproduced identically via `curl` and on
a fresh server process; 5 browser-tool retries (this project's own
cap) also failed. Confidence rests on the syntax check plus this being
the same trusted pattern already used elsewhere in the file, not a
fresh live test. See CHANGELOG.txt's 23rd-round entry.

**ROOT-CAUSED AND FIXED 2026-09-28 (22nd round) -- "hands jump"
investigation, 10th round. Awaiting the user's real-device confirmation.**
`endClickHoldPose()` re-ran its release logic on hands already in
'stopping'/'retransition' from a PREVIOUS release. Every plain click
re-arms and re-releases `custom8` (`holdConfirmMs` is 0), and hands whose
Start Time Curve delay hadn't elapsed never re-commit in between. Those
hands were re-entered into 'stopping' against the OLD hold's
`forwardStartTime`, so tween progress clamped to 1 and they snapped to the
sequence's end pose. Measured on production: 88 of 156 hands jumped >8 deg
in one tick (max 34.41 deg); after the fix, max 1.33 deg and 0 hands.
Fix: release only hands this hold actually owns ('forward'/'looping').
This also explains why turning Tween Stop off made the jump disappear.
Next: user confirms on their own device. If a jump still shows up, it's a
different mechanism -- the 9th round's multi-hand spike at ~471ms
post-release was measured before this fix and hasn't been re-checked
separately. See CHANGELOG.txt's 22nd-round entry.

**COMPLETE 2026-09-28 (19th round) -- Look-At Damping scope fix
(shipped); "hands jump" investigation 7th-8th rounds STILL UNRESOLVED
despite extensive live production instrumentation.** Look-At Damping
(`trackingDamping`) now affects ONLY Palm Rotation -- Arm Rotation was
previously being damped twice (its own new damping, then again by the
final wrapper slerp); each is now independently, fully damped, sharing
the same handoff-settle safety net. Default Arm Rotation's real
significance was clarified through 3 rounds of direct correction (it's
a live intensity multiplier on cursor-direction, not a static fallback
like its Arm Length/Wrist Splay siblings) -- left as-is functionally
and in naming per direct instruction ("nah its fine that slider doesnt
hurt if its set right"). The jump investigation: live-instrumented the
user's own exact real mouse+hand-log repro (`custom8` Click+Hold/
Sequence/Loop/Tween-Stop, held ~3.4s, released, interrupted ~3s later
by `custom7Trig1` -- a Multi Trigger sub-trigger of `custom7` -- firing
"Fist" on ~90 hands) directly against the real deployed app, using
`window.__debug` + real setTimeout-driven ticking (not this sandbox's
own unreliable rAF). Found and corrected a real methodology artifact
(calling internal update functions directly skips
`_wasOverriddenLastFrame` bookkeeping the real per-frame path
maintains) before getting a clean measurement. Result: NO discontinuity
found in the release-into-stopping transition or the interruption-
commit transition, for a single hand tested in isolation. Most
promising untested lead for a future round: test across many/all hands
simultaneously rather than one hand alone, in case this is a per-hand
cross-talk bug in the shared field-wide distance computation, or a
genuinely perceptual effect of ~90 hands changing pose in sync rather
than a per-hand continuity bug at all. See CHANGELOG.txt's 19th-round
entry for the full account.

**COMPLETE 2026-09-28 (18th round) -- Arm Rotation damping/default
controls + curve-editor width-responsiveness fix, direct request.**
Default Arm Rotation (`armRotationDefault`, 0-100% responsiveness when
the distance curve is off) and Arm Rotation Damping (`armRotationDamping`,
same convention as the 17th round's dampings) added alongside the
already-existing Min/Max (`armRotationRange`) and curve editor
(`armRotationCurve`). Separately, fixed all 3 of this project's own
curve-editor implementations (`buildGenericCurveWidget`,
`buildArmLengthCurveWidget`, `buildWristSplayCurveWidget`) to stretch
to the dev panel's actual width instead of a hardcoded 240px, adapting
a 3-part fix the user supplied (originally written for the shared
workspace template's own curve editor, a different implementation --
ported the pattern, not the literal code). Live-verified: clean load on
the first navigation attempt, both new controls confirmed present with
correct defaults, and the width fix confirmed genuinely working via a
real synthetic click whose resulting curve-point X matched the actual
228.8px rendered width, not the old fixed 240px. See CHANGELOG.txt's
18th-round entry for full detail.

**COMPLETE 2026-09-28 (17th round) -- likely resolves the multi-round
"hands jump" investigation: Wrist Cropping/Wrist Splay damping, direct
report ("i figured out the jump thing. there is no damping for wrist
cropping. So when i click in one corner, then click the opposite
corner, it looks like they alll jumped up").** Confirmed via code read:
both `computeArmLengthT()` and `computeResponsiveWristSplayDeg()` have
always recomputed purely from live cursor distance every frame with
zero smoothing -- a sudden cursor relocation flips which hands are
nearest/farthest in the field, jumping many hands' crop/splay values in
one frame, unrelated to the prior 6-round trigger-interruption jump
investigation. Added 2 new damping sliders (`armLengthDamping`,
`wristSplayDamping`, same convention as the existing `trackingDamping`)
and lerp the per-hand running value toward the target each frame
instead of snapping. Live-verified: loaded cleanly on the first
navigation attempt, both controls confirmed present with the correct
default, and the lerp formula itself confirmed smooth-not-instant via
an isolated logic check. See CHANGELOG.txt's 17th-round entry for full
detail.

**COMPLETE 2026-09-28 (16th round) -- dev-panel template sync against
`.claude/TEMPLATE_DEV_PANEL.html`'s own ~36 2026-09-27/28-dated changes,
direct request ("check the dev panel template. Many cahnges have been
made. Implement. If there is something you dont think is necessary to
implement ask me").** Investigated via a research subagent, then
confirmed every judgment-call item with the user via AskUserQuestion
(all answered "do them all"/"port everything") before implementing. All
10 approved items shipped: Redo (mirrors the existing Undo), a real
`applyOrder()` bug fix (new DEV_GROUPS content was landing FIRST instead
of LAST after a saved order restore), Monotone Cubic Hermite curve
interpolation (replacing Catmull-Rom, overshoot fix -- method-dropdown/
easing-modes UI deliberately NOT ported, disclosed as a scoping
simplification), bezier handles now always visible/grabbable with a
bigger mobile touch hit-radius, 3 new Dev Panel color pickers (Accent #2/
#3, Button Color), a header reorg (Copy/Reset folded in alongside Redo,
old bottom button row removed), range-bar readouts now show bare numbers
at each end of the track instead of a combined center "Min/Max" label,
2 new no-op host-state extension hooks (Undo/Redo + Save/Reset), "Dev
Panel"/"Debug" locked by default (still unlockable per-group), and
editable min/max bounds on plain sliders. Live-verified end to end
against the local static server (3rd navigation attempt -- the first 2
hit this project's own documented `devPanel.js` network-truncation
flakiness) -- clean load (255 hands, zero unexpected console errors),
every item confirmed via direct DOM inspection, and Undo/Redo
functionally verified with 2 real mouse clicks. See CHANGELOG.txt's
16th-round entry for the full account, including which single item
(the `applyOrder()` fix) rests on code review rather than a live repro.

**COMPLETE 2026-09-28 (15th round) -- Debug-group diagnostics batch,
built specifically to help correlate future click-triggered jump reports:
Mouse Tracking Log rewritten (Click+Hold is now genuinely distinct from
Click, with separate start/release entries; "OrbitControls" wording
removed), a new Hand Numbers on-screen overlay + color picker, a new
Hand Behaviour Log (fires only at real trigger/interrupt/retransition
moments, names the exact mechanism), Responsive Arm Rotation moved into
Cursor Tracking (a brand-new top-level group couldn't persist a manual
drag-nest), a real bug fix for Hold Confirm Delay/Rolling Click Window
not actually landing at the top of Custom Click Functions (devPanel.js's
own saved row order was overriding the source reorder), and a fix so
every custom-function subgroup sits below every flat setting instead of
interleaved. Not yet independently live-verified this round -- see
CHANGELOG.txt's matching entry.**

**IN PROGRESS 2026-09-28 (14th round) -- an 8-item batch (Wrist
Cropping/Wrist Splay/Palm Rotation gating by Tracking Enabled, a new
"Responsive Arm Rotation" feature, Tween Stop's in-label checkbox, custom-
function control reordering, a Touch Point Count kind-switch bug, a
Multi-Trigger-save report that could NOT be reproduced, moving 2 controls
to the top of Custom Click Functions, and a real Palm Rotation min/max
wiring gap) was implemented and pushed; not yet independently live-
verified (this sandbox's local server hit its own documented network-
truncation flakiness) -- see CHANGELOG.txt's matching 2026-09-28 entry for
the full account of all 8, including which 2 (Touch Point Count, Multi
Trigger) were actually live-tested against production.** The user's own
next report should confirm whether the "hands lean toward the cursor even
with everything else off" symptom and the reordered/relabeled dev-panel
controls now look right.

**STILL OCCURRING as of 2026-09-28, per direct follow-up report --
investigated this round with live instrumentation targeting the EXACT
scenario described; could NOT reproduce a snap.** User's own narrowing:
"Its got noting to do wiht cursor tracking. I turned off Palm Rotation,
Wrist Splay, Wrist Cropping, Tracking Enabled, and its still occurring. I
turned off Retransition on my clickhold function, and its still
occuring... Its the Tween stop. the jump doesnt occur when Tween Stop is
turned off." Traced this to a real, specific code path: with
`RetransitionEnabled` off and `TweenStopEnabled`/`TweenStopDelayEnabled`
on, release enters the 'stopping' phase (a decaying-speed deceleration)
and, once fully decayed, jumps straight to `'idle'`
(`chp.stoppingFreezeAtEnd`) with no retransition step at all. Reproduced
this EXACT path live against `custom8` (temporarily set to match: Retransition
off, Tween Stop on) using the same manual-tick instrumentation that found
the 6th-round idle-repose bug -- including a variant with the cursor
actively moving throughout the hold and the whole decay. Measured
result: the largest single-tick wrist-bone delta across ~10 seconds of
hold+release+decay+idle was ~12 degrees, spread smoothly across several
ticks, not a single spike -- consistent with the 6th-round idle-repose
continuity fix (already live, `hand._lastPoseValues` blend) ALREADY
covering this specific handoff correctly. Test config was reverted to
custom8's original values (Retransition on, Tween Stop off) afterward,
never saved.

**Open question, not yet resolved:** the report is real and repeated,
but this specific, carefully-targeted repro didn't reproduce it. Possible
explanations not yet ruled out: (a) a real mobile device's own touch
event sequence differs meaningfully from this sandbox's synthetic
PointerEvents in a way that matters here specifically; (b) a different
`tweenSegments` shape (a different saved Sequence, not "FLOWER 3") could
still show a real discontinuity my fix doesn't fully cover; (c) the
6th-round fix may have already resolved this exact report and the user
simply hadn't retested against the newly-deployed build yet when they
wrote it. **Next step: ask the user to retest on their real device now
that this round's build (v235, which includes the 6th-round idle-repose
fix) is live** -- if it still happens, a fresh screen recording of
ONLY the isolated repro (hold, release, Tween Stop decay, nothing else
triggered) would be the highest-value next diagnostic.

---

**LIKELY FIXED 2026-09-28 (13th round, 6th round of the jump
investigation) -- real root cause found via direct live instrumentation;
pending the user's own real-device confirmation.** Prior rounds (5
attempts) all focused on `animate()`'s WRAPPER-level cursor-tracking
rotation (`trackingDamping`, the `_handoffSettleFrames` settle-window
mitigation) and never found a discontinuity there because it was the
wrong mechanism. Broke the stalemate by instrumenting the LIVE deployed
app directly (`window.__debug`), manually driving real frames (bypassing
this sandbox's own unreliable `requestAnimationFrame`), and dispatching
the exact real-device repro (click+hold, release, click elsewhere) via
synthetic pointer events. Measured result: `hand.wrapper.quaternion`
changed 0 degrees at the jump moment; the `rHand` skeleton bone jumped
55.87 degrees in ONE simulated frame. Root cause: idle-repose
(`updateRenderOrder()`'s `needsIdleRepose` branch) has always applied
LIVE `cfg` pose values to the skeleton instantly, with zero blend --
correct only when the hand's own prior transition had already converged.
`releaseHandFromOtherFunctions()` force-sets an interrupted function's
phase straight to `'idle'` regardless of how far its own retransition had
actually gotten (a Sequence-mode retransition can take up to 12 real
seconds), so idle-repose's very next tick snaps from that abandoned,
still-mostly-posed skeleton straight to the live default. Fixed by giving
idle-repose the same "blend from `hand._lastPoseValues` toward live
`cfg`" continuity guarantee every other handoff in this file already has
(a 400ms blend via the existing `lerpPoseValues()`/`applyPoseValuesToHand()`
machinery, not a new mechanism). Verified: syntax-checked (`node --check`); live-testing the FIX itself
against a local server hit this sandbox's own documented network-
truncation flakiness 5 times in a row (a known, pre-existing, unrelated
environment issue -- see CLAUDE.md's Gotchas), so it was pushed to
`main`/Vercel and re-verified there instead, via the exact same
instrumented reproduction used to find the bug: the single-tick maximum
at the override-ending transition dropped from a measured 55.87 degrees
(before) to 12.9 degrees, now spread gracefully across several ticks and
decaying toward 0 rather than one isolated spike (after). **Not yet
confirmed by the user on a real device** -- see CLAUDE.md's matching
Gotchas entry and CHANGELOG.txt's 13th-round entry for the full account.

--------------------------------------------------------------------------------

**FIXED 2026-09-27 (11th round) -- Offset/Rotation contribution
vanishing when a hold releases mid-ramp, the 4th distinct root cause in
the same jump investigation.** Precisely-targeted follow-up: "Its
deifnitely during the retransition of stopping time." Root cause:
`bakeOffsetRotationIntoAccum()` always credits the FULL configured
amount, correct only at a ramp's own natural completion --
`endClickHoldPose()` transitions straight into `'stopping'`/`'retransition'`
on release regardless of progress, never baking first, so whatever
fraction had already been shown just vanished. Same gap in
`releaseHandFromOtherFunctions()`. Fixed with a new
`bakeInFlightOffsetRotation()` that credits exactly the shown fraction.
**Live-verified precisely**: released mid-ramp (33.27% through), the
accumulator picked up exactly `10*0.3327`/`6*0.3327`, and
`hand.wrapper.position` was byte-identical before and after the
release. See CLAUDE.md's matching Gotchas entry and CHANGELOG.txt's
2026-09-27 11th-round entry.

--------------------------------------------------------------------------------

**FIXED 2026-09-27 (10th round) -- Offset/Rotation accumulator not
tracking retransition's own decay, the 3rd distinct root cause in the
same jump investigation.** Direct clarification narrowed the repro:
"single click hold and a click elsewhere after" -- turned out the "click
elsewhere" fires a real, separate `custom7` (plain `Click` type) on this
deployment, so the actual scenario is one function interrupting another
mid-retransition. `applyOffsetRotationRetransition()` left the real
Offset/Rotation accumulator completely untouched throughout the decay,
only clearing it at full completion -- an interrupting function read the
FULL pre-retransition total instead of wherever the decay had gotten to.
Fixed by keeping the accumulator continuously in sync every frame.
**Live-verified directly**: logged the accumulator decaying
(`8,4 -> ... -> 3.727,1.864`), interrupted mid-decay with a real second
function, confirmed it continued the same trend rather than snapping
back. See CLAUDE.md's matching Gotchas entry and CHANGELOG.txt's
2026-09-27 10th-round entry.

--------------------------------------------------------------------------------

**FIXED 2026-09-27 (9th round) -- retransition targeting a stale pose
snapshot instead of live cfg, the real remaining cause of "always a
jump on the trigger after a hold release."** Direct follow-up: the 8th
round's splay fix helped but wasn't the whole story. Root cause,
confirmed by direct measurement (not just tracing) against the real
production deployment: retransition animated back toward
`poseDefaultValues` (a snapshot only resynced at page load or an
explicit "Default" click), while idle-repose always renders from LIVE
`cfg`. Tuning any Pose slider without clicking "Default" afterward made
the two silently diverge -- measured a real wrist-bone quaternion snap
exactly at the retransition->idle handoff. Fixed by having retransition
target `cfg` directly instead. **Live-verified end to end** (bug AND
fix) via the same frame-by-frame reproduction, before and after
redeploy -- zero discontinuity now. Disclosed trade-off: the "Default"
button's effect on retransition is moot once a pose slider has been
tuned since the last click. See CLAUDE.md's matching Gotchas entry and
CHANGELOG.txt's 2026-09-27 9th-round entry.

--------------------------------------------------------------------------------

**FIXED 2026-09-27 (8th round) -- wrist splay snapping at every
click-function trigger boundary.** Direct report: interrupting a click
function with another (or a retransition, or a tween stop), or simply
releasing a hold, waiting, then clicking elsewhere, made the wrist
visibly snap instead of transitioning smoothly. Root cause: Responsive
Wrist Splay was frozen to a flat constant for a trigger's whole
lifetime while idle hands track it live from cursor distance -- the two
never blended. New `hand.currentSplayDeg` is now the single
continuously-current value every trigger start/end blends FROM instead
of snapping to. "Wrist crop" (Arm Length) was checked and found already
fully decoupled/continuous -- no change needed there. **NOT
live-verified** -- this sandbox's browser automation hit its own
standing network-truncation quirk again this round; needs the user's
own retest of the exact repro (hold, release, wait, click elsewhere).
See CLAUDE.md's matching Gotchas entry and CHANGELOG.txt's 2026-09-27
8th-round entry for the full account.

--------------------------------------------------------------------------------

**FIXED 2026-09-27 (7th round) -- the production outage behind "everything
looks broken" (wrong background color, poses completely off, click
functions not working). NOT this session's Click Function work -- an
infrastructure limit.** `data/processed/dev-panel-settings.json` grew
past ~1MB, crossing GitHub's Contents API threshold for inlining a
file's `content` field; `api/save-settings.js`'s GET handler had no
fallback, so `JSON.parse('')` threw on every restore attempt (confirmed
live via a direct fetch against the real `/api/save-settings` endpoint
and `window.__debug` on `https://handy-dandies.vercel.app`). With
restore permanently broken, the app fell back to hardcoded code defaults
on every load -- explaining all 3 symptoms as one cause. Fixed by
falling back to GitHub's `download_url` (works up to 100MB) when
`content` is missing. Commit `bd18889`, pushed.

**STILL OPEN -- not confirmed live.** Vercel had not redeployed commit
`bd18889` after ~10 minutes of polling (`/api/save-settings` still
returning the old error verbatim; no new GitHub Deployment record for
this commit, unlike every earlier commit this session which deployed
within ~1-2 minutes). This is outside what this sandbox can diagnose
further (no Vercel dashboard/API access) -- **needs the user to check
the Vercel dashboard for this project** (a stuck/failed deployment, or
the GitHub integration having become disconnected) and confirm
`/api/save-settings` returns `200` again, and that the live app shows
real saved settings (not defaults) on a fresh load, before treating this
as resolved. See CLAUDE.md's matching Gotchas entry and CHANGELOG.txt's
2026-09-27 7th-round entry for the full account.

**Longer-term, disclosed but not acted on:** the settings file will keep
growing as more state gets saved -- this fix raises the ceiling to
~100MB, it doesn't remove the unbounded growth. Worth a deliberate look
eventually (pruning stale keys, or a different storage approach).

--------------------------------------------------------------------------------

**SHIPPED 2026-09-27 -- all 9 items of a direct spec on Click Function
behavior, across 2 rounds. NOT yet live-verified in a real browser --
needs a real hands-on test before being fully trusted.** Items 1
(tracking never interrupts a tween), 3 (offset/rotation spans the full
duration), 4 (interruptions transition smoothly, no jump), and 8
(distance curves auto-scale to the farthest hand) were all confirmed
already correct by design -- no code changes needed. Items 2/5/6
required a real architectural fix: Offset/Rotation now genuinely
persists and stacks across different triggered functions, compounds
every loop lap while a hold-and-loop function is held, and is only ever
fully unwound by a completed Retransition -- a new per-hand
`_customOffsetAccum`/`_customRotationAccum` accumulator, verified via
isolated logic tests. Item 9: Retransition Speed Curve and a new
Retransition Start Time Curve are now their own nested, toggleable
subgroups (previously flat/always-on rows). Item 7: a new Start
Distance Curve subgroup -- min/max distance eligibility gating (a hand
outside the configured range never triggers at all) plus a curve
capping how far into the tween an eligible hand animates, frozen once
per hand at trigger time, applied across the FULL configured animation
duration (never a shortened one) -- verified via 2 isolated logic
reproductions (eligibility+curve arithmetic; the actual
full-duration-but-capped-distance behavior over 5 sample timestamps).
All 4 new/changed features apply automatically to every custom function
AND every Multi Trigger sub-trigger, since everything funnels through
the same 2 group factories and 2 state-machine functions. See
CHANGELOG.txt's 2 matching 2026-09-27 entries for the full account.
Commits `a4e4f0d`/`a6e6dc4`/`b43cc23`.

**Needs a real hands-on test** -- this sandbox's own documented
`main.js` network-truncation quirk blocked every live-verification
attempt across both rounds (5 retries each, the standing cap, hit 3
separate times total). Everything above is shipped on code-reading,
direct-dependency-tracing, and isolated logic verification alone.

**SHIPPED 2026-09-27 (6th round) -- render-on-demand: `composer.render()`
is now skipped entirely while Global Pause is on and nothing has changed,
resolving the dev-panel-slow-while-paused issue for good (supersedes the
5th round's "STILL OPEN" note below).** User chose "Render on demand"
via AskUserQuestion over a simpler alternative. New `sceneNeedsRedraw`
flag (main.js, near `isPaused`) is set by a new generic
`onAnyValueChange` devPanel.js host hook (fires from both `commit()` and
`syncValue()` -- covers every real way a control's applied value can
change) and by `setPaused()` itself. `animate()`'s paused-render gate is
now a 3-way OR: always render when not paused; render when paused AND
dirty AND the `pausedRenderFps` interval elapsed; or render regardless
of the dirty flag past a ~2000ms safety-net backstop (an unmeasured,
explicitly-labeled judgment call, not a measured threshold). **Partially
live-verified only**: the app loaded and initialized cleanly
(`window.__debug` fully populated, confirming no runtime error), and a
`composer.render` call-counting wrapper measured 0 calls over 1s while
paused -- but this sandbox's own `requestAnimationFrame` was independently
confirmed NOT ticking at all in that same session (a raw rAF probe read 0
ticks over 1.5s, unrelated to any app code), so that 0-calls result can't
be trusted as proof specifically of this fix working rather than nothing
ticking at all. Toggling a slider while paused to confirm the prompt-
redraw path, and confirming resume restores full-rate rendering, are
both still genuinely unverified for the same reason -- not because of
any observed defect. `main.js` cache-buster `?v=223` -> `?v=224`;
devPanel.js import version `?v=48` -> `?v=49`. See CHANGELOG.txt's
matching 2026-09-27 (6th round) entry for the full account.

**SHIPPED 2026-09-27 (5th round) -- added a Zoom Speed slider
(`cameraZoomSpeed`) to the Camera group**, a plain passthrough to
OrbitControls' own `zoomSpeed` (def `1.0`, matching three.js's own
default). `main.js` cache-buster `?v=222` -> `?v=223`.

**SHIPPED 2026-09-27 (4th round) -- fixed dev panel still feeling slow
while Global Pause is on.** Same class of bug the 2026-09-21 fix already
solved for `composer.render()`, just a different function that fix never
touched: `syncCameraPanelFromLive()` ran 5 `syncValue()` calls every
single `animate()` tick, unconditionally (deliberate -- camera panel-sync
stays live while paused) and unthrottled. Each `syncValue()` runs
devPanel.js's `findCtrl()`, a linear scan over every registered control
(confirmed by reading its source) -- with this project's real control
count (every custom function's own ~30-control battery, Multi Trigger
adding more per trigger, every Rendering Style), that's a real per-frame
cost regardless of whether the camera moved. Fixed with a cheap "did
this value change" cache, mirroring the exact guard pattern
`armLengthWidgetResyncs`' own 6 callbacks already use elsewhere in this
file (all 6 confirmed to already have it). Not independently verified
live -- this sandbox's own documented GLB-truncation flakiness blocked a
clean model load across 5 retries. `main.js` cache-buster `?v=221` ->
`?v=222`. See CHANGELOG.txt's matching 2026-09-27 (4th round) entry.

**SHIPPED 2026-09-27 (3rd round) -- ported `lib/visibility-tick-loop.js`
from the sibling "3JS ENGINE" project: `animate()` now stops entirely
(zero CPU/GPU cost) while this tab is hidden OR the browser window loses
OS focus (covered by another app window), and cursor tracking
(`cursorNDC`) is gated the same way.** `animate()` was a raw self-
scheduling `requestAnimationFrame` loop; now registered via
`window.VisibilityTickLoop.registerTick(animate)`. This project's own
manual Global Pause (`isPaused`/`setPaused()`/`pauseOffsetMs`, keeping
in-flight tween timing continuous across a pause) needed a new
`syncPauseWithVisibility()` to stay correct: since `animate()` no longer
runs at all while hidden/unfocused, this calls the EXISTING `setPaused()`
in sync with the new mechanism's own `isPaused()`, so `pauseOffsetMs`
absorbs a hidden/unfocused gap the same way it already absorbs a manual
pause -- `isPausedForVisibility` ensures hiding the tab while already
manually paused doesn't auto-resume it when the tab returns. Verified
live end-to-end via a registered probe callback (ticking -> frozen for a
real 2s while simulated hidden -> resumed on simulated focus); the
`setPaused()`/`pauseOffsetMs` sync logic itself was reviewed carefully
but not independently observed through the real app (the hand-model GLB
failed to load in this sandbox across 5 retries, this project's own
documented truncation flakiness, unrelated to this change) -- disclosed
as reviewed-not-observed. `lib/visibility-tick-loop.js` added;
`index.html` new script tag; `main.js` cache-buster `?v=220` -> `?v=221`.
See CHANGELOG.txt's matching 2026-09-27 (3rd round) entry for the full
account.

**SHIPPED 2026-09-27 (2nd round), not tested this round per direct
instruction (the user is testing directly) -- reinterpreted the Multi-
Click Window slider for the rolling successive-click model.** Traced all
3 real consumers of `cfg.multiClickWindowMs` (the fire-and-forget click
chain, the click-hold chain, Mouse Log's own classification) before
touching anything -- all 3 already `clearTimeout`+restart their own
timer on every new click, which IS the rolling/gap-based model the
direct spec asked for; the user's own diagnosis of a "fixed whole-
sequence window" didn't match the real code here. Only the default/range
needed changing: relabeled to "Rolling Click Window -- Max Gap Between
Successive Clicks (Ms)," re-ranged/re-defaulted to the spec's own ~200ms
(min 50/max 600/def 200, was min 200/max 1200/def 600). Flagged, not
overridden: this project's own real history shows 200ms is stricter than
450ms, the last value found too tight for a real human's quad-click
attempt (see CHANGELOG.txt's matching entry) -- worth watching if
quad-click starts misfiring. No dispatch/logic change. `main.js`
cache-buster `?v=219` -> `?v=220`.

**SHIPPED 2026-09-27, NEEDS REAL HANDS-ON TESTING (not live-verified this
round -- sandbox network truncation) -- new Multi Trigger feature for
pose-kind Custom Click Functions, plus a real Touch Point Count fix.**
Multi Trigger (direct spec): a single click function cycles through a
different tween on each subsequent click -- 1st click = its own base
Mode/Target Pose, 2nd click = "Trigger 1," 3rd = "Trigger 2," etc., each
addable via a "+ Add Trigger" button, each its own full settings group
(Mode/Target Pose/Target Sequence/Animation Speed/Pause Duration/Offset/
Rotation/curves/Retransition, built by filtering `makeClickPoseGroup()`'s
own real controls, never hand-duplicated) with its own on/off checkbox
that also skips it in the cycle order when off; completing the list
wraps back to the base pose. Reorder by dragging trigger groups in the
dev panel -- order is captured explicitly into a persisted value (NOT
devPanel.js's own generic group order, which never reaches a non-DEV_MODE
visitor -- confirmed this same session). Architecture: each trigger is
its own fully independent "shadow function" reusing 100% of the existing
trigger machinery (own `CLICK_POSE_KEYS` entry, own per-hand state) --
the only new runtime code is `resolveMultiTriggerPrefix()`, called once
per real click. Built to work correctly with no dev panel at all (cfg
seeding/registration happens unconditionally, DOM building is the only
conditional part) -- the same lesson this session's earlier
`lastRestoredValues` fix already taught. One real bug (drag-reorder
would have silently never worked -- `dataset.key` holds a group's
display title, not its prefix) was caught and fixed by reading
devPanel.js's own source before shipping, not caught live. The dispatch
resolver's cycling/skip/wraparound logic is verified via an isolated
4-case logic reproduction (all correct) -- the UI/drag-reorder/full
click-through-cycle behavior is NOT live-verified and needs real testing
before being trusted. See CHANGELOG.txt's 2026-09-27 entry for full
detail.

Touch Point Count fix: `addCustomClickFunction()` never called
`updateCustomFunctionTypeVisibility(id)` at creation time, so a brand-new
function's Touch Point Count row stayed visible on Desktop until
something else happened to refresh it (a tab switch) -- this was the
real, previously-undiagnosed cause of a symptom this project's own
CLAUDE.md already flagged once as an unresolved timing race. Fixed by
adding the missing call.

`index.html`'s own `main.js` cache-buster `?v=218` -> `?v=219`. Commit
`b9de5eb`.

**Separately investigated, unresolved:** a report of still seeing
per-function "Hold Confirm Delay" inputs -- no code-level cause found
(the per-function control was genuinely removed 2026-09-24 in favor of
one global control; confirmed via direct grep of both source and the
real saved settings). Most likely a stale browser tab. Flagged, not
fixed.

**SHIPPED 2026-09-26 (3rd round) -- fixed custom click functions silently ignoring their own
real saved settings (Type/Enabled/TargetPose/etc.) for any non-DEV_MODE
visitor.** A follow-up correction on top of the 2026-09-26 contextmenu
fix directly below (that fix was real, just not the whole story). Root
cause: `applyStoredValues()` (devPanel.js) only applies a saved value to
a control that already exists in `devGroups` at call time -- at boot,
this runs BEFORE `main.js`'s own dynamically-created Custom Click
Function controls get registered via `renderDynamicGroup()`, so each
function's real saved fields were silently discarded in favor of
hardcoded defaults (`Enabled: false`, `TargetPose: ''` -- the exact
"clicking does nothing" symptom this project's CLAUDE.md already
documents). Invisible in DEV_MODE only because `resetSettings()` -- run
once at boot, but ONLY reachable from the DEV_MODE-only panel-
construction path -- does a 2nd fetch+apply pass by which point the
custom controls already exist, silently masking the bug for a dev
visitor. Fixed by caching the most recent successful restore's `values`
blob (`lastRestoredValues`, new module-level state in devPanel.js) and
having `renderDynamicGroup()`'s own seeding step check it first, per
device, before falling back to a control's `def`. Verified via an
isolated logic-level reproduction (no DOM/three.js needed) using
`custom7`'s own real saved data -- buggy sequence reproduced
`Enabled: false, TargetPose: ""`; fixed sequence recovered the real
`Enabled: true, TargetPose: "Big Open Palm (S)"` exactly. NOT verified
against the live running app directly -- the local static server has no
working backend for the git-tracked settings fetch, so this couldn't be
demonstrated live in this sandbox regardless of correctness. `main.js`
cache-buster `?v=217` -> `?v=218`; `devPanel.js` import `?v=47` ->
`?v=48`. See CHANGELOG.txt's matching 2026-09-26 (3rd round) entry for the full
trace.

**SHIPPED 2026-09-26 (2nd round), pending the user's own real-device
retest -- corrected the Click+Hold mobile fix after the user clarified
the real device is a Pixel 9a on Chrome, not iOS Safari.** The 1st
round's fix (`-webkit-touch-callout`/`-webkit-user-select` on
`#viewport`) targets a Safari-only mechanism and does nothing on
Chrome -- left in place as a harmless no-op, but not the real fix.
Re-diagnosed for the actual platform: Chrome for Android treats a
sustained, non-moving touch on any element as a long-press-equals-
right-click gesture -- after its own internal delay (landing right
around this file's own `holdConfirmMs` default of ~500ms), it fires a
synthetic `contextmenu` event and, if not prevented, opens the native
context menu and fires `pointercancel` on the in-flight touch, ending
the pointer sequence before or right as `holdConfirmMs` elapses. This
is standard, documented Chrome/Android behavior, not guessed --
confirmed nothing in the file previously prevented `contextmenu` at the
viewport/window level. Fix: `canvas.addEventListener('contextmenu',
e => e.preventDefault())` on `#viewport`, next to the pointerdown/
pointerup listeners it protects. Side effect: also stops the browser's
native context menu from popping up over a desktop Right Click
function's own gesture. Separately confirmed as architectural, not a
bug (unchanged from round 1): "Right Click"/"Right Click+Hold"
functions can never work via touch at all (no touch equivalent to a
right mouse button; the trigger reads `e.button === 2` directly).
`main.js` cache-buster `?v=216` -> `?v=217`; `node --check` passes.
Live verification attempted but blocked by 5 retries (the standing cap)
all hitting this sandbox's own documented `main.js` network-truncation
quirk -- unrelated to this change. Genuinely unverified live; needs the
user's real Pixel 9a to confirm. See CHANGELOG.txt's 2026-09-26 (2nd
round) entry for the full account, and the 1st-round entry for how the
user's own description of the symptom shifted 3+ times before
AskUserQuestion pinned it down.

**SHIPPED 2026-09-24 (7th round), with a real asset-level problem
surfaced, not fixed -- swapped the hand model to `HandyOL.glb` and
replaced the Outline group's checkbox with a 3-way "Outline Mechanic"
dropdown (Outline Pass / Negative Hull / Emission Material, new this
round), gating each technique's own settings so only one shows at a
time.** `findSkinnedMesh()` had to be fixed first -- the new GLB has 2
skinned primitives sharing one skin ("Hand" fill + a new "OUTLINE" one),
and the old "last SkinnedMesh found" logic could have picked the wrong
one as the visible mesh; now explicitly prefers the "Hand"-named
material, with a matching `findOutlineMaterialMesh()` for the new
Emission Material technique (renders the model's own OUTLINE mesh with
an emissive `MeshStandardMaterial` instead of a synthesized shader
mesh). All of this verified working correctly live on `v216` -- dropdown
options, exclusive row-gating across all 3 selections, and exclusive
runtime toggling (hull/pass/emission), no code bug found.

**Real problem found during that same verification, disclosed rather
than silently patched: HandyOL.glb is ~40x denser than the model it
replaces (measured: ~949,000 triangles PER MESH, on both the Hand fill
AND the OUTLINE mesh, per hand) and crashes the WebGL context
(`CONTEXT_LOST_WEBGL`, fps collapsing from 11.2 to 0.0) at this
project's default 12x13 (156-hand) field -- reproduces with Outline
Enabled left at its own default off, so it's not specific to Emission
Material or anything else this round touched. This needs a decision from
the user: decimate/retopologize the model in their own 3D tool, or run a
much smaller field with it as-is for now.** `main.js` cache-buster
`?v=215` -> `?v=216`. See CHANGELOG.txt's 2026-09-24 (7th round) entry
for the full investigation (including why parsing the GLB's own JSON
chunk directly, not guessing from a summary, is what caught the
`findSkinnedMesh()` risk before it shipped as a visual bug).

**SHIPPED 2026-09-24 (6th round) -- fixed the "Right Click" custom
function's Start Time Curve group having no on/off checkbox in Sequence
mode; the "can't be interrupted" half of the same report was live-
verified as ALREADY WORKING on the deployed `v214` build (both self-
interrupt and cross-function interrupt confirmed via precisely-timed
real clicks), most likely a stale-tab report.** The checkbox gap was
real: the group's one header checkbox was only ever shown in Single Pose
mode; Sequence/Chain mode's own Tween Start Time Curve fields had no
toggle at all. Fixed by making the shared header checkbox mode-
independent, mirroring the Retransition group's own established "one
gate, mode-dependent fields" pattern, wired through both runtime delay
call sites. `main.js` cache-buster `?v=214` -> `?v=215`. Could not get a
clean local-sandbox load this round (documented truncation gotcha);
confidence rests on `node --check` + reuse of a proven pattern. See
CHANGELOG.txt's 2026-09-24 (6th round) entry.

**SHIPPED 2026-09-24 (5th round) -- fixed a real, severe cross-function
overwrite bug: "trigger a click function, then can't trigger any other
one after" (worst with Retransition off).** Root cause: the per-hand
render-order loop dispatches every non-idle registered function each
frame with no compositing -- whichever function is later in
registration order wins a shared hand's final rendered pose, and a
function stuck in `'paused'` (Retransition off) re-applies forever,
permanently stomping any earlier function that claims the same hand.
Fix: new `releaseHandFromOtherFunctions(hand, exceptId)`, called at the
exact moment a hand commits to a new claim (both the hold-kind and
pose-kind commit blocks) -- force-releases every OTHER function's claim
on that hand, so the most recently triggered function is always the
sole owner. Confirmed by direct code reading that this also fully
covers the follow-up request ("Sequence tweens will be overwridden by
subsequent triggers of any kind") -- a same-function re-trigger during
an active Sequence already restarted itself (pre-existing), and a
different function triggered mid-Sequence is exactly this round's fix;
the existing per-hand distance-staggered delay is preserved either way.
`main.js` cache-buster `?v=213` -> `?v=214`. Real end-to-end click
verification still needs the user's own testing (synthetic pointer
events remain unreliable in this sandbox). See CHANGELOG.txt's 2026-09-24
(5th round) entry.

**NEXT UP -- "Multi Trigger" feature for Custom Click Functions** (cycle
a single Click function through a different tween on each subsequent
click, wrapping back to its own baseline pose after the list completes),
pose-kind only. Design is fully worked out; NOT yet implemented -- a
partial edit was started then deliberately reverted per direct
instruction to land real bug fixes first. See CHANGELOG.txt's 2026-09-24
(4th round) entry for the full design (per-trigger settings prefix
resolution, reusing `makeClickPoseGroup()` per added trigger, live DOM
group order = firing order).

**ALSO QUEUED:** Offset/Rotation made "sticky/cumulative" (ramp across
the entire tween duration -- Single Pose, Sequence, and Chain alike --
from the hand's current live offset/rotation rather than a fixed zero
baseline, so repeated clicks accumulate); a distance-based magnitude
curve group for Offset/Rotation (mirroring the existing Animation Speed
Curve pattern); and a "Look-At Damping Curve" group for Cursor Tracking.
None of these 3 have code written yet.

**SHIPPED earlier same day, pushed clean ahead of the above:** a real
bug fix (`TouchPointCount` was silently blocking a desktop click's
normal dispatch when left at a stale value >1 -- now ignored entirely on
a real desktop device) plus Right Click's own new Trigger Count (Nth
click) chain, mirroring the left-click one. Root-caused via a real
"none of my other click functions work" report -- most of what looked
broken (custom7/8/10) actually wasn't; only `custom9`'s TouchPointCount
was a genuine bug, and `custom13` just needed a Target Pose picked (a
data gap, not code).

--------------------------------------------------------------------------------

**SHIPPED + LIVE-VERIFIED 2026-09-24 -- large 17-item Custom Click
Functions round (device-scoped visibility, global Hold Confirm Delay,
Retransition Speed Curve, Tween Stop restructure, reference layout
retrofit), across 7 pushes. All 17 items addressed; 2 real bugs found
during live verification and fixed; 1 same-day design correction (see
below) replaced a bespoke device-visibility control with an existing
generic mechanism the user pointed out already covered it.**

**CORRECTED same day:** the device-visibility opt-in described below was
originally built as its own new `${id}ShowOnMobile` checkbox -- direct
correction ("the click functions already have a show in mobile and
landscape checkbox. its the one next to the undock button... remove the
new one you made") pointed out this duplicated devPanel.js's own
existing, generic per-row + group-cascade "Show in Mobile/Landscape"
checkboxes (every control here is already `dynamicDevice: true`).
Removed the bespoke control; a desktop-family function's own "active on
Mobile/Landscape" signal now reads `isDevRowVisible('${id}Enabled')`
directly, with a new-function default-hide and item 17's soft-delete
both rewired onto the same existing mechanism. Live-verified end to end
(group cascade checkbox, individual row checkboxes, a fresh function's
own default-hidden state) -- see CHANGELOG.txt's matching 2026-09-24
(3rd round) entry.

Real device/tab gating: a desktop-family function defaults OFF on
Mobile/Landscape (via the panel's own existing "Show in Mobile/
Landscape" checkboxes, per the correction above); a mobile-family
function is fully exclusive to Mobile/Landscape -- previously NOTHING
gated actual trigger firing by device at all, only the dev-panel UI's
own tab display. Soft-delete: deleting a desktop-family function from
Mobile/Landscape unchecks its visibility instead of permanently removing
it (still a real delete from its own home tab, or for a mobile-exclusive
function). One global `holdConfirmMs` control replacing the old
per-function slider; Trigger All Hands removed; Touch Point Count
independent-per-device; Zoom/Scroll thresholds + the internal
Custom Function IDs row hidden appropriately; a new Retransition Speed
Curve; Tween Stop rebuilt as its own group with 2 real nested gated
subgroups; renaming now survives a group rebuild; the Sequence-mode
"duplicate Retransition settings" bug fixed (Single-Pose and Tween
fields no longer show simultaneously, same for Start Time Curve).
`custom7`'s ("CLICK") and `custom8`'s ("CLICK + HOLD") own live-
customized row renames + layout order, captured from the saved settings
JSON, are now the standing default for every new/restored custom
function of either kind (`custom9`/`10`/`13` retrofitted automatically).

2 real bugs found ONLY via live testing on the real deployment (neither
`node --check` nor design review could have caught either): (1) Touch
Point Count stayed visible on Desktop after every page load until a
manual tab click, root-caused to devPanel.js's own documented
`editingDevice`-can-read-wrong-briefly self-heal never re-triggering a
host's own tab-dependent visibility logic -- fixed with a new
`onDeviceTabChanged` hook plus a defensive backstop sweep (the self-heal
hook alone did NOT fully close it in live testing; the exact remaining
race wasn't pinned down further against a live deployment with no
attachable debugger). (2) The same symptom in the new soft-delete path
specifically, fixed the same way. Both fixes, and every item in this
round, were then live-verified end to end (checkbox toggles, tab
switches, a full soft-delete round trip) via screenshots and direct
`window.__debug`/DOM inspection on handy-dandies.vercel.app.

Not separately verified: item 15 (settings order being Type-independent)
-- believed correct from code tracing (a same-kind Type switch never
rebuilds the DOM), not re-tested live since there was nothing new to
test. Item 14's real-device trigger gating specifically wasn't exercised
through genuine touch input (would need real touch-device emulation, not
just dev-panel tab switching) -- the shared gating logic itself IS
covered via the dev-panel-side verification. Deliberately NOT built:
Animation Speed Curve gaining a Sequence-mode equivalent -- Tween mode
has no curve concept for its own speed at all, so this would be a new
feature, not a bug fix; left for an explicit future request.

See CHANGELOG.txt's 2 matching 2026-09-24 entries for full detail on
every one of the 17 items and both live-testing rounds.

--------------------------------------------------------------------------------

**SHIPPED 2026-09-22 (2nd round) -- debounced Multi-Point touch-
threshold detection, so a lower Touch Point Count function no longer
fires prematurely while fingers are still landing toward a higher one.**
Direct question ("how does a phone know if I'm tapping with one finger,
two, or three... people don't tap perfectly") led to a design
discussion; recommended and built the fix to mirror this file's own
existing click-count-chain disambiguation (reuses `cfg.multiClickWindowMs`)
rather than a new graduated-per-tier timing model. `multiPointCommit()`
now waits for the live touch count to hold still (skipped entirely when
only one Touch-Point-Count function is enabled -- no added latency for
the common case), then fires/starts only the HIGHEST eligible threshold
actually reached. Release stays instant/un-debounced -- only landing
fingers is ambiguous. Confirmed via discussion that this is unrelated
to, and doesn't replace, Hold Confirm Delay (`${id}HoldConfirmMs`) --
that answers "held long enough to count as a hold," this answers "which
threshold did the count reach," and the two compose rather than
overlap. Live-verified via synthetic `TouchEvent` dispatch against 2
real custom functions created live in the dev panel (2-finger and
3-finger, both pose-kind): a staggered 1->2->3-finger landing correctly
fired neither immediately, then resolved to the 3-finger function only
once settled; full release correctly reset the session; disabling the
2-finger function confirmed the single-function case still fires
instantly, no regression. Committed and pushed (`a7d2bd8`). See
CHANGELOG.txt's matching entry for the full account.

**SHIPPED 2026-09-22 -- 3 Custom Click Function reports fixed, plus 2
follow-up defaults corrected during live verification.** (1) "Click+Hold
doesn't work on desktop" -- not a code bug; live-traced a real function
(`custom8`) through arm/commit/forward and confirmed it genuinely works,
just takes close to 2 real seconds (500ms Hold Confirm Delay + up to
1500ms of that function's own Start Time Curve stagger) before anything
visibly moves. (2) Retransition is no longer Single-Pose-only -- found a
real asymmetry (a 2026-09-19 fix already made this mode-independent for
hold-kind triggers, but the pose-kind family's matching check was never
updated) and fixed both the trigger logic and the dev-panel visibility.
(3) Mobile's Type dropdown is now Click/Click+Hold/Zoom/Scroll --
Multi-Point removed as its own Type, its N-finger mechanism now reached
through Click/Click+Hold's own Touch Point Count (>1 opts in); Zoom
(2-finger spread) and Scroll (2-finger pan) are 2 brand-new gesture
types with their own shared touch tracker and 2 new tunable thresholds
(Custom Click Functions group). Live-verified all of this on production
via synthetic Touch/TouchEvent dispatches -- confirmed the dropdown
options, Touch Point Count visibility rules, a real Zoom gesture firing
a pose end-to-end, a real Scroll gesture doing the same, and Retransition
now working in Sequence mode. Caught 2 more defaults during that
verification and this session's own following report, not separate bug
reports: Touch Point Count's default (2->1, or every new mobile function
would've silently required 2 fingers) and Sequence Count's default
(3->1, direct request). See CHANGELOG.txt's matching 2026-09-22 entry
for the full account.

**SHIPPED 2026-09-21 -- fixed dynamicDevice controls never applying
live on a real Mobile/Landscape device ("when I open the app in a
mobile phone... change the mode to sequence, the [Sequence] drop down
selector... is not available or visible").** Root cause in
`devpanel/devPanel.js`'s own `commit()`: a hardcoded `changedOn` guess
('desktop' unless the edit was independent) gated whether `cfg`/
`onChange` fired, which only matched `realDeviceClass()` when the real
device was literally desktop -- so a real phone editing a shared/
mirrored control (Mode/TargetPose/TweenSelector, etc.) on its own
native Mobile tab always silently skipped applying the change live,
project-wide, not just for Custom Click Functions. Replaced with a
direct post-write check (`store[realDeviceClass()][key] === v`),
correct for every `commit()` branch by construction. Live-verified via
real-device-property simulation (not viewport emulation, which has a
documented reliability history on this project) on a base dynamicDevice
control (`tweenPreviewSpeedMs`) before/after -- confirmed broken then
fixed; could not reproduce directly on an actual Click Function group
since `customClickFunctionIds` never loads in this local sandbox (no
live backend). Cross-checked the real git-tracked settings per the
user's own follow-up ("check my latest git save") -- confirmed
`custom6` (`family: "mobile"`) is exactly the affected function, no
data repair needed. Committed and pushed (`a8904c9`). See CHANGELOG.txt's
matching entry for the full account.

**SHIPPED 2026-09-21 (20th follow-up round) -- 3 direct bug reports
fixed/resolved: click functions not triggering, Desktop defaulting to
Landscape tab, and desktop dev-panel slowness even while paused.**
(1) Click functions: root-caused via the actual saved settings, not
just the code -- all 3 real custom functions have no pose/sequence
actually selected (empty `TargetPose`/`TweenSelector`); the trigger
code itself traced out clean, so this is a configuration gap for the
user to fill in via the dev panel, not a code bug. (2) Desktop/
Landscape tab: `realDeviceClass()` (devPanel.js) only counted a
viewport as Desktop when its shorter dimension was >=768px -- an
ordinary non-maximized desktop window commonly has height under that,
so it fell through to Landscape. Reproduced live on production at a
plain 1280x720 viewport before fixing; now gates Mobile/Landscape on
actual touch capability first, so a mouse-driven desktop always stays
Desktop regardless of window height. (3) Performance while paused:
Global Pause already skipped the per-hand pose/tween state machine, but
`composer.render()` -- the real GPU draw call, confirmed via this
file's own `[frame-profile]` logging to scale directly with hand count
-- ran unthrottled every frame regardless of pause. Now throttled to a
new "Paused Render Rate (Fps)" slider (Pause Button group, default
15fps) while paused, instead of skipped outright, so a dev-panel-driven
visual change still appears within ~67ms. All 3 fixes live-verified on
production (2 tab-default viewports incl. the exact 1280x720 repro;
the frame-profile log confirmed exactly 15fps + 0ms updateRenderOrder
while paused, full rate on resume). `devPanel.js` bumped `?v=39`->
`?v=40`; `main.js` bumped `?v=199`->`?v=200`. See CHANGELOG.txt's
matching 20th-round entry for the full account.

**SHIPPED 2026-09-21 (19th follow-up round) -- Toon Shading Save/
Import/Export, matching HANDO's own newly-added feature.** New
`savedToon` list-picker (Toon Shading group), both `exportable` and
`importable` (the request asked for both directions). Field-for-field
identical to HANDO's own export shape (confirmed via a pasted sample)
-- no coordinate-frame conversion needed, unlike Camera/Lighting.
`useToonPreset()` applies via cfg+syncValue() then re-runs the same
real visual effects each slider's own onChange already calls.
**Live-verified end-to-end on production with real clicks** (this
sandbox's local server still can't serve main.js at all): imported the
user's own exact sample, selected + Used it (cfg values matched
exactly), exported it back out (byte-for-byte identical shape to the
original) -- confirmed genuine round-trip compatibility with HANDO in
both directions. Worked around 2 sandbox limitations (clipboard
permission denied, native prompt() unanswerable) by monkey-patching
both in the live page itself, using the SAME fallback code path the
real app already has for a clipboard-read failure, not a test-only
shortcut. See CHANGELOG.txt's matching entry for the full account.

**SHIPPED 2026-09-21 (18th follow-up round) -- always-visible Global
Pause button, top-left corner.** The pause/resume mechanism itself
already existed (built earlier as a Debug-group dev-only button) --
this added the real, permanent `#pauseButton` trigger (static
index.html markup, not DEV_MODE-gated) wired to that same `setPaused()`
call, excluded from every gesture-detection listener so clicking it
never triggers a pose/tween. New "Pause Button" dev-panel group
(position/size perDevice, colors/border/opacity shared) via
`*DC*Pause Button*`. **Live-verified end-to-end on the real production
URL** (this sandbox's local server couldn't serve main.js at all this
round -- 5/5 attempts failed, file now consistently exceeds the
sandbox's fixed truncation cutoff): correct position/size/colors, icon
toggles ⏸/▶ correctly in both directions on real clicks, zero console
errors. See CHANGELOG.txt's matching entry for the full account.

**SHIPPED 2026-09-20 (later same day, 16th follow-up round) -- fixed
the row-level "Show in Mobile/Landscape" checkbox alignment** (same bug
class as the earlier group-header fix, just the per-setting-row
version -- `margin-left:auto` was only ever applied to the 2nd
checkbox, so the 1st only looked aligned on wide rows by coincidence).
Live-verified flush against the row's own right edge after the panel's
normal refresh cycle. See CHANGELOG.txt's matching entry.

**SHIPPED 2026-09-20 (later same day, 17th follow-up round,
verification gap disclosed) -- "Show in Mobile/Landscape" is now
universal (every control, not just opted-in ones) + groups auto-hide
when empty**, referencing CLICKO's own actual implementation (after 2
name corrections: "DickoClicko" -> "ClickoDicko" -> the real project,
`J:\CLAUDE\PROJECTS\CLICKO`). CLICKO's own pattern: no per-group
persisted flag at all -- group visibility is COMPUTED from whether it
still has any visible child, refreshed every pass. New
`isDynamicDeviceCtrl(ctrl)` (devPanel.js) makes every control eligible
by default (unless `perDevice`, an excluded type, or explicitly opted
out) -- covers every group that never had this at all before (Field
Layout, Camera, Lighting, Toon Shading, Outline, Background, Debug,
Pose, etc.), default checked/visible everywhere so nothing changes
until someone actively unchecks something. New
`refreshEmptyGroupVisibility()` hides a group (via CSS class, not
inline style) the instant none of its children are visible on Mobile/
Landscape -- so unchecking a group's own cascade checkbox now hides the
WHOLE group, not just an empty shell. **Verification gap:** hit this
sandbox's own browser tool connection flakiness across 5+ attempts,
but confirmed via 2 separate `curl` checks that both changed files
deliver completely and correctly outside the tool -- `node --check`
passes; confidence rests on the refactor being behavior-preserving by
construction and directly mirroring CLICKO's own proven pattern.
**Genuinely needs a live check on your next reload**, given the scale
(every control in the panel is affected). See CHANGELOG.txt's matching
entry for the full account.

**SHIPPED 2026-09-20 (later same day, 15th follow-up round) -- fixed
"i still see all the groups" (direct follow-up, confirmed in a fresh
incognito window) after the 14th round's deletion.** Root cause: the
saved settings' own `order` data still listed all 10 deleted groups;
`applyOrder()`'s restore logic was creating empty GHOST placeholders
with the old titles for each one it couldn't find live anymore. Fixed
by repairing `data/processed/dev-panel-settings.json` directly (tested
against a backup first, verified zero stale references before writing)
-- "New Group (2)"/"CLICK FUNCTIONS" is now genuinely empty, ready for
custom functions. **Live-verified end-to-end** via the production
`/api/save-settings` endpoint directly (not just `node --check`) --
confirmed the deployed data itself is fixed, no Vercel redeploy needed
since this was a data fix, not a code fix. See CHANGELOG.txt's matching
entry for the full account.

**SHIPPED 2026-09-20 (later same day, 14th follow-up round, major
deletion, verification gap disclosed) -- all 10 hardcoded static click-
trigger groups deleted** (Click Hold-Pose, Right-Click Hold-Pose, Click
Pose, Double-Click Pose, Triple-Click Pose, Quadruple-Click Pose, Right
Click, Double Click Hold, Triple-Click Hold, Quadruple-Click Hold),
direct request -- the user intends to replace all of them with custom
click functions instead. Removed the 10 DEV_GROUPS declarations and
emptied `CLICK_HOLD_KEYS`/`CLICK_POSE_KEYS` (custom functions still
register into these fine). **Found and fixed 4 real crash risks**
before shipping: several mouse event handlers read
`clickHoldPoseTriggers.chp.active`/`.rchp.active` directly, bypassing
the `cfg[Enabled]` guard every other access path has -- with the arrays
emptied, this would have thrown on the very next real mouse click.
Fixed with inert placeholder trigger-state objects for the 10 removed
prefixes, kept separate from the (now-empty) registration arrays.
**Verification gap:** could not get a clean live load in this sandbox
across 5 combined attempts (main.js still exceeds the sandbox's own
fixed truncation cutoff even after shrinking); `node --check` passes,
and every direct hardcoded reference to the 10 prefixes was traced by
hand and confirmed either already-guarded or covered by the new
placeholders. **This genuinely needs a real click-through test on your
next reload** -- panel loads without the 10 groups AND clicking/holding
the mouse anywhere doesn't throw a console error -- given this round
specifically found and fixed a real crash risk. See CHANGELOG.txt's
matching entry for the full account.

**SHIPPED 2026-09-20 (later same day, 13th follow-up round) -- 4 real
bugs fixed in the custom click function panel, one systemic.** (1) Touch
Point Count minimum 2->1. (2) Sequence selector (TweenSelector row) was
never shown for pose-kind triggers on Mode=Sequence -- the one function
that shows it (`updateChainModeVisibility()`) was only ever wired for
hold-kind; added to all 3 missing pose-kind call sites. (3) Touch Point
Count now hidden entirely on the Desktop tab (no desktop equivalent),
re-evaluated on tab switch. (4) Root-caused and fixed a real,
**systemic devPanel.js engine bug** (direct report, correctly diagnosed
by the user themselves: "I think the other checkbox (show on mobile/
landscape) may be interfering"): `refreshDynamicDeviceRowChrome()` wrote
device-visibility straight to `row.style.display`, the SAME property
every one of this project's own conditional-visibility functions
(Offset/Rotation, Sequence, Mode gates, Master On/Off) also write --
whichever ran last won, so a tab switch or clicking ANY "Show in Mobile/
Landscape" checkbox anywhere in the whole panel could silently re-show a
row this project had deliberately hidden. Fixed with a dedicated
`.dp-row-device-hidden` CSS class instead of shared inline style, so the
two hiding mechanisms now stack independently. **Verification gap
disclosed** -- hit this sandbox's own main.js network-truncation issue
across 5 combined attempts (same fixed 587,520-byte cutoff as 2 rounds
ago, now confirmed at 2 different real file sizes -- a fixed sandbox
limit, not size-scaling); `devPanel.js` itself loads completely
(confirmed via `curl`), only `main.js` doesn't. `node --check` passes on
both. Worth a live confirm on your next reload. See CHANGELOG.txt's
matching entry for the full account.

**PAUSED 2026-09-20 -- mobile "Loading Preview shows with ?dev=1 but not
bare URL" investigation, deprioritized by direct request ("Okay nevermind
about that for now").** Added a temporary on-screen startup-timing
diagnostic (`&debugTiming=1` query param, independent of DEV_MODE) since
there's no easy console access on a real phone -- logs
modelMeasurementsReady/startupSettingsReady/fieldStarted timing to a
small on-page overlay. Ruled out: the WebGL "Attachment has zero size"
warning (identical in both modes); a code-level timing-race explanation
(the settings-fetch that gates `startupSettingsReady` doesn't depend on
`?dev=1` or on dev-panel-build work). Not yet resolved -- needs a real
run on the production URL to actually capture the numbers. Safe to
remove (`DEBUG_TIMING`/`logStartupTiming`, 5 call sites in `main.js`)
whenever this gets picked back up or abandoned. See CHANGELOG.txt's
matching 12th-round entry (note: a concurrent session used the same
round number for an unrelated Wrist Rotation feature the same day --
harmless numbering overlap, not a data conflict).

**SHIPPED 2026-09-20 (later same day, 12th follow-up round, different
session) -- added a "Wrist Rotation (Deg)" slider, ported from HANDO
("check Hando. I added
a wrist rotation slider. make sure we can take those imports etc").**
Local-Y rotation on the shared `rHand` bone (Bend/Splay already claim
X/Z), wired into `applyWristPoseToSkeleton()`, `POSE_PRESET_KEYS`
(capture/restore/tween/export), and `POSE_SUBGROUP_SPECS`'s Wrist
subgroup -- adding the key to `POSE_PRESET_KEYS` is what actually makes
a pasted HANDO pose containing `wristRotation` carry the value over via
the `savedPoses` Import button, since every apply path already merges
generically over that key list with a defaults fallback. No coordinate-
frame conversion needed (unlike HANDO camera/lighting imports) -- same
shared rig, same convention Bend/Splay already prove works unmodified.
Live-verified: renders nested in the Wrist subgroup, slider drag updates
`cfg.wristRotation` and visibly re-poses the live hand's `rHand` bone
(quaternion confirmed changed), reset cleanly back to 0. Import-button
paste path itself not separately live-tested -- confidence rests on
direct source inspection of the shared `POSE_PRESET_KEYS`-driven merge
logic. Committed and pushed (`c277c8f`). See CHANGELOG.txt's matching
entry for the full account.

**SHIPPED 2026-09-20 (later same day, 11th follow-up round, verification
gap disclosed) -- new custom click functions now default from Custom
Click Function 3's own saved settings ("Keep those settings as default
for any new custom click function. also use the settings and group
order saved as well").** New `NEW_CUSTOM_FUNCTION_TEMPLATE`/
`applyNewCustomFunctionTemplate()` (`src/main.js`) snapshot Custom Click
Function 3's saved field values (excluding ClickCount, which stays on
its own collision-avoidance logic) and its Animation Speed Curve/Start
Time Curve/Retransition collapsed state, applied right after a brand-new
function is registered. **Could not get a clean live page load this
round** (main.js hit this sandbox's own network-truncation issue again,
this time at a different, larger cutoff -- 587,520 of 613,028 bytes,
confirmed via both browser-preview and `curl` retries, 5 combined
attempts). Confidence rests on `node --check` passing and this reusing
the exact `syncValue()` pattern already live-verified in this same file.
**Worth a live confirm on your own next reload:** "+ Add Click
Function" should start checked/enabled, with Animation Speed Curve/
Start Time Curve/Retransition collapsed and Animation Speed at 700ms.
See CHANGELOG.txt's matching entry for full detail.

**SHIPPED 2026-09-20 (later same day, 10th follow-up round) -- fixed
group-level device-checkbox right-alignment ("the Show in Mobile
checkbox shoud be right aligned. It is in Mobile but not in Desktop").**
The 9th round's investigation found no bug because it only checked
ROW-level checkboxes (already correct); the GROUP-header-level cascade
checkboxes were genuinely never right-aligned, confirmed via live
position measurement -- the original CSS put the auto-margin on the
lock icon itself instead of the checkbox, which doesn't drag preceding
siblings along. Moved the auto-margin onto the group's own cascade
checkbox (`src/style.css`), live-verified flush against the lock icon
on both Desktop and Mobile tabs, top-level and nested. `style.css`
cache-buster bumped to `?v=18`. See CHANGELOG.txt's matching entry for
the full before/after measurements.

**INVESTIGATED 2026-09-20 (later same day, 9th follow-up round) --
Click Function group checkbox report, no code change: "make sure the
click function group checkboxes work on desktop. Mobile looks good but
desktop doesn't," clarified as being about the group-header checkbox
placement/duplication.** That exact duplication bug (a gated subgroup's
welded-in Enabled row showing 3 checkboxes instead of 1) was already
fixed earlier the same day in commit 971462b, ~5.5h before this report.
Live-verified in a fresh browser-preview load (not a stale tab): all 10
static Click Function groups' Offset/Rotation subgroup headers show
exactly 2 checkboxes on both Desktop and Mobile tabs (the real on/off
value + one cascade checkbox, symmetric and by-design), and the
Desktop-tab cascade checkbox correctly hides its row on Mobile when
unchecked, with no errors. Could not reproduce any Desktop-specific
breakage. Leading theory: the user's own browser tab is stale (this
project's own well-documented recurring failure mode) -- recommended a
hard refresh. See CHANGELOG.txt's matching entry for the full
verification trail.

**SHIPPED 2026-09-20 (later same day, 8th follow-up round, verification
gap disclosed): "Use" on a saved pose now syncs `cfg` + the Pose-group
slider UI too, not just the preview's render (direct follow-up: "the
pose preview changes accordingly, but i want the Offset and scale
slides and all the other pose sliders to adjust accordingly").** The
reverse direction of the 7th round's live-preview-sync work. New
`syncCfgAndSlidersFromPose(item)` writes every `POSE_PRESET_KEYS` field
from the selected pose into `cfg` + the slider UI via `syncValue()` --
the same external-update convention already proven in
`useTweenSequencePreset()` -- then calls `previewPosePreset(cfg)` to
update the render. Bypasses `commit()` so the main field's own hands
stay untouched, preserving the original "Use shouldn't repose the
field" design. **Could not get a clean live page load this round**
(another severe run of this sandbox's own network-truncation issue, 13
resets across 2 server processes) -- confidence rests on `node --check`
passing and this being a minimal application of an already-shipping
pattern, not new mechanics. **Worth a live confirm on your own next
reload.** Also: per direct feedback this round, live-verification
retries are now capped at 5 attempts before falling back to disclosed
static verification, rather than continuing well past 10. See
CHANGELOG.txt's matching 2026-09-20 (8th follow-up round) entry for
full detail.

**SHIPPED 2026-09-20 (later same day, 7th follow-up round): every Pose-
group slider now live-updates the Pose Preview panel (direct report:
"the Offset and Scale sliders dont seem to do anything. They should be
reflected in the pose preview").** Investigated and found this applied
to the WHOLE Pose group, not just Offset/Scale -- no slider (curl/
splay/wrist/rotation/offset/scale) had ever touched the Pose Preview's
own hand; each one's existing `onChange` only reposed the live field's
hands, and `previewPosePreset()` was only ever called from "Use"/"Run"/
the initial default-pose load. Asked via `AskUserQuestion` whether to
fix narrowly (Offset/Scale only) or make the whole group consistent --
chose the latter. New `wirePoseGroupLivePreviewSync()` wraps every
Pose-group control's own `onChange` (preserving the existing field-
repose behavior, never replacing it) with an additional live
`previewPosePreset(cfg)` call, scoped to `POSE_PRESET_KEYS` members
only. Live-verified: Offset/Scale sliders now move/scale the preview
hand correctly; a curl slider was confirmed to update BOTH the live
field (existing behavior, unbroken) AND the preview hand (new
behavior) at once. See CHANGELOG.txt's matching 2026-09-20 (7th follow-
up round) entry for full detail.

**SHIPPED 2026-09-20 (later same day, 6th follow-up round): computed
the correct Pose Offset X/Y/Z for "COUNTDOWN (VERT) - LENS COVER"
directly, ending the trial-and-error loop from the prior round's
investigation.** Used the camera's own right/up/toward-camera basis
vectors (same math `applyPoseOffsetToPosition()` uses, solved in
reverse) to place the hand exactly on the active camera's own view
axis, at a distance chosen by reading actual rendered pixel coverage
(~59% of frame) rather than guessing. New values `poseOffsetX: 2.22,
poseOffsetY: 32.56, poseOffsetZ: 0.85` (previously the user's own hand-
tuned `-0.5/-18.5/24.6`), written into all 3 device blocks. **Along the
way, ruled out a false alarm**: an early pass suspected the wrist-crop
feature (shipped earlier today) was clipping the whole mesh at
`hideWrist: 100` -- direct pixel-data verification (not screenshots,
which proved unreliable for catching a manual render at the right
moment this round) showed no such bug; recorded so it isn't
re-investigated later. See CHANGELOG.txt's matching 2026-09-20 (6th
follow-up round) entry for the full method and verification detail.

**SHIPPED 2026-09-20 (later same day, 5th follow-up round, verification
gap disclosed): a saved pose's own Whole Hand Rotation (modelRotX/Y/Z)
now applies in the Loading Preview (direct request: "when i import
poses, i want the Whole Hand Rotation data to be imported as well...
Pose specific rotation and Loading Preview rotation should add ontop of
each other").** This field was already captured/imported correctly
(part of `POSE_PRESET_KEYS`) -- the gap was that `applyLoadingPreviewPose()`
explicitly discarded it, a side effect of the 2026-09-19 fix that
retired the OLD `loadingPreviewRotationX/Y/Z` SLIDER (repurposed to
drive the orbit camera) going further than that fix actually needed to.
Ported the identical, already-proven `alignQuat*Euler(modelRot)` pattern
Pose Preview's own `previewPosePreset()` already uses. **Could not get a
clean live page load this round** -- this sandbox's own network-
truncation issue hit an extreme, sustained run (18+ consecutive resets
across 4 server processes/ports), well beyond anything previously seen
in this project. Confidence rests on `node --check` passing and this
being a structural port of an already-shipping pattern, not new math --
**worth a live confirm on the user's own next real page load.** See
CHANGELOG.txt's matching 2026-09-20 (5th follow-up round) entry for full
detail.

**SHIPPED 2026-09-20 (later same day, 4th follow-up round): fixed the
dev panel losing clicks to the Loading Preview canvas whenever Camera
Edit Mode was on (direct report: "i cant unclick the checkbox. I want
the dev panel to be fully functional even in that mode").** Root cause:
`#loadingPreviewCanvas` (z-index 100000, set for its own valid "always
visible" reason) becomes `pointer-events:auto` while Camera Edit Mode is
active (so its own OrbitControls can receive drag input); since that
z-index was HIGHER than the dev panel's own (9999), a click anywhere the
fully-draggable/resizable panel visually overlapped the canvas (which
can grow to 400px) hit the canvas instead of the panel control
underneath it. Fixed by raising `.dp-panel`'s own z-index to 200000 --
the panel must always win over any other feature's overlay, on the
general principle the user stated directly, not just for this one
checkbox. Live-verified via `document.elementFromPoint()` plus a real
coordinate-based click sequence (not `.click()`, which would falsely
pass this exact bug): forced the canvas to cover the checkbox's own
screen point, confirmed the checkbox -- not the canvas -- is now the hit
target, and a real click there correctly toggled it off. Regression-
checked the canvas still receives clicks outside the panel's own bounds.
See CHANGELOG.txt's matching 2026-09-20 (4th follow-up round) entry for
full detail.

**SHIPPED 2026-09-20 (later same day, 3rd follow-up round): ported the
one genuinely new change from `.claude/TEMPLATE_DEV_PANEL.html` since
the last documented port (2026-09-19).** "+ Add Group" with an active
selection now nests the new group inside the selection's own deepest
common containing group (e.g. 2 settings both already nested in "PANEL
UI") instead of always creating a new top-level group and pulling them
out of their original context. Ported `devSelectionAncestorGroupChain()`/
`findDevSelectionCommonAncestorGroup()`, adapted to this project's own
`.dp-group`/`.dp-group-body` class names (this project's devPanel.js is
a genuinely different implementation from the template, not a byte-for-
byte copy). The no-selection case is untouched (still this project's own
pre-existing bottom-of-list placement). Live-verified both the nested
and no-selection cases. See CHANGELOG.txt's matching 2026-09-20 (3rd
follow-up round) entry for full detail.

**SHIPPED 2026-09-20 (later same day, 2nd follow-up round): 2 more
Loading Preview gaps fixed -- Hold entries in an imported tween were
silently dropped, and wrist cropping was never applied at all.** (1)
`updateLoadingPreviewAnimation()` used the older, non-Hold-aware
`resolveTweenSequencePoses()`/`lerpTweenSequence()` pathway, which
silently drops any `{type:'hold', percent}` entry (assumes every entry
is a pose-name string); rewired onto the same Hold-aware weighted-
segment pathway chp/rchp already use, adding a new `lerpLoopSegments()`
for the smooth cyclic Loop-transition case (`lerpTweenSegments()` alone
only covers one forward pass). (2) This preview never had ANY wrist-
crop clip-plane wiring -- confirmed it just reused the shared
`toonMaterial`, whose `clippingPlanes` is permanently empty, so the arm
was always shown in full regardless of any pose's own `hideWrist` value
or the global default. Gave it its own cloned material + Plane (same
pattern the main field's `rebuildField()` already uses per hand), driven
by the CURRENTLY PLAYING pose's own `hideWrist` (not the reactive/global
system, which has no cursor to react to here and per direct request
should never apply to this preview). Live-verified: Hold segments hold
constant for exactly their own weighted share of progress (both pose
values and `hideWrist`, which `lerpPoseValues()` now also interpolates
as a convenience extra field); cyclic wrap-around matches expected
values at every sampled point; wrist-clip plane scales exactly linearly
with `hideWrist` (0.78 ratio, exact). See CHANGELOG.txt's matching
2026-09-20 (2nd follow-up round) entry for full verification detail,
including an unusually severe run of this sandbox's own known network-
truncation issue that needed several retries before a clean load.

**SHIPPED 2026-09-20 (later same day, follow-up round): Pose Offset X/Y/Z
is now camera-relative, not world-space (direct follow-up: "the offset
should be in relation to the active camera").** HANDO applies it as a
flat world-space translate, which only reads as "toward the camera"
there because HANDO's own camera happens to look straight down world Z
-- this project's Loading Preview/Pose Preview cameras are positioned
via auto-frame/orbit math, so a raw world-Z offset from HANDO didn't
translate into "close to the camera" here (confirmed as the real cause
of "COUNTDOWN (VERT) - LENS COVER"'s last pose -- which pulls the hand
right up to HANDO's own camera -- showing no such effect after the
earlier same-day fix that made the offset apply at all). New shared
`applyPoseOffsetToPosition()` resolves X/Y/Z against the active camera's
own right/up/toward-camera basis (same right/up convention the existing
Click Function Offset feature already uses); wired into all 3 consumers
(main field, Loading Preview, Pose Preview), each with its own camera.
The main field's own camera never rotates, so this is behavior-
preserving there -- only the 2 orbit-camera previews get a visible
change. Live-verified: distance from the Loading Preview camera to the
hand dropped from ~61.2 to ~10.2 after applying the user's own exact
pose data, confirming the hand is now genuinely pulled close to the
camera. See CHANGELOG.txt's matching 2026-09-20 (later same day,
follow-up round) entry for full detail, including a regression caught
and fixed before shipping (an early refactor draft would have silently
skipped the main field's own scale update on one rare startup frame).

**SHIPPED 2026-09-20 (later same day): Pose Offset X/Y/Z + Pose Scale
now actually visible in the Loading Preview and Pose Preview (direct
report, following up on the same day's earlier main-field integration).**
Both `applyLoadingPreviewPose()` and `previewPosePreset()` already read
`poseOffsetX/Y/Z`/`poseScale` correctly (via `POSE_PRESET_KEYS`) but
never applied them to anything -- these 2 standalone single-hand
previews have no field-grid `basePosition`/`computeBaseScale()` to
offset from like the main field does, so the fix applies directly
against each preview's own fixed `(0,0,0)`/scale-1 base. Also confirmed
(code reading, not a fix -- nothing was broken here) that both pose-
import paths already preserve these fields correctly on import via raw
passthrough with no field whitelist; the gap was purely on the apply
side of the 2 previews. Live-verified via `window.__debug.applyLoadingPreviewPose()`
with the user's own exact pasted pose data: exact position/scale match,
a scaled variant applied correctly, and a pose missing these fields
resets cleanly with no compounding. Added `loadingPreviewHand`/
`applyLoadingPreviewPose` to `window.__debug` (matching the existing
debug-surface pattern) -- kept permanently, not just for this test. See
CHANGELOG.txt's matching 2026-09-20 (later same day) entry for full
verification detail, including why a clean visual screenshot wasn't
pursued (the numeric checks are stronger evidence for a transform-value
fix like this one).

**SHIPPED 2026-09-20: custom click function groups now nest inside their
parent; Type dropdown unified back to one entry point.** Direct report:
new functions rendered as a top-level sibling right after "Custom Click
Functions" instead of nested inside it, and the Type dropdown (via
"+ Add Click Function") only showed 3 of 5 options -- Click+Hold/Right
Click+Hold required a 2nd button ("+ Add Click+Hold Function") added
2026-09-19. Fixed the nesting by inserting into the anchor's own
`.dp-group-body`; caught and guarded a real ghost-duplicate risk this
created (devPanel.js's generic `applyOrder()` runs BEFORE this file's
own restore hook and would otherwise create an empty placeholder for a
not-yet-rebuilt custom function group on reload) by having
`restoreCustomClickFunctions()` clear stale nested groups before
rebuilding. For the Type dropdown: confirmed live both buttons already
worked correctly (user just hadn't noticed the 2nd one); asked via
AskUserQuestion whether to just make it discoverable or merge into one
unified dropdown with a live control-battery swap -- user chose the
merge. `kindForCustomFunctionType()` now derives which control battery
(pose vs. hold) a Type needs; `handleCustomFunctionTypeChange()`
rebuilds a function's group live when its Type crosses that boundary,
reusing the same cleanup path a real deletion already uses. Live-
verified both directions of the kind-swap (Click+Hold rebuild showed
LoopMode, 45 rows; back to Click removed it, 34 rows; exactly one
nested group throughout, no duplicates). The ghost-prevention code
itself couldn't be verified through a real Save/reload cycle locally
(this project's Save needs the Vercel-hosted API, unavailable against
the local static server) -- verified by direct code review instead.
Also discovered mid-task: a concurrent session had already fixed a
different, earlier-reported bug (deleted click function groups still
triggering) in commit `075e377`. See CHANGELOG.txt's matching
2026-09-20 entry for the full account.

**SHIPPED 2026-09-20: fixed bezier curve handles being undiscoverable
(direct bug report).** The Alt+drag (Out Handle) / Shift+drag (In
Handle) mechanism in `buildGenericCurveWidget()` — shared by every Start
Time/Speed/Retransition/Tween-Stop-Delay curve across the whole Click
Hold-Pose/Click Pose family — was never broken (confirmed live via a
synthetic Alt+drag PointerEvent that correctly created and persisted a
real `h1` handle); it was just never documented anywhere a user could
see, only in a source comment. Added a 2nd caption line, once inside the
shared widget function, spelling out the gesture. Purely additive — no
interaction/math changed, every existing saved curve renders identically
to before. See CHANGELOG.txt's matching 2026-09-20 entry.

**SHIPPED 2026-09-20: fixed gated-subgroup checkbox duplication (direct
bug report) + added per-group Undock/Dock (ported from the shared
`.claude/TEMPLATE_DEV_PANEL.html`).** The Offset/Rotation/Animation Speed
Curve/etc. group headers (built by `wrapGatedSubgroup()`, which moves the
whole "Enabled" row bodily into the header) showed 3 checkboxes instead
of 1 -- the row's own Show-in-Mobile/Landscape + Independent-from-Desktop
pair duplicated the group's own cascade checkboxes, which already cover
every descendant. Fixed by stripping the row's own device checkboxes/
drag handle on wrap and inserting it right after the title text. New "↗"
button per group pops its content into its own floating, draggable,
8-direction-resizable panel (reusing this project's existing generic
`initPanelDrag`/`initResizeHandles`, not a from-scratch reimplementation
like the template's own); "⇱" docks it back to its exact original DOM
position (same parent/nextSibling). Session-only, no persistence.
`dockAllUndockedGroups()` runs before Save/Copy/Named-State/Undo so an
undocked group's settings are never silently dropped. Header icon order,
left to right after title: on/off checkbox -> Mobile/Landscape device
checkboxes -> undock button -> lock icon (always pinned far right via
its own pre-existing `margin-left:auto`; the indep-device checkbox's own
auto-margin is overridden specifically in this header context so the 2
no longer compete for the row's free space). Live-verified: checkbox
count/order via `getBoundingClientRect`, undock/dock DOM restoration,
resize (8 handles, SE tested: 285x162 -> 294x203), drag (vertical delta
exact; horizontal correctly clamped near this test environment's narrow
viewport), and Copy Settings force-docking an undocked group before
capture. `node --check` clean, no console errors beyond expected local
`/api/save-settings` 404s. See CHANGELOG.txt's matching 2026-09-20 entry
for the full account.

**SHIPPED 2026-09-20: fixed deleted static Click Function groups still
firing after deletion (direct bug report).** The 10 hardcoded Click
Function triggers (Click Hold-Pose, Right-Click Hold-Pose, Click/Double/
Triple/Quadruple-Click Pose, Right Click, Double/Triple/Quadruple-Click
Hold) aren't Custom Click Functions, so deleting one of their dev-panel
groups only removed its UI — `cfg`'s own `<p>Enabled` flag and any
in-flight per-hand trigger state were left untouched, so a "deleted"
trigger kept firing the last-configured pose. New
`disableDeletedStaticClickTrigger()` (main.js), wired into the existing
`onGroupDeleted` hook alongside the pre-existing Custom-Click-Function
cleanup, sets the deleted group's `<p>Enabled` flag false and clears any
in-flight state — same functional effect as unchecking that row, applied
programmatically since the row is now gone. **Scope note:** these 10
groups are hardcoded DEV_GROUPS entries (unlike real Custom Click
Functions), so the deleted group's UI still reappears on the next page
reload — this stops the trigger from firing for the rest of the CURRENT
session, matching the literal reported symptom, not a permanent removal.
**Live-verified** via `window.__debug`: deleted the real "Click Pose"
group through the panel's own Delete flow — `cfg.clickEnabled` flipped
true→false, a sibling group's `chpEnabled` stayed true (correct scoping),
`hand._cp['click']` cleared on every hand, and a real click on the canvas
afterward triggered the pose on 0 of 255 hands. See CHANGELOG.txt's
matching 2026-09-20 entry for the full investigation trail.

**SHIPPED 2026-09-20: ported HANDO's new Pose Offset X/Y/Z + Pose Scale
sliders (direct follow-up request).** HANDO's own version is a single
GLOBAL modelRoot transform (it only has one hand); generalized here to
genuinely PER-HAND instead, the same way `modelRotX/Y/Z` already was --
applied inside `applyPoseValuesToHand()` during an active pose
transition only, via a new `hand.basePosition` (the field-grid position
with no pose offset baked in). Added to `POSE_PRESET_KEYS` + 4 matching
Pose-group sliders, so a HANDO-exported pose using these fields now
actually applies correctly here on import, not just without crashing.
**Deliberately scoped to active transitions, not idle hands** (a global
offset/scale on every idle hand at once would shift/resize the whole
field) and not yet wired into Pose Preview's own WYSIWYG view. Verified
live: exact offset/scale match, no compounding across repeated calls, a
pose missing these fields entirely falls back to 0/1 cleanly. See
CHANGELOG.txt's matching 2026-09-20 entry for full verification detail.

**SHIPPED 2026-09-20: fixed the real root cause of the Loading Preview
camera not matching HANDO — a missing `camera.up` rotation, affecting
EVERY saved camera preset, not just HANDO imports.** `applyLoadingPreviewCameraPreset()`/
`applyLoadingPreviewCameraAutoFrame()`/`applyLoadingPreviewRoll()` all
called `camera.lookAt()` without ever rotating `camera.up` into this
preview's own `alignQuat`-rotated frame — it stayed at plain world-up,
~90.8 deg away from the correct aligned up (measured live), matching
almost exactly the ~90 deg the user had to dial back in by hand on
every axis. Fixed in all 3 functions; verified live via the real
"dfdsf" camera (camera.up now matches the independently-computed
aligned vector, and a screenshot shows a properly upright, recognizable
fist instead of a twisted shape). Investigated whether Lighting needs
the same fix — it doesn't, and confirmed why: a light has no "roll"
degree of freedom the way a camera does, and its own HANDO conversion
was already verified correct via round-trip math. Also this round:
removed the "Loading hands…" text (the Loading Preview hand is now the
sole loading indicator), and Sequence Mode "Count" now derives each
lap's speed from `loadingMinTimeMs / count` instead of a manual Speed
slider (which is now hidden in Count mode, since it would otherwise do
nothing) — so Count N always finishes in exactly the configured Min
Loading Time regardless of N. **The Count-mode timing change wasn't
live-verified this round** — this sandbox's own network was unusually
degraded (confirmed independently of the browser tool), so this one
rests on direct code reading + a clean syntax check, not a live test.
See CHANGELOG.txt's matching 2026-09-20 entry for the full account.

**SHIPPED 2026-09-20: root-caused and fixed the desktop-vs-mobile pose-
transition slowdown (direct report).** Diagnosed via the app's own
existing `[frame-profile]` console logger with real user-supplied data
at 3 field sizes -- ruled out GPU/resolution (composer render cost
stayed flat and proportional to hand count) and pinned it on
`applyCurlToSkeleton()` calling `bone.updateMatrixWorld(true)` after
EVERY individual rotation step per joint (up to ~5x) instead of once,
each call redundantly recomputing every bone further down that same
finger's chain. Consolidated to one call per joint -- verified via an
instrumented call-counter (30 real invocations per hand now, was up to
90+) and a direct bone-quaternion correctness check (a real saved pose
still renders correctly). No same-hardware before/after ms comparison
this round (would need reverting to re-measure) -- **user confirmed
qualitatively on their real desktop ("it does look smoother") --
no exact before/after numbers, but the real-world improvement this
fix set out to produce is confirmed, not just theorized.**

**SHIPPED 2026-09-20: real Hold support, ported from HANDO's own Tween
Sequence "+Hold" feature (direct request: "i want the hold to be
integrated"), for hold-based triggers' one-time forward-pass timeline
(chp/rchp/dcHold/tripleClickHold/quadClickHold + custom Click+Hold
functions).** A saved sequence's `tweenPoses` can now mix in
`{type:'hold', percent:N}` entries (same shape HANDO's own devPanel.js
produces, so an imported HANDO sequence with holds now behaves
correctly here too, not just imports without crashing). New "+Hold"
button next to "+Add" on the Tween Poses list; a hold row renders its
own percent slider instead of a pose dropdown. Playback ported HANDO's
own weighted-segment approach (`resolveTweenSegmentsWithAnchor()`/
`lerpTweenSegments()`, replacing the old flat-array/equal-N-1-segments
`chp.tweenPosesResolved`/`lerpTweenSequence()` pairing for this one
consumer) -- a hold's own percent is its weight relative to one normal
pose-to-pose transition, so it scales automatically with however long
the tween actually takes rather than a fixed duration. **Deliberately
scoped to hold-based triggers only** -- the fire-and-forget Click Pose
family's own Sequence/Loop/Oscillate/Count system (`cp.tweenPoses`,
`updateClickPoseForHand()`) was NOT extended to segments this round;
a saved sequence with holds will still play evenly-spaced there,
same fidelity gap as before, now narrowed rather than eliminated --
flagged, not silently left as a surprise. Loop Mode's own cyclic replay
(`trig.loopPoses`) also deliberately excludes holds, matching HANDO's
own "Loop/Oscillate cycle through the tween's own NAMED poses only"
design.

Verified live via `window.__debug`, after 2 rounds of test-harness
confusion (a concurrent session's own diagnostic script triggered a
real settings restore mid-test, and re-triggering a hold on the same
hand without a full page reload left stale phase/segment state from
the previous test) both correctly diagnosed as test-methodology
artifacts, not code bugs, via a from-scratch page reload each time:
a 2-real-pose-plus-one-200%-hold sequence produced the expected 3
segments with weights `[1, 2, 1]` (total weight 4), and driving the
timeline through 11 sample points showed the pose value transition
normally from 0-25% of progress, then hold PERFECTLY CONSTANT across
exactly the 25%-75% window (matching the hold's own 2-out-of-4 weight
share), then transition again from 75-100%. A no-hold 2-pose sequence
regression-checked to the original `[1, 1]` equal weights, unchanged.
No console errors.

**PARTIALLY FIXED 2026-09-19 (latest round): Loading Preview invisible
on Mobile — fixed one real, confirmed bug (missing pixel-ratio on the
preview's own renderer), but couldn't fully confirm it's the whole
story.** Direct report ("Loading Preview doesnt work for Mobile. It
works for Desktop, but on mobile i just see Loading Hands..."). Found
`loadingPreviewRenderer` never called `setPixelRatio()`, unlike the
main field's own renderer — on any HiDPI device (virtually every real
phone) the WebGL drawing buffer was rendering at half or a third the
resolution the CSS box displayed it at, enough to collapse a small
~160px preview's fine detail into a smudge. Fixed to match the main
renderer's own convention. Investigated further via direct pixel-buffer
reads (`gl.readPixels()`, bypassing CSS/screenshot layers this session's
own browser tool has repeatedly misreported before) on an emulated
mobile viewport — found the buffer consistently empty, but ALSO found
`requestAnimationFrame` genuinely not ticking on the same tab at the
same time (a live instance of this session's own already-documented
rAF-when-backgrounded sandbox quirk) — since the render loop that
would draw into that buffer runs off rAF, this makes the empty-buffer
finding untrustworthy as evidence of a real device bug. Camera framing
math and all relevant settings confirmed IDENTICAL between desktop and
mobile. **Told the user directly: re-check on an actual phone after
this fix — if still blank (not just blurry), this needs a real
device's console log or a different verification approach**, since
this sandbox couldn't produce a clean reproduction. See CHANGELOG.txt's
matching 2026-09-19 entry for the full account.

**RESOLVED 2026-09-19 (earlier same day, urgent round): real data-loss incident —
Loading Preview's 3 renamed subgroups (Camera/Lighting/Pose) and Pose's
own "Thumb" subgroup had been flattened into one generic "New Group",
TWICE, including once while this was actively being investigated.**
Root cause was deeper than the group-merge bug fixed earlier the same
day: renaming a group in this dev panel is PURELY COSMETIC — the
rename handler only ever writes a display override, never the group's
own internal identity key (set once, at creation). All 4 of these
groups were originally created via generic "+ Add Group" before this
project had any de-dup protection, so all 4 silently shared the exact
same internal key "New Group" — their custom names were really just 4
values fighting over one shared override string, which is why every
one of them displayed as whichever name was applied most recently. Data
was hand-repaired by re-deriving the exact 4-way settings split from
known key lists, with a hard assertion against the actual merged data
before writing anything (never a guess). **A live user Save happened
mid-investigation from a browser tab that hadn't reloaded past this
session's own fix commits — that stale tab re-corrupted the data a
2nd time before the first repair could even be confirmed**, caught by
re-fetching `origin/main` and finding new commits that weren't there
minutes earlier; repaired again and pushed. **The user needs to hard-
refresh (or close/reopen) any dev-panel browser tab that's been open
since before today's fixes, before touching Save again** — an already-
open tab is still running old code in memory regardless of what's
committed. Also removed a hardcoded yellow label color for per-device
settings, per direct request. See CHANGELOG.txt's matching 2026-09-19
entry for the full account, including the exact key lists used for the
repair.

**SHIPPED 2026-09-19 (earlier same day): ported 3 applicable changes from
`.claude/TEMPLATE_DEV_PANEL.html`'s own 2026-09-19 updates.** Direct
request ("look at the dev panel template and implement new changes").
(1) Sticky header — confirmed already unnecessary here (this project's
`.dp-header` is already a separate, non-scrolling flex sibling of
`.dp-body`, unlike the template's own header which lives inside the
scrollable area). (2) New 💾 Save button in the header itself, reachable
without scrolling back down through a long group list — calls the same
save path the bottom Save button does, with its own "Saved!"/"Save
failed" flash. (3) Interleaved group/row order, both for persistence
and the live drag gesture — directly extends this same day's earlier
duplicate-group restore fix (immediately below): `captureGroup()` now
records a single ordered `items` list instead of separate settings/
subgroups arrays, so a row placed above a subgroup round-trips in that
same order instead of "all rows first"; the drag-reorder engine
(`setupReorder()`) gained an optional sibling-selector so a dragged
group can be positioned relative to rows too, not just other groups.
**Deliberately left out:** the template's new Undock/Dock-group-as-
floating-panel feature — a genuinely new, larger-scoped feature not
tied to anything reported, kept out to stay focused this round.
Verified live: the header Save button's flash; `captureGroup()`'s own
interleaved capture, by building a real row→group→row sequence in a
test group and confirming the Copy Settings payload matched exactly.
See CHANGELOG.txt's matching 2026-09-19 entry for the full account,
including a real selector bug caught and fixed before it shipped.

**SHIPPED 2026-09-19 (earlier same day): fixed a genuine dev-panel bug —
grouped/nested/reordered settings could silently merge or leave a
confusing empty duplicate on reload.** Direct report ("i had grouped
and reordered and nested Loading Preview setting inputs. Now i cant see
them") plus a related follow-up ("Custom Click Functions 1, 2, 3 are
empty"). Root cause, 2 bugs in `devPanel.js`: (1) `addCustomGroup()`'s
own name-uniqueness check only looked at top-level groups, so a "New
Group" that's been dragged into a nested position drops out of the
check, letting a 2nd/3rd same-named group get created and nested
alongside it uncaught; (2) `applyOrder()` (Save/boot-time restore)
looked up a saved group's DOM element with a plain, unscoped
`querySelector` — always the first match — so restoring 2+ saved groups
sharing an identical key silently merged all of them into whichever one
was created first. Confirmed directly against the real production
settings file: 3 subgroups all literally named "New Group" nested under
"Loading Preview" (matching a user who organized it by topic — camera/
rotation/FOV/zoom in one, lighting in another, selectors/timing in a
third), and "Custom Function 1/2/3" each appearing twice at the top
level — once fully populated, once completely empty. Fixed by tracking
which DOM elements a restore pass has already claimed (a duplicate key
now gets its own new element instead of merging) and by scanning the
whole panel, any depth, for name collisions when creating a new group
(not just top-level siblings) — both together mean every saved group
round-trips as its own distinct group, and a future "+ Add Group" can't
reproduce this exact collision. **Verification note:** this sandbox's
settings-restore endpoint doesn't exist locally and hit an unusually
severe bout of this environment's own known network-truncation issue
this round (repeated failures across 3 fresh ports, even an 8-attempt
in-page retry loop timed out) — verified via direct code tracing
against the real duplicate-key data plus `node --check`, not a clean
live before/after restore. Worth a live confirm once this sandbox's
networking cooperates, or directly on production. See CHANGELOG.txt's
matching 2026-09-19 entry for the full account.

**SHIPPED 2026-09-19 (earlier same day): fixed 2 real Loading Preview bugs
— the preview hand could render for 0 visible ms on a real cold start,
and every lap used to visibly pass through the default pose.** (1) A
genuine race: `buildLoadingPreview()` and `tryStartField()` run
synchronously in the same GLTFLoader callback, so if the model/settings
took longer to arrive than `loadingMinTimeMs`, the loading screen could
get hidden on the exact same tick the preview canvas became visible —
the browser never painted the intermediate frame, so the preview was
technically shown for 0ms ("I only see the text, never the hand," direct
report). This CORRECTS an earlier diagnostic in this same session that
wrongly concluded it wasn't a bug (that test happened to avoid the race
entirely — see CHANGELOG.txt for the full account). Fixed by flooring
the wait at preview-ready-time + a fixed 400ms visible-time margin,
never affecting the common fast-load case. (2) `updateLoadingPreviewAnimation()`
used to prepend `poseDefaultValues` as every lap's own lead-in anchor
(`[poseDefaultValues, ...namedPoses]`) — every Loop/Oscillate/instant-
jump lap visibly touched default pose somewhere in the cycle regardless
of the selected sequence's own poses (direct follow-up report: "the
loading preview is still starting and ending with the default pose. I
dont want that"). Now plays exactly `namedPoses`, nothing prepended.
Verified live: item 1 via a temporary disclosed fetch-intercept +
MutationObserver diagnostic harness (confirmed a multi-second real
visible window, not an instant flash) plus direct calculation of the
fix's own race-scenario arithmetic; item 2 via 16 consecutive real
lap-boundary wraps with zero errors, confirming the cyclic segment math
stays correct with one fewer array element. See CHANGELOG.txt's matching
2026-09-19 entries for the full account of both.

**SHIPPED 2026-09-19: interactive Camera Edit Mode for the Loading
Preview (orbit/pan/zoom via real OrbitControls, orbiting around the
hand's own center, matching HANDO) + repurposed Rotation X/Y/Z/Offset
X/Y to reflect this camera + fixed a real, measured cropping bug
shared with Pose Preview.** Math confirmed the pre-existing auto-frame
distance (2.4x the hand's bounding-sphere radius) was ~40% too close
for the camera's own 35 deg FOV -- fixed to 3.6x, in both Loading
Preview and Pose Preview (identical formula, same bug). The 5 sliders
are now a live/session-only reflection of the orbit camera (two-way:
orbiting updates them, typing into them moves the camera) -- NOT what
persists; a rebuild always reverts to whatever
`loadingPreviewCameraSelector` points at, per direct clarification.
Reverting the hand-rotation fold-in these sliders used to drive also
root-caused the "camera is off, rotated at some angle" report: a
leftover non-zero rotation value had been rotating the hand out from
under the camera's own framing. Live-verified end-to-end (camera
position change, a fresh screenshot, and the slider's own real DOM
value all confirmed a genuine orbit-driven azimuth change; one
`window.__debug.cfg` JS-exec-staleness false alarm correctly
dismissed). See CHANGELOG.txt's matching 2026-09-19 entry for the full
account.

**Same feature area, SHIPPED 2026-09-19 (follow-up round): Loading
Preview Camera FOV/Zoom sliders, a real Save-corrupts-camera bug fixed,
and the Use buttons restored on both Loading Preview saved-camera/
lighting pickers (reversing the "removed the now-redundant Use button"
note further down this doc).** New `loadingPreviewCameraFov` (15-90 deg)
and `loadingPreviewCameraZoom` (distance-to-target) sliders give direct
manual control over cropping/framing instead of relying solely on the
auto-frame formula. Root-caused and fixed a genuine bug: clicking Save
right after orbiting could silently snap the camera's rotation back to a
stale value, because devPanel.js's own numeric text input only commits
on native `change` (blur), and `syncValue()`'s focus-guard means a
still-focused slider's input stops tracking live camera state — Save
shifting focus away fired that stale input's commit at the worst
possible moment. Fixed by blurring `document.activeElement` the instant
`OrbitControls` fires its own `'start'` event, so a stale focus can't
survive into a later Save. Restored the "Use" button on
`loadingPreviewSavedCameras`/`loadingPreviewSavedLighting` per direct
request (a reversal of an earlier, also-direct removal).

All 3 fixes live-verified this round: FOV/Zoom sliders confirmed driving
`loadingPreviewCamera.fov`/distance-to-target directly; the stale-focus
fix confirmed via a real repro (focused Rotation X's own text input,
typed an uncommitted stale value, then drove a real mouse-drag orbit on
the canvas with Camera Edit Mode + the live-preview toggle on) —
confirmed the stale input auto-blurred the instant the drag started and
the panel's own Save button left the post-drag rotation value unchanged;
both saved-camera/lighting list-pickers' action rows confirmed showing
Use again. Also investigated 2 further reports this round: (1) "Save
doesn't save collapsed/expanded group state" — confirmed, by
intercepting the Copy-Settings clipboard payload (same `getPanelOrder()`/
`captureGroup()` code path Save uses), that a manually-collapsed group
DOES come back with `collapsed:true` in the captured data; the restore
side (`applyOrder()`) was read directly in source and matches this
shape — genuine end-to-end (reload-after-Save) verification wasn't
possible in this sandbox since this project's Save write-through needs
`GITHUB_TOKEN`/`DEV_PANEL_SAVE_SECRET` on a real deployed server (no
localStorage fallback by this project's own design — confirmed no
matching keys exist after Save), so if broken in production the bug is
most likely in that server round trip, not the capture logic itself; (2)
"Show Hand Loading Animation, don't see it on startup" — **initially
misdiagnosed as NOT a code bug** (a diagnostic that widened
`loadingMinTimeMs` to test it happened to avoid the actual race
entirely); a direct follow-up report ("I still only see the words
Loading Hands. I dont see the loading hand") prompted a real
re-investigation that found and fixed a genuine race condition —
`buildLoadingPreview()` and `tryStartField()` run synchronously,
back-to-back, in the same GLTFLoader callback, so if the model/settings
took longer to arrive than `loadingMinTimeMs`, the loading screen could
get hidden on the exact same tick the preview canvas became visible,
before the browser ever painted a frame of it. Fixed by flooring the
wait at when the preview actually became ready plus a fixed 400ms
visible-time margin, never reducing the existing wait in the common
fast-load case. See CHANGELOG.txt's matching 2026-09-19 entries (both
the original misdiagnosis and its correction) for the full account.

**SHIPPED 2026-09-19: the remaining 5 items of the Custom Click Functions
A-L gap report ("do 1,2,3,4 and 8") -- Scroll/Multi-Point Types, a click-
count selector, duplicate-setting validation, automatic hold-timing
conflict resolution, and bezier curve handles for the shared curve-graph
widget.** All 5 code-complete and live-verified the same round via
`window.__debug` + dispatched wheel/touch/pointer events. Scroll (desktop,
fire-and-forget only) and Multi-Point (mobile, both fire-and-forget and
hold) are now real Type options with their own new detection (a debounced
`wheel` listener; a live simultaneous-touch-count tracker gated by a new
per-function Touch Point Count setting). A "Triggers On (Nth Click/Press-
And-Hold)" selector lets a custom Click/Click+Hold function pick which
press in this app's existing multi-click/hold chains fires it -- Right
Click/Right Click+Hold/Scroll/Multi-Point still always fire on their own
single press/tap/tick (no chain exists for those). New functions now auto-
spread across free Click Count slots instead of colliding on "1st" by
default; enabled functions sharing the same Type+family+selector get a
visible warning border + tooltip (non-blocking).

**Bezier curve handles** extend the shared curve-graph widget
(`buildGenericCurveWidget()`, used by Start Time Curve/Speed Curve/Tween
Stop curves/etc. -- NOT the separate, deliberately-independent Arm
Length/Wrist Splay curve widgets) with an optional per-point manual
tangent: Alt-drag a point creates/drags its outgoing handle, Shift-drag
its incoming handle, dragging either back near the point removes it.
Purely additive to the existing Catmull-Rom spline -- a segment with no
handles renders exactly as it always did, so no existing saved curve's
shape changed.

**2 real bugs found and fixed via live verification before this was
called done** (neither ever reported by the user): the shared Master
On/Off visibility handler was unconditionally re-showing Type-gated
rows (Touch Point Count/Click Count) on re-enable, regardless of the
function's actual Type; the auto-resolve helper checked `Enabled` when
deciding which Click Count slots were taken, but new functions start
disabled by default, so it never actually prevented the collision it
was built for. See CHANGELOG.txt's matching 2026-09-19 entry for the
full account, including the exact verification steps for each item.

**SHIPPED 2026-09-19: fixed 4 real bugs in the Loading Preview's new
Camera/Lighting local-list architecture (previous entry).** Both
selector dropdowns had NO `onChange` -- picking a different camera/
lighting item updated `cfg` but never actually re-applied it to the
already-built preview, plausibly explaining most of the "wrong angle"/
"180 flip" confusion reported right after. Fixed, plus: both new list-
pickers now refresh their paired dropdown's own options after Save/
Import/Delete/Rename (same fix `savedPoses` already has); removed the
now-redundant "Use" button from both (new `ctrl.hideUseButton` devPanel.js
flag) — **reversed by later direct request; see the top "Currently
working on" entry above — both list-pickers show Use again.** Also
found a real, concrete DATA issue on HANDO's own side (not
fixable here): HANDO's "Left" and "Right" saved cameras have IDENTICAL
coordinates in its own settings file. The reported "loading preview
doesn't start from default pose" was investigated but not independently
confirmed live (persistent environment truncation this round) -- the
math checks out (default pose IS poses[0], a fresh lap does start near
t=0), and the current production tween's own 11-segment cycle means the
default pose is only ~9% of one loop, likely explaining the perception
without any code being wrong. See CHANGELOG.txt's matching 2026-09-19
entry for the full account.

**SHIPPED 2026-09-19: HANDO camera/lighting import pipeline for the
Loading Preview + its own local saved-camera/lighting lists.** Found
the REAL reason "Left" (a HANDO-imported camera) made the Loading
Preview hand disappear: HANDY DANDIES rotates every hand clone by
`alignQuat` (a per-model bind-pose alignment HANDO has no equivalent
of), so HANDO's own camera/lighting coordinates are in a different
frame. Validated the fix mathematically (a standalone, never-committed
Node script measuring this GLB's own bind pose independently) before
building any UI, then built `convertHandoCameraPreset()`/
`convertHandoLightingPreset()`, a new small `ctrl.importTransform`
hook in devPanel.js's existing clipboard-import flow, and 2 new local
list-pickers (`loadingPreviewSavedCameras`,
`loadingPreviewSavedLighting`) separate from the main field's own
(which stay untouched -- a different, field-radius-scale context
HANDO has no equivalent of). Live-verified end-to-end: applying the
converted "Left" camera produced a clearly recognizable, well-framed
hand; converted default HANDO lighting produced clean, correctly-
directed shading. See CHANGELOG.txt's matching 2026-09-19 entry for
the full derivation and verification trail.

**SHIPPED 2026-09-19: 3 rotation sliders (X/Y/Z, Deg) for the Loading
Preview + a "Hide Hands" checkbox in Field Layout.** Rotation folds
directly into `loadingPreviewBaseQuat` (same pattern Pose Preview's own
Whole Hand Rotation already uses) so it survives every frame's pose
reapplication and stays in sync with finger-pose math. Hide Hands
toggles each hand's whole wrapper Group, wired into both the checkbox's
own onChange and `rebuildField()`. Live-verified with the field hidden
first (to avoid a repeat of the earlier false-positive mistake below) --
the preview's own silhouette visibly changed shape for both X=90 and
Y=90. See CHANGELOG.txt's matching 2026-09-19 entry.

**SHIPPED 2026-09-17: fixed the loading hand preview not being visible
in either mode (real root cause, superseding the entry below).** The
previous entry's z-index/race fixes and "confirmed via screenshot"
claim were incomplete/likely mistaken -- direct user follow-up
("I dont see the loading hand" in both the real-startup screen and the
live-toggle checkbox) led to checking the real, git-tracked settings
log directly: `loadingPreviewSize` was persisted at `2000` (5x past
its own coded max of 400, default 160) across all 3 device scopes,
almost certainly typed in via the dev panel's own auto-expanding-range
feature (§12h) at some earlier point. Since both modes share the same
`resizeLoadingPreview()` call, one bad data value explains both
reports at once. Fixed by resetting `loadingPreviewSize` to `160` in
`data/processed/dev-panel-settings.json` -- a data correction, not a
code change; deliberately did not add a code-level clamp, since §12h's
type-any-value behavior is a deliberate design choice. See
CHANGELOG.txt's matching 2026-09-17 correction entry for the full
account, including an honest re-read of why the prior screenshot
verification was likely a false positive.

**SHIPPED 2026-09-17 (prior entry, fixes believed still valid on their
own merits): fixed "Show Loading Preview (Live)" checkbox reported as
not working.** 2 real fixes: (1) checking the box before the model
finished loading silently stranded it forever (nothing re-checked its
state once the model became ready except the much-later
`tryStartField()`) -- fixed by re-checking it the instant
`modelMeasurementsReady` flips true; (2) `#loadingPreviewCanvas` had
no explicit `z-index` -- added `z-index: 100000` per the direct
request ("it should just show ontop of everything in browser"). Also
found and fixed a real gap in this project's OWN cache-busting
discipline: `style.css` had never had its own `?v=` bumped despite 2
real content changes this session -- now at `?v=13`. See
CHANGELOG.txt's matching 2026-09-17 entry for the full account.

**SHIPPED 2026-09-17: on-demand live Loading Preview toggle + X/Y
position offset sliders, on top of the pre-existing `loadingPreviewEnabled`
(shown only during the real page-load screen).** Scoped via an
AskUserQuestion exchange -- user chose the bigger option: a toggle that
also works AFTER the real hand field has already started rendering, not
just during the original load screen. Required a 2nd, fully independent
`requestAnimationFrame` loop (`startLoadingPreviewLiveLoop()`) since the
main `animate()` loop permanently stops driving the preview once the
real field starts, by original design -- toggling safely repeatable
(disposes the prior `WebGLRenderer` before rebuilding). New
`loadingPreviewOffsetX`/`Y` sliders position it via `translate(-50%,
-50%) translate(Xpx, Ypx)`; `#loadingPreviewCanvas` moved out from
inside `#loading` in `index.html` so its visibility no longer inherits
`#loading`'s own hidden-on-field-start state. Fully live-verified
(toggle on/off/on cycles, offset transform math checked against 2
different values, no console errors, and a regression check confirming
the original load-screen preview still works after the markup move).
See CHANGELOG.txt's matching 2026-09-17 entry for the full account.

**SHIPPED 2026-09-17: fixed Saved Camera presets silently no-op'ing on
"Use" when authored/imported with a shorter x/y/z/tx/ty/tz/fov field
naming instead of this app's own internal cameraX/targetX/cameraFov
names.** A new `normalizeCameraPresetItem()` helper (main.js) accepts
either naming at all 3 real read sites (the main "Use" button, "Set as
Default," and the Loading Preview's own camera override) without
mutating the original saved item. Lighting needed no equivalent fix --
its own preset field names already matched. Verified via an isolated
`node -e` check against the user's own exact pasted JSON (not a full
live app load -- blocked again by the environment issue below). See
CHANGELOG.txt's matching entry for the full account.

**SHIPPED 2026-09-17: ported the dev-panel template's Add Group/fold-
select/header-icon-buttons/search, PLUS Delete Group/Setting + Undo,
into this project's own devPanel.js copy.** Header now has 6 icon
buttons total (Text Edit Mode, Add Group, Collapse All, Delete Group/
Setting, Undo, Collapse); Delete refuses only the "Dev Panel" built-in
group (walking the full ancestor chain); Undo is a real infinite,
session-scoped stack (value snapshots + a separate delete-restore entry
kind), cleared on Save/Sync, with the template's own documented self-
reference-bug guard ported verbatim. All verified live with real
`pointerdown`+`click` event sequences (not `.click()`, which would hide
that exact bug). See CHANGELOG.txt's matching 2026-09-17 entries for the
full account, including which 2 of the original 4 template changes
turned out architecturally inapplicable here.

**SHIPPED 2026-09-17: the "Independent from Desktop" per-control mobile/
landscape checkbox system (§12f-1), redesigned (not ported 1:1) for
this project's one-row-per-control architecture -- fully live-verified
(one real bug found and fixed along the way: `resetSettings()` never
painted the new checkbox chrome for a brand-new visitor with nothing
saved yet), then applied to all 11 existing "Click Function" trigger
groups (Click Hold-Pose, Right-Click Hold-Pose, Double Click Hold,
Triple-Click Hold, Quadruple-Click Hold, Click Pose, Double-Click Pose,
Triple-Click Pose, Quadruple-Click Pose, Right Click, Tween) with zero
change to any of their currently-saved values.** The engine itself grew
a real safety property in the process: `isDevRowIndependent()` now
defaults an unset control to its own `perDevice` flag rather than a
blanket "mirrors Desktop" -- so retrofitting this checkbox system onto
an ALREADY `perDevice: true` control (none of these 11 groups happen to
have one today, confirmed by direct reading, but a future one might)
can never silently start overwriting its already-independent Mobile/
Landscape values. Applied via one shared `withDynamicDevice()` helper
in `main.js`, not 60 individual edits. See CHANGELOG.txt's 2 matching
2026-09-17 entries for the full account, including a disclosed gap:
live verification against the real, now-larger `main.js` was blocked
this round by the same environment truncation issue documented in the
prior entry (confirmed via `curl` to be that issue again, not a
regression) -- static/unit-level verification (`node --check`, an
isolated `node -e` test of the exclusion logic, direct reading
confirming no `perDevice: true` in scope) is what backs this entry's
confidence instead.

**IN PROGRESS, large multi-slice undertaking: a full rebuild of the
Click Function settings system** (direct request, spec A-L, since grown
further mid-implementation). **Phase 1 (per-trigger settings schema,
all 10 triggers) is DONE**: Mode 'Tween'->'Sequence' rename + label
unification (with a live-data migration), Offset/Rotation (camera-
relative, ramping, composes additively via `applyOffsetRotationToHand()`),
Animation Speed Curve/Start Time Curve/Retransition on-off gates
(Single Pose mode), and Sequence Mode (Count/Loop/Oscillate) for the 5
fire-and-forget triggers (e.g. "run 3 times, then stop"). **Phase 2
(Sequence-mode release behavior, hold-based triggers only) is also
DONE**: On Release Mode (Stop/Complete Sequence -- a released hold can
now finish its current tween pass/lap instead of aborting immediately)
+ Trigger All Hands (forces every hand to release simultaneously,
bypassing the normal per-hand stagger). The spec's own "Tween Stop
Start Time Curve/Delay" -- ONCE wrongly deferred as "likely duplicates
Tween Retransition Start Time Curve/Range" -- was corrected on
re-reading the verbatim spec (it's a genuinely distinct slowdown-to-a-
stop deceleration for Sequence mode's Stop path, not a stagger reuse)
and is now DONE, verified 2026-09-19 (see below and CHANGELOG.txt).

**The separately-requested Loading Preview upgrade is also DONE**:
Camera/Lighting selectors (own separate scene, its own camera/lights --
not the live main-scene ones) + the same Sequence Mode (Count/Loop/
Oscillate) system, defaulting to 'Loop' (unbounded) rather than 'Count'
to preserve the existing always-loop-forever behavior for current users.

All of the above verified live via `window.__debug` (this session's
browser-automation tool has a documented rAF-not-firing issue for this
project -- see CLAUDE.md's own Gotchas -- so verification bypasses the
render loop and drives the update functions directly, either with a
manufactured `now` for the per-hand trigger functions or real elapsed
wall-clock time for the Loading Preview's own `performance.now()`-based
one).

**Phase 4 (dynamic "Add Click Function" architecture) has now shipped 2
slices.** Users can create an unbounded number of custom click functions
at runtime, both fire-and-forget ("+ Add Click Function") AND hold-based
("+ Add Click+Hold Function", added in slice 2 -- reuses
`makeClickHoldPoseGroup()`, the same factory chp/rchp/etc. use). Each
custom function is tagged with a `family` ('desktop'/'mobile', read from
whichever dev-panel tab is active when the button is clicked) that
hides its group outside that family and narrows its own Type options
(desktop: Click/Right Click/Click+Hold/Right Click+Hold; mobile: Click/
Click+Hold -- no right-click on touch). Custom hold functions piggyback
on chp/rchp's own existing pointerdown/pointerup machinery, getting
per-hand stagger/Sequence mode/Loop Mode/Offset/Rotation/On Release Mode
for free. New custom functions insert right under the "Custom Click
Functions" anchor group (newest closest to it), not at the panel's
bottom.

**NEW this round: Offset/Rotation/Animation Speed Curve/Start Time
Curve/Retransition are now "mandatory gated subgroups"** across ALL 10
static triggers and every custom function -- each cluster is a real
nested collapsible group with its own On/Off checkbox living in the
GROUP'S OWN HEADER/LABEL (not a separate settings row); when off, the
group shows as empty. Required one small devPanel.js addition (a
click-guard so the relocated checkbox doesn't also toggle group
collapse) plus exporting `createGroupElement()` -- otherwise pure reuse
of already-proven wiring (the checkbox keeps its own `data-key`, so
Save/Reset/restore needed zero changes). Also fixed panel-wide: the 2nd
dynamicDevice checkbox ("Independent from Desktop") is now right-
aligned to the row/header's own right edge everywhere, not just
wherever its row's own control happened to end.

Found and fixed 3 real bugs across these 2 slices: `getOrInitHandCP()`/
`getOrInitHandCHP()` didn't backfill missing per-trigger state for an
already-touched hand when their trigger-key arrays grow at runtime
(would have crashed the next frame a new custom function fired for that
hand); Animation Speed Curve's own fields never got their interactive
curve-graph widget (now fixed for all 10 existing triggers too).

**CORRECTED 2026-09-19 -- Scroll/Multi-Point Types, click-count
selector, duplicate-setting validation, automatic hold-timing conflict
resolution, delete-function button, and the multi-sequence-plus-hold
chain builder are now ALL DONE** (see this doc's own newer entry above,
and CHANGELOG.txt's matching 2026-09-19 entries) -- left here as a
cautionary record of the original scoping decision rather than silently
rewritten, per this project's own convention. Nothing from the original
"deliberately scoped down" list remains scoped down.

**SHIPPED 2026-09-19: delete-function button (real cleanup, not just a
2nd delete UI) + the multi-sequence-plus-hold chain builder.** Deleting
a custom function via the dev panel's own existing Delete Group/Setting
icon now genuinely removes it from `customClickFunctionIds`/
`CLICK_POSE_KEYS`/`CLICK_HOLD_KEYS`/trigger-state (a new generic
`opts.onGroupDeleted` devPanel.js host hook, same pattern as the
existing `opts.onRestore`) -- verified live (emptied
`customClickFunctionIds`, no lingering per-hand state for the deleted
id). Chain builder adds a 3rd Mode value ("Chain," hold-based triggers
only) that concatenates multiple saved Tween Sequences into one longer
effective sequence, reusing every existing Sequence-mode mechanism
(Loop Mode, On Release Mode, Retransition) for free -- this was the
vaguest, least-specified item in the whole original spec, so it's a
disclosed default design choice, not a reproduction of specific
original wording. Verified live via real dropdown interaction (2 test
sequences concatenated into a 5-entry resolved pose list; visibility
toggling and a Sequence-mode regression check both confirmed clean).

**Still ahead**: reordering the 10 fixed groups' own settings to match
the original spec's B ordering -- BLOCKED, not merely unstarted. The
verbatim spec text was pasted earlier in this same conversation but
fell out of this session's available context after a context-summary
cutoff, and the exact field order was never recorded verbatim in this
project's own docs (only ever referenced as an open TODO). Needs the
user to re-paste the original spec's item B text before this can be
done faithfully rather than guessed at. See CHANGELOG.txt's matching
2026-09-19 entries for full slice-by-slice detail on everything else
that shipped this round.

**SHIPPED 2026-09-19: the 2 gaps the user asked to fix first out of the
full A-L gap report -- Master On/Off (hide all settings when off) and
Tween Stop Delay (slowdown-to-a-stop for Sequence mode's Stop path).**
Both verified live via `window.__debug` this same day: Master On/Off
correctly hides every other row/subgroup in the group (and restores
fine-grained Mode-based visibility on re-enable, not a blanket show-
all); Tween Stop Delay's virtual-elapsed accumulator visibly decays to
zero over the configured window (confirmed via 8 consecutive samples),
correctly landing in `'retransition'` when `RetransitionEnabled` is on
or `'idle'` (frozen in place) when it's off. This slice's own code was
actually written in the prior session, before a context-summary cutoff
-- this round was verification + documentation only, no further code
changes. See CHANGELOG.txt's matching 2026-09-19 entry for full detail,
including a disclosed test-harness limitation (visible interpolation
during the decay window wasn't independently exercised this run) and a
note on how this slice's own source changes ended up committed inside
a concurrent session's unrelated commit (`c13f371`) rather than their
own.

**SHIPPED 2026-09-17: dev-panel groups can now be individually locked
against reordering** (`.dp-group-lock-icon`, 🔒/🔓, in each group's title
bar) -- ported from Clicko's own dev panel, direct request. A locked
group's own settings can't be dragged/reordered within it (or moved into
another group), but the group itself can still be freely dragged/
reordered among other groups. Persisted through the existing
`captureGroup()`/`applyOrder()` pipeline (same as `collapsed` state) --
automatically covered by Copy/Save/Reset/Saved-Dev-Settings, no separate
wiring needed. **Now ported to HANDO too** (the other half of the
original request), including a same-day follow-up inverting the lock
icon's own opacity behavior (locked = full opacity by default, dims on
hover -- the exact inverse of unlocked) in both projects. See
CHANGELOG.txt's matching entries for full verification detail.

**SHIPPED 2026-09-17: quad-click-hold root cause fixed (a live-settings
value, not a code bug), plus new saveable Lighting presets.**
`quadClickHoldHoldConfirmMs` was `310ms`, below the documented `500ms`
invariant (`MOUSE_LOG_HELD_DRAG_MS`) every `CLICK_HOLD_KEYS` member's
own confirm delay must meet -- corrected to `500` (matching
tripleClickHold's own already-correct value) across all 3 device
blocks. Separately, a new `savedLighting` list-picker (Lighting group)
mirrors Camera's own `savedCameras` exactly -- Save/Use/Rename/Delete
for the 8 light sliders/colors, applied directly to the live scene.
Verified via direct capture->mutate->reapply round trip against both
`cfg` and the real THREE.js light objects. See CHANGELOG.txt's matching
entry for the full account, including why live event-dispatch testing
of the click-hold gesture itself was abandoned as unreliable in this
environment.

**Housekeeping flag, not yet acted on:** this doc has drifted well past
its own "live picture, not a log" rule (CLAUDE.md §4c) -- most of what
follows below is fully-resolved 2026-09-15/16 history that CHANGELOG.txt
already preserves permanently. Worth a dedicated pruning pass; not done
as a side effect of this entry since evaluating each item's continued
relevance is its own real task, not a 2-minute cleanup.

**SHIPPED 2026-09-16: Loading Preview -- a single animated hand cycles
through a Tween Sequence on the loading screen while the full field
builds behind it.** New "Loading Preview" dev-panel group:
`loadingPreviewEnabled` (checkbox), `loadingMinTimeMs` (min loading
time, ms), `loadingPreviewTweenSelector`, `loadingPreviewSpeedMs`,
`loadingPreviewSize`. A 3rd independent hand-preview instance (alongside
the main field and Pose Preview), built the instant the base model
finishes loading rather than waiting on the full field. Verified via
direct in-page inspection across multiple successful loads (scene/
camera/hand construction, error-free render loop, a pixel-grid sample
confirming a correctly-positioned silhouette, and a timing test
confirming the min-loading-time gate) after a clean visual screenshot
proved unobtainable due to unrelated test-environment friction (the dev
panel covering the narrow test viewport) -- see CHANGELOG.txt's matching
entry for the full verification account. **Worth a quick visual check on
the user's own next real page load.**

**Triple/quad-click -- multi-round thread, 2026-09-16, now converged on a
tunable setting instead of repeated hardcoded re-tuning.** 1st report
("registers as double-click first") -> `tripleClickEnabled`/
`quadClickEnabled` were off + 350ms window too tight -> flipped both to
`true`, widened to 450ms. 2nd report ("dont work even when turned on")
-> enabled but `tripleClickTweenSelector`/`quadClickTargetPose` were
both empty, a live-settings config gap (not a bug) -- left for the user
to pick, per their own creative choice. 3rd report ("quad click triggers
triple click first") -> 450ms still too tight for a genuine 4-click
attempt (3 gaps, each a chance to run long) -- converted the whole thing
from a hardcoded constant into a dev-panel slider,
`cfg.multiClickWindowMs` (Debug group, def 600ms), so further tuning
doesn't need another code change. **Awaiting the user's own confirmation**
that a real quad-click now fires correctly, and that they've picked a
target pose/tween for triple/quad-click if they want to see them
actually pose the hands.

**SHIPPED 2026-09-16: Cursor Tracking settings are now independently
adjustable per Desktop/Mobile/Landscape** (`perDevice: true` on all 6
controls) -- direct request. Reverses this project's own prior standing
design note (below, under "Dev-panel behavior") that Cursor Tracking was
deliberately shared since the mechanic has no touch equivalent; that
note is corrected in place in `CLAUDE.md`, not deleted, per this
project's own established convention. Live settings already held
identical values across all 3 device blocks, so this is a safe,
non-disruptive transition.

**Verification gap (applies to all 3 shipped items above, and to the
Responsive Wrist Splay stagger fix further below):** repeated live
full-app load attempts this whole round hit the same recurring local
test-server issue (`net::ERR_CONNECTION_RESET` on `main.js` specifically
when loaded as part of the full page) -- `node --check` passes and each
change was reviewed directly, but none of these 3 items have been
re-verified live this session. Recommend the user confirm all 3 on their
own device once this deploys.

**Desktop lag investigation, 2026-09-16 -- COMPLETE, root cause fixed,
verification PARTIAL (environmentally limited, disclosed).** ("why is
the app so laggy on desktop but very smooth on mobile" -> traced through
3 wrong/refuted hypotheses -- a settings-restore race real but not the
cause; a shader-compile cost real (49.8ms/240 hands) but trivial; the
user's own triple/quad-click-feature hypothesis checked and ruled out
(disabled on both devices) -- to the real, confirmed cause via the
user's own real frame-profiler console output: "Responsive Wrist Splay"
forcing a full per-hand repose (wrist + all 5 fingers) EVERY frame for
EVERY hand whenever its master toggle is on, ~25-42ms/frame at 240
hands, matching an already-documented 2026-09-15 measurement (not a new
regression).** Fixed with a new tunable stagger (`wristSplayReposeStagger`
dev-panel slider, def 4) that spreads each hand's own reactive-splay
repose across N frames (round-robin by field index) instead of doing
every hand's repose every single frame -- the "something in between"
option the user asked for over disabling the feature outright or a
from-scratch math optimization. A real TDZ crash introduced while
building this (a `let` declared too late in the file, below where
`animate()` already calls into it on its first synchronous invocation)
was caught via live testing and fixed by moving the declaration to the
top of the file. **Verification gap, disclosed honestly:** repeated live
full-app reloads hit this project's own previously-documented local
test-server flakiness (`net::ERR_CONNECTION_RESET` specifically on
`main.js` when loaded as part of the full page, never when fetched
standalone) across 3 different server processes/ports; one clean load
DID confirm the new setting seeds correctly and the field still builds,
and `node --check` + a standalone fetch confirm the file itself is
syntactically sound post-fix -- but the stagger's actual runtime
frame-cost reduction has NOT been directly re-measured live this
session. Recommend the user confirm the fix (and check the new
"Reactive Splay Update Stagger" slider works as expected) on their own
device once this deploys. See CHANGELOG.txt's matching entry for the
full account.

**SHIPPED 2026-09-16: Triple-Click / Triple-Click Hold / Quadruple-Click
/ Quadruple-Click Hold -- 4 new trigger groups, direct request.** Extends
both trigger families (fire-and-forget Click Pose, hold-based Click-
Hold-Pose) from 2-deep to 4-deep, reusing their existing generic
per-key architecture almost entirely for free. Real work was in the 2
gesture-detection layers: the click-count debounce (hardcoded 1-vs-2+ ->
a lookup table) and dcHold's own binary "was the last release clean"
flag (generalized into a running chain count so a 3rd/4th press can also
become a hold). **A real bug was caught and fixed BEFORE shipping, via
live testing, not a user report:** the chain-count rewrite's first
version treated a chain-triggered hold's own brief "starts immediately
on press" pulse as proof the chain was over, resetting it on every
intermediate click of a longer chain -- a click-click-HOLD sequence
meant to become tripleClickHold never committed. Fixed by decoupling
"does the chain continue" from "did a hold happen to pulse on this
press." Verified live: 1/2/3/4-click dispatch, dcHold regression,
tripleClickHold/quadClickHold both committing correctly, and a plain
3-click sequence firing only `tripleClick` with no stuck hold state. See
CHANGELOG.txt's matching entry for full detail.

**MAJOR devPanel.js bug fixed 2026-09-16: real (non-`?dev=1`) visitors
of the production site never received anything saved via the dev
panel's own Save/Sync button.** Direct user report ("`?dev=1` looks
fine, the bare URL shows old settings, incognito rules out cache").
`initDevPanel()` had a hard `if (!DEV_MODE) return cfg` immediately
after seeding `cfg` with pure code defaults -- the actual settings
restore (`resetSettings()`, fetching real saved/remote values) only ever
ran later, inside the DEV_MODE-only panel-building path this early
return skipped past entirely. Since DEV_MODE requires `?dev=1`/
`localhost`/`127.0.0.1`/`file:`, a normal production visitor has NEVER
seen anything tuned/saved via the dev panel, on this or any other
project sharing this engine. Fixed with a new `restoreValuesForEveryVisitor()`
call, unconditional, before the DEV_MODE check. Verified the restore
mechanism itself works correctly from its new call site (mocked a
delayed remote-settings fetch, confirmed `cfg`/`poseDefaultValues` both
update correctly, panel/field still render fine afterward) -- the actual
"does a non-dev visitor now get real settings" behavior still needs
confirming on the live production URL once this deploys, since
`localhost` is unconditionally DEV_MODE and can't exercise that branch.

**Middle/ring finger "outstretched for a split second" during
retransition -- ACTUALLY ROOT-CAUSED AND FIXED 2026-09-16 (the earlier
"re-exporting the Fist pose fixed it" report turned out to be
coincidental, not the real fix -- corrected here in place rather than
left as a stale record).** Real cause: `poseDefaultValues` (what every
retransition-to-default targets) was captured from `cfg` exactly ONCE,
synchronously, right after `initDevPanel()` returns -- but that
function's own remote-settings restore is ASYNCHRONOUS, so `cfg` still
held pure code defaults at that exact moment; the real saved values only
land moments later. Confirmed directly on production:
`poseDefaultValues.curlMiddle`/`curlRing` exactly matched their own code
defaults (-89/-95) while the REAL restored `cfg` values (92/98,
matching the user's actual Fist pose) were ~180-190 points apart -- a
genuine 2-frame jump between "retransition finishes at the wrong
default" and "idle repose snaps to the real one," invisible to the
original investigation's own single-retransition bone-tracing (which
never looked at the frame AFTER a retransition completes). Fixed with a
new `opts.onRestore` hook in devPanel.js's own `initDevPanel()`, firing
once real values actually land in `cfg`; verified live via a mocked
delayed remote-settings response. See CHANGELOG.txt's matching entry for
the full account, including why the original "Fist pose" theory was a
plausible-but-wrong read of a symptom that was actually about the
DEFAULT pose object, not any one saved pose's own data.

**Also investigated same day: "double click still not acting right,
something triggered before the double click or click hold sequence."**
Found and fixed one real data issue (the live `chpHoldConfirmMs`/
`rchpHoldConfirmMs` had drifted back to a stale 150ms, the same bug
class already fixed once before) but could NOT independently reproduce
a separate code-level cause beyond the `poseDefaultValues` fix above --
live-testing showed the current architecture already gates a hold's
visible commit behind both HoldConfirmMs AND a much longer distance-
based delay, so 150ms alone couldn't explain a visible flash. The
`poseDefaultValues` fix is the strongest evidence-backed candidate for
what's actually being seen (every double-click/click-hold ends in a
retransition-to-default, the exact phase that bug corrupted) -- **not
yet independently confirmed by the user for this specific symptom.**
If it persists after this deploy, a fresh screen recording of the exact
sequence is the fastest next step.

**SHIPPED 2026-09-16, 6 more direct-request items (interruption
continuity, Tween Retransition settings, grouped dropdowns, combined
Import button, 2 Pose Preview corrections) -- all verified live, see
CHANGELOG.txt's matching entry for full verification detail:**
- A hand interrupted mid-transition by a NEW trigger (any of chp/rchp/
  dcHold/click/dblclick/rc) no longer snaps to a stale default/trigger-
  time snapshot -- it continues its EXISTING transition, uninterrupted,
  until its own distance-based delay for the new trigger elapses, THEN
  smoothly continues from wherever it actually is. Rebuilt via a genuine
  2-stage deferred claim (arm the delay, commit later, reading the FROM
  value fresh at commit time from a new `hand._lastPoseValues`).
- Click-Hold-Pose's Tween mode now has its own dedicated Retransition
  Speed/Curve/Range (previously silently shared -- and hidden from view
  -- with Single Pose mode's own).
- Every Target-Pose/Tween-Sequence dropdown (and the Tween Poses multi-
  select) now renders `<optgroup>` sections matching whatever groups the
  underlying saved poses/sequences were organized into.
- A combined "Import" button (Tween group) imports both pose data AND
  tween sequence data from one clipboard paste in a single action --
  corrected same day to accept the REAL export key names
  (`poses`/`tweenSequences`, a HANDO-family format) after the user
  pasted their own actual payload; extra HANDO-only pose fields (wrist/
  shoulder/elbow/forearm rig fields this project doesn't have) import
  harmlessly as unread extras.
- The Pose Preview's own "Run" tween is no longer affected by Global
  Pause (that's field-only), and the preview now opens already showing
  the configured default pose instead of the raw GLB bind pose.

**SHIPPED 2026-09-16, 5 direct-request features (Pose Preview
floating panel + camera default, Tween Run/Edit + speed slider, global
Pause) -- all verified live, see CHANGELOG.txt's matching entry for full
verification detail:**
- Pose Preview is now an opt-in floating, resizable, movable panel
  (`posePreviewEnabled` checkbox, Pose group, default OFF) instead of an
  always-embedded dev-group.
- "Set Default Camera" button in that panel's own title bar.
- "Run" button on Saved Tween Sequences (plays the sequence on the Pose
  Preview model), paced by a new Tween Speed (Preview Run) slider.
- "Edit" button on Saved Tween Sequences (loads that sequence's poses
  back into the live Tween Poses list for editing/overwriting).
- Global "PAUSE" button (Debug group) -- freezes every pose/tween
  animation exactly where it is; resuming continues from there instead
  of jumping forward, via a virtual-clock mechanism (`nowVirtual()`).

**SHIPPED 2026-09-15: "Clear" button added to the Mouse Tracking Log
widget** itself, next to Copy/Save.

**AWAITING A DECISION: why the dev panel shows Landscape instead of
Desktop.** Answered, not fixed -- `devPanel.js`'s `realDeviceClass()`
classifies as Desktop only when BOTH viewport dimensions are >=768px;
below that it's Landscape (wider than tall) or Mobile, with NO touch-
capability check. A real desktop window shorter than 768px (confirmed:
the user's own recent log showed 1536x730) gets misread as a landscape
touchscreen device. The real fix (checking touch capability) touches
`devPanel.js`, the shared cross-project engine this project's own
CLAUDE.md says not to fork -- surfaced for the user's decision rather
than changed unilaterally, since it affects every project sharing this
engine.

**New feature: Tween + Double Click Hold Tween -- built 2026-09-15,
verified live on a local dev server, awaiting the user's confirmation on
production.** Modeled on HANDO's own "Tween / Export" dev-panel group,
deliberately narrower ("We dont need that. we just need poses" -- no
camera/lighting/toon capture, no PNG export UI) and with a different
trigger mechanic (a gesture-driven playback, not a manual preview slider).

**Tween group**: `tweenPoses`, an ordered, drag-to-reorder-capable list of
saved-pose selections (devpanel/devPanel.js's 'multi-select' control type,
extended with a drag handle + the same generic `setupReorder()` list-
picker rows already use). `savedTweenSequences`, a list-picker capturing
ONLY that ordered pose-name array, nothing else.

**Double Click Hold group**: Master On/Off, a Tween Selector dropdown
(reads `savedTweenSequences`), and one Tween Speed (Ms) slider. Gesture is
a genuine double-click whose 2nd press is HELD (distinct from Click-Hold-
Pose's single press-and-hold and Click-Pose's fire-and-forget double-
click) -- while held, every hand tweens IDENTICALLY (no per-hand distance
stagger, unlike every other trigger group in this project) from the
DEFAULT pose through the selected sequence's poses in order; on release,
every hand retransitions back to default from wherever it currently is,
at the same speed as the forward tween (2 rounds of direct clarification
nailed down both of these specifics).

Verified via real dispatched PointerEvents on a local dev server: drag-
reorder, sequence save, dropdown wiring, and the actual gesture (uniform
pose across the whole field while held, confirmed via screenshot;
correct retransition on release) all worked with no console errors. See
CHANGELOG.txt's 3rd 2026-09-15 entry for the complete account.

**Follow-up: Double Click Hold now has a Loop checkbox.** Unchecked
(default) = pre-existing behavior (hold at the final pose). Checked =
once the initial default->pose1->...->poseN pass finishes, keep cycling
through just the named poses (never re-including default) for as long as
the hold continues, at the same per-segment pace as the initial pass.
Verified: 0 console errors through an extended hold well past the loop
threshold plus a release; a real segment-continuity bug (a visible
backward pop at the loop's own start) was caught and fixed via manual
math trace BEFORE ever running it. **Not independently confirmed via a
live frame capture** -- this session's browser-automation tool showed the
same known "render loop appears paused during JS-exec polling" behavior
this project's CLAUDE.md already documents; a real-device check is still
worth doing. See CHANGELOG.txt's 4th 2026-09-15 entry for the complete
account, including a caught-and-fixed continuity bug.

**"Right Click" trigger group + idle-repose performance fix -- built
2026-09-15, now verified live by this feature's own author (landed via a
concurrent session's commit alongside the Loop checkbox above; see that
entry's own note for how the 2 unrelated changes ended up in one
commit).** Direct request: gate the known ~38ms/frame idle-repose cost
(measured earlier the same day) behind whether it can actually change
anything, and add a 3rd Click-Pose-family trigger on the right button
with a new capability none of the others have -- a Mode dropdown
choosing a single Target Pose or a full Tween Sequence, with only the
relevant one of those 2 rows shown at a time.

**Performance fix, re-measured directly:** `needsIdleRepose =
cfg.wristSplayResponsiveEnabled || hand._wasOverriddenLastFrame` around
`updateRenderOrder()`'s per-hand wrist+finger repose. Confirmed via
isolated `performance.now()` timing at 255 hands: ~30-44ms/call with
Responsive Wrist Splay on (matches the ~38ms figure already on record),
~0.2-0.7ms/call with it off -- essentially the full cost eliminated when
the feature isn't in live use. The one-frame-after-a-transition forced
repose (`hand._wasOverriddenLastFrame`) keeps a hand's finger curl from
going stale the instant it returns to idle.

**Right Click, verified via `window.__debug`:** both modes' phase
machines (forward -> paused -> retransition -> idle) confirmed correct
by manually stepping `updateRenderOrder()` (this session's browser tool
has its own known rAF-timing unreliability, so real frames were driven
directly) and reading back `lastAppliedValues` at each phase -- Single
Pose reached the target pose's own curl value then returned to default;
Tween mode resolved a 2-pose test sequence to `[liveSnapshot, pose1,
pose2]` and played through it the same way. The Mode-dependent row
visibility was confirmed toggling live.

**One real bug found and fixed post-hoc:** `rcMode`/`rcTargetPose`/
`rcTweenSelector` all rendered with 0 options on page load (the same
pre-`cfg`-exists TDZ timing gap already worked around for
chp/rchp/click/dblclick's own Target Pose dropdowns, just never extended
to these 3 new ones) -- fixed by adding the same one-time
`safeRefreshSelectOptions()` calls, pushed separately (`5daac10`).

See CHANGELOG.txt's 5th 2026-09-15 entry for the complete account.

**"All my click functions stopped working" / "click functinos still not
working" -- TWO SEPARATE bugs, BOTH now fixed 2026-09-15, verified
directly (not yet reconfirmed live by the user).** A first investigation
pass fixed a real-but-secondary crash path (Double Click Hold Loop's
NaN-unsafe speed math) and added a general try/catch backstop around
`animate()`'s per-frame body -- both good fixes, but neither was the
actual bug. Two further rounds, each following a more specific user
report, found the 2 real causes:

**Bug 1 -- startup pose (fixed round 2).** Hard refresh shows hands with
"weird surface texture as if there is overlapping 3d models... rotation
etc looks off," ANY click instantly fixes it.

Reproduced directly via a real screenshot on a fresh production load:
every hand rendered as long, spike-like shapes -- the raw, un-posed GLB
bind pose. Root cause: `hand.currentBaseQuat` is seeded from
`cloneBaseQuat` at hand-creation time; if `cloneBaseQuat` is still its
own module-load-time identity default at that exact moment (cfg not yet
finished restoring), every hand's own snapshot freezes on that stale
identity forever. Before the earlier idle-repose performance gate
existed, an unconditional per-frame resync caught this invisibly within
1 frame -- the gate broke that guarantee specifically for users with
Responsive Wrist Splay off (confirmed: `wristSplayResponsiveEnabled:
false` in this real user's own saved settings), so nothing ever resynced
it until a click incidentally forced one catch-up frame as a lucky side
effect.

Fixed with `hand.everReposed` (false until a hand's first real repose),
folded into the gate as a 3rd OR-condition -- forces exactly one
guaranteed correct repose per hand, then never forces it again. Verified
directly: simulated the exact broken state on a real hand and called
`updateRenderOrder()` once with no click involved -- self-healed
correctly. Getting to this root cause took much longer than its own
opening ETA (54m36s against ~15-25min) mostly due to this session's
browser-automation tool repeatedly misreporting `document.hidden`/
`window.innerWidth` on tabs that were genuinely fronted (the same
already-documented gotcha) -- a plain screenshot call, not a JS-exec
query, is what finally surfaced the real bug.

**Not yet independently investigated:** a `GL_INVALID_FRAMEBUFFER_OPERATION`
WebGL warning also appeared on that same fresh load -- real, but not
followed up since the screenshot + `currentBaseQuat` evidence already
fully explained the reported symptom on its own. Worth a look if a
startup-sizing issue is ever reported separately. See CHANGELOG.txt's
7th 2026-09-15 entry for the complete account.

**Bug 2 -- click transitions get stomped every frame (fixed round 3, the
ACTUAL "click functions don't work" bug).** Bug 1's fix resolved the
startup appearance but a fresh, more detailed report ("click functinos
still not working," with a mouse log showing real clicks/holds producing
no visible effect) showed the underlying trigger problem was still
there. Root cause: the idle-repose performance gate's `needsIdleRepose`
condition never actually checked `!overridden` -- so on every frame
after the FIRST frame of any click/hold transition,
`hand._wasOverriddenLastFrame` (true) made the idle-repose branch ALSO
run, immediately overwriting that same frame's own in-progress
transition pose with `cfg`'s plain default values. Every trigger's pose
only ever stuck for a single frame before being stomped back to default
-- at normal framerate, indistinguishable from "the click did nothing at
all." Fixed with one added condition (`!overridden &&`), restoring the
original mutual exclusion between "actively driven by a trigger this
frame" and "eligible for idle repose."

Also fixed in passing: a concurrent session's own function rename
(`updateRightClickModeVisibility` -> `updateClickTriggerModeVisibility`)
missed 1 call site, throwing a caught-but-real `ReferenceError` whenever
Right Click's Mode dropdown changed.

Verified directly: stepped a real Click Pose transition toward
"ThumbsUp" with real elapsed time between frames -- thumbCurl progressed
smoothly and monotonically end to end, no snap-back at any intermediate
frame. See CHANGELOG.txt's 8th 2026-09-15 entry for the complete
account.

**Mode dropdown (Single Pose / Tween) now ported to all 5 Click-family
groups -- built 2026-09-15, verified live.** Direct follow-up: "implement
it to all click functions in the dev panel," referencing Right Click's
own Mode selector as the model. Click Pose/Double-Click Pose reused the
already-generalized phase machine for free; Click Hold-Pose/Right-Click
Hold-Pose (a separate 2-phase hold-based machine) got their own Tween-
mode generalization (`startClickHoldPose()` resolves the sequence once
per hold-start, `updateClickHoldPoseForHand()` plays it via
`lerpTweenSequence()` for as long as the button stays held). Double
Click Hold Tween is NOT part of this -- already Tween-only by design.

**Mid-task correction, applied to all 5 groups:** "the pose transition,
hold, retransition UI should only show when Single Pose is selected" --
widened from Right Click's original "just Target Pose vs. Tween
Sequence" to the WHOLE transition/pause/retransition block via a
generalized `updateClickTriggerModeVisibility(p, extraSinglePoseKeys)`.
A hidden control's own cfg value isn't reset -- Tween mode just runs at
whatever it was last set to.

Verified via `window.__debug`: all 8 new selects populate with real
options; Mode-toggling hides/reveals the correct rows for both a Hold-
Pose-family group (chp) and a Click-Pose-family group (click); Click
Hold-Pose's new Tween mechanism confirmed end to end (forward plays
through a 2-pose test sequence to the final pose and holds; release
retransitions to idle); Click Pose's own Single Pose mode re-confirmed
unaffected. 0 new console errors. See CHANGELOG.txt's 9th 2026-09-15
entry for the complete account.

**Follow-up, same day: dedicated Tween Speed/Curve/Range trio + a Loop
Mode dropdown (Off/Loop/Oscillate, chp/rchp only).** Direct correction:
Tween mode had no visible speed control at all (it silently reused the
hidden Pose Transition fields) -- "tween speed is different from pose
transition speed," confirmed via a clarifying question. Added
`${p}TweenSpeedMs`/`TweenStartTimeCurve`/`TweenStartTimeRange` to all 5
groups as genuinely separate cfg keys (50-5000ms range, matching Double
Click Hold Tween's own Tween Speed slider).

Loop went through several more rounds the same day. First, a plain Loop
checkbox (Click Hold-Pose/Right-Click Hold-Pose only -- the other 3
groups are fire-and-forget, no "held" state for a loop to run during),
caught a real bug before it ever ran live (the existing "still holding,
re-enter forward" guard would have restarted a looping hand from scratch
every frame; fixed by excluding 'looping' from it too). A clarification
that was briefly (and incorrectly) read as "make the loop include the
default pose" turned out, on direct correction, to mean the opposite --
"no you're not meant to include the default pose... i guess we had it
correct previously." **Current, settled behavior: Loop/Oscillate cycle
through the tween's own NAMED poses only, same as always** -- a
1-named-pose sequence still can't meaningfully loop (needs >=2).

**Settled feature set:** `${p}LoopMode` (Off/Loop/Oscillate, replacing
the original plain checkbox per a direct follow-up: "provide a checkbox
under loop that is 'oscillate'... make it a drop down") plus `${p}LoopHoldMs`
(a Hold Duration slider, visible only when Tween mode + Loop Mode !=
Off, via a new nested `updateLoopHoldVisibility()`) -- direct follow-up
request: "provide a slider to set a hold duration at the end of a single
sequence... sequence, hold, repeat, hold etc, OR sequence, hold, reverse
sequence, hold, etc." Loop repeats the same wrap direction each lap;
Oscillate flips direction each lap (the literal "reverse sequence").
Caught and fixed a real bug before calling this done: an overshoot frame
could freeze a hold at a slightly-past-boundary interpolated value
instead of the clean boundary pose -- fixed by clamping the value
computation (not the completion check) to exactly one lap.

Verified live: Tween Speed genuinely decouples from Transition Speed
(set Transition Speed to an absurd 999999ms, tween still progressed at
the real Tween Speed pace); Loop/Oscillate confirmed excluding the
default pose again; Loop's hold freezes at the exact boundary pose for
the configured duration; Oscillate's hold produces the exact "hold,
reverse, hold" pattern requested. "Off" mode re-confirmed unaffected.
See CHANGELOG.txt's 10th-12th 2026-09-15 entries for the complete
account, including the exact misreading that triggered the brief
default-pose detour.

**The "thumb/finger pose looks wrong" saga -- 2 SEPARATE bugs found and
fixed 2026-09-15, both verified live; awaiting the user's final
confirmation before declaring this closed.** This turned out to be two
unrelated bugs compounding each other, found in 2 rounds the same day.

**Bug 1 -- curl-axis conjugation collapsing to identity at delta=0.** The
prior round's conjugation fix (`worldDelta = W1 * delta * W1^-1`) passed
every relative-to-wrist invariance test run against it, including live-
production tests with real saved poses -- but the user kept reporting
"still have wrist splay issues" anyway. Root cause, found only once a
real saved pose ("Fist") finally exercised the untested case: at
delta = identity (wristBend = wristSplay = 0 exactly), that formula
collapses to IDENTITY for any W1 at all, silently discarding `baseQuat`
(alignQuat) from every finger's curl axis. Fixed by conjugating `delta`
by `wristRestForAxis` (R) alone instead of by the full world quat --
`baseQuat * R * delta * R^-1` -- which correctly reduces to `baseQuat` at
delta=I.

**Bug 2 -- `FINGER_SIGN.middle`/`.ring` never synced with HANDO's own
2026-09-14 sign flip.** After Bug 1 shipped, the user reported poses
STILL looked wrong -- and, critically, that "Point and MiddleFinger also
look wrong" (both have wristSplay=0, ruling out anything wrist-splay-
related) and that "Fist (0 splay) and Fist-Bent Back (-50) look messed
up" -- both, not just the nonzero one. A direct A/B test (a scratch git
worktree checked out at the commit BEFORE Bug 1's fix) reproduced the
identical broken "Point" geometry on the OLD formula too, proving Bug 1
was not the cause of this. Diffing HANDY DANDIES's finger-curl constants
against HANDO's own found it: HANDO flipped `FINGER_SIGN.middle`/`.ring`
from `-1` to `1` on 2026-09-14, migrating its own saved poses to match --
this project's `FINGER_SIGN` was never updated, but every pose in this
project's own saved-pose list was imported from HANDO AFTER that
migration (already assumes the new convention), so middle/ring curled
BACKWARD on nearly every real pose. "Neutral"/"Neutral - Bent Back" (all
curl values 0) were the only poses unaffected -- coincidentally the same
2 poses the whole wrist-splay investigation had been testing against,
which is why this went unnoticed for so long. Fixed with a pure sign
flip, no data migration needed here.

Verified: "Point" and "Fist - Bent Back" both render as correctly-formed
hands on live production after both fixes; the relative-to-wrist
invariance check still holds at 0.0000 degrees (Bug 2's fix doesn't touch
the wrist-axis math at all). See CHANGELOG.txt's 2 2026-09-15 entries for
the complete account of each.

**HANDO's own team was given a handoff** explaining Bug 1's math and
recommending the same fix for HANDO's structurally similar (but
currently latent, not visibly broken there) version of it -- not yet
confirmed whether they've acted on it. Bug 2 is HANDY-DANDIES-specific
(a sync gap, not a shared math bug) and doesn't need a HANDO-side fix.

**Click-Pose start-of-transition stutter + mouse log click/drag
mislabeling -- both fixed 2026-09-15, verified live; awaiting the user's
confirmation.** User report with a screen recording and mouse log
attached: right after a plain click (target "Fist"), the closest hand
briefly flashed toward a DIFFERENT pose before the real transition took
over smoothly. Root cause: `startClickHoldPose()` fires on every
pointerdown unconditionally (needed for the camera-pan-lock side effect),
so a genuine hold and the start of a plain click were indistinguishable,
and the closest hand's own 0ms start delay let it begin visibly moving
toward Click Hold-Pose's own target before the click released. Fixed
with a new "Hold Confirm Delay (Ms)" control (default 150ms) gating when
a hold is allowed to actually start moving a hand. Separately, the mouse
log was mislabeling every plain click as "Camera Pan (OrbitControls,
X-drag)" regardless of whether anything was dragged -- fixed by only
using drag wording when a drag genuinely happened. See CHANGELOG.txt's
2nd 2026-09-15 entry for the complete account.

**Camera presets (Save/Use/Overwrite/Delete/Default) + Lock Pan/Zoom +
Set Default Camera As Max Extents.** Mirrors Saved Poses' own UI pattern
but applies directly to the live camera. Verified live; not yet
explicitly confirmed by the user as working the way they want on a real
device. See CHANGELOG.txt for the complete account and verification.

**Known, expected side effect:** any saved pose will look visually
different now than under either of the 2 earlier (wrong) formulas this
session tried -- not a new bug. **Not yet confirmed by the user on a
real device** -- don't declare this saga closed until they do.

**Field Layout + Camera are now per-device (Desktop/Mobile/Landscape) --
built and verified live 2026-09-15.** Direct request: "Allow for
separate field layout settings and camera settings for Desktop and
Mobile." Every Field Layout control and every live Camera control
(position/FOV/zoom/lock-pan/lock-zoom/max-extents) is now `perDevice:
true` -- confirmed via source inspection that devPanel.js's own
`commit()`/`syncValue()` already gate live effects behind `editingDevice
=== realDeviceClass()` generically, so no engine changes were needed.
All 3 devices start identical (no invented `defMobile`/`defLandscape`
numbers -- there's no design brief for what Mobile should look like);
`savedCameras` (the preset list) stays shared on purpose. **Noticed but
NOT fixed (out of scope for this request):** devPanel.js's generic
per-group seeding only ever reads plain `def`, never `defMobile`/
`defLandscape`, for any PROJECT-supplied group -- those overrides
currently only work for the built-in Dev Panel chrome group's own
separate seeding code. Worth knowing if a future project-supplied
control ever needs a genuinely different Mobile default via
`defMobile`. Verified live: editing Mobile's own Rows slider left the
live (desktop) scene completely untouched, and the edited value
persisted independently across tab switches in both directions.

**The real "double click acting weird" bug -- root-caused and fixed
2026-09-15, verified live twice; not yet reconfirmed by the user.**
Direct follow-up report: "I think its registering a single click first,
then when it realizes its double, it causes an issue." Root cause: Click
Hold-Pose's own Hold Confirm Delay (150ms -- how long before its target
pose becomes visible) and `MOUSE_LOG_HELD_DRAG_MS` (500ms -- the
separate threshold deciding whether a release counts as a genuine hold,
suppressing Click Pose/Double-Click Pose's own trigger) were 2 different
numbers serving what should've been the same purpose -- any press
landing in the 150-500ms gap (an entirely ordinary speed for a double-
click's own first tap) made chp's own target pose visibly flash on and
reverse, independent of whatever Click Pose/Double-Click Pose did once
the debounce resolved. Confirmed live via simulated realistic double-
clicks (real dispatched PointerEvents): clean with chp disabled, clean
at normal click speed, reproduced cleanly at a 200ms press (chp's own
phase measured entering 'forward' mid-press). Fixed by raising Hold
Confirm Delay's default to 500ms (matching `MOUSE_LOG_HELD_DRAG_MS`
exactly) and its slider max to 1000 for headroom -- also corrected the
same value directly in the live git-tracked settings (the user's own
real saved value was `0`ms, even more exposed than the old code
default). Verified live on a fresh page load (cleared localStorage,
picking up the new code default with no manual override) that the exact
same 200ms-press double-click no longer produces the flash.

**Shift-click multi-select + auto-group "+Group" in every devPanel.js
list-picker -- built and verified live 2026-09-15.** Direct request:
shift-click to select a range in Saved Poses/Saved Tween Sequences,
then have "+Group" auto-place the selection into the new group instead
of creating an empty one. Implemented as a genuine `devPanel.js` engine
capability (shared by every list-picker, not a main.js patch) --
`entry.selectedItem` keeps its existing single-item meaning for Use/
Rename/Overwrite/Delete; a new, separate `entry.multiSelected` Set
(read only by `+Group`) tracks the shift-click range, computed from
rendered DOM order so it correctly spans group boundaries. Verified
live: a 4-item shift-click range moved exactly those items into a new
group on `+Group`, leaving the rest untouched; the original empty-group
behavior (nothing selected) still works; plain-click single-selection
regression-checked clean. See CHANGELOG.txt's own matching 2026-09-15
entry for the complete account.

**Double Click Hold rebuilt as a literal 3rd Click Hold-Pose instance --
built and verified live 2026-09-15.** Direct request to match its
settings to Click Hold-Pose's own (it was "lacking a lot of the
options") plus Single Pose/Tween mode support -- this directly touched a
standing architectural decision (CLAUDE.md's own note that Double Click
Hold applied identically to every hand, no per-hand stagger, as a
deliberate exception), so 2 clarifying questions were asked before
implementing: confirmed (1) genuinely add per-hand stagger, reversing
that original design, and (2) Single Pose mode mirrors Click Hold-Pose
exactly. `dcHold` is now a 3rd entry in `CLICK_HOLD_KEYS`, sharing
chp/rchp's own machinery wholesale (a net REDUCTION in code despite
gaining every one of their settings) -- retired the old bespoke
`dcHoldTween` mechanism entirely. One exception preserved from dcHold's
own original requirement: Tween mode still always starts from the
default pose specifically, not the live snapshot chp/rchp's own Tween
mode uses. Caught and fixed a real regression along the way: retiring
the old functions also deleted the project's only NaN-safety guard for
`TweenSpeedMs` (a real, previously-fixed bug class) -- restored as a
shared helper now protecting all 3 Tween-capable triggers instead of
just the one that hit it first. `CLAUDE.md`'s own now-outdated note was
corrected in place rather than left to mislead a future session.

**Same day, separate request: new list-picker groups now sort to the
top.** "When I add a new group in any of the selector uis, place the
new group at the top of the list instead of the bottom." A first version
(prepend to whichever array the new group touches) worked for repeated
empty groups but a live test exposed a real gap when mixing an empty
group with a later auto-assigned one (the auto-assigned one still sorted
to the bottom, since array position within one queue says nothing about
recency relative to the OTHER queue) -- fixed with an explicit
`entry.groupOrder` priority list, consulted as a final re-sort pass and
cleared entirely the instant the user manually drags a group (past that
point their own arrangement is the real source of truth). See
CHANGELOG.txt's own latest 2026-09-15 entry for the complete account of
both.

## Recently completed

(Consolidated 2026-09-12 -- the full blow-by-blow of every round below
remains permanently in `CHANGELOG.txt`; this summary keeps only what's
still relevant to understanding current state, per this doc's own
"live document, not a log" convention.)

- **Camera Preview** (2026-10-13, ported from 3JS ENGINE/HANDYSET): nested
  subgroup Camera > "Preview Camera" -- floating, draggable, resizable
  panels, each showing the field from its own orbiting camera,
  scissor-rendered into the main canvas inside animate()'s paused-render gate.
  Previews skip the composer (no Outline Pass / Invert All Colors inside
  them); Yaw/Pitch orbit the panel's pan target (unlike the main camera's
  in-place Yaw/Pitch). State lives in the early declarations block and
  module setup is DOM-only because `sceneNeedsRedraw` is declared far below
  (TDZ). **Left uncommitted on purpose** -- another session's edits were
  already in this working tree. Details and verification: CHANGELOG.txt
  2026-10-13.
- Initial build: a three.js field of rigged hands that each independently
  rotate to point at the live cursor, reusing HANDO's `Hand2.glb` rigged
  asset and its generic dev-panel engine. Camera pan/zoom (OrbitControls,
  rotation disabled, mobile touch via its own `touches` config), Field
  Layout (independent row/column spacing, Alternate/Progressive row
  offset, hand scale decoupled from spacing), and full Lighting/Toon
  Shading/Outline groups ported from HANDO followed as same-day
  follow-ons. Pushed to a new GitHub repo (`6d6ea29`).
- Cross-hand render ordering: farthest-from-cursor hands draw on top of
  nearer ones (direct request), via `renderOrder` set every frame from
  live cursor distance (`updateRenderOrder()`).
- "Prevent Reordering Flash" (Debug group checkbox): went through 3 real
  design iterations after 2 rounds of user-reported bugs (a permanent-
  freeze failure mode, then a lock/pin design that measured a 21% wrong-
  order rate) before landing on the current per-hand exponential-
  smoothing design (measured under 0.1% wrong-order rate). Its overlap
  check was also fixed to use the mesh's own measured bounding sphere
  instead of an undersized, mis-centered wrist-bone approximation (a
  real, user-reported "thumb popping through" bug). A residual, disclosed
  limitation remains: `renderOrder` is a discrete sort key, so smoothing
  cannot eliminate the visual "pop" at a GENUINE crossing (only a real
  alpha cross-fade could, not yet attempted -- see What's next).
- Toon-shading-noise bug: fixed after 2 wrong diagnoses in the same
  investigation were each directly disproven by the user. Real root
  cause was `depthTest:false` self-occlusion bleed-through (confirmed via
  a targeted pixel-diff: 8.2% of pixels in a real finger-over-palm overlap
  region were wrongly lit). Fixed by restoring `depthTest:true` on both
  hand materials and giving each hand's own fill + outline mesh an
  `onBeforeRender = (r) => r.clearDepth()` hook instead -- self-occlusion
  is now correct while cross-hand stacking still follows draw order.
  **User-confirmed live: "ok noise is gone now."** Pushed as `0eb1f9b`.
- **Ported HANDO's own Pose dev-panel group** (25 finger sliders, Wrist
  Bend/Splay, Whole-Hand Rotation X/Y/Z, Hide Wrist), applied identically
  to every hand for now. Hide Wrist's own grid-alignment requirement (the
  cut wrist base always lands exactly on that hand's own Field Layout
  point, for any Whole-Hand Rotation) needed genuinely new math HANDO
  itself never had to solve. 3 real bugs found and fixed via direct
  empirical testing this round (a palm-pivot-vs-grid-alignment conflict;
  a direction+distance-vs-absolute-position mixup; HANDO's own finger-curl
  axis math leaking each hand's own cursor-tracking rotation) -- full
  detail in `CODE_SUMMARY.txt`'s GOTCHAS. Pushed as `25d47ce`.
- **Reframed "Hide Wrist" as "Arm Length," made reactive to live cursor
  distance.** A screen recording the user provided showed what looked
  like a real cropping bug; measurement proved it was pure perspective
  foreshortening on a physically-uniform 3D crop (not a bug), which led
  to the user's real ask: make the crop amount a deliberate function of
  cursor distance. Shipped Reactive Arm Length (checkbox), Min/Max Arm
  Length (a custom 2-handle range-bar widget), Length Scaling Curve (a
  custom draggable-point curve editor), and Default Arm Length (the
  original slider, used when Reactive is off). Arm-length compensation
  moved from a one-time shared calculation to per-hand, per-frame. Pushed
  as `6a468d0`.
- **4-item bug-fix round + 2 new features**, after further live testing
  (including 2 more user-provided screen recordings) surfaced real
  problems in the round above: (1) the dev panel's own Collapse button
  hid settings but left the panel's full-height box behind -- a genuine
  bug in the shared `devpanel.js` engine itself (both an inline `height`
  and a `min-height: 140px` needed overriding on collapse, not just one);
  (2) added a **Crop Wrist** master on/off checkbox; (3) a real unit-scale
  mismatch was the actual cause of "set default/max to .5, still see full
  arms" (0.5 on a 0-100 scale is 0.5%, not 50%) -- fixed by making the
  curve widget's own captions speak in percent too, removing the "(0-1)"
  language that likely primed the mistake; (4) Reactive's distance
  normalization used to divide by a FIXED field-radius constant, so once
  the cursor moved far enough from the whole field every hand collapsed
  to the same crop value ("hands furthest away disappearing... even
  though i have a min length more than 0") -- fixed by normalizing
  against the field's own CURRENT live min/max distance each frame
  instead, confirmed to preserve the full gradient even with the cursor
  placed ~20x the field radius away. Also added a **Mouse Tracking Log**
  (Debug group: a click log describing what each click actually triggers
  in this app, a regular interval-driven cursor-position log, an
  interval slider, and an on/off checkbox) and made the **Length Scaling
  Curve a real smooth spline** (Catmull-Rom, not piecewise-linear) per
  direct correction with a tone-curve-editor reference image. Caught and
  fixed 2 more small bugs live before shipping: a `NaN`/`null`-corrupting
  drag bug when a widget's own group is collapsed mid-drag, and a
  defensive gap in the new click handler. Two direct same-day follow-ons
  to the log itself: a **Copy** button (same clipboard pattern devPanel's
  own "Copy Settings" button already uses), and a delegated 'input'/
  'change' listener on the whole panel that logs every dev-panel setting
  change (control label + new value) without touching any individual
  control's own onChange -- works for every existing AND future control
  automatically.

  **A concurrent session (working from HANDO, handling the user's own
  separate "import poses from HANDO" ask) was actively adding a Saved-
  Poses-import list-picker and a standalone Pose Preview mini-viewer to
  this SAME project's `main.js`/`devpanel.js` while this round's own work
  was in progress.** Confirmed via direct diff inspection before touching
  anything further. `devpanel.js`'s own collapse-button fix was cleanly
  separable via a scoped `git apply --cached` patch (same technique used
  successfully earlier this project); `main.js`'s changes were judged NOT
  safely separable (their feature reuses this round's own
  `applyCurlToSkeleton()`/`applyWristPoseToSkeleton()` with a new,
  backward-compatible parameter) without real risk of breaking their
  work -- both sessions' `main.js` changes were committed together, with
  honest attribution in the commit message and `CODE_SUMMARY.txt` rather
  than silently claimed or held back. Not yet pushed at the time this was
  written -- see CHANGELOG.txt for the exact commit.
- **Fixed a real "arms disappearing" bug, after 2 earlier rounds
  misdiagnosed it as perspective foreshortening.** User pushed back
  directly on the foreshortening explanation, then pinpointed it further:
  disappearing happened even with Crop Wrist OFF, and specifically
  affected the FARTHEST-from-cursor hands when the cursor was far from
  the grid -- correctly reasoning those hands would be pointing AT the
  distant cursor, not edge-on to the camera. Root-caused live (reproduced
  exactly using the user's own pasted Copy Settings dump loaded into
  `localStorage`, not guessed settings): every field hand's fill/outline
  mesh shared ONE material instance with ONE shared, per-hand-mutated
  `wristClipPlane` -- three.js doesn't re-resolve a shared material's
  clipping-plane uniform per individual draw call, so with 289 hands only
  2 actually rendered anything at their own correct, independently-
  verified screen position. Confirmed by stripping `clippingPlanes` off
  the shared material as a falsification test: 288/289 immediately
  reappeared. Happened regardless of Crop Wrist/Reactive state, since the
  clip-plane update runs unconditionally for every hand. Fixed by giving
  every hand its own cloned material + own `THREE.Plane` instance (see
  `CODE_SUMMARY.txt`'s GOTCHAS for the full technical account). Verified
  live: 276/289 hands now render correctly at the exact cursor position
  that previously showed only 2/289; the Arm Length feature's own
  T-value math re-confirmed unchanged and correct (nearest T=0.9,
  farthest T=0.3) -- the bug was purely in the shared clip-plane
  mechanism, not the crop math itself.
- **Fixed a same-day follow-on regression from the fix above: Key Light
  Color (and rim lighting, toon-tint/texture blend) stopped working on
  the per-hand material clones.** User-reported: white key light still
  showed real texture colors, red visibly tinted -- `Material.clone()`
  turns out to NOT carry over a custom `onBeforeCompile` override (not
  part of three.js's own `.copy()` property list), so every cloned
  material silently reverted to the stock no-op, losing the toon
  material's rim-light/duotone customization entirely while normal
  lighting (unaffected by this) kept working. 2 wrong hypotheses ruled
  out live via direct compiled-shader inspection before finding this
  (a speculative `customProgramCacheKey` optimization added in the fix
  above, and program-cache sharing generally) -- see CODE_SUMMARY.txt's
  GOTCHAS for the full account. Fixed by explicitly re-assigning
  `onBeforeCompile` after `.clone()`; `customProgramCacheKey` removed for
  good (confirmed not the cause). Verified live: Key Light Color white/
  red now gives neutral gray / red-tinted output respectively, reversible;
  the wrist-clip-plane fix re-confirmed still intact (274/289 visible at
  the same test position).
- **Fixed the dev panel opening on the wrong tab (Landscape) on an
  actual desktop-sized window.** User-reported directly. Root cause in
  `devpanel.js` itself: the initially-active tab was set once,
  synchronously, from a `window.innerWidth`/`innerHeight` read that (per
  this project's own already-documented gotcha) can be wrong at that
  exact early moment, with nothing to correct it afterward. Fixed with a
  short self-heal window (up to 30 frames after the panel builds) that
  corrects the active tab once if the real device class differs, but
  stops the instant the user manually picks a tab and stops after the
  frame budget regardless -- see CODE_SUMMARY.txt's GOTCHAS for the full
  account. Verified live: correct tab on a genuine fresh load; a manual
  tab switch afterward sticks (checked well past the heal window).
- **"Palm Faces Cursor" (Cursor Tracking group, checkbox, default off) +
  "Palm Face Rotation (Deg)" slider.** Went through several rounds the
  same day before landing on its current, user-specified design (full
  history in CHANGELOG.txt) -- current behavior: with the checkbox on,
  each hand rotates, around the wrist-crop-plane's own normal axis, by
  the angle from that hand's own position to the live cursor in the
  field's world XY plane (`computeRadialRollDeg()` = `atan2(dx, -dy)`,
  a "compass needle" 2D roll) -- a hand directly below the cursor faces
  up (0 degrees, matching the default fingertip-tracking look), above
  faces down (180), right is 90, left is -90, and so on around the
  compass. With the checkbox off, this same mechanism still runs but at
  a fixed 0-degree base. The Palm Face Rotation slider always adds
  directly onto whatever base angle is in effect. Verified via
  quaternion dot-product checks against the externally-reconstructed
  render-loop math (a genuine live-render check is unreliable here --
  the Browser pane's own rAF suspends while hidden) -- see
  CODE_SUMMARY.txt's GOTCHAS for the full derivation and the earlier
  rounds' own dead-end (a full 3D palm-normal-vector-aim mechanism,
  calibrated across 3 rounds, ultimately replaced entirely once the
  user's real intent turned out to be this simpler 2D rotation).
- **"Default" pose button** (Pose group, next to Saved Poses) -- resets
  every pose slider to its code default and re-poses the whole field in
  one call, reusing existing `syncValue()`/`onWholeHandRotationChange()`
  infrastructure entirely. Answers a direct question about whether this
  had been asked before: yes, but the user had explicitly redirected
  that earlier request toward the preview-only Pose Preview viewer
  instead, so nothing applied a pose to the field until this button.
- **Ported HANDO's own Pose group subgroup structure** (names, nesting,
  groupings, order) — read directly from HANDO's own committed
  `data/processed/dev-panel-settings.json`, since HANDO's `main.js`
  control array has no nesting info at all (the real structure only
  ever existed in HANDO's own saved/drag-organized state). 6 subgroups
  in order: Whole-Hand Rotation & Thumb, Wrist, Index, Middle, Ring,
  Pinky — named descriptively since HANDO's own were still unrenamed
  drag-drop defaults ("New Group", "New Group (3)"–"(7)"). Omits
  HANDO's `baseOnlyCurl*` sliders (don't exist here) and `hideWrist`
  from Wrist (belongs to this project's own separate Arm Length system).
  Added a new generic `organizeGroupSubgroups()` export to `devpanel.js`
  (plus an `initDevPanel({ organizeSubgroups })` hook) so this port
  didn't require forking the shared engine or touching the existing
  Dev-Panel-specific version of this same mechanism.
  **Same-day follow-on fix ("you didnt move the settings into the
  groups"): a saved order predating the port was flattening it right
  back out on real page loads** (this project's own already-documented
  stale-localStorage gotcha, previously only ever worked around by
  clearing storage in a test tab, never actually fixed). Made both
  `organizeGroupSubgroups()` and `organizeDevPanelSubgroups()` idempotent
  and called again after `resetSettings()` restores a saved order.
  Verified by staging a deliberately stale flat Pose order and
  confirming all 6 subgroups still re-nest correctly on reload.
- **Ported the built-in "Dev Panel" chrome-styling group's expansion
  from `TEMPLATE_DEV_PANEL.html`, scoped to "just the chrome group"**
  (the user's own choice when asked how much of the template's growth to
  pull in -- a dynamic per-control Mobile/Landscape visibility system,
  whole-panel Named Setting States, and a Standard Text Settings battery
  were explicitly left for later). Added 24 controls (16 -> 40 total):
  per-category Bold/Letter Spacing/Line Spacing, Capitalize Title,
  Button Font Size/Height/Text Border, Setting Number Font Size, and 4
  new text colors -- each a no-op until touched. (Scroll Strength was
  initially skipped here on a mistaken read of the template's own
  wiring -- corrected and implemented in the next round below.)
  **Found and fixed a real, independently significant bug while
  verifying this live:**
  `index.html`'s stylesheet link had never had a cache-busting query
  string (unlike both JS files), so a browser that had already cached
  `style.css` would silently keep rendering an old version after ANY
  edit to it, not just this one -- fixed by adding `?v=2`, to be bumped
  on every future style.css change same as the JS files already are.
  See CODE_SUMMARY.txt's GOTCHAS for the full account.
- **Same-day follow-on: Scroll Strength (corrected), unlimited group
  nesting, full Dev Panel subgroup reorganization, template-matching
  actual values/colors, and a yellow-text fix — 4 direct requests
  together.** Scroll Strength (wrongly excluded above as unrelated — user
  corrected this directly) is now real: a wheel listener on the panel's
  own scrollable body reads `cfg.dp_scrollStrength` live. The group-level
  drag-reorder's 1-level nesting cap (`setupReorder`'s own `getTargets`)
  is removed — `captureGroup()`/`applyOrder()` were already genuinely
  recursive, only the live-reorder query itself was capped. The built-in
  "Dev Panel" group now matches the template's exact nested structure
  (`MECHANICS`/`PANEL UI`/`TEXT`, with `TEXT` nesting 5 further subgroups)
  via a new `organizeDevPanelSubgroups()`, and every control's default now
  matches the template's real current values/colors (a deliberate visual
  change — accent `#7d8cff` → `#005f8f`, font → Verdana, several
  caps/bold toggles false → true). Also fixed 4 letter-spacing controls
  wrongly marked `perDevice` (the actual cause of a reported "yellow text"
  bug). Verified live after clearing a stale `localStorage` blob that was
  masking the new structure/defaults (confirmed old saved state, not a
  bug, via `cfg` readback first).
- **Mouse Tracking Log port**, matching the template's newer click-
  classification layer onto this project's existing log. `pointerdown`/
  `pointerup` now classify Click/Double-click/Triple-click/Right-click/
  Drag-release (previously just a single undifferentiated click log);
  added viewport-context log entries (`Viewport (start)`/`(resize)`) and a
  "Save" button (Blob + `<a download>`) beside the existing "Copy" button.
  Deliberately did not port touch-gesture classification — this project's
  cursor-tracking mechanic has no touch equivalent. Verified live via
  synthetic pointer/resize events; zero new console errors.
- **Named Setting States ("Saved Dev Settings")** — CLAUDE.md §12d's
  Save/Use/Delete/Set-as-Default-for-whole-panel-snapshots feature, ported
  from the template's `[JS-13b]`. Sits above "Dev Panel" as a real member
  of the reorderable group system (its own drag handle, movable like any
  other group — corrected same day from an earlier standalone-group
  version, per direct follow-up). Reuses the exact same full-panel
  snapshot shape Copy Settings already produced
  (`captureFullPanelState()`/`applyFullPanelState()`, shared by both).
- **Dev Panel group corrected to match Clicko (the gold standard) exactly**
  — direct bug reports (yellow-text mismatch, floating Panel UI settings,
  possible redundant fields, values not matching Clicko). Audited all 41
  fields against Clicko's real source (not CLAUDE.md's own prose, which
  disagreed with Clicko's code on one point). Found and fixed 1 real
  perDevice bug (Scroll Strength) and 5 default-value mismatches; added
  `defMobile`/`defLandscape` control overrides so 6 fields Clicko tunes
  differently per device now seed their own real per-device defaults
  instead of cloning Desktop's. No redundant fields or floating settings
  found in the current code — likely a stale-cache artifact from before
  this session's earlier fixes; cache-busters bumped again regardless.
  Verified live (fresh tab, cleared storage): correct yellow/shared split,
  correct PANEL UI membership, correct per-tab values across all 3 tabs,
  510/510 hands still rendering, zero new console errors.
- **"Enable Label Rename Mode" moved to standalone panel chrome** (above
  "+ Add Group", outside every group) + **right-click delete on Arm
  Length curve dots** + **new "Responsive Wrist Splay" group**, mirroring
  the Wrist Crop/Arm Length group's exact structure (master on/off,
  Default/Reactive/Min-Max-range/Scaling-curve) but adding a per-hand
  extra wrist-splay rotation instead of a crop/position transform.
  Default range (min:0, max:-90) intentionally not numerically ordered —
  min/max name curve endpoints (farthest/nearest hand), not an ordering
  constraint. Verified end-to-end by calling `updateRenderOrder()`
  directly (bypasses the Browser pane's rAF-while-hidden limitation):
  nearest hand measures exactly -90.0 degrees, farthest exactly 0.
- **"Click Hold-Pose" / "Right-Click Hold-Pose"** — 2 independent
  top-level dev-panel groups. On mousedown/right-mousedown, every hand
  transitions to a chosen saved pose (own speed + a distance-from-cursor
  start-time curve/range for per-hand staggering, same widget family as
  Arm Length/Wrist Splay); on release, back to default the same way,
  with its own independent retransition speed/curve/range. Setting a
  trigger's Min/Max Start Time equal collapses the stagger to "every hand
  moves together." Excludes Whole-Hand Rotation (modelRotX/Y/Z) from
  per-hand interpolation by design — those drive a single shared
  `cloneBaseQuat` used by every hand's Arm Length compensation math (see
  CODE_SUMMARY.txt's GOTCHAS for the full reasoning). 2 new generic
  (parameterized) widget builders added for this round's 8 widget
  instances, alongside (not replacing) the existing dedicated Arm Length/
  Wrist Splay ones. 2 real TDZ bugs caught and fixed via live browser
  testing (a top-level setup call referenced a `const` declared later in
  the file); a real dropdown-staleness bug also caught and partially
  fixed (the Target Pose dropdowns didn't refresh when a pose was saved/
  deleted — wired to `refreshSelectOptions()`, though this only covered
  FUTURE saves/deletes, not poses that already existed at page load —
  see the next entry for the real fix). Live-verified via
  `window.__debug.updateRenderOrder()` plus real `PointerEvent` dispatch:
  correct phase transitions, a genuine 81-degree quaternion delta between
  2 distinct target poses, and 6 distinct per-hand start delays from the
  stagger. See CODE_SUMMARY.txt's GOTCHAS and CHANGELOG.txt for full
  detail.
- **Click Hold-Pose follow-ups**: fixed the Target Pose dropdowns not
  showing existing saved poses on page load (the earlier fix above only
  covered future saves/deletes), and added a master on/off checkbox to
  both groups (default off), gating `startClickHoldPose()`. Also found,
  during this round's own live debugging, that
  `refreshSelectOptions('rchpTargetPose')` throws inside devPanel.js's
  own `commit()`/`fillSelectOptions()` for a cause isolated but not
  fully root-caused — mitigated with a `safeRefreshSelectOptions()`
  try/catch wrapper rather than exhaustively debugged further, per
  direct user instruction mid-round to stop verifying and just push.
  See "What's next" below for the follow-up this leaves open.
- **Pose's "Default" button relocated + redefined; transition speed
  cap lowered.** The button moved out of its own Pose-group row into the
  Saved Poses list-picker's own button row (plain DOM injection, no
  devPanel.js UI change), and now applies the currently-SELECTED saved
  pose as the app's default rather than resetting to code defaults —
  both what a fresh page load restores (via a new `saveCurrentSettings()`
  devPanel.js export, triggering a real persisted save immediately) and
  what Click-Hold-Pose's own retransition animates toward (a new mutable
  `poseDefaultValues`, replacing the frozen `POSE_KEY_DEFAULTS` constant
  at both retransition call sites — `POSE_KEY_DEFAULTS` itself is
  unchanged, still used for its original, narrower per-key-fallback job).
  Also lowered the 4 Transition/Retransition Speed sliders' own max
  bound from 5000ms to 700ms (default value unchanged at 400ms). Not
  independently live-verified this round, per direct instruction to stop
  verifying and just push — see "What's next" for the resulting
  follow-up.
- **Fixed a real thumb-posing bug: wrist must be applied before fingers,
  not after.** Direct user report ("the thumb pose doesnt seem
  correct... has to do with the rotation that we had used. Double check
  in reference to hando"). Root cause, found by direct comparison
  against HANDO (same rig asset, already-fixed there): `rThumb1`'s own
  parent bone is `rHand`, the exact bone the wrist rotates; every
  finger's `rotateOnTrueWorldAxis()` reads the bone's CURRENT world
  quaternion, so posing the thumb before the wrist reaches its new
  target reads a stale rotation. The other 4 fingers aren't parented to
  `rHand`, so only the thumb was ever visibly affected. Fixed at all 3
  combined-call sites (`applyAllFingerPoses()`, `previewPosePreset()`,
  `applyPoseValuesToHand()`) by swapping the order. Verified with a real
  quantitative measurement (not just a look): 33.0-degree quaternion
  error with the old order vs. an independent reference, 0.0-degree
  error with the fix — confirmed the test itself was discriminating by
  temporarily reverting and re-measuring the 33.0deg number before
  restoring the fix. See CODE_SUMMARY.txt's GOTCHAS and CHANGELOG.txt
  for the full account.
- **"Click Pose" / "Double-Click Pose"** — fire-and-forget variant of
  Click Hold-Pose (direct follow-up request). A single click or double-
  click (left button, disambiguated by click count via the Mouse
  Tracking Log's own 350ms debounce window) starts every hand's own full
  sequence at once: transition to target → pause at the target for a
  configurable duration (new Pause Duration slider) → retransition back
  to default — runs to completion per-hand with no further mouse
  involvement needed. Each hand's own pause-end/retransition timing is
  computed from THAT hand's own live cursor distance at the moment it
  specifically finishes its pause, never gated on any other hand's
  progress, per direct requirement. Reuses Click Hold-Pose's own
  machinery directly (only new code: the 3-phase per-hand state machine
  and click-count trigger detection). Also disabled OrbitControls' own
  Pan while a Click-Hold-Pose trigger is active (direct request) —
  confirmed cursor-tracking rotation was already unaffected by any
  pose-transition state (a fully separate per-frame step), so nothing
  needed to change there. Live-verified: full phase sequence with real
  target values applied at each stage, correct click/double-click
  disambiguation, pan correctly toggling. See CODE_SUMMARY.txt and
  CHANGELOG.txt for the full account.
- **WAS BELIEVED RESOLVED, later found NOT to be — see "Currently working
  on" above for the real, still-open state.** "thumb pose of all poses
  except startup still looks wrong": at the time this fix shipped, it
  was correctly diagnosed and verified for its OWN specific cause (below)
  — but the user reported the thumb STILL wrong afterward, and 2 more
  real causes (Base-Only Curl missing entirely; 2 rounds of a Click-Hold/
  Click-Pose interference bug) were found and fixed after this entry,
  and the thumb issue is STILL reported wrong even after those. Left in
  place as an accurate record of what this specific fix actually did and
  verified — it was a genuine, real bug, just not the ONLY one, and
  possibly not the one still causing what the user sees now.
  The wrist-before-fingers fix from earlier was always
  correct; the real remaining gap was that Click-Hold-Pose/Click-Pose
  silently ignored Whole-Hand Rotation during a transition (a disclosed
  scope decision from when Click-Hold-Pose was first built) — invisible
  with the user's own native poses (all had modelRotX/Y/Z at 0) but
  very visible with poses imported from HANDO, which commonly bake
  nonzero Whole-Hand Rotation into the gesture itself. Asked the user
  directly how to fix it; they chose full per-hand interpolation over 2
  smaller alternatives (snap-instantly, or leave-as-is-and-retune-poses).
  Each hand now gets its own `currentBaseQuat`, mirroring the shared
  value when idle, computed fresh from the transition's own interpolated
  Whole-Hand Rotation while transitioning. Live-verified across the full
  lifecycle: a 60-degree target rotates the hand's actual rendered
  orientation by exactly 60.0 degrees during transition, the shared
  field-wide value stays untouched, a hand reverts correctly after
  retransition, and ordinary non-transition Whole-Hand Rotation usage
  measures exactly 0.0 degrees of error (no regression). See
  CODE_SUMMARY.txt and CHANGELOG.txt for the full account.
- **Ported HANDO's own Base-Only Curl (5 sliders, one per finger) --
  this project's own Pose group had omitted it entirely.** Direct user
  suggestion broke this open: "maybe check hando for pose settings.
  maybe there is an extra setting you dont have." A pose imported from
  HANDO using Base-Only Curl on the thumb had that data silently
  dropped -- no control/key existed here to store or apply it. Added
  `baseOnlyCurl{Finger}` sliders matching HANDO's own placement/defaults,
  the additive base-joint-only rotation mechanism, and the 5 new keys to
  `POSE_PRESET_KEYS` + their per-finger Pose subgroups. Also found and
  fixed (2 rounds -- the first fix introduced a real regression, caught
  immediately by the user and corrected the same round) a genuine
  Click-Hold-Pose/Click-Pose interference bug: releasing a hold was also
  firing Click Pose's own sequence, then that fix briefly broke instant
  clicks from triggering Click Pose at all. Both now verified correct
  together (quick click triggers, genuine hold still suppresses the
  extra trigger). See CHANGELOG.txt for the full account.
- **The "thumb pose looks wrong" saga is genuinely, finally resolved.**
  4 earlier rounds of fixes (wrist-order; per-hand Whole-Hand Rotation;
  Base-Only Curl; Click-Hold/Click-Pose interference) were all real and
  stayed correct -- none of them were wrong, they just weren't the whole
  story. 2 more rounds this same day:
  (1) Responsive Wrist Splay recomputing live DURING a transition (fixed
  by freezing `extraSplayDeg` once at trigger time,
  `chp.frozenSplayDeg`/`cp.frozenSplayDeg`) -- real, but the user then
  reported the thumb was still wrong even with a completely static
  cursor, which this fix can't explain (a static cursor makes live vs.
  frozen recompute produce the identical value either way).
  (2) **The actual final root cause**, found by reading
  `updateRenderOrder()`'s own idle branch: it re-applies the wrist's live
  Responsive Wrist Splay rotation every frame, but never re-applies
  finger curl (only recomputed on a slider change or "Default" click).
  Since the thumb is the only finger parented to the wrist bone, and its
  curl axis is computed relative to the wrist's world orientation *at the
  instant curl is applied*, its rotation silently goes stale the moment
  the wrist keeps moving afterward -- independent of cursor movement,
  matching "every other finger is correct, it's just the thumb" exactly.
  Fixed by re-applying just the thumb's curl every idle frame, right
  after the wrist update (the other 4 fingers are provably unaffected).
  Verified with a genuinely independent double-check, static cursor
  throughout: two separately-computed references for the thumb's world
  orientation agreed to 0.0 degrees; reproducing the pre-fix behavior the
  same way against the same reference measured a real 12.5-degree error,
  confirming the test actually discriminates. See CHANGELOG.txt for the
  full account of both rounds.
- **Decoupled cursor target X/Y from Cursor Target Depth**, after
  quantifying a real parallax gap (up to ~45 world units at the field
  edge) between the true screen cursor position and where hands actually
  aimed. X/Y now always come from a raycast to a plane fixed at the
  hands' own z=0 depth; Z is set directly from the configured depth as a
  plain scalar. Known, accepted side effect: the Target Marker (a purely
  visual dot) no longer stays pixel-aligned with the true mouse position
  when Target Depth isn't 0 -- fix deferred, see "What's next".
- **Click Pose's own 350ms debounce delay removed when Double-Click Pose
  is disabled** -- every click used to wait the full disambiguation
  window even with nothing to disambiguate against. Also added a
  temporary "Diagnose" button (Saved Poses list-picker) for comparing a
  saved pose's Default-path vs. transition-path bone quaternions --
  turned out not to be needed for the thumb saga's resolution, left in
  place as a still-possibly-useful debugging aid.
- **Set the user's own real Copy Settings dump as the project's code
  defaults.** All 11 saved poses, Field Layout, Responsive Wrist Splay's
  real range/curve, Camera/Lighting, and all 4 click/hold trigger
  configs (chp->Point, rchp->Neutral - Bent Back, click->Open Palm,
  dblclick->ThumbsUp) now ship as the code default -- a fresh page load
  with no localStorage starts in exactly the configuration the user has
  actually been using. Required a real code change, not just data:
  `makeClickHoldPoseGroup()`/`makeClickPoseGroup()` previously shared ONE
  hardcoded default per field across both their instances (chp/rchp;
  click/dblclick) -- added an optional, backward-compatible `defaults`
  param so each of the 4 real instances can specify its own target
  pose/speed. `dp_*` Dev Panel chrome cosmetics deliberately left alone
  (live in the shared, do-not-fork `devpanel.js` engine). Verified live:
  cleared `localStorage`, hard-reloaded (caught and fixed a real stale-
  cache miss mid-verification -- a bare `/` navigation without a fresh
  top-level cache-bust served an old `index.html`), read every changed
  value back via `window.__debug` -- exact match, including the field
  correctly rebuilding to 255 hands (15x17).
- **Extended the idle-loop finger-curl refresh (above) from thumb-only to
  all 5 fingers**, after the user's phone retest showed the same problem
  plus "the other fingers are all also slightly uncurled." Direct
  skeleton inspection found every finger is a descendant of the wrist
  bone through its own "carpal" bone (rCarpal1-4) -- the earlier belief
  that only the thumb was parented to the wrist bone was wrong. See
  CHANGELOG.txt for the full account and verification.
- **Found and fixed the actual, final root cause: curl direction never
  rotated with the wrist.** The user confirmed the identical problem
  reproduces in HANDO (a separate codebase) -- ruling out every fix
  attempted so far and pointing at their shared curl-axis convention.
  `applyCurlToSkeleton()` computed curl/splay direction relative to the
  whole-hand's PRE-wrist orientation, never the wrist's own current
  bend/splay -- anatomically backwards, since every finger is a wrist-
  bone descendant. Fixed by reading the wrist bone's own current world
  rotation as the axis reference. Verified with a genuinely independent
  test: a curled finger's angle to the wrist stayed constant (78.006
  degrees) across a real 70-degree wrist rotation. Full regression suite
  still 0.0 degrees. See CHANGELOG.txt for the complete account.
- **CORRECTION, same day: switched the fix above to HANDO's own exact
  formula, after checking HANDO's concurrent fix for pose-export
  compatibility (direct request, since poses will be exported from
  HANDO).** The world-quaternion approach above and HANDO's own
  (independently-applied, same day) delta-from-rest approach measured an
  88.5-degree divergence for the same wrist state -- not equivalent, since
  `rHand`'s rest quaternion is far from identity. Switched to HANDO's
  exact technique; verified 0.0 degrees against 2 independent
  reconstructions of HANDO's own math, and the existing regression suite
  still 0.0 degrees.
- **Ported HANDO's "Tip-Only Curl"** (4 sliders, Index/Middle/Ring/Pinky,
  mirror of Base-Only Curl targeting the last joint) -- found missing
  entirely while checking HANDO compatibility, same failure mode as the
  earlier Base-Only Curl gap (would silently drop pose data on import).
  Verified in isolation: exactly 42.0 degrees on the tip joint only, 0.0
  on the other joints. See CHANGELOG.txt for the complete account of both.
- **Added git-tracked Save Settings** (`api/save-settings.js`, a Vercel
  serverless function ported from HANDO's own, writing through to
  `data/processed/dev-panel-settings.json` via GitHub's Contents API).
  `devPanel.js` already had the generic client engine shared workspace-
  wide, so only the serverless function + `main.js` wiring + a seeded
  settings file were needed. **Confirmed genuinely working in
  production**: a later push was rejected (non-fast-forward) because 3
  real auto-commits from actual live Save-button use had already landed
  on the remote -- merged cleanly. See CHANGELOG.txt for the full
  verification account.
- **Fixed the curl-axis math for real** (superseding the 2 same-day
  attempts above) via a direct handoff from a concurrent HANDO session --
  a conjugation, not a plain multiply, adapted for this project's own
  extra `wrapperQuat` layer; also caught and fixed a 2nd, self-introduced
  double-`baseQuat` bug along the way. Verified 0.0000 degrees using the
  handoff's own exact test methodology (finger-relative-to-wrist,
  wristSplay=0 vs. -50, every other value held constant). Also ported 2
  more real HANDO gaps found while re-checking for new sliders:
  `tipOnlyCurlThumb` and a full `midOnlyCurl{Thumb,Index,Middle,Ring,
  Pinky}` set (the 3rd and final joint-isolation slider). See
  CHANGELOG.txt for the complete account.
- **Added Camera presets + Lock Pan/Zoom + Max Extents** -- see
  "Currently working on" above and CHANGELOG.txt for the full account.
- **Palm Rotation Distance Curve/Range got the curve-graph + slider UI**
  (previously plain JSON text boxes), plus a new generic click-to-edit
  min/max mechanism applied to all 3 existing double-handle range-bar
  widgets in the codebase (Arm Length, Wrist Splay, and this new one) --
  click either handle's readout to type an exact value, Enter commits,
  Escape cancels. Verified live (v=233): typed values persist to `cfg`
  and the editor closes correctly. See CHANGELOG.txt's 2026-09-27 entry.

## What's next

**Awaiting the user's real-device retest of the Click+Hold mobile fix
on their actual Pixel 9a/Chrome (see "Currently working on")** -- the
Chrome-long-press-fires-contextmenu-and-cancels-pointer theory is based
on standard, documented Chrome/Android behavior, not a guess, but
genuinely unverified here; this sandbox's browser tool couldn't get a
clean live load of `main.js` this round (the project's own documented
network-truncation quirk), independent of whether the fix itself is
correct.

**Awaiting the user's real-device confirmation of the corrected curl-axis
math (see "Currently working on") -- the strongest evidence yet that this
saga is actually closed, but still not user-confirmed.** Every prior
"fix" in this saga was independently real and independently verified,
yet the reported symptom kept persisting -- so don't treat this entry as
settled just because the math now checks out against a trusted external
methodology (the HANDO handoff's own exact test). If the SAME problem
somehow persists even after this, the quaternion-comparison verification
approach itself needs reconsidering (a skinning/mesh issue independent
of bone rotation correctness, or something not yet considered) rather
than attempting a 4th formula.

**Camera presets/Lock Pan-Zoom/Max Extents not yet seen by the user** --
verified live by this session, but the Max Extents interaction model
was refined through several rounds of correction from worked examples,
not a spec the user reviewed directly; worth confirming it feels right
in actual use.

**Target Marker fix -- explicitly deferred by the user, do NOT implement
in isolation.** Direct instruction: "yeah i want that. but dont do that
right now. group it with the next changes i ask for." Give the Target
Marker its own position, driven by the TRUE raycast-to-actual-depth hit
(always pixel-perfect under the cursor), independent from `cursorTarget`
(which keeps driving the hands with the decoupled X/Y-depth behavior
noted in "Recently completed"). Only implement this once bundled with a
future batch of user-requested changes.

**Cursor-tracking sticking near the browser edge** -- user-reported,
not yet resolved. Direct measurement (`cursorTarget` sampled at
increasing NDC.x toward the true screen edge) found the underlying
raycast math moves smoothly and continuously all the way to NDC 0.9984
(the true last pixel) -- no code-level threshold or clamp found. Likely
either a physical mouse/monitor-edge limit (the OS cursor simply can't
move further once it reaches the edge of the user's own monitor) or an
interaction specific to the dev panel's screen position, not yet
isolated. Worth asking the user: which screen edge, is the dev panel
positioned near that edge, and does the issue persist with the panel
hidden ('D' key)?

**Per-hand Whole-Hand Rotation's own real visual feel with an actual
HANDO-imported pose** — verified quantitatively (exact-degree quaternion
checks against independently-computed references), not yet eyeballed
against one of the user's own real imported poses in a live browser.
Worth a direct visual confirmation now that the user has a way to test
it (any HANDO-imported pose with nonzero Whole-Hand Rotation, used as a
Click-Hold-Pose or Click-Pose target).

**Click Pose / Double-Click Pose's own real mouse feel** — verified via
synthetic `pointerup` event dispatch (correct phase sequence, correct
click-count disambiguation, correct target values applied), not an
actual mouse click in the browser. Worth a real click/double-click check
on live hardware, same caveat as Click Hold-Pose's own equivalent item
elsewhere in this file.

**Unresolved (needs a real debugging pass, not flagged for the user's
input — this one's on Claude):** `refreshSelectOptions('rchpTargetPose')`
throws inside devPanel.js's own `commit()`/`fillSelectOptions()`, isolated
via repeated single-key testing (calling it alone for `'chpTargetPose'`
always succeeds; alone for `'rchpTargetPose'` always throws; both controls
are structurally identical, same registration code path) but not actually
root-caused to a specific statement — every static read of `commit()`/
`fillSelectOptions()`/`findCtrl()`/`displayValue()` turned up nothing that
should behave differently between the 2 keys. Currently caught and logged
via a `safeRefreshSelectOptions()` wrapper rather than fixed at the root,
per direct mid-round instruction to stop verifying and push. Worth a
proper `debugger`-based investigation (not just `console.log` markers,
which got lost once in this same round behind a WebGL error flood in a
degraded tab) next time this file is touched — the underlying devPanel.js
issue could affect some other `select` control the same way, not just
this one.

Two open architecture/tuning decisions awaiting the user:
- **Reordering-flash residual pop**: accept it as an inherent limitation
  of render-order-based stacking, tune the smoothing rate further as a
  partial mitigation, or invest in a real alpha cross-fade.
- **Whole-Hand Rotation's own pivot** now differs from HANDO's own palm-
  center pivot once Hide Wrist/Arm Length is combined with it (see
  CODE_SUMMARY.txt's GOTCHAS) — flag if a closer-to-HANDO pivot feel
  matters enough to revisit.

Other open items worth the user's own confirmation:
- **Alternate Row Offset's axis** was implemented as the standard brick/
  hex-pattern reading (shift along the column axis) since "perpendicular
  direction" was ambiguous phrasing — flag if a Z-depth stagger was
  actually meant instead (a 1-line change).
- Real on-device mobile touch-drag/pinch feel, since this environment
  can't produce genuine touch events to verify against.
- **Click Hold-Pose's real mouse feel** — this session verified the
  underlying mechanism via `window.__debug` calls and synthetic
  `PointerEvent` dispatch (a real state-machine/interpolation check, not
  a UI-feel one); the actual click-and-hold experience (does the stagger
  feel right, does the default Transition/Retransition Speed of 400ms
  feel right, does a saved pose need to exist to even see it fire) hasn't
  been eyeballed on a live page. A "Target Pose" left as its default
  empty string does nothing when triggered (no matching saved pose) —
  worth trying it with a real saved pose once one exists.
- Default grid/spacing/toon/outline visual tuning, once seen at real size.
- **Pose is currently shared across every hand** ("for now," per the
  user's own phrasing) — per-hand pose variation/randomization would be a
  new, separately-scoped feature if wanted later, not something this
  round attempted.
- ~~The Saved-Poses-import/Pose-Preview feature added by the concurrent
  HANDO-side session hasn't been independently reviewed or tested~~ —
  update from that session itself (2026-09-13 20:07 EDT): now verified
  live (bone-quaternion comparison proving Use touches only the preview
  hand, never the field/cfg; 2 real bugs found and fixed, preview camera
  framing and preview lighting — see CHANGELOG.txt). OrbitControls on the
  preview canvas couldn't be end-to-end verified via this environment's
  synthetic pointer events (confirmed a sandbox limitation, not a bug —
  the thrown error came from inside OrbitControls' own pointerdown
  handler) — worth a real on-device drag check, same caveat as this
  project's other OrbitControls/touch items above.
- The 2 arm-length widgets' resync-from-Reset path (picking up a value
  devPanel.js's own Reset/Copy-restore writes directly into the hidden
  input without firing an event) is code-reviewed and pattern-matches the
  already-verified drag-commit path, but could NOT be directly observed
  firing in this session's own test environment (a pre-existing,
  documented tool quirk suspends `requestAnimationFrame` entirely when the
  Browser pane isn't displayed) — worth a real on-device Reset-button
  check.
- **The wrong-tab-on-load bug just fixed here (see Recently completed)
  lives in `devpanel.js`, which this project's own file map describes as
  "reused verbatim from HANDO."** The same bug almost certainly exists in
  HANDO's own copy of this file (and any other project sharing it) —
  hasn't been checked or ported back there; flag to the user or the
  relevant HANDO-side session if a fix there is wanted too.

## Open questions / blockers

**Loading Preview: shows on mobile in Dev mode (`?dev=1`/localhost) but
not in normal mode (bare production URL) -- unresolved, 2026-09-20.**
Leading hypothesis ("`loadingPreviewEnabled` differs between default
and saved") was directly checked and refuted -- both are `true` in
`main.js`'s own `def:` and in all 3 device blocks of
`dev-panel-settings.json`. No explicit `DEV_MODE` check gates the
Loading Preview build path in `main.js`; `restoreValuesForEveryVisitor()`
already runs identically for dev and normal visitors (a previously-
fixed, confirmed-correct historical bug). No replacement hypothesis has
been tested yet -- needs either a real mobile device/browser console
during an actual failure, or a narrower repro (exactly which URL form
was tested) to continue.
