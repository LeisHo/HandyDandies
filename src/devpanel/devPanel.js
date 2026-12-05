// Generic dev-panel engine -- implements CLAUDE.md's project-wide Section 12
// standard (12a-12h): gated visibility, resize/move/hide/collapse, Copy/Save/
// Reset, reorderable groups/settings, click-to-type auto-expanding sliders,
// and (12f) separate Desktop/Mobile/Landscape tabs where a setting is either
// shared across all 3 or independently valued per device. Adapted from DICKOCLICKO's
// reference implementation (index.html) -- same DOM/CSS class names (dp-*) so
// the CSS block in style.css can be reused near-verbatim; built via JS DOM
// construction here instead of static HTML since this is a multi-file Vite
// app, not a single-file page.
//
// Each control in a group's `controls` array may set `perDevice: true` to get
// an independent value per Desktop/Mobile/Landscape tab (§12f) -- omit/false
// for a value shared across all 3 (the default). `cfg` is a live,
// mutated-in-place plain object -- other modules import `{ cfg }` and read
// current values directly; cfg[key] always reflects the value for the ACTUAL
// running device (matchMedia), not whichever tab happens to be open in the
// panel for editing -- editing the "other" device's tab previews/stores a
// value for that device without touching what's currently on screen. cfg is
// populated from each control's own `def` regardless of DEV_MODE, so the
// tuned defaults apply for every visitor; DEV_MODE only gates whether the
// tuning UI itself is shown.

export const DEV_MODE = (
  location.protocol === 'file:' ||
  location.hostname === 'localhost' ||
  location.hostname === '127.0.0.1' ||
  new URLSearchParams(location.search).get('dev') === '1'
)

export const cfg = {}

let devGroups = []
let storageKeyPrefix = 'devPanel'
// Text Edit Mode (CLAUDE.md-adjacent, ported from TEMPLATE_DEV_PANEL.html's
// own "Enable Label Rename Mode" checkbox): while enabled, clicking a group
// title or a setting's label opens an inline rename instead of its normal
// action (collapse-toggle / nothing). `textOverrides` is keyed by the
// control's own stable `key` (or a group's own stable `dataset.key`, its
// original title) -- unlike the template, HANDO's rows/groups already carry
// a stable identity separate from their displayed text, so no DOM-based key
// lookup is needed the way the template's own getSectionKey/getDevLabelKey
// were for its static-HTML structure.
let textEditModeEnabled = false
let textOverrides = {}
// §12f-1: opt-in per control (`dynamicDevice: true` on its registration)
// live runtime toggles -- ported from TEMPLATE_DEV_PANEL.html's own
// [JS-4b0], adapted to this project's single-row-per-control shape (the
// template creates 3 SEPARATE DOM rows per device and mirrors between
// them; this project has exactly one row and 3 store slots already,
// per §12f, so "independent" here just means "this control's mobile/
// landscape store slot stops being overwritten by commit()'s own
// desktop-mirror branch," and "hidden" means the row's own DOM element
// is display:none while editingDevice !== 'desktop' -- see commit()'s
// dynamicDevice branch and refreshRowDisplaysForEditingTab()'s own
// visibility loop). Keyed by ctrl.key, same identity every other per-
// control map (numEls, textOverrides) already uses.
let devVisibility = {} // { [key]: boolean } -- default true (shown) when absent
let devIndependence = { mobile: {}, landscape: {} } // { [key]: boolean } -- default false (mirrors desktop) when absent
// CORRECTED 2026-09-27 -- direct report: "Click functions still dont work
// in non dev mode." Root cause: `applyStoredValues()` only ever iterates
// `devGroups`' CURRENT contents at the moment it's called -- for a
// dynamically-registered group (renderDynamicGroup(), HANDY DANDIES' own
// Custom Click Function architecture), that control doesn't exist in
// `devGroups` yet the first time `applyStoredValues()` runs (inside
// `restoreValuesForEveryVisitor()`, at BOOT, before the host has even had a
// chance to call `restoreCustomClickFunctions()` from `onRestore`) -- so its
// real saved value (e.g. a function's own Type/TargetPose/Enabled) is
// silently never applied; `renderDynamicGroup()`'s own seeding step then
// falls back to the control's hardcoded `def`, permanently. This was
// invisible in DEV_MODE only because `resetSettings()` (called once, at
// boot, but ONLY from the DEV_MODE-only panel-construction path -- see its
// own call site) does a 2nd full fetch+`applyStoredValues()` pass AFTER the
// custom controls have already been pushed into `devGroups` by the 1st
// pass's `onRestore` -- giving DEV_MODE visitors a 2nd chance non-DEV_MODE
// visitors never get. Fixing this by caching whatever `values` blob the
// most recent successful restore actually saw, so a LATER dynamic
// registration (renderDynamicGroup()) can look itself up in it directly,
// instead of only ever seeing whatever `applyStoredValues()` already
// iterated at that earlier moment.
// 2026-10-22 (dev mode startup): while the host is still building the panel's dynamic groups the panel is shown collapsed (.dp-building, header only) and Save is refused - a Save from a half-built panel is how settings were lost.
let panelBuilding = false
let afterPanelBuiltHook = null // set inside initDevPanel(): re-renders what needs the host's late rows (the hotkey badges of the custom click function controls)
export function setDevPanelBuilding(on) {
  const was = panelBuilding
  panelBuilding = !!on
  const p = document.getElementById('devPanel')
  if (p) p.classList.toggle('dp-building', panelBuilding)
  if (was && !panelBuilding && afterPanelBuiltHook) { try { afterPanelBuiltHook() } catch (err) { /* cosmetic */ } }
}
let lastRestoredValues = null // { desktop: {...}, mobile: {...}, landscape: {...} } | null
// "+ Add Group" no-selection placement -- ported from TEMPLATE_DEV_PANEL.html's
// own 2026-10-25 addDevGroup() rework (direct request: "When i click new
// group with a left click [no selection], place the group at the top of the
// group/subgroup I most recently interacted within"). Tracks the single
// `.dp-group` the user most recently "interacted with" -- no per-tab split
// needed here, unlike the template, since this project has ONE shared
// `groupsEl` for Desktop/Mobile/Landscape (see this file's own CLAUDE.md
// gotcha on why a template port is never a straight copy-paste). Updated by
// recordDevGroupInteraction() (below) on exactly 2 triggers, same as the
// template: (1) expanding a group (never collapsing -- see
// createGroupElement()'s own header click handler), (2) changing any
// setting living inside a group (see initDevPanel()'s own delegated
// input/change listener). Read by addGroupBtn's own click handler.
let lastInteractedDevGroup = null
// Host hook, set by initDevPanel() from opts.onDevVisibilityChanged (2026-
// 09-24, alongside onDeviceTabChanged) -- module-level rather than a
// closure over `opts`, since the 2 places that actually change
// devVisibility (buildRow()'s own row checkbox, createGroupElement()'s own
// group cascade checkbox) are both top-level functions defined BEFORE
// initDevPanel(), with no closure access to its own `opts` parameter.
let hostOnDevVisibilityChanged = null
// Same pattern as hostOnDevVisibilityChanged above -- commit()/syncValue()
// are both top-level functions defined before initDevPanel(), with no
// closure access to its own `opts` parameter. Added 2026-09-27 (direct
// need: a host wanting to know "did ANY control's real, applied value
// just change" -- e.g. to mark a paused render loop dirty -- generically,
// without individually wiring every control's own onChange). Fires from
// BOTH real paths a value can change through: commit() (a genuine live
// user edit) and syncValue() (a host-driven push, e.g. a Saved Preset's
// "Use" action, or a camera position synced FROM the live scene INTO the
// panel) -- between the two, every way `cfg`/the visible panel can change
// is covered.
let hostOnAnyValueChange = null
// Keys Undo/Redo must NOT touch unless the step being undone/redone was itself an edit of one of them (2026-10-06,
// direct request "don't remember camera settings unless changed by sliders"). The host (main.js) passes the live
// camera sliders: they follow the camera as you orbit/pan/zoom on the canvas, but a canvas drag is not an undo step,
// so restoring an older snapshot used to jump the camera back to where it was at your last panel click.
let hostUndoLiveKeys = []
let hostSanitizeOrder = null // (order) => order: the host may drop parts of a saved layout it rebuilds itself every load, before applyOrder() uses it
let hostOnSavedStateApplied = null // (state) => void: the host re-derives what depends on a whole saved state (default camera, item selector marks) after Use / Set Default
const numEls = {} // key -> { slider, numInput } | { type: 'color' } | { type: 'checkbox' }
// Set by initDevPanel()'s own saveSettings() closure (see its own comment) so
// the exported saveCurrentSettings() below can trigger a real persisted save.
let saveSettingsRef = null
// §12f: 3 device profiles, not 2 -- Landscape is a phone/tablet held
// sideways, a distinct profile from portrait Mobile, not merely a resize of
// it. DEVICES is the single source of truth every desktop/mobile-pair spot
// below loops over, so adding/renaming a device profile only ever touches
// this one array plus realDeviceClass()'s own classification logic.
const DEVICES = ['desktop', 'mobile', 'landscape']
const store = { desktop: {}, mobile: {}, landscape: {} } // per-device value store; shared controls are kept identical across all 3
let editingDevice = 'desktop' // which tab the panel UI is currently showing/editing
// Slider min/max bound lock toggle - ported from TEMPLATE_DEV_PANEL.html
// 2026-10-11, keyed "ctrlKey:min"/"ctrlKey:max". Session-only, matching
// this file's own pre-existing min/max bound labels (buildBoundLabel's
// own comment: "neither the ORIGINAL min/max nor a typed override is
// captured by Copy/Save") - the lock fits that same existing convention.
const lockedSliderBounds = new Set()
function isSliderBoundLocked(ctrlKey, kind) { return lockedSliderBounds.has(ctrlKey + ':' + kind) }
function setSliderBoundLocked(ctrlKey, kind, locked) {
  const key = ctrlKey + ':' + kind
  if (locked) lockedSliderBounds.add(key); else lockedSliderBounds.delete(key)
}

// Slider multi-select (Ctrl/Shift+click a value box) + batch value-set,
// CLAUDE.md §12x -- ported from HANDO (byte-shared lineage), itself
// ported from .claude/TEMPLATE_DEV_PANEL.html. Declared here, in this
// file's own established early module-level state block (NOT next to the
// functions that use it further down), per this project's own CLAUDE.md
// gotcha: a variable referenced by code called at top-level setup time
// throws "Cannot access before initialization" if declared later in the
// file, even though it would be perfectly safe inside an event listener --
// same real production outage this project already hit once. A plain
// slider's `.dp-num` box is an ALWAYS-present, always-editable <input>
// here (never a click-to-reveal span), so there's no "open an edit box"
// lifecycle to manage -- Ctrl/Shift-click toggles/range-selects the box
// itself; a plain click just focuses it natively, same as it always has.
// `.dp-num-primary` (added at creation, alongside the pre-existing
// `.dp-num`) distinguishes the TOP-LEVEL slider's own box from every OTHER
// `.dp-num` in this file (a min/max bound edit box, a multi-select-list
// row's own per-item box), so this feature never fires on those.
const dpSliderMultiSelect = new Set() // Set of .dp-num-primary <input> elements
let dpSliderMultiSelectAnchor = null
let dpSliderMultiSelectLastRange = null // {anchor, far: index in visibleDpSlidersInOrder()}
function dpSliderKeyFor(numInput) {
  const row = numInput.closest('.dp-row')
  return row ? row.dataset.key : null
}
function setDpSliderMultiSelected(numInput, on) {
  if (on) { dpSliderMultiSelect.add(numInput); numInput.classList.add('dp-multiselected') } else { dpSliderMultiSelect.delete(numInput); numInput.classList.remove('dp-multiselected') }
}
function clearDpSliderMultiSelect() {
  dpSliderMultiSelect.forEach((n) => setDpSliderMultiSelected(n, false))
  dpSliderMultiSelectAnchor = null
  dpSliderMultiSelectLastRange = null
}
// Every top-level slider box, in real DOM order (#dpGroups is this
// project's one shared container for every device, confirmed via grep --
// no per-tab root to scope this to, unlike the template).
function visibleDpSlidersInOrder() {
  const groupsEl = document.getElementById('dpGroups')
  if (!groupsEl) return []
  return Array.from(groupsEl.querySelectorAll('.dp-num-primary')).filter((n) => n.offsetParent !== null)
}
function applyDpSliderShiftRange(fromInput, toInput) {
  const order = visibleDpSlidersInOrder()
  const anchorIdx = order.indexOf(fromInput), newIdx = order.indexOf(toInput)
  if (anchorIdx === -1 || newIdx === -1) { setDpSliderMultiSelected(toInput, true); return }
  if (dpSliderMultiSelectLastRange && dpSliderMultiSelectLastRange.anchor === fromInput) {
    const prevFar = dpSliderMultiSelectLastRange.far
    const spanLo = Math.min(anchorIdx, prevFar), spanHi = Math.max(anchorIdx, prevFar)
    if (newIdx >= spanLo && newIdx <= spanHi && newIdx !== prevFar) {
      // Shrink: the new target lies inside the range the last Shift-click
      // from this SAME anchor created -- deselect from just past the new
      // target out to the old far edge ("a shift-click in reverse").
      const deselLo = (prevFar > anchorIdx) ? newIdx + 1 : prevFar
      const deselHi = (prevFar > anchorIdx) ? prevFar : newIdx - 1
      if (deselLo <= deselHi) order.slice(deselLo, deselHi + 1).forEach((n) => setDpSliderMultiSelected(n, false))
      dpSliderMultiSelectLastRange.far = newIdx
      return
    }
  }
  const lo = Math.min(anchorIdx, newIdx), hi = Math.max(anchorIdx, newIdx)
  order.slice(lo, hi + 1).forEach((n) => setDpSliderMultiSelected(n, true))
  dpSliderMultiSelectLastRange = { anchor: fromInput, far: newIdx }
}
// Guarantees the batch applies on blur/Enter even when native 'change'
// wouldn't fire on its own -- the direct-type keyboard path (below) pre-
// seeds .value before focus, so if the user commits without typing
// further, the value never actually changes AFTER focus began, and native
// 'change' silently never fires. Harmless/idempotent if 'change' also
// fires separately (the normal click-then-retype case).
function armDpSliderBatchCommit(primaryInput) {
  function onBlur() {
    primaryInput.removeEventListener('blur', onBlur)
    if (dpSliderMultiSelect.size < 2 || !dpSliderMultiSelect.has(primaryInput)) return
    const val = primaryInput.value
    dpSliderMultiSelect.forEach((other) => {
      if (other === primaryInput) return
      const entry = numEls[dpSliderKeyFor(other)]
      if (entry && entry.apply) entry.apply(val)
    })
  }
  primaryInput.addEventListener('blur', onBlur)
}
function setupDpSliderMultiSelect() {
  document.addEventListener('mousedown', (e) => {
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && e.target.closest('.dp-num-primary')) e.preventDefault()
  })
  document.addEventListener('click', (e) => {
    const numInput = e.target.closest('.dp-num-primary')
    if (!numInput) {
      if (dpSliderMultiSelect.size) clearDpSliderMultiSelect()
      return
    }
    const alreadySelected = dpSliderMultiSelect.has(numInput)
    if (e.ctrlKey || e.metaKey) {
      setDpSliderMultiSelected(numInput, !alreadySelected)
      dpSliderMultiSelectAnchor = numInput
      e.preventDefault()
      return
    }
    if (e.shiftKey) {
      if (dpSliderMultiSelectAnchor && dpSliderMultiSelectAnchor !== numInput) {
        applyDpSliderShiftRange(dpSliderMultiSelectAnchor, numInput)
      } else {
        setDpSliderMultiSelected(numInput, true)
      }
      dpSliderMultiSelectAnchor = numInput
      e.preventDefault()
      return
    }
    if (dpSliderMultiSelect.size && !alreadySelected) clearDpSliderMultiSelect()
    dpSliderMultiSelectAnchor = numInput
    armDpSliderBatchCommit(numInput)
  })
  document.addEventListener('keydown', (e) => {
    if (dpSliderMultiSelect.size === 0) return
    const ae = document.activeElement
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return
    if (!/^[0-9.\-]$/.test(e.key)) return
    let anchor = dpSliderMultiSelectAnchor
    if (!anchor || !dpSliderMultiSelect.has(anchor)) anchor = Array.from(dpSliderMultiSelect)[0]
    if (!anchor) return
    e.preventDefault()
    anchor.value = e.key
    armDpSliderBatchCommit(anchor)
    anchor.focus()
    const len = String(anchor.value).length
    try { anchor.setSelectionRange(len, len) } catch (err) { /* not supported on every input type/browser */ }
  })
}

function round(v, d) {
  const m = Math.pow(10, d)
  return Math.round(v * m) / m
}

function settingsKey() { return `${storageKeyPrefix}.devSettings` }
// Startup profiling (2026-10-04) -- only active with `?debugTiming=1`; pushes
// {label, ms, ...} entries onto window.__dpProfile so a slow restore can be
// broken down from the live page without a debugger. No-op otherwise.
const DP_PROFILE = typeof location !== 'undefined' && /[?&]debugTiming=1/.test(location.search)
// Records a stage that spans an await (dpTime only wraps synchronous work): ?debugTiming=1 -> window.__dpProfile.
function dpMark(label, t0) { if (DP_PROFILE) (window.__dpProfile = window.__dpProfile || []).push({ label, atMs: Math.round(t0), ms: Math.round(performance.now() - t0) }) }
function dpTime(label, fn) {
  if (!DP_PROFILE) return fn()
  const t0 = performance.now()
  try { return fn() } finally {
    (window.__dpProfile = window.__dpProfile || []).push({ label, atMs: Math.round(t0), ms: Math.round(performance.now() - t0) })
  }
}
function geomKeyPrefix() { return `${storageKeyPrefix}.devPanelGeom.` }
function savedStatesKey() { return `${storageKeyPrefix}.devSavedStates` }
// Landscape vs. Mobile is an orientation call, not a separate breakpoint --
// CLAUDE.md's own §12f text doesn't specify an exact rule, so this is a
// disclosed judgment call (matching ADA BATHROOM/DICKOCLICKO's own same-
// week choice for this exact generalization): once the viewport's SHORTER
// dimension drops under 768px, it's a phone/tablet-scale device -- Mobile
// if it's currently taller than wide (portrait), Landscape if wider than
// tall. A screen where even the shorter dimension is >=768px is Desktop
// regardless of aspect ratio.
//
// CORRECTED 2026-09-21 -- the pure-dimension version above misclassified a
// perfectly ordinary desktop browser window as Landscape the instant its
// height dropped under 768px (a non-maximized window, a laptop screen with
// browser chrome eating vertical space, a 1280x720-class viewport -- all
// completely normal on a mouse-driven desktop, none of them a phone/tablet).
// Confirmed live on the real Vercel deployment at a plain 1280x720 desktop
// viewport: `document.documentElement.clientWidth/clientHeight` read a
// correct, real 1280x720 (not a misread), yet the Landscape tab showed
// active -- because 720 < 768 tripped the old threshold on a real desktop.
// Mobile/Landscape should mean an actual touch-oriented device, not merely
// "a window that happens to be short" -- gate on touch/coarse-pointer
// capability first, and only fall through to the dimension-based
// orientation call for a device that's actually touch-capable. A mouse-
// driven desktop now stays 'desktop' regardless of window height; a real
// phone/tablet (touch-capable, under the breakpoint) still gets Mobile vs.
// Landscape exactly as before.
// 2026-12-05: only the PRIMARY pointer decides. navigator.maxTouchPoints is also > 0 on a mouse-driven PC with a touchscreen (this user's reports 2), so a desktop window under 768 px tall was classified
// Landscape and got the Landscape field (3 columns). maxTouchPoints is only the fallback for a browser without matchMedia.
function isTouchCapableDevice() {
  if (window.matchMedia) return window.matchMedia('(pointer: coarse)').matches
  return navigator.maxTouchPoints > 0
}
// The value the last settings restore held for `key` (this device first, then Desktop), or undefined. A host that builds controls AFTER the restore (main.js: custom click function groups) uses it to build them in the right shape.
export function peekRestoredValue(key) {
  const v = lastRestoredValues
  if (!v) return undefined
  const own = v[realDeviceClass()]
  if (own && own[key] !== undefined) return own[key]
  return v.desktop ? v.desktop[key] : undefined
}
export function realDeviceClass() {
  const w = window.innerWidth, h = window.innerHeight
  if (!isTouchCapableDevice() || Math.min(w, h) >= 768) return 'desktop'
  return w > h ? 'landscape' : 'mobile'
}
function currentGeomKey() { return geomKeyPrefix() + realDeviceClass() }

function el(tag, className, attrs) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (attrs) Object.entries(attrs).forEach(([k, v]) => { node[k] = v })
  return node
}

function findCtrl(key) {
  for (const group of devGroups) {
    const ctrl = group.controls.find((c) => c.key === key)
    if (ctrl) return ctrl
  }
  return null
}

// Direct request 2026-09-20 ("I want every settings group (and
// independent settings) to have their own checkbox... Look at
// ClickoDicko/Clicko - they do it right"). CLICKO's own dev panel makes
// its "Show in Mobile/Landscape" system UNIVERSAL -- every row gets it
// automatically, not opt-in per control (see its own
// injectRowDeviceCheckboxes()). This project's `dynamicDevice` used to
// be a plain opt-in flag (`c.dynamicDevice = true`, set by
// withDynamicDevice() only on the control arrays that asked for it --
// Field Layout/Camera/Lighting/etc. never got it at all, which is
// exactly the gap the user reported: "If i uncheck a box in desktop
// tab, the settings group is still visible... in the mobile and
// landscape tab" for groups this checkbox never existed on in the
// first place). `isDynamicDeviceCtrl()` flips this to a DEFAULT: any
// control is dynamicDevice-eligible UNLESS it's `perDevice` (a
// genuinely different, pre-existing, incompatible concept -- fully
// independent per-device values, no "mirror unless independent"
// semantics) or one of the 4 types that never rendered this checkbox
// (text/list-picker/multi-select/button, same exclusion buildRow()
// already applied) or explicitly opted out via `dynamicDevice: false`
// (an escape hatch, not currently used by any control, kept for a
// future one that genuinely needs to be exempt). Every one of this
// function's 4 call sites (commit(), buildRow(), the group-cascade
// descendant walk, refreshRowDisplaysForEditingTab()) reads this
// instead of the raw `ctrl.dynamicDevice` flag now.
const NO_DYNAMIC_DEVICE_TYPES = ['text', 'list-picker', 'multi-select', 'button']
// 2026-10-20 (direct report: startup sequence settings did not stay individual to Desktop and Mobile with the Independent boxes ticked). The curve / range controls (type 'text', a JSON string drawn as a widget) were excluded
// from device independence with the other non-uniform types, so every curve and Min / Max range was one value shared by all three devices whatever the boxes said. A text control whose key ends in Curve or Range is a
// curve widget and now takes part like any other control; other text controls (lists, bookkeeping JSON) stay shared.
function isCurveTextCtrl(ctrl) { return ctrl.type === 'text' && /(Curve|Range)$/.test(ctrl.key) }
function isDynamicDeviceCtrl(ctrl) {
  if (ctrl.perDevice) return false
  if (NO_DYNAMIC_DEVICE_TYPES.includes(ctrl.type) && !isCurveTextCtrl(ctrl)) return false
  return ctrl.dynamicDevice !== false
}
// Visibility-only checkbox (direct request 2026-10-14, Camera group): a perDevice control keeps its own value per device (so it has no Independent checkbox), but can opt into the Show in Mobile/Landscape checkbox with
// `visibilityToggle: true` - unchecked, its row is hidden on the Mobile / Landscape tabs. Also counted by the group header's own Show in Mobile/Landscape cascade checkbox.
function isVisibilityToggleCtrl(ctrl) { return !!ctrl.perDevice && !!ctrl.visibilityToggle && !NO_DYNAMIC_DEVICE_TYPES.includes(ctrl.type) }
export function isDevRowVisible(key) { return devVisibility[key] !== false }
// Thin setter mirroring setDevTextOverride()'s own pattern -- a host
// occasionally needs to set a KNOWN, already-decided Show-in-Mobile/
// Landscape state programmatically (e.g. a new instance of something
// defaulting hidden until explicitly shown), not simulate a checkbox
// click. Does not touch the DOM -- call refreshRowDisplaysForEditingTab()
// afterward to refresh visible chrome, same as any other devVisibility
// change.
export function setDevVisibility(key, value) { devVisibility[key] = value }
// Category-aware default (added 2026-09-17, matching the template's own
// "UNIVERSAL" correction the same day): when nothing's been explicitly
// toggled yet for this tab/control, default to the control's OWN
// pre-existing `perDevice` flag rather than a blanket `false` -- a
// control that was already `perDevice: true` (genuinely independent per
// device already) stays independent by default, so opting an EXISTING
// control into dynamicDevice never silently starts mirroring Desktop
// over its already-saved, already-different Mobile/Landscape values. A
// control that was already shared (`perDevice` falsy) defaults to
// mirrored, which is a no-op for it (all 3 devices already hold the
// same value). Takes `ctrl` (not a bare key) specifically so this
// default has the control's own `perDevice` flag to read.
// A curve / range text control that was never ticked on its own follows its on/off box (StartTimeRange -> StartTimeCurveEnabled, SpeedCurveRange -> SpeedCurveEnabled, EasingCurve -> EasingCurveEnabled, ...), so a group
// whose boxes were already ticked keeps its curves independent without ticking each again. An explicit entry (from its own box or a group box) always wins.
function curveGateCtrl(ctrl) {
  const k = ctrl.key, base = k.replace(/Tween/, '')
  const cands = [k, base].flatMap((s) => [s.replace(/(Curve)?Range$/, 'CurveEnabled'), s.replace(/Curve$/, 'CurveEnabled')])
  for (const c of cands) { if (c === k) continue; const g = findCtrl(c); if (g) return g }
  return null
}
// A curve and its Min / Max range are two controls drawn as one widget (sphereRadiusCurve + sphereRadiusRange, <p>SpeedCurve + <p>SpeedCurveRange, ...). 2026-10-20 (direct report: with Independent from Desktop ticked, editing a curve on the
// Mobile tab still changed Desktop - only the curve's Min / Max row had been ticked, and the curve itself still mirrored Desktop): the two are one unit, so ticking either one covers both.
function curvePartnerCtrl(ctrl) {
  if (!isCurveTextCtrl(ctrl)) return null
  const k = ctrl.key
  const cands = /Range$/.test(k) ? [k.replace(/Range$/, 'Curve'), k.replace(/Range$/, '')] : [k + 'Range', k.replace(/Curve$/, 'Range')]
  for (const c of cands) { if (c === k) continue; const p = findCtrl(c); if (p && isCurveTextCtrl(p)) return p }
  return null
}
function isDevRowIndependent(tab, ctrl) {
  const explicit = devIndependence[tab] && devIndependence[tab][ctrl.key]
  if (explicit !== undefined) return !!explicit
  if (isCurveTextCtrl(ctrl)) {
    const partner = curvePartnerCtrl(ctrl)
    const pe = partner && devIndependence[tab] && devIndependence[tab][partner.key]
    if (pe !== undefined) return !!pe
    const g = curveGateCtrl(ctrl)
    const ge = g && devIndependence[tab] && devIndependence[tab][g.key]
    if (ge !== undefined) return !!ge
  }
  return !!ctrl.perDevice
}
const otherDynamicDeviceTab = (tab) => (tab === 'mobile' ? 'landscape' : 'mobile')

// Writes a value into the store (both device slots if the control is
// shared) and, only when the change is actually visible on the CURRENT real
// device, updates the live `cfg` and fires the control's onChange.
function commit(ctrl, v) {
  if (isDynamicDeviceCtrl(ctrl)) {
    // §12f-1: no separate per-device DOM rows to mirror between (unlike
    // the template) -- store[d][key] IS the single source of truth for
    // device `d`, so "mirror" here just means writing the SAME value
    // into every non-independent device's own slot directly, and "a
    // mobile/landscape edit while non-independent" is redirected to
    // desktop's own slot (which then re-mirrors to the OTHER device,
    // matching the template's "editing a non-independent row edits
    // Desktop" semantics) rather than left to silently diverge.
    if (editingDevice === 'desktop') {
      store.desktop[ctrl.key] = v
      ;['mobile', 'landscape'].forEach((d) => { if (!isDevRowIndependent(d, ctrl)) store[d][ctrl.key] = v })
    } else if (isDevRowIndependent(editingDevice, ctrl)) {
      store[editingDevice][ctrl.key] = v
    } else {
      store.desktop[ctrl.key] = v
      store[editingDevice][ctrl.key] = v
      const other = otherDynamicDeviceTab(editingDevice)
      if (!isDevRowIndependent(other, ctrl)) store[other][ctrl.key] = v
    }
    // onChange/cfg should only fire when the write above actually landed
    // in the REAL device's own store slot -- checked directly (did
    // store[realDeviceClass()] end up holding the value we just wrote),
    // not via a hardcoded "'desktop' unless independent" guess. CORRECTED
    // 2026-09-21 (direct report: "when I open the app in a mobile phone
    // ... change the mode to sequence, the [Sequence] drop down ... is
    // not available" -- the target device really was mobile, editing its
    // OWN Mode select on its OWN Mobile tab). The old `changedOn` guess
    // only ever resolved to 'desktop' for a non-independent control
    // (matching realDeviceClass() only on an actual desktop machine) or
    // to `editingDevice` for an independent one -- so a REAL mobile
    // phone, sitting on its own native Mobile tab, editing a MIRRORED
    // (non-independent) control, always failed this check (`'desktop' ===
    // 'mobile'` is false) even though `store.mobile[key]` was correctly
    // written to `v` two lines above -- silently skipping `cfg`/onChange`
    // (e.g. Mode's own onChange, which is what actually toggles Target
    // Pose vs. Sequence-selector row visibility) despite the value being
    // saved correctly. The direct check below is correct for every branch
    // above by construction: it doesn't matter WHICH branch ran, only
    // whether the real device's own slot ended up holding `v`.
    const real = realDeviceClass()
    if (store[real][ctrl.key] === v) {
      cfg[ctrl.key] = v
      if (ctrl.onChange) ctrl.onChange(v)
      if (hostOnAnyValueChange) hostOnAnyValueChange(ctrl.key, v)
    }
    return
  }
  if (ctrl.perDevice) {
    store[editingDevice][ctrl.key] = v
  } else {
    DEVICES.forEach((d) => { store[d][ctrl.key] = v })
  }
  if (!ctrl.perDevice || editingDevice === realDeviceClass()) {
    cfg[ctrl.key] = v
    if (ctrl.onChange) ctrl.onChange(v)
    if (hostOnAnyValueChange) hostOnAnyValueChange(ctrl.key, v)
  }
}

// Repopulates one row's displayed value from the store for `device`, without
// committing/firing onChange -- used when switching tabs or loading a Reset,
// where the value shown needs to change but nothing should fire live effects
// unless it's actually the real device's own value.
function displayValue(ctrl, v) {
  const entry = numEls[ctrl.key]
  if (!entry) return
  if (ctrl.type === 'color') {
    const input = document.querySelector(`.dp-row[data-key="${CSS.escape(ctrl.key)}"] input[type=color]`)
    if (input) input.value = v
  } else if (ctrl.type === 'checkbox') {
    const input = document.querySelector(`.dp-row[data-key="${CSS.escape(ctrl.key)}"] input[type=checkbox]`)
    if (input) input.checked = v
  } else if (ctrl.type === 'text') {
    if (entry.input) entry.input.value = v
  } else if (ctrl.type === 'list-picker') {
    entry.items = (v || []).slice()
    // Startup: every item-selector list's own groups begin collapsed. The
    // first non-empty value applied to a picker is its startup restore, so
    // collapse all of its groups (and nested subgroup paths) once, here.
    // Later refreshes (Reset, tab switch) keep the user's own expand/collapse
    // state via collapsedGroups, same as before.
    if (!entry.startupCollapseApplied && entry.items.length) {
      entry.startupCollapseApplied = true
      entry.items.forEach((item) => {
        if (!item.group) return
        const segs = item.group.split(LP_GROUP_PATH_SEP)
        for (let i = 1; i <= segs.length; i++) entry.collapsedGroups.add(segs.slice(0, i).join(LP_GROUP_PATH_SEP))
      })
    }
    entry.selectedItem = null
    // Multi-select is equally invalidated by an externally-driven refresh
    // -- same reasoning as selectedItem directly above (added 2026-09-15
    // alongside shift-click multi-select).
    entry.multiSelected = new Set()
    entry.selectAnchor = null
    // Same reasoning again for groupOrder (the "new group goes to the
    // top" priority list) -- a fresh external value has no meaningful
    // creation-order history to preserve.
    entry.groupOrder = []
    // A pending (still-empty) group only exists in this render's own
    // in-memory state -- an externally-driven value refresh (Reset, tab
    // switch, remote restore) is a new source of truth, so anything not
    // backed by a real item's own .group field is correctly dropped here,
    // matching renderListPickerRows()'s own documented "doesn't survive a
    // reload while empty" behavior. Collapsed state is likewise session-
    // local (not persisted), so it isn't reset here -- keeping a group's
    // current expand/collapse across a background resync is the more
    // useful default and costs nothing since it just reads from the Set.
    entry.pendingGroups = []
    renderListPickerRows(entry)
  } else if (ctrl.type === 'select') {
    fillSelectOptions(ctrl, entry.select, v)
  } else if (ctrl.type === 'multi-select') {
    entry.values = (v || []).slice()
    renderMultiSelectRows(entry)
  } else if (entry.slider) {
    if (v > parseFloat(entry.slider.max)) entry.slider.max = v
    if (v < parseFloat(entry.slider.min)) entry.slider.min = v
    entry.slider.value = v
    entry.numInput.value = round(v, 3)
  }
}

// Pushes a value the HOST APP derived on its own (not from a user edit --
// e.g. a camera position tracked every frame from mouse-driven orbit/pan/
// zoom) into the store, live `cfg`, and the visible row, WITHOUT calling
// onChange -- the host is already the source of truth for that value, so
// firing onChange back at it would be redundant, and could even fight it
// (a live-tracked slider re-triggering the very code that's already
// setting it). Skips silently while the row's own input has focus, so it
// doesn't fight a user mid-drag/mid-type on that same control.
export function syncValue(key, v) {
  const ctrl = findCtrl(key)
  if (!ctrl) return
  const entry = numEls[key]
  if (entry && (document.activeElement === entry.slider || document.activeElement === entry.numInput)) return
  if (ctrl.perDevice) {
    if (editingDevice !== realDeviceClass()) return // don't clobber the OTHER device's own tab while it's being edited
    store[editingDevice][key] = v
  } else {
    DEVICES.forEach((d) => { store[d][key] = v })
  }
  cfg[key] = v
  displayValue(ctrl, v)
  if (hostOnAnyValueChange) hostOnAnyValueChange(key, v)
}

// Per-device access for a host action that targets a specific device's tab (2026-10-16, direct request: a Default set on the Mobile tab must be Mobile's own and not touch Desktop's). getEditingDevice() = the tab the panel is
// showing; getDeviceValue() reads a device's own stored value; setDeviceValue() writes ONE device's slot of a perDevice control (every slot of a shared one), updates cfg when that device is the real one, and refreshes
// the row when its tab is the one showing. It fires no onChange - the host decides what is live.
export function getEditingDevice() { return editingDevice }
export function getDeviceValue(device, key) { return store[device] ? store[device][key] : undefined }
export function setDeviceValue(device, key, v) {
  const ctrl = findCtrl(key)
  if (!ctrl || !store[device]) return false
  if (ctrl.perDevice) store[device][key] = v
  else DEVICES.forEach((d) => { store[d][key] = v })
  if (!ctrl.perDevice || device === realDeviceClass()) cfg[key] = v
  if (!ctrl.perDevice || device === editingDevice) displayValue(ctrl, v)
  return true
}

// Rebuilds entry.items (order + each item's .group) from the LIVE DOM after
// a drag-drop -- see setupReorder()'s own onDrop param. Ungrouped items
// (sitting directly in entry.ungroupedBody) always serialize first, then
// each .dp-lp-group in its current DOM order contributes its own rows with
// .group set to that group's name. Item identity is tracked via each row's
// own row.__item reference (set at render time), not by index -- indices
// are exactly what a reorder invalidates.
const LP_GROUP_PATH_SEP = '/'
// An import that brings nested groups (items whose .group is a path "A/B") overrides how the target list is organized (2026-10-19, direct request: "groups that were not previously nested in another group should become nested
// if the new import says so"). The imported items carry their own paths; this re-parents the groups ALREADY in the list: every non-root segment of an imported path (the "B" of "A/B", the "C" of "A/B/C") names a group that
// lives under its parent, so an existing TOP-LEVEL group of that name - with everything in it, subgroups included - moves under that parent too. importedGroupPaths = the .group values of the imported items.
export function nestImportedGroups(items, importedGroupPaths) {
  const renames = new Map() // 'B' -> 'A/B'
  ;(importedGroupPaths || []).forEach((path) => {
    const segs = String(path || '').split(LP_GROUP_PATH_SEP).filter(Boolean)
    for (let i = 1; i < segs.length; i++) { if (!renames.has(segs[i])) renames.set(segs[i], segs.slice(0, i + 1).join(LP_GROUP_PATH_SEP)) }
  })
  if (!renames.size) return items
  return items.map((it) => {
    if (!it || !it.group) return it
    for (const [leaf, full] of renames) {
      if (it.group === leaf) return { ...it, group: full }
      if (it.group.startsWith(leaf + LP_GROUP_PATH_SEP)) return { ...it, group: full + it.group.slice(leaf.length) }
    }
    return it
  })
}
//
// A group's full identity is a "/"-joined path (LP_GROUP_PATH_SEP) stored
// directly in item.group -- "Parent" for a top-level group, "Parent/Child"
// for a group nested inside it, to ANY depth ("A/B/C/D", unlimited nesting as of
// 2026-10-19): it keeps this a flat string on each item rather than a second,
// separately-persisted tree structure to keep in sync).
function syncListPickerFromDom(entry) {
  const items = []
  const pending = []
  Array.from(entry.ungroupedBody.querySelectorAll(':scope > .dp-list-picker-row')).forEach((r) => {
    const it = r.__item
    if (!it) return
    delete it.group
    items.push(it)
  })
  // UNLIMITED nesting (2026-10-19, direct request: "make sure that infinite nesting is possible"; ported from HANDO): walk() reads one group's own body at its FULL "/"-joined path, any depth. A group with neither
  // rows nor child groups is a bare empty shell, tracked in `pending` (it still renders, but is not persisted while empty).
  // Every group's path is what the DOM says it is NOW: g.__groupName is the path as of the LAST RENDER and a drag does not re-render, so a group dragged out of / into another one still carried its old path (items kept
  // living, invisibly, under the old parent and went with it when that parent was deleted). enter() brings __groupName up to date and the collapsed state follows a group to its new path.
  const pathChanges = new Map()
  function walk(container, path) {
    const directRows = Array.from(container.querySelectorAll(':scope > .dp-list-picker-row'))
    directRows.forEach((r) => {
      const it = r.__item
      if (!it) return
      it.group = path
      items.push(it)
    })
    const childGroups = Array.from(container.querySelectorAll(':scope > .dp-lp-group'))
    if (directRows.length === 0 && childGroups.length === 0) pending.push(path)
    childGroups.forEach((g) => enter(g, path + LP_GROUP_PATH_SEP + g.__groupName.split(LP_GROUP_PATH_SEP).pop()))
  }
  function enter(g, newPath) {
    if (g.__groupName !== newPath) pathChanges.set(g.__groupName, newPath)
    g.__groupName = newPath
    walk(g.querySelector(':scope > .dp-lp-group-body'), newPath)
  }
  Array.from(entry.listEl.querySelectorAll(':scope > .dp-lp-group')).forEach((g) => enter(g, g.__groupName.split(LP_GROUP_PATH_SEP).pop()))
  if (pathChanges.size) {
    const remap = (pth) => (pathChanges.has(pth) ? pathChanges.get(pth) : pth)
    entry.collapsedGroups = new Set(Array.from(entry.collapsedGroups).map(remap))
    entry.selectedGroups = new Set(Array.from(entry.selectedGroups).map(remap))
  }
  entry.items = items
  entry.pendingGroups = pending
  // entry.groupOrder (the "place a new group at the top" priority list,
  // added 2026-09-15) is cleared entirely here -- the user just manually
  // dragged a group to a new position, so THIS DOM order (now baked into
  // items'/pending's own array order above) is the new source of truth;
  // leaving any stale creation-order priority in place would silently
  // re-impose it on top of the user's own drag the next time this picker
  // re-renders for any unrelated reason (a Save/Delete elsewhere, a tab
  // switch, etc).
  entry.groupOrder = []
  commit(entry.ctrl, entry.items)
}

// Renders one item row (used both for ungrouped items and items inside a
// group body) -- click toggles selection (tracked by object reference,
// entry.selectedItem, not index, since drag-reorder makes indices
// unstable); the small drag handle is a SEPARATE hit-target from the rest
// of the row (setupReorder only starts a drag from '.dp-lp-row-handle'),
// so tapping the row body still just selects it.
// ctrl.isDefault(item) / ctrl.isInUse(item) (2026-10-15, direct request: the item selectors did not show which item is the default or is in use): optional host callbacks. The default item gets a left accent bar and "(default)", the one
// matching what is live right now gets "(in use)". A callback that throws counts as false (a host value it reads may not exist yet while the panel is first built); refreshListPickerMarks() re-evaluates them without redrawing the list.
function listPickerMarks(entry, item) {
  const c = entry.ctrl
  let d = false, u = false
  try { if (c.isDefault) d = !!c.isDefault(item) } catch (e) { d = false }
  try { if (c.isInUse) u = !!c.isInUse(item) } catch (e) { u = false }
  let w = ''
  try { if (c.itemWarn) w = c.itemWarn(item) || '' } catch (e) { w = '' }
  return { d, u, w, text: (u ? '  (in use)' : '') + (d ? '  (default)' : '') }
}
function listPickerRowLabel(entry, item, marks) { return item.name + marks.text + (entry.ctrl.itemBadge ? (entry.ctrl.itemBadge(item) || '') : '') }
function refreshListPickerMarks(entry) {
  if (!entry || !entry.listEl || (!entry.ctrl.isDefault && !entry.ctrl.isInUse && !entry.ctrl.itemWarn)) return
  entry.listEl.querySelectorAll('.dp-list-picker-row').forEach((row) => {
    const item = row.__item
    if (!item) return
    const m = listPickerMarks(entry, item)
    row.classList.toggle('dp-list-picker-row-default', m.d)
    row.classList.toggle('dp-list-picker-row-inuse', m.u)
    row.classList.toggle('dp-list-picker-row-conflict', !!m.w)
    if (m.w) row.title = m.w; else if (row.title && row.dataset.warnTitle === '1') row.removeAttribute('title')
    row.dataset.warnTitle = m.w ? '1' : ''
    const lab = row.querySelector('.dp-lp-row-label')
    const text = listPickerRowLabel(entry, item, m)
    if (lab && lab.textContent !== text) lab.textContent = text
  })
}
export function refreshListPickerMarksByKey(key) {
  const entry = numEls[key]
  if (entry && entry.type === 'list-picker') refreshListPickerMarks(entry)
}
function renderListPickerItemRow(entry, item) {
  const marks = listPickerMarks(entry, item)
  const row = el('div', 'dp-list-picker-row'
    + (item === entry.selectedItem ? ' dp-list-picker-row-selected' : '')
    + (entry.multiSelected.has(item) ? ' dp-list-picker-row-multi-selected' : '')
    + (marks.d ? ' dp-list-picker-row-default' : '')
    + (marks.u ? ' dp-list-picker-row-inuse' : '')
    + (marks.w ? ' dp-list-picker-row-conflict' : ''))
  if (marks.w) { row.title = marks.w; row.dataset.warnTitle = '1' }
  row.appendChild(el('span', 'dp-lp-row-handle', { textContent: '⠿' }))
  // Export checkbox -- opt-in per control (ctrl.exportable), so only a
  // picker that actually wants cross-project export (HANDO's own
  // savedPoses, for exporting into HANDY DANDIES) grows this UI; every
  // other picker (Cameras/Lighting/Toon/Tween Sequences, and HANDY
  // DANDIES' own savedPoses, which only ever IMPORTS) renders unchanged.
  // Checked state lives in entry.exportChecked (a Set of item object
  // references, like entry.selectedItem/collapsedGroups) rather than on
  // the item itself -- it's transient UI state, not something that should
  // ever get serialized into the saved/exported data.
  if (entry.ctrl.exportable) {
    const checkbox = el('input', 'dp-lp-export-checkbox', { type: 'checkbox', checked: entry.exportChecked.has(item) })
    checkbox.addEventListener('click', (e) => e.stopPropagation())
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) entry.exportChecked.add(item)
      else entry.exportChecked.delete(item)
      refreshExportCheckboxAncestors(row, entry)
    })
    row.appendChild(checkbox)
  }
  // ctrl.itemToggle { isOn(item), setOn(item, on) } (2026-10-14): an on / off checkbox on the left of every item (and of every group, see buildGroupHeader()), driven by the host so it can mirror a setting that lives elsewhere.
  if (entry.ctrl.itemToggle) {
    const tcb = el('input', 'dp-lp-toggle-checkbox', { type: 'checkbox', checked: !!entry.ctrl.itemToggle.isOn(item) })
    tcb.addEventListener('click', (e) => e.stopPropagation())
    tcb.addEventListener('change', () => { entry.ctrl.itemToggle.setOn(item, tcb.checked); refreshListPickerToggles(entry) })
    row.appendChild(tcb)
  }
  row.appendChild(el('span', 'dp-lp-row-label', { textContent: listPickerRowLabel(entry, item, marks) })) // ctrl.itemBadge(item): optional suffix such as "  (in use)"
  // ctrl.itemMeta(item, sortKey) (2026-11-19, ported from HANDO's Hand Model Selector): a short muted text after the name (file size, triangles ...), looked up on every draw and never stored in the item.
  if (entry.ctrl.itemMeta) {
    let metaText = ''
    try { metaText = entry.ctrl.itemMeta(item, entry.sortKey || '') || '' } catch (err) { metaText = '' }
    if (metaText) row.appendChild(el('span', 'dp-lp-row-meta', { textContent: metaText }))
  }
  row.__item = item
  // Direct user report, 2026-09-11: on mobile, tapping a name and hitting
  // "Use" applied a DIFFERENT (adjacent) saved item's data, even though
  // the tapped name displayed correctly. Root cause: this used to call
  // the full renderListPickerRows(entry) again on every row click, which
  // tears down and recreates EVERY row's DOM element via innerHTML=''.
  // iOS Safari's first touch on a freshly-created element often only
  // registers as hover/focus, not a real click -- since every tap
  // rebuilt the whole list, every subsequent tap was hitting a "new"
  // element and silently failing to register, leaving the selection
  // stuck on whatever was selected before (Use then applied THAT stale
  // item while the just-tapped name sat correctly on screen). Fixed by
  // never destroying rows for a plain selection change -- only toggling
  // the highlight class on the existing, already-touched elements.
  // Shift-click range multi-select, added 2026-09-15 (direct request --
  // see the `entry` object literal's own comment above for the full
  // selectedItem-vs-multiSelected split). Standard file-manager
  // convention: shift-click selects every row from `entry.selectAnchor`
  // (the last PLAIN click) through the just-clicked row, inclusive, in
  // current RENDERED (top-to-bottom, depth-first) order -- reading
  // `.dp-list-picker-row` elements directly rather than `entry.items`
  // means the range correctly spans group boundaries (ungrouped items,
  // then each group's own members) the same way a user visually sees
  // them, without needing to separately flatten the grouped tree. A
  // plain click (no shift) resets the range to just that one row and
  // moves the anchor there, same as clicking away from a multi-selection
  // in any standard list UI.
  row.addEventListener('click', (e) => {
    entry.lastPick = 'item'
    if (e.shiftKey && entry.selectAnchor) {
      const rows = Array.from(entry.listEl.querySelectorAll('.dp-list-picker-row'))
      const anchorIdx = rows.findIndex((r) => r.__item === entry.selectAnchor)
      const clickedIdx = rows.findIndex((r) => r.__item === item)
      if (anchorIdx !== -1 && clickedIdx !== -1) {
        const [lo, hi] = anchorIdx < clickedIdx ? [anchorIdx, clickedIdx] : [clickedIdx, anchorIdx]
        entry.multiSelected = new Set(rows.slice(lo, hi + 1).map((r) => r.__item))
      } else {
        entry.multiSelected = new Set([item])
      }
      // The shift-clicked row becomes the new active single-item target
      // for Use/Rename/Overwrite/Delete, same as it would in a normal
      // file manager -- the anchor itself is deliberately NOT moved, so a
      // further shift-click keeps extending/shrinking from the SAME
      // original anchor rather than the most recent endpoint.
      entry.selectedItem = item
    } else if (e.ctrlKey || e.metaKey) {
      // Ctrl / Cmd-click (2026-10-14, direct request): add this row to the selection, or take it out if it is already in, without touching the others. The clicked row becomes the new anchor for a following shift-click.
      const next = new Set(entry.multiSelected)
      if (next.has(item)) next.delete(item)
      else next.add(item)
      entry.multiSelected = next
      entry.selectAnchor = item
      entry.selectedItem = next.has(item) ? item : (Array.from(next).pop() || null) // the active single-item target is the last row still selected
    } else {
      entry.selectedItem = item
      entry.selectAnchor = item
      entry.multiSelected = new Set([item])
      if (entry.selectedGroups && entry.selectedGroups.size) { entry.selectedGroups = new Set(); entry.listEl.querySelectorAll('.dp-lp-group-selected').forEach((g) => g.classList.remove('dp-lp-group-selected')) }
    }
    entry.listEl.querySelectorAll('.dp-list-picker-row').forEach((r) => {
      r.classList.toggle('dp-list-picker-row-selected', r.__item === entry.selectedItem)
      r.classList.toggle('dp-list-picker-row-multi-selected', entry.multiSelected.has(r.__item))
    })
    // Trigger (2) for lastInteractedGroupPath (see its own declaration
    // comment) -- this control's closest analog to "changing a setting
    // that lives inside a group" (buildGroupHeader()'s own expand click
    // is trigger (1)): picking an item that belongs to a group counts as
    // interacting with that group. An ungrouped item leaves the tracked
    // path untouched (nothing to record).
    if (item.group) entry.lastInteractedGroupPath = item.group
  })
  return row
}

// Builds one group's header (used for both a top-level group and a nested
// subgroup -- `path` is that group's FULL path, e.g. "Parent" or
// "Parent/Child"; the displayed title is just its own last segment).
// Direct user request: rename (click the title text) and remove (the "x",
// stopPropagation'd so it doesn't also toggle collapse). Renaming a group
// that has its own subgroup(s) renames their shared path PREFIX too, so
// "Parent" -> "Renamed" turns "Parent/Child" into "Renamed/Child" -- for a
// leaf/nested group this prefix pass is simply a no-op (nothing else
// starts with its own exact path plus a separator).
// Renames the group at `path` (its last segment) and everything under it - items, empty groups, the order list, collapsed state.
function renameListPickerGroup(entry, path) {
  const oldLeaf = path.split(LP_GROUP_PATH_SEP).pop()
  const newLeaf = prompt('Rename group to:', oldLeaf)
  if (!newLeaf || newLeaf === oldLeaf) return
  if (newLeaf.includes(LP_GROUP_PATH_SEP)) { alert(`Group name can't contain "${LP_GROUP_PATH_SEP}"`); return }
  const segments = path.split(LP_GROUP_PATH_SEP)
  segments[segments.length - 1] = newLeaf
  const newPath = segments.join(LP_GROUP_PATH_SEP)
  const prefix = path + LP_GROUP_PATH_SEP
  const rename = (p) => (p === path ? newPath : (p.startsWith(prefix) ? newPath + LP_GROUP_PATH_SEP + p.slice(prefix.length) : p))
  entry.items.forEach((it) => { if (it.group) it.group = rename(it.group) })
  entry.pendingGroups = (entry.pendingGroups || []).map(rename)
  entry.groupOrder = (entry.groupOrder || []).map(rename)
  entry.collapsedGroups = new Set(Array.from(entry.collapsedGroups).map(rename)) // the group AND every group nested under it keep their collapsed state under the new path
  entry.selectedGroups = new Set()
  commit(entry.ctrl, entry.items)
  renderListPickerRows(entry)
}
// Group-level export checkbox (direct request 2026-10-19: "provide the
// left side checkboxes for all groups as well. so i can select a group,
// then export the whole group"). A group has no export state of its own
// -- it's purely a derived tri-state view over every descendant item's
// own entry.exportChecked membership (recursive, same path-prefix match
// the group-delete cascade below now uses), so there's nothing new to
// persist. Ported from the canonical TEMPLATE_DEV_PANEL.html (built there
// first, live-verified with real PointerEvents, then adapted here via
// HANDO's own already-ported version of the same feature).
// The ONE rule every list-picker import uses to merge an incoming item into a list, by name (2026-10-19, direct report: "I imported this and it didn't overwrite the existing groups / group nesting"; ported from HANDO):
//  - same name: the incoming item REPLACES the existing one in place; if it carries a `group` key, that group wins (an empty group means "ungrouped" and removes the existing group); an incoming item with NO `group` key at all
//    (an export from before groups were exported, or a host-built item) says nothing about groups, so the existing item keeps its own;
//  - new name: appended as-is (an empty group is dropped), the group path it names is created by renderListPickerRows().
export function mergeImportedItem(items, incomingItem) {
  const hasGroup = Object.prototype.hasOwnProperty.call(incomingItem, 'group')
  const next = { ...incomingItem }
  if (hasGroup && !next.group) delete next.group
  const existingIndex = items.findIndex((it) => it.name === incomingItem.name)
  if (existingIndex < 0) return items.concat([next])
  const out = items.slice()
  const existing = items[existingIndex]
  out[existingIndex] = (!hasGroup && existing.group) ? { ...next, group: existing.group } : next
  return out
}
function lpItemsUnderGroup(entry, path) {
  const prefix = path + LP_GROUP_PATH_SEP
  return entry.items.filter((it) => it.group === path || (it.group && it.group.startsWith(prefix)))
}
function refreshGroupExportCheckbox(groupEl, entry) {
  const cb = groupEl.querySelector(':scope > .dp-lp-group-header > .dp-lp-group-export-checkbox')
  if (!cb) return
  const items = lpItemsUnderGroup(entry, groupEl.__groupName)
  const checkedCount = items.filter((it) => entry.exportChecked.has(it)).length
  cb.indeterminate = checkedCount > 0 && checkedCount < items.length
  cb.checked = items.length > 0 && checkedCount === items.length
}
// Walks every ANCESTOR group of a row/group that just changed (never the
// element itself) so a parent's tri-state stays correct no matter how
// deep the edit happened.
function refreshExportCheckboxAncestors(el2, entry) {
  let g = el2.parentElement ? el2.parentElement.closest('.dp-lp-group') : null
  while (g) {
    refreshGroupExportCheckbox(g, entry)
    g = g.parentElement ? g.parentElement.closest('.dp-lp-group') : null
  }
}
function buildGroupHeader(entry, path0) {
  let path = path0
  const header = el('div', 'dp-lp-group-header')
  // the group's path NOW: a drag renames / re-parents a group without re-rendering its header (see syncListPickerFromDom()), so the path captured when this header was built can be stale
  const livePath = () => { const gEl = header.closest('.dp-lp-group'); return (gEl && gEl.__groupName) || path }
  header.appendChild(el('span', 'dp-lp-group-handle', { textContent: '⠿' }))
  if (entry.ctrl.exportable) {
    const exportCb = el('input', 'dp-lp-export-checkbox dp-lp-group-export-checkbox', { type: 'checkbox' })
    exportCb.addEventListener('click', (e) => e.stopPropagation())
    exportCb.addEventListener('change', () => {
      const items = lpItemsUnderGroup(entry, livePath())
      items.forEach((it) => { if (exportCb.checked) entry.exportChecked.add(it); else entry.exportChecked.delete(it) })
      const groupEl = header.closest('.dp-lp-group')
      groupEl.querySelectorAll('.dp-list-picker-row').forEach((r) => {
        const rowCb = r.querySelector('.dp-lp-export-checkbox')
        if (rowCb) rowCb.checked = exportCb.checked
      })
      groupEl.querySelectorAll('.dp-lp-group').forEach((g) => refreshGroupExportCheckbox(g, entry))
      refreshExportCheckboxAncestors(groupEl, entry)
    })
    header.appendChild(exportCb)
  }
  header.appendChild(el('span', 'arrow', { textContent: '▼' }))
  if (entry.ctrl.itemToggle) {
    const gcb = el('input', 'dp-lp-group-toggle', { type: 'checkbox' })
    gcb.addEventListener('click', (e) => e.stopPropagation())
    gcb.addEventListener('change', () => {
      // Read ONCE, before the loop: switching the first item re-syncs every checkbox from the host (refreshListPickerToggles), which unticks this group checkbox while some items are still off - re-reading gcb.checked per item then switched the rest the wrong way (2026-10-15: ticking a group enabled only its first function).
      const on = gcb.checked
      listPickerGroupItems(entry, livePath()).forEach((it) => entry.ctrl.itemToggle.setOn(it, on))
      refreshListPickerToggles(entry)
    })
    header.appendChild(gcb)
  }
  // A group is renamed only through the Rename button (Ctrl / Cmd-click its header to pick it first) - clicking its title no longer prompts, which used to get in the way of picking a group (2026-10-14, direct request).
  const titleSpan = el('span', 'dp-lp-group-title', { textContent: path.split(LP_GROUP_PATH_SEP).pop() })
  header.appendChild(titleSpan)
  const removeBtn = el('button', 'dp-lp-group-remove', { type: 'button', textContent: '×' })
  removeBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    path = livePath()
    // Reads entry.items directly (the live, current membership) rather
    // than a closure captured when this row was rendered -- a live drag
    // (setupReorder's onDrop -> syncListPickerFromDom) can add/remove this
    // group's members WITHOUT re-rendering the picker, which would leave
    // such a closure silently stale (confirmed live: removing a group
    // right after dragging a NEW item into it left that item still
    // assigned to the just-"removed" group).
    // FIXED 2026-10-19 -- this used to be an EXACT-path match only
    // ("removing 'Parent' ungroups just Parent's own direct items, never
    // cascades into a 'Parent/Child' subgroup's own members"), the exact
    // same bug already found and fixed in the canonical template/
    // HANDYSET on 2026-10-11 ("I grouped some items in a new group. I
    // deleted an existing group. My new group gets deleted, and all the
    // items inside it are ungrouped again" -- a nested subgroup dragged
    // into the one being deleted kept a dangling path like
    // "GroupB/New Group" with no real top-level parent, which the next
    // render silently resurrects as a bare, collapsed, functionally
    // invisible wrapper). Found during this round's own cross-project
    // port, not from a fresh live report here -- fixed proactively rather
    // than waiting for the same bug to be independently rediscovered in
    // this project too.
    const prefix = path + LP_GROUP_PATH_SEP
    entry.items.forEach((it) => { if (it.group === path || (it.group && it.group.startsWith(prefix))) delete it.group })
    entry.pendingGroups = (entry.pendingGroups || []).filter((p) => p !== path && !p.startsWith(prefix))
    entry.groupOrder = (entry.groupOrder || []).filter((p) => p !== path && !p.startsWith(prefix))
    entry.collapsedGroups.delete(path)
    Array.from(entry.collapsedGroups).forEach((p) => { if (p.startsWith(prefix)) entry.collapsedGroups.delete(p) })
    commit(entry.ctrl, entry.items)
    renderListPickerRows(entry)
  })
  header.appendChild(removeBtn)
  header.addEventListener('click', (e) => {
    path = livePath()
    const g = header.closest('.dp-lp-group')
    if (e.ctrlKey || e.metaKey) {
      // Ctrl / Cmd-click a group header (2026-10-14): pick the group (for Rename / Duplicate) instead of collapsing it
      if (entry.selectedGroups.has(path)) entry.selectedGroups.delete(path)
      else entry.selectedGroups.add(path)
      entry.lastPick = 'group'
      g.classList.toggle('dp-lp-group-selected', entry.selectedGroups.has(path))
      return
    }
    // A plain click also PICKS the group (2026-10-15, direct request: clicking a group only expanded / collapsed it and never highlighted it like an item, so Rename / Duplicate had no group to act on): the group is
    // highlighted, the item selection is cleared (the same way clicking an item clears the group pick), and the group still expands / collapses as before. Ctrl / Cmd-click above is unchanged (multi-pick, no collapse).
    entry.selectedGroups = new Set([path])
    entry.lastPick = 'group'
    entry.listEl.querySelectorAll('.dp-lp-group-selected').forEach((x) => x.classList.remove('dp-lp-group-selected'))
    g.classList.add('dp-lp-group-selected')
    entry.selectedItem = null
    entry.multiSelected = new Set()
    entry.listEl.querySelectorAll('.dp-list-picker-row-selected, .dp-list-picker-row-multi-selected').forEach((r) => r.classList.remove('dp-list-picker-row-selected', 'dp-list-picker-row-multi-selected'))
    g.classList.toggle('collapsed')
    if (g.classList.contains('collapsed')) {
      entry.collapsedGroups.add(path)
    } else {
      entry.collapsedGroups.delete(path)
      // Trigger (1) for lastInteractedGroupPath (see its own declaration
      // comment) -- expanding a group counts as "interacting with" it;
      // collapsing never does, ported from the same rule as the
      // top-level dev-panel groups' own recordDevGroupInteraction().
      entry.lastInteractedGroupPath = path
    }
  })
  return header
}

// Redraws a 'list-picker' control's item list from entry.items (grouped
// per each item's own .group field), highlighting entry.selectedItem.
// Called after Save/Rename/Delete/Overwrite/+Group and by displayValue (on
// Reset / tab switch / any host-driven syncValue push) -- NOT called after
// a drag-drop, which resyncs entry.items from the already-correct DOM
// instead (see syncListPickerFromDom above) rather than rebuilding it.
//
// Direct user request: let a list-picker's own items be organized into
// user-created groups (drag items into them, NESTED groups to any depth
// too) and freely
// reordered, the same way the outer settings-panel's own groups/rows
// already work (setupReorder, reused as-is -- see its own comment for why
// it's generic enough to cover this without modification beyond the
// onDrop param). Ungrouped items always render first, directly in the
// list (no header); groups render below as their own collapsible sub-
// sections, with any subgroups nested inside their own body (any depth). A
// group with 0 items still renders (entry.pendingGroups) so a freshly-
// created empty group has something to drag an item into -- it simply
// won't survive a reload if it's still empty at Save time (its existence
// isn't persisted separately from its members' own .group field, only
// inferred from them).
// Items in a group, including everything in its subgroups.
function listPickerGroupItems(entry, path) {
  return entry.items.filter((it) => it.group && (it.group === path || it.group.startsWith(path + LP_GROUP_PATH_SEP)))
}
// Re-reads every item / group checkbox from the host (ctrl.itemToggle.isOn): a row is its own item; a group is on when all its items are, mixed when some are.
function refreshListPickerToggles(entry) {
  const t = entry.ctrl.itemToggle
  if (!t) return
  entry.listEl.querySelectorAll('.dp-list-picker-row').forEach((r) => {
    const cb = r.querySelector(':scope > .dp-lp-toggle-checkbox')
    if (cb && r.__item) cb.checked = !!t.isOn(r.__item)
  })
  entry.listEl.querySelectorAll('.dp-lp-group').forEach((g) => {
    const cb = g.querySelector(':scope > .dp-lp-group-header > .dp-lp-group-toggle')
    if (!cb) return
    const items = listPickerGroupItems(entry, g.__groupName)
    const on = items.filter((it) => t.isOn(it)).length
    cb.disabled = items.length === 0
    cb.checked = items.length > 0 && on === items.length
    cb.indeterminate = on > 0 && on < items.length
  })
}
export function refreshListPickerTogglesByKey(key) {
  const entry = numEls[key]
  if (entry && entry.type === 'list-picker') refreshListPickerToggles(entry)
}
// Redraws a list-picker from its current items (e.g. after the host learned more about them).
export function refreshListPicker(key) {
  const entry = numEls[key]
  if (entry && entry.type === 'list-picker') renderListPickerRows(entry)
}
// Reorders a list-picker's items by one of ctrl.sortOptions (ported from HANDO, see buildListPickerRow). Stable; a missing value (undefined / null / '' / NaN) sorts last in either direction. With opt.sortGroups the items are
// ordered by their group path first, so groups and subgroups come out in the same order as the items (ungrouped items stay first, as they render); otherwise each group's own items are ordered and the groups follow the first of
// their (sorted) items.
function applyListPickerSort(entry, optKey, dir) {
  const opt = (entry.ctrl.sortOptions || []).find((o) => o.key === optKey)
  if (!opt) return
  const sign = dir === 'desc' ? -1 : 1
  const missing = (v) => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v))
  const collate = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
  const vals = new Map(entry.items.map((it) => { let v; try { v = opt.get(it) } catch (err) { v = null } return [it, v] }))
  const byValue = (a, b) => {
    const x = vals.get(a), y = vals.get(b)
    const xm = missing(x), ym = missing(y)
    if (xm && ym) return 0
    if (xm) return 1
    if (ym) return -1
    return sign * (typeof x === 'number' && typeof y === 'number' ? x - y : collate(x, y))
  }
  const cmp = opt.sortGroups
    ? (a, b) => {
      const ga = a.group || '', gb = b.group || ''
      if (ga !== gb) {
        if (!ga) return -1
        if (!gb) return 1
        return sign * collate(ga, gb)
      }
      return byValue(a, b)
    }
    : byValue
  entry.items = entry.items.slice().sort(cmp)
  entry.groupOrder = [] // renderListPickerRows() follows the first-seen order of the sorted items
  if (opt.sortGroups) {
    const tops = Array.from(new Set([...entry.items.map((it) => it.group).filter(Boolean), ...(entry.pendingGroups || [])].map((g) => g.split(LP_GROUP_PATH_SEP)[0])))
    entry.groupOrder = tops.sort((a, b) => sign * collate(a, b))
  }
  commit(entry.ctrl, entry.items)
  renderListPickerRows(entry)
}
function renderListPickerRows(entry) {
  entry.listEl.innerHTML = ''
  // Tree of any depth (2026-10-19; it used to stop at top + one subgroup, which flattened an imported "A/B/C" into A > "B/C"): node = { items, kids: Map(leaf -> node) }, built from the items' group paths.
  const root = { items: [], kids: new Map() }
  const ungrouped = []
  function nodeFor(path) {
    let n = root
    path.split(LP_GROUP_PATH_SEP).forEach((seg) => {
      if (!n.kids.has(seg)) n.kids.set(seg, { items: [], kids: new Map() })
      n = n.kids.get(seg)
    })
    return n
  }
  entry.items.forEach((item) => {
    if (!item.group) { ungrouped.push(item); return }
    nodeFor(item.group).items.push(item)
  })
  ;(entry.pendingGroups || []).forEach((path) => { nodeFor(path) })
  // Startup (2026-10-19, direct request: every item selector starts with ALL groups and nested groups collapsed): until the user first touches this picker, every group that exists - however it got here (the
  // restore, a later host-driven refill, an import done by the code, empty groups) - is collapsed on every render. entry.userTouched is set by the first pointer press inside the picker.
  if (!entry.userTouched) {
    const addAll = (node, path) => node.kids.forEach((kid, seg) => { const p = path ? path + LP_GROUP_PATH_SEP + seg : seg; entry.collapsedGroups.add(p); addAll(kid, p) })
    addAll(root, '')
  }
  const topOrder = Array.from(root.kids.keys())
  // Re-sort top-level order by entry.groupOrder (added 2026-09-15, direct
  // request: "place the new group at the top of the list instead of the
  // bottom") -- `topOrder` above is built purely by first-occurrence
  // while walking items-then-pendingGroups, which can't by itself rank a
  // brand-new group above an OLDER pre-existing one of the other kind
  // (e.g. a new auto-assigned group vs. an older still-empty one) since
  // the 2 loops run unconditionally in a fixed order regardless of actual
  // creation recency. `entry.groupOrder` (maintained by addGroupBtn's own
  // handler, below, and cleared entirely on a manual drag -- see
  // syncListPickerFromDom()) is the real creation-order priority signal;
  // any name it lists sorts by ITS position there, newest first, ahead of
  // every name it doesn't know about (which keep their natural relative
  // order, appended after).
  const orderedTopOrder = [
    ...entry.groupOrder.filter((n) => topOrder.includes(n)),
    ...topOrder.filter((n) => !entry.groupOrder.includes(n))
  ]

  const ungroupedBody = el('div', 'dp-lp-ungrouped-body')
  ungrouped.forEach((item) => ungroupedBody.appendChild(renderListPickerItemRow(entry, item)))
  entry.listEl.appendChild(ungroupedBody)
  entry.ungroupedBody = ungroupedBody

  function renderGroupNode(path, node) {
    const g = el('div', 'dp-lp-group' + (entry.collapsedGroups.has(path) ? ' collapsed' : ''))
    g.__groupName = path
    g.appendChild(buildGroupHeader(entry, path))
    const body = el('div', 'dp-lp-group-body')
    node.items.forEach((item) => body.appendChild(renderListPickerItemRow(entry, item)))
    node.kids.forEach((kid, seg) => body.appendChild(renderGroupNode(path + LP_GROUP_PATH_SEP + seg, kid)))
    g.appendChild(body)
    // Group export checkboxes are purely derived (never persisted) -- refreshGroupExportCheckbox() reads straight from entry.items/exportChecked (no DOM query), so this is safe on a still-detached subtree.
    if (entry.ctrl.exportable) refreshGroupExportCheckbox(g, entry)
    return g
  }
  orderedTopOrder.forEach((name) => {
    entry.listEl.appendChild(renderGroupNode(name, root.kids.get(name)))
  })
  refreshListPickerToggles(entry)
}

// A plain dropdown whose OPTION LIST is host-supplied and can change at
// runtime (e.g. "pick one of the currently saved poses") -- `ctrl.options`
// is a function returning an array of strings, called fresh every time
// this runs rather than once at construction, since the underlying list
// (another control's own value elsewhere in the panel) can grow/shrink
// after this row is already built. Preserves the current selection if
// it's still a valid option; falls back to the first option otherwise
// (or '' if the list is empty) rather than silently keeping a now-stale
// value selected.
// Normalizes a select-like control's ctrl.options() return value into a
// flat list of selectable VALUES plus an optional per-value group label.
// `ctrl.options()` returning plain strings (the original, still-supported
// shape) means no grouping, exactly as before this existed; returning
// `{value, group}` objects (direct request: "in all dropdowns (pose,
// tweens etc), if i have placed those in groups within their own
// selectors, show those groups as ... within the drop downs too" --
// mirroring whatever group a list-picker item was organized into, e.g. a
// saved pose's own `.group` field) opts a control into grouped rendering.
// `ctrl.options()` can throw/be unsafe to call this early -- see this
// function's own callers for the TDZ note; both callers already wrap
// their own read in try/catch, so this one does too rather than assuming
// every future caller remembers to.
function normalizeOptions(ctrl) {
  let raw = []
  // options may be a function (the usual form) or a plain array; an option is a string, or { value, text?, group? } -- text is the label shown (defaults to the value). A plain array used to be silently
  // treated as empty (ctrl.options() threw on it and the catch swallowed it), leaving the dropdown empty (2026-10-11).
  try { raw = (typeof ctrl.options === 'function' ? ctrl.options() : ctrl.options) || [] } catch (err) { raw = [] }
  const values = []
  const groupOf = new Map()
  const textOf = new Map()
  raw.forEach((opt) => {
    if (opt && typeof opt === 'object') {
      values.push(opt.value)
      if (opt.text !== undefined) textOf.set(opt.value, opt.text)
      if (opt.group) groupOf.set(opt.value, opt.group)
    } else {
      values.push(opt)
    }
  })
  return { values, groupOf, textOf }
}
// Custom collapsible-group dropdown, an alternative to fillSelectOptions()'s
// own native <optgroup> rendering above for a control whose options are
// grouped -- direct request 2026-10-19: "if there are nested groups, show
// the groups as expandable instances within the drop down itself... I
// dont want each item in the drop down to have its group names in its
// row." A native <optgroup> (this file's own pre-existing answer to an
// EARLIER, related request -- see normalizeOptions()'s own comment above)
// shows a real, visually distinct group label and never puts it in an
// item's own text either, but it's not foldable -- this small custom
// widget is: a trigger button showing just the selected VALUE's own
// label, and a panel that expands in-flow directly below it when clicked
// (never floating/absolutely-positioned, so it can't get clipped by the
// dev panel's own scrollable ancestors). Ungrouped options always show;
// each group starts COLLAPSED behind its own header -- tap to expand just
// that group. Supports NESTED subgroups to any depth via the exact same
// "/"-joined LP_GROUP_PATH_SEP convention the list-picker control already
// uses. Same options contract as fillSelectOptions() (reuses
// normalizeOptions(ctrl) directly, so both stay consistent -- same
// TDZ-safe try/catch inside that shared helper, same "preserve current
// value if still valid, else fall back to the first option" check here).
// Returns { el, value, setValue } -- `value` is the resolved initial
// value; `onSelect(value)` fires only for a real, later, user-driven
// pick, never during construction or an external setValue() call.
function buildGroupedDropdown(ctrl, initialValue, onSelect) {
  const wrapper = el('div', 'dp-grouped-dropdown')
  const trigger = el('button', 'dp-grouped-dropdown-trigger', { type: 'button' })
  const panel = el('div', 'dp-grouped-dropdown-panel')
  panel.hidden = true
  wrapper.append(trigger, panel)

  function labelFor(v, textOf) { return textOf.has(v) ? textOf.get(v) : v }
  function setValue(v, textOf) {
    wrapper.dataset.value = v || ''
    trigger.textContent = v ? labelFor(v, textOf || normalizeOptions(ctrl).textOf) : '(none)'
  }
  function close() {
    panel.hidden = true
    document.removeEventListener('pointerdown', onOutsidePointerDown, true)
  }
  function onOutsidePointerDown(e) {
    if (!wrapper.contains(e.target)) close()
  }
  function choose(v, textOf) {
    setValue(v, textOf)
    close()
    onSelect(v)
  }
  // `node` = {items: [value,...], children: Map<leafSegment, node>} --
  // recurses into children for nested subgroups, any depth.
  function renderLevel(container, node, textOf) {
    node.items.forEach((v) => {
      const opt = el('div', 'dp-grouped-dropdown-option', { textContent: labelFor(v, textOf) })
      opt.addEventListener('click', () => choose(v, textOf))
      container.appendChild(opt)
    })
    node.children.forEach((childNode, leaf) => {
      const arrow = el('span', 'arrow', { textContent: '▶' })
      const header = el('div', 'dp-grouped-dropdown-header')
      header.append(arrow, el('span', null, { textContent: leaf }))
      const body = el('div', 'dp-grouped-dropdown-body')
      body.hidden = true
      header.addEventListener('click', (e) => {
        e.stopPropagation()
        body.hidden = !body.hidden
        arrow.textContent = body.hidden ? '▶' : '▼'
      })
      renderLevel(body, childNode, textOf)
      container.append(header, body)
    })
  }
  function buildTree(values, groupOf) {
    const root = { items: [], children: new Map() }
    function ensureNode(segs) {
      let node = root
      segs.forEach((seg) => {
        if (!node.children.has(seg)) node.children.set(seg, { items: [], children: new Map() })
        node = node.children.get(seg)
      })
      return node
    }
    values.forEach((v) => {
      const group = groupOf.get(v)
      if (!group) { root.items.push(v); return }
      ensureNode(group.split(LP_GROUP_PATH_SEP)).items.push(v)
    })
    return root
  }
  function renderPanel() {
    panel.innerHTML = ''
    const { values, groupOf, textOf } = normalizeOptions(ctrl)
    renderLevel(panel, buildTree(values, groupOf), textOf)
  }
  trigger.addEventListener('click', (e) => {
    e.stopPropagation()
    if (panel.hidden) {
      renderPanel()
      panel.hidden = false
      document.addEventListener('pointerdown', onOutsidePointerDown, true)
    } else {
      close()
    }
  })

  const { values, textOf } = normalizeOptions(ctrl)
  const resolved = values.includes(initialValue) ? initialValue : (values[0] || '')
  setValue(resolved, textOf)

  return { el: wrapper, value: resolved, setValue: (v) => setValue(v, normalizeOptions(ctrl).textOf) }
}
function fillSelectOptions(ctrl, select, preferredValue) {
  // `ctrl.options()` can be called from `displayValue()` during the
  // host's own restore-from-storage step, which (per the TDZ note on the
  // 'select' branch of buildRow() above) can run before a host binding
  // the closure reads is safely initialized. Caught and treated as "no
  // options yet" rather than letting it propagate -- the host's own
  // later explicit `refreshSelectOptions()` call re-populates for real
  // once its own init has genuinely finished.
  const { values, groupOf, textOf } = normalizeOptions(ctrl)
  select.innerHTML = ''
  // Grouped values render under a labeled <optgroup> -- a native <select>
  // has no interactive/collapsible grouping the way the list-picker's own
  // groups do, so this is the closest faithful equivalent (a labeled,
  // visually indented cluster). Ungrouped values render as plain top-
  // level <option>s, in original order, exactly as before this feature
  // existed -- a control whose ctrl.options() never supplies group info
  // is completely unaffected.
  const groupEls = new Map()
  values.forEach((opt) => {
    const group = groupOf.get(opt)
    let parent = select
    if (group) {
      if (!groupEls.has(group)) {
        const og = el('optgroup', null, { label: group })
        select.appendChild(og)
        groupEls.set(group, og)
      }
      parent = groupEls.get(group)
    }
    parent.appendChild(el('option', null, { value: opt, textContent: textOf.has(opt) ? textOf.get(opt) : opt }))
  })
  const next = values.includes(preferredValue) ? preferredValue : (values[0] || '')
  select.value = next
  updateUsingLabel(select)
  return next
}
function updateUsingLabel(select) {
  if (!select || !select._usingLabel) return
  const opt = select.selectedOptions && select.selectedOptions[0]
  select._usingLabel.textContent = 'Using: ' + (opt && select.value !== '' ? opt.textContent : 'Default')
}
// Triggers a real persisted save (the same localStorage/remote write the
// panel's own Save/Sync button performs) programmatically -- e.g. for a
// host-app "set this as the startup default" action where waiting for
// the user to separately click Save would be the wrong UX. No-ops if
// initDevPanel() hasn't finished setting up saveSettingsRef yet, or if
// DEV_MODE is off (no panel, no save button, nothing to trigger).
export function saveCurrentSettings() {
  if (saveSettingsRef) return saveSettingsRef()
}
// Call after the underlying option list changes (e.g. a 'list-picker'
// control's own onChange, once a Save/Delete alters what should be
// selectable elsewhere) to rebuild a 'select' control's <option> list
// in place. Re-commits the resulting value (which may differ from
// before, if the previous selection no longer exists) so `cfg` and any
// dependent onChange stay consistent with what's actually shown.
// Sets a control the way a user edit does (every device slot rule, cfg, onChange, change hooks) and refreshes its visible row.
export function setControlValue(key, v) {
  const ctrl = findCtrl(key)
  if (!ctrl) return false
  commit(ctrl, v)
  displayValue(ctrl, v)
  return true
}
// Copies one control's whole state onto another (every device's stored value, its Show-in-Mobile/Landscape flag and its Independent-from-Desktop flags) - for duplicating a group of controls. `fireOnChange` re-runs the target's onChange once.
export function copyControlState(fromKey, toKey, fireOnChange = true) {
  const from = findCtrl(fromKey), to = findCtrl(toKey)
  if (!from || !to) return false
  DEVICES.forEach((d) => { if (fromKey in store[d]) store[d][toKey] = JSON.parse(JSON.stringify(store[d][fromKey])) })
  if (fromKey in devVisibility) devVisibility[toKey] = devVisibility[fromKey]
  ;['mobile', 'landscape'].forEach((d) => { if (devIndependence[d] && fromKey in devIndependence[d]) devIndependence[d][toKey] = devIndependence[d][fromKey] })
  const real = store[realDeviceClass()] && store[realDeviceClass()][toKey]
  if (real !== undefined) cfg[toKey] = real
  const shown = store[editingDevice] && store[editingDevice][toKey]
  if (shown !== undefined) displayValue(to, shown)
  if (fireOnChange && to.onChange && cfg[toKey] !== undefined) { try { to.onChange(cfg[toKey]) } catch (err) { /* a handler that needs UI that is not built yet */ } }
  return true
}
export function refreshSelectOptions(key) {
  const ctrl = findCtrl(key)
  const entry = numEls[key]
  if (!ctrl || !entry || entry.type !== 'select') return
  const next = fillSelectOptions(ctrl, entry.select, cfg[key])
  commit(ctrl, next)
}

// A growable/shrinkable LIST of 'select' dropdowns (e.g. "an ordered
// sequence of saved poses to tween through, add as many as you want") --
// cfg[key] is an array of strings, one per row, in order. Distinct from
// 'list-picker' (which manages a list of NAMED, independently
// Save/Use/Delete-able snapshots) -- this is a single control's own
// value being an array, with rows added/removed directly, no separate
// Save/Use step. Shares `fillSelectOptions()` with plain 'select' so
// both stay consistent (same TDZ-safe try/catch, same "preserve current
// value if still valid, else fall back to the first option" behavior).
// A Hold entry (ported from HANDO's own Tween Sequence "+Hold" feature,
// direct request: "make sure importing that wont cause an issue" ->
// "i want the hold to be integrated") -- `{ type: 'hold', percent }`,
// distinguishable from a plain pose-name string. `percent` is relative
// to ONE normal pose-to-pose transition's own duration (HANDO's own
// clarification: "25% hold will be [25%] of the duration to transition
// between each pose" -- scales automatically with however long a
// transition actually ends up taking, not a fixed absolute time). See
// resolveTweenSegments()/resolveTweenSegmentsWithAnchor() in main.js for
// how this weight is actually consumed during playback.
function isHoldEntry(val) {
  return !!(val && typeof val === 'object' && val.type === 'hold')
}
function renderMultiSelectRows(entry) {
  const { ctrl, listEl, values } = entry
  listEl.innerHTML = ''
  values.forEach((val, i) => {
    const rowEl = el('div', 'dp-multi-select-row')
    // Drag handle, own dedicated element (never the row/select itself) --
    // same §12e convention as '.dp-lp-row-handle'/'.dp-row-handle':
    // reordering starts only from this icon, so clicking the dropdown or
    // Remove is never mistaken for a drag.
    const handle = el('span', 'dp-ms-row-handle', { textContent: '⠿' })
    if (isHoldEntry(val)) {
      rowEl.classList.add('dp-multi-select-hold-row')
      const label = el('span', 'dp-multi-select-hold-label', { textContent: 'Hold' })
      const percent = typeof val.percent === 'number' && isFinite(val.percent) ? val.percent : 25
      const slider = el('input', null, { type: 'range', min: 0, max: 100, step: 1, value: percent })
      const numInput = el('input', 'dp-num', { type: 'text', value: percent })
      // Same click-to-type auto-expanding pattern every slider in this
      // panel uses (§12h) -- typing beyond the current bound widens it by
      // +/-20% of the typed value instead of just clamping the handle.
      function apply(v) {
        v = parseFloat(v)
        if (isNaN(v)) return
        v = Math.max(0, v)
        const mn = parseFloat(slider.min), mx = parseFloat(slider.max)
        if (v > mx) slider.max = v + Math.max(Math.abs(v), Math.abs(mx - mn), 1) * 0.2
        if (v < mn) slider.min = Math.max(0, v - Math.max(Math.abs(v), Math.abs(mx - mn), 1) * 0.2)
        slider.value = v
        numInput.value = round(v, 3)
        values[i] = { type: 'hold', percent: v }
        commit(ctrl, values.slice())
      }
      slider.addEventListener('input', () => apply(slider.value))
      numInput.addEventListener('change', () => apply(numInput.value))
      numInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') numInput.blur() })
      values[i] = { type: 'hold', percent }
      const removeBtn = el('button', 'dp-action-button', { type: 'button', textContent: 'Remove' })
      removeBtn.addEventListener('click', () => {
        values.splice(i, 1)
        commit(ctrl, values.slice())
        renderMultiSelectRows(entry)
      })
      rowEl.append(handle, label, slider, numInput, removeBtn)
      listEl.appendChild(rowEl)
      return
    }
    // Collapsible grouped dropdown (2026-10-19), replacing the plain
    // native <select> this row used to build directly -- same reasoning
    // as HANDO's own real precedent for this exact row shape (its own
    // "Tween Poses (In Order)" multi-select rows), now generalized here
    // to support nested groups too.
    const dropdown = buildGroupedDropdown(ctrl, val, (v) => {
      values[i] = v
      commit(ctrl, values.slice())
    })
    values[i] = dropdown.value
    const removeBtn = el('button', 'dp-action-button', { type: 'button', textContent: 'Remove' })
    removeBtn.addEventListener('click', () => {
      values.splice(i, 1)
      commit(ctrl, values.slice())
      renderMultiSelectRows(entry)
    })
    rowEl.append(handle, dropdown.el, removeBtn)
    listEl.appendChild(rowEl)
  })
}
function buildMultiSelectRow(ctrl, row) {
  const listEl = el('div', 'dp-multi-select-list')
  const addBtn = el('button', 'dp-action-button', { type: 'button', textContent: '+ Add' })
  // "+ Hold" sits beside "+ Add" -- ported from HANDO verbatim, including
  // its own "default to the last Hold's own percent" convention.
  const holdBtn = el('button', 'dp-action-button', { type: 'button', textContent: '+ Hold' })
  const addBtnRow = el('div', 'dp-multi-select-add-row')
  addBtnRow.append(addBtn, holdBtn)
  row.appendChild(addBtnRow)
  row.appendChild(listEl)
  const entry = { type: 'multi-select', ctrl, listEl, values: (ctrl.def || []).slice() }
  numEls[ctrl.key] = entry
  addBtn.addEventListener('click', () => {
    const { values } = normalizeOptions(ctrl)
    entry.values.push(values[0] || '')
    commit(ctrl, entry.values.slice())
    renderMultiSelectRows(entry)
  })
  holdBtn.addEventListener('click', () => {
    // Direct HANDO parity: a new Hold defaults to whatever the MOST
    // RECENT Hold in this same list was last set to (not always back to
    // 25), falling back to 25 only for the very first Hold in a fresh
    // list.
    const lastHold = entry.values.slice().reverse().find(isHoldEntry)
    const percent = lastHold ? lastHold.percent : 25
    entry.values.push({ type: 'hold', percent })
    commit(ctrl, entry.values.slice())
    renderMultiSelectRows(entry)
  })
  // Same TDZ caveat as plain 'select' (see its own buildRow case comment)
  // applies here via fillSelectOptions()'s own try/catch -- this initial
  // render may show 0 options per row until the host's later explicit
  // `refreshMultiSelectOptions()` call, once its own init has finished.
  renderMultiSelectRows(entry)
  // Drag-to-reorder -- reuses the SAME generic setupReorder() the list-
  // picker's own rows/groups already use (§12e: reorder only from the
  // handle icon). Only one container (this list is always flat, no
  // nesting like list-picker groups), so getTargets is just [listEl].
  // `entry.values` isn't DOM-order-derived during a render (it's the
  // array renderMultiSelectRows() walks to BUILD the DOM), so once a drag
  // genuinely drops, resync it from the now-reordered rows' own current
  // values rather than assuming index i still matches. A hold row has no
  // `<select>` at all -- read its own `.dp-num` percent instead.
  setupReorder(listEl, 'dp-multi-select-row', 'dp-ms-row-handle', () => [listEl], () => {
    entry.values = Array.from(listEl.querySelectorAll(':scope > .dp-multi-select-row')).map((rowEl) => {
      if (rowEl.classList.contains('dp-multi-select-hold-row')) {
        const num = rowEl.querySelector('.dp-num')
        const v = num ? parseFloat(num.value) : NaN
        return { type: 'hold', percent: isFinite(v) ? v : 25 }
      }
      const select = rowEl.querySelector('select')
      return select ? select.value : ''
    })
    commit(ctrl, entry.values.slice())
  })
}
// Call after the underlying option list changes (mirrors
// refreshSelectOptions() for the single-'select' case) -- re-resolves
// every row's own selection against the fresh option list and re-commits
// the resulting array.
export function refreshMultiSelectOptions(key) {
  const entry = numEls[key]
  if (!entry || entry.type !== 'multi-select') return
  renderMultiSelectRows(entry)
  commit(entry.ctrl, entry.values.slice())
}

export function buildRow(ctrl) {
  // Section 12j: no descriptive text/tooltips beyond the label itself --
  // dp-per-device is a plain CSS class (a color cue, not added text) so a
  // per-device setting is still visually distinguishable without prose.
  const row = el('div', 'dp-row' + (ctrl.perDevice ? ' dp-per-device' : ''))
  row.dataset.key = ctrl.key
  // Its own class, deliberately NOT also 'dp-drag-handle' -- that class is
  // reserved for a GROUP's own handle. Sharing it used to make grabbing a
  // row's handle also satisfy the group-reorder listener's own selector
  // (both listen on the same ancestor, groupsEl, and neither stops
  // propagation), starting a group-drag and a row-drag at the same time.
  const handle = el('span', 'dp-row-handle', { textContent: '⠿' })
  row.appendChild(handle)
  // A standalone action button (§12n's test/utility-button pattern) has no
  // value of its own to label separately -- its own text IS the label, so
  // the generic label span is skipped only for this one type.
  if (ctrl.type !== 'button') {
    const label = el('label', null, { textContent: ctrl.label })
    row.appendChild(label)
  }

  if (ctrl.type === 'button') {
    const btn = el('button', 'dp-action-button', { type: 'button', textContent: ctrl.label })
    btn.addEventListener('click', () => { if (ctrl.onClick) ctrl.onClick(btn) })
    row.appendChild(btn)
    numEls[ctrl.key] = { type: 'button' }
  } else if (ctrl.type === 'color') {
    const color = el('input', null, { type: 'color', value: ctrl.def })
    color.addEventListener('input', () => commit(ctrl, color.value))
    row.appendChild(color)
    numEls[ctrl.key] = { type: 'color' }
  } else if (ctrl.type === 'checkbox') {
    const cbox = el('input', null, { type: 'checkbox', checked: !!ctrl.def })
    cbox.addEventListener('change', () => commit(ctrl, cbox.checked))
    row.appendChild(cbox)
    numEls[ctrl.key] = { type: 'checkbox' }
  } else if (ctrl.type === 'text') {
    // A plain free-text string value -- distinct from a slider's own
    // `.dp-num` readout (also `type=text`, but numeric-only and narrow);
    // this one is unrestricted text, sized to actually hold a real string.
    const input = el('input', 'dp-text-input', { type: 'text', value: ctrl.def || '' })
    input.addEventListener('input', () => commit(ctrl, input.value))
    row.appendChild(input)
    // Min / Max Range Editor -- detect {"min":X,"max":Y} pattern and make
    // it click-editable. Direct spec item 2026-09-24 ("for all min max
    // sliders, allow me to click the Min time and Max time to change it").
    // Clicking the input field shows side-by-side min/max number inputs.
    const isMinMaxRange = (val) => {
      try {
        const parsed = JSON.parse(val)
        return parsed && typeof parsed.min === 'number' && typeof parsed.max === 'number'
      } catch {
        return false
      }
    }
    if (isMinMaxRange(ctrl.def || '')) {
      input.addEventListener('click', (e) => {
        e.stopPropagation()
        const currentVal = input.value
        const parsed = JSON.parse(currentVal)
        const minInput = el('input', 'dp-minmax-input', { type: 'number', value: parsed.min, min: 0, step: 1 })
        const maxInput = el('input', 'dp-minmax-input', { type: 'number', value: parsed.max, min: 0, step: 1 })
        const container = el('div', 'dp-minmax-editor')
        container.style.display = 'flex'
        container.style.gap = '8px'
        const minLabel = el('label', 'dp-minmax-label')
        minLabel.textContent = 'Min:'
        minLabel.style.whiteSpace = 'nowrap'
        const maxLabel = el('label', 'dp-minmax-label')
        maxLabel.textContent = 'Max:'
        maxLabel.style.whiteSpace = 'nowrap'
        container.appendChild(minLabel)
        container.appendChild(minInput)
        container.appendChild(maxLabel)
        container.appendChild(maxInput)
        const originalDisplay = input.style.display
        input.style.display = 'none'
        input.parentNode.insertBefore(container, input)
        minInput.focus()
        const finalize = () => {
          const newMin = parseInt(minInput.value) || parsed.min
          const newMax = parseInt(maxInput.value) || parsed.max
          const newVal = JSON.stringify({ min: Math.min(newMin, newMax), max: Math.max(newMin, newMax) })
          input.value = newVal
          input.style.display = originalDisplay
          container.remove()
          commit(ctrl, newVal)
        }
        const onKeyDown = (e) => {
          if (e.key === 'Enter') finalize()
          if (e.key === 'Escape') {
            input.style.display = originalDisplay
            container.remove()
          }
        }
        minInput.addEventListener('blur', finalize)
        maxInput.addEventListener('blur', finalize)
        minInput.addEventListener('keydown', onKeyDown)
        maxInput.addEventListener('keydown', onKeyDown)
      })
    }
    numEls[ctrl.key] = { type: 'text', input }
  } else if (ctrl.type === 'list-picker') {
    row.style.flexDirection = 'column'
    row.style.alignItems = 'stretch'
    buildListPickerRow(ctrl, row)
  } else if (ctrl.type === 'multi-select') {
    row.style.flexDirection = 'column'
    row.style.alignItems = 'stretch'
    buildMultiSelectRow(ctrl, row)
  } else if (ctrl.type === 'select') {
    const select = el('select')
    select.addEventListener('change', () => { commit(ctrl, select.value); updateUsingLabel(select) })
    row.appendChild(select)
    // Direct request 2026-10-14 ("for all item selectors, show a text somewhere showing the current setting used or the default"): every select whose options come from a host list (saved cameras / lighting / poses / sequences ...)
    // gets a line under it that names what is in use, or 'Default' when the list has nothing to pick. A select with fixed options (a Mode, a Type) is not an item selector and gets none.
    if (typeof ctrl.options === 'function') {
      select._usingLabel = el('div', 'dp-using-label')
      row.appendChild(select._usingLabel)
      updateUsingLabel(select)
    }
    numEls[ctrl.key] = { type: 'select', select }
    // Deliberately does NOT call `ctrl.options()` here: buildRow() runs
    // synchronously inside the host's own `initDevPanel()` call, often
    // while the host is still assigning ITS OWN `cfg`-like binding from
    // that same call's return value -- an `options()` closure that reads
    // such a binding (e.g. "list every currently saved preset name") would
    // hit that binding's temporal dead zone right here and throw, exactly
    // the class of bug this engine's own host (main.js) already documents
    // hitting for onChange (see its own "Cannot access 'cfg' before
    // initialization" comment). Every other control type with a host-
    // supplied callback (list-picker's captureCurrent/onUse, button's
    // onClick) is the same way -- stored, but only ever INVOKED later, on
    // a real user action, never during construction. Left with no options
    // until the host explicitly calls the exported `refreshSelectOptions()`
    // once its own initialization has genuinely finished.
  } else {
    // slider (default type)
    const slider = el('input', null, { type: 'range', min: ctrl.min, max: ctrl.max, step: ctrl.step, value: ctrl.def })
    // 'dp-num-primary' (alongside the pre-existing 'dp-num'), CLAUDE.md
    // §12x: distinguishes the TOP-LEVEL slider's own value box from every
    // other '.dp-num' in this file so the Ctrl/Shift multi-select feature
    // only ever targets this one.
    const numInput = el('input', 'dp-num dp-num-primary', { type: 'text', value: ctrl.def })

    function apply(v) {
      v = parseFloat(v)
      if (isNaN(v)) return
      const mn = parseFloat(slider.min), mx = parseFloat(slider.max)
      if (ctrl.lockRange) {
        // Direct request, explicitly overriding Section 12h's normal
        // auto-expand for this control: a typed value beyond the bound
        // clamps to it instead of widening the slider's own range.
        v = Math.min(Math.max(v, mn), mx)
      } else {
        // Section 12h: typing beyond the current bound expands that bound
        // (typed value +/- 20%), not just a visual clamp of the slider
        // handle -- UNLESS that specific bound is runtime-locked via the
        // min/max label's own lock toggle below, in which case it clamps
        // instead (ported from TEMPLATE_DEV_PANEL.html 2026-10-11).
        if (v > mx) {
          if (isSliderBoundLocked(ctrl.key, 'max')) { v = mx } else {
            slider.max = v + Math.max(Math.abs(v), Math.abs(mx - mn), 1) * 0.2
            if (maxLabel && !maxLabel.querySelector('input')) maxLabel.textContent = slider.max
          }
        }
        if (v < mn) {
          if (isSliderBoundLocked(ctrl.key, 'min')) { v = mn } else {
            slider.min = v - Math.max(Math.abs(v), Math.abs(mx - mn), 1) * 0.2
            if (minLabel && !minLabel.querySelector('input')) minLabel.textContent = slider.min
          }
        }
      }
      slider.value = v
      numInput.value = round(v, 3)
      commit(ctrl, v)
    }
    slider.addEventListener('input', () => apply(slider.value))
    numInput.addEventListener('change', () => apply(numInput.value))
    numInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') numInput.blur() })

    // Editable min/max bound labels at each end of the track, ported
    // from TEMPLATE_DEV_PANEL.html's own 2026-09-28 addition ("provide
    // the min max numbers at their respective ends, and allow me to
    // click to edit these 2 values") -- same click-to-type interaction
    // as numInput above, but targets the slider's own min/max instead of
    // its current value. Session-only, same as this control's existing
    // §12h auto-expand -- neither the ORIGINAL min/max nor a typed
    // override is captured by Copy/Save (only the VALUE is, via
    // commit()), so this always resets to ctrl.min/ctrl.max on reload,
    // matching the pre-existing auto-expand's own behavior exactly.
    function buildBoundLabel(kind) {
      const boundEl = el('span', 'dp-slider-bound', { textContent: kind === 'min' ? ctrl.min : ctrl.max })
      boundEl.classList.toggle('dp-slider-bound-locked', isSliderBoundLocked(ctrl.key, kind))
      boundEl.addEventListener('click', (e) => {
        e.stopPropagation()
        if (boundEl.querySelector('input')) return
        const originalText = boundEl.textContent
        const boundInput = el('input', 'dp-minmax-input', { type: 'number', value: kind === 'min' ? slider.min : slider.max, step: ctrl.step || 'any' })
        boundEl.textContent = ''
        boundEl.appendChild(boundInput)
        // Lock/unlock toggle - ported from TEMPLATE_DEV_PANEL.html
        // 2026-10-11, always shown while editing a bound. Session-only,
        // same as the bound value itself (see this function's own top
        // comment).
        const lockLabel = el('label', 'dp-slider-bound-lock-toggle', { title: 'Lock: clamp the value to this bound instead of expanding it' })
        const lockCb = el('input', null, { type: 'checkbox', checked: isSliderBoundLocked(ctrl.key, kind) })
        lockLabel.appendChild(lockCb)
        lockLabel.appendChild(document.createTextNode('🔒'))
        boundEl.appendChild(lockLabel)
        lockLabel.addEventListener('click', (ev) => ev.stopPropagation())
        lockLabel.addEventListener('mousedown', (ev) => ev.preventDefault())
        lockCb.addEventListener('change', () => {
          setSliderBoundLocked(ctrl.key, kind, lockCb.checked)
          boundEl.classList.toggle('dp-slider-bound-locked', lockCb.checked)
        })
        boundInput.focus()
        boundInput.select()
        let settled = false
        const finalize = () => {
          if (settled) return
          settled = true
          let val = parseFloat(boundInput.value)
          if (isNaN(val)) val = parseFloat(kind === 'min' ? slider.min : slider.max)
          if (kind === 'min') slider.min = String(val); else slider.max = String(val)
          const curVal = parseFloat(slider.value)
          const newMin = parseFloat(slider.min), newMax = parseFloat(slider.max)
          if (curVal < newMin) apply(slider.min)
          else if (curVal > newMax) apply(slider.max)
          boundEl.textContent = val
        }
        const cancel = () => { settled = true; boundEl.textContent = originalText }
        boundInput.addEventListener('blur', () => setTimeout(finalize, 0))
        boundInput.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') finalize()
          if (ev.key === 'Escape') cancel()
        })
      })
      return boundEl
    }
    const minLabel = buildBoundLabel('min')
    const maxLabel = buildBoundLabel('max')

    row.appendChild(minLabel)
    row.appendChild(slider)
    row.appendChild(maxLabel)
    row.appendChild(numInput)
    // `apply` exposed here (CLAUDE.md §12x) so the slider multi-select
    // feature can batch-set another slider's value from outside this
    // closure, reusing the SAME clamp/auto-expand/lock logic above rather
    // than a 2nd copy of it.
    numEls[ctrl.key] = { slider, numInput, apply }
  }
  // §12f-1: dynamicDevice opt-in -- "Show in Mobile/Landscape" (Desktop-
  // only relevance) + "Independent from Desktop" (Mobile/Landscape-only
  // relevance) checkboxes, for the 4 uniform control types this covers
  // (matching TEMPLATE_DEV_PANEL.html's own stated scope -- NOT text/
  // list-picker/multi-select/button rows). Which one is actually
  // interactable/visible is decided by refreshDynamicDeviceRowChrome(),
  // called from refreshRowDisplaysForEditingTab() -- both checkboxes
  // always exist in this row's DOM regardless of tab, since this project
  // has one row per control, not 3.
  if (isDynamicDeviceCtrl(ctrl)) {
    const visCheckbox = el('input', 'dp-dynamic-device-checkbox', { type: 'checkbox', title: 'Show in Mobile/Landscape' })
    visCheckbox.addEventListener('click', (e) => e.stopPropagation())
    visCheckbox.addEventListener('change', () => {
      devVisibility[ctrl.key] = visCheckbox.checked
      refreshRowDisplaysForEditingTab()
      // Host extension point, added 2026-09-24 alongside onDeviceTabChanged
      // -- a host with its own logic derived from devVisibility (e.g. "is
      // this whole feature considered active on Mobile") has no other way
      // to know a per-row checkbox just changed it.
      if (hostOnDevVisibilityChanged) hostOnDevVisibilityChanged(ctrl.key)
    })
    const indepCheckbox = el('input', 'dp-dynamic-device-checkbox dp-dynamic-device-checkbox-2nd', { type: 'checkbox', title: 'Independent from Desktop' })
    indepCheckbox.addEventListener('click', (e) => e.stopPropagation())
    indepCheckbox.addEventListener('change', () => {
      if (editingDevice === 'desktop') return // defensive -- hidden on this tab, never real-clickable
      devIndependence[editingDevice][ctrl.key] = indepCheckbox.checked
      const partnerCtrl = curvePartnerCtrl(ctrl) // a curve and its Min / Max range switch together
      if (partnerCtrl) {
        devIndependence[editingDevice][partnerCtrl.key] = indepCheckbox.checked
        if (!indepCheckbox.checked) store[editingDevice][partnerCtrl.key] = store.desktop[partnerCtrl.key]
      }
      // Unchecking immediately snaps this row back to Desktop's current
      // value (matching the template's own identical behavior) -- while
      // CHECKED, store[editingDevice][ctrl.key] already holds whatever
      // it last mirrored from Desktop, which is exactly the right
      // starting point (no separate "retained value" store needed, per
      // this project's own §12f-1 comment above).
      if (!indepCheckbox.checked) store[editingDevice][ctrl.key] = store.desktop[ctrl.key]
      refreshRowDisplaysForEditingTab()
    })
    row.appendChild(visCheckbox)
    row.appendChild(indepCheckbox)
    if (numEls[ctrl.key]) { numEls[ctrl.key].visCheckbox = visCheckbox; numEls[ctrl.key].indepCheckbox = indepCheckbox }
  } else if (isVisibilityToggleCtrl(ctrl)) {
    const visCheckbox = el('input', 'dp-dynamic-device-checkbox', { type: 'checkbox', title: 'Show in Mobile/Landscape' })
    visCheckbox.addEventListener('click', (e) => e.stopPropagation())
    visCheckbox.addEventListener('change', () => {
      devVisibility[ctrl.key] = visCheckbox.checked
      refreshRowDisplaysForEditingTab()
      if (hostOnDevVisibilityChanged) hostOnDevVisibilityChanged(ctrl.key)
    })
    row.appendChild(visCheckbox)
    if (numEls[ctrl.key]) numEls[ctrl.key].visCheckbox = visCheckbox
  }
  return row
}

// A named-item picker (e.g. saved camera views): a scrollable list plus
// Save/Use/Rename/Delete buttons. Fully generic -- Save prompts for a name
// and calls ctrl.captureCurrent() (host-supplied) to snapshot whatever state
// the control represents; Use calls ctrl.onUse(item) with the selected
// item; Rename prompts for a new name and updates the item in place, keeping
// its saved data untouched; Delete just removes it from the array. The array
// itself (cfg[ctrl.key]) rides through the same store/Copy/Save/Reset
// pipeline as any other control's value -- no special-casing needed there.
// Ported from OKCILCOKCID's own single-file camera-preset UI
// (saveCameraPreset()/useCameraPreset()/deleteCameraPreset()), generalized
// here so devPanel.js stays camera-agnostic and any future saved-state
// picker can reuse it -- Rename (direct user request, "add the ability to
// rename any saved states") applies to every existing list-picker (Camera/
// Pose/Lighting/Toon Shading presets) with no per-project changes needed.
function buildListPickerRow(ctrl, row) {
  row.classList.add('dp-list-picker-row-container')
  const listEl = el('div', 'dp-list-picker')
  const btnRow = el('div', 'dp-list-picker-actions')
  const saveBtn = el('button', null, { type: 'button', textContent: 'Save' })
  const overwriteBtn = el('button', null, { type: 'button', textContent: 'Overwrite' })
  const useBtn = el('button', null, { type: 'button', textContent: 'Use' })
  const renameBtn = el('button', null, { type: 'button', textContent: 'Rename' })
  const deleteBtn = el('button', null, { type: 'button', textContent: 'Delete' })
  const addGroupBtn = el('button', null, { type: 'button', textContent: '+ Group' })
  // `ctrl.hideUseButton` (optional, additive) -- direct request 2026-09-19
  // ("Remove the Use button in both the camera and lighting settings in
  // the loading preview") for a control whose own paired `select`
  // dropdown already applies a picked item live via its own onChange
  // (see loadingPreviewCameraSelector/loadingPreviewLightingSelector in
  // main.js) -- a separate Use button became redundant/confusing there,
  // since using it doesn't update that dropdown's own persisted
  // selection. A control without this flag keeps the button exactly as
  // before.
  // ctrl.hostManaged (2026-10-14, Custom Click Function Selector): the items are things the HOST already owns (custom click functions), so there is nothing to Save / Overwrite / Use / Rename / Delete here - just organizing them
  // (+ Group, drag to order / nest) and, when the host supplies ctrl.onDuplicate, a Duplicate button. See also ctrl.itemToggle (a checkbox per item + group).
  const duplicateBtn = el('button', null, { type: 'button', textContent: 'Duplicate' })
  // ctrl.buttons (optional, with hostManaged): exactly these buttons, in this order - 'use', 'delete', 'import' (ctrl.onImportClick(button)), 'duplicate', 'group'.
  const hostImportBtn = el('button', null, { type: 'button', textContent: 'Import' })
  if (ctrl.hostManaged && Array.isArray(ctrl.buttons)) {
    const byName = { use: useBtn, delete: deleteBtn, import: hostImportBtn, duplicate: duplicateBtn, rename: renameBtn, group: addGroupBtn }
    ctrl.buttons.forEach((n) => { if (byName[n]) btnRow.append(byName[n]) })
  }
  else if (ctrl.hostManaged) { if (ctrl.onDuplicate) btnRow.append(duplicateBtn); btnRow.append(addGroupBtn) }
  else if (ctrl.hideUseButton) btnRow.append(saveBtn, overwriteBtn, renameBtn, deleteBtn, addGroupBtn)
  else btnRow.append(saveBtn, overwriteBtn, useBtn, renameBtn, deleteBtn, addGroupBtn)
  // Cross-project pose export/import (direct user request): export ships
  // whatever's CHECKED (entry.exportChecked) as a plain JSON array to the
  // clipboard -- the exact same navigator.clipboard pattern the panel's
  // own "Copy Settings" button already uses, so no new transport/backend
  // is needed. Import reads the clipboard back and MERGES by name (same-
  // name item overwrites in place, everything else untouched) using the
  // same "overwrite if the name already exists" rule Save's own button
  // already applies -- never wipes the rest of the list. Both are opt-in
  // per control (ctrl.exportable/ctrl.importable) since only HANDO's own
  // savedPoses control exports and only HANDY DANDIES' own savedPoses
  // control imports -- every other picker (Cameras/Lighting/Toon/Tween
  // Sequences) is untouched.
  let exportBtn = null
  let importBtn = null
  if (ctrl.exportable) {
    exportBtn = el('button', null, { type: 'button', textContent: 'Export Selected' })
    btnRow.appendChild(exportBtn)
  }
  if (ctrl.importable) {
    importBtn = el('button', null, { type: 'button', textContent: 'Import' })
    btnRow.appendChild(importBtn)
  }
  // ctrl.sortOptions = [{ key, label, get(item), defaultDir?, sortGroups? }] (2026-11-19, ported from HANDO's Hand Model Selector): a "Sort by" select plus an up / down button above the list. Picking an option (or flipping the
  // direction) reorders the items once; the new order is ordinary saved data like a drag-reorder. Items without a value for the key go last.
  let sortSelect = null
  let sortDirBtn = null
  if (ctrl.sortOptions && ctrl.sortOptions.length) {
    const sortRow = el('div', 'dp-lp-sort-row')
    sortRow.appendChild(el('span', 'dp-lp-sort-label', { textContent: 'Sort by' }))
    sortSelect = el('select', 'dp-lp-sort-select')
    sortSelect.appendChild(el('option', null, { value: '', textContent: '...' }))
    ctrl.sortOptions.forEach((o) => sortSelect.appendChild(el('option', null, { value: o.key, textContent: o.label })))
    sortDirBtn = el('button', 'dp-lp-sort-dir', { type: 'button', textContent: '↑', title: 'Ascending (click to flip)' })
    sortRow.append(sortSelect, sortDirBtn)
    row.appendChild(sortRow)
  }
  row.appendChild(listEl)
  row.appendChild(btnRow)
  const entry = {
    type: 'list-picker', ctrl, listEl, items: (ctrl.def || []).slice(),
    // multiSelected/selectAnchor added 2026-09-15 (direct request: "allow
    // me to shift click to select multiple selections... if i click the
    // +group button, It will automatically place the selected items in
    // the new group") -- selectedItem stays the SINGLE, existing "active"
    // item Use/Rename/Overwrite/Delete already act on, unchanged; those 4
    // buttons deliberately still only ever touch one item, since nothing
    // asked for them to become batch operations. multiSelected (a Set,
    // always a superset containing at least selectedItem whenever
    // anything is selected) is the NEW, separate concept +Group reads to
    // decide what to auto-assign into the group it creates -- see
    // renderListPickerItemRow()'s own click handler and addGroupBtn's own
    // handler, below.
    selectedItem: null, multiSelected: new Set(), selectAnchor: null,
    // groupOrder added 2026-09-15 (direct request: "place the new group at
    // the top of the list instead of the bottom") -- an explicit top-level
    // GROUP NAME priority list (newest-created first), separate from
    // pendingGroups (which only tracks EMPTY groups) since a "new group"
    // can be either empty or auto-assigned-with-items, and the render
    // order needs to correctly rank a brand-new group above EVERY existing
    // group regardless of which of those 2 kinds either one is. Cleared
    // entirely the instant the user manually drags any group (see
    // syncListPickerFromDom()) -- past that point the DOM/array order IS
    // the source of truth the user just set by hand, and re-imposing a
    // stale creation-order priority on top of it would silently undo
    // their own drag on the next re-render.
    groupOrder: [],
    collapsedGroups: new Set(), pendingGroups: [], exportChecked: new Set(),
    selectedGroups: new Set(), // group paths picked with Ctrl / Cmd-click on a header (for Rename / Duplicate)
    lastPick: 'item', // 'item' | 'group': which kind the Rename button acts on
    // No-selection "+Group" placement (2026-10-25 port, adapted from
    // TEMPLATE_DEV_PANEL.html's own lastInteractedDevGroup -- see
    // addGroupBtn's own click handler below for the full reasoning and
    // the 2 triggers that update this). A full group PATH ('' meaning
    // top-level, i.e. "nothing tracked yet"), not a DOM node -- this
    // control's own groups are flat path strings, not elements.
    lastInteractedGroupPath: ''
  }
  numEls[ctrl.key] = entry
  if (sortSelect) {
    entry.sortDir = 'asc'
    const applySort = () => { if (sortSelect.value) applyListPickerSort(entry, sortSelect.value, entry.sortDir) }
    sortSelect.addEventListener('change', () => {
      entry.sortKey = sortSelect.value // handed to ctrl.itemMeta(item, sortKey) so a row can show the value it is sorted by
      const opt = ctrl.sortOptions.find((o) => o.key === sortSelect.value)
      if (opt && opt.defaultDir) { entry.sortDir = opt.defaultDir; sortDirBtn.textContent = entry.sortDir === 'desc' ? '↓' : '↑' }
      applySort()
    })
    sortDirBtn.addEventListener('click', () => {
      entry.sortDir = entry.sortDir === 'desc' ? 'asc' : 'desc'
      sortDirBtn.textContent = entry.sortDir === 'desc' ? '↓' : '↑'
      sortDirBtn.title = entry.sortDir === 'desc' ? 'Descending (click to flip)' : 'Ascending (click to flip)'
      applySort()
    })
  }
  // First press inside this picker ends its startup state (see renderListPickerRows): groups it gets later behave normally.
  row.addEventListener('pointerdown', () => { entry.userTouched = true }, true)

  saveBtn.addEventListener('click', () => {
    const label = ctrl.itemLabel || 'Item'
    const name = prompt(label + ' name:', label + ' ' + (entry.items.length + 1))
    if (!name) return
    const data = ctrl.captureCurrent ? ctrl.captureCurrent() : {}
    // Bug fix (direct user report, 2026-09-10, on the Pose picker
    // specifically): saving under a name that already exists used to
    // silently ADD a second, separate item with the same name rather than
    // updating the existing one -- 2 real, DIFFERENT saved poses both
    // ended up named "PRESNAP", and anything that looks a saved item up
    // BY NAME (the Tween group's own resolveTweenPoses(), main.js) always
    // resolved to the older of the two, while this picker's own "Use"
    // button (which selects by clicked list POSITION, never by name) kept
    // showing whichever one was actually clicked -- confusing on its own,
    // and a landmine for any future name-based lookup. Now asks before
    // overwriting instead of duplicating silently.
    const existing = entry.items.find((it) => it.name === name)
    if (existing) {
      if (!confirm(`"${name}" already exists. Overwrite it?`)) return
      // Preserves the existing item's .group -- overwriting by name isn't
      // supposed to silently evict an item from whatever group it's in.
      entry.items = entry.items.map((it) => (it === existing ? { name, ...data, ...(it.group ? { group: it.group } : {}) } : it))
    } else {
      entry.items = entry.items.concat([{ name, ...data }])
    }
    commit(ctrl, entry.items)
    renderListPickerRows(entry)
  })
  // Direct user request: "provide an overwrite button so i dont have to
  // type the name in" -- re-captures current state into whichever item is
  // already selected, keeping its name and group exactly as they are, no
  // prompt at all.
  overwriteBtn.addEventListener('click', () => {
    if (!entry.selectedItem) return
    const target = entry.selectedItem
    const data = ctrl.captureCurrent ? ctrl.captureCurrent() : {}
    entry.items = entry.items.map((it) => (it === target ? { name: it.name, ...data, ...(it.group ? { group: it.group } : {}) } : it))
    entry.selectedItem = entry.items.find((it) => it.name === target.name && it.group === target.group) || null
    commit(ctrl, entry.items)
    renderListPickerRows(entry)
  })
  useBtn.addEventListener('click', () => {
    if (entry.selectedItem && ctrl.onUse) ctrl.onUse(entry.selectedItem)
  })
  renameBtn.addEventListener('click', () => {
    if (entry.lastPick === 'group' && entry.selectedGroups.size) {
      if (entry.selectedGroups.size !== 1) { flashBtn(renameBtn, 'Pick one group'); return }
      renameListPickerGroup(entry, Array.from(entry.selectedGroups)[0])
      return
    }
    if (!entry.selectedItem) { flashBtn(renameBtn, 'Select one'); return }
    const target = entry.selectedItem
    const name = prompt('Rename to:', target.name)
    if (!name || name === target.name) return
    if (ctrl.onRename) { ctrl.onRename(target, name); return } // a host-managed list renames the real thing (ctrl.onRename), not just the label
    entry.items = entry.items.map((it) => (it === target ? { ...it, name } : it))
    entry.selectedItem = entry.items.find((it) => it === target) || null
    commit(ctrl, entry.items)
    renderListPickerRows(entry)
  })
  deleteBtn.addEventListener('click', () => {
    // Every selected item goes (2026-10-15, direct request: "allow me to select multiple items, then click delete to delete them all"): Shift-click a range / Ctrl-click to add, then Delete. The one clicked item is deleted as before.
    const targets = entry.items.filter((it) => entry.multiSelected.has(it) || it === entry.selectedItem)
    if (!targets.length) return
    if (targets.length > 1 && !confirm('Delete ' + targets.length + ' items (' + targets.slice(0, 6).map((it) => it.name).join(', ') + (targets.length > 6 ? ', ...' : '') + ')?')) return
    // A host veto (e.g. the model in use) spares just that item.
    const removedItems = targets.filter((it) => !(ctrl.onBeforeDelete && ctrl.onBeforeDelete(it, deleteBtn) === false))
    if (!removedItems.length) return
    const goneSet = new Set(removedItems)
    entry.items = entry.items.filter((it) => !goneSet.has(it))
    entry.selectedItem = null
    // Multi-select cleared too (added 2026-09-15) -- a stale reference to
    // the just-deleted item is harmless on its own (it's simply no longer
    // in entry.items for +Group's own .map() to find), but OTHER items
    // still sitting in a leftover multiSelected from before this delete
    // could otherwise get silently auto-grouped by a later +Group click
    // with nothing visibly re-selected in between.
    entry.multiSelected = new Set()
    entry.selectAnchor = null
    commit(ctrl, entry.items)
    renderListPickerRows(entry)
    if (ctrl.onDeleted) removedItems.forEach((it) => ctrl.onDeleted(it))
  })
  // Direct user request: let a picker's own items be organized into groups.
  // Adds an empty group header to drag items into -- see
  // renderListPickerRows()'s own comment for why an empty group doesn't
  // survive a reload until it actually has a member. CORRECTED 2026-09-15
  // (direct follow-up, alongside shift-click multi-select above): "When
  // one or multiple selections are made, and if i click the +group
  // button, It will automatically place the selected items in the new
  // group." If anything is currently selected (entry.multiSelected is
  // never empty once a row's been clicked at least once), the new group
  // is created ALREADY populated with those items (re-parenting any that
  // were previously in a different group -- "place" reads as move, not
  // copy) instead of landing empty -- the plain-empty-group path below is
  // now only reached with nothing selected yet, unchanged from before.
  // CORRECTED AGAIN 2026-09-15, same day: "place the new group at the top
  // of the list instead of the bottom" -- prepending the new name to
  // entry.groupOrder (for EITHER case) is what actually achieves this;
  // see renderListPickerRows()'s own comment for why array position alone
  // (an earlier version of this fix) wasn't enough once an empty AND an
  // auto-assigned group could both be in play at once.
  const flashBtn = (btn, msg) => { const orig = btn.textContent; btn.textContent = msg; setTimeout(() => { btn.textContent = orig }, 1400) }
  hostImportBtn.addEventListener('click', () => { if (ctrl.onImportClick) ctrl.onImportClick(hostImportBtn) })
  duplicateBtn.addEventListener('click', () => {
    // Selected groups (Ctrl / Cmd-click a header) are duplicated whole: a new group "<name> Copy" holding a copy of every item in it, subgroups included; items inside a selected group are not duplicated twice.
    const groups = Array.from(entry.selectedGroups)
    const inSelectedGroup = (it) => groups.some((p) => it.group && (it.group === p || it.group.startsWith(p + LP_GROUP_PATH_SEP)))
    const picked = entry.items.filter((x) => entry.multiSelected.has(x) && !inSelectedGroup(x))
    if (!picked.length && !groups.length && entry.selectedItem) picked.push(entry.selectedItem)
    if (!picked.length && !groups.length) { flashBtn(duplicateBtn, 'Select one'); return }
    if (!ctrl.onDuplicate) return
    // Run one after another (each duplicate builds a whole function group and awaits), never all at once.
    const tasks = []
    picked.forEach((it) => tasks.push(() => ctrl.onDuplicate(it))) // every selected item, in list order
    const taken = new Set([...entry.items.map((it) => it.group).filter(Boolean), ...entry.pendingGroups])
    groups.forEach((path) => {
      const parts = path.split(LP_GROUP_PATH_SEP)
      const leaf = parts.pop()
      const parent = parts.join(LP_GROUP_PATH_SEP)
      const make = (nm) => (parent ? parent + LP_GROUP_PATH_SEP + nm : nm)
      let nm = leaf + ' Copy'
      for (let n = 2; taken.has(make(nm)); n++) nm = leaf + ' Copy ' + n
      const newPath = make(nm)
      taken.add(newPath)
      entry.items.filter((it) => it.group && (it.group === path || it.group.startsWith(path + LP_GROUP_PATH_SEP)))
        .forEach((it) => tasks.push(() => ctrl.onDuplicate(it, { group: newPath + it.group.slice(path.length) })))
    })
    ;(async () => { for (const task of tasks) { try { await task() } catch (err) { console.error('Duplicate failed', err) } } })()
    entry.selectedGroups = new Set()
    entry.listEl.querySelectorAll('.dp-lp-group-selected').forEach((g) => g.classList.remove('dp-lp-group-selected'))
  })
  addGroupBtn.addEventListener('click', () => {
    // Placement, CORRECTED 2026-10-25 -- adapted from
    // TEMPLATE_DEV_PANEL.html's own 2026-10-25 addDevGroup() rework (same
    // 2 rules as the top-level dev-panel groups' own addGroupBtn handler
    // -- see its comment, above in this file, for the full reasoning) to
    // THIS control's own flat path-string group model: item.group /
    // entry.pendingGroups hold "Parent/Child"-style LP_GROUP_PATH_SEP-
    // joined paths, not nested DOM nodes (see renderListPickerRows()'s
    // own comment). "Insert directly before the first selected item, in
    // its own current parent" becomes "nest the new group under the SAME
    // group path as the first selected item" -- this model has no
    // sibling ORDER for a group among a parent's own items
    // (renderGroupNode() always renders a node's own items before its
    // subgroups, in natural occurrence order), the way the top-level
    // panel's real DOM nodes support arbitrary row/group interleaving, so
    // "directly before" doesn't translate literally here; nesting at the
    // right level is what carries over. entry.groupOrder's own
    // "newest-first" priority (2026-09-15) only ever ranks TOP-LEVEL
    // group names, so it's only pushed to when the new group ends up
    // AT the top level (no selection and nothing tracked, i.e. the
    // pre-existing fallback below) -- harmless to leave untouched for a
    // nested path, since renderListPickerRows() only consults it for
    // `topOrder`, which a nested path is never part of.
    //
    // WITHOUT a selection: entry.lastInteractedGroupPath (see its own
    // declaration comment) if still a real group in this picker --
    // nested under IT. Falls back to this control's existing top-of-
    // top-level-list placement when nothing's been interacted with yet,
    // or the tracked path no longer exists.
    const firstSelected = entry.multiSelected.size > 0 ? Array.from(entry.multiSelected)[0] : null
    const existingPaths = new Set([...entry.items.map((it) => it.group).filter(Boolean), ...entry.pendingGroups])
    let parentPath = ''
    if (firstSelected) {
      parentPath = firstSelected.group || ''
    } else if (entry.lastInteractedGroupPath && existingPaths.has(entry.lastInteractedGroupPath)) {
      parentPath = entry.lastInteractedGroupPath
    }
    const makePath = (leaf) => (parentPath ? parentPath + LP_GROUP_PATH_SEP + leaf : leaf)
    let leaf = 'New Group'
    let n = 2
    while (existingPaths.has(makePath(leaf))) { leaf = 'New Group (' + n + ')'; n++ }
    const name = makePath(leaf)
    if (!parentPath) entry.groupOrder = [name, ...entry.groupOrder]
    if (entry.multiSelected.size > 0) {
      entry.items = entry.items.map((it) => (entry.multiSelected.has(it) ? { ...it, group: name } : it))
      entry.multiSelected = new Set()
      entry.selectedItem = null
      entry.selectAnchor = null
      commit(ctrl, entry.items)
    } else {
      entry.pendingGroups = entry.pendingGroups.concat([name])
    }
    renderListPickerRows(entry)
  })
  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      const checked = entry.items.filter((it) => entry.exportChecked.has(it))
      if (checked.length === 0) { flashBtn(exportBtn, 'Check items first'); return }
      // CHANGED 2026-10-19: keeps .group (the full "/" path; empty = ungrouped) so an import rebuilds the same groups and nesting - and the export's group overwrites an existing same-name item's group (mergeImportedItem()).
      const payload = checked.map((it) => { const o = { ...it, group: it.group || '' }; return ctrl.exportTransform ? ctrl.exportTransform(o) : o }) // ctrl.exportTransform (optional): tag / convert an item on its way out (main.js: Loading Preview camera + lighting are in this project's own frame)
      try {
        await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
        flashBtn(exportBtn, `Copied ${checked.length}!`)
      } catch (err) { flashBtn(exportBtn, 'Copy failed') }
    })
  }
  if (importBtn) {
    importBtn.addEventListener('click', async () => {
      let text
      try {
        text = await navigator.clipboard.readText()
      } catch (err) {
        // Clipboard read can be blocked (permissions, insecure context) --
        // prompt() as a manual-paste fallback rather than a dead end.
        text = prompt('Paste exported poses JSON:', '')
        if (!text) return
      }
      let incoming
      try {
        incoming = JSON.parse(text)
        if (!Array.isArray(incoming)) throw new Error('not an array')
      } catch (err) { flashBtn(importBtn, 'Invalid JSON'); return }
      // Same "same-name overwrites, everything else untouched" rule as
      // Save's own button -- an import never wipes the existing list, and
      // never duplicates an already-present name.
      // ctrl.importTransform (optional, additive) -- lets a specific
      // list-picker convert an incoming item before it's merged in, e.g.
      // HANDY DANDIES' own HANDO camera/lighting coordinate-frame
      // converter (main.js). A control without this property behaves
      // exactly as before -- untouched raw passthrough.
      let items = entry.items.slice()
      incoming.forEach((incomingItem) => {
        if (!incomingItem || typeof incomingItem.name !== 'string') return
        let item = ctrl.importTransform ? ctrl.importTransform(incomingItem) : incomingItem
        // the transform may drop an EMPTY group key (= "ungrouped"); the export's own group statement is what counts
        if (Object.prototype.hasOwnProperty.call(incomingItem, 'group')) item = { ...item, group: incomingItem.group }
        items = mergeImportedItem(items, item)
      })
      items = nestImportedGroups(items, incoming.map((q) => q && q.group).filter(Boolean))
      entry.items = items
      commit(ctrl, entry.items)
      renderListPickerRows(entry)
      flashBtn(importBtn, `Imported ${incoming.length}!`)
    })
  }
  renderListPickerRows(entry)
  // Direct user request: drag-and-drop reordering, and dragging items
  // between groups -- reuses the exact same generic pointer-drag engine
  // the outer settings panel already uses for its own groups/rows
  // (setupReorder), scoped to just THIS picker's own listEl so different
  // pickers' items never interfere with each other. Called once here (not
  // inside renderListPickerRows, which reruns on every Save/Delete/etc --
  // re-attaching a pointerdown listener to listEl every render would stack
  // duplicates, since listEl itself survives innerHTML='' clears).
  // Groups reorder among top-level siblings (target: listEl itself) and can ALSO be dragged into ANY group's body at any depth, except their own: unlimited nesting (2026-10-19). Needs its own onDrop too (not
  // just the item-drag below) -- promoting/demoting a group changes every
  // one of its members' own .group PATH, which only syncListPickerFromDom
  // (reading the new DOM position) can resolve.
  setupReorder(listEl, 'dp-lp-group', 'dp-lp-group-handle', (item) => {
    // UNLIMITED nesting (2026-10-19): a group can be dropped into ANY group body at any depth, except its own (or one inside it).
    const allBodies = Array.from(listEl.querySelectorAll('.dp-lp-group-body')).filter((b) => !item.contains(b))
    return [listEl, ...allBodies]
  }, () => syncListPickerFromDom(entry))
  setupReorder(listEl, 'dp-list-picker-row', 'dp-lp-row-handle',
    () => Array.from(listEl.querySelectorAll('.dp-lp-group-body, .dp-lp-ungrouped-body')),
    () => syncListPickerFromDom(entry), null, null, (item) => {
      // Multi-select drag (direct request 2026-10-19: "if i select
      // mulptiple items, then click and drag one of their icons to
      // reorder, it will reorder all the selected items with it"). Only
      // kicks in when the grabbed row's own item is itself part of a
      // real (size > 1) multi-selection -- grabbing an UNselected row's
      // handle while other rows happen to be selected still drags just
      // that one row, matching how a plain click elsewhere already
      // clears/reassigns the selection.
      if (entry.multiSelected.size <= 1 || !entry.multiSelected.has(item.__item)) return [item]
      const ordered = Array.from(listEl.querySelectorAll('.dp-list-picker-row'))
      return ordered.filter((r) => entry.multiSelected.has(r.__item))
    })
}

// Opens an inline rename editor in place of `displayEl`'s text (a group's
// title span, or a row's label) -- `key` is the STABLE identity to store the
// override under (a group's original title, or a control's own `.key`),
// `originalText` is what to show/restore when no override is set. Enter
// commits, Escape (or blur with no real change) reverts to the plain text.
function openTextEditFor(displayEl, key, originalText) {
  if (displayEl.querySelector('textarea')) return
  const currentValue = key in textOverrides ? textOverrides[key] : originalText
  const originalHTML = displayEl.innerHTML
  const input = el('textarea', null, { rows: 1, value: currentValue })
  displayEl.textContent = ''
  displayEl.appendChild(input)
  input.focus()
  input.select()
  // Stop this element's own drag-reorder pointerdown listener (setupReorder)
  // from ever seeing events that originate inside the textarea.
  input.addEventListener('pointerdown', (ev) => ev.stopPropagation())
  input.addEventListener('click', (ev) => ev.stopPropagation())
  let settled = false
  function commit() {
    if (settled) return
    settled = true
    const typed = input.value
    if (typed === '' || typed === originalText) delete textOverrides[key]
    else textOverrides[key] = typed
    displayEl.textContent = key in textOverrides ? textOverrides[key] : originalText
  }
  function cancel() {
    if (settled) return
    settled = true
    displayEl.innerHTML = originalHTML
  }
  input.addEventListener('blur', commit)
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); input.blur() }
    else if (ev.key === 'Escape') cancel()
  })
}

// Re-applies every stored override to the DOM -- called after Reset/a fresh
// load populates `textOverrides` from saved state, and once up front so a
// custom group recreated by applyOrder() (built via this same function)
// picks up its own override too.
// Sets (or clears, if `text` is null/undefined) one saved rename directly
// -- a thin, deliberate exception to "rename only happens through
// openTextEditFor()'s own UI interaction": a host file occasionally needs
// to apply a KNOWN, already-decided rename programmatically (e.g. a
// canonical reference layout applied to every new/restored instance of
// something), not simulate a user double-clicking a title. Does not
// touch the DOM itself -- call applyTextOverrides() afterward to refresh
// visible labels, same as any other textOverrides change.
export function setDevTextOverride(key, text) {
  if (text === null || text === undefined) delete textOverrides[key]
  else textOverrides[key] = text
}
export function applyTextOverrides() {
  document.querySelectorAll('.dp-group-title-text').forEach((titleText) => {
    const group = titleText.closest('.dp-group')
    const key = group ? group.dataset.key : null
    if (key) titleText.textContent = key in textOverrides ? textOverrides[key] : key
  })
  document.querySelectorAll('.dp-row > label').forEach((label) => {
    const row = label.closest('.dp-row')
    const ctrl = row ? findCtrl(row.dataset.key) : null
    if (ctrl) label.textContent = ctrl.key in textOverrides ? textOverrides[ctrl.key] : ctrl.label
  })
}

// Builds one group's DOM shell (header w/ drag handle + collapse-arrow +
// title, plus an empty body) -- shared by buildDevPanel() (the project's
// own code-defined groups), addCustomGroup() (a group the user creates via
// "+ Add Group"), and applyOrder() (recreating a user-created group that
// doesn't exist in DEV_GROUPS at all -- the only way one survives a reload).
// Group lock icon -- ported from Clicko's own dev panel ("add a lock icon
// that i can select. If selected, the settings within that group cannot
// be reordered or moved into another group"). Lock state lives on the
// group element itself (a `dp-group-locked` class), same idiom this file
// already uses for collapsed state (`.collapsed`), rather than a separate
// tracked Set the way Clicko's own port needed -- captureGroup()/
// applyOrder() below persist it the exact same way they already persist
// `collapsed`. Only gates .dp-row reordering (setupReorder's own
// row-handle call, below) -- a locked group can still be dragged/
// reordered/nested as a whole among other groups, same as Clicko's own
// semantics ("never gates the group itself, only its rows").
function syncGroupLockIcon(g, icon) {
  const locked = g.classList.contains('dp-group-locked')
  icon.textContent = locked ? '🔒' : '🔓'
  icon.title = locked ? 'Locked -- click to unlock' : 'Unlocked -- click to lock'
}
// Generic collapsible log box - ported from TEMPLATE_DEV_PANEL.html
// 2026-10-11 ("all log type text boxes are inherently collapsible").
// Inserts a small chevron header directly before `logEl` and toggles
// `.dp-log-collapsed` on it - separate from the group's own collapse.
// Exported for main.js's own 5 hand-built log widgets (this engine has
// no built-in log widget of its own, unlike the template/HANDYSET/HANDO).
export function makeLogBoxCollapsible(logEl, label) {
  const header = el('div', 'dp-log-box-header', { textContent: '▼ ' + label })
  logEl.parentElement.insertBefore(header, logEl)
  header.addEventListener('click', () => {
    const collapsed = logEl.classList.toggle('dp-log-collapsed')
    header.textContent = (collapsed ? '▶ ' : '▼ ') + label
  })
  return header
}
// Records `g` as the most recently "interacted with" group for
// addGroupBtn's own no-selection placement rule (see
// `lastInteractedDevGroup`'s own declaration comment above) -- a plain
// module-level setter, not a closure, since this is called from both a
// top-level function (createGroupElement()'s own header click handler,
// below) and from inside initDevPanel()'s closure (the delegated
// input/change listener), neither of which has access to the other's
// scope.
function recordDevGroupInteraction(g) {
  if (!g || !g.classList || !g.classList.contains('dp-group')) return
  lastInteractedDevGroup = g
}
export function createGroupElement(title) {
  const g = el('div', 'dp-group')
  g.dataset.key = title
  const h = el('div', 'dp-group-header')
  const titleText = el('span', 'dp-group-title-text', { textContent: title })
  const lockIcon = el('span', 'dp-group-lock-icon')
  syncGroupLockIcon(g, lockIcon)
  lockIcon.addEventListener('click', (e) => {
    e.stopPropagation()
    const nowLocked = !g.classList.contains('dp-group-locked')
    g.classList.toggle('dp-group-locked', nowLocked)
    syncGroupLockIcon(g, lockIcon)
    // Ported from the template's own 2026-10-06 change ("when i lock a group, all subgroups get locked as well,
    // and vice versa to unlock"): every nested group, at any depth, takes the same state and icon.
    g.querySelectorAll('.dp-group').forEach((sub) => {
      sub.classList.toggle('dp-group-locked', nowLocked)
      const subIcon = sub.querySelector(':scope > .dp-group-header .dp-group-lock-icon')
      if (subIcon) syncGroupLockIcon(sub, subIcon)
    })
  })
  // Also stops pointerdown -- setupReorder()'s own group-drag listener is
  // armed by .dp-drag-handle, not this icon, but the icon visually sits in
  // the same header row; stopping propagation here just keeps a click on
  // the icon from ever being misread as the start of anything else.
  lockIcon.addEventListener('pointerdown', (e) => e.stopPropagation())
  // §12f-1 group-level cascade checkboxes -- a pure write-through
  // convenience with NO persisted state of its own (matching the
  // template's own design decision), so it works correctly for a
  // custom "+ Add Group" group and survives drag-reordering for free.
  // Hidden by default; shown/hidden and checked/unchecked purely by
  // refreshGroupCascadeChrome() below, called from
  // refreshRowDisplaysForEditingTab() alongside every row's own chrome.
  const visCascadeCheckbox = el('input', 'dp-group-cascade-checkbox', { type: 'checkbox', title: 'Show in Mobile/Landscape (whole group)' })
  visCascadeCheckbox.style.display = 'none'
  visCascadeCheckbox.addEventListener('click', (e) => e.stopPropagation())
  visCascadeCheckbox.addEventListener('change', () => {
    forEachVisibilityDescendant(g, (ctrl) => { devVisibility[ctrl.key] = visCascadeCheckbox.checked })
    refreshRowDisplaysForEditingTab()
    // Host extension point, added 2026-09-24 -- see buildRow()'s own
    // identical row-level call for the full reasoning; `null` (not one
    // specific ctrl.key) since this changed every descendant at once.
    if (hostOnDevVisibilityChanged) hostOnDevVisibilityChanged(null)
  })
  const indepCascadeCheckbox = el('input', 'dp-group-cascade-checkbox dp-dynamic-device-checkbox-2nd', { type: 'checkbox', title: 'Independent from Desktop (whole group)' })
  indepCascadeCheckbox.style.display = 'none'
  indepCascadeCheckbox.addEventListener('click', (e) => e.stopPropagation())
  indepCascadeCheckbox.addEventListener('change', () => {
    if (editingDevice === 'desktop') return // defensive -- hidden on this tab
    forEachDynamicDeviceDescendant(g, (ctrl) => {
      devIndependence[editingDevice][ctrl.key] = indepCascadeCheckbox.checked
      if (!indepCascadeCheckbox.checked) store[editingDevice][ctrl.key] = store.desktop[ctrl.key]
    })
    refreshRowDisplaysForEditingTab()
  })
  // Undock/Dock (ported from TEMPLATE_DEV_PANEL.html, direct request:
  // "the setting group docking function in the dev panel template" --
  // pops this ONE group's content into its own floating panel, resizable/
  // movable the same way the main panel is, then docks back into its
  // exact original position on a 2nd click. Session-only, no persistence
  // across reload -- same as the template's own design, a live viewing
  // convenience, not a saved layout choice. Positioned in the header
  // between the device checkbox and the lock icon, per direct layout
  // request ("the lock icon should always be on the far right... left of
  // that is the undocking icon... left of that will be the Mobile/
  // Landscape checkbox").
  const undockBtn = el('span', 'dp-group-undock-btn', { textContent: '↗', title: 'Undock this group into its own floating panel' })
  undockBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleGroupUndock(g, undockBtn) })
  undockBtn.addEventListener('pointerdown', (e) => e.stopPropagation())
  h.append(
    el('span', 'dp-drag-handle', { textContent: '⠿' }), el('span', 'arrow', { textContent: '▼' }), titleText,
    visCascadeCheckbox, indepCascadeCheckbox, undockBtn, lockIcon
  )
  const gb = el('div', 'dp-group-body')
  h.addEventListener('click', (e) => {
    if (e.target.closest('.dp-drag-handle')) return
    if (e.target.closest('.dp-group-lock-icon')) return
    if (e.target.closest('.dp-group-undock-btn')) return
    if (e.target.closest('.dp-group-cascade-checkbox')) return
    // A "mandatory gated subgroup" (Offset/Rotation/Animation Speed
    // Curve/Start Time Curve/Retransition -- direct request, "checkbox
    // within its label") moves its own On/Off row bodily into this
    // header (see main.js's own wrapGatedSubgroup()) -- without this
    // guard, clicking that checkbox would ALSO toggle collapse on the
    // exact same click, since the row's own click bubbles up to here.
    if (e.target.closest('.dp-group-gate-row')) return
    if (textEditModeEnabled) { openTextEditFor(titleText, title, title); return }
    g.classList.toggle('collapsed')
    // Direct request (ported from TEMPLATE_DEV_PANEL.html's own 2026-10-25
    // recordDevGroupInteraction() call): expanding a group counts as
    // "interacting with" it, for addGroupBtn's own no-selection placement
    // rule. Only the EXPAND transition counts, never collapse.
    if (!g.classList.contains('collapsed')) recordDevGroupInteraction(g)
  })
  g.appendChild(h)
  g.appendChild(gb)
  g._visCascadeCheckbox = visCascadeCheckbox
  g._undockBtn = undockBtn
  g._indepCascadeCheckbox = indepCascadeCheckbox
  return g
}
// Undock/Dock mechanism (ported from TEMPLATE_DEV_PANEL.html -- see
// createGroupElement()'s own undockBtn comment for the full request).
// `undockedGroups` maps the group element -> {panel, parent, nextSibling,
// btn}, the same real-DOM-node-preservation technique this file's own
// Undo/Delete already use for byte-identical restoration (not a rebuild
// from captured data, which could drift) -- docking back always restores
// the EXACT original position, even after other groups above/below it
// have been reordered while this one was floating.
const undockedGroups = new Map()
// Builds the floating panel one group's content moves into while
// undocked -- reuses this file's own initPanelDrag()/initResizeHandles()
// verbatim (both are already fully generic over any panel/header pair,
// not hardcoded to the ONE main panel), plus the main panel's own
// `.dp-panel`/`.dp-header`/`.dp-title`/`.dp-body` classes for matching
// chrome, so this needed zero new CSS beyond the button/undocked-state
// markers below.
function createUndockPanel(g, titleText) {
  const rect = g.getBoundingClientRect()
  const panel = el('div', 'dp-panel dp-undock-panel')
  panel.style.position = 'fixed'
  panel.style.left = Math.round(rect.left) + 'px'
  panel.style.top = Math.round(rect.top) + 'px'
  panel.style.width = Math.max(240, Math.round(rect.width)) + 'px'
  panel.style.height = Math.min(window.innerHeight - Math.round(rect.top) - 20, Math.max(160, Math.round(rect.height) + 60)) + 'px'
  panel.style.right = 'auto'
  const header = el('div', 'dp-header')
  const titleSpan = el('span', 'dp-title', { textContent: titleText })
  const dockBtn = el('button', 'dp-icon-btn', { textContent: '⇱', title: 'Dock this group back into the dev panel' })
  dockBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    const entry = undockedGroups.get(g)
    if (entry) toggleGroupUndock(g, entry.btn)
  })
  header.append(titleSpan, dockBtn)
  panel.appendChild(header)
  const body = el('div', 'dp-body')
  body.appendChild(g)
  panel.appendChild(body)
  ;['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach((dir) => {
    const handle = el('div', `dp-resize dp-resize-${dir}`)
    handle.dataset.dir = dir
    panel.appendChild(handle)
  })
  document.body.appendChild(panel)
  initPanelDrag(panel, header)
  initResizeHandles(panel)
  return panel
}
// Toggles ONE group between docked (living in its normal place inside the
// main dev panel) and undocked (living in its own floating panel).
function toggleGroupUndock(g, btn) {
  const entry = undockedGroups.get(g)
  if (entry) {
    if (entry.nextSibling && entry.nextSibling.parentElement === entry.parent) {
      entry.parent.insertBefore(g, entry.nextSibling)
    } else {
      entry.parent.appendChild(g)
    }
    entry.panel.remove()
    undockedGroups.delete(g)
    btn.textContent = '↗'
    btn.title = 'Undock this group into its own floating panel'
    g.classList.remove('dp-group-undocked')
  } else {
    const parent = g.parentElement
    const nextSibling = g.nextSibling
    const titleText = g.dataset.key || 'Group'
    const panel = createUndockPanel(g, titleText)
    undockedGroups.set(g, { panel, parent, nextSibling, btn })
    btn.textContent = '↙'
    btn.title = 'Dock this group back into the dev panel'
    g.classList.add('dp-group-undocked')
  }
}
// Docks every currently-undocked group back into place -- called before
// any operation that captures/reads the panel's structure from its normal
// DOM location (Copy/Save/Named Setting States/Undo snapshot), since an
// undocked group is no longer a descendant of `#dpGroups` at all (it's
// inside a floating panel, appended to `document.body`) and would
// otherwise be silently invisible to getPanelOrder(). Keeps undocking a
// purely live/transient state, never a saved one.
function dockAllUndockedGroups() {
  Array.from(undockedGroups.keys()).forEach((g) => {
    const entry = undockedGroups.get(g)
    if (entry) toggleGroupUndock(g, entry.btn)
  })
}

// Walks every dynamicDevice-opted control living inside group element `g`
// (any nesting depth) and calls `fn(ctrl)` for each -- shared by both
// cascade checkboxes above and refreshGroupCascadeChrome() below.
export function forEachDynamicDeviceDescendant(g, fn) {
  g.querySelectorAll(':scope .dp-row[data-key]').forEach((row) => {
    const ctrl = findCtrl(row.dataset.key)
    if (ctrl && isDynamicDeviceCtrl(ctrl)) fn(ctrl)
  })
}
// Controls the group's Show in Mobile/Landscape cascade checkbox covers: every dynamicDevice control plus the visibility-only (perDevice + visibilityToggle) ones.
function forEachVisibilityDescendant(g, fn) {
  g.querySelectorAll(':scope .dp-row[data-key]').forEach((row) => {
    const ctrl = findCtrl(row.dataset.key)
    if (ctrl && (isDynamicDeviceCtrl(ctrl) || isVisibilityToggleCtrl(ctrl))) fn(ctrl)
  })
}
// Recomputes one group's own 2 cascade checkboxes: visible only if it has
// at least one dynamicDevice descendant AND the relevant tab is active
// (visibility cascade on Desktop, independence cascade on Mobile/
// Landscape); checked/unchecked/indeterminate always COMPUTED from
// current children, never read back from storage, same as each cascade
// checkbox's own row-level counterpart.
function refreshGroupCascadeChrome(g) {
  const onDesktop = editingDevice === 'desktop'
  const ctrls = []
  forEachDynamicDeviceDescendant(g, (ctrl) => ctrls.push(ctrl))
  const visCtrls = []
  forEachVisibilityDescendant(g, (ctrl) => visCtrls.push(ctrl))
  const vis = g._visCascadeCheckbox
  const indep = g._indepCascadeCheckbox
  // 2026-10-18, direct request: a group whose Show in Mobile/Landscape box is unchecked on Desktop (every checkable setting inside it hidden) must not be visible on Mobile / Landscape at all, even if it also holds rows the checkbox system
  // cannot cover (text widgets, buttons, curves). Computed here, with the checkbox state, and read by refreshEmptyGroupVisibility().
  g._allVisOff = visCtrls.length > 0 && visCtrls.every((c) => !isDevRowVisible(c.key))
  if (vis) {
    vis.style.display = (onDesktop && visCtrls.length) ? '' : 'none'
    if (visCtrls.length) {
      const states = visCtrls.map((c) => isDevRowVisible(c.key))
      vis.indeterminate = states.some((s) => s) && states.some((s) => !s)
      vis.checked = !vis.indeterminate && states[0]
    }
  }
  if (indep) {
    indep.style.display = (!onDesktop && ctrls.length) ? '' : 'none'
    if (!onDesktop && ctrls.length) {
      const states = ctrls.map((c) => isDevRowIndependent(editingDevice, c))
      indep.indeterminate = states.some((s) => s) && states.some((s) => !s)
      indep.checked = !indep.indeterminate && states[0]
    }
  }
  // The undock arrow and lock icon sit on the far right of every group header: the first visible cascade checkbox carries the auto left margin (CSS), and when NEITHER is shown (a group with nothing to cascade) the
  // undock arrow takes it instead, so the icons are right-aligned in every group.
  const anyCheckbox = (vis && vis.style.display !== 'none') || (indep && indep.style.display !== 'none')
  if (g._undockBtn) g._undockBtn.style.marginLeft = anyCheckbox ? '' : 'auto'
}

// "+ Add Group" -- lets the user organize existing settings into their own
// groupings (drag rows into it, see setupReorder's cross-group support
// below) without a code change. Checked against every group currently in
// the DOM (code-defined and user-created alike) so a default name can't
// collide with one already there.
// CORRECTED 2026-09-19, direct report ("i had grouped and reordered and
// nested Loading Preview setting inputs. Now i cant see them. Where did
// they go"). This used to scope the uniqueness check to `:scope >
// .dp-group` -- TOP-LEVEL groups only, since a brand-new group always
// starts there. That check IS correct at the instant of creation, but a
// new group is routinely dragged into a nested position right after
// (e.g. into "Loading Preview") -- and once nested, its name is no
// longer a `:scope > .dp-group` child of `groupsEl` at all, so it
// silently drops out of this check. A 2nd "+ Add Group" click then
// creates ANOTHER plain "New Group" (genuinely unique among CURRENT
// top-level groups) which, once ALSO dragged into the same nested
// parent, collides with the first one's name -- 2+ real sibling groups
// sharing one literal key, which applyOrder()'s own restore logic can't
// tell apart on the next reload (see its own matching fix/comment).
// Checking every group in the whole panel, any depth, closes this gap:
// a name already in use ANYWHERE (nested or not) is unavailable for a
// new group, so this exact duplicate can no longer be created going
// forward.
// devSelectionAncestorGroupChain()/findDevSelectionCommonAncestorGroup()
// -- the 2026-09-20 port of TEMPLATE_DEV_PANEL.html's own "nest in the
// deepest group common to every selected item" logic -- were REMOVED
// 2026-10-25, superseded by addGroupBtn's own simpler "insert directly
// before the first selected item, in its own current parent" rule (see
// that handler's own comment, below, for the full reasoning). This
// mirrors the template's own 2026-10-25 removal of the same 2 functions
// verbatim -- see this project's CLAUDE.md gotcha entry on this port for
// the correction note pointing back to the superseded 2026-09-20 entry.
// Neither function has any other caller.
function addCustomGroup(groupsEl) {
  const existing = new Set(Array.from(groupsEl.querySelectorAll('.dp-group')).map((g) => g.dataset.key))
  let name = 'New Group'
  let n = 2
  while (existing.has(name)) { name = 'New Group (' + n + ')'; n++ }
  const g = createGroupElement(name)
  groupsEl.appendChild(g)
  g.scrollIntoView({ behavior: 'smooth', block: 'center' })
  // Returned so the header's Add Group button (initDevPanel) can fold a
  // current selection into it -- see setupDevGroupSelection()'s own
  // comment there for the full account (ported from
  // TEMPLATE_DEV_PANEL.html's 2026-09-16 addDevGroup()).
  return g
}
// Lets a HOST (main.js) call this any time after initDevPanel() has run
// to append ONE brand-new, fully-live group built from a caller-supplied
// {title, controls} spec -- direct need: HANDY DANDIES' own dynamic "Add
// Click Function" architecture, which creates a genuinely new group of
// real, interactive controls (checkboxes/sliders/dropdowns bound to cfg)
// at runtime, not just an empty group the user drags existing settings
// into (addCustomGroup(), above, already covers that case). Reuses
// createGroupElement()/buildRow() verbatim -- same drag handles,
// collapse, click-to-edit, dynamicDevice chrome, curve widgets, etc. as
// any static DEV_GROUPS entry.
//
// Pushes `groupSpec` into `devGroups` (the SAME array `initDevPanel()`
// was originally given) so `findCtrl()`, `applyStoredValues()`,
// `refreshRowDisplaysForEditingTab()`, and the dynamicDevice cascade
// helpers all treat these new rows identically to a static group's own
// -- confirmed via direct investigation that all 4 iterate `devGroups`
// itself, not a separately-registered key list, so nothing else needs
// updating for the new keys to be genuinely first-class. Seeds
// cfg/store from each control's own `def` for any key not already
// present (a previously-restored/saved value is never clobbered),
// mirroring initDevPanel()'s own bootstrap loop.
//
// CORRECTED 2026-09-27 -- "def" was the ONLY fallback here, which silently
// discarded a dynamically-registered control's own REAL saved value on a
// non-DEV_MODE visitor (see `lastRestoredValues`'s own declaration comment
// for the full root-cause account -- HANDY DANDIES' own Custom Click
// Function architecture is the concrete case this broke). Now checks
// `lastRestoredValues` (whatever the most recent successful restore fetch
// actually returned, cached specifically for this) FIRST, per device,
// exactly mirroring `applyStoredValues()`'s own per-control resolution --
// falling back to `c.def` only when nothing was ever restored for this key
// (a brand-new control, or no remote/local settings existed at all yet).
// Drops every control whose key is `prefix` + an upper-case suffix (a removed custom click function's) from the registry, the stored values on every device, the Show-in-Mobile / Independent flags and cfg - so a function that is
// undone away leaves nothing behind to be saved. Counterpart of renderDynamicGroup().
export function forgetControlsWithPrefix(prefix) {
  const match = (k) => typeof k === 'string' && k.startsWith(prefix) && /^[A-Z]/.test(k.slice(prefix.length))
  let removed = 0
  for (let i = devGroups.length - 1; i >= 0; i--) { // in place: the host holds the same array (DEV_GROUPS)
    const g = devGroups[i]
    const keep = g.controls.filter((c) => !match(c.key))
    if (keep.length === g.controls.length) continue
    removed += g.controls.length - keep.length
    g.controls = keep
    if (!keep.length) devGroups.splice(i, 1) // the group spec renderDynamicGroup() pushed for it is now empty
  }
  DEVICES.forEach((d) => { Object.keys(store[d]).forEach((k) => { if (match(k)) delete store[d][k] }) })
  Object.keys(cfg).forEach((k) => { if (match(k)) delete cfg[k] })
  Object.keys(numEls).forEach((k) => { if (match(k)) delete numEls[k] })
  Object.keys(devVisibility).forEach((k) => { if (match(k)) delete devVisibility[k] })
  ;['mobile', 'landscape'].forEach((d) => { if (devIndependence[d]) Object.keys(devIndependence[d]).forEach((k) => { if (match(k)) delete devIndependence[d][k] }) })
  return removed
}
// Writes a value for a control that does not exist yet (every device slot and cfg), so renderDynamicGroup() builds it with that value instead of its default.
export function seedControlValue(key, value) {
  DEVICES.forEach((d) => { store[d][key] = JSON.parse(JSON.stringify(value)) })
  cfg[key] = store[realDeviceClass()][key]
}
export function renderDynamicGroup(groupSpec) {
  devGroups.push(groupSpec)
  const real = realDeviceClass()
  // A group built with seedFrom is a FRESHLY ADDED copy (Multi Trigger "+ Add Trigger"; never passed on a page-load restore), so the source's values AS THEY STAND NOW are authoritative (2026-10-18, direct request: "the new
  // Trigger group will match the parent click function exactly as it stands, not based off the last git save"). Before, a saved value for the same key won over the copy, and a value already in cfg was kept: a trigger number
  // that had been used and deleted came back with its old saved settings. The source's Show in Mobile / Independent flags are copied too.
  const fresh = !!groupSpec.seedFrom
  groupSpec.controls.forEach((c) => {
    if (cfg[c.key] !== undefined && !fresh) return
    // Optional `groupSpec.seedFrom(ctrl)` -> another control's key: a brand-new
    // control starts as a copy of that control's CURRENT value on every
    // device (2026-10-04, Multi Trigger "new trigger duplicates the base
    // click function"). A value restored from saved settings still wins, and
    // the control's own `def` is the fallback when the source has none.
    const srcKey = groupSpec.seedFrom ? groupSpec.seedFrom(c) : undefined
    DEVICES.forEach((d) => {
      const restored = lastRestoredValues && lastRestoredValues[d] ? lastRestoredValues[d][c.key] : undefined
      const copied = srcKey && store[d] ? store[d][srcKey] : undefined
      store[d][c.key] = fresh && copied !== undefined ? copied : (restored !== undefined ? restored : (copied !== undefined ? copied : c.def))
      if (fresh && copied !== undefined && copied !== null && typeof copied === 'object') store[d][c.key] = JSON.parse(JSON.stringify(copied))
    })
    cfg[c.key] = store[real][c.key]
    if (fresh && srcKey) {
      if (devVisibility[srcKey] !== undefined) devVisibility[c.key] = devVisibility[srcKey]; else delete devVisibility[c.key]
      ;['mobile', 'landscape'].forEach((d) => {
        if (!devIndependence[d]) return
        if (devIndependence[d][srcKey] !== undefined) devIndependence[d][c.key] = devIndependence[d][srcKey]; else delete devIndependence[d][c.key]
      })
    }
  })
  const groupsEl = document.getElementById('dpGroups')
  if (!groupsEl) return null // DEV_MODE off / panel never built -- nothing to render into
  const g = createGroupElement(groupSpec.title)
  const gb = g.querySelector('.dp-group-body')
  groupSpec.controls.forEach((ctrl) => gb.appendChild(buildRow(ctrl)))
  groupsEl.appendChild(g)
  // Picks up any already-saved/restored values for the new keys. Only this
  // group's own controls are refreshed (not every control in the panel); the
  // whole-panel chrome pass runs now, or once at endDynamicBatch().
  groupSpec.controls.forEach(refreshRowDisplayForCtrl)
  if (dynamicBatchDepth > 0) dynamicBatchDirty = true
  else refreshGroupChromeAll()
  return g
}

// Generic pointer-based drag-to-reorder. Used both for groups (single
// container: groupsEl itself, no `getTargets`) and for settings rows
// (cross-container: a row can be dragged out of its own group's body into
// any OTHER group's body, per direct user request -- "move settings
// between groups"). `getTargets` is (re-)called at the START of each drag
// (not cached across drags) so a group created mid-session via
// addCustomGroup(), or restored via applyOrder(), is immediately a valid
// drop target with no extra wiring.
// `siblingSelector` (optional) -- ported from TEMPLATE_DEV_PANEL.html's
// own 2026-09-19 REORDERABLE_SIBLING_SELECTOR change (direct request: "I
// want to be able to reorder nested groups and settings such that Nested
// groups can be placed above settings. there should be no prioritization
// in terms of settings area lways above groups or anyting liek that").
// When provided, sibling-position comparison during a drag uses this
// selector instead of `.itemClass` alone, so a dragged group can be
// positioned relative to ROWS too (and vice versa), not just same-type
// siblings -- the panel's own group/row reorder calls below pass a
// combined selector for exactly this; every OTHER call site (multi-
// select rows, list-picker groups/rows, which have no analogous "other
// type" to interleave with) omits it and keeps the original same-type-
// only behavior, completely unaffected.
// `getMoveGroup` (2026-10-19, list-picker rows only -- every other caller
// omits it, so dragSet is always exactly [dragEl] there, making every
// dragSet-based line below equivalent to the original single-item logic):
// direct request "if i select multiple items, then click and drag one of
// their icons to reorder, it will reorder all the selected items with
// it." `dragEl` stays the single "anchor" the handle was grabbed on (used
// for targets/locking exactly as before); `dragSet` is the full set that
// actually moves, always including `dragEl`, in its captured relative DOM
// order -- re-inserted in that same order on every crossing so a
// multi-item drag never scrambles the selection's own ordering. Ported
// from HANDO's own identical generalization of this shared function.
function setupReorder(container, itemClass, handleClass, getTargets, onDrop, isLocked, siblingSelector, getMoveGroup) {
  let dragEl = null
  let dragSet = []
  container.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.' + handleClass)
    if (!handle) return
    const item = handle.closest('.' + itemClass)
    if (!item) return
    // Refuses to even START a drag on an item whose own lock predicate
    // says no (see createGroupElement()'s own `dp-group-locked` comment) --
    // ported from Clicko's identical "refuse to even START a drag" gate.
    if (isLocked && isLocked(item)) return
    e.preventDefault()
    dragEl = item
    dragSet = (getMoveGroup ? getMoveGroup(item) : [item]).filter(Boolean)
    if (!dragSet.includes(item)) dragSet.unshift(item)
    dragSet.forEach((el) => el.classList.add('dp-dragging'))
    try { handle.setPointerCapture(e.pointerId) } catch (err) { /* best-effort only */ }
    const targets = getTargets ? getTargets(item) : [item.parentElement]

    function move(ev) {
      if (!dragEl) return
      // Picks the SMALLEST (most specific) matching container, not just the
      // FIRST -- with group nesting, a nested group's own body sits visually
      // INSIDE its parent's body, so the pointer can be over both at once.
      // .find() used to always resolve to whichever container happened to
      // come first in `targets`' own array order (usually the larger
      // enclosing one), silently making it impossible to ever target the
      // more specific nested container.
      let targetContainer = null
      let smallestHeight = Infinity
      targets.forEach((c) => {
        const r = c.getBoundingClientRect()
        if (ev.clientY >= r.top && ev.clientY <= r.bottom && r.height < smallestHeight) {
          smallestHeight = r.height
          targetContainer = c
        }
      })
      if (!targetContainer) {
        let minDist = Infinity
        targets.forEach((c) => {
          const r = c.getBoundingClientRect()
          const dist = Math.abs(ev.clientY - (r.top + r.height / 2))
          if (dist < minDist) { minDist = dist; targetContainer = c }
        })
      }
      if (!targetContainer) return
      // A comma-separated `siblingSelector` (e.g. '.dp-group, .dp-row')
      // needs `:scope > ` distributed across EACH part -- `:scope >
      // ${siblingSelector}` alone would only scope the FIRST part,
      // leaving the 2nd an unscoped `.dp-row` that matches anywhere in
      // the whole document, not just this container's direct children.
      const siblings = siblingSelector
        ? Array.from(targetContainer.querySelectorAll(siblingSelector.split(',').map((s) => ':scope > ' + s.trim()).join(', '))).filter((c) => !dragSet.includes(c))
        : Array.from(targetContainer.children).filter((c) => c.classList.contains(itemClass) && !dragSet.includes(c))
      let placed = false
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect()
        // Re-inserting dragSet in its captured relative order, one at a
        // time, keeps that order intact: each subsequent insertBefore(el,
        // sib) lands immediately after the previously-inserted element
        // and before `sib` itself.
        if (ev.clientY < r.top + r.height / 2) { dragSet.forEach((el) => targetContainer.insertBefore(el, sib)); placed = true; break }
      }
      if (!placed) dragSet.forEach((el) => targetContainer.appendChild(el))
    }
    function up(ev) {
      if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId)
      const dropped = dragEl
      dragSet.forEach((el) => el.classList.remove('dp-dragging'))
      dragEl = null
      dragSet = []
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      // Optional: lets a caller whose data model isn't just "DOM order" (the
      // list-picker's own entry.items array + per-item group) resync itself
      // from the DOM once a drag genuinely completes, rather than treating
      // the DOM as the source of truth forever.
      if (dropped && onDrop) onDrop(dropped)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  })
}

// Locked by default at first build -- ported from TEMPLATE_DEV_PANEL.html's
// own 2026-09-28 addition ("by default set the lock mode on all the panel
// specific and debug settings groups"), so the 2 mandatory built-in groups
// (§12i/§12i-1) can't be accidentally drag-reordered on a fresh page load.
// Only a DEFAULT, not a permanent override: applyOrder()'s own placeGroup()
// (below) always overwrites this from a real saved `locked` value the
// moment one exists, so a user who explicitly unlocks either group stays
// unlocked across a reload -- "still unlockable per-group" per the request.
const DEV_PANEL_GROUPS_LOCKED_BY_DEFAULT = new Set(['Dev Panel', 'Debug'])
function buildDevPanel(groupsEl) {
  devGroups.forEach((group) => {
    const g = createGroupElement(group.title)
    if (DEV_PANEL_GROUPS_LOCKED_BY_DEFAULT.has(group.title)) {
      g.classList.add('dp-group-locked')
      const lockIcon = g.querySelector(':scope > .dp-group-header > .dp-group-lock-icon')
      if (lockIcon) syncGroupLockIcon(g, lockIcon)
    }
    const gb = g.querySelector('.dp-group-body')
    group.controls.forEach((ctrl) => gb.appendChild(buildRow(ctrl)))
    groupsEl.appendChild(g)
  })
  // Set Hotkey feature's own listing -- appended directly after its
  // Sequence Window row, once (every row for this build pass already
  // exists by this point). Not registered as a control itself, same as
  // the Named Setting States row above -- a plain, EMPTY container the
  // Hotkeys-engine code (inside initDevPanel() itself, further down)
  // writes into via refreshHotkeysListSubgroup().
  //
  // CORRECTED 2026-09-30 -- REAL PRODUCTION OUTAGE, same signature as
  // this file's own documented 2026-09-29 TDZ outage ("pause button
  // blank, nothing loading") but a DIFFERENT root cause: this function,
  // buildDevPanel(groupsEl), is a SEPARATE top-level function from
  // initDevPanel() (confirmed: both declared at column 0, siblings, not
  // nested) -- it has NO lexical access to initDevPanel()'s own locals,
  // including refreshHotkeysListSubgroup() itself (which only exists
  // inside initDevPanel()'s body). The original version of this block
  // called refreshHotkeysListSubgroup() directly from here, which threw
  // an uncaught ReferenceError the instant the panel built, aborting
  // everything after it in the SAME call chain -- exactly matching the
  // reported symptom. `groupsEl` works fine in this same function only
  // because it's an explicit PARAMETER of buildDevPanel(groupsEl), not
  // a borrowed closure variable -- that's what made this bug easy to
  // miss by analogy. Fixed by only creating the empty container here;
  // initDevPanel() itself calls refreshHotkeysListSubgroup() once, after
  // its own Set Hotkey state exists, to actually populate it.
  if (!isTouchCapableDevice()) {
    const seqRow = groupsEl.querySelector('.dp-row[data-key="dp_hotkeySequenceWindowMs"]')
    if (seqRow && !document.getElementById('dpHotkeysListContainer')) {
      const listContainer = el('div', null, { id: 'dpHotkeysListContainer' })
      seqRow.insertAdjacentElement('afterend', listContainer)
      // The panel's own built-in hotkeys (2026-10-20, direct request: "also show all the dev panel's own hotkeys"), a fixed read-only list under the hotkeys the user set. Static text that mirrors the key handlers in
      // initDevPanel() (D / R, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, the search box's Enter, Esc, slider hotkey mode); when one of those handlers changes, change this list too.
      const builtinBox = el('div', null, { id: 'dpBuiltinHotkeysContainer' })
      builtinBox.style.cssText = 'margin-top:6px; padding-top:4px; border-top:1px solid rgba(255,255,255,0.12);'
      const builtinTitle = el('div', null, { textContent: 'Built-in Hotkeys' })
      builtinTitle.style.cssText = 'font-size:10px; color:#aaa; padding:0 0 2px 0;'
      builtinBox.appendChild(builtinTitle)
      ;[
        ['D', 'Hide / show the dev panel'],
        ['R', 'Reset to the last saved settings (off while a hotkey you set uses that letter)'],
        ['Ctrl + Z', 'Undo'],
        ['Ctrl + Shift + Z, Ctrl + Y', 'Redo'],
        ['Enter / Shift + Enter', 'Next / previous match, in the search box'],
        ['Esc', 'Cancel an edit in progress; leave slider hotkey mode'],
        ['Up / Down', 'Slider hotkey mode: step the value up / down'],
        ['+ / -', 'Slider hotkey mode: step size x10 / divided by 10']
      ].forEach(([keys, what]) => {
        const line = el('div', null, {})
        line.style.cssText = 'display:flex; align-items:center; gap:6px;'
        line.append(el('span', 'dp-hotkey-badge', { textContent: keys }), el('span', null, { textContent: what }))
        builtinBox.appendChild(line)
      })
      listContainer.insertAdjacentElement('afterend', builtinBox)
    }
  }
  // Groups reorder among top-level siblings by default (target: groupsEl
  // itself) and can ALSO be dragged into ANY other group's own body, at
  // ANY depth -- UNLIMITED nesting (corrected 2026-09-14, matching
  // TEMPLATE_DEV_PANEL.html's own unlimited-depth engine, per direct
  // request: "I currently cant nest groups within each other"). This used
  // to cap at one level (`:scope > .dp-group > .dp-group-body` only ever
  // matched a TOP-LEVEL group's body, and a group that already had its
  // own nested children was excluded from nesting further, specifically
  // to prevent a 2nd level from ever forming) -- that whole restriction
  // is gone now. The only remaining constraint is a correctness one, not
  // a depth cap: `item.contains(...)` excludes the dragged group's OWN
  // body and every one of its own descendants' bodies, since dropping a
  // group into itself (or into one of its own children) would create a
  // circular structure. `captureGroup()`/`applyOrder()` (save/restore)
  // were ALREADY genuinely recursive before this change -- the 1-level
  // cap only ever lived here, in what the live drag was willing to
  // offer as a target, confirmed by reading both functions before
  // touching anything.
  // `siblingSelector: '.dp-group, .dp-row'` on both calls below (ported
  // from TEMPLATE_DEV_PANEL.html's own 2026-09-19 REORDERABLE_SIBLING_SELECTOR
  // change, see setupReorder()'s own comment) -- lets a dragged group be
  // positioned relative to ROWS too, and a dragged row relative to
  // GROUPS too, instead of each only ever comparing against same-type
  // siblings. Matches captureGroup()/applyOrder()'s own interleaved-order
  // fix (same round): the drag gesture and what actually gets saved/
  // restored now agree on the same "no type gets forced to the top or
  // bottom" model.
  setupReorder(groupsEl, 'dp-group', 'dp-drag-handle', (item) => {
    const allBodies = Array.from(groupsEl.querySelectorAll('.dp-group > .dp-group-body'))
      .filter((b) => !item.contains(b.closest('.dp-group')))
    return [groupsEl, ...allBodies]
  }, undefined, (item) => {
    // Ported from TEMPLATE_DEV_PANEL.html 2026-10-11: a subgroup nested
    // inside a locked ancestor is frozen from being dragged out, same as
    // a row already is (see the row's own isLocked below). Walks
    // ANCESTOR groups only (never the item's own lock state), so a
    // directly-locked group still moves as a whole unit.
    let grp = item.parentElement ? item.parentElement.closest('.dp-group') : null
    while (grp) {
      if (grp.classList.contains('dp-group-locked')) return true
      grp = grp.parentElement ? grp.parentElement.closest('.dp-group') : null
    }
    return false
  }, '.dp-group, .dp-row')
  // Cross-group: recomputes the live list of every group's body (top-level
  // AND nested, since this selector isn't :scope-restricted) at the start
  // of each individual drag, so a group added/removed/nested since the last
  // drag (addCustomGroup(), or one recreated by applyOrder()) is always
  // current.
  setupReorder(groupsEl, 'dp-row', 'dp-row-handle', () => Array.from(groupsEl.querySelectorAll('.dp-group-body')), null,
    (item) => { const grp = item.closest('.dp-group'); return !!(grp && grp.classList.contains('dp-group-locked')) },
    '.dp-group, .dp-row')
}

// Organizes the built-in "Dev Panel" group's own (flat, just-built) rows
// into nested subgroups, matching TEMPLATE_DEV_PANEL.html's own
// `applyDefaultDevPanelSubgroupOrder()` EXACTLY -- same group names, same
// nesting (TEXT holds 5 further subgroups), same per-group control
// membership and order (2026-09-14 port round, direct request: "Port the
// template's Dev Panel Group settings names, ordering, groups, sub
// groups, group nesting, and ordering"). Relies on the unlimited-nesting
// fix directly above this function existing -- TEXT's own 5 children are
// a 2nd nesting level, which the drag-reorder engine only started
// allowing this same round. Called once, right after buildDevPanel()
// creates the flat structure, BEFORE resetSettings() runs -- a genuine
// saved order (if any) is applied afterward and takes precedence over
// this default organization, the same relationship the template's own
// idempotent version has to a live user reorder, achieved here simply by
// running before rather than needing a marker-group check of its own.
// CORRECTED 2026-09-14 (see organizeGroupSubgroups()'s own comment for
// the full account): `makeSub()` now reuses an existing same-titled
// subgroup instead of always creating a fresh one, and initDevPanel()
// calls this function a 2nd time after resetSettings() -- a saved order
// predating this structure used to flatten it right back out the moment
// resetSettings()'s own applyOrder() ran, with nothing to undo that.
function organizeDevPanelSubgroups(groupsEl) {
  const devPanelGroup = groupsEl.querySelector(':scope > .dp-group[data-key="Dev Panel"]')
  if (!devPanelGroup) return
  const body = devPanelGroup.querySelector(':scope > .dp-group-body')
  const rowsByKey = {}
  body.querySelectorAll(':scope > .dp-row[data-key]').forEach((r) => { rowsByKey[r.dataset.key] = r })
  function makeSub(title, keys, parentBody) {
    let g = parentBody.querySelector(`:scope > .dp-group[data-key="${CSS.escape(title)}"]`)
    if (!g) {
      g = createGroupElement(title)
      parentBody.appendChild(g)
    }
    const gb = g.querySelector(':scope > .dp-group-body')
    keys.forEach((k) => { const row = rowsByKey[k]; if (row) gb.appendChild(row) })
    return g
  }
  makeSub('MECHANICS', ['dp_scrollStrength'], body)
  makeSub('PANEL UI', ['dp_bgColor', 'dp_accentColor', 'dp_accentColor2', 'dp_accentColor3', 'dp_buttonColor', 'dp_sliderColor', 'dp_opacity'], body)
  const text = makeSub('TEXT', ['dp_fontFamily'], body)
  const textBody = text.querySelector(':scope > .dp-group-body')
  makeSub('Dev Panel Title', ['dp_boldTitle', 'dp_capsTitleText', 'dp_titleFontSize', 'dp_titleLetterSpacing', 'dp_titleLineHeight', 'dp_buttonTextBorder', 'dp_titleColor'], textBody)
  makeSub('Group Title', ['dp_boldGroup', 'dp_capsGroupNames', 'dp_groupTitleFontSize', 'dp_groupLetterSpacing', 'dp_groupLineHeight', 'dp_groupTextColor', 'dp_groupLabelBgColor'], textBody)
  makeSub('Setting Title', ['dp_capsSettingsText', 'dp_boldSettings', 'dp_settingsTitleFontSize', 'dp_valueFontSize', 'dp_settingsLineHeight', 'dp_settingsLetterSpacing', 'dp_textColor', 'dp_valueTextColor'], textBody)
  makeSub('TABS', ['dp_boldTab', 'dp_capsTabText', 'dp_tabFontSize', 'dp_tabLetterSpacing', 'dp_tabLineHeight', 'dp_tabTextColor'], textBody)
  makeSub('BUTTONS', ['dp_boldButton', 'dp_capsButtonText', 'dp_buttonFontSize', 'dp_buttonLetterSpacing', 'dp_buttonLineHeight', 'dp_buttonTextColor', 'dp_buttonHeight'], textBody)
}

// Generic version of organizeDevPanelSubgroups() above, for a PROJECT's
// own group instead of the built-in "Dev Panel" one -- same "flat rows,
// just built by buildDevPanel(), into named subgroups" shape, but
// parameterized by group title + an ordered `[{title, keys}]` spec
// instead of a hardcoded structure, so this file stays generic (a
// project supplies its own spec via `initDevPanel(groups, {
// organizeSubgroups: (groupsEl) => organizeGroupSubgroups(groupsEl,
// 'GroupTitle', SPEC) })` rather than this engine knowing any
// project-specific group/control names).
//
// CORRECTED 2026-09-14, direct user report ("you didnt move the
// settings into the groups"): a SAVED order predating this structure
// (this project's own already-documented "stale localStorage" gotcha,
// hit earlier this same session with organizeDevPanelSubgroups() too,
// but only ever worked around by manually clearing localStorage in a
// test tab, never actually fixed) flattens the freshly-built subgroups
// right back out the moment `resetSettings()` runs its own
// `applyOrder()` -- that function only runs ONCE, right after
// `buildDevPanel()`, with nothing to re-apply it afterward. Fixed 2
// ways: (1) idempotent now -- reuses an EXISTING subgroup element (found
// by its own title, if `initDevPanel()` already called this once and a
// stale order flattened its contents back out) instead of always
// creating a fresh one, so calling this twice never produces duplicate
// empty subgroup shells; (2) `initDevPanel()` now calls the
// `organizeSubgroups` hook a 2nd time, right after `resetSettings()`,
// so whatever a stale order just flattened gets correctly re-nested
// immediately afterward. A GENUINE saved order that already reflects
// the nested structure (e.g. after the user drags a row somewhere else
// post-port and saves) is unaffected either way -- this only ever moves
// a listed key INTO its spec'd subgroup, never out of wherever a real
// saved order legitimately placed it.
//
// Nesting a spec's OWN subgroups further (matching TEXT's 2nd level in
// organizeDevPanelSubgroups() above) works the same way: call this again,
// targeting the just-created subgroup's own body via a second, deeper
// call -- not built in here, since no current caller needs it.
export function organizeGroupSubgroups(groupsEl, groupTitle, subgroupSpecs) {
  const targetGroup = groupsEl.querySelector(`:scope > .dp-group[data-key="${CSS.escape(groupTitle)}"]`)
  if (!targetGroup) return
  const body = targetGroup.querySelector(':scope > .dp-group-body')
  const rowsByKey = {}
  body.querySelectorAll(':scope > .dp-row[data-key]').forEach((r) => { rowsByKey[r.dataset.key] = r })
  subgroupSpecs.forEach((spec) => {
    let g = body.querySelector(`:scope > .dp-group[data-key="${CSS.escape(spec.title)}"]`)
    if (!g) {
      g = createGroupElement(spec.title)
      if (spec.collapsed) g.classList.add('collapsed')
      body.appendChild(g)
    }
    const gb = g.querySelector(':scope > .dp-group-body')
    spec.keys.forEach((k) => { const row = rowsByKey[k]; if (row) gb.appendChild(row) })
  })
}

// Extra clamp margin from the left/right viewport edge, mobile only --
// matches TEMPLATE_DEV_PANEL.html's DEV_PANEL_MOBILE_EDGE_GESTURE_MARGIN_PX:
// keeps the panel's drag/resize hit-zones off the physical screen edge,
// where an OS edge-swipe-back gesture can steal a touch before it ever
// reaches the page.
const MOBILE_EDGE_GESTURE_MARGIN_PX = 20
function edgeMarginX() { return window.innerWidth < 768 ? MOBILE_EDGE_GESTURE_MARGIN_PX : 0 }

function initPanelDrag(panel, header) {
  let dragging = false, startX, startY, startLeft, startTop
  function end(e) {
    if (!dragging) return
    dragging = false
    if (e && e.pointerId !== undefined && header.hasPointerCapture(e.pointerId)) header.releasePointerCapture(e.pointerId)
  }
  header.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.dp-icon-btn')) return
    dragging = true
    try { header.setPointerCapture(e.pointerId) } catch (err) { /* best-effort only */ }
    const r = panel.getBoundingClientRect()
    startX = e.clientX; startY = e.clientY; startLeft = r.left; startTop = r.top
    panel.style.right = 'auto'
  })
  header.addEventListener('pointermove', (e) => {
    if (!dragging) return
    // Recovery for a dropped gesture (a touch-drag whose pointerdown fired
    // but no further pointerup/cancel ever arrived, e.g. an iOS gesture-
    // recognizer interruption) -- without this, `dragging` gets stuck true.
    if (e.buttons === 0) { end(e); return }
    // Clamp against the panel's own CURRENT rendered size (not a fixed
    // sliver like the old innerWidth-40/innerHeight-40) so every edge --
    // and therefore every resize corner -- stays reachable within the
    // viewport at all times, per direct user request. Re-read every move
    // rather than cached once, since width/height don't change during a
    // pure drag but this keeps it correct if they ever do (e.g. a window
    // resize mid-drag). Math.max(margin, ...) on the bound itself is what
    // degrades gracefully if the panel is ever wider/taller than the
    // viewport (mobile) -- it still clamps to the margin instead of going
    // negative.
    const rect = panel.getBoundingClientRect()
    const mx = edgeMarginX()
    const maxLeft = Math.max(mx, window.innerWidth - rect.width - mx)
    const maxTop = Math.max(0, window.innerHeight - rect.height)
    panel.style.left = Math.max(mx, Math.min(maxLeft, startLeft + (e.clientX - startX))) + 'px'
    panel.style.top = Math.max(0, Math.min(maxTop, startTop + (e.clientY - startY))) + 'px'
  })
  header.addEventListener('pointerup', end)
  header.addEventListener('pointercancel', end)
  // Fires whenever the browser/OS revokes capture for any reason (including
  // a native gesture recognizer stepping in mid-touch) -- a more direct
  // signal than waiting for pointerup/pointercancel, which can both simply
  // never arrive. Matches TEMPLATE_DEV_PANEL.html's own drag handler.
  header.addEventListener('lostpointercapture', end)
}

// Section 12c: resizable from all 4 edges and all 4 corners.
function initResizeHandles(panel) {
  panel.querySelectorAll('.dp-resize').forEach((handle) => {
    const dir = handle.dataset.dir
    let active = false, sx, sy, startRect
    function end(e) {
      if (!active) return
      active = false
      if (e && e.pointerId !== undefined && handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId)
    }
    handle.addEventListener('pointerdown', (e) => {
      active = true
      try { handle.setPointerCapture(e.pointerId) } catch (err) { /* best-effort only */ }
      sx = e.clientX; sy = e.clientY
      startRect = panel.getBoundingClientRect()
      panel.style.right = 'auto'
      // CSS's max-height:88vh (the panel's initial height cap) otherwise
      // silently overrides any inline height this handler sets once the
      // panel is already at/near that cap, so a resize that tries to grow
      // TALLER (n/s and every corner) appears to do nothing -- confirmed
      // live: e/w (width-only) worked, every direction with a vertical
      // component didn't move past 88vh. Clearing it here, once the user
      // actually starts resizing, is safe: the math below already clamps
      // height to window.innerHeight itself.
      panel.style.maxHeight = 'none'
    })
    handle.addEventListener('pointermove', (e) => {
      if (!active) return
      // Recovery for a dropped gesture -- see initPanelDrag's own comment.
      if (e.buttons === 0) { end(e); return }
      const mx = edgeMarginX()
      const dx = e.clientX - sx, dy = e.clientY - sy
      let { left, top, width, height } = startRect
      const minW = 220, minH = 140
      if (dir.includes('e')) width = Math.max(minW, Math.min(window.innerWidth - left - mx, startRect.width + dx))
      if (dir.includes('s')) height = Math.max(minH, Math.min(window.innerHeight - top, startRect.height + dy))
      // 'w'/'n' grow the panel from its OPPOSITE edge as the cursor moves
      // toward/past that edge -- unlike 'e'/'s' above, the un-clamped math
      // let `left`/`top` track the cursor past 0 with nothing stopping it,
      // pushing that edge (and its resize corners) off-screen. Clamping the
      // available growth to what's actually left before hitting 0 keeps the
      // resulting left/top pinned at >= 0 by construction, matching the
      // same "every edge stays in frame" requirement as the drag-move fix.
      if (dir.includes('w')) {
        const maxGrowW = startRect.left + startRect.width - mx
        width = Math.max(minW, Math.min(maxGrowW, startRect.width - dx))
        left = startRect.left + (startRect.width - width)
      }
      if (dir.includes('n')) {
        const maxGrowH = startRect.top + startRect.height
        height = Math.max(minH, Math.min(maxGrowH, startRect.height - dy))
        top = startRect.top + (startRect.height - height)
      }
      // Defense in depth: the w/n branches above derive left/top from the
      // clamped width/height and should algebraically stay within [margin,
      // viewport - size], but clamp explicitly anyway (matching
      // initPanelDrag's own move handler) rather than trust that derivation
      // never drifts -- found the panel's left CAN end up off-screen
      // negative in practice (confirmed live), even though it isn't
      // supposed to be reachable by the math above.
      left = Math.max(mx, Math.min(window.innerWidth - width - mx, left))
      top = Math.max(0, Math.min(window.innerHeight - height, top))
      panel.style.width = width + 'px'
      panel.style.height = height + 'px'
      panel.style.left = left + 'px'
      panel.style.top = top + 'px'
    })
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
    handle.addEventListener('lostpointercapture', end)
  })
}

// Section 12e: a group's collapsed/expanded state persists through Copy/
// Save/Reset the same way group/setting ORDER already does -- direct user
// request ("when i hit save or copy. it should also save the collapsed
// state of the dev panel settings groups"), matching DICKOCLICKO/
// OKCILCOKCID's own already-shipped behavior (this shared engine, copied
// from ADA BATHROOM, had never captured it).
// Captures one group's own key/collapsed/settings, plus any subgroups
// nested directly inside its body -- genuinely recursive (calls itself
// on each direct child group below), so this already correctly handles
// UNLIMITED nesting depth despite the drag-reorder engine only recently
// (2026-09-14) allowing more than 1 level to actually be built live --
// this function itself never had a depth cap of its own to remove.
// Every query is :scope-scoped to this group's OWN direct body -- an
// unscoped querySelectorAll('.dp-row') would also reach a nested
// child's own rows, double-counting them under both the parent and the
// child.
// `items`: a SINGLE ordered list interleaving rows and subgroups in real
// DOM order -- ported from TEMPLATE_DEV_PANEL.html's own 2026-09-19
// change (itself from Clicko, direct request: "I want to be able to
// reorder nested groups and settings such that Nested groups can be
// placed above settings. there should be no prioritization in terms of
// settings area lways above groups or anyting liek that"). Replaces the
// old separate `settings`/`subgroups` arrays, which could only ever
// express "every row, then every subgroup" (or vice versa on restore) --
// never an actual interleaved order, even when the live DOM already had
// one (e.g. from a drag that happened to land a row between 2
// subgroups). `settings`/`subgroups` are still populated too, DERIVED
// from `items` rather than a 2nd source of truth -- purely so anything
// that might still read them directly (there's nothing in this file as
// of this change, but it's cheap insurance) sees a sane, consistent
// value.
// SIZE (2026-10-14, direct report: "the save continually fails"): the saved layout was the bulk of the Save request - 3.4 MB of a 4.5 MB body with ~30 custom click functions, against Vercel's 4.5 MB request limit, so
// Save started failing outright. Two causes, both fixed here:
//  1. every nested group was written TWICE per level - once inside `items` and again inside `subgroups` - so a group three levels down was stored 8 times. applyOrder() only reads `subgroups` for a layout saved before `items`
//     existed (2026-09-19), so new captures leave it out; `settings` (just the row keys) stays.
//  2. a group the host rebuilds from its own data on every load (a custom click function, a Multi Trigger - data-custom-function-id / data-multi-trigger-prefix) is recorded as the group only, not its ~300 rows and subgroups:
//     applyOrder() runs before the host rebuilds them and the host clears whatever it created for them, so those insides were never restored from here anyway.
function captureGroup(g) {
  const opaque = !!(g.dataset.customFunctionId || g.dataset.multiTriggerPrefix)
  const items = opaque ? [] : Array.from(g.querySelectorAll(':scope > .dp-group-body > .dp-row, :scope > .dp-group-body > .dp-group')).map((el) => {
    return el.classList.contains('dp-row')
      ? { type: 'row', key: el.dataset.key }
      : { type: 'group', group: captureGroup(el) }
  })
  return {
    key: g.dataset.key,
    collapsed: g.classList.contains('collapsed'),
    locked: g.classList.contains('dp-group-locked'),
    items,
    settings: items.filter((it) => it.type === 'row').map((it) => it.key),
  }
}
function getPanelOrder(groupsEl) {
  return Array.from(groupsEl.querySelectorAll(':scope > .dp-group')).map((g) => captureGroup(g))
}

function applyOrder(groupsEl, order) {
  if (!order) return
  if (hostSanitizeOrder) { try { order = hostSanitizeOrder(order) || order } catch (e) { console.warn('sanitizeOrder failed', e) } }
  // A GLOBAL map, not scoped per-group -- a row saved under a DIFFERENT
  // group than the one buildDevPanel() originally put it in (the user
  // dragged it there) has to be found wherever it currently lives in the
  // DOM, not just within the group it's about to be placed into.
  const rowsByKey = {}
  groupsEl.querySelectorAll('.dp-row[data-key]').forEach((r) => { rowsByKey[r.dataset.key] = r })
  // CORRECTED 2026-09-19, direct report ("i had grouped and reordered and
  // nested Loading Preview setting inputs. Now i cant see them. Where did
  // they go"). Root cause: addCustomGroup()'s own name-uniqueness check
  // only looks at TOP-LEVEL groups (see its own comment), so once a
  // "New Group" has been dragged into a nested position, its name becomes
  // invisible to that check -- letting a 2nd, 3rd, etc. group under the
  // SAME parent get created with the exact same literal key, uncaught.
  // `placeGroup()` below used to look up a saved group's DOM element with
  // a plain, unscoped `querySelector` -- always the FIRST match in the
  // whole document -- so restoring 2+ saved groups that share an
  // identical key found and reused the SAME element every time, silently
  // merging every duplicate's own settings/subgroups into just the one
  // that happened to be created first. A real, confirmed case: 3 saved
  // subgroups all named "New Group" under "Loading Preview" (rotation/
  // camera/FOV/zoom/saved-cameras in one; saved lighting in another;
  // selectors/timing in the third) collapsed into a single merged "New
  // Group" on restore -- the user's own 3-way organization effectively
  // disappeared, even though no data was actually deleted.
  // `usedGroupEls` tracks which DOM elements this restore pass has
  // already claimed for an earlier saved-group entry; a later entry
  // whose only candidate element is already claimed gets a genuinely NEW
  // element instead of reusing/merging into that one -- preserving every
  // saved group as its own distinct, correctly-populated group, matching
  // this file's own duplicate-key data exactly instead of collapsing it.
  const usedGroupEls = new Set()
  // Bug fixed 2026-09-28, ported from TEMPLATE_DEV_PANEL.html's own
  // 2026-09-27 fix (found live in the sibling "3JS ENGINE" project):
  // `appendChild` on an element ALREADY in the DOM moves it to the END
  // of its parent -- it does not insert in place. Every row/subgroup
  // this function processes gets progressively moved to the end, in
  // saved order, which correctly reconstructs that order AMONG THEM. But
  // a row or subgroup added to the real DEV_GROUPS content AFTER this
  // order was last saved (a newly-shipped control) has no entry in
  // `savedGroup.items`/`settings`/`subgroups` at all, so this function
  // never touches it -- it simply stays wherever it already was. Since
  // new content is appended at the END by the normal buildDevPanel()
  // pass, and everything ELSE then gets moved past it one at a time, the
  // untouched new content ends up FIRST instead of last. Fixed by
  // explicitly appending every current child NOT referenced by the saved
  // order, in its existing relative order, once the saved items are done
  // being placed -- new content now always lands at the end, regardless
  // of when it was added.
  function appendUntouchedChildren(container, touched) {
    Array.from(container.children).forEach((child) => {
      if (!touched.has(child)) container.appendChild(child)
    })
  }
  // Places one saved group (and, recursively, every one of its own saved
  // subgroups at any depth) into parentContainer -- either groupsEl
  // itself (top-level) or another group's own .dp-group-body (nested).
  // Like captureGroup() above, this was already genuinely recursive
  // before the 2026-09-14 unlimited-nesting change -- nothing here
  // needed to change for deeper saved structures to round-trip
  // correctly.
  function placeGroup(savedGroup, parentContainer) {
    // Not scoped to parentContainer -- a group can be found wherever it
    // currently lives in the DOM (same "find it, don't assume where it is"
    // pattern as rowsByKey above), since it may have moved top-level<->nested
    // since the last save. Excludes any element `usedGroupEls` already
    // claimed this pass (see that Set's own declaration comment) -- a
    // duplicate-keyed saved group gets its OWN new element instead of
    // merging into whichever same-keyed group was already placed.
    let groupEl = Array.from(groupsEl.querySelectorAll(`.dp-group[data-key="${CSS.escape(savedGroup.key)}"]`)).find((el) => !usedGroupEls.has(el))
    if (!groupEl) {
      // Either no element with this key exists yet, or every one that
      // does was already claimed by an earlier duplicate-keyed entry this
      // same pass -- both cases mean a fresh element is needed. This is
      // also how a user-created group (see addCustomGroup()) survives a
      // reload in the common, non-duplicate case: it doesn't exist in the
      // code-defined `devGroups` at all, only in this saved order.
      groupEl = createGroupElement(savedGroup.key)
    }
    usedGroupEls.add(groupEl)
    parentContainer.appendChild(groupEl)
    // Returned to the caller (below) so it can mark exactly the element
    // THIS call placed as "touched" -- immune to the duplicate-key
    // ambiguity a re-lookup by data-key alone would hit (a plain
    // querySelector always finds the FIRST matching element in the DOM,
    // which may not be the one this specific call just placed).
    groupEl.classList.toggle('collapsed', !!savedGroup.collapsed)
    groupEl.classList.toggle('dp-group-locked', !!savedGroup.locked)
    const lockIcon = groupEl.querySelector(':scope > .dp-group-header > .dp-group-lock-icon')
    if (lockIcon) syncGroupLockIcon(groupEl, lockIcon)
    const groupBody = groupEl.querySelector('.dp-group-body')
    // Walks `savedGroup.items` (the interleaved row/subgroup order -- see
    // captureGroup()'s own comment) so a row placed ABOVE a subgroup
    // restores in that same interleaved order, not "every row first."
    // Falls back to the pre-2026-09-19 settings-then-subgroups shape for
    // a savedGroup captured before this change -- real production data
    // predates it, so this fallback isn't just theoretical.
    const items = savedGroup.items || [
      ...(savedGroup.settings || []).map((key) => ({ type: 'row', key })),
      ...(savedGroup.subgroups || []).map((group) => ({ type: 'group', group })),
    ]
    const touched = new Set()
    items.forEach((item) => {
      if (item.type === 'row') {
        const rowEl = rowsByKey[item.key]
        if (rowEl) { groupBody.appendChild(rowEl); touched.add(rowEl) }
      } else {
        const subGroupEl = placeGroup(item.group, groupBody)
        if (subGroupEl) touched.add(subGroupEl)
      }
    })
    appendUntouchedChildren(groupBody, touched)
    return groupEl
  }
  const touchedTopLevel = new Set()
  order.forEach((g) => {
    const groupEl = placeGroup(g, groupsEl)
    if (groupEl) touchedTopLevel.add(groupEl)
  })
  appendUntouchedChildren(groupsEl, touchedTopLevel)
  // A control the saved layout has never heard of (shipped after the layout was last saved) normally lands at the end of its original group, outside the subgroup the user organised its siblings into.
  // A control may name `placeAfter: '<sibling key>'`; when its own key is not anywhere in the saved order it is moved right after that sibling, wherever the sibling ended up (2026-10-11).
  const savedStrings = new Set()
  ;(function collect(o) { if (typeof o === 'string') savedStrings.add(o); else if (Array.isArray(o)) o.forEach(collect); else if (o && typeof o === 'object') Object.values(o).forEach(collect) })(order)
  Object.keys(rowsByKey).forEach((key) => {
    const ctrl = findCtrl(key)
    if (!ctrl || !ctrl.placeAfter || savedStrings.has(key)) return
    const row = rowsByKey[key], anchor = rowsByKey[ctrl.placeAfter]
    if (row && anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor.nextSibling)
  })
}

// Loads a saved { desktop:{...}, mobile:{...}, landscape:{...} } values blob
// into the store and refreshes every row's display for the currently-editing
// tab. Does NOT go through commit() (which would fire onChange for every
// control) -- instead applies live cfg/onChange only once per control, for
// whichever device is actually real right now, matching how a page load
// itself would behave.
// `skipKeys` (2026-10-06): control keys to leave completely alone -- no store write, no cfg write, NO onChange.
// Used by Undo/Redo for the live camera sliders (see hostUndoLiveKeys): merely re-running a camera slider's
// onChange with its own current value is not free (applyCameraControl() re-applies position/zoom sequentially and
// moved the camera), so those keys must be skipped, not re-applied with their current values.
// True while applyStoredValues() runs (settings restore, Use, Set Default, Undo / Redo, Reset): the onChange calls it makes are not user edits, so a host that reacts to a single edit (main.js: only one of two overlapping click functions stays on) checks this first.
let applyingStoredDepth = 0
let applyErrorLogged = false
export function isApplyingPanelState() { return applyingStoredDepth > 0 }
// Callbacks run once, after every control's onChange of the OUTERMOST applyStoredValues() and BEFORE the row displays are refreshed (the order the per-control refreshes used to have): a host defers its per-control UI
// refreshes while isApplyingPanelState() and runs them once here (main.js: one refresh per click function instead of one per control). The flag is cleared while they run so they act normally.
const panelStateAppliedCallbacks = []
export function onPanelStateApplied(fn) { panelStateAppliedCallbacks.push(fn) }
function runPanelStateAppliedCallbacks() {
  if (applyingStoredDepth !== 1) return // a nested apply: the outer one flushes
  const t0 = DP_PROFILE ? performance.now() : 0
  applyingStoredDepth = 0
  try { panelStateAppliedCallbacks.forEach((cb) => { try { cb() } catch (err) { console.warn('post-apply callback threw:', err) } }) } finally { applyingStoredDepth = 1 }
  dpMark('applied callbacks (deferred UI refresh)', t0)
}
function applyStoredValues(values, skipKeys = null) {
  if (!values) return
  applyingStoredDepth++
  try { applyStoredValuesInner(values, skipKeys) } finally { applyingStoredDepth-- }
}
function applyStoredValuesInner(values, skipKeys = null) {
  const real = realDeviceClass()
  const profT0 = DP_PROFILE ? performance.now() : 0
  const slow = []
  let nControls = 0, nOnChange = 0, onChangeMs = 0
  devGroups.forEach((group) => group.controls.forEach((ctrl) => {
    if (skipKeys && skipKeys.includes(ctrl.key)) return
    nControls++
    DEVICES.forEach((d) => {
      const v = values[d] ? values[d][ctrl.key] : undefined
      if (v !== undefined) store[d][ctrl.key] = v
    })
    const realValue = store[real][ctrl.key]
    if (realValue !== undefined) {
      cfg[ctrl.key] = realValue
      if (ctrl.onChange) {
        // One control's handler throwing must not abort the whole apply (2026-10-15: a function whose Type switched kind mid-apply rebuilt its own controls, the stale ones threw, and the rest of a Use / Set Default was never applied).
        try {
          if (DP_PROFILE) {
            const t = performance.now()
            ctrl.onChange(realValue)
            const dt = performance.now() - t
            nOnChange++; onChangeMs += dt
            { const k = ctrl.key.replace(/^custom\d+(Trig\d+)?/, '$1~'); const a = (window.__dpAgg = window.__dpAgg || {}); const e = a[k] || (a[k] = { n: 0, ms: 0 }); e.n++; e.ms += dt }
            if (dt > 4) slow.push([ctrl.key, Math.round(dt)])
          } else ctrl.onChange(realValue)
        } catch (err) { if (DP_PROFILE || !applyErrorLogged) { applyErrorLogged = true; console.warn('onChange of ' + ctrl.key + ' threw while applying settings (the rest was still applied):', err) } }
      }
    }
  }))
  const profT1 = DP_PROFILE ? performance.now() : 0
  runPanelStateAppliedCallbacks()
  refreshRowDisplaysForEditingTab()
  if (DP_PROFILE) {
    slow.sort((a, b) => b[1] - a[1])
    ;(window.__dpProfile = window.__dpProfile || []).push({
      label: 'applyStoredValues', atMs: Math.round(profT0), ms: Math.round(performance.now() - profT0),
      loopMs: Math.round(profT1 - profT0), onChangeMs: Math.round(onChangeMs), refreshMs: Math.round(performance.now() - profT1),
      nControls, nOnChange, nSlow: slow.length, top: slow.slice(0, 12)
    })
  }
}

function refreshVisibilityToggleRowChrome(ctrl) {
  const row = document.querySelector(`.dp-row[data-key="${CSS.escape(ctrl.key)}"]`)
  if (!row) return
  const entry = numEls[ctrl.key]
  const onDesktop = editingDevice === 'desktop'
  row.classList.toggle('dp-row-device-hidden', !onDesktop && !isDevRowVisible(ctrl.key))
  if (entry && entry.visCheckbox) { entry.visCheckbox.style.display = onDesktop ? '' : 'none'; entry.visCheckbox.checked = isDevRowVisible(ctrl.key) }
}
function refreshRowDisplayForCtrl(ctrl) {
  if (isVisibilityToggleCtrl(ctrl)) {
    const v = store[editingDevice][ctrl.key]
    if (v !== undefined) displayValue(ctrl, v)
    refreshVisibilityToggleRowChrome(ctrl)
    return
  }
  if (isDynamicDeviceCtrl(ctrl)) {
    const showing = editingDevice === 'desktop' || isDevRowIndependent(editingDevice, ctrl)
    const v = showing ? store[editingDevice][ctrl.key] : store.desktop[ctrl.key]
    if (v !== undefined) displayValue(ctrl, v)
    refreshDynamicDeviceRowChrome(ctrl)
    return
  }
  const v = store[ctrl.perDevice ? editingDevice : 'desktop'][ctrl.key]
  if (v !== undefined) displayValue(ctrl, v)
}
function refreshGroupChromeAll() {
  document.querySelectorAll('.dp-group').forEach(refreshGroupCascadeChrome)
  refreshEmptyGroupVisibility()
}
export function refreshRowDisplaysForEditingTab() {
  devGroups.forEach((group) => group.controls.forEach(refreshRowDisplayForCtrl))
  refreshGroupChromeAll()
}
// Bulk-build batching for renderDynamicGroup() (2026-10-04). Each dynamic group
// used to trigger a full-panel refresh (every control's display plus every
// group's cascade/empty chrome), which is quadratic when ~19 groups of ~100
// controls are built in a row on startup. A batch refreshes only each new
// group's own controls and defers the whole-panel chrome pass to the end.
let dynamicBatchDepth = 0
let dynamicBatchDirty = false
export function beginDynamicBatch() { dynamicBatchDepth++ }
export function endDynamicBatch() {
  if (dynamicBatchDepth > 0) dynamicBatchDepth--
  if (dynamicBatchDepth === 0 && dynamicBatchDirty) { dynamicBatchDirty = false; refreshGroupChromeAll() }
}
// Direct request 2026-09-20, matching CLICKO's own refreshEmptyGroupVisibility()
// ("for Plan 1... reference ClickoDicko/Clicko. they do it right") --
// auto-hides an ENTIRE group (any nesting depth) the instant none of its
// own rows or subgroups are visible on Mobile/Landscape any more, so
// unchecking every setting in a group (individually, or in one shot via
// the group's own "Show in Mobile/Landscape (whole group)" cascade
// checkbox) genuinely removes the group itself -- not just leaves an
// empty, still-visible shell. No separate persisted per-group flag
// needed: visibility is COMPUTED fresh from the live DOM every refresh,
// same as CLICKO's own version, so it stays correct through drag-
// reordering/renaming without any extra bookkeeping. Depth-sorted
// deepest-first (same technique refreshAllGroupCascadeCheckboxes()-
// equivalents use elsewhere in this file) so a parent's own "any visible
// child" check always sees its children's ALREADY-current hidden state,
// never a stale one from earlier in the same pass. Toggles a CSS class
// (`.dp-group-hidden-empty`), never `style.display` directly -- the
// exact clobbering bug already fixed once this same day for rows
// (`.dp-row-device-hidden`) would reproduce identically at the group
// level if this used inline styles instead.
function refreshEmptyGroupVisibility() {
  if (editingDevice === 'desktop') {
    document.querySelectorAll('.dp-group.dp-group-hidden-empty').forEach((g) => g.classList.remove('dp-group-hidden-empty'))
    return
  }
  const groupDepth = (g) => {
    let d = 0; let cur = g.parentElement
    while (cur) { if (cur.classList && cur.classList.contains('dp-group')) d++; cur = cur.parentElement }
    return d
  }
  Array.from(document.querySelectorAll('.dp-group'))
    .sort((a, b) => groupDepth(b) - groupDepth(a))
    .forEach((g) => {
      const body = g.querySelector(':scope > .dp-group-body')
      if (!body) return
      // A group whose content is not made of per-device rows (Saved Dev Settings: a status line, a list and buttons) has none of the rows this check looks for, so it was hidden on Mobile / Landscape; it is marked always-visible instead.
      if (g.dataset.hideOnDevices === '1') { g.classList.add('dp-group-hidden-empty'); return } // the host switched the group off for Mobile / Landscape (Loading Preview > Layout: Show Layout In Mobile / Landscape)
      if (g.dataset.alwaysVisible === '1') { g.classList.remove('dp-group-hidden-empty'); return }
      const hasVisibleRow = !!Array.from(body.children).find((child) => child.classList.contains('dp-row') && !child.classList.contains('dp-row-device-hidden'))
      const hasVisibleSubgroup = !!Array.from(body.children).find((child) => child.classList.contains('dp-group') && !child.classList.contains('dp-group-hidden-empty'))
      g.classList.toggle('dp-group-hidden-empty', !!g._allVisOff || (!hasVisibleRow && !hasVisibleSubgroup))
    })
}

// Shows/hides a dynamicDevice row entirely (Mobile/Landscape only, when
// its own "Show in Mobile/Landscape" checkbox is off) and swaps which of
// its 2 checkboxes is visible for the current tab -- "Show in Mobile/
// Landscape" only makes sense while looking at Desktop (it's a Desktop-
// side decision about the OTHER 2 tabs); "Independent from Desktop" only
// makes sense while looking at Mobile/Landscape (it's that tab's own
// property). Both checkboxes always exist in the DOM regardless of tab
// (this project has one row per control, not 3) -- only their `checked`
// state differs per device, read fresh from devIndependence[editingDevice].
// CORRECTED 2026-09-20 (direct report: "even if offset or rotation
// isn't turned on by the checkbox, I can still see the settings and
// sliders... I think the other checkbox (show on mobile/landscape) may
// be interfering with that"). This used to write `row.style.display`
// directly -- the SAME property a host app's own conditional-visibility
// logic (e.g. HANDY DANDIES' updateOffsetRotationVisibility(), gated on
// a completely different concept, an "Offset On/Off" checkbox) also
// writes on the exact same row elements. Whichever wrote last won: any
// later call to refreshRowDisplaysForEditingTab() -- a tab switch, Save/
// Reset/Undo, or clicking ANY "Show in Mobile/Landscape" checkbox
// anywhere in the whole panel -- walked every dynamicDevice row and
// unconditionally reset display to '' on Desktop, silently re-showing a
// row the host had deliberately hidden for its own unrelated reason,
// with no way for the host to know its own hide had just been undone.
// Fixed by moving device-visibility to its OWN CSS class instead of the
// shared inline style -- this engine's own device-hide and a host's own
// inline-style hide now stack independently (either one hiding is
// enough to hide), rather than the more-recent write erasing the other.
function refreshDynamicDeviceRowChrome(ctrl) {
  const row = document.querySelector(`.dp-row[data-key="${CSS.escape(ctrl.key)}"]`)
  if (!row) return
  const entry = numEls[ctrl.key]
  const onDesktop = editingDevice === 'desktop'
  row.classList.toggle('dp-row-device-hidden', !onDesktop && !isDevRowVisible(ctrl.key))
  if (entry && entry.visCheckbox) {
    entry.visCheckbox.style.display = onDesktop ? '' : 'none'
    entry.visCheckbox.checked = isDevRowVisible(ctrl.key)
  }
  if (entry && entry.indepCheckbox) {
    entry.indepCheckbox.style.display = onDesktop ? 'none' : ''
    if (!onDesktop) entry.indepCheckbox.checked = isDevRowIndependent(editingDevice, ctrl)
  }
}

// Optional generic remote-save tier (CLAUDE.md §12l): pass
// `initDevPanel(groups, { remoteSave: { endpoint, secret } })` to route
// Save/Reset through a server endpoint (a Vercel serverless function
// backed by GitHub's Contents API, e.g. DICKOCLICKO/OKCILCOKCID/HANDO's own
// api/save-settings.js) instead of localStorage. Single-tier when
// configured (matches those projects' own M5: getting one path working
// end-to-end, not layering a fallback) -- an unreachable/misconfigured
// endpoint surfaces an honest error rather than silently falling back to
// localStorage, so a broken remote save is never mistaken for a working
// one. Panel geometry (position/size) always stays in localStorage
// regardless -- it's a per-device/per-screen-size UI preference, not
// something that makes sense to sync globally.
//
// GET-merges before POSTing rather than overwriting: the endpoint's saved
// JSON may carry fields this generic engine knows nothing about (e.g.
// HANDO's own "Save Camera As Default" stashes a `defaultCamera` field
// alongside `values`/`order` via its own independent fetch) -- a blind
// overwrite here would silently erase those the next time a normal Save
// happens. Only `values`/`order` are ever replaced; every other top-level
// field in the existing remote JSON is preserved untouched.
async function remoteSaveSnapshot(remoteSave, snapshot) {
  let base = {}
  try {
    const getResp = await fetch(remoteSave.endpoint, { cache: 'no-store' })
    const getBody = await getResp.json().catch(() => ({}))
    if (getResp.ok && getBody.ok === true && getBody.settings && typeof getBody.settings === 'object') {
      base = getBody.settings
    }
    else if (!(getResp.ok && getBody.ok === true && getBody.settings === null)) return { ok: false, error: 'could not read the current saved settings (HTTP ' + getResp.status + '); nothing was saved' }
  } catch (err) { return { ok: false, error: 'could not read the current saved settings (connection); nothing was saved' } }
  // CORRECTED 2026-10-01, REAL BUG confirmed live via direct testing
  // against the deployed app (direct report: "when i enable click
  // funcitons in mobile tab through cehckbox, i hit save, it doesnt get
  // saved"). This GET-merge-POST only ever forwarded values/order/
  // textOverrides into `merged` -- devVisibility/devIndependence/
  // devHotkeys were silently left out, so EVERY save reverted them to
  // whatever the OLD remote file already had, regardless of what the
  // user just changed this session. Confirmed by watching it happen:
  // captureFullPanelState() held devIndependence.mobile.custom7Enabled
  // === true right before Save; Save returned {ok:true} with a real
  // commit sha; the actual committed file still read `undefined` for
  // that same field. Now forwards every field this snapshot shape
  // actually has, not a hand-picked subset -- the ONLY things that
  // should ever come from `base` (the pre-existing remote file) are
  // fields this snapshot doesn't carry at all (e.g. a host-specific
  // field like HANDO's own `defaultCamera`, per this function's own
  // top comment).
  const merged = { ...base, ...snapshot }
  // 2026-10-21 (direct request after the 19:23 Save dropped 1,940 settings): `values` is MERGED per device, not replaced. A page that is running older code (a tab left open, a phone that kept a cached copy) holds only the settings that existed when it
  // loaded; replacing the file's values with that smaller set silently deleted every newer setting. Now a key the saved file has and this page does not is kept (unless the host says it belongs to something deleted: remoteSave.keepStaleKey).
  if (base.values && snapshot.values) {
    merged.values = {}
    for (const d of Object.keys({ ...base.values, ...snapshot.values })) {
      const mine = snapshot.values[d] || {}, theirs = base.values[d] || {}, out = { ...mine }
      for (const k of Object.keys(theirs)) {
        if (k in mine) continue
        if (remoteSave.keepStaleKey) { let keep = true; try { keep = remoteSave.keepStaleKey(k, mine) !== false } catch (err) { /* keep it */ } if (!keep) continue }
        out[k] = theirs[k]
      }
      merged.values[d] = out
    }
  }
  // Vercel rejects a request body over 4.5 MB (the function never runs, the client only sees a failure); say so instead of a vague error.
  const approxBytes = JSON.stringify(merged).length
  if (approxBytes > 4.4 * 1024 * 1024) return { ok: false, error: 'settings are ' + (approxBytes / 1048576).toFixed(1) + ' MB, over the 4.5 MB request limit' }
  // 2026-10-04: panelGeometry is keyed per device class; keep the devices
  // this save did not touch rather than letting the spread replace the map.
  if (snapshot.panelGeometry) merged.panelGeometry = { ...(base.panelGeometry || {}), ...snapshot.panelGeometry }
  try {
    const postResp = await fetch(remoteSave.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dev-Panel-Secret': remoteSave.secret },
      body: JSON.stringify(merged)
    })
    const postBody = await postResp.json().catch(() => ({}))
    if (postResp.ok && postBody.ok === true) return { ok: true }
    return { ok: false, error: postBody.error || ('HTTP ' + postResp.status) }
  } catch (err) {
    return { ok: false, error: 'offline/unreachable' }
  }
}

// Used only by the BOOT-TIME restore fetch (`resetSettings()`'s own
// `opts.remoteSave` branch), not by `remoteSaveSnapshot()`'s Save/Set-
// as-Default GET-merge-POST (a user-initiated action already has its own
// visible "Save failed: ..." flash on failure -- retrying that silently
// in the background would hide a real failure instead of surfacing it).
// Direct user request, after a real report of "really old settings" on
// a fresh mobile load traced to this exact fetch's own single-attempt,
// silent-fallback-to-defaults behavior (see CHANGELOG.txt): "can't you
// write a thing so that it keeps trying to fetch it until it works?"
// Retries with exponential backoff (500ms doubling up to a 10s cap)
// FOREVER rather than a fixed attempt count -- a flaky mobile connection
// might take longer than any fixed number of quick retries to recover,
// and an open tab left idle costs nothing extra to keep quietly retrying
// every 10s in the background. The app still renders immediately with
// the shipped defaults already populated in `cfg` (this function's
// caller doesn't block anything on it) -- once a fetch finally succeeds,
// `applyStoredValues()` hot-swaps in the real settings over whatever
// was showing, the same "apply now, override once real data arrives"
// pattern `loadDefaultCameraIfSaved()`/`loadDefaultPoseIfSaved()` in
// main.js already use for their own post-load overrides.
async function fetchRemoteSettingsUntilSuccess(remoteSave, onSuccess) {
  let delay = 500
  const maxDelay = 10000
  for (;;) {
    try {
      const resp = await fetch(remoteSave.endpoint, { cache: 'no-store' })
      const body = await resp.json().catch(() => ({}))
      if (resp.ok && body.ok === true && body.settings) {
        onSuccess(body.settings)
        return
      }
    } catch (err) { /* offline/unreachable this attempt -- fall through to retry */ }
    await new Promise((resolve) => setTimeout(resolve, delay))
    delay = Math.min(delay * 2, maxDelay)
  }
}

// 2026-10-21 (direct report: collapse the Dev Panel, Save, refresh -> the panel came back expanded but cramped and empty-looking; collapsing and expanding it once fixed it). Cause: the collapsed state was never saved, and the saved
// geometry was the COLLAPSED box (header height only), which the restore then applied to an expanded panel (clamped up to the 140 px floor). Now the geometry holds the EXPANDED height while collapsed (kept in
// panel.dataset.expandedHeight by setPanelCollapsed) plus a `collapsed` flag, and applyPanelGeometry puts the panel back in that state.
function getPanelGeometry(panel) {
  const r = panel.getBoundingClientRect()
  const collapsed = panel.classList.contains('dp-collapsed')
  const eh = collapsed ? parseFloat(panel.dataset.expandedHeight) : NaN
  return { left: r.left, top: r.top, width: r.width, height: eh > 0 ? eh : r.height, collapsed }
}

// Defensive clamp (2026-09-21, real production incident: "the dev panel
// isnt shwoing when in dev mode now"). Root cause: a saved geometry is
// keyed per device class (currentGeomKey() -> realDeviceClass()) and was
// applied completely unchecked -- a value saved under a key that hadn't
// been genuinely exercised in a long time (e.g. from an old monitor/
// resolution, or simply because realDeviceClass()'s own classification
// bug fix -- see its own comment -- means "desktop" now resolves for a
// real desktop browser for the first time in a long time, reading a
// long-stale "desktop"-keyed geometry that was never touched while every
// real desktop was misclassified as landscape) can position the panel
// fully off the CURRENT viewport or give it a degenerate size -- both
// indistinguishable from "the dev panel isn't showing" to a real user,
// and this exact incident had zero console errors (the field/animate()
// loop ran completely normally) since nothing here ever throws. Never
// trust a stored geometry blindly: clamp width/height to sane bounds and
// left/top so at least a real, grabbable strip of the panel's own title
// bar always stays on screen, regardless of what viewport the value was
// originally saved from.
function applyPanelGeometry(panel, geom, applyCollapse = false) { // applyCollapse: only the settings restore (resetSettings) puts the collapsed state back; Undo / Use leave it as the user has it
  if (!geom) return
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024
  const vh = window.innerHeight || document.documentElement.clientHeight || 768
  const minW = 220, minH = 140, visibleStripPx = 60
  // 2026-10-23 (direct report: on mobile in dev mode the panel's right edge was stuck to the browser's right edge): the lenient desktop rule below (a 60 px strip may stay on screen) let a restored panel extend to / past the
  // right edge, where an OS edge-swipe steals the touch so it could not be grabbed or resized. On a narrow viewport the whole panel is kept inside the same edge margin dragging and resizing already use.
  const mx = vw < 768 ? MOBILE_EDGE_GESTURE_MARGIN_PX : 0
  const width = Math.min(Math.max(geom.width || minW, minW), Math.max(vw - 20 - 2 * mx, minW))
  const height = Math.min(Math.max(geom.height || minH, minH), Math.max(vh - 20, minH))
  const left = mx > 0
    ? Math.max(mx, Math.min(geom.left ?? mx, vw - width - mx))
    : Math.min(Math.max(geom.left ?? 0, visibleStripPx - width), vw - visibleStripPx)
  const top = Math.min(Math.max(geom.top ?? 0, 0), Math.max(vh - visibleStripPx, 0))
  // A panel that is collapsed right now is expanded first, so the size below is set on the expanded panel and the collapse (below) remembers the right height. Geometry saved before the flag existed has no `collapsed`: left as is.
  if (applyCollapse && geom.collapsed !== undefined && panel._setCollapsed) panel._setCollapsed(false)
  panel.style.right = 'auto'
  panel.style.left = left + 'px'
  panel.style.top = top + 'px'
  panel.style.width = width + 'px'
  panel.style.maxHeight = 'none' // see initResizeHandles' pointerdown for why
  panel.style.height = height + 'px'
  if (applyCollapse && geom.collapsed && panel._setCollapsed) panel._setCollapsed(true)
}

export function initDevPanel(groups, opts = {}) {
  devGroups = groups
  storageKeyPrefix = opts.storageKeyPrefix || 'devPanel'
  hostOnDevVisibilityChanged = opts.onDevVisibilityChanged || null
  hostOnAnyValueChange = opts.onAnyValueChange || null
  hostUndoLiveKeys = Array.isArray(opts.undoLiveKeys) ? opts.undoLiveKeys : []
  hostOnSavedStateApplied = typeof opts.onSavedStateApplied === 'function' ? opts.onSavedStateApplied : null
  hostSanitizeOrder = typeof opts.sanitizeOrder === 'function' ? opts.sanitizeOrder : null
  editingDevice = realDeviceClass()
  // cfg/store are populated from defaults regardless of DEV_MODE -- these
  // values are the app's real, shipped defaults for every visitor; DEV_MODE
  // only gates whether the tuning UI itself is shown.
  groups.forEach((g) => g.controls.forEach((c) => {
    DEVICES.forEach((d) => { store[d][c.key] = c.def })
    cfg[c.key] = c.def
  }))
  // A real device-class change (resizing an actual browser across the
  // breakpoint) must re-derive cfg for every per-device control from the now-
  // current real device, and fire onChange so the live app updates too.
  window.addEventListener('resize', () => {
    const real = realDeviceClass()
    devGroups.forEach((group) => group.controls.forEach((ctrl) => {
      if (!ctrl.perDevice) return
      const v = store[real][ctrl.key]
      if (cfg[ctrl.key] !== v) {
        cfg[ctrl.key] = v
        if (ctrl.onChange) ctrl.onChange(v)
      }
    }))
  })
  // Restores real saved/remote values into cfg/store for EVERY visitor,
  // not just a DEV_MODE (`?dev=1`) one. Previously this didn't happen at
  // all for a normal visitor: the ONLY place that ever restored real
  // values was `resetSettings()`, called much later, deep inside the
  // DEV_MODE-only panel-building path below -- a normal visitor hit
  // `if (!DEV_MODE) return cfg` (right below) and left with `cfg` still
  // holding nothing but each control's own hardcoded code `def:`.
  // Confirmed as the exact cause of a real user report: the live
  // production URL WITHOUT `?dev=1` kept showing "old settings" while
  // `?dev=1` correctly showed the real, tuned/saved ones -- every real
  // visitor of a project using this engine has never actually seen
  // anything saved via the dev panel's own Save/Sync button. Calls
  // `applyStoredValues()` directly (safe with no panel DOM built yet --
  // every DOM-touching step inside it, `ctrl.onChange`/`displayValue()`/
  // `refreshRowDisplaysForEditingTab()`, already no-ops gracefully on a
  // control with no corresponding row, the same TDZ-safe tolerance
  // `buildRow()`'s own 'select' branch documents). Deliberately skips
  // group/row ORDER and panel GEOMETRY (both meaningless without a
  // panel) -- just the plain value restore every visitor actually needs.
  // A DEV_MODE visitor still separately gets the full `resetSettings()`
  // (order + geometry too) via the normal panel-setup path below; a
  // second, redundant value-restore fetch for that minority of visitors
  // is an acceptable one-time page-load cost, not worth the complexity
  // of suppressing it.
  function restoreValuesForEveryVisitor() {
    if (opts.remoteSave) {
      // 2026-10-04, startup perf (measured with ?debugTiming=1: this pass plus
      // resetSettings()'s own identical-and-more restore ran
      // restoreCustomClickFunctions() twice -- 5.9 s then 9.6 s -- re-registered
      // every custom function (duplicating CLICK_*_KEYS and devGroups entries)
      // and fetched the ~4 MB settings file twice). A DEV_MODE visitor always
      // gets resetSettings() later in this function, which restores values AND
      // order/overrides AND calls onRestore, so this lighter pass is only
      // needed when there is no panel.
      if (DEV_MODE) return
      fetchRemoteSettingsUntilSuccess(opts.remoteSave, (settings) => {
        lastRestoredValues = settings.values || null
        applyStoredValues(settings.values)
        if (opts.onRestore) dpTime('onRestore (host callback)', () => opts.onRestore())
      })
      return
    }
    let saved = null
    try { saved = JSON.parse(localStorage.getItem(settingsKey())) } catch (err) { saved = null }
    if (saved) { lastRestoredValues = saved.values || null; applyStoredValues(saved.values) }
    // `onRestore` fires here regardless of whether anything was actually
    // FOUND to restore -- it signals "the restore attempt has concluded"
    // (there was genuinely nothing saved yet for a brand-new visitor is a
    // valid, final outcome too), not "real data was found." A host using
    // this hook to gate showing its own UI until real values are settled
    // (e.g. a startup field-build gate) would otherwise wait forever for
    // a fresh visitor with empty localStorage -- confirmed as a real gap
    // while building exactly that gate for `poseDefaultValues`'s own
    // resync (see this project's own onRestore usage, main.js).
    if (opts.onRestore) dpTime('onRestore (host callback)', () => opts.onRestore())
  }
  restoreValuesForEveryVisitor()

  if (!DEV_MODE) return cfg

  const panel = el('div', 'dp-panel', { id: 'devPanel' })
  // Section 12i: a built-in "Dev Panel" settings group, standing scaffolding
  // present on every project's panel (not something requested per-project),
  // controlling the panel chrome's OWN text sizing/coloring/opacity via CSS
  // custom properties (defaults match the plain hardcoded look in
  // style.css, so this is a no-op until actually touched). Font sizes are
  // perDevice (the same size/position heuristic as any other setting, per
  // §12f) since a dev session on an actual mobile screen often wants larger
  // panel text; opacity/colors are shared, no reason to differ by device.
  const setVar = (name) => (v) => panel.style.setProperty(name, typeof v === 'number' ? v + 'px' : v)
  const toggleClass = (className) => (v) => panel.classList.toggle(className, !!v)
  // CORRECTED 2026-09-14 (2nd pass, direct follow-up requests: "I also
  // wanted Dev panel colors to be ported too" / "we currently have some
  // yellow text in our Dev Panel group. fix that. Just match the
  // template"): the FIRST port (below, same day) kept every default at
  // this project's OWN pre-existing look and marked several controls
  // perDevice that shouldn't have been -- this pass instead matches
  // TEMPLATE_DEV_PANEL.html's own `devPanelStyle`/`DEV_PANEL_STYLE_SHARED_KEYS`
  // EXACTLY: real default VALUES (Verdana font, #005f8f accent, etc, a
  // deliberate, disclosed visual change, not a no-op) and the CORRECT
  // shared-vs-perDevice split. `DEV_PANEL_STYLE_SHARED_KEYS` there lists
  // font-size/line-height/button-height/button-text-border as per-tab
  // and (surprisingly, but ported faithfully rather than "corrected")
  // only TITLE's own letter-spacing as per-tab -- tab/group/settings/
  // button letter-spacing are all SHARED there, which is what this
  // project's own `dp_row.dp-per-device` yellow-label styling had been
  // incorrectly firing on for those 4 (they were wrongly marked
  // `perDevice: true` in the first pass): that yellow tint is gone now
  // that they're shared, matching the template, not a separate CSS fix.
  const builtInGroup = {
    title: 'Dev Panel',
    controls: [
      { key: 'dp_titleFontSize', label: 'Dev Panel Title Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 17, defMobile: 11, defLandscape: 22, perDevice: true, onChange: setVar('--dp-title-font-size') },
      { key: 'dp_tabFontSize', label: 'Tab Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 12, perDevice: true, onChange: setVar('--dp-tab-font-size') },
      { key: 'dp_groupTitleFontSize', label: 'Collapsible Group Title Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 14, defMobile: 11, defLandscape: 11, perDevice: true, onChange: setVar('--dp-group-title-font-size') },
      // No separate "Body Text Font Size" control (CLAUDE.md §12i, corrected
      // 2026-09-08): it was a redundant duplicate of this one -- the 2 always
      // meant the same cascading base size. Merged into this control's own
      // onChange instead (sets BOTH CSS variables) so every existing CSS
      // rule referencing --dp-body-font-size still resolves correctly,
      // without reintroducing a 2nd slider for the same thing.
      { key: 'dp_settingsTitleFontSize', label: 'Settings Title Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 12, defMobile: 10, perDevice: true, onChange: (v) => { setVar('--dp-settings-title-font-size')(v); setVar('--dp-body-font-size')(v) } },
      { key: 'dp_opacity', label: 'Dev Panel Opacity', type: 'slider', min: 0.1, max: 1, step: 0.05, def: 1, onChange: setVar('--dp-opacity') },
      { key: 'dp_bgColor', label: 'Dev Panel Background Color', type: 'color', def: '#000000', onChange: setVar('--dp-bg-color') },
      { key: 'dp_titleColor', label: 'Dev Panel Title Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-title-color') },
      { key: 'dp_textColor', label: 'Dev Panel Non-Title Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-text-color') },
      { key: 'dp_accentColor', label: 'Dev Panel Accent Color', type: 'color', def: '#005f8f', onChange: setVar('--dp-accent-color') },
      // Accent Color #2/#3 + Button Color -- ported from
      // TEMPLATE_DEV_PANEL.html's own 2026-09-28 addition, decoupling 3
      // more spots that used to derive from (or hardcode independently
      // of) Dev Panel Accent Color/Background Color -- see their own
      // setVar() targets' comments in style.css for exactly what each
      // one now controls.
      { key: 'dp_accentColor2', label: 'Dev Panel Accent Color #2 (Header/Title Bar)', type: 'color', def: '#25253a', onChange: setVar('--dp-header-bg-color') },
      { key: 'dp_accentColor3', label: 'Dev Panel Accent Color #3 (Checkboxes/Undock Arrow)', type: 'color', def: '#7d8cff', onChange: setVar('--dp-accent-color-3') },
      { key: 'dp_buttonColor', label: 'Dev Panel Button Color', type: 'color', def: '#3a3a4a', onChange: setVar('--dp-button-bg-color') },
      { key: 'dp_sliderColor', label: 'Dev Panel Slider Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-slider-color') },
      { key: 'dp_groupLabelBgColor', label: 'Group Label Background Color', type: 'color', def: '#005f8f', onChange: setVar('--dp-group-label-bg-color') },
      {
        key: 'dp_fontFamily', label: 'Dev Panel Font', type: 'select',
        def: 'Helvetica, Arial, sans-serif',
        options: () => [
          'Arial, Helvetica, sans-serif', 'Helvetica, Arial, sans-serif', "'Segoe UI', Arial, sans-serif",
          'Verdana, Geneva, sans-serif', 'Tahoma, Geneva, sans-serif', "'Trebuchet MS', Arial, sans-serif",
          "'Century Gothic', Arial, sans-serif", 'Calibri, Arial, sans-serif', "'Lucida Sans Unicode', Arial, sans-serif",
          "'Open Sans', Arial, sans-serif", "Futura, 'Century Gothic', Arial, sans-serif",
        ],
        onChange: setVar('--dp-font-family'),
      },
      // 4 independent toggles (CLAUDE.md §12i), not one shared "capitalize
      // everything" checkbox -- per-category so each text kind can be
      // capitalized on its own. true/true/true/false, matching the
      // template's own current defaults.
      { key: 'dp_capsButtonText', label: 'Capitalize Button Text', type: 'checkbox', def: true, onChange: toggleClass('dp-caps-button-text') },
      { key: 'dp_capsTabText', label: 'Capitalize Tab Text', type: 'checkbox', def: true, onChange: toggleClass('dp-caps-tab-text') },
      { key: 'dp_capsGroupNames', label: 'Capitalize Group Names', type: 'checkbox', def: true, onChange: toggleClass('dp-caps-group-names') },
      { key: 'dp_capsSettingsText', label: 'Capitalize Settings Text', type: 'checkbox', def: false, onChange: toggleClass('dp-caps-settings-text') },
      // Rides through the normal control pipeline (Copy/Save/Reset already
      // cover it via `store`/`cfg` with no extra code) -- only its onChange
      // needs to actually flip the module-level flag setupTextEditClicks()
      // and each group header's own click handler read from.
      { key: 'dp_textEditMode', label: 'Enable Label Rename Mode', type: 'checkbox', def: false, onChange: (v) => { textEditModeEnabled = v } },
      // Below: ported from TEMPLATE_DEV_PANEL.html's own expanded "Dev
      // Panel" group. "Scroll Strength" (below, own control) turned out
      // to genuinely belong here too -- an earlier pass wrongly excluded
      // it as project-specific before actually reading its wiring; it
      // controls THIS panel's own body-scroll intensity (see the wheel
      // listener on `body` above), corrected once that was confirmed.
      { key: 'dp_capsTitleText', label: 'Capitalize Title', type: 'checkbox', def: false, onChange: toggleClass('dp-caps-title-text') },
      { key: 'dp_boldTitle', label: 'Bold Title', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-title-weight', v ? '600' : '400') },
      { key: 'dp_boldTab', label: 'Bold Tab', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-tab-weight', v ? '600' : '400') },
      { key: 'dp_boldGroup', label: 'Bold Group Text', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-group-weight', v ? '600' : '400') },
      { key: 'dp_boldSettings', label: 'Bold Settings Text', type: 'checkbox', def: false, onChange: (v) => panel.style.setProperty('--dp-settings-weight', v ? '600' : '400') },
      { key: 'dp_boldButton', label: 'Bold Button', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-button-weight', v ? '600' : '400') },
      // Only Title's own letter spacing is perDevice, per
      // DEV_PANEL_STYLE_SHARED_KEYS -- tab/group/settings/button letter-
      // spacing are all SHARED there (ported faithfully, not "fixed" to
      // be consistent with title's own perDevice choice).
      { key: 'dp_titleLetterSpacing', label: 'Dev Panel Title Letter Spacing (Px)', type: 'slider', min: -2, max: 10, step: 0.1, def: 2.3, defMobile: 0, defLandscape: 0, perDevice: true, onChange: setVar('--dp-title-letter-spacing') },
      { key: 'dp_titleLineHeight', label: 'Dev Panel Title Line Spacing (X)', type: 'slider', min: 0.8, max: 3, step: 0.05, def: 1.2, perDevice: true, onChange: (v) => panel.style.setProperty('--dp-title-line-height', v) },
      { key: 'dp_tabLetterSpacing', label: 'Tab Letter Spacing (Px)', type: 'slider', min: -2, max: 10, step: 0.1, def: 0, onChange: setVar('--dp-tab-letter-spacing') },
      { key: 'dp_tabLineHeight', label: 'Tab Line Spacing (X)', type: 'slider', min: 0.8, max: 3, step: 0.05, def: 1.2, perDevice: true, onChange: (v) => panel.style.setProperty('--dp-tab-line-height', v) },
      { key: 'dp_groupLetterSpacing', label: 'Group Letter Spacing (Px)', type: 'slider', min: -2, max: 10, step: 0.1, def: 0.8, onChange: setVar('--dp-group-letter-spacing') },
      { key: 'dp_groupLineHeight', label: 'Group Line Spacing (X)', type: 'slider', min: 0.8, max: 3, step: 0.05, def: 1.2, perDevice: true, onChange: (v) => panel.style.setProperty('--dp-group-line-height', v) },
      { key: 'dp_settingsLetterSpacing', label: 'Settings Letter Spacing (Px)', type: 'slider', min: -2, max: 10, step: 0.1, def: 0, onChange: setVar('--dp-settings-letter-spacing') },
      { key: 'dp_settingsLineHeight', label: 'Settings Line Spacing (X)', type: 'slider', min: 0.8, max: 3, step: 0.05, def: 1.2, perDevice: true, onChange: (v) => panel.style.setProperty('--dp-settings-line-height', v) },
      { key: 'dp_buttonFontSize', label: 'Button Text Font Size', type: 'slider', min: 6, max: 30, step: 1, def: 10, perDevice: true, onChange: setVar('--dp-button-font-size') },
      { key: 'dp_buttonLetterSpacing', label: 'Button Letter Spacing (Px)', type: 'slider', min: -2, max: 10, step: 0.1, def: 0, onChange: setVar('--dp-button-letter-spacing') },
      { key: 'dp_buttonLineHeight', label: 'Button Line Spacing (X)', type: 'slider', min: 0.8, max: 3, step: 0.05, def: 1.2, perDevice: true, onChange: (v) => panel.style.setProperty('--dp-button-line-height', v) },
      { key: 'dp_buttonHeight', label: 'Button Height (Px)', type: 'slider', min: 0, max: 60, step: 1, def: 21, defMobile: 24, perDevice: true, onChange: setVar('--dp-button-height') },
      { key: 'dp_buttonTextBorder', label: 'Button Text Border (Px)', type: 'slider', min: 0, max: 20, step: 1, def: 0, perDevice: true, onChange: setVar('--dp-button-text-border') },
      { key: 'dp_valueFontSize', label: 'Setting Number Font Size', type: 'slider', min: 6, max: 30, step: 1, def: 10, perDevice: true, onChange: setVar('--dp-value-font-size') },
      { key: 'dp_groupTextColor', label: 'Group Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-group-text-color') },
      { key: 'dp_buttonTextColor', label: 'Button Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-button-text-color') },
      { key: 'dp_valueTextColor', label: 'Setting Number Text Color', type: 'color', def: '#5cc9ff', onChange: setVar('--dp-value-text-color') },
      { key: 'dp_tabTextColor', label: 'Tab Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-tab-text-color') },
      // Genuinely belongs here (see comment above) -- controls the
      // panel's own body-scroll wheel intensity, wired on `body` right
      // after its own creation, above.
      { key: 'dp_scrollStrength', label: 'Scroll Strength (X)', type: 'slider', min: 0.2, max: 5, step: 0.1, def: 0.2, defMobile: 1, perDevice: true },
      // Set Hotkey feature's own timing control -- see this file's own
      // "SET HOTKEY" section further down for the full system. A real
      // registered control (persists via Save/Sync/Reset/Undo like any
      // other setting), not a one-off DOM element.
      { key: 'dp_hotkeySequenceWindowMs', label: 'Hotkey Sequence Window (Ms)', type: 'slider', min: 100, max: 2000, step: 10, def: 500 },
    ]
  }
  devGroups = [builtInGroup, ...devGroups]
  // `defMobile`/`defLandscape` are optional per-control overrides (added
  // for template-parity, matching Clicko's own genuinely different tuned
  // Mobile/Landscape defaults for some per-device fields, e.g. Title Font
  // Size 17/11/22) -- a control with neither just uses `def` for all 3
  // devices, same as before this existed.
  builtInGroup.controls.forEach((c) => {
    DEVICES.forEach((d) => {
      store[d][c.key] = d === 'mobile' && c.defMobile !== undefined ? c.defMobile
        : d === 'landscape' && c.defLandscape !== undefined ? c.defLandscape
        : c.def
    })
    cfg[c.key] = c.def
  })
  const header = el('div', 'dp-header', { id: 'dpHeader' })
  header.appendChild(el('span', 'dp-title', { textContent: 'DEV' }))
  // Text Edit Mode / Add Group / Collapse All -- header icon buttons,
  // ported from TEMPLATE_DEV_PANEL.html's own 2026-09-16 restructure
  // (previously a standalone checkbox row above "+ Add Group", and a
  // separate per-tab text button -- see the removed textEditModeRow-
  // relocation and addGroupRow code further down for what this
  // replaces). Wired near the end of this function, once groupsEl/
  // addCustomGroup/commit/findCtrl are all in scope -- safe: these are
  // plain closures over initDevPanel()'s own function scope, only ever
  // actually invoked on a real click, well after every one of those is
  // assigned.
  const headerButtons = el('div', 'dp-header-buttons')
  // Set Hotkey -- ported from HANDYSET's own devPanel.js (2026-09-30
  // feature there). Re-derived against this file's own DOM conventions,
  // not copy-pasted: HANDYSET looks controls up via a real DOM `id`
  // (document.getElementById); buildRow() here never assigns one --
  // every control is found via `.dp-row[data-key="..."]`, so every
  // lookup in this port keys off `ctrl.key` instead of an element id.
  const setHotkeyBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '⌨', title: 'Set Hotkey (click, then click a checkbox/button/slider to bind a key)' })
  const textEditBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '✎', title: 'Toggle Label Rename Mode' })
  const addGroupBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '+', title: 'Add Group (right-click: select settings/groups to fold in)' })
  const collapseAllBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '⊟', title: 'Collapse All Groups' })
  // Delete Group/Setting + Undo -- ported from TEMPLATE_DEV_PANEL.html's
  // own 2026-09-17 addition (itself ported from Clicko). Wired near the
  // end of this function alongside the other header buttons, same
  // forward-reference-safety reasoning as those.
  const deleteGroupBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '🗑', title: 'Delete Group/Setting (click, then click a group or setting to delete it)' })
  const undoBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '↶', title: 'Undo (Ctrl+Z) -- undoes any dev panel change back to the last Save' })
  // Redo -- ported from TEMPLATE_DEV_PANEL.html's own 2026-09-28 addition,
  // a mirror of Undo (see devRedoStack/redoDevPanelChange() below).
  const redoBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '↷', title: 'Redo (Ctrl+Shift+Z / Ctrl+Y) -- redoes the last undone change' })
  // Header Save button -- ported from TEMPLATE_DEV_PANEL.html's own
  // 2026-09-19 addition (itself ported from Clicko, "add a Sync (save)
  // button on the dev panel top label as well. Both buttns will exist").
  // `.dp-header` is a separate, always-visible flex sibling of `.dp-panel`
  // (see that element's own construction above), unlike the scrollable
  // `.dp-body` a long group list can scroll the bottom row out of reach
  // of -- this button (and, since 2026-09-28, Copy/Reset alongside it,
  // see below) fixes exactly that, calling the SAME saveSettings()/
  // copySettings()/resetSettings() closures the OLD bottom `.dp-actions`
  // row used, not a separate path. Ported from TEMPLATE_DEV_PANEL.html's
  // own 2026-09-28 header reorg ("fold Copy/Reset into the header
  // alongside Redo, remove the separate bottom button row") -- these
  // ARE `copyBtn`/`resetBtn` themselves (assigned further down, once
  // those are constructed), not separate elements, so every existing
  // event listener/flash-message reference to `copyBtn`/`resetBtn`
  // keeps working unchanged; only WHERE the buttons live in the DOM
  // changes.
  const copyHeaderBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '📋', title: 'Copy Settings' })
  const saveHeaderBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '💾', title: 'Save' })
  const resetHeaderBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '↺', title: 'Reset' })
  const collapseBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '–', title: 'Collapse' })
  headerButtons.append(saveHeaderBtn, copyHeaderBtn, resetHeaderBtn, setHotkeyBtn, textEditBtn, addGroupBtn, collapseAllBtn, deleteGroupBtn, undoBtn, redoBtn, collapseBtn)
  header.appendChild(headerButtons)
  panel.appendChild(header)

  const body = el('div', 'dp-body', { id: 'dpBody' })
  // Ported from TEMPLATE_DEV_PANEL.html's own [JS-13c]-adjacent scroll-
  // strength wheel handler (2026-09-14 port round) -- controls how far
  // the panel's own body scrolls per wheel notch. `cfg.dp_scrollStrength`
  // is read live (not captured into a closure) so the control's own
  // onChange (a plain cfg/store write, no DOM work needed) is all that's
  // required to wire it up. strength===1 is treated as "just let the
  // browser's own native scroll happen" (matching the template), not a
  // no-op multiply-by-1 -- deltaY's own native scaling already varies by
  // browser/OS/input device, so replacing it with `deltaY * 1` would NOT
  // reliably reproduce native scroll feel.
  body.addEventListener('wheel', (e) => {
    const strength = cfg.dp_scrollStrength
    if (strength === undefined || strength === 1) return
    e.preventDefault()
    body.scrollTop += e.deltaY * strength
  }, { passive: false })

  // Section 12f: Desktop / Mobile / Landscape tabs.
  const tabs = el('div', 'dp-tabs')
  const tabButtons = {
    desktop: el('button', 'dp-tab', { type: 'button', textContent: 'Desktop' }),
    mobile: el('button', 'dp-tab', { type: 'button', textContent: 'Mobile' }),
    landscape: el('button', 'dp-tab', { type: 'button', textContent: 'Landscape' }),
  }
  tabs.append(tabButtons.desktop, tabButtons.mobile, tabButtons.landscape)
  body.appendChild(tabs)
  function updateTabButtonStyles() {
    DEVICES.forEach((d) => tabButtons[d].classList.toggle('dp-tab-active', editingDevice === d))
  }
  let userSwitchedTab = false
  function switchTab(device) {
    editingDevice = device
    userSwitchedTab = true
    updateTabButtonStyles()
    refreshRowDisplaysForEditingTab()
    if (opts.onDeviceTabChanged) opts.onDeviceTabChanged(device)
  }
  DEVICES.forEach((d) => tabButtons[d].addEventListener('click', () => switchTab(d)))
  updateTabButtonStyles()
  // Self-heal the INITIAL active tab, same rationale/shape as this
  // project's own documented `window.innerWidth`/`innerHeight`-can-read-
  // wrong-at-script-parse-time gotcha (see main.js's own animate()
  // renderer-size self-heal): `editingDevice` above was set once,
  // synchronously, from `realDeviceClass()` at the very top of this
  // function -- if the viewport read wrong at that exact early moment (a
  // real user-reported case: the panel opened on the Landscape tab on an
  // actual desktop-sized window), nothing ever corrected it afterward --
  // the `resize` listener above only re-syncs per-device VALUES for a
  // genuine later resize, never which tab is shown as active, and
  // doesn't fire at all if the viewport was simply wrong once at load
  // with no resize following it. Re-checks for a short window of frames
  // after load and corrects once if the real device class differs --
  // stops immediately the moment the user manually picks a tab
  // themselves (never fights an intentional selection), and stops after
  // ~0.5s regardless so a later real resize's own tab-follow story isn't
  // silently changed by this -- this is specifically a load-time
  // correction, not a standing "tab always follows resize" behavior.
  let healFramesLeft = 30
  function healActiveTabOnce() {
    if (userSwitchedTab || healFramesLeft <= 0) return
    healFramesLeft--
    const real = realDeviceClass()
    if (real !== editingDevice) {
      editingDevice = real
      updateTabButtonStyles()
      refreshRowDisplaysForEditingTab()
      // Real bug found live 2026-09-24: a host's OWN tab-dependent
      // visibility logic computed once at restore time (main.js's
      // Custom Click Functions -- getActiveDevPanelTab() reads
      // `.dp-tab-active` at that moment) can be silently WRONG for good
      // if editingDevice read wrong at that exact early moment and this
      // self-heal is the only thing that ever corrects it -- neither
      // updateTabButtonStyles() nor refreshRowDisplaysForEditingTab()
      // re-runs a host's own custom logic, only this engine's generic
      // per-row display. Confirmed live: Touch Point Count stayed
      // visible on Desktop after a page load until the user manually
      // clicked a tab (which happens to re-run the host's own listener),
      // even though `.dp-tab-active` had already visually self-healed to
      // "Desktop" well before that click. Same `opts.onDeviceTabChanged`
      // hook switchTab() already calls, so a host only needs to wire it
      // once to cover both a real user click and this self-heal.
      if (opts.onDeviceTabChanged) opts.onDeviceTabChanged(editingDevice)
    }
    requestAnimationFrame(healActiveTabOnce)
  }
  requestAnimationFrame(healActiveTabOnce)

  // The separate bottom `.dp-actions` row (plain-text Copy/Save/Reset)
  // is REMOVED per the 2026-09-28 header reorg above -- copyBtn/saveBtn/
  // resetBtn now just alias the header icon buttons themselves, so every
  // later `.addEventListener()`/flash-message reference below keeps
  // working unchanged.
  const copyBtn = copyHeaderBtn
  const saveBtn = saveHeaderBtn
  const resetBtn = resetHeaderBtn
  // Ctrl+F-style search for group/setting names, ported from
  // TEMPLATE_DEV_PANEL.html's own 2026-09-17 addition (itself ported
  // from DickoClicko). This project has no per-tab DOM duplication --
  // one shared groupsEl for all 3 devices, switchTab() only swaps which
  // VALUES are shown, not which rows exist -- so this is simpler than
  // the template's own tab-scoped version: no getActiveDevPanelTab()
  // needed, it just searches groupsEl directly. See the wiring near the
  // end of this function (devSearch*).
  const searchRow = el('div', 'dp-search-row')
  const searchInput = el('input', 'dp-search-input', { type: 'text', placeholder: 'Search...', autocomplete: 'off' })
  const searchCount = el('span', 'dp-search-count')
  searchRow.append(searchInput, searchCount)
  body.appendChild(searchRow)
  const groupsEl = el('div', 'dp-groups', { id: 'dpGroups' })
  body.appendChild(groupsEl)
  panel.appendChild(body)
  ;['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach((dir) => {
    const handle = el('div', `dp-resize dp-resize-${dir}`)
    handle.dataset.dir = dir
    panel.appendChild(handle)
  })
  document.body.appendChild(panel)
  if (opts.buildDeferred) {
    setDevPanelBuilding(true) // the host calls setDevPanelBuilding(false) once every group exists
    // Failsafe so a restore that never finishes cannot hide the panel for good. 180 s is a judgment call, not a measured value.
    setTimeout(() => { if (panelBuilding) setDevPanelBuilding(false) }, 180000)
  }

  buildDevPanel(groupsEl)
  organizeDevPanelSubgroups(groupsEl)
  // Direct request ("move the Enable Label Rename Mode checkbox outside
  // of any group. Place it above Add group") -- CORRECTED 2026-09-14:
  // still a REGISTERED control (stays inside builtInGroup.controls, see
  // its own comment, so cfg/store/Copy/Save/Reset all keep working with
  // zero extra code), just relocated after buildDevPanel() renders it --
  // its row is found inside the Dev Panel group (where it's built, since
  // organizeDevPanelSubgroups() already deliberately leaves it as that
  // group's one flat, non-subgrouped row) and moved to sit directly in
  // `body`, above `addGroupRow`, a true panel-level standalone control
  // matching the template's own placement for this same checkbox.
  // Text Edit Mode moved to the header icon button (textEditBtn, above) --
  // no longer a standalone checkbox row (CORRECTED 2026-09-17, matching
  // TEMPLATE_DEV_PANEL.html's own 2026-09-16 change; this project's own
  // 2026-09-14 request had it as a standalone row above Add Group, which
  // is what's being superseded here). Still a registered control -- cfg/
  // store/Copy/Save/Reset all keep working with zero extra code, same
  // key, same commit() pipeline -- just detached from the visible DOM
  // entirely rather than relocated into a visible row.
  const textEditModeRow = groupsEl.querySelector('.dp-row[data-key="dp_textEditMode"]')
  if (textEditModeRow) textEditModeRow.remove()
  // Generic hook for a PROJECT's own group (e.g. main.js's "Pose"), same
  // "flat rows -> named subgroups, once, before a real saved order takes
  // over" shape as organizeDevPanelSubgroups() above but not hardcoded to
  // any one group name -- kept out of THIS function (which stays
  // Dev-Panel-specific) so a project supplies its own structure via
  // organizeGroupSubgroups() (below) instead of forking this file.
  if (opts.organizeSubgroups) opts.organizeSubgroups(groupsEl)
  initPanelDrag(panel, header)
  initResizeHandles(panel)

  // Delegated (not one listener per row -- there can be 100+) rename click
  // for settings labels; a group's own title is wired directly in
  // createGroupElement() instead, since collapse-toggle already lives there.
  // Capture phase so this wins before anything else attached to a label
  // (nothing currently is, but matches the template's own precaution).
  panel.addEventListener('click', (e) => {
    if (!textEditModeEnabled) return
    const label = e.target.closest('label')
    const row = label && label.parentElement
    if (!label || !row || !row.classList.contains('dp-row') || label.querySelector('textarea')) return
    const ctrl = findCtrl(row.dataset.key)
    if (!ctrl) return
    e.preventDefault()
    e.stopPropagation()
    openTextEditFor(label, ctrl.key, ctrl.label)
  }, true)

  function saveSettings() {
    if (panelBuilding) { // not while the groups are still being built (the saved file would lose what is not built yet)
      saveHeaderBtn.textContent = '\u23F3'; saveHeaderBtn.title = 'The panel is still being built - not saved'
      setTimeout(() => { saveHeaderBtn.textContent = '\u{1F4BE}'; saveHeaderBtn.title = 'Save' }, 1200)
      return Promise.resolve({ ok: false, error: 'the panel is still being built' })
    }
    // Undock/Dock (§12f-1-adjacent, ported from TEMPLATE_DEV_PANEL.html) --
    // an undocked group's own .dp-group is no longer a descendant of
    // `groupsEl` at all (it's living inside its own floating panel,
    // appended to document.body), so getPanelOrder(groupsEl) below would
    // silently drop it from what gets saved. Must run BEFORE that read.
    dockAllUndockedGroups()
    // Host hook that runs BEFORE the snapshot below is assembled, for host state that lives in a registered control but is only worked out at save time (main.js: custom click function open/closed groups).
    if (opts.onBeforeSave) { try { opts.onBeforeSave() } catch (err) { /* host hook must never block a save */ } }
    // Also flashes the HEADER save button (saveHeaderBtn) with a
    // checkmark/X + tooltip -- ported from TEMPLATE_DEV_PANEL.html's own
    // flashDevHeaderSyncStatus() (2026-09-19). The bottom Save button
    // already had feedback via its own text-swap; this just mirrors it
    // onto the header button too, since that's the one actually visible
    // without scrolling back down to the bottom row.
    const flash = (msg) => {
      const orig = saveBtn.textContent
      saveBtn.textContent = msg
      setTimeout(() => { saveBtn.textContent = orig }, 900)
      const success = msg === 'Saved!'
      const origIcon = '💾'
      saveHeaderBtn.textContent = success ? '✅' : '❌'
      saveHeaderBtn.title = msg
      setTimeout(() => { saveHeaderBtn.textContent = origIcon; saveHeaderBtn.title = 'Save' }, 900)
    }
    // CORRECTED 2026-10-01, direct bug report ("when i enable click
    // funcitons in mobile tab through cehckbox, i hit save, it doesnt
    // get saved"). devHotkeys was missing from this snapshot entirely --
    // added alongside the pre-existing devVisibility/devIndependence
    // (which WERE already here, but see remoteSaveSnapshot()'s own
    // matching correction for why they never actually reached the
    // remote file regardless).
    const snapshot = {
      values: Object.fromEntries(DEVICES.map((d) => [d, { ...store[d] }])),
      order: getPanelOrder(groupsEl),
      textOverrides: { ...textOverrides },
      devVisibility: { ...devVisibility },
      devIndependence: { mobile: { ...devIndependence.mobile }, landscape: { ...devIndependence.landscape } },
      devHotkeys: { ...devHotkeys }
    }
    // Folds in any host state OUTSIDE the dev panel's own registered
    // controls (devSaveCaptureExtra, above) so Save captures it too, not
    // just Undo/Redo -- see that variable's own comment.
    if (devSaveCaptureExtra) snapshot.extra = devSaveCaptureExtra()
    if (opts.onSave) { try { opts.onSave() } catch (err) { /* host hook must never block a save */ } }
    // CORRECTED 2026-10-04, direct request ("make sure the save button saves
    // the dev panel size and location"). With a remote endpoint configured
    // this function returned early, so the geometry write that used to sit
    // only in the localStorage branch below never ran: the panel's size and
    // position were never persisted by Save at all. Now written to this
    // browser's localStorage on both paths, and also carried in the snapshot
    // (per device class) so it reaches the git-tracked file too. Group
    // collapse states were already part of `order` (captureGroup()).
    const geomNow = getPanelGeometry(panel)
    try { localStorage.setItem(currentGeomKey(), JSON.stringify(geomNow)) } catch (err) { /* ignore */ }
    snapshot.panelGeometry = { [realDeviceClass()]: geomNow }
    rememberActiveState() // the live settings are written from the panel below, so the item in use is now the one they came from
    overwriteInUseSavedState() // the item in use in Saved Dev Settings follows every Save (no-op when none is in use)
    if (opts.remoteSave) {
      // returns the promise so a host that must not reload before the save lands (the hand model Use) can wait for it
      return remoteSaveSnapshot(opts.remoteSave, snapshot).then((result) => {
        flash(result.ok ? 'Saved!' : ('Save failed: ' + result.error))
        return result
      })
    }
    try {
      localStorage.setItem(settingsKey(), JSON.stringify(snapshot))
      localStorage.setItem(currentGeomKey(), JSON.stringify(getPanelGeometry(panel)))
      flash('Saved!')
    } catch (err) { flash('Save failed') /* localStorage unavailable -- dev-only convenience */ }
  }
  // Exposes this call's own saveSettings() closure to the module-level
  // saveCurrentSettings() export below, so a host app can trigger a real
  // persisted save programmatically (e.g. a "set this as the startup
  // default" action) without simulating a click on the actual Save
  // button -- the same kind of host hook syncValue()/refreshSelectOptions()
  // already are, just for "persist now" instead of "push a value."
  saveSettingsRef = saveSettings
  // CORRECTED 2026-10-17, direct report ("my hotkeys are not saving"). Save always wrote devHotkeys, but the LOAD
  // path (resetSettings(): the boot-time restore and the Reset button) never read it back -- only
  // applyFullPanelState() (Undo / Use / Set as Default) did. After a reload devHotkeys therefore stayed {} and the
  // very next Save committed {} over the saved hotkeys, so they looked unsaved. Runs after onRestore so rows built
  // by the host (custom click functions) already exist when the badges render.
  afterPanelBuiltHook = () => renderAllHotkeyBadges()
  function restoreSavedHotkeys(settings) {
    devHotkeys = settings && settings.devHotkeys ? { ...settings.devHotkeys } : {}
    renderAllHotkeyBadges()
  }
  function resetSettings() {
    if (opts.remoteSave) {
      fetchRemoteSettingsUntilSuccess(opts.remoteSave, async (settings) => {
        dpTime('applyOrder', () => applyOrder(groupsEl, settings.order))
        devVisibility = settings.devVisibility || {}
        devIndependence = settings.devIndependence || { mobile: {}, landscape: {} }
        lastRestoredValues = settings.values || null
        applyStoredValues(settings.values)
        textOverrides = settings.textOverrides || {}
        applyTextOverrides()
        // `opts.onRestore` -- called once real stored values have just
        // been written into `cfg` (BOTH here, the async boot-time path,
        // and the localStorage branch below), for a host that captured
        // its own ONE-TIME snapshot of `cfg` synchronously right after
        // `initDevPanel()` returns (a common pattern for e.g. a "default
        // pose to retransition back to" cache) -- that snapshot is
        // captured before this async remote fetch has any chance to
        // resolve, so it silently freezes on whatever `cfg` held at that
        // early moment (this control's own code-level `def`, not the
        // real restored value) unless the host re-derives it again here.
        // Confirmed as a real, 100%-reproducible bug in a host project
        // (HANDY DANDIES' own `poseDefaultValues`, silently stuck on
        // code defaults on every single page load, never the real
        // saved/remote default) -- this hook is the generic fix, not
        // specific to that one host's own field name.
        // Awaited (2026-10-04): the host restores its dynamic groups in frame-sized
        // slices so the loading-screen preview keeps animating.
        if (opts.onRestore) await dpTime('onRestore (host callback)', () => opts.onRestore())
        if (settings.extra !== undefined && devSaveApplyExtra) devSaveApplyExtra(settings.extra)
        restoreSavedHotkeys(settings)
        // Saved panel size/position for this device class (2026-10-04).
        const savedGeom = settings.panelGeometry && settings.panelGeometry[realDeviceClass()]
        if (savedGeom) {
          applyPanelGeometry(panel, savedGeom, true)
          try { localStorage.setItem(currentGeomKey(), JSON.stringify(savedGeom)) } catch (err) { /* ignore */ }
        }
      })
      let remoteGeom = null
      try { remoteGeom = JSON.parse(localStorage.getItem(currentGeomKey())) } catch (err) { remoteGeom = null }
      applyPanelGeometry(panel, remoteGeom, true)
      return
    }
    let saved = null
    try { saved = JSON.parse(localStorage.getItem(settingsKey())) } catch (err) { saved = null }
    if (saved) {
      dpTime('applyOrder', () => applyOrder(groupsEl, saved.order))
      devVisibility = saved.devVisibility || {}
      devIndependence = saved.devIndependence || { mobile: {}, landscape: {} }
      lastRestoredValues = saved.values || null
      applyStoredValues(saved.values)
      textOverrides = saved.textOverrides || {}
      applyTextOverrides()
      if (opts.onRestore) dpTime('onRestore (host callback)', () => opts.onRestore())
      if (saved.extra !== undefined && devSaveApplyExtra) devSaveApplyExtra(saved.extra)
      restoreSavedHotkeys(saved)
    } else {
      // A brand-new visitor with nothing saved yet still needs an initial
      // chrome paint for dynamicDevice rows (§12f-1) -- checkbox checked
      // state + which one is shown for the current tab + row hide/show
      // -- none of which buildRow() itself sets correctly at construction
      // time (unlike every OTHER control type, which reads its own
      // ctrl.def directly). Confirmed missing live via a from-scratch,
      // isolated-storage test harness (2026-09-17): "Show in Mobile/
      // Landscape" rendered unchecked instead of its documented true
      // default, and BOTH checkboxes showed simultaneously instead of
      // only the one relevant to the current tab -- applyStoredValues()
      // (which normally calls this) never runs at all when there's
      // nothing saved yet, so nothing else in this function did either.
      refreshRowDisplaysForEditingTab()
    }
    let geom = null
    try { geom = JSON.parse(localStorage.getItem(currentGeomKey())) } catch (err) { geom = null }
    applyPanelGeometry(panel, geom, true)
  }
  // Shared by Copy Settings (clipboard export) and Named Setting States
  // below ([JS-13b]-equivalent port) -- both need the exact same "entire
  // panel" snapshot shape (values for all 3 devices + group/row order +
  // text-rename overrides + per-device panel geometry, the last read from
  // localStorage for whichever 2 devices aren't the current real one,
  // since only one device can ever be "live" at a time).
  function captureFullPanelState() {
    // See saveSettings()'s own matching call/comment -- shared by Copy
    // Settings, Named Setting States, and Undo snapshots, all of which
    // read group order/structure from `groupsEl` the same way.
    dockAllUndockedGroups()
    const real = realDeviceClass()
    const panelGeometry = { [real]: getPanelGeometry(panel) }
    DEVICES.filter((d) => d !== real).forEach((d) => {
      try { panelGeometry[d] = JSON.parse(localStorage.getItem(geomKeyPrefix() + d)) } catch (err) { panelGeometry[d] = null }
    })
    return {
      values: Object.fromEntries(DEVICES.map((d) => [d, { ...store[d] }])),
      order: getPanelOrder(groupsEl),
      textOverrides: { ...textOverrides },
      devVisibility: { ...devVisibility },
      devIndependence: { mobile: { ...devIndependence.mobile }, landscape: { ...devIndependence.landscape } },
      panelGeometry,
      // Set Hotkey feature -- defaults to {} for a state saved before
      // this field existed.
      devHotkeys: { ...devHotkeys }
    }
  }
  // Applies a captureFullPanelState() snapshot live -- used by both "Use"
  // (a reversible try, see below) and "Set as Default" (which additionally
  // runs the result through saveSettings() right after). Writes the OTHER
  // 2 devices' geometry straight to their own localStorage geom keys (never
  // visually applied here, since only one device is ever live) so a later
  // switch to that device/a resize picks up this state's geometry for it
  // too, matching what Copy Settings' own multi-device capture already
  // assumes is possible.
  function applyFullPanelState(state, skipKeys = null) {
    if (!state) return
    dpTime('state: applyOrder', () => applyOrder(groupsEl, state.order))
    devVisibility = state.devVisibility || {}
    devIndependence = state.devIndependence || { mobile: {}, landscape: {} }
    applyStoredValues(state.values, skipKeys)
    textOverrides = { ...(state.textOverrides || {}) }
    dpTime('state: applyTextOverrides', applyTextOverrides)
    // Set Hotkey feature -- re-renders every control's own hotkey badge
    // from the just-restored map (Undo/Redo/Save/Reset/Load/Use/Set-as-
    // Default all flow through this one function).
    devHotkeys = state.devHotkeys ? { ...state.devHotkeys } : {}
    renderAllHotkeyBadges()
    if (state.panelGeometry) {
      const real = realDeviceClass()
      if (state.panelGeometry[real]) applyPanelGeometry(panel, state.panelGeometry[real])
      DEVICES.filter((d) => d !== real).forEach((d) => {
        if (!state.panelGeometry[d]) return
        try { localStorage.setItem(geomKeyPrefix() + d, JSON.stringify(state.panelGeometry[d])) } catch (err) { /* ignore */ }
      })
    }
  }
  function copySettings() {
    const text = JSON.stringify(captureFullPanelState(), null, 2)
    const flash = (msg) => { const orig = copyBtn.textContent; copyBtn.textContent = msg; setTimeout(() => { copyBtn.textContent = orig }, 900) }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => flash('Copied!')).catch(() => flash('Copy failed'))
    } else {
      flash('Copy failed')
    }
  }

  // Same snapshot Copy Settings puts on the clipboard (captureFullPanelState()), downloaded as a file instead.
  function exportDevPanelSettings() {
    const text = JSON.stringify(captureFullPanelState(), null, 2)
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'dev-panel-settings.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  copyBtn.addEventListener('click', copySettings)
  // clearDevPanelUndoStack() is a hoisted function declaration defined
  // further down this same function -- safe to reference here since
  // it's only ever actually called on a real click, well after
  // everything in this file is defined. saveBtn/saveHeaderBtn are now
  // the SAME element (2026-09-28 header reorg, see its own comment
  // above) -- a single listener, not one per alias, or a real click
  // would call saveSettings() twice.
  saveBtn.addEventListener('click', () => { saveSettings(); clearDevPanelUndoStack() })
  resetBtn.addEventListener('click', resetSettings)

  // ------------------------------------------------------------------
  // Named Setting States (Save/Use/Delete/Set as Default) -- CLAUDE.md
  // §12d's optional upgrade, ported from TEMPLATE_DEV_PANEL.html's own
  // [JS-13b] (itself modeled on HANDO's buildListPickerRow(), generalized
  // from one control's own saved presets to the WHOLE panel's state).
  // Reuses captureFullPanelState()/applyFullPanelState() above -- the
  // exact same snapshot Copy/Save/Reset already use -- so a saved state
  // round-trips through the identical values/order/textOverrides/geometry
  // shape. "Use" applies a state live without touching what Save/Reset
  // would restore (a reversible "try it"); "Set as Default" applies it
  // AND runs it through saveSettings(), so it becomes what Reset/a fresh
  // load restores. A plain <select>, not a custom scrollable list widget
  // (matching the template's own simpler choice here over HANDO's richer
  // per-control picker -- no Rename requested for this whole-panel case).
  // Sits directly under the Copy/Save/Reset row by default (first group
  // in groupsEl, above "Dev Panel") -- but IS a genuine member of
  // groupsEl, built via the same createGroupElement() every other group
  // uses, specifically so it gets a real drag-handle and participates in
  // setupReorder()/getPanelOrder()/applyOrder() like any other group, per
  // direct request ("Save Dev Settings should also be movable"). Its own
  // select+button row isn't a registered dev-panel control (no data-key),
  // so captureGroup() only ever captures/restores the GROUP's own
  // position -- the select/buttons stay exactly where they already are in
  // the DOM, never touched by applyOrder()'s row-placement logic.
  const savedStatesGroup = createGroupElement('Saved Dev Settings')
  savedStatesGroup.dataset.alwaysVisible = '1' // shown on the Desktop, Mobile and Landscape tabs alike (see refreshEmptyGroupVisibility())
  const savedStatesBody = savedStatesGroup.querySelector(':scope > .dp-group-body')
  // An item selector (2026-10-15, direct request) instead of a dropdown: one row per saved state, click to select, the default one carries a star badge.
  const savedStatesStatus = el('div', 'dp-ss-status') // always says which item is the default (or that none is), and which one is in use
  const savedStatesList = el('div', 'dp-ss-list')
  let selectedStateName = ''
  let selectedStateNames = new Set() // every selected item (Shift-click a range / Ctrl-click to add); selectedStateName stays the one Use / Overwrite / Rename act on
  let activeStateName = '' // the item the panel currently shows (last Used / Set Default / Save New / Overwrite, or the default after the main Save); session-only: after a refresh the panel loads the live settings, which are the default item as of the last Save
  const savedStatesBtnRow = el('div', 'dp-actions')
  savedStatesBtnRow.style.flexWrap = 'wrap'
  const saveStateBtn = el('button', null, { type: 'button', textContent: 'Save New', title: 'Save the current panel as a NEW named item (asks for a name). The main Save button overwrites the item that is in use instead.' })
  const overwriteStateBtn = el('button', null, { type: 'button', textContent: 'Overwrite', title: 'Replace the selected item with the current panel' })
  const useStateBtn = el('button', null, { type: 'button', textContent: 'Use' })
  const renameStateBtn = el('button', null, { type: 'button', textContent: 'Rename', title: 'Rename the selected item' })
  const deleteStateBtn = el('button', null, { type: 'button', textContent: 'Delete', title: 'Delete the selected item. Shift-click a range or Ctrl-click to select several first and delete them all.' })
  const setDefaultStateBtn = el('button', null, { type: 'button', textContent: 'Set Default' })
  const exportStateBtn = el('button', null, { type: 'button', textContent: 'Export' })
  const importStateBtn = el('button', null, { type: 'button', textContent: 'Import', title: 'Load a .json file from Export (e.g. from an online build, to test offline)' })
  savedStatesBtnRow.append(saveStateBtn, overwriteStateBtn, useStateBtn, renameStateBtn, deleteStateBtn, setDefaultStateBtn, exportStateBtn, importStateBtn)
  // Import -- the mirror of Export above, direct request (2026-10-30): so
  // settings exported from an ONLINE build can be loaded into an OFFLINE
  // one with no shared/remote store needed. Validates before applying
  // (per direct request, "Add an error message if settings are missing
  // or there are unrecognized settings or whatever") -- applyStoredValues()
  // already silently ignores any key not found on a real control
  // (devGroups.forEach... only ever reads ctrl.key, never flags a value
  // in the file with no matching control), which is correct tolerance
  // for ordinary cross-version drift but leaves the user with no way to
  // tell anything was skipped. This project's own captureFullPanelState()/
  // applyFullPanelState() use a different shape than the canonical
  // TEMPLATE_DEV_PANEL.html's (per-device `values` object, not a flat
  // `controls` map keyed 1:1 to DOM ids) -- adapted accordingly, not a
  // verbatim copy.
  const importStatusEl = el('div', 'dp-ss-status-line')
  const importFileInput = el('input', null, { type: 'file', accept: '.json,application/json' })
  importFileInput.style.display = 'none'
  importFileInput.addEventListener('change', () => {
    const file = importFileInput.files && importFileInput.files[0]
    importFileInput.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      let state
      try {
        state = JSON.parse(reader.result)
      } catch (err) {
        importStatusEl.textContent = `Import failed: not valid JSON (${err.message}).`
        importStatusEl.style.color = '#ff6b6b'
        return
      }
      if (!state || typeof state !== 'object' || Array.isArray(state)) {
        importStatusEl.textContent = 'Import failed: file is not a dev panel settings export.'
        importStatusEl.style.color = '#ff6b6b'
        return
      }
      const KNOWN_TOP_LEVEL_KEYS = ['values', 'order', 'textOverrides', 'devVisibility', 'devIndependence', 'panelGeometry', 'devHotkeys']
      if (!KNOWN_TOP_LEVEL_KEYS.some((k) => k in state)) {
        importStatusEl.textContent = 'Import failed: file does not look like a dev panel settings export (no recognized fields).'
        importStatusEl.style.color = '#ff6b6b'
        return
      }
      const knownKeys = new Set()
      devGroups.forEach((group) => group.controls.forEach((ctrl) => knownKeys.add(ctrl.key)))
      const importedKeys = new Set()
      DEVICES.forEach((d) => { if (state.values && state.values[d]) Object.keys(state.values[d]).forEach((k) => importedKeys.add(k)) })
      const unrecognized = [...importedKeys].filter((k) => !knownKeys.has(k))
      const missing = [...knownKeys].filter((k) => !importedKeys.has(k))
      await applyStateExtra(state)
      applyFullPanelState(state)
      activeStateName = ''
      renderSavedStatesList()
      const parts = ['Imported.']
      if (unrecognized.length) parts.push(`${unrecognized.length} unrecognized setting${unrecognized.length === 1 ? '' : 's'} ignored (${unrecognized.slice(0, 5).join(', ')}${unrecognized.length > 5 ? ', ...' : ''}).`)
      if (missing.length) parts.push(`${missing.length} current setting${missing.length === 1 ? '' : 's'} not found in the file, left unchanged.`)
      importStatusEl.textContent = parts.join(' ')
      importStatusEl.style.color = (unrecognized.length || missing.length) ? '#e0b84a' : ''
    }
    reader.onerror = () => {
      importStatusEl.textContent = 'Import failed: could not read the file.'
      importStatusEl.style.color = '#ff6b6b'
    }
    reader.readAsText(file)
  })
  importStateBtn.addEventListener('click', () => importFileInput.click())
  savedStatesBody.append(savedStatesStatus, savedStatesList, savedStatesBtnRow, importFileInput, importStatusEl)
  groupsEl.insertBefore(savedStatesGroup, groupsEl.firstChild)

  function getSavedStates() {
    try {
      const raw = localStorage.getItem(savedStatesKey())
      return raw ? JSON.parse(raw) : {}
    } catch (err) { return {} }
  }
  // Returns null on success, or a short reason. It used to swallow every error, so a full browser storage made "Save" silently do nothing (2026-10-15, direct report: "Saved Dev Settings still not saving new instances. I click save, I give it a name and it doesn't show up in the drop down"). One state is the whole panel
  // (about 1.5 million characters with the real settings) and a browser keeps only about 5 million characters per site, so roughly the 4th save failed.
  function setSavedStates(states) {
    try { localStorage.setItem(savedStatesKey(), JSON.stringify(states)); return null } catch (err) { return (err && err.name) || 'storage error' }
  }
  // ---- Where the saved items live (2026-10-15, direct request: "make saved Dev settings the same across desktop and mobile") ----
  // They used to live only in this browser's localStorage, so a phone started with an empty list. When the shared store answers (/api/saved-states, one file per item in the repo, written like the live settings)
  // every device lists the same items and the same default; without a backend (local dev server, offline) the list falls back to this browser's own storage. The item in use stays per device.
  const ssEndpoint = (opts.remoteSave && opts.remoteSave.endpoint) ? opts.remoteSave.endpoint.replace(/save-settings/, 'saved-states') : ''
  let ssRemoteNames = null // string[] once the shared store answered, else null (this browser's storage is used)
  let ssRemoteDefault = ''
  let ssNote = '' // why the shared store is not in use, or what was moved into it
  const ssBodies = new Map() // name -> stored item, a cache of what was fetched or written
  async function ssCall(method, query, body) {
    const init = { method, cache: 'no-store', headers: {} }
    if (method === 'POST') { init.headers['Content-Type'] = 'application/json'; init.headers['X-Dev-Panel-Secret'] = opts.remoteSave.secret; init.body = JSON.stringify(body) }
    const resp = await fetch(ssEndpoint + (query || ''), init)
    const json = await resp.json().catch(() => ({}))
    if (!resp.ok || json.ok !== true) throw new Error(json.error || ('HTTP ' + resp.status))
    return json
  }
  function ssNames() { return ssRemoteNames ? ssRemoteNames.slice() : Object.keys(getSavedStates()) }
  function ssDefaultName() { return ssRemoteNames ? ssRemoteDefault : getDefaultStateName() }
  async function ssGet(name) {
    if (!ssRemoteNames) return getSavedStates()[name]
    if (!ssBodies.has(name)) { const j = await ssCall('GET', '?name=' + encodeURIComponent(name)); ssBodies.set(name, j.state) }
    return ssBodies.get(name)
  }
  // Returns null on success, or a short reason.
  async function ssPut(name, entry) {
    if (ssRemoteNames) {
      try { await ssCall('POST', '', { name, state: entry }) } catch (err) { return (err && err.message) || 'failed' }
      ssBodies.set(name, entry)
      if (!ssRemoteNames.includes(name)) { ssRemoteNames.push(name); ssRemoteNames.sort() }
      return null
    }
    const states = getSavedStates()
    states[name] = entry
    return setSavedStates(states)
  }
  async function ssDelete(name) {
    if (ssRemoteNames) {
      try { await ssCall('POST', '', { delete: name }) } catch (err) { return (err && err.message) || 'failed' }
      ssBodies.delete(name)
      ssRemoteNames = ssRemoteNames.filter((n) => n !== name)
      if (ssRemoteDefault === name) ssRemoteDefault = ''
      return null
    }
    const states = getSavedStates()
    delete states[name]
    const failed = setSavedStates(states)
    if (name === getDefaultStateName()) setDefaultStateName('')
    return failed
  }
  async function ssSetDefault(name) {
    if (ssRemoteNames) {
      try { await ssCall('POST', '', { default: name }) } catch (err) { return (err && err.message) || 'failed' }
      ssRemoteDefault = name
      return null
    }
    setDefaultStateName(name)
    return null
  }
  // A saved state is stored gzip-compressed (base64) as { gz }, about a tenth of its size; older plain states are still read as they are and are compressed the next time anything is saved.
  async function gzipToB64(str) {
    const cs = new CompressionStream('gzip')
    const w = cs.writable.getWriter(); w.write(new TextEncoder().encode(str)); w.close()
    const buf = new Uint8Array(await new Response(cs.readable).arrayBuffer())
    let bin = ''
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    return btoa(bin)
  }
  async function gunzipFromB64(b64) {
    const bin = atob(b64)
    const buf = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
    const ds = new DecompressionStream('gzip')
    const w = ds.writable.getWriter(); w.write(buf); w.close()
    return new Response(ds.readable).text()
  }
  async function packState(state) {
    if (typeof CompressionStream === 'undefined') return state
    try { return { gz: await gzipToB64(JSON.stringify(state)) } } catch (err) { return state }
  }
  async function unpackState(entry) {
    if (entry && typeof entry.gz === 'string') return JSON.parse(await gunzipFromB64(entry.gz))
    return entry
  }
  // Which saved state is "the default" (marked with a star, overwritten by the main Save button) is remembered per browser, next to the saved states themselves.
  // Which saved item the LIVE settings were last saved from: after a refresh the panel shows the live settings, so that is the item "in use" again (not the default one, which may be a different item).
  function activeStateKey() { return `${storageKeyPrefix}.devActiveState` }
  function rememberActiveState() { try { if (activeStateName) localStorage.setItem(activeStateKey(), activeStateName); else localStorage.removeItem(activeStateKey()) } catch (err) { /* ignore */ } }
  function defaultStateKey() { return `${storageKeyPrefix}.devDefaultState` }
  function withExtra(snap) { if (devUndoCaptureExtra) snap.extra = devUndoCaptureExtra(); return snap }
  // Puts back the host's own structure (main.js: the custom click function groups that existed when the item was saved) BEFORE the values are applied, exactly as Undo does; an item saved before this existed has no extra and is applied as before.
  async function applyStateExtra(state) {
    if (state && state.extra !== undefined && devUndoApplyExtra) { const r = devUndoApplyExtra(state.extra); if (r && typeof r.then === 'function') await r }
  }
  function getDefaultStateName() { try { return localStorage.getItem(defaultStateKey()) || '' } catch (err) { return '' } }
  function setDefaultStateName(name) { try { if (name) localStorage.setItem(defaultStateKey(), name); else localStorage.removeItem(defaultStateKey()) } catch (err) { /* ignore */ } }
  function flashStateBtn(btn, msg) { const orig = btn.textContent; btn.textContent = msg; setTimeout(() => { btn.textContent = orig }, 900) }
  function renderSavedStatesList() {
    const names = ssNames()
    let def = ssDefaultName()
    if (def && !names.includes(def)) { def = ''; if (!ssRemoteNames) setDefaultStateName('') } // the default item was deleted
    if (!names.includes(selectedStateName)) selectedStateName = ''
    selectedStateNames = new Set([...selectedStateNames].filter((n) => names.includes(n)))
    if (selectedStateName) selectedStateNames.add(selectedStateName)
    if (!names.includes(activeStateName)) activeStateName = ''
    // The status lines (2026-10-15, direct report: "i still dont see which dev setting save is the default"): nothing is marked until a default has been chosen, which looked like the marker missing.
    savedStatesStatus.innerHTML = ''
    const defLine = el('div', 'dp-ss-status-line')
    if (def) { defLine.appendChild(document.createTextNode('\u2605 Default: ')); defLine.appendChild(el('b', null, { textContent: def })); defLine.appendChild(document.createTextNode(' \u2014 what Set Default put in the live settings')) }
    else { defLine.textContent = 'No default set. Select an item and press Set Default.'; defLine.classList.add('dp-ss-status-none') }
    savedStatesStatus.appendChild(defLine)
    // The main Save button overwrites the item IN USE (the last one Used / Set Default / Saved New / Overwritten), not the default one (2026-10-15, direct request).
    const useLine = el('div', 'dp-ss-status-line')
    if (activeStateName) { useLine.appendChild(document.createTextNode('\u25CF In use: ')); useLine.appendChild(el('b', null, { textContent: activeStateName })); useLine.appendChild(document.createTextNode(' \u2014 the main Save button overwrites it')) }
    else { useLine.textContent = 'Nothing in use \u2014 the main Save only writes the live settings.'; useLine.classList.add('dp-ss-status-none') }
    savedStatesStatus.appendChild(useLine)
    // Where the items live: shared (same on every device) or this browser only.
    if (ssEndpoint) {
      const storeLine = el('div', 'dp-ss-status-line' + (ssRemoteNames ? '' : ' dp-ss-status-none'))
      storeLine.textContent = ssRemoteNames ? 'Shared: the same saved settings on every device.' : (ssNote || 'Checking the shared store...')
      savedStatesStatus.appendChild(storeLine)
      if (ssRemoteNames && ssNote) savedStatesStatus.appendChild(el('div', 'dp-ss-status-line', { textContent: ssNote }))
    }
    savedStatesList.innerHTML = ''
    if (!names.length) savedStatesList.appendChild(el('div', 'dp-ss-empty', { textContent: 'No saved settings yet' }))
    names.forEach((name) => {
      const row = el('div', 'dp-ss-row' + (name === selectedStateName || selectedStateNames.has(name) ? ' selected' : ''))
      row.appendChild(el('span', 'dp-ss-name', { textContent: name, title: name }))
      if (name === activeStateName) row.appendChild(el('span', 'dp-ss-badge dp-ss-badge-use', { textContent: '\u25CF In use', title: 'The settings the panel currently shows' }))
      if (name === def) row.appendChild(el('span', 'dp-ss-badge', { textContent: '\u2605 Default', title: 'Set Default put this item in the live settings' }))
      row.addEventListener('click', (e) => {
        if (e.shiftKey && selectedStateName) {
          const a = names.indexOf(selectedStateName), b = names.indexOf(name)
          selectedStateNames = new Set(names.slice(Math.min(a, b), Math.max(a, b) + 1)) // the clicked-first item stays the anchor
        } else if (e.ctrlKey || e.metaKey) {
          if (selectedStateNames.has(name) && name !== selectedStateName) selectedStateNames.delete(name)
          else { selectedStateNames.add(name); selectedStateName = name }
        } else { selectedStateName = name; selectedStateNames = new Set([name]) }
        renderSavedStatesList()
      })
      savedStatesList.appendChild(row)
    })
  }
  // The main Save button also overwrites the item IN USE with the current panel (2026-10-15, direct request: "even if default is A, but I click Use in B, when I next click Save, it will overwrite B instead of A"). Nothing in use = nothing to overwrite. Never blocks the real save.
  async function overwriteInUseSavedState() {
    try {
      const name = activeStateName
      if (!name) return
      if (!ssNames().includes(name)) { activeStateName = ''; renderSavedStatesList(); return }
      const failed = await ssPut(name, await packState(withExtra(captureFullPanelState())))
      renderSavedStatesList()
      if (failed) console.warn(`Saved settings "${name}" not updated: ${failed}`)
    } catch (err) { console.warn('Saved settings in use not updated', err) }
  }
  async function saveNamedState() {
    const name = window.prompt('Save current settings as:')
    if (!name) return
    if (ssNames().includes(name) && !window.confirm(`"${name}" already exists. Overwrite it?`)) return
    const snapshot = captureFullPanelState()
    if (devUndoCaptureExtra) snapshot.extra = devUndoCaptureExtra() // which custom click functions exist, so Use can rebuild them
    if (!ssRemoteNames) {
      // This browser's own storage: compress older plain items first, so a full storage frees up before the write is tried.
      const states = getSavedStates()
      for (const k of Object.keys(states)) if (states[k] && typeof states[k].gz !== 'string') states[k] = await packState(states[k])
      setSavedStates(states)
    }
    const failed = await ssPut(name, await packState(snapshot))
    if (failed) {
      window.alert(ssRemoteNames ? `Could not save "${name}" to the shared store: ${failed}` : `Could not save "${name}": this browser's storage for the page is full (${failed}). Delete some saved settings with Delete and try again.`)
      return
    }
    selectedStateName = name
    activeStateName = name
    renderSavedStatesList()
  }
  async function overwriteNamedState() {
    const name = selectedStateName
    if (!name) { flashStateBtn(overwriteStateBtn, 'Select one'); return }
    if (!window.confirm(`Replace "${name}" with the current settings?`)) return
    const failed = await ssPut(name, await packState(withExtra(captureFullPanelState())))
    if (failed) { window.alert(`Could not save "${name}": ${failed}`); return }
    activeStateName = name
    renderSavedStatesList()
  }
  async function useNamedState() {
    const name = selectedStateName
    if (!name) { flashStateBtn(useStateBtn, 'Select one'); return }
    let state
    const tU = performance.now()
    try { state = await unpackState(await ssGet(name)) } catch (err) { window.alert(`Could not read "${name}" (${(err && err.message) || err}).`); return }
    dpMark('Use: load + unpack', tU)
    if (state) { const tE = performance.now(); await applyStateExtra(state); dpMark('Use: applyStateExtra (rebuild functions)', tE); const tA = performance.now(); applyFullPanelState(state); dpMark('Use: applyFullPanelState', tA); activeStateName = name; if (hostOnSavedStateApplied) { try { hostOnSavedStateApplied(state) } catch (err) { console.warn('onSavedStateApplied failed', err) } }; const tR = performance.now(); renderSavedStatesList(); dpMark('Use: render list', tR) }
  }
  async function deleteNamedState() {
    const all = ssNames()
    const picked = (selectedStateNames.size ? [...selectedStateNames] : (selectedStateName ? [selectedStateName] : [])).filter((n) => all.includes(n))
    if (!picked.length) { flashStateBtn(deleteStateBtn, 'Select one'); return }
    const shared = ssRemoteNames ? ' They are removed for every device.' : ''
    const msg = picked.length === 1
      ? `Delete "${picked[0]}"?${picked[0] === ssDefaultName() ? ' It is the default item.' : ''}${ssRemoteNames ? ' It is removed for every device.' : ''}`
      : `Delete ${picked.length} saved settings (${picked.join(', ')})?${picked.includes(ssDefaultName()) ? ' One of them is the default item.' : ''}${shared}`
    if (!window.confirm(msg)) return
    const failures = []
    for (const name of picked) {
      const failed = await ssDelete(name)
      if (failed) failures.push(`"${name}": ${failed}`)
      else if (activeStateName === name) activeStateName = ''
    }
    if (failures.length) window.alert(`Could not delete ${failures.join('; ')}`)
    selectedStateName = ''
    selectedStateNames = new Set()
    rememberActiveState()
    renderSavedStatesList()
  }
  // Rename (2026-10-15, direct request: "for Saved Dev Settings, allow me to rename"): the item is stored under its new name first and the old one removed after, so a failure part way never loses it; the default
  // marker, the item in use and the selection follow the new name.
  async function renameNamedState() {
    const old = selectedStateName
    if (!old) { flashStateBtn(renameStateBtn, 'Select one'); return }
    const nn = (window.prompt('Rename to:', old) || '').trim()
    if (!nn || nn === old) return
    if (ssNames().includes(nn)) { window.alert(`"${nn}" already exists. Pick another name.`); return }
    let entry
    try { entry = await ssGet(old) } catch (err) { window.alert(`Could not read "${old}" (${(err && err.message) || err}).`); return }
    if (!entry) return
    const wasDefault = ssDefaultName() === old
    const putFailed = await ssPut(nn, entry)
    if (putFailed) { window.alert(`Could not rename "${old}": ${putFailed}`); return }
    if (wasDefault) { const f = await ssSetDefault(nn); if (f) window.alert(`The default marker could not be moved to "${nn}": ${f}`) }
    const delFailed = await ssDelete(old)
    if (delFailed) window.alert(`"${nn}" was created but the old item "${old}" could not be removed: ${delFailed}`)
    if (activeStateName === old) { activeStateName = nn; rememberActiveState() }
    selectedStateName = nn
    selectedStateNames = new Set([nn])
    renderSavedStatesList()
  }
  async function setNamedStateAsDefault() {
    const name = selectedStateName
    if (!name) { flashStateBtn(setDefaultStateBtn, 'Select one'); return }
    let state
    try { state = await unpackState(await ssGet(name)) } catch (err) { window.alert(`Could not read "${name}" (${(err && err.message) || err}).`); return }
    if (!state) return
    activeStateName = name
    const failed = await ssSetDefault(name) // marked before the save below, which then refreshes this item from the panel (the same state)
    if (failed) window.alert(`The default could not be saved to the shared store: ${failed}`)
    renderSavedStatesList()
    await applyStateExtra(state)
    applyFullPanelState(state)
    if (hostOnSavedStateApplied) { try { hostOnSavedStateApplied(state) } catch (err) { console.warn('onSavedStateApplied failed', err) } }
    saveSettings()
  }
  saveStateBtn.addEventListener('click', saveNamedState)
  overwriteStateBtn.addEventListener('click', overwriteNamedState)
  useStateBtn.addEventListener('click', useNamedState)
  renameStateBtn.addEventListener('click', renameNamedState)
  deleteStateBtn.addEventListener('click', deleteNamedState)
  setDefaultStateBtn.addEventListener('click', setNamedStateAsDefault)
  exportStateBtn.addEventListener('click', exportDevPanelSettings)
  try { activeStateName = localStorage.getItem(activeStateKey()) || '' } catch (err) { activeStateName = '' }
  if (!getSavedStates()[activeStateName]) activeStateName = getDefaultStateName()
  renderSavedStatesList()
  // Switch to the shared store when it answers, and move what this browser already holds into it ONCE (the local copies stay as a backup but are no longer listed; a flag stops a deleted item coming back).
  async function initSharedSavedStates() {
    if (!ssEndpoint) return
    try {
      const j = await ssCall('GET', '')
      ssRemoteNames = (Array.isArray(j.names) ? j.names : []).slice().sort()
      ssRemoteDefault = j.default || ''
    } catch (err) {
      ssNote = `Shared storage unavailable (${(err && err.message) || err}) - items are kept in this browser only.`
      renderSavedStatesList()
      return
    }
    const migratedKey = `${storageKeyPrefix}.devSavedStatesMigrated`
    let alreadyMigrated = false
    try { alreadyMigrated = localStorage.getItem(migratedKey) === '1' } catch (err) { /* ignore */ }
    if (!alreadyMigrated) {
      const local = getSavedStates()
      const missing = Object.keys(local).filter((n) => !ssRemoteNames.includes(n))
      let uploaded = 0, stopped = false
      for (const n of missing) {
        const why = await ssPut(n, local[n] && typeof local[n].gz === 'string' ? local[n] : await packState(local[n]))
        if (why) { ssNote = `Could not upload "${n}" to the shared store: ${why}`; stopped = true; break }
        uploaded++
      }
      const ld = getDefaultStateName()
      if (!ssRemoteDefault && ld && ssRemoteNames.includes(ld)) await ssSetDefault(ld)
      if (uploaded) ssNote = `Uploaded ${uploaded} saved setting${uploaded === 1 ? '' : 's'} from this browser so every device shows them.`
      if (!stopped) { try { localStorage.setItem(migratedKey, '1') } catch (err) { /* ignore */ } }
    }
    if (!ssRemoteNames.includes(activeStateName)) activeStateName = ssRemoteNames.includes(ssRemoteDefault) ? ssRemoteDefault : ''
    renderSavedStatesList()
  }
  initSharedSavedStates()
  // `.dp-collapsed`'s own CSS only hides `.dp-body`/`.dp-resize` -- it
  // can't also shrink the PANEL's own box, for 2 separate reasons that
  // BOTH had to be fixed: `panel.style.height` is set as an explicit
  // inline px value (for resize-drag persistence, see geom restore below)
  // which always wins over a stylesheet rule, AND `.dp-panel`'s own
  // `min-height: 140px` (its floor for normal resizing) applies
  // unconditionally too, so even overriding `height` alone left the box
  // floored at 140px instead of shrinking to the header. Left unfixed,
  // collapsing hid the settings but left the panel's own box at its full
  // (or 140px-floored) pre-collapse height -- a real, reported bug ("the
  // settings disappear but the full panel is still there"). Fixed by
  // explicitly swapping BOTH `height` and `minHeight` to the header's own
  // natural height on collapse, and restoring both real (resize-drag-set)
  // values on expand.
  let heightBeforeCollapse = null
  let minHeightBeforeCollapse = null
  // Collapse / expand in one place (2026-10-21): the button and the geometry restore (applyPanelGeometry, via panel._setCollapsed) both use it. The expanded height is remembered in panel.dataset.expandedHeight so a Save while
  // collapsed stores the real panel size, not the header-high box.
  function setPanelCollapsed(collapse) {
    if (collapse === panel.classList.contains('dp-collapsed')) return
    panel.classList.toggle('dp-collapsed', collapse)
    collapseBtn.textContent = collapse ? '+' : '–'
    if (collapse) {
      heightBeforeCollapse = panel.style.height
      minHeightBeforeCollapse = panel.style.minHeight
      panel.dataset.expandedHeight = String(panel.getBoundingClientRect().height) // measured before the box shrinks
      const hh = header.offsetHeight || 44
      panel.style.height = hh + 'px'
      panel.style.minHeight = hh + 'px'
    } else {
      panel.style.height = heightBeforeCollapse
      panel.style.minHeight = minHeightBeforeCollapse
      heightBeforeCollapse = null
      minHeightBeforeCollapse = null
      delete panel.dataset.expandedHeight
    }
  }
  panel._setCollapsed = setPanelCollapsed
  collapseBtn.addEventListener('click', () => setPanelCollapsed(!panel.classList.contains('dp-collapsed')))
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    // 2026-10-20 (direct report: pressing the hotkey for Run Starting State froze the app for a couple of seconds). The hotkey was "rs": its first key, R, is also this panel's Reset shortcut, so every press ran
    // resetSettings() (re-fetches and re-applies every setting) before the S arrived. A letter that is part of an assigned hotkey (alone, in a sequence, or as a modifier combo) now belongs to that hotkey and does
    // not also fire D (hide) / R (reset).
    if (e.key === 'd' || e.key === 'D' || e.key === 'r' || e.key === 'R') {
      const k = e.key.toLowerCase()
      const mod = (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.shiftKey ? 'shift+' : '') + (e.altKey ? 'alt+' : '')
      const owned = mod ? !!devHotkeys[mod + k] : Object.keys(devHotkeys).some((s) => !s.includes('+') && s.includes(k))
      if (owned) return
    }
    if (e.key === 'd' || e.key === 'D') panel.classList.toggle('hidden')
    else if (e.key === 'r' || e.key === 'R') resetSettings()
  })

  // Shift+click (or a right-click-armed plain click) selects one or more
  // top-level groups/settings; the header's Add Group button then folds
  // the selection into the group it creates instead of leaving it empty
  // -- ported from TEMPLATE_DEV_PANEL.html's own 2026-09-16 addition
  // (setupDevGroupSelection()/addDevGroup()/setupDevHeaderIconButtons()).
  // Deliberately excludes anything inside a list-picker control
  // (.dp-list-picker-row-container) -- that control already has its OWN
  // shift-click multi-select (buildListPickerRow(), added 2026-09-15 for
  // the Tween/Pose selector) with different semantics (it range-selects
  // list ITEMS for that one control's own "+Group", not top-level dev-
  // panel groups/settings); without this exclusion, this new capturing
  // listener would stopPropagation() before the picker's own bubble-
  // phase click handler ever ran, silently breaking that pre-existing
  // feature.
  const devPanelSelectedItems = new Set()
  let devGroupSelectionArmed = false
  function toggleDevSelection(target) {
    if (devPanelSelectedItems.has(target)) {
      devPanelSelectedItems.delete(target)
      target.classList.remove('dp-selected')
    } else {
      devPanelSelectedItems.add(target)
      target.classList.add('dp-selected')
    }
  }
  function clearDevSelection() {
    devPanelSelectedItems.forEach((t) => t.classList.remove('dp-selected'))
    devPanelSelectedItems.clear()
  }
  function disarmDevGroupSelection() {
    devGroupSelectionArmed = false
    addGroupBtn.classList.remove('armed')
  }
  panel.addEventListener('click', (e) => {
    if (!e.shiftKey && !devGroupSelectionArmed) return
    if (e.target.closest('.dp-list-picker-row-container')) return
    // Same exclusion reasoning as the line above, for the slider multi-
    // select feature's own Shift+click (CLAUDE.md §12x) -- without this,
    // this capture-phase listener would hijack it before that feature's
    // own listener ever saw it.
    if (e.target.closest('.dp-num-primary')) return
    const headerEl = e.target.closest('.dp-group-header')
    const target = headerEl ? headerEl.closest('.dp-group') : e.target.closest('.dp-row')
    if (!target) return
    e.preventDefault()
    e.stopPropagation()
    toggleDevSelection(target)
  }, true)
  // Per the template's own explicit clear condition -- only a click
  // OUTSIDE the panel clears the selection; normal clicks/drags inside
  // the panel (adjusting a slider, collapsing a group, switching tabs)
  // leave it alone. Also disarms right-click select-mode, same reasoning.
  document.addEventListener('click', (e) => {
    if (panel.contains(e.target)) return
    if (devPanelSelectedItems.size) clearDevSelection()
    if (devGroupSelectionArmed) disarmDevGroupSelection()
  }, true)
  setupDpSliderMultiSelect()

  textEditBtn.addEventListener('click', () => {
    commit(findCtrl('dp_textEditMode'), !textEditModeEnabled)
    textEditBtn.classList.toggle('active', textEditModeEnabled)
  })
  // Trigger (2) for lastInteractedDevGroup (see its own declaration
  // comment) -- ported from TEMPLATE_DEV_PANEL.html's own 2026-10-25
  // setupDevGroupInteractionTracking(). One delegated listener covers
  // every control type uniformly (slider drag, checkbox/select change,
  // text edit, list-picker/multi-select hidden-input update), including
  // ones a host's own render*Controls() adds later -- no per-control-type
  // wiring needed. Walks to the NEAREST enclosing `.dp-group-body` (the
  // deepest group actually containing the changed control), matching
  // "within" in the template's own request wording. A control that
  // doesn't live inside any group (a top-level row, directly under
  // `groupsEl`) has no enclosing `.dp-group-body` and is correctly a
  // no-op here.
  ;['input', 'change'].forEach((evtName) => {
    panel.addEventListener(evtName, (e) => {
      const body = e.target.closest('.dp-group-body')
      if (!body) return
      recordDevGroupInteraction(body.parentElement)
    }, true)
  })
  // A plain left click: if armed (a right-click already started a
  // selection), this still just creates the group and folds the
  // selection in -- addCustomGroup() always does that when a selection
  // exists, regardless of how it got armed. If NOT armed, unchanged
  // original behavior (create an empty group immediately).
  addGroupBtn.addEventListener('click', () => {
    // Placement, CORRECTED 2026-10-25 -- ported from
    // TEMPLATE_DEV_PANEL.html's own 2026-10-25 addDevGroup() rework,
    // which REPLACED (not extended) the 2026-09-20 "deepest common
    // ancestor" logic this handler used to call
    // (findDevSelectionCommonAncestorGroup(), now removed -- see
    // addCustomGroup()'s own comment above). Direct request (the
    // template's own): "place the group in the same nesting and order
    // location as the first item [selected] ... place the group at the
    // top of the group/subgroup I most recently interacted within" [no
    // selection].
    //
    // WITH a selection: insert the new (still-empty) group directly in
    // front of the FIRST selected item (devPanelSelectedItems is a Set,
    // so insertion order = selection order -- "first" means
    // first-clicked, not necessarily topmost on screen), in that item's
    // OWN current parent. Simpler than, and replaces, the old "deepest
    // common ancestor of every selected item" computation -- the first
    // item's own parent already IS the correct nesting level by
    // construction, no separate common-ancestor search needed. A later
    // selected item from a DIFFERENT subgroup still gets moved into the
    // new group same as before (the devPanelSelectedItems.forEach(...)
    // below) -- only WHERE the group itself lands changed, not whether
    // cross-subgroup items get folded in.
    //
    // WITHOUT a selection: use lastInteractedDevGroup (see its own
    // declaration/recordDevGroupInteraction() comment) if it's still a
    // real, attached group -- top of ITS content. Falls back to this
    // project's existing bottom-of-list placement (addCustomGroup()'s
    // own groupsEl.appendChild(g), a pre-existing divergence from the
    // template's own top-of-list convention -- left untouched by this
    // port, same as the 2026-09-20 port before it) when nothing has
    // been interacted with yet this session, or the tracked group was
    // since deleted.
    const selected = Array.from(devPanelSelectedItems)
    const firstSelected = selected.length ? selected[0] : null
    const g = addCustomGroup(groupsEl)
    if (firstSelected && firstSelected.parentElement) {
      firstSelected.parentElement.insertBefore(g, firstSelected)
      g.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } else if (!firstSelected) {
      const tracked = lastInteractedDevGroup
      const trackedBody = (tracked && document.body.contains(tracked)) ? tracked.querySelector(':scope > .dp-group-body') : null
      if (trackedBody) {
        trackedBody.insertBefore(g, trackedBody.firstChild)
        g.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      // else: addCustomGroup() already appended it to the bottom of
      // groupsEl -- existing fallback, untouched.
    }
    if (devPanelSelectedItems.size) {
      const gb = g.querySelector(':scope > .dp-group-body')
      devPanelSelectedItems.forEach((t) => gb.appendChild(t))
      clearDevSelection()
    }
    disarmDevGroupSelection()
  })
  // Right click: arms select mode on the FIRST right-click (no group
  // created yet -- just starts letting plain left-clicks select). A
  // SECOND right-click, while already armed, finalizes instead --
  // matches the template's own "when i left click or right click Add
  // Group again" wording (either button, once armed, does the same
  // finalize action).
  addGroupBtn.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (devGroupSelectionArmed) addGroupBtn.click()
    else { disarmDevDeleteGroup(); disarmSetHotkey(); devGroupSelectionArmed = true; addGroupBtn.classList.add('armed') }
  })
  // Collapses every group (any nesting depth) that isn't already
  // collapsed. No per-tab scoping needed (unlike the template's own
  // getActiveDevPanelTab()-scoped version) -- this project has a single
  // shared groupsEl for all 3 devices, not separate per-tab DOM trees.
  collapseAllBtn.addEventListener('click', () => {
    groupsEl.querySelectorAll('.dp-group-header').forEach((h) => {
      const g = h.closest('.dp-group')
      if (g && !g.classList.contains('collapsed')) g.classList.add('collapsed')
    })
  })

  // Delete Group/Setting -- ported from TEMPLATE_DEV_PANEL.html's own
  // 2026-09-17 addition. A plain click arms/disarms (toggle) -- unlike
  // Add Group, Delete has no other click behavior to stay compatible
  // with. Arming this disarms Add Group's own selection-arm mode and
  // vice versa (that button's own contextmenu handler above), since both
  // armed at once would make a group-title click ambiguous between
  // "select it" and "delete it".
  let devDeleteGroupArmed = false
  function disarmDevDeleteGroup() {
    devDeleteGroupArmed = false
    deleteGroupBtn.classList.remove('armed')
  }
  deleteGroupBtn.addEventListener('click', () => {
    if (devDeleteGroupArmed) {
      disarmDevDeleteGroup()
    } else {
      disarmDevGroupSelection()
      disarmSetHotkey()
      devDeleteGroupArmed = true
      deleteGroupBtn.classList.add('armed')
    }
  })
  // Walks the target's own .dp-group AND every ancestor .dp-group,
  // refusing deletion if any of them is "Dev Panel" -- the only
  // mandatory built-in scaffolding this project's own panel actually has
  // (unlike the template, this project's "Debug" is a plain project-
  // specific group like any other, not standing scaffolding, so it's
  // deletable). Checking the WHOLE ancestor chain means a setting living
  // inside Dev Panel is refused the same way the group itself already
  // is.
  function findDevDeleteProtectionReason(el) {
    let g = el.closest('.dp-group')
    while (g) {
      if (g.dataset.key === 'Dev Panel') return 'the mandatory "Dev Panel" group'
      g = g.parentElement ? g.parentElement.closest('.dp-group') : null
    }
    return null
  }
  panel.addEventListener('click', (e) => {
    if (!devDeleteGroupArmed) return
    if (e.target.closest('.dp-header-buttons')) return
    const headerEl = e.target.closest('.dp-group-header')
    const target = headerEl ? headerEl.closest('.dp-group') : e.target.closest('.dp-row')
    if (!target) return
    e.preventDefault()
    e.stopPropagation()
    const reason = findDevDeleteProtectionReason(target)
    if (reason) {
      console.warn('Delete refused -- ' + reason)
      disarmDevDeleteGroup()
      return
    }
    // pushDevDeleteUndoEntry(), not the generic pointerdown-based
    // snapshot -- see that function's own comment for why a plain value
    // snapshot can't actually undo a deletion. parent/nextSibling
    // captured BEFORE remove() so undo can put the node back in its
    // exact original spot.
    const parent = target.parentElement
    const nextSibling = target.nextElementSibling
    // A group the HOST builds and tears down itself (opts.deleteUsesSnapshot, e.g. a Multi Trigger): Undo has to go through the snapshot + the host's undoApplyExtra (which rebuilds it and its values), because
    // re-inserting the old DOM node would bring back a group the host has already unregistered. The snapshot is taken now, BEFORE the host's cleanup forgets the group's values.
    const usesSnapshot = !!(opts.deleteUsesSnapshot && opts.deleteUsesSnapshot(target))
    if (usesSnapshot) { pushDevPanelUndoSnapshot(); devRedoStack = [] }
    target.remove()
    // `opts.onGroupDeleted` -- a host hook, same pattern as `opts.onRestore`
    // (main.js's own DEV_MODE-agnostic restore callback), letting the host
    // clean up ITS OWN bookkeeping for a deleted group/row that lives
    // outside this engine entirely (e.g. main.js's `customClickFunctionIds`/
    // trigger-state for a deleted Custom Click Function). Only fired for a
    // real DOM element, and deliberately NOT undo-aware -- hitting Undo
    // right after restores the DOM node, but this hook already ran and the
    // host's own external bookkeeping stays cleaned up; re-registering that
    // external state on an undo is a materially bigger feature this hook
    // doesn't attempt.
    if (opts.onGroupDeleted) opts.onGroupDeleted(target)
    if (!usesSnapshot) pushDevDeleteUndoEntry(target, parent, nextSibling)
    disarmDevDeleteGroup()
  }, true)
  document.addEventListener('click', (e) => {
    if (panel.contains(e.target)) return
    if (devDeleteGroupArmed) disarmDevDeleteGroup()
  }, true)

  // Infinite undo -- ported from TEMPLATE_DEV_PANEL.html's own
  // 2026-09-17 addition (itself ported from Clicko). A plain in-memory
  // stack of FULL PANEL SNAPSHOTS (captureFullPanelState(), the exact
  // same object Copy/Save/Named-Setting-States already build) for
  // ordinary value/order/rename/nesting changes, plus a separate entry
  // kind for deletions (see pushDevDeleteUndoEntry() above/below -- a
  // value snapshot alone can only recreate a deleted GROUP as an empty
  // shell, and can't recreate a deleted SETTING's control markup at all).
  // Extension points for host state that changes OUTSIDE a registered
  // control (e.g. a bone quaternion dragged directly in the 3D scene) --
  // no-op by default, ported from TEMPLATE_DEV_PANEL.html's own
  // 2026-09-28 addition. No known use case in this project yet; a future
  // host can opt in the same way, once one exists:
  //   devUndoCaptureExtra = () => ({ boneQuat: myBone.quaternion.toArray() })
  //   devUndoApplyExtra = (extra) => { myBone.quaternion.fromArray(extra.boneQuat) }
  // devSaveCaptureExtra/devSaveApplyExtra (below, near saveSettings()) are
  // the equivalent pair for Save/Reset specifically -- Undo/Redo alone
  // would otherwise silently lose this same state across a Save/reload.
  let devUndoCaptureExtra = opts.undoCaptureExtra || null // () => json: host state outside the registered controls (main.js: which custom click functions exist)
  let devUndoApplyExtra = opts.undoApplyExtra || null // (extra) => void | Promise: puts that state back; runs BEFORE the values are applied so recreated controls exist to receive them
  // devSaveCaptureExtra/devSaveApplyExtra -- the equivalent pair for
  // Save/Reset (see saveSettings()/resetSettings() below), so the same
  // host state Undo/Redo can now cover also survives a real Save/reload,
  // not just a session-local Undo. No-op by default, same opt-in shape.
  let devSaveCaptureExtra = null
  let devSaveApplyExtra = null
  let devUndoStack = []
  let devRedoStack = []
  let devUndoGestureActive = false
  function pushDevPanelUndoSnapshot(liveEdit = false) {
    // Deep-cloned (JSON round-trip) -- REQUIRED, not defensive:
    // captureFullPanelState()'s own `values` field is built as
    // `{ ...store[d] }`, a SHALLOW copy -- any array/object VALUE within
    // it (a list-picker's items, a multi-select's values) is still the
    // SAME live reference a later edit can mutate in place, which would
    // silently change an already-pushed snapshot underneath Undo.
    const extra = devUndoCaptureExtra ? devUndoCaptureExtra() : undefined
    devUndoStack.push({
      kind: 'snapshot',
      data: JSON.parse(JSON.stringify(captureFullPanelState())),
      extra: extra !== undefined ? JSON.parse(JSON.stringify(extra)) : undefined,
      liveEdit // true when this step was an edit of one of hostUndoLiveKeys (only then does restoring it also restore those)
    })
  }
  // Applies an undo/redo snapshot, skipping every hostUndoLiveKeys control entirely (value AND onChange) unless the
  // entry was an edit of one of them.
  function applyUndoEntryState(entry) {
    applyFullPanelState(entry.data, entry.liveEdit || !hostUndoLiveKeys.length ? null : hostUndoLiveKeys)
  }
  function pushDevDeleteUndoEntry(node, parent, nextSibling) {
    devUndoStack.push({ kind: 'delete', node, parent, nextSibling })
    devRedoStack = [] // a genuine new edit invalidates any pending redo history
  }
  // Redo -- ported from TEMPLATE_DEV_PANEL.html's own 2026-09-28 addition.
  // A separate LIFO stack, populated only by undoDevPanelChange()/
  // redoDevPanelChange() themselves (never by a real edit directly -- see
  // the pointerdown listener below, which clears it instead). For a
  // 'delete' entry, undo and redo are exact mirror images of the same
  // {node, parent, nextSibling} descriptor.
  function undoDevPanelChange() {
    if (!devUndoStack.length) return
    const entry = devUndoStack.pop()
    if (entry.kind === 'delete') {
      devRedoStack.push(entry) // redoing = deleting this same node again
      if (entry.nextSibling && entry.nextSibling.parentNode === entry.parent) {
        entry.parent.insertBefore(entry.node, entry.nextSibling)
      } else {
        entry.parent.appendChild(entry.node)
      }
    } else {
      const extra = devUndoCaptureExtra ? devUndoCaptureExtra() : undefined
      devRedoStack.push({
        kind: 'snapshot',
        data: JSON.parse(JSON.stringify(captureFullPanelState())),
        extra: extra !== undefined ? JSON.parse(JSON.stringify(extra)) : undefined,
        liveEdit: entry.liveEdit
      })
      return applyUndoEntryAfterExtra(entry)
    }
  }
  // The host's structure (e.g. which function groups exist) is put back first - it may be async, a group has to exist before its values can be applied to it - then the values / order / names.
  function applyUndoEntryAfterExtra(entry) {
    const res = (entry.extra !== undefined && devUndoApplyExtra) ? devUndoApplyExtra(entry.extra) : undefined
    if (res && typeof res.then === 'function') return res.then(() => applyUndoEntryState(entry))
    applyUndoEntryState(entry)
  }
  // Undo / Redo can be async now; presses that arrive while one is running wait their turn.
  let devUndoBusy = false
  const devUndoQueue = []
  function runUndoRedoExclusive(op) {
    if (devUndoBusy) { devUndoQueue.push(op); return }
    devUndoBusy = true
    const done = () => { devUndoBusy = false; const next = devUndoQueue.shift(); if (next) runUndoRedoExclusive(next) }
    let r
    try { r = op() } catch (err) { done(); throw err }
    Promise.resolve(r).then(done, (err) => { console.error('Undo/Redo failed', err); done() })
  }
  function redoDevPanelChange() {
    if (!devRedoStack.length) return
    const entry = devRedoStack.pop()
    if (entry.kind === 'delete') {
      devUndoStack.push(entry) // undoing the redo = re-inserting it again
      entry.node.remove()
    } else {
      pushDevPanelUndoSnapshot(entry.liveEdit)
      return applyUndoEntryAfterExtra(entry)
    }
  }
  // How long a "gesture" may hold the undo-push gate open with no
  // matching pointerup -- opening a NATIVE color picker (this panel's
  // own `<input type="color">` controls) never delivers a pointerup back
  // to the page at all, which would otherwise permanently stick the gate
  // open and silently break every undo push for the rest of the session.
  const DEV_UNDO_GESTURE_TIMEOUT_MS = 2000
  let devUndoGestureTimer = null
  function resetDevUndoGesture() {
    devUndoGestureActive = false
    if (devUndoGestureTimer) { clearTimeout(devUndoGestureTimer); devUndoGestureTimer = null }
  }
  // Ported from the template's own 2026-10-06 change ("Scrolling doesn't count"): a pointerdown whose target is
  // EXACTLY one of these generic wrapper elements (not a more specific descendant) is the empty space you grab to
  // scroll the panel by dragging, never a real edit. An exact match (not .closest()) stays correct for every
  // current and future control type: a button, input, drag handle, lock icon or curve SVG is always a more
  // specific target than its own row/group/scroll area, so it still takes a snapshot.
  function isDevUndoScrollOnlyTarget(t) {
    if (t === panel) return true
    if (!t || !t.classList) return false
    return ['dp-body', 'dp-group-body', 'dp-row', 'dp-group', 'dp-header-buttons', 'dp-actions', 'dp-list-picker', 'dp-lp-group-body', 'dp-lp-ungrouped-body']
      .some((c) => t.classList.contains(c))
  }
  panel.addEventListener('pointerdown', (e) => {
    if (devUndoGestureActive) return
    if (isDevUndoScrollOnlyTarget(e.target)) return
    // While Delete is armed, the very next click either deletes
    // something (which pushes its own precise pushDevDeleteUndoEntry()
    // instead) or is refused/disarms with no mutation at all -- a plain
    // value snapshot here would be a dead entry either way.
    if (devDeleteGroupArmed) return
    // THE root cause of a real bug on Clicko/the template, ported here
    // as a fix, not just a feature: the Undo button is itself inside
    // `panel`, so clicking it also fires this same capturing pointerdown
    // listener -- without this guard, a click on Undo would push a
    // snapshot of the CURRENT (already-changed) state, then its own
    // click handler immediately pops that SAME just-pushed entry,
    // restoring the current state onto itself (a silent no-op, leaving
    // the real prior change buried one slot deeper). Only a real mouse
    // click (or a synthetic pointerdown+click pair) exposes this --
    // `undoBtn.click()` alone does NOT fire pointerdown at all.
    if (e.target.closest('.dp-header-buttons')) return
    devUndoGestureActive = true
    const pressedRow = e.target.closest('.dp-row')
    pushDevPanelUndoSnapshot(!!pressedRow && hostUndoLiveKeys.includes(pressedRow.dataset.key))
    // A genuine new edit invalidates any pending redo history -- standard
    // undo/redo semantics.
    devRedoStack = []
    devUndoGestureTimer = setTimeout(resetDevUndoGesture, DEV_UNDO_GESTURE_TIMEOUT_MS)
  }, true)
  document.addEventListener('pointerup', resetDevUndoGesture, true)
  document.addEventListener('pointercancel', resetDevUndoGesture, true)
  // Catches the native-picker-eats-pointerup case directly -- the window
  // reliably regains focus the instant a native color/file/date picker
  // closes, even though the page itself never saw a pointerup.
  window.addEventListener('focus', resetDevUndoGesture)
  undoBtn.addEventListener('click', () => runUndoRedoExclusive(undoDevPanelChange))
  redoBtn.addEventListener('click', () => runUndoRedoExclusive(redoDevPanelChange))
  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y -- ignored while focus is in a genuine
  // text-input context (a rename textarea, a text-type control, the
  // search box) so it doesn't fight the browser/OS's own native
  // text-field undo/redo. Separate listener from the existing D/R
  // panel-shortcut one below (that one already explicitly excludes
  // INPUT/TEXTAREA/SELECT focus wholesale). Ctrl+Shift+Z/Ctrl+Y (the 2
  // most common cross-platform Redo shortcuts) added 2026-09-28.
  document.addEventListener('keydown', (e) => {
    if (!(e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y') || !(e.ctrlKey || e.metaKey)) return
    const tag = document.activeElement ? document.activeElement.tagName : ''
    if (tag === 'TEXTAREA' || (tag === 'INPUT' && document.activeElement.type === 'text')) return
    e.preventDefault()
    const isRedo = (e.key === 'y' || e.key === 'Y') || ((e.key === 'z' || e.key === 'Z') && e.shiftKey)
    runUndoRedoExclusive(isRedo ? redoDevPanelChange : undoDevPanelChange)
  })
  // Clears the undo AND redo stacks on Save/Sync -- per the feature's own
  // "until i click save, then it starts new again" requirement; wired
  // into saveBtn's existing click listener just below, not saveSettings()
  // itself, since this is a panel-UI concern, not a settings-persistence
  // one.
  function clearDevPanelUndoStack() { devUndoStack = []; devRedoStack = [] }

  // ==================================================================
  // SET HOTKEY -- ported from HANDYSET's own devPanel.js (2026-09-30
  // feature there, "check it here... implement"). Binds a 1-2 letter
  // SEQUENTIAL key combo (typed in order, not held simultaneously) to a
  // checkbox/button/slider. Desktop only (never shown/armed/listened-for
  // on a touch device). Re-derived against THIS file's own conventions,
  // not copy-pasted -- see the setHotkeyBtn declaration's own comment
  // above for the real structural differences (data-key lookup instead
  // of a DOM id, inline setup instead of named setupX() functions called
  // from initDevPanelEngine()).
  // ------------------------------------------------------------------
  const devHotkeyIsTouchDevice = isTouchCapableDevice()
  let devHotkeys = {} // { [keySequence]: { key: ctrl.key, type: 'checkbox'|'button'|'slider' } }
  let devSetHotkeyArmed = false
  // Populates the (currently empty) #dpHotkeysListContainer built by
  // buildDevPanel() earlier in this same initDevPanel() call -- see that
  // function's own comment for why the call couldn't live there. Safe
  // here: devHotkeys exists by this line (declared directly above), and
  // refreshHotkeysListSubgroup() (a hoisted function declaration further
  // down this same scope) is this function's own local, not a borrowed
  // one. Correctly re-run later by applyFullPanelState() whenever a real
  // restore populates devHotkeys for real.
  if (!devHotkeyIsTouchDevice) refreshHotkeysListSubgroup()
  // Finds the row + actual control element for a given control type,
  // keyed by `ctrl.key` via the same `.dp-row[data-key="..."]` pattern
  // every other lookup in this file already uses (buildRow() never
  // gives a control its own DOM id).
  function findHotkeyRow(key) { return groupsEl.querySelector(`.dp-row[data-key="${CSS.escape(key)}"]`) }
  function findHotkeyControlEl(row, type) {
    if (!row) return null
    if (type === 'checkbox') return row.querySelector(':scope > input[type=checkbox]')
    if (type === 'slider') return row.querySelector(':scope > input[type=range]')
    return row.querySelector(':scope > button.dp-action-button')
  }
  // Which element/control types are eligible -- explicitly excludes the
  // group title/handle, the header buttons, a slider's own click-to-edit
  // bound inputs, list-picker/multi-select rows (neither is a plain
  // checkbox/range/button), and the hotkey badge/input itself.
  function getHotkeyEligibleTarget(e) {
    if (e.target.closest('.dp-group-header')) return null
    if (e.target.closest('.dp-list-picker-row-container')) return null
    if (e.target.closest('.dp-header-buttons')) return null
    if (e.target.closest('.dp-hotkey-badge') || e.target.closest('.dp-hotkey-input')) return null
    const row = e.target.closest('.dp-row')
    if (!row || !row.dataset.key) return null
    const checkbox = e.target.closest('input[type=checkbox]')
    if (checkbox) return { row, type: 'checkbox' }
    const slider = e.target.closest('input[type=range]')
    if (slider) return { row, type: 'slider' }
    const button = e.target.closest('button.dp-action-button')
    if (button) return { row, type: 'button' }
    return null
  }
  function disarmSetHotkey() {
    devSetHotkeyArmed = false
    setHotkeyBtn.classList.remove('armed')
  }
  setHotkeyBtn.addEventListener('click', () => {
    if (devSetHotkeyArmed) {
      disarmSetHotkey()
    } else {
      // Mutual exclusion with Add Group / Delete Group -- same reasoning
      // as those 2 already disarming each other (see their own arm
      // sites above, now also patched to disarm this).
      disarmDevGroupSelection()
      disarmDevDeleteGroup()
      devSetHotkeyArmed = true
      setHotkeyBtn.classList.add('armed')
    }
  })
  function findExistingHotkeyKeyForControl(key) {
    for (const [seq, entry] of Object.entries(devHotkeys)) { if (entry.key === key) return seq }
    return null
  }
  // Renders (or re-renders) a control's own hotkey badge inside its row
  // -- either the plain colored-text badge (a saved hotkey exists) or
  // nothing at all. Inserted right after the row's own drag handle (its
  // first child), matching "left most within that input's line space".
  function renderHotkeyBadgeForRow(row, ctrlKey, ctrlType) {
    const existing = row.querySelector(`:scope > [data-hotkey-target="${CSS.escape(ctrlKey)}"]`)
    if (existing) existing.remove()
    const seq = findExistingHotkeyKeyForControl(ctrlKey)
    if (!seq) return
    const badge = el('span', 'dp-hotkey-badge', { textContent: seq, title: 'Double-click to edit, double-right-click to delete' })
    badge.dataset.hotkeyTarget = ctrlKey
    let lastContextmenuAt = 0
    badge.addEventListener('dblclick', (e) => {
      e.preventDefault(); e.stopPropagation()
      startHotkeyEdit(row, ctrlKey, ctrlType, seq)
    })
    badge.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation()
      const now = performance.now()
      if (now - lastContextmenuAt < getHotkeySequenceWindowMs()) {
        pushDevPanelUndoSnapshot(); devRedoStack = []
        delete devHotkeys[seq]
        renderHotkeyBadgeForRow(row, ctrlKey, ctrlType)
        refreshHotkeysListSubgroup()
      }
      lastContextmenuAt = now
    })
    const handle = row.querySelector(':scope > .dp-row-handle')
    if (handle) row.insertBefore(badge, handle.nextSibling)
    else row.insertBefore(badge, row.firstChild)
  }
  // Opens the inline edit textbox -- both for a brand-new binding (via
  // Set Hotkey click-capture below) and double-click-to-edit on an
  // existing badge.
  function startHotkeyEdit(row, ctrlKey, ctrlType, existingSeq) {
    const existing = row.querySelector(`:scope > [data-hotkey-target="${CSS.escape(ctrlKey)}"]`)
    if (existing) existing.remove()
    const input = el('input', 'dp-hotkey-input', { type: 'text' })
    input.maxLength = 2
    input.dataset.hotkeyTarget = ctrlKey
    if (existingSeq) input.value = existingSeq
    const handle = row.querySelector(':scope > .dp-row-handle')
    if (handle) row.insertBefore(input, handle.nextSibling)
    else row.insertBefore(input, row.firstChild)
    input.focus(); input.select()
    let settled = false
    function commit() {
      if (settled) return; settled = true
      const typed = input.value.trim().toLowerCase()
      input.remove()
      if (typed) {
        pushDevPanelUndoSnapshot(); devRedoStack = []
        if (existingSeq && existingSeq !== typed) delete devHotkeys[existingSeq]
        devHotkeys[typed] = { key: ctrlKey, type: ctrlType }
      } else if (existingSeq) {
        pushDevPanelUndoSnapshot(); devRedoStack = []
        delete devHotkeys[existingSeq]
      }
      renderHotkeyBadgeForRow(row, ctrlKey, ctrlType)
      refreshHotkeysListSubgroup()
    }
    function cancel() {
      if (settled) return; settled = true
      input.remove()
      renderHotkeyBadgeForRow(row, ctrlKey, ctrlType)
    }
    input.addEventListener('blur', commit)
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); input.blur() }
      else if (ev.key === 'Escape') { ev.preventDefault(); cancel() }
      // CORRECTED 2026-10-01, direct bug report ("when i try to set
      // hotkeys, i cant type into the text box"). This `else` branch used
      // to run for EVERY key that wasn't Enter/Escape -- including a
      // plain letter typed with no modifier at all. It called
      // preventDefault() unconditionally (blocking the browser's own
      // normal character insertion) and, since modPrefix is '' when no
      // modifier is held, immediately overwrote input.value back to ''
      // -- so every single keystroke both suppressed the typed character
      // AND wiped the field, making it impossible to type anything.
      // Gated to only run when an actual modifier key is held; a plain
      // letter/number now falls through to the browser's own default
      // text-insertion, exactly as before modifier support was added.
      else if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) {
        ev.preventDefault()
        // Capture modifier+key combinations
        const modPrefix = (ev.ctrlKey || ev.metaKey ? 'ctrl+' : '') +
                          (ev.shiftKey ? 'shift+' : '') +
                          (ev.altKey ? 'alt+' : '')
        const keyName = ev.key === ' ' ? 'space' : (ev.key.toLowerCase().match(/^[a-z0-9]$/) ? ev.key.toLowerCase() : null)
        const capturedKey = modPrefix && keyName ? modPrefix + keyName : ''
        if (capturedKey) input.value = capturedKey.toUpperCase()
      }
    })
    input.addEventListener('click', (ev) => ev.stopPropagation())
  }
  // The capturing click listener implementing "click Set Hotkey, then
  // click a checkbox/button/slider to bind a key" -- same "capturing
  // listener on panel, gated by an armed flag" shape as Delete Group.
  if (!devHotkeyIsTouchDevice) {
    panel.addEventListener('click', (e) => {
      if (!devSetHotkeyArmed) return
      // CORRECTED 2026-10-20, direct report: this used to just `return`
      // for ANY .dp-icon-btn (including the Set Hotkey button itself,
      // which has no id and so is harmlessly skipped below too) --
      // meaning a header button (Sync/Copy/Reset/Undo/Redo/etc.) while
      // armed always fired its own real action instead of opening the
      // hotkey editor. Header buttons have no `.dp-row`/`dataset.key`
      // at all, so they need their own branch here, same shape as
      // HANDO's/the template's own already-correct
      // startHotkeyEditForHeaderBtn() path.
      const headerBtn = e.target.closest('.dp-icon-btn')
      if (headerBtn && headerBtn.id) {
        e.preventDefault()
        e.stopPropagation()
        startHotkeyEditForHeaderBtn(headerBtn)
        return
      }
      if (headerBtn) return // the Set Hotkey button itself (no id) -- let it toggle armed state normally
      const eligible = getHotkeyEligibleTarget(e)
      if (!eligible) return
      e.preventDefault()
      e.stopPropagation()
      const ctrlKey = eligible.row.dataset.key
      if (!ctrlKey) return
      startHotkeyEdit(eligible.row, ctrlKey, eligible.type, findExistingHotkeyKeyForControl(ctrlKey))
      // Deliberately stays armed, same as Delete -- lets several hotkeys
      // be set in a row without re-clicking the header button each time.
    }, true)
    document.addEventListener('click', (e) => {
      if (panel.contains(e.target)) return
      if (devSetHotkeyArmed) disarmSetHotkey()
    }, true)
  }
  // Re-renders every control's own hotkey badge -- called once after
  // initial build and after Undo/Redo/Save/Reset restores devHotkeys
  // wholesale (applyFullPanelState()), since those don't go through
  // startHotkeyEdit()'s own per-row render call.
  function renderAllHotkeyBadges() {
    if (devHotkeyIsTouchDevice) return
    const seenKeys = new Set()
    Object.values(devHotkeys).forEach((entry) => seenKeys.add(entry.key))
    groupsEl.querySelectorAll('.dp-hotkey-badge, .dp-hotkey-input').forEach((el) => {
      if (el.dataset.hotkeyTarget) seenKeys.add(el.dataset.hotkeyTarget)
    })
    seenKeys.forEach((ctrlKey) => {
      if (!ctrlKey) return
      const row = findHotkeyRow(ctrlKey)
      if (!row) return
      const checkboxEl = row.querySelector(':scope > input[type=checkbox]')
      const sliderEl = row.querySelector(':scope > input[type=range]')
      const type = checkboxEl ? 'checkbox' : sliderEl ? 'slider' : 'button'
      renderHotkeyBadgeForRow(row, ctrlKey, type)
    })
    refreshHotkeysListSubgroup()
  }

  // ------------------------------------------------------------------
  // Key-sequence detection engine -- keys typed IN ORDER within a
  // configurable window (default 500ms, see the Hotkeys subgroup's own
  // slider), not held simultaneously.
  // ------------------------------------------------------------------
  function getHotkeySequenceWindowMs() {
    const slider = findHotkeyRow('dp_hotkeySequenceWindowMs')?.querySelector('input[type=range]')
    return slider ? parseFloat(slider.value) || 500 : 500
  }
  let hotkeyKeyBuffer = ''
  let hotkeyBufferTimer = null
  function resetHotkeyBuffer() {
    hotkeyKeyBuffer = ''
    if (hotkeyBufferTimer) { clearTimeout(hotkeyBufferTimer); hotkeyBufferTimer = null }
  }
  function isTypingIntoAnInput(e) {
    const t = e.target
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
  }
  function processHotkeyBuffer() {
    const exact = devHotkeys[hotkeyKeyBuffer]
    const hasLongerPossibleMatch = hotkeyKeyBuffer.length === 1 && Object.keys(devHotkeys).some((k) => k.length === 2 && k.startsWith(hotkeyKeyBuffer))
    if (hasLongerPossibleMatch) {
      clearTimeout(hotkeyBufferTimer)
      hotkeyBufferTimer = setTimeout(() => {
        if (devHotkeys[hotkeyKeyBuffer]) triggerHotkey(devHotkeys[hotkeyKeyBuffer])
        resetHotkeyBuffer()
      }, getHotkeySequenceWindowMs())
      return
    }
    if (exact) triggerHotkey(exact)
    resetHotkeyBuffer()
  }
  // Header buttons (Sync/Copy/Reset/Undo/Redo/etc.) have no `.dp-row`/
  // `dataset.key` for startHotkeyEdit()'s own row-based flow to use --
  // this is their own parallel capture path, modal-based (no inline
  // badge slot to grow into), storing `entry.key` as the button's real
  // DOM id and `entry.type` as the literal string 'headerButton' so
  // triggerHotkey()/refreshHotkeysListSubgroup() can tell the 2 entry
  // shapes apart. Added 2026-10-20, ported from HANDO's/the shared
  // template's own already-correct version of this.
  function startHotkeyEditForHeaderBtn(btnEl) {
    const modal = el('div', 'dp-hotkey-modal')
    document.body.appendChild(modal)
    const existingSeq = findExistingHotkeyKeyForControl(btnEl.id)
    const input = el('input', 'dp-hotkey-input', { type: 'text' })
    input.maxLength = 2
    if (existingSeq) input.value = existingSeq
    modal.appendChild(input)
    input.focus(); input.select()
    let settled = false
    function finish() { if (settled) return; settled = true; input.remove(); modal.remove() }
    function commit() {
      if (settled) return
      const typed = input.value.trim().toLowerCase()
      if (typed) {
        pushDevPanelUndoSnapshot(); devRedoStack = []
        if (existingSeq && existingSeq !== typed) delete devHotkeys[existingSeq]
        devHotkeys[typed] = { key: btnEl.id, type: 'headerButton' }
      } else if (existingSeq) {
        pushDevPanelUndoSnapshot(); devRedoStack = []
        delete devHotkeys[existingSeq]
      }
      finish()
      refreshHotkeysListSubgroup()
    }
    function cancel() { if (settled) return; settled = true; input.remove(); modal.remove() }
    input.addEventListener('blur', commit)
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); return }
      if (ev.key === 'Escape') { ev.preventDefault(); cancel(); return }
      if (ev.key === 'Backspace' || ev.key === 'Delete') { ev.preventDefault(); input.value = ''; commit(); return }
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) {
        ev.preventDefault()
        const modPrefix = (ev.ctrlKey || ev.metaKey ? 'ctrl+' : '') + (ev.shiftKey ? 'shift+' : '') + (ev.altKey ? 'alt+' : '')
        const keyName = ev.key === ' ' ? 'space' : (ev.key.toLowerCase().match(/^[a-z0-9]$/) ? ev.key.toLowerCase() : null)
        const capturedKey = modPrefix && keyName ? modPrefix + keyName : ''
        if (capturedKey) input.value = capturedKey.toUpperCase()
      }
    })
    input.addEventListener('click', (ev) => ev.stopPropagation())
  }
  function triggerHotkey(entry) {
    if (entry.type === 'headerButton') {
      const btnEl = document.getElementById(entry.key)
      if (btnEl) { pushDevPanelUndoSnapshot(); devRedoStack = []; btnEl.click() }
      return
    }
    const row = findHotkeyRow(entry.key)
    const el = findHotkeyControlEl(row, entry.type)
    if (!el) return
    if (entry.type === 'checkbox') {
      pushDevPanelUndoSnapshot(); devRedoStack = []
      el.checked = !el.checked
      el.dispatchEvent(new Event('change', { bubbles: true }))
    } else if (entry.type === 'button') {
      pushDevPanelUndoSnapshot(); devRedoStack = []
      el.click()
    } else if (entry.type === 'slider') {
      enterSliderHotkeyMode(el)
    }
  }
  if (!devHotkeyIsTouchDevice) {
    document.addEventListener('keydown', (e) => {
      if (activeSliderHotkey) { handleSliderHotkeyModeKey(e); return }
      if (isTypingIntoAnInput(e)) return

      // Support modifier+key combinations (Ctrl+S, Shift+D, etc) - fire immediately, not buffered
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
        const modPrefix = (e.ctrlKey || e.metaKey ? 'ctrl+' : '') +
                          (e.shiftKey ? 'shift+' : '') +
                          (e.altKey ? 'alt+' : '')
        const keyName = e.key === ' ' ? 'space' : (e.key.toLowerCase().match(/^[a-z0-9]$/) ? e.key.toLowerCase() : null)
        if (modPrefix && keyName) {
          // Template fix 2026-10-04: only intercept a combo that is actually assigned. This used to call
          // preventDefault() on EVERY Ctrl/Shift/Alt + letter/digit, silently killing the browser's own
          // shortcuts (Ctrl+F, Ctrl+R, Ctrl+C ...) whether or not any hotkey existed.
          const fullKey = modPrefix + keyName
          if (devHotkeys[fullKey]) {
            e.preventDefault()
            triggerHotkey(devHotkeys[fullKey])
          }
        }
        return
      }

      // Single letter keys without modifiers - use buffer for sequences
      if (!/^[a-z0-9]$/i.test(e.key)) return
      hotkeyKeyBuffer += e.key.toLowerCase()
      if (hotkeyKeyBuffer.length > 2) hotkeyKeyBuffer = hotkeyKeyBuffer.slice(-2)
      processHotkeyBuffer()
    })
  }

  // ------------------------------------------------------------------
  // Slider Hotkey Mode -- triggering a slider's hotkey doesn't change
  // anything immediately; it arms arrow-key adjustment instead, shown
  // via a small HUD next to the floating DEV toggle button.
  // ------------------------------------------------------------------
  let activeSliderHotkey = null // { el, baseStep, multiplier }
  function getSliderHotkeyHud() {
    let hud = document.getElementById('dpHotkeyHud')
    if (!hud) {
      hud = el('div', 'dp-hotkey-hud', { id: 'dpHotkeyHud' })
      hud.style.display = 'none'
      document.body.appendChild(hud)
    }
    return hud
  }
  function updateSliderHotkeyHud() {
    if (!activeSliderHotkey) return
    const { el: sliderEl, baseStep, multiplier } = activeSliderHotkey
    const label = sliderEl.closest('.dp-row')?.querySelector('label')?.textContent || sliderEl.closest('.dp-row')?.dataset.key || ''
    const hud = getSliderHotkeyHud()
    hud.innerHTML = `<span class="dp-hotkey-hud-label">${label}</span> = ${sliderEl.value} (step ${baseStep * multiplier})`
    hud.style.display = 'block'
  }
  function enterSliderHotkeyMode(sliderEl) {
    const hkRow = sliderEl.closest('.dp-row')
    pushDevPanelUndoSnapshot(!!hkRow && hostUndoLiveKeys.includes(hkRow.dataset.key)); devRedoStack = [] // the whole arrow-key session = one undo action
    activeSliderHotkey = { el: sliderEl, baseStep: parseFloat(sliderEl.step) || 1, multiplier: 1 }
    updateSliderHotkeyHud()
  }
  function exitSliderHotkeyMode() {
    activeSliderHotkey = null
    const hud = document.getElementById('dpHotkeyHud')
    if (hud) hud.style.display = 'none'
  }
  function handleSliderHotkeyModeKey(e) {
    if (!activeSliderHotkey) return
    const { el: sliderEl, baseStep, multiplier } = activeSliderHotkey
    if (e.key === 'Escape') { e.preventDefault(); exitSliderHotkeyMode(); return }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); activeSliderHotkey.multiplier *= 10; updateSliderHotkeyHud(); return }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); activeSliderHotkey.multiplier = Math.max(0.001, activeSliderHotkey.multiplier / 10); updateSliderHotkeyHud(); return }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const step = baseStep * multiplier * (e.key === 'ArrowUp' ? 1 : -1)
      const min = parseFloat(sliderEl.min), max = parseFloat(sliderEl.max)
      let val = (parseFloat(sliderEl.value) || 0) + step
      if (!isNaN(min)) val = Math.max(min, val)
      if (!isNaN(max)) val = Math.min(max, val)
      sliderEl.value = val
      sliderEl.dispatchEvent(new Event('input', { bubbles: true }))
      updateSliderHotkeyHud()
    }
  }
  // Exits slider hotkey mode on any input/change/click on a DIFFERENT
  // element than the currently-armed slider.
  if (!devHotkeyIsTouchDevice) {
    ;['input', 'change', 'click'].forEach((evtName) => {
      document.addEventListener(evtName, (e) => {
        if (!activeSliderHotkey) return
        if (e.target === activeSliderHotkey.el) return
        if (e.target.closest && e.target.closest('#dpHotkeyHud')) return
        exitSliderHotkeyMode()
      }, true)
    })
  }

  // ------------------------------------------------------------------
  // "Hotkeys" listing -- appended into the built-in "Dev Panel" group,
  // right after its Sequence Window slider control (a plain, flat
  // DEV_GROUPS-registered control, 'dp_hotkeySequenceWindowMs' --
  // registered below -- so it persists via Save/Sync/Reset/Undo like
  // any other setting). Deliberately NOT a nested sub-group the way
  // HANDYSET's own ensureHotkeysSubgroup() builds one -- this project's
  // "Dev Panel" group has no existing nested-subgroup DOM-reorg
  // machinery, and the listing works identically either way; a cosmetic
  // simplification, not a functional one.
  // ------------------------------------------------------------------
  function refreshHotkeysListSubgroup() {
    if (devHotkeyIsTouchDevice) return
    const container = document.getElementById('dpHotkeysListContainer')
    if (!container) return
    container.innerHTML = ''
    const entries = Object.entries(devHotkeys)
    if (!entries.length) {
      const empty = el('div', null, { textContent: 'No hotkeys set yet.' })
      empty.style.cssText = 'font-size:10px; color:#888; padding:2px 0;'
      container.appendChild(empty)
      return
    }
    entries.forEach(([seq, entry]) => {
      const isHeaderBtn = entry.type === 'headerButton'
      const row = isHeaderBtn ? null : findHotkeyRow(entry.key)
      const headerBtnEl = isHeaderBtn ? document.getElementById(entry.key) : null
      const label = isHeaderBtn
        ? ((headerBtnEl && headerBtnEl.title) || entry.key).replace(/\s*\([^)]*key\)\s*$/i, '')
        : (row?.querySelector('label')?.textContent || entry.key)
      const line = el('div', null, { })
      line.style.cssText = 'display:flex; align-items:center; gap:6px;'
      const badge = el('span', 'dp-hotkey-badge', { textContent: seq, title: 'Double-click to edit, double-right-click to delete' })
      let lastContextmenuAt = 0
      badge.addEventListener('dblclick', (e) => {
        e.preventDefault(); e.stopPropagation()
        if (isHeaderBtn) { if (headerBtnEl) startHotkeyEditForHeaderBtn(headerBtnEl) }
        else if (row) startHotkeyEdit(row, entry.key, entry.type, seq)
      })
      badge.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation()
        const now = performance.now()
        if (now - lastContextmenuAt < getHotkeySequenceWindowMs()) {
          pushDevPanelUndoSnapshot(); devRedoStack = []
          delete devHotkeys[seq]
          if (row) renderHotkeyBadgeForRow(row, entry.key, entry.type)
          refreshHotkeysListSubgroup()
        }
        lastContextmenuAt = now
      })
      const labelSpan = el('span', null, { textContent: label })
      line.append(badge, labelSpan)
      container.appendChild(line)
    })
  }

  // Ctrl+F-style search wiring (searchInput/searchCount created above,
  // near groupsEl). See collectDevSearchMatches()'s own comment there
  // for why this doesn't need tab-scoping the way the template's own
  // version does.
  let devSearchMatches = []
  let devSearchActiveIndex = -1
  let devSearchActiveEl = null
  let devSearchExpandedGroups = []
  function collectDevSearchMatches(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const matches = []
    groupsEl.querySelectorAll('.dp-group-header, .dp-row').forEach((node) => {
      if (node.classList.contains('dp-group-header')) {
        const titleEl = node.querySelector('.dp-group-title-text')
        const text = titleEl ? titleEl.textContent.toLowerCase() : ''
        if (text.includes(q)) matches.push({ type: 'group', targetEl: titleEl, sectionEl: node.closest('.dp-group') })
      } else {
        const label = node.querySelector('label')
        if (label && label.textContent.toLowerCase().includes(q)) matches.push({ type: 'row', targetEl: label, rowEl: node })
      }
    })
    return matches
  }
  function devSearchCollapseExpanded() {
    devSearchExpandedGroups.forEach((g) => g.classList.add('collapsed'))
    devSearchExpandedGroups = []
  }
  function devSearchClearActiveHighlight() {
    if (devSearchActiveEl) devSearchActiveEl.classList.remove('dp-search-highlight-active')
    devSearchActiveEl = null
  }
  function devSearchUndoCurrentMatch() {
    devSearchClearActiveHighlight()
    devSearchCollapseExpanded()
  }
  // Walks up from the matched element's own PARENT (skipping the matched
  // group itself, matching the template's own reasoning: a group's own
  // title stays visible regardless of its own collapsed state, only
  // genuine ancestors need expanding).
  function devSearchExpandAncestors(startEl) {
    let g = startEl.parentElement ? startEl.parentElement.closest('.dp-group') : null
    while (g) {
      if (g.classList.contains('collapsed')) {
        g.classList.remove('collapsed')
        devSearchExpandedGroups.push(g)
      }
      g = g.parentElement ? g.parentElement.closest('.dp-group') : null
    }
  }
  function devSearchUpdateCount() {
    const total = devSearchMatches.length
    if (!searchInput.value.trim()) searchCount.textContent = ''
    else if (!total) searchCount.textContent = '0 found'
    else if (devSearchActiveIndex === -1) searchCount.textContent = total + ' found'
    else searchCount.textContent = (devSearchActiveIndex + 1) + '/' + total
  }
  function devSearchGoTo(index) {
    if (!devSearchMatches.length) return
    devSearchUndoCurrentMatch()
    const n = devSearchMatches.length
    devSearchActiveIndex = ((index % n) + n) % n
    const m = devSearchMatches[devSearchActiveIndex]
    devSearchExpandAncestors(m.type === 'row' ? m.rowEl : m.sectionEl)
    m.targetEl.classList.add('dp-search-highlight-active')
    devSearchActiveEl = m.targetEl
    m.targetEl.scrollIntoView({ block: 'center', behavior: 'smooth' })
    devSearchUpdateCount()
  }
  searchInput.addEventListener('input', () => {
    devSearchUndoCurrentMatch()
    devSearchActiveIndex = -1
    devSearchMatches = collectDevSearchMatches(searchInput.value)
    devSearchUpdateCount()
  })
  searchInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (e.shiftKey) devSearchGoTo(devSearchActiveIndex - 1)
    else devSearchGoTo(devSearchActiveIndex + 1)
  })
  document.addEventListener('click', (e) => {
    if (e.target === searchInput) return
    if (devSearchActiveIndex === -1) return
    devSearchUndoCurrentMatch()
    devSearchActiveIndex = -1
    devSearchUpdateCount()
  }, true)

  resetSettings() // load last-saved values/order/geometry, if any (falls back to defaults otherwise)
  // Re-apply both, in case a saved order predating either structure just
  // flattened it back out via applyOrder() above -- see
  // organizeDevPanelSubgroups()'s and organizeGroupSubgroups()'s own
  // comments for the full account. Safe to call again even when nothing
  // needed fixing (both are idempotent).
  organizeDevPanelSubgroups(groupsEl)
  if (opts.organizeSubgroups) opts.organizeSubgroups(groupsEl)
  // Sync the header button's pressed-look to whatever resetSettings()
  // actually loaded (a saved value, if any, can differ from the def used
  // to build the button initially) -- textEditModeEnabled is set by
  // commit()'s own onChange call inside resetSettings()'s value-restore
  // pass, but nothing there touches the button's own DOM class.
  textEditBtn.classList.toggle('active', textEditModeEnabled)
  return cfg
}
