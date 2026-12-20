// Generic dev-panel engine implementing CLAUDE.md §12: gated visibility, resize/move/hide/collapse,
// Copy/Save/Reset, reorderable groups/settings, click-to-type auto-expanding sliders,
// Desktop/Mobile/Landscape tabs (§12f). `perDevice:
// true` gives a control an independent value per tab; otherwise one value is shared.
// `cfg` is a live object other modules import: cfg[key] is the value for the real running device
// (matchMedia), not the tab open for editing. It is filled from each control's `def` even outside
// DEV_MODE, so tuned defaults reach every visitor; DEV_MODE gates only the UI.

export const DEV_MODE = (
  location.protocol === 'file:' ||
  location.hostname === 'localhost' ||
  location.hostname === '127.0.0.1' ||
  new URLSearchParams(location.search).get('dev') === '1'
)

export const cfg = {}

let devGroups = []
let storageKeyPrefix = 'devPanel'
// Text Edit Mode: while on, clicking a group title or a setting label opens an inline rename instead
// of its normal action. `textOverrides` is keyed by the control's stable `key` (a group's
// `dataset.key`, its original title), so no DOM-based key lookup is needed.
let textEditModeEnabled = false
let textOverrides = {}
// Show in Mobile/Landscape and Independent from Desktop state, keyed by ctrl.key. Each control has one
// DOM row and 3 store slots: independent stops the desktop value overwriting that device's slot;
// hidden hides the row off Desktop.
let devVisibility = {} // { [key]: boolean } -- default true (shown) when absent
let devIndependence = { mobile: {}, landscape: {} } // { [key]: boolean } -- default false (mirrors desktop) when absent
// applyStoredValues() only reaches controls already in devGroups, so renderDynamicGroup() reads
// late-built controls' saved values from the last restore (cached here). While dynamic groups are
// being built the panel is collapsed (.dp-building) and Save is refused: saving a half-built panel
// loses settings.
// see CLAUDE.md § Gotchas ("calls `applyStoredValues()` strictly")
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
// Group the user last expanded or changed a setting in (never set on collapse); Add Group with no
// selection nests there.
let lastInteractedDevGroup = null
// Host hook (opts.onDevVisibilityChanged). Module-level because its callers are defined outside
// initDevPanel().
let hostOnDevVisibilityChanged = null
// Fires whenever a control's applied value changes, by user edit (commit()) or host push
// (syncValue()).
// Module-level for the same reason as above.
let hostOnAnyValueChange = null
// Keys Undo/Redo leave alone unless that step edited one of them: live camera sliders follow canvas
// drags, which are not undo steps, so restoring them would jump the camera.
// see CLAUDE.md § Gotchas ("Undo/Redo skips the live camera sliders")
let hostUndoLiveKeys = []
let hostSanitizeOrder = null // (order) => order: the host may drop parts of a saved layout it rebuilds itself every load, before applyOrder() uses it
let hostOnSavedStateApplied = null // (state) => void: the host re-derives what depends on a whole saved state (default camera, item selector marks) after Use / Set Default
const numEls = {} // key -> { slider, numInput } | { type: 'color' } | { type: 'checkbox' }
// Set by initDevPanel() so saveCurrentSettings() can trigger a real save.
let saveSettingsRef = null
// §12f: 3 device profiles; Landscape is a phone/tablet held sideways, not just a resized Mobile.
// DEVICES is the single list every per-device spot loops over, so changing a profile touches this
// array and realDeviceClass().
const DEVICES = ['desktop', 'mobile', 'landscape']
const store = { desktop: {}, mobile: {}, landscape: {} } // per-device value store; shared controls are kept identical across all 3
let editingDevice = 'desktop' // which tab the panel UI is currently showing/editing
// Locked slider bounds, keyed "ctrlKey:min" / "ctrlKey:max". Session-only, like the bound values
// (Copy/Save skip them).
const lockedSliderBounds = new Set()
function isSliderBoundLocked(ctrlKey, kind) { return lockedSliderBounds.has(ctrlKey + ':' + kind) }
function setSliderBoundLocked(ctrlKey, kind, locked) {
  const key = ctrlKey + ':' + kind
  if (locked) lockedSliderBounds.add(key); else lockedSliderBounds.delete(key)
}

// Slider multi-select (Ctrl/Shift+click a value box) + batch value-set, CLAUDE.md §12x. Keep this
// state declared early: code run at top-level setup would hit the TDZ. .dp-num-primary marks a
// slider's own value box.
// see CLAUDE.md § Gotchas ("Slider multi-select (Ctrl/Shift+click) + batch value-set")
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
// Top-level slider boxes in DOM order (#dpGroups holds every device's rows).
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
      // Shrink (a shift-click in reverse): the new target lies inside the range the last Shift-click
      // from this same anchor created, so deselect from just past the target out to the old far edge.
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
// Guarantees the batch applies on blur/Enter even when native 'change' wouldn't fire: the direct-type
// path pre-seeds .value before focus, so committing without typing further never changes the value
// after focus began. Idempotent if 'change' also fires.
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
// Startup profiling, only with ?debugTiming=1: entries go to window.__dpProfile.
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
// Gates Mobile/Landscape on a touch device (a short desktop window must stay Desktop). Only the
// primary pointer counts:
// maxTouchPoints is also > 0 on a mouse-driven touchscreen PC, so it is only the no-matchMedia
// fallback.
// see CLAUDE.md § Gotchas ("Device class = the PRIMARY pointer only")
function isTouchCapableDevice() {
  if (window.matchMedia) return window.matchMedia('(pointer: coarse)').matches
  return navigator.maxTouchPoints > 0
}
// Last restored value for `key` (this device, then Desktop), or undefined. For hosts building controls
// after the restore.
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

// Every control gets the Show in Mobile/Landscape and Independent boxes by default, except perDevice
// ones, the types in NO_DYNAMIC_DEVICE_TYPES (curve text controls excepted) and `dynamicDevice:
// false`.
const NO_DYNAMIC_DEVICE_TYPES = ['text', 'list-picker', 'multi-select', 'button']
// A text control whose key ends in Curve or Range is a curve widget and takes part in device
// independence.
// Other text controls (lists, bookkeeping JSON) stay shared.
function isCurveTextCtrl(ctrl) { return ctrl.type === 'text' && /(Curve|Range)$/.test(ctrl.key) }
function isDynamicDeviceCtrl(ctrl) {
  if (ctrl.perDevice) return false
  if (NO_DYNAMIC_DEVICE_TYPES.includes(ctrl.type) && !isCurveTextCtrl(ctrl)) return false
  return ctrl.dynamicDevice !== false
}
// A perDevice control has no Independent box, but `visibilityToggle: true` gives it the Show in
// Mobile/Landscape box (also counted by the group header's cascade box).
function isVisibilityToggleCtrl(ctrl) { return !!ctrl.perDevice && !!ctrl.visibilityToggle && !NO_DYNAMIC_DEVICE_TYPES.includes(ctrl.type) }
export function isDevRowVisible(key) { return devVisibility[key] !== false }
// Sets Show in Mobile/Landscape from code. Doesn't touch the DOM: call
// refreshRowDisplaysForEditingTab() after.
export function setDevVisibility(key, value) { devVisibility[key] = value }
// A curve / range control never ticked on its own follows its on/off box (StartTimeRange ->
// StartTimeCurveEnabled, EasingCurve -> EasingCurveEnabled ...). An explicit entry always wins; with
// none at all, perDevice decides (so an already per-device control never silently starts mirroring
// Desktop).
function curveGateCtrl(ctrl) {
  const k = ctrl.key, base = k.replace(/Tween/, '')
  const cands = [k, base].flatMap((s) => [s.replace(/(Curve)?Range$/, 'CurveEnabled'), s.replace(/Curve$/, 'CurveEnabled')])
  for (const c of cands) { if (c === k) continue; const g = findCtrl(c); if (g) return g }
  return null
}
// A curve and its Min / Max range are one widget drawn from two controls: ticking Independent on
// either covers both.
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
    // store[d] is the truth per device: a Desktop edit is copied to every non-independent device, and
    // a non-independent Mobile/Landscape edit is redirected to Desktop (then mirrored).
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
    // Update cfg / fire onChange only if the real device's own slot now holds v. Don't guess from
    // which tab was edited:
    // a phone editing a mirrored control on its Mobile tab would be skipped.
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

// Repopulates one row's displayed value from the store for `device` without committing or firing
// onChange; used on tab switch and Reset, where the shown value changes but live effects fire only for
// the real device's own value.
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
    // Startup: collapse every group once, on the first non-empty value; later refreshes keep the
    // user's state.
    if (!entry.startupCollapseApplied && entry.items.length) {
      entry.startupCollapseApplied = true
      entry.items.forEach((item) => {
        if (!item.group) return
        const segs = item.group.split(LP_GROUP_PATH_SEP)
        for (let i = 1; i <= segs.length; i++) entry.collapsedGroups.add(segs.slice(0, i).join(LP_GROUP_PATH_SEP))
      })
    }
    entry.selectedItem = null
    // An external refresh invalidates the multi-selection too.
    entry.multiSelected = new Set()
    entry.selectAnchor = null
    // Creation-order priority means nothing for a freshly pushed value.
    entry.groupOrder = []
    // A pending (empty) group exists only in this render's memory. An external value refresh (Reset,
    // tab switch, remote restore) is a new source of truth, so groups not backed by an item's .group
    // are dropped, as in renderListPickerRows().
    // Collapsed state is session-local and deliberately kept across the resync.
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

// Pushes a host-derived value (e.g. live camera position) into the store, cfg and row without calling
// onChange.
// Skips while that row's input has focus.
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

// Per-device access for host actions on one tab. setDeviceValue() writes one device's slot of a
// perDevice control (every slot of a shared one), updates cfg / row when that device is real /
// showing, and fires no onChange.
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

// Rebuilds entry.items (order and each item's .group) from the live DOM after a drag-drop. Ungrouped
// items (directly in entry.ungroupedBody) serialize first, then each .dp-lp-group in DOM order
// contributes its rows with .group set to its name. Items are tracked by their row.__item reference,
// not index, since a reorder invalidates indices.
const LP_GROUP_PATH_SEP = '/'
// An import's nesting wins: every non-root segment of an imported path ("B" in "A/B") moves an
// existing top-level group of that name, subgroups included, under that parent.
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
// A group's identity is its "/"-joined path (LP_GROUP_PATH_SEP) in item.group, any depth: no separate
// tree to sync.
function syncListPickerFromDom(entry) {
  const items = []
  const pending = []
  Array.from(entry.ungroupedBody.querySelectorAll(':scope > .dp-list-picker-row')).forEach((r) => {
    const it = r.__item
    if (!it) return
    delete it.group
    items.push(it)
  })
  // walk() reads each body at its full path, any depth; an empty shell goes to `pending` (rendered,
  // not persisted).
  // Paths come from the DOM, not g.__groupName: a drag doesn't re-render, so enter() updates it and
  // the collapsed state.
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
  // Cleared after a manual drag: the DOM order is now the truth and stale creation priority would undo
  // it.
  entry.groupOrder = []
  commit(entry.ctrl, entry.items)
}

// One item row. Selection is by object reference (drag makes indices unstable); only .dp-lp-row-handle
// starts a drag.
// ctrl.isDefault(item) / ctrl.isInUse(item) add "(default)" / "(in use)"; a throwing callback counts
// as false.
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
  // Export checkbox, opt-in per control (ctrl.exportable): only a picker that wants cross-project
  // export (HANDO's savedPoses -> HANDY DANDIES) gets this UI. Checked state lives in
  // entry.exportChecked (a Set of item references), not on the item, since it is transient UI state
  // that must never be serialized into saved or exported data.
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
  // ctrl.itemToggle { isOn(item), setOn(item, on) }: an on/off box on every item and group, mirroring
  // a host setting.
  if (entry.ctrl.itemToggle) {
    const tcb = el('input', 'dp-lp-toggle-checkbox', { type: 'checkbox', checked: !!entry.ctrl.itemToggle.isOn(item) })
    tcb.addEventListener('click', (e) => e.stopPropagation())
    tcb.addEventListener('change', () => { entry.ctrl.itemToggle.setOn(item, tcb.checked); refreshListPickerToggles(entry) })
    row.appendChild(tcb)
  }
  row.appendChild(el('span', 'dp-lp-row-label', { textContent: listPickerRowLabel(entry, item, marks) })) // ctrl.itemBadge(item): optional suffix such as "  (in use)"
  // ctrl.itemMeta(item, sortKey): muted text after the name, computed on every draw, never stored.
  if (entry.ctrl.itemMeta) {
    let metaText = ''
    try { metaText = entry.ctrl.itemMeta(item, entry.sortKey || '') || '' } catch (err) { metaText = '' }
    if (metaText) row.appendChild(el('span', 'dp-lp-row-meta', { textContent: metaText }))
  }
  row.__item = item
  // Never rebuild rows on a selection click, only toggle classes: on iOS Safari the first tap on a
  // freshly created element may not register, so Use would apply the item selected before.
  // Shift-click selects from selectAnchor (last plain click) in rendered order, across groups.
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
      // The shift-clicked row becomes the active item; the anchor stays put so further shift-clicks
      // extend from it.
      entry.selectedItem = item
    } else if (e.ctrlKey || e.metaKey) {
      // Ctrl/Cmd-click toggles this row in the selection; it becomes the anchor for a following
      // shift-click.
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
    // Picking a grouped item records its group as last interacted (for + Group placement).
    if (item.group) entry.lastInteractedGroupPath = item.group
  })
  return row
}

// Renames the group at `path` (its last segment) and everything under it:
// items, empty groups, order list, collapsed state.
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
// Group export box (refreshGroupExportCheckbox): derived tri-state over entry.exportChecked, not
// saved.
// Import merge by name: replaces in place; an incoming `group` wins (empty = ungrouped); no `group`
// key keeps the existing one. New names are appended.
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
// Walks every ancestor group of a changed row/group (never the element itself) so a parent's tri-state
// stays correct at any depth.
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
  // The group's path now: a drag re-parents without re-rendering, so the captured path can be stale.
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
      // Read once before the loop: switching an item re-syncs this checkbox, so re-reading it would
      // switch the rest wrongly.
      const on = gcb.checked
      listPickerGroupItems(entry, livePath()).forEach((it) => entry.ctrl.itemToggle.setOn(it, on))
      refreshListPickerToggles(entry)
    })
    header.appendChild(gcb)
  }
  // Rename only via the Rename button (Ctrl/Cmd-click the header first); clicking the title just
  // collapses.
  const titleSpan = el('span', 'dp-lp-group-title', { textContent: path.split(LP_GROUP_PATH_SEP).pop() })
  header.appendChild(titleSpan)
  const removeBtn = el('button', 'dp-lp-group-remove', { type: 'button', textContent: '×' })
  removeBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    path = livePath()
    // Cascade by path prefix, subgroups included, or a nested group keeps a dangling path and
    // reappears as a hidden wrapper.
    // Read entry.items live: a drag changes membership without re-rendering.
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
      // Ctrl / Cmd-click a group header: pick the group (for Rename / Duplicate) instead of collapsing it
      if (entry.selectedGroups.has(path)) entry.selectedGroups.delete(path)
      else entry.selectedGroups.add(path)
      entry.lastPick = 'group'
      g.classList.toggle('dp-lp-group-selected', entry.selectedGroups.has(path))
      return
    }
    // A plain click also picks the group (for Rename / Duplicate), clears the item selection and still
    // toggles collapse.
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
      // Expanding (not collapsing) counts as interacting with the group.
      entry.lastInteractedGroupPath = path
    }
  })
  return header
}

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
// Reorders by a ctrl.sortOptions entry. Stable; missing values sort last in either direction.
// opt.sortGroups orders by group path first; otherwise each group's items are sorted and groups follow
// their first item.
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
  // Tree of any depth: node = { items, kids: Map(leaf -> node) }, built from item group paths.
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
  // Until the user first presses inside this picker (entry.userTouched), every group renders
  // collapsed.
  if (!entry.userTouched) {
    const addAll = (node, path) => node.kids.forEach((kid, seg) => { const p = path ? path + LP_GROUP_PATH_SEP + seg : seg; entry.collapsedGroups.add(p); addAll(kid, p) })
    addAll(root, '')
  }
  const topOrder = Array.from(root.kids.keys())
  // Apply entry.groupOrder (newest created first): topOrder's first-occurrence order can't rank by
  // recency.
  // Names not listed keep their order, after.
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
    // Derived from entry.items (no DOM query), so safe on a detached subtree.
    if (entry.ctrl.exportable) refreshGroupExportCheckbox(g, entry)
    return g
  }
  orderedTopOrder.forEach((name) => {
    entry.listEl.appendChild(renderGroupNode(name, root.kids.get(name)))
  })
  refreshListPickerToggles(entry)
}

// ctrl.options() returns strings or { value, group } objects; normalize to values + per-value group.
// It is read fresh each time and may throw (TDZ) if called early, hence the try/catch.
function normalizeOptions(ctrl) {
  let raw = []
  // Options: a function or an array of strings or { value, text?, group? }; text is the label shown.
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
// Collapsible grouped dropdown (native <optgroup> can't fold). Expands in-flow so the panel's scroll
// can't clip it;
// groups start collapsed; nesting via LP_GROUP_PATH_SEP. Returns { el, value, setValue };
// onSelect fires only for user picks.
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
  // ctrl.options() can run from displayValue() during the host's restore step, before a binding its
  // closure reads is initialized (temporal dead zone). The error is caught and treated as no options
  // yet; the host's later refreshSelectOptions() call populates for real.
  const { values, groupOf, textOf } = normalizeOptions(ctrl)
  select.innerHTML = ''
  // Grouped values go under a labeled <optgroup>; ungrouped ones stay top-level options in original
  // order.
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
// Runs the panel's own Save programmatically. No-op until initDevPanel() has set it up, or without
// DEV_MODE.
export function saveCurrentSettings() {
  if (saveSettingsRef) return saveSettingsRef()
}
// Sets a control the way a user edit does (device slots, cfg, onChange, hooks) and refreshes its row.
export function setControlValue(key, v) {
  const ctrl = findCtrl(key)
  if (!ctrl) return false
  commit(ctrl, v)
  displayValue(ctrl, v)
  return true
}
// Copies one control's state (all device values, Show in Mobile and Independent flags) onto another,
// for duplicating groups. `fireOnChange` re-runs the target's onChange.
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

// A list of dropdown rows; cfg[key] is an array of option values (pose / sequence names) and Hold
// entries { type: 'hold', percent }. percent is relative to one pose-to-pose transition's duration
// (see resolveTweenSegmentsWithAnchor() in main.js).
function isHoldEntry(val) {
  return !!(val && typeof val === 'object' && val.type === 'hold')
}
function renderMultiSelectRows(entry) {
  const { ctrl, listEl, values } = entry
  listEl.innerHTML = ''
  values.forEach((val, i) => {
    const rowEl = el('div', 'dp-multi-select-row')
    // Reorder starts only from this handle (§12e).
    const handle = el('span', 'dp-ms-row-handle', { textContent: '⠿' })
    if (isHoldEntry(val)) {
      rowEl.classList.add('dp-multi-select-hold-row')
      const label = el('span', 'dp-multi-select-hold-label', { textContent: 'Hold' })
      const percent = typeof val.percent === 'number' && isFinite(val.percent) ? val.percent : 25
      const slider = el('input', null, { type: 'range', min: 0, max: 100, step: 1, value: percent })
      const numInput = el('input', 'dp-num', { type: 'text', value: percent })
      // Click-to-type auto-expanding like every slider here (§12h): typing beyond a bound widens it
      // past the value by 20% of max(|value|, range, 1) instead of clamping (min never below 0).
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
    // Collapsible grouped dropdown (nested groups).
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
  // "+ Hold" sits beside "+ Add".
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
    // A new Hold takes the last Hold's percent (25 for the first).
    const lastHold = entry.values.slice().reverse().find(isHoldEntry)
    const percent = lastHold ? lastHold.percent : 25
    entry.values.push({ type: 'hold', percent })
    commit(ctrl, entry.values.slice())
    renderMultiSelectRows(entry)
  })
  // Same TDZ caveat as plain 'select' (fillSelectOptions' try/catch): this initial render may show 0
  // options per row until the host calls refreshMultiSelectOptions() after its init.
  renderMultiSelectRows(entry)
  // Drag-reorder; on drop, entry.values is rebuilt from the rows (a hold row's value is its .dp-num).
  // Other rows have no <select> (grouped dropdown), so the querySelector('select') branch yields ''.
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
// Call after the underlying option list changes (like refreshSelectOptions() for 'select'):
// re-resolves each row's selection against the fresh list and re-commits the array.
export function refreshMultiSelectOptions(key) {
  const entry = numEls[key]
  if (!entry || entry.type !== 'multi-select') return
  renderMultiSelectRows(entry)
  commit(entry.ctrl, entry.values.slice())
}

export function buildRow(ctrl) {
  // §12j: no descriptive text or tooltips beyond the label. `dp-per-device` is only a marker class on
  // per-device rows (no styling).
  const row = el('div', 'dp-row' + (ctrl.perDevice ? ' dp-per-device' : ''))
  row.dataset.key = ctrl.key
  // Its own class, not 'dp-drag-handle' (reserved for a group's handle): sharing it made grabbing a
  // row handle also satisfy the group-reorder listener's selector (both listen on groupsEl and neither
  // stops propagation), starting a group drag and a row drag together.
  const handle = el('span', 'dp-row-handle', { textContent: '⠿' })
  row.appendChild(handle)
  // A standalone action button has no separate value to label: its own text is the label, so the
  // generic label span is skipped for this type.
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
    // Free-text string value: unrestricted and sized for a real string, unlike a slider's narrow
    // numeric-only `.dp-num` readout.
    const input = el('input', 'dp-text-input', { type: 'text', value: ctrl.def || '' })
    input.addEventListener('input', () => commit(ctrl, input.value))
    row.appendChild(input)
    // A {"min":X,"max":Y} value is edited as two number inputs.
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
    // Selects with host-supplied options (item selectors) get a line naming what is in use, or
    // 'Default'.
    if (typeof ctrl.options === 'function') {
      select._usingLabel = el('div', 'dp-using-label')
      row.appendChild(select._usingLabel)
      updateUsingLabel(select)
    }
    numEls[ctrl.key] = { type: 'select', select }
    // Deliberately doesn't call ctrl.options() here: buildRow() runs inside the host's initDevPanel()
    // call, often while the host is still assigning its own cfg binding from the return value, so an
    // options() closure reading it would hit the temporal dead zone and throw ("Cannot access 'cfg'
    // before initialization"). Every host callback (captureCurrent/onUse/onClick) is likewise stored
    // now and invoked only on a user action. Options stay empty until the host calls
    // refreshSelectOptions() after init.
  } else {
    // slider (default type)
    const slider = el('input', null, { type: 'range', min: ctrl.min, max: ctrl.max, step: ctrl.step, value: ctrl.def })
    // dp-num-primary marks the slider's own value box for Ctrl/Shift multi-select (§12x).
    const numInput = el('input', 'dp-num dp-num-primary', { type: 'text', value: ctrl.def })

    function apply(v) {
      v = parseFloat(v)
      if (isNaN(v)) return
      const mn = parseFloat(slider.min), mx = parseFloat(slider.max)
      if (ctrl.lockRange) {
        // ctrl.lockRange overrides §12h's auto-expand: a typed value beyond the bound clamps to it
        // instead of widening the range.
        v = Math.min(Math.max(v, mn), mx)
      } else {
        // §12h: typing past a bound moves it beyond the value by 20% of max(|value|, range, 1), unless
        // that bound is locked, then clamp.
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

    // Click-to-edit min/max labels on the track. Session-only: Copy/Save store only the value.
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
        // Lock toggle: clamp to this bound instead of expanding. Session-only.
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
    // `apply` is exposed so slider multi-select can batch-set this slider from outside the closure,
    // reusing the same clamp/auto-expand/lock logic.
    numEls[ctrl.key] = { slider, numInput, apply }
  }
  // §12f-1 checkboxes for the uniform control types. Both always exist in the row;
  // refreshRowDisplaysForEditingTab() decides which shows.
  if (isDynamicDeviceCtrl(ctrl)) {
    const visCheckbox = el('input', 'dp-dynamic-device-checkbox', { type: 'checkbox', title: 'Show in Mobile/Landscape' })
    visCheckbox.addEventListener('click', (e) => e.stopPropagation())
    visCheckbox.addEventListener('change', () => {
      devVisibility[ctrl.key] = visCheckbox.checked
      refreshRowDisplaysForEditingTab()
      // Host hook: lets the host react to a visibility change.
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
      // Unchecking snaps this device back to Desktop's current value.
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

// Generic named-item picker (e.g. saved camera views): a scrollable list plus Save/Use/Rename/Delete.
// Save prompts for a name and snapshots state through host ctrl.captureCurrent(); Use calls
// ctrl.onUse(item); Rename updates the name in place, keeping the saved data; Delete removes the item.
// The array (cfg[ctrl.key]) rides the same store/Copy/Save/Reset pipeline as any control value, so
// devPanel.js stays camera-agnostic.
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
  // ctrl.hideUseButton omits Use, for a control whose picked item is applied by a paired select.
  // ctrl.hostManaged: the host owns the items: only organizing, plus Duplicate when ctrl.onDuplicate
  // is given, unless ctrl.buttons lists the buttons (see also ctrl.itemToggle).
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
  // Cross-project export/import, opt-in per control (ctrl.exportable / ctrl.importable). Export copies
  // the CHECKED items (entry.exportChecked) as a JSON array to the clipboard, like Copy Settings.
  // Import reads the clipboard and merges by name (same name overwrites in place, others untouched),
  // never wiping the list.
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
  // ctrl.sortOptions = [{ key, label, get(item), defaultDir?, sortGroups? }]: "Sort by" select +
  // direction button.
  // Reorders once; the order is saved like a drag.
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
    // selectedItem is the one Use / Rename / Overwrite act on; multiSelected (includes it) is what
    // Delete, Duplicate and + Group act on.
    selectedItem: null, multiSelected: new Set(), selectAnchor: null,
    // groupOrder: top-level group names, newest first (pendingGroups only tracks empty ones). Cleared
    // on manual drag.
    groupOrder: [],
    collapsedGroups: new Set(), pendingGroups: [], exportChecked: new Set(),
    selectedGroups: new Set(), // group paths picked with Ctrl / Cmd-click on a header (for Rename / Duplicate)
    lastPick: 'item', // 'item' | 'group': which kind the Rename button acts on
    // Full path of the last-interacted group for + Group with no selection ('' = none).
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
    // Saving under an existing name asks before overwriting instead of adding a second same-named
    // item. Duplicates broke name-based lookups (the Tween group's resolveTweenPoses() resolved to the
    // older one) while Use, which selects by list position, acted on the clicked one.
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
  // Overwrite: re-captures the current state into the selected item, keeping its name and group, with
  // no prompt.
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
    // Deletes every selected item (Shift / Ctrl multi-select) plus the clicked one.
    const targets = entry.items.filter((it) => entry.multiSelected.has(it) || it === entry.selectedItem)
    if (!targets.length) return
    if (targets.length > 1 && !confirm('Delete ' + targets.length + ' items (' + targets.slice(0, 6).map((it) => it.name).join(', ') + (targets.length > 6 ? ', ...' : '') + ')?')) return
    // A host veto (e.g. the model in use) spares just that item.
    const removedItems = targets.filter((it) => !(ctrl.onBeforeDelete && ctrl.onBeforeDelete(it, deleteBtn) === false))
    if (!removedItems.length) return
    const goneSet = new Set(removedItems)
    entry.items = entry.items.filter((it) => !goneSet.has(it))
    entry.selectedItem = null
    // Clear multi-select so a later + Group can't silently regroup leftovers.
    entry.multiSelected = new Set()
    entry.selectAnchor = null
    commit(ctrl, entry.items)
    renderListPickerRows(entry)
    if (ctrl.onDeleted) removedItems.forEach((it) => ctrl.onDeleted(it))
  })
  // + Group: selected items are moved (not copied) into the new group, else it starts empty; a
  // top-level one is listed first (entry.groupOrder). An empty group doesn't survive a reload.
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
    // Placement: with a selection, nest under the first selected item's group; otherwise under
    // lastInteractedGroupPath if it still exists, else the top of the top level. entry.groupOrder only
    // ranks top-level names.
    // Groups are flat path strings, so "before the selected item" can't apply.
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
      // Export keeps .group (full path, empty = ungrouped) so import rebuilds the groups;
      // ctrl.exportTransform may convert items.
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
      // Same-name overwrites, the rest is untouched. ctrl.importTransform (optional) converts an
      // incoming item first.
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
  // Drag items and groups (any depth, never into itself). Attach once here: listEl survives
  // re-renders, so listeners would stack. Group drags need the DOM resync too, since members' paths
  // change.
  setupReorder(listEl, 'dp-lp-group', 'dp-lp-group-handle', (item) => {
    // Any group body at any depth, except the dragged group's own.
    const allBodies = Array.from(listEl.querySelectorAll('.dp-lp-group-body')).filter((b) => !item.contains(b))
    return [listEl, ...allBodies]
  }, () => syncListPickerFromDom(entry))
  setupReorder(listEl, 'dp-list-picker-row', 'dp-lp-row-handle',
    () => Array.from(listEl.querySelectorAll('.dp-lp-group-body, .dp-lp-ungrouped-body')),
    () => syncListPickerFromDom(entry), null, null, (item) => {
      // Dragging a row that is part of a multi-selection moves them all; an unselected row moves
      // alone.
      if (entry.multiSelected.size <= 1 || !entry.multiSelected.has(item.__item)) return [item]
      const ordered = Array.from(listEl.querySelectorAll('.dp-list-picker-row'))
      return ordered.filter((r) => entry.multiSelected.has(r.__item))
    })
}

// Opens an inline rename editor in place of `displayEl`'s text (a group's title span or a row's
// label). `key` is the stable identity the override is stored under (a group's original title or a
// control's .key); `originalText` is shown/restored when no override is set. Enter commits; Escape (or
// blur with no real change) reverts.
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

// Set or clear (null) a saved rename from code; doesn't touch the DOM, call applyTextOverrides()
// after.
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

// Builds one group's DOM shell: drag handle, arrow, title, lock icon and an empty body. Shared by
// buildDevPanel(), addCustomGroup() and applyOrder() (recreating a user-made group on restore).
// Lock = `dp-group-locked` class, saved like `collapsed` and cascaded to nested groups. It stops the
// rows and subgroups inside from being dragged, not moving the group as a whole.
function syncGroupLockIcon(g, icon) {
  const locked = g.classList.contains('dp-group-locked')
  icon.textContent = locked ? '🔒' : '🔓'
  icon.title = locked ? 'Locked -- click to unlock' : 'Unlocked -- click to lock'
}
// Collapsible header for a log box, independent of the group's collapse. Exported for main.js's
// hand-built logs.
export function makeLogBoxCollapsible(logEl, label) {
  const header = el('div', 'dp-log-box-header', { textContent: '▼ ' + label })
  logEl.parentElement.insertBefore(header, logEl)
  header.addEventListener('click', () => {
    const collapsed = logEl.classList.toggle('dp-log-collapsed')
    header.textContent = (collapsed ? '▶ ' : '▼ ') + label
  })
  return header
}
// Records the group last interacted with, for Add Group placement.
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
    // Lock / unlock cascades to every nested group.
    g.querySelectorAll('.dp-group').forEach((sub) => {
      sub.classList.toggle('dp-group-locked', nowLocked)
      const subIcon = sub.querySelector(':scope > .dp-group-header .dp-group-lock-icon')
      if (subIcon) syncGroupLockIcon(sub, subIcon)
    })
  })
  // Also stops pointerdown so a click on the icon is never read as the start of a drag; the group drag
  // is armed by .dp-drag-handle, but the icon sits in the same header row.
  lockIcon.addEventListener('pointerdown', (e) => e.stopPropagation())
  // Group cascade boxes: write-through only, no stored state (works for custom and dragged groups).
  // refreshGroupCascadeChrome() sets their visibility and check state.
  const visCascadeCheckbox = el('input', 'dp-group-cascade-checkbox', { type: 'checkbox', title: 'Show in Mobile/Landscape (whole group)' })
  visCascadeCheckbox.style.display = 'none'
  visCascadeCheckbox.addEventListener('click', (e) => e.stopPropagation())
  visCascadeCheckbox.addEventListener('change', () => {
    forEachVisibilityDescendant(g, (ctrl) => { devVisibility[ctrl.key] = visCascadeCheckbox.checked })
    refreshRowDisplaysForEditingTab()
    // null: many controls changed at once.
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
  // Undock pops this group into its own floating panel and docks it back into place. Session-only.
  // Header order: checkboxes, undock, lock (far right).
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
    // A gate row moved into this header has its own checkbox: its click must not toggle collapse.
    if (e.target.closest('.dp-group-gate-row')) return
    if (textEditModeEnabled) { openTextEditFor(titleText, title, title); return }
    g.classList.toggle('collapsed')
    // Only expanding counts as interaction.
    if (!g.classList.contains('collapsed')) recordDevGroupInteraction(g)
  })
  g.appendChild(h)
  g.appendChild(gb)
  g._visCascadeCheckbox = visCascadeCheckbox
  g._undockBtn = undockBtn
  g._indepCascadeCheckbox = indepCascadeCheckbox
  return g
}
// Group element -> {panel, parent, nextSibling, btn}. Docking moves the same DOM nodes back to their
// exact position.
const undockedGroups = new Map()
// Floating panel for an undocked group; reuses initPanelDrag(), initResizeHandles() and the main
// panel's classes.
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
// Call before reading panel structure: an undocked group is outside #dpGroups and would be missed.
// Undock is never saved.
function dockAllUndockedGroups() {
  Array.from(undockedGroups.keys()).forEach((g) => {
    const entry = undockedGroups.get(g)
    if (entry) toggleGroupUndock(g, entry.btn)
  })
}

// Calls fn(ctrl) for every dynamic-device control in group g, any depth.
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
// Cascade box shows only if the group has a qualifying control and the tab matches (visibility on
// Desktop, independence on Mobile/Landscape); state is computed from children.
function refreshGroupCascadeChrome(g) {
  const onDesktop = editingDevice === 'desktop'
  const ctrls = []
  forEachDynamicDeviceDescendant(g, (ctrl) => ctrls.push(ctrl))
  const visCtrls = []
  forEachVisibilityDescendant(g, (ctrl) => visCtrls.push(ctrl))
  const vis = g._visCascadeCheckbox
  const indep = g._indepCascadeCheckbox
  // A group with every checkable setting hidden is hidden entirely off Desktop, even if it has rows
  // the boxes can't cover.
  // Read by refreshEmptyGroupVisibility().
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
  // Keeps undock + lock right-aligned: with no cascade box shown, the undock arrow takes the auto left
  // margin.
  const anyCheckbox = (vis && vis.style.display !== 'none') || (indep && indep.style.display !== 'none')
  if (g._undockBtn) g._undockBtn.style.marginLeft = anyCheckbox ? '' : 'auto'
}

// "+ Add Group". The default name must be unique across ALL groups at any depth: a new group can be
// dragged nested, and two groups sharing a key can't be told apart by applyOrder() on reload.
function addCustomGroup(groupsEl) {
  const existing = new Set(Array.from(groupsEl.querySelectorAll('.dp-group')).map((g) => g.dataset.key))
  let name = 'New Group'
  let n = 2
  while (existing.has(name)) { name = 'New Group (' + n + ')'; n++ }
  const g = createGroupElement(name)
  groupsEl.appendChild(g)
  g.scrollIntoView({ behavior: 'smooth', block: 'center' })
  // Returned so the Add Group button can move the current selection into it.
  return g
}
// forgetControlsWithPrefix() removes every trace of controls named prefix + uppercase suffix.
// It undoes renderDynamicGroup(), which appends a live group at runtime: it pushes the spec into
// devGroups (everything iterates that) and seeds values from the last restore before falling back to
// def.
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
  // A seedFrom group is a freshly added copy (never passed on page-load restore): the source's current
  // values and Show/Independent flags win over saved ones, so a reused trigger number doesn't revive
  // old settings.
  const fresh = !!groupSpec.seedFrom
  groupSpec.controls.forEach((c) => {
    if (cfg[c.key] !== undefined && !fresh) return
    // Optional groupSpec.seedFrom(ctrl) names a control to copy: its current value is taken on every
    // device. With no source value, a restored value wins, then def.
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
  // Refresh only this group's controls; the whole-panel pass runs now or once at endDynamicBatch().
  groupSpec.controls.forEach(refreshRowDisplayForCtrl)
  if (dynamicBatchDepth > 0) dynamicBatchDirty = true
  else refreshGroupChromeAll()
  return g
}

// Pointer drag-reorder for groups and rows. getTargets is re-read per drag (new groups work);
// siblingSelector lets rows and groups interleave; getMoveGroup drags several items, keeping their
// relative order.
function setupReorder(container, itemClass, handleClass, getTargets, onDrop, isLocked, siblingSelector, getMoveGroup) {
  let dragEl = null
  let dragSet = []
  container.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.' + handleClass)
    if (!handle) return
    const item = handle.closest('.' + itemClass)
    if (!item) return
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
      // Picks the SMALLEST matching container, not the first: a nested group's body sits inside its
      // parent's, so the pointer is over both, and the first match would make nested targets
      // unreachable.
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
      // `:scope > ` must prefix EVERY comma part, or the later ones match anywhere in the document.
      // see CLAUDE.md § Gotchas ("only scopes the FIRST comma-branch")
      const siblings = siblingSelector
        ? Array.from(targetContainer.querySelectorAll(siblingSelector.split(',').map((s) => ':scope > ' + s.trim()).join(', '))).filter((c) => !dragSet.includes(c))
        : Array.from(targetContainer.children).filter((c) => c.classList.contains(itemClass) && !dragSet.includes(c))
      let placed = false
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect()
        // Re-inserting dragSet one at a time in captured order keeps that order: each insert lands
        // right after the previous one and before `sib`.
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
      // Optional: lets a caller whose data isn't just DOM order (the list-picker's items array plus
      // per-item group) resync from the DOM once a drag completes.
      if (dropped && onDrop) onDrop(dropped)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  })
}

// Built-in groups start locked against dragging; only a default, a saved `locked` value overrides it.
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
  // Empty container only: buildDevPanel() can't reach initDevPanel()'s locals (calling
  // refreshHotkeysListSubgroup() here throws and aborts the panel build). initDevPanel() fills it.
  // see CLAUDE.md § Gotchas ("inside `buildDevPanel()` that called")
  if (!isTouchCapableDevice()) {
    const seqRow = groupsEl.querySelector('.dp-row[data-key="dp_hotkeySequenceWindowMs"]')
    if (seqRow && !document.getElementById('dpHotkeysListContainer')) {
      const listContainer = el('div', null, { id: 'dpHotkeysListContainer' })
      seqRow.insertAdjacentElement('afterend', listContainer)
      // Read-only list of the built-in hotkeys; mirrors the key handlers in initDevPanel(), so update
      // both together.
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
  // Groups and rows can be dropped into any group body at any depth, except a group into itself or its
  // descendants (circular). siblingSelector interleaves groups and rows, matching captureGroup() /
  // applyOrder().
  setupReorder(groupsEl, 'dp-group', 'dp-drag-handle', (item) => {
    const allBodies = Array.from(groupsEl.querySelectorAll('.dp-group > .dp-group-body'))
      .filter((b) => !item.contains(b.closest('.dp-group')))
    return [groupsEl, ...allBodies]
  }, undefined, (item) => {
    // A subgroup inside a locked ancestor is frozen from being dragged out, like a row. Walks ancestor
    // groups only, never the item's own lock state, so a directly locked group still moves as a whole.
    let grp = item.parentElement ? item.parentElement.closest('.dp-group') : null
    while (grp) {
      if (grp.classList.contains('dp-group-locked')) return true
      grp = grp.parentElement ? grp.parentElement.closest('.dp-group') : null
    }
    return false
  }, '.dp-group, .dp-row')
  // Cross-group: the list of every group body (top-level and nested; the selector isn't
  // :scope-restricted) is recomputed at the start of each drag, so groups added, removed, nested or
  // restored since the last drag are current.
  setupReorder(groupsEl, 'dp-row', 'dp-row-handle', () => Array.from(groupsEl.querySelectorAll('.dp-group-body')), null,
    (item) => { const grp = item.closest('.dp-group'); return !!(grp && grp.classList.contains('dp-group-locked')) },
    '.dp-group, .dp-row')
}

// Default nesting of the built-in "Dev Panel" group, modelled on TEMPLATE_DEV_PANEL.html. Runs before
// AND after resetSettings(), since an older saved order flattens it; only rows left directly in the
// group are moved, and same-titled subgroups are reused.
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

// Like organizeDevPanelSubgroups(), for a project group: move its rows into the named subgroups in
// `subgroupSpecs` ([{title, keys}]), so this engine needs no project-specific names.
// Idempotent; initDevPanel() calls it again after resetSettings(), whose saved order can flatten them.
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

// Extra clamp margin from the left/right viewport edge, mobile only: keeps the panel's drag/resize
// hit-zones off the screen edge, where an OS edge-swipe-back gesture can steal a touch before it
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
    // Recovery for a dropped gesture (a touch-drag whose pointerup/cancel never arrived, e.g. an iOS
    // gesture-recognizer interruption); otherwise `dragging` stays stuck true.
    if (e.buttons === 0) { end(e); return }
    // Clamp against the panel's current rendered size (not a fixed sliver), re-read every move, so
    // every edge and resize corner stays reachable in the viewport. Math.max(margin, ...) on the bound
    // degrades gracefully when the panel is larger than the viewport (mobile): it clamps to the margin
    // instead of going negative.
    const rect = panel.getBoundingClientRect()
    const mx = edgeMarginX()
    const maxLeft = Math.max(mx, window.innerWidth - rect.width - mx)
    const maxTop = Math.max(0, window.innerHeight - rect.height)
    panel.style.left = Math.max(mx, Math.min(maxLeft, startLeft + (e.clientX - startX))) + 'px'
    panel.style.top = Math.max(0, Math.min(maxTop, startTop + (e.clientY - startY))) + 'px'
  })
  header.addEventListener('pointerup', end)
  header.addEventListener('pointercancel', end)
  // Fires when the browser/OS revokes pointer capture for any reason (e.g. a native gesture recognizer
  // stepping in mid-touch): a more direct signal than pointerup/pointercancel, which may never arrive.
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
      // Clears the CSS max-height:88vh once the user starts resizing: at that cap it overrides any
      // inline height set here, so growing taller (n/s and corners) would do nothing. The math below
      // clamps height to window.innerHeight itself.
      panel.style.maxHeight = 'none'
    })
    handle.addEventListener('pointermove', (e) => {
      if (!active) return
      // Recovery for a dropped gesture, as in initPanelDrag().
      if (e.buttons === 0) { end(e); return }
      const mx = edgeMarginX()
      const dx = e.clientX - sx, dy = e.clientY - sy
      let { left, top, width, height } = startRect
      const minW = 220, minH = 140
      if (dir.includes('e')) width = Math.max(minW, Math.min(window.innerWidth - left - mx, startRect.width + dx))
      if (dir.includes('s')) height = Math.max(minH, Math.min(window.innerHeight - top, startRect.height + dy))
      // 'w'/'n' grow the panel from the opposite edge. Unclamped, left/top would track the cursor past
      // 0 and push that edge and its resize corners off-screen, so available growth is clamped to the
      // room left before 0, keeping left/top >= 0.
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
      // Defense in depth: the w/n branches should keep left/top in range algebraically, but clamp
      // explicitly anyway (like initPanelDrag's move handler): left has been seen going negative
      // off-screen.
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

// Capture a group's key, collapsed state and contents, recursively (:scope = own children only).
// `items` keeps rows and subgroups in real DOM order. Keep the output small (Vercel 4.5 MB request
// limit): no duplicate `subgroups` copy, and host-rebuilt groups are recorded without contents.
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
  // A GLOBAL map, not per group: a row saved under a group other than its original (the user dragged
  // it there) must be found wherever it currently is in the DOM.
  const rowsByKey = {}
  groupsEl.querySelectorAll('.dp-row[data-key]').forEach((r) => { rowsByKey[r.dataset.key] = r })
  // Saved layouts can hold two groups with the same key. Each DOM group is claimed once per restore,
  // so duplicates are not merged into one.
  const usedGroupEls = new Set()
  // appendChild moves an element to the end, so children missing from the saved order (new controls)
  // would end up first. Append them after the saved ones.
  // see CLAUDE.md § Gotchas ("appendUntouchedChildren()")
  function appendUntouchedChildren(container, touched) {
    Array.from(container.children).forEach((child) => {
      if (!touched.has(child)) container.appendChild(child)
    })
  }
  // Place one saved group and, recursively, its subgroups into parentContainer.
  function placeGroup(savedGroup, parentContainer) {
    // Search the whole panel (the group may have moved), skipping elements already claimed this pass.
    let groupEl = Array.from(groupsEl.querySelectorAll(`.dp-group[data-key="${CSS.escape(savedGroup.key)}"]`)).find((el) => !usedGroupEls.has(el))
    if (!groupEl) {
      // No unclaimed element with this key (e.g. a user-created group): make a fresh one.
      groupEl = createGroupElement(savedGroup.key)
    }
    usedGroupEls.add(groupEl)
    parentContainer.appendChild(groupEl)
    // The caller marks exactly this element as touched; a re-lookup by key could hit a duplicate.
    groupEl.classList.toggle('collapsed', !!savedGroup.collapsed)
    groupEl.classList.toggle('dp-group-locked', !!savedGroup.locked)
    const lockIcon = groupEl.querySelector(':scope > .dp-group-header > .dp-group-lock-icon')
    if (lockIcon) syncGroupLockIcon(groupEl, lockIcon)
    const groupBody = groupEl.querySelector('.dp-group-body')
    // Restore in the interleaved `items` order; older saves have only `settings` then `subgroups`.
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
  // A control missing from the saved layout can name `placeAfter: '<sibling key>'` to be moved right
  // after that sibling instead of landing at the end of its group.
  const savedStrings = new Set()
  ;(function collect(o) { if (typeof o === 'string') savedStrings.add(o); else if (Array.isArray(o)) o.forEach(collect); else if (o && typeof o === 'object') Object.values(o).forEach(collect) })(order)
  Object.keys(rowsByKey).forEach((key) => {
    const ctrl = findCtrl(key)
    if (!ctrl || !ctrl.placeAfter || savedStrings.has(key)) return
    const row = rowsByKey[key], anchor = rowsByKey[ctrl.placeAfter]
    if (row && anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor.nextSibling)
  })
}

// Load saved per-device values and run onChange once per control for the real device (no commit()).
// `skipKeys` are left untouched: even re-running a camera slider's onChange moves the camera.
// isApplyingPanelState() is true meanwhile, so hosts can ignore these as non-user edits.
let applyingStoredDepth = 0
let applyErrorLogged = false
export function isApplyingPanelState() { return applyingStoredDepth > 0 }
// Run once after the outermost apply, before row displays refresh: hosts defer per-control UI
// refreshes while isApplyingPanelState() and do them here. The flag is cleared while they run.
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
        // One throwing handler (e.g. a control rebuilt mid-apply) must not abort the whole apply.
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
// Batch for renderDynamicGroup(): refresh only each new group's controls and do the whole-panel chrome
// pass once at the end (refreshing everything per group is quadratic).
let dynamicBatchDepth = 0
let dynamicBatchDirty = false
export function beginDynamicBatch() { dynamicBatchDepth++ }
export function endDynamicBatch() {
  if (dynamicBatchDepth > 0) dynamicBatchDepth--
  if (dynamicBatchDepth === 0 && dynamicBatchDirty) { dynamicBatchDirty = false; refreshGroupChromeAll() }
}
// Hide groups with no visible row or subgroup on Mobile/Landscape, deepest first. Computed from the
// DOM each time. Toggle a class, not style.display, which hosts also write.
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
      // `alwaysVisible` groups (no per-device rows, e.g. Saved Dev Settings) are never hidden as
      // empty.
      if (g.dataset.hideOnDevices === '1') { g.classList.add('dp-group-hidden-empty'); return } // the host switched the group off for Mobile / Landscape (Loading Preview > Layout: Show Layout In Mobile / Landscape)
      if (g.dataset.alwaysVisible === '1') { g.classList.remove('dp-group-hidden-empty'); return }
      const hasVisibleRow = !!Array.from(body.children).find((child) => child.classList.contains('dp-row') && !child.classList.contains('dp-row-device-hidden'))
      const hasVisibleSubgroup = !!Array.from(body.children).find((child) => child.classList.contains('dp-group') && !child.classList.contains('dp-group-hidden-empty'))
      g.classList.toggle('dp-group-hidden-empty', !!g._allVisOff || (!hasVisibleRow && !hasVisibleSubgroup))
    })
}

// Hide the row on Mobile/Landscape when its "Show in Mobile/Landscape" box is off, and show the
// checkbox that fits the tab. Use a CSS class, not row.style.display: host visibility logic writes
// that, and the later write would undo the other.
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

// Optional remote-save tier (CLAUDE.md §12l): `initDevPanel(groups, { remoteSave: { endpoint, secret }
// })` sends Save/Reset through api/save-settings.js (GitHub) instead of localStorage, with no silent
// fallback.
// Panel geometry goes to both localStorage and the file.
// Save GET-merges before POSTing: fields only the file has are kept, and `values` is merged per device
// so a page running older code can't delete newer settings.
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
  // Send every snapshot field: a hand-picked subset silently reverts the rest to the remote file's
  // values. Only fields the snapshot lacks come from `base`.
  const merged = { ...base, ...snapshot }
  // `values` is merged per device: a page running older code must not delete newer settings, so keys
  // it lacks are kept unless remoteSave.keepStaleKey says they belong to something deleted.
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
  // panelGeometry is per device class: keep the devices this save did not touch.
  // see CLAUDE.md § Gotchas ("panelGeometry[deviceClass]")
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

// Used only by the boot-time restore fetch (resetSettings()'s opts.remoteSave branch), not by the Save
// GET-merge-POST, which shows its own "Save failed" flash; retrying that silently would hide a real
// failure.
// Retries with exponential backoff (500 ms doubling to a 10 s cap) forever: a flaky mobile connection
// can outlast any fixed attempt count, and an idle tab retrying costs nothing. The app renders at once
// with the shipped defaults in `cfg`; when a fetch succeeds, applyStoredValues() swaps the real
// settings in.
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

// While collapsed, save the expanded height plus `collapsed`, not the header-high box;
// applyPanelGeometry() restores that state.
function getPanelGeometry(panel) {
  const r = panel.getBoundingClientRect()
  const collapsed = panel.classList.contains('dp-collapsed')
  const eh = collapsed ? parseFloat(panel.dataset.expandedHeight) : NaN
  return { left: r.left, top: r.top, width: r.width, height: eh > 0 ? eh : r.height, collapsed }
}

// Never trust saved geometry: a stale per-device value can put the panel off screen or make it
// degenerate, which looks like a missing panel and throws nothing. Clamp so the title bar stays
// grabbable.
function applyPanelGeometry(panel, geom, applyCollapse = false) { // applyCollapse: only the settings restore (resetSettings) puts the collapsed state back; Undo / Use leave it as the user has it
  if (!geom) return
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024
  const vh = window.innerHeight || document.documentElement.clientHeight || 768
  const minW = 220, minH = 140, visibleStripPx = 60
  // On a narrow viewport keep the whole panel inside the edge margin: at the screen edge an OS
  // edge-swipe steals the touch.
  const mx = vw < 768 ? MOBILE_EDGE_GESTURE_MARGIN_PX : 0
  const width = Math.min(Math.max(geom.width || minW, minW), Math.max(vw - 20 - 2 * mx, minW))
  const height = Math.min(Math.max(geom.height || minH, minH), Math.max(vh - 20, minH))
  const left = mx > 0
    ? Math.max(mx, Math.min(geom.left ?? mx, vw - width - mx))
    : Math.min(Math.max(geom.left ?? 0, visibleStripPx - width), vw - visibleStripPx)
  const top = Math.min(Math.max(geom.top ?? 0, 0), Math.max(vh - visibleStripPx, 0))
  // Expand first so the size is set on the expanded panel; old saves have no `collapsed` flag.
  if (applyCollapse && geom.collapsed !== undefined && panel._setCollapsed) panel._setCollapsed(false)
  panel.style.right = 'auto'
  panel.style.left = left + 'px'
  panel.style.top = top + 'px'
  panel.style.width = width + 'px'
  panel.style.maxHeight = 'none' // see initResizeHandles' pointerdown for why
  panel.style.height = height + 'px'
  if (applyCollapse && geom.collapsed && panel._setCollapsed) panel._setCollapsed(true)
}

// ================================================================
// ANNOTATION MODE -- ported from MAUVEJAUNE's prototype (DevAnnotations.tsx)
// via .claude/TEMPLATE_DEV_PANEL.html's own vanilla-JS port (CLAUDE.md
// S12v). A dev-only page markup tool: pick a tool (Box/Dot/Arrow), draw
// directly on the page, type a comment into the box that appears, then
// "Copy Notes" the whole page's annotations as JSON to paste to Claude.
//
// This project has NO separate floating "DEV" toggle button -- the
// panel itself (.dp-panel) is always built in the DOM once DEV_MODE is
// on, shown/hidden only via the D key (see the keydown handler further
// down in initDevPanel()). So "place the annotation button adjacent to
// the Dev Panel Button" has no literal target here; the icon toggle
// below sits alone at the standard bottom-right corner (same
// bottom/right convention every other floating dev-only control in
// this ecosystem uses) rather than next to a button that doesn't exist.
//
// Deliberately NOT ported: MAUVEJAUNE's own "Claude archive" auto-pickup
// (a fetch of a project-authored JSON file reconciling already-applied
// annotations) -- out of scope, same as the template's own port. The
// `reply` field is kept for display only.
// ----------------------------------------------------------------
const ANNO_STORE_KEY = 'devAnnotations'
const ANNO_DEFAULT_COLOR = '#ff2d55'
const ANNO_DEFAULT_TEXT_COLOR = '#1c1c1c'
let annoUI = { on: false, tool: null, color: ANNO_DEFAULT_COLOR, textColor: ANNO_DEFAULT_TEXT_COLOR, selected: null, list: [] }
let annoSaveTimer = null
let annoToolbarEl = null, annoLayerEl = null, annoToolbarPos = null

function annoPageKey() {
  if (typeof window.DEV_ANNOTATION_PAGE_KEY === 'function') {
    try { return String(window.DEV_ANNOTATION_PAGE_KEY()) } catch (e) { /* fall through to the default below */ }
  }
  return location.pathname + (location.hash || '')
}
function annoReadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(ANNO_STORE_KEY) || '')
    if (s && typeof s === 'object' && s.pages) return s
  } catch (e) { /* none yet */ }
  return { v: 1, pages: {} }
}
function annoWritePage(list) {
  const s = annoReadStore()
  const page = annoPageKey()
  if (list.length) s.pages[page] = list; else delete s.pages[page]
  localStorage.setItem(ANNO_STORE_KEY, JSON.stringify(s))
}
function annoPersist() {
  clearTimeout(annoSaveTimer)
  const list = annoUI.list
  annoSaveTimer = setTimeout(() => annoWritePage(list), 250)
}
function annoSetList(list) { annoUI.list = list; annoPersist(); annoRenderLayer(); annoRenderToolbar() }
function annoPatch(id, p) { annoSetList(annoUI.list.map((a) => (a.id === id ? Object.assign({}, a, p) : a))) }
function annoRemove(id) {
  const wasSelected = annoUI.selected === id
  annoUI.list = annoUI.list.filter((a) => a.id !== id)
  if (wasSelected) annoUI.selected = null
  annoPersist(); annoRenderLayer(); annoRenderToolbar()
}
function annoNewId() { return 'a' + Math.random().toString(36).slice(2, 9) }

function annoResizeHandle(left, top, color, startDrag) {
  const h = el('div', null, { style: 'position:absolute;left:' + (left - 7) + 'px;top:' + (top - 7) + 'px;width:14px;height:14px;border-radius:3px;background:#f5f0e1;border:2px solid ' + color + ';cursor:nwse-resize;pointer-events:auto;' })
  h.addEventListener('pointerdown', startDrag('resize'))
  return h
}

function annoBuildShape(a, n, live, selected, startDrag) {
  const ev = live ? 'auto' : 'none'
  const container = el('div', null, { style: 'position:absolute;left:0;top:0;' })
  const selOutline = selected ? 'outline:2px dashed #f5f0e1;outline-offset:3px;' : ''
  if (a.type === 'box') {
    const box = el('div', null, { style: 'position:absolute;left:' + a.x + 'px;top:' + a.y + 'px;width:' + a.w + 'px;height:' + a.h + 'px;border:3px solid ' + a.color + ';background:' + a.color + '1F;border-radius:4px;pointer-events:' + ev + ';cursor:' + (live ? 'move' : 'default') + ';' + selOutline })
    box.addEventListener('pointerdown', startDrag('move'))
    container.appendChild(box)
    if (selected && live) container.appendChild(annoResizeHandle(a.x + a.w, a.y + a.h, a.color, startDrag))
  } else if (a.type === 'dot') {
    const dot = el('div', null, { style: 'position:absolute;left:' + (a.x - 11) + 'px;top:' + (a.y - 11) + 'px;width:22px;height:22px;border-radius:50%;background:' + a.color + ';border:2px solid #f5f0e1;color:#f5f0e1;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;pointer-events:' + ev + ';cursor:' + (live ? 'move' : 'default') + ';' + selOutline, textContent: n || '' })
    dot.addEventListener('pointerdown', startDrag('move'))
    container.appendChild(dot)
  } else {
    const len = Math.hypot(a.w, a.h) || 1
    const ux = a.w / len, uy = a.h / len
    const hx = a.w - ux * 14, hy = a.h - uy * 14
    const headPts = a.w + ',' + a.h + ' ' + (hx - uy * 7) + ',' + (hy + ux * 7) + ' ' + (hx + uy * 7) + ',' + (hy - ux * 7)
    const svgNS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNS, 'svg')
    svg.setAttribute('width', '1'); svg.setAttribute('height', '1')
    svg.style.cssText = 'position:absolute;left:' + a.x + 'px;top:' + a.y + 'px;overflow:visible;pointer-events:none;'
    const line = document.createElementNS(svgNS, 'line')
    line.setAttribute('x1', '0'); line.setAttribute('y1', '0'); line.setAttribute('x2', String(hx)); line.setAttribute('y2', String(hy))
    line.setAttribute('stroke', a.color); line.setAttribute('stroke-width', '4'); line.setAttribute('stroke-linecap', 'round')
    svg.appendChild(line)
    const poly = document.createElementNS(svgNS, 'polygon')
    poly.setAttribute('points', headPts); poly.setAttribute('fill', a.color)
    svg.appendChild(poly)
    const hit = document.createElementNS(svgNS, 'line')
    hit.setAttribute('x1', '0'); hit.setAttribute('y1', '0'); hit.setAttribute('x2', String(a.w)); hit.setAttribute('y2', String(a.h))
    hit.setAttribute('stroke', 'transparent'); hit.setAttribute('stroke-width', '16')
    hit.style.pointerEvents = ev; hit.style.cursor = live ? 'move' : 'default'
    hit.addEventListener('pointerdown', startDrag('move'))
    svg.appendChild(hit)
    if (selected && live) {
      const c = document.createElementNS(svgNS, 'circle')
      c.setAttribute('cx', '0'); c.setAttribute('cy', '0'); c.setAttribute('r', '6')
      c.setAttribute('fill', '#f5f0e1'); c.setAttribute('stroke', a.color); c.setAttribute('stroke-width', '2')
      svg.appendChild(c)
    }
    container.appendChild(svg)
    if (selected && live) container.appendChild(annoResizeHandle(a.x + a.w, a.y + a.h, a.color, startDrag))
    if (n > 0) container.appendChild(el('div', null, { style: 'position:absolute;left:' + (a.x - 9) + 'px;top:' + (a.y - 9) + 'px;width:18px;height:18px;border-radius:50%;background:' + a.color + ';color:#f5f0e1;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;pointer-events:none;', textContent: String(n) }))
  }
  return container
}

function annoBuildAnnoView(a, n, live) {
  const wrap = document.createDocumentFragment()
  const selected = annoUI.selected === a.id
  const startDrag = (kind) => (e) => {
    if (!annoUI.on) return
    e.stopPropagation()
    annoUI.selected = a.id
    let last = { x: e.clientX + window.scrollX, y: e.clientY + window.scrollY }
    const mv = (ev) => {
      const np = { x: ev.clientX + window.scrollX, y: ev.clientY + window.scrollY }
      const dx = np.x - last.x, dy = np.y - last.y
      last = np
      const cur = annoUI.list.find((q) => q.id === a.id)
      if (!cur) return
      if (kind === 'move') annoPatch(a.id, { x: cur.x + dx, y: cur.y + dy, lx: cur.lx + dx, ly: cur.ly + dy })
      else if (kind === 'label') annoPatch(a.id, { lx: cur.lx + dx, ly: cur.ly + dy })
      else annoPatch(a.id, a.type === 'box' ? { w: Math.max(20, cur.w + dx), h: Math.max(20, cur.h + dy) } : { w: cur.w + dx, h: cur.h + dy })
    }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', up)
    annoRenderLayer()
  }
  wrap.appendChild(annoBuildShape(a, n, live, selected, startDrag))
  const box = el('div', 'dp-anno-comment', { style: 'position:absolute;left:' + a.lx + 'px;top:' + a.ly + 'px;width:210px;pointer-events:' + (live ? 'auto' : 'none') + ';' })
  box.setAttribute('data-anno-id', a.id)
  box.addEventListener('pointerdown', () => { if (live) { annoUI.selected = a.id; annoRenderLayer() } })
  if (selected && live) {
    const head = el('div', null, { style: 'display:flex;align-items:center;gap:6px;background:#1c1c1c;color:#f5f0e1;border-radius:6px 6px 0 0;padding:2px 6px;font-size:11px;' })
    const grip = el('span', null, { style: 'cursor:move;flex:1;user-select:none;', textContent: '\u2820 #' + n + ' ' + a.type })
    grip.title = 'Drag to move the comment'
    grip.addEventListener('pointerdown', startDrag('label'))
    head.appendChild(grip)
    const del = el('button', null, { type: 'button', textContent: 'Delete', title: 'Delete this annotation', style: 'background:#c82828;color:#f5f0e1;border:none;border-radius:4px;padding:0 6px;font-size:11px;cursor:pointer;' })
    del.addEventListener('click', () => annoRemove(a.id))
    head.appendChild(del)
    box.appendChild(head)
  }
  const ta = el('textarea', null, { value: a.text, readOnly: !live, placeholder: 'Type a comment...', rows: 1, style: 'display:block;width:100%;resize:none;overflow:hidden;background:#f5f0e1;color:' + a.textColor + ';border:2px solid ' + a.color + ';border-radius:' + (selected && live ? '0 0 6px 6px' : '6px') + ';padding:4px 6px;font-size:13px;line-height:1.3;font-family:inherit;outline:none;box-sizing:border-box;pointer-events:' + (live ? 'auto' : 'none') + ';' })
  const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px' }
  ta.addEventListener('input', () => { annoPatch(a.id, { text: ta.value }); grow() })
  ta.addEventListener('focus', () => { if (live) { annoUI.selected = a.id; annoRenderLayer() } })
  box.appendChild(ta)
  setTimeout(grow, 0)
  if (a.reply) {
    const reply = el('div', null, { style: 'background:#fff3c4;color:#5a4300;border:2px solid #c48a3f;border-radius:6px;padding:4px 6px;font-size:12px;margin-top:3px;white-space:pre-wrap;' })
    reply.innerHTML = '<b>Claude:</b> '
    reply.appendChild(document.createTextNode(a.reply))
    box.appendChild(reply)
  }
  wrap.appendChild(box)
  return wrap
}

function annoRenderDragGhost(layer, d) {
  const existing = layer.querySelector('.dp-anno-ghost')
  if (existing) existing.remove()
  const gx = d.type === 'box' ? Math.min(d.sx, d.cx) : d.sx
  const gy = d.type === 'box' ? Math.min(d.sy, d.cy) : d.sy
  const gw = d.type === 'box' ? Math.abs(d.cx - d.sx) : d.cx - d.sx
  const gh = d.type === 'box' ? Math.abs(d.cy - d.sy) : d.cy - d.sy
  const fakeA = { id: 'ghost', type: d.type, x: gx, y: gy, w: gw, h: gh, lx: 0, ly: 0, color: annoUI.color, textColor: annoUI.textColor, text: '' }
  const built = annoBuildShape(fakeA, 0, false, false, () => () => {})
  built.classList.add('dp-anno-ghost')
  built.style.opacity = '0.7'
  layer.appendChild(built)
}

function annoFinishDraw(d) {
  let w = d.cx - d.sx, h = d.cy - d.sy
  const tiny = Math.abs(w) < 6 && Math.abs(h) < 6
  let x = d.sx, y = d.sy
  if (d.type === 'box') {
    if (tiny) { w = 140; h = 80 } else { x = Math.min(d.sx, d.cx); y = Math.min(d.sy, d.cy); w = Math.abs(w); h = Math.abs(h) }
  } else if (d.type === 'arrow') {
    if (tiny) { w = 110; h = 0 }
  } else { w = 0; h = 0 }
  const lx = d.type === 'dot' ? x + 18 : d.type === 'box' ? x : x + w
  const ly = d.type === 'dot' ? y - 10 : d.type === 'box' ? y + h + 6 : y + h + 6
  const a = { id: annoNewId(), type: d.type, x, y, w, h, lx, ly, color: annoUI.color, textColor: annoUI.textColor, text: '' }
  annoUI.tool = null
  annoUI.selected = a.id
  annoSetList(annoUI.list.concat([a]))
  annoRenderToolbar()
  setTimeout(() => {
    const ta = document.querySelector('.dp-anno-comment[data-anno-id="' + a.id + '"] textarea')
    if (ta) ta.focus()
  }, 0)
}

function annoRenderLayer() {
  if (annoLayerEl) { annoLayerEl.remove(); annoLayerEl = null }
  const layer = el('div', null, { style: 'position:absolute;left:0;top:0;width:0;height:0;overflow:visible;z-index:38;' })
  const live = annoUI.on && !annoUI.tool
  annoUI.list.forEach((a, i) => layer.appendChild(annoBuildAnnoView(a, i + 1, live)))
  if (annoUI.on && annoUI.tool) {
    const capture = el('div', null, { style: 'position:fixed;inset:0;cursor:crosshair;z-index:39;background:rgba(255,45,85,0.04);' })
    let drag = null
    const pageCoord = (e) => ({ x: e.clientX + window.scrollX, y: e.clientY + window.scrollY })
    capture.addEventListener('pointerdown', (e) => { const p = pageCoord(e); drag = { type: annoUI.tool, sx: p.x, sy: p.y, cx: p.x, cy: p.y }; annoRenderDragGhost(layer, drag) })
    capture.addEventListener('pointermove', (e) => { if (!drag) return; const p = pageCoord(e); drag.cx = p.x; drag.cy = p.y; annoRenderDragGhost(layer, drag) })
    capture.addEventListener('pointerup', () => { if (drag) annoFinishDraw(drag); drag = null })
    layer.appendChild(capture)
  }
  document.body.appendChild(layer)
  annoLayerEl = layer
}

function annoRenderToolbar() {
  if (annoToolbarEl) { annoToolbarEl.remove(); annoToolbarEl = null }
  if (!annoUI.on) return
  const bar = el('div', 'dp-anno-toolbar')
  if (annoToolbarPos) { bar.style.left = annoToolbarPos.x + 'px'; bar.style.top = annoToolbarPos.y + 'px' } else { bar.style.left = '10px'; bar.style.bottom = '48px' }
  const grip = el('span', 'dp-anno-toolbar-grip', { title: 'Drag to move this toolbar', textContent: '\u2820' })
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    const box = bar.getBoundingClientRect()
    const dx = e.clientX - box.left, dy = e.clientY - box.top
    let last = { x: box.left, y: box.top }
    const mv = (ev) => { last = { x: Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - dx)), y: Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dy)) }; bar.style.left = last.x + 'px'; bar.style.top = last.y + 'px'; bar.style.bottom = 'auto' }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); annoToolbarPos = last; try { localStorage.setItem('devAnnotationsToolbarPos', JSON.stringify(last)) } catch (e2) { /* ignore */ } }
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', up)
  })
  bar.appendChild(grip)
  const toolBtn = (type, label, title) => {
    const b = el('button', 'dp-anno-tool-btn' + (annoUI.tool === type ? ' active' : ''), { type: 'button', textContent: label, title })
    b.addEventListener('click', () => { annoUI.tool = annoUI.tool === type ? null : type; annoUI.selected = null; annoRenderToolbar(); annoRenderLayer() })
    return b
  }
  bar.appendChild(toolBtn('box', 'Box', 'Drag on the page to draw a box'))
  bar.appendChild(toolBtn('dot', 'Dot', 'Click the page to place a dot'))
  bar.appendChild(toolBtn('arrow', 'Arrow', 'Drag on the page to draw an arrow'))
  const colorLabel = (text, value, onChange) => {
    const lab = el('label', null, { textContent: text + ' ' })
    const inp = el('input', null, { type: 'color', value })
    inp.addEventListener('input', (e) => onChange(e.target.value))
    lab.appendChild(inp)
    return lab
  }
  bar.appendChild(colorLabel('Shape', annoUI.color, (v) => { annoUI.color = v; if (annoUI.selected) annoPatch(annoUI.selected, { color: v }) }))
  bar.appendChild(colorLabel('Text', annoUI.textColor, (v) => { annoUI.textColor = v; if (annoUI.selected) annoPatch(annoUI.selected, { textColor: v }) }))
  bar.appendChild(el('span', 'dp-anno-toolbar-count', { textContent: annoUI.list.length + ' on this page' }))
  const copyBtn = el('button', 'dp-anno-tool-btn', { type: 'button', textContent: 'Copy Notes', title: 'Copy every annotation on this page as JSON (to paste to Claude)' })
  copyBtn.addEventListener('click', async () => {
    const payload = { page: annoPageKey(), annotations: annoUI.list }
    try { await navigator.clipboard.writeText(JSON.stringify(payload, null, 1)); copyBtn.textContent = 'Copied!' } catch (e) { copyBtn.textContent = 'Copy failed' }
    setTimeout(() => { copyBtn.textContent = 'Copy Notes' }, 1500)
  })
  bar.appendChild(copyBtn)
  if (annoUI.list.length) {
    const clearBtn = el('button', 'dp-anno-tool-btn', { type: 'button', textContent: 'Clear Page', title: 'Delete every annotation on this page' })
    clearBtn.addEventListener('click', () => { if (window.confirm('Delete all annotations on this page?')) annoSetList([]) })
    bar.appendChild(clearBtn)
  }
  document.body.appendChild(bar)
  annoToolbarEl = bar
}

function initAnnotationMode() {
  const btn = el('button', 'dp-anno-toggle-btn', { type: 'button', title: 'Annotation Mode: mark up the page with boxes/dots/arrows + comments, then Copy Notes to give to Claude', textContent: '\uD83D\uDD8A' })
  document.body.appendChild(btn)
  try {
    const p = JSON.parse(localStorage.getItem('devAnnotationsToolbarPos') || 'null')
    if (p && typeof p.x === 'number' && typeof p.y === 'number') annoToolbarPos = p
  } catch (e) { /* ignore */ }
  annoUI.list = annoReadStore().pages[annoPageKey()] || []
  btn.addEventListener('click', () => {
    annoUI.on = !annoUI.on
    annoUI.tool = null
    annoUI.selected = null
    btn.classList.toggle('active', annoUI.on)
    annoRenderToolbar(); annoRenderLayer()
  })
  document.addEventListener('keydown', (e) => {
    if (!annoUI.on) return
    const tag = document.activeElement && document.activeElement.tagName
    const typing = tag === 'TEXTAREA' || tag === 'INPUT'
    if (e.key === 'Escape') { annoUI.tool = null; annoUI.selected = null; annoRenderToolbar(); annoRenderLayer() }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && annoUI.selected) annoRemove(annoUI.selected)
  })
  annoRenderLayer()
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
  // Defaults fill cfg/store for every visitor; DEV_MODE only gates the tuning UI.
  groups.forEach((g) => g.controls.forEach((c) => {
    DEVICES.forEach((d) => { store[d][c.key] = c.def })
    cfg[c.key] = c.def
  }))
  // A real device-class change (resizing across the breakpoint) re-derives cfg for every per-device
  // control from the now-current device and fires onChange so the live app updates.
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
  // Normal (non-DEV_MODE) visitors need the saved / remote values too, or they only see code defaults.
  // Values only: order and geometry need the panel.
  // see CLAUDE.md § Gotchas ("restoreValuesForEveryVisitor()")
  function restoreValuesForEveryVisitor() {
    if (opts.remoteSave) {
      // DEV_MODE gets resetSettings() later; restoring here too would fetch and rebuild everything
      // twice.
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
    // onRestore means the restore attempt has finished, even with nothing saved, so a host gating its
    // UI on it does not wait forever.
    if (opts.onRestore) dpTime('onRestore (host callback)', () => opts.onRestore())
  }
  restoreValuesForEveryVisitor()

  if (!DEV_MODE) return cfg

  const panel = el('div', 'dp-panel', { id: 'devPanel' })
  // Built-in "Dev Panel" group (§12i): controls the panel chrome's own text sizing, colors and opacity
  // through CSS custom properties; defaults match the plain look in style.css, so it is a no-op until
  // touched. Font sizes are perDevice (a dev session on a phone often wants larger panel text);
  // opacity and colors are shared.
  const setVar = (name) => (v) => panel.style.setProperty(name, typeof v === 'number' ? v + 'px' : v)
  const toggleClass = (className) => (v) => panel.classList.toggle(className, !!v)
  // Defaults and the shared / perDevice split follow TEMPLATE_DEV_PANEL.html; some Mobile / Landscape
  // values come from Clicko.
  const builtInGroup = {
    title: 'Dev Panel',
    controls: [
      { key: 'dp_titleFontSize', label: 'Dev Panel Title Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 17, defMobile: 11, defLandscape: 22, perDevice: true, onChange: setVar('--dp-title-font-size') },
      { key: 'dp_tabFontSize', label: 'Tab Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 12, perDevice: true, onChange: setVar('--dp-tab-font-size') },
      { key: 'dp_groupTitleFontSize', label: 'Collapsible Group Title Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 14, defMobile: 11, defLandscape: 11, perDevice: true, onChange: setVar('--dp-group-title-font-size') },
      // There is no separate Body Text Font Size control (it duplicated this one): this control's
      // onChange sets BOTH CSS variables, so every rule referencing --dp-body-font-size still
      // resolves.
      { key: 'dp_settingsTitleFontSize', label: 'Settings Title Font Size', type: 'slider', min: 8, max: 24, step: 1, def: 12, defMobile: 10, perDevice: true, onChange: (v) => { setVar('--dp-settings-title-font-size')(v); setVar('--dp-body-font-size')(v) } },
      { key: 'dp_opacity', label: 'Dev Panel Opacity', type: 'slider', min: 0.1, max: 1, step: 0.05, def: 1, onChange: setVar('--dp-opacity') },
      { key: 'dp_bgColor', label: 'Dev Panel Background Color', type: 'color', def: '#000000', onChange: setVar('--dp-bg-color') },
      { key: 'dp_titleColor', label: 'Dev Panel Title Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-title-color') },
      { key: 'dp_textColor', label: 'Dev Panel Non-Title Text Color', type: 'color', def: '#ffffff', onChange: setVar('--dp-text-color') },
      { key: 'dp_accentColor', label: 'Dev Panel Accent Color', type: 'color', def: '#005f8f', onChange: setVar('--dp-accent-color') },
      // Header background, checkbox / undock-arrow accent and button colour are set separately.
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
      // Capitalize is toggled per text category.
      { key: 'dp_capsButtonText', label: 'Capitalize Button Text', type: 'checkbox', def: true, onChange: toggleClass('dp-caps-button-text') },
      { key: 'dp_capsTabText', label: 'Capitalize Tab Text', type: 'checkbox', def: true, onChange: toggleClass('dp-caps-tab-text') },
      { key: 'dp_capsGroupNames', label: 'Capitalize Group Names', type: 'checkbox', def: true, onChange: toggleClass('dp-caps-group-names') },
      { key: 'dp_capsSettingsText', label: 'Capitalize Settings Text', type: 'checkbox', def: false, onChange: toggleClass('dp-caps-settings-text') },
      // A normal persisted control; onChange only sets the module flag the click handlers read.
      { key: 'dp_textEditMode', label: 'Enable Label Rename Mode', type: 'checkbox', def: false, onChange: (v) => { textEditModeEnabled = v } },
      // Controls ported from TEMPLATE_DEV_PANEL.html's "Dev Panel" group.
      { key: 'dp_capsTitleText', label: 'Capitalize Title', type: 'checkbox', def: false, onChange: toggleClass('dp-caps-title-text') },
      { key: 'dp_boldTitle', label: 'Bold Title', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-title-weight', v ? '600' : '400') },
      { key: 'dp_boldTab', label: 'Bold Tab', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-tab-weight', v ? '600' : '400') },
      { key: 'dp_boldGroup', label: 'Bold Group Text', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-group-weight', v ? '600' : '400') },
      { key: 'dp_boldSettings', label: 'Bold Settings Text', type: 'checkbox', def: false, onChange: (v) => panel.style.setProperty('--dp-settings-weight', v ? '600' : '400') },
      { key: 'dp_boldButton', label: 'Bold Button', type: 'checkbox', def: true, onChange: (v) => panel.style.setProperty('--dp-button-weight', v ? '600' : '400') },
      // Only the title's letter spacing is perDevice; the others are shared, as in the template.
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
      // Wheel-scroll strength of this panel's body (wired on `body` above).
      { key: 'dp_scrollStrength', label: 'Scroll Strength (X)', type: 'slider', min: 0.2, max: 5, step: 0.1, def: 0.2, defMobile: 1, perDevice: true },
      // Window for the Set Hotkey key sequences (see the SET HOTKEY section).
      { key: 'dp_hotkeySequenceWindowMs', label: 'Hotkey Sequence Window (Ms)', type: 'slider', min: 100, max: 2000, step: 10, def: 500 },
    ]
  }
  devGroups = [builtInGroup, ...devGroups]
  // `defMobile` / `defLandscape` optionally override `def` for those devices.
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
  // Header icon buttons. Wired near the end of this function, once their closures' dependencies exist.
  const headerButtons = el('div', 'dp-header-buttons')
  // Set Hotkey button. Controls are looked up by `.dp-row[data-key]` (rows have no DOM id).
  const setHotkeyBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '⌨', title: 'Set Hotkey (click, then click a checkbox/button/slider to bind a key)' })
  const textEditBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '✎', title: 'Toggle Label Rename Mode' })
  const addGroupBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '+', title: 'Add Group (right-click: select settings/groups to fold in)' })
  const collapseAllBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '⊟', title: 'Collapse All Groups' })
  // Delete Group/Setting and Undo buttons, wired near the end of this function.
  const deleteGroupBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '🗑', title: 'Delete Group/Setting (click, then click a group or setting to delete it)' })
  const undoBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '↶', title: 'Undo (Ctrl+Z) -- undoes any dev panel change back to the last Save' })
  // Redo, the mirror of Undo.
  const redoBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '↷', title: 'Redo (Ctrl+Shift+Z / Ctrl+Y) -- redoes the last undone change' })
  // Copy / Save / Reset live in the header so they stay reachable when the body is scrolled; they are
  // the copyBtn / saveBtn / resetBtn used below.
  const copyHeaderBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '📋', title: 'Copy Settings' })
  const saveHeaderBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '💾', title: 'Save' })
  const resetHeaderBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '↺', title: 'Reset' })
  const collapseBtn = el('button', 'dp-icon-btn', { type: 'button', textContent: '–', title: 'Collapse' })
  headerButtons.append(saveHeaderBtn, copyHeaderBtn, resetHeaderBtn, setHotkeyBtn, textEditBtn, addGroupBtn, collapseAllBtn, deleteGroupBtn, undoBtn, redoBtn, collapseBtn)
  header.appendChild(headerButtons)
  panel.appendChild(header)

  const body = el('div', 'dp-body', { id: 'dpBody' })
  // Scroll Strength, read live. 1 means native scrolling: deltaY scaling differs by browser and input
  // device, so multiplying by 1 would not feel the same.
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
  // The viewport can read wrong at parse time, picking the wrong initial tab. Re-check for 30 frames,
  // stopping if the user picks a tab; this is a load-time correction only, not tab-follows-resize.
  let healFramesLeft = 30
  function healActiveTabOnce() {
    if (userSwitchedTab || healFramesLeft <= 0) return
    healFramesLeft--
    const real = realDeviceClass()
    if (real !== editingDevice) {
      editingDevice = real
      updateTabButtonStyles()
      refreshRowDisplaysForEditingTab()
      // Tell the host too: its tab-dependent visibility was computed with the wrong tab.
      if (opts.onDeviceTabChanged) opts.onDeviceTabChanged(editingDevice)
    }
    requestAnimationFrame(healActiveTabOnce)
  }
  requestAnimationFrame(healActiveTabOnce)

  // The header icon buttons are the only Copy / Save / Reset buttons.
  const copyBtn = copyHeaderBtn
  const saveBtn = saveHeaderBtn
  const resetBtn = resetHeaderBtn
  // Ctrl+F-style search over group/setting names. One groupsEl serves all devices, so no tab scoping.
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
  // Text Edit Mode is toggled by the header button; the control stays registered so it persists, but
  // its row is removed.
  const textEditModeRow = groupsEl.querySelector('.dp-row[data-key="dp_textEditMode"]')
  if (textEditModeRow) textEditModeRow.remove()
  // Project groups get their subgroups from the host's organizeSubgroups hook.
  if (opts.organizeSubgroups) opts.organizeSubgroups(groupsEl)
  initPanelDrag(panel, header)
  initResizeHandles(panel)

  // Delegated rename click for settings labels: one listener, not one per row (there can be 100+). A
  // group title is wired directly in createGroupElement() because its collapse toggle lives there.
  // Capture phase so it wins over anything else on a label.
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
    // Must run before getPanelOrder(): an undocked group is outside groupsEl and would not be saved.
    dockAllUndockedGroups()
    // Host hook that runs BEFORE the snapshot below is assembled, for host state that lives in a registered control but is only worked out at save time (main.js: custom click function open/closed groups).
    if (opts.onBeforeSave) { try { opts.onBeforeSave() } catch (err) { /* host hook must never block a save */ } }
    // Show the save result on the header button as a check / X, with the message as tooltip.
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
    // The snapshot must carry devVisibility, devIndependence and devHotkeys.
    const snapshot = {
      values: Object.fromEntries(DEVICES.map((d) => [d, { ...store[d] }])),
      order: getPanelOrder(groupsEl),
      textOverrides: { ...textOverrides },
      devVisibility: { ...devVisibility },
      devIndependence: { mobile: { ...devIndependence.mobile }, landscape: { ...devIndependence.landscape } },
      devHotkeys: { ...devHotkeys }
    }
    // Include host state outside the registered controls (devSaveCaptureExtra).
    if (devSaveCaptureExtra) snapshot.extra = devSaveCaptureExtra()
    if (opts.onSave) { try { opts.onSave() } catch (err) { /* host hook must never block a save */ } }
    // Panel geometry goes to localStorage and into the snapshot (per device class), so both the local
    // and remote save paths keep it. Collapsed groups are already in `order`.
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
  // Lets saveCurrentSettings() let a host trigger a real persisted save.
  saveSettingsRef = saveSettings
  // The load path must read devHotkeys back too, or the next Save writes {} over them. Runs after
  // onRestore so host-built rows exist for the badges.
  // see CLAUDE.md § Gotchas ("devHotkeys` was written by Save")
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
        // onRestore: values are now in cfg, so a host that snapshotted cfg right after initDevPanel()
        // (before this async load) must re-derive it. Awaited: the host rebuilds dynamic groups in
        // frame-sized slices to keep the loading preview animating.
        if (opts.onRestore) await dpTime('onRestore (host callback)', () => opts.onRestore())
        if (settings.extra !== undefined && devSaveApplyExtra) devSaveApplyExtra(settings.extra)
        restoreSavedHotkeys(settings)
        // Saved panel size/position for this device class.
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
      // With nothing saved, applyStoredValues() never runs, so paint the per-device row chrome here
      // (buildRow() does not).
      // see CLAUDE.md § Gotchas ("never runs at all for a brand-new visitor")
      refreshRowDisplaysForEditingTab()
    }
    let geom = null
    try { geom = JSON.parse(localStorage.getItem(currentGeomKey())) } catch (err) { geom = null }
    applyPanelGeometry(panel, geom, true)
  }
  // Whole-panel snapshot (all devices' values and geometry, order, renames), shared by Copy Settings,
  // Saved Dev Settings and Undo.
  function captureFullPanelState() {
    // Undocked groups are outside groupsEl; dock them before reading the order.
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
  // Apply a captureFullPanelState() snapshot live. Other devices' geometry goes straight to their
  // localStorage keys.
  function applyFullPanelState(state, skipKeys = null) {
    if (!state) return
    dpTime('state: applyOrder', () => applyOrder(groupsEl, state.order))
    devVisibility = state.devVisibility || {}
    devIndependence = state.devIndependence || { mobile: {}, landscape: {} }
    applyStoredValues(state.values, skipKeys)
    textOverrides = { ...(state.textOverrides || {}) }
    dpTime('state: applyTextOverrides', applyTextOverrides)
    // Re-render every hotkey badge from the restored map.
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
  // saveBtn and saveHeaderBtn are the same element: add one listener only, or a click saves twice.
  // see CLAUDE.md § Gotchas ("double-fire")
  saveBtn.addEventListener('click', () => { saveSettings(); clearDevPanelUndoStack() })
  resetBtn.addEventListener('click', resetSettings)

  // Saved Dev Settings: named snapshots of the whole panel (captureFullPanelState()).
  // Use applies one without saving; Set Default also saves it to the live settings.
  // The group is a normal member of groupsEl so it can be dragged; its own contents are not registered
  // rows, so captureGroup() / applyOrder() only move the group.
  const savedStatesGroup = createGroupElement('Saved Dev Settings')
  savedStatesGroup.dataset.alwaysVisible = '1' // shown on the Desktop, Mobile and Landscape tabs alike (see refreshEmptyGroupVisibility())
  const savedStatesBody = savedStatesGroup.querySelector(':scope > .dp-group-body')
  // One row per saved state; click selects, the default carries a star.
  const savedStatesStatus = el('div', 'dp-ss-status') // always says which item is the default (or that none is), and which one is in use
  const savedStatesList = el('div', 'dp-ss-list')
  let selectedStateName = ''
  let selectedStateNames = new Set() // every selected item (Shift-click a range / Ctrl-click to add); selectedStateName stays the one Use / Overwrite / Rename act on
  let activeStateName = '' // The item the panel currently shows. Kept across refreshes once written to the live settings (rememberActiveState()); with no stored item, startup falls back to the default.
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
  // Import, the mirror of Export (e.g. online build to offline). Values with no matching control are
  // ignored by applyStoredValues(), so validate and report them first.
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
  // Returns null on success, else a short reason. Never swallow it: a full storage quota would make
  // Save silently do nothing.
  function setSavedStates(states) {
    try { localStorage.setItem(savedStatesKey(), JSON.stringify(states)); return null } catch (err) { return (err && err.name) || 'storage error' }
  }
  // Items and the default are shared through /api/saved-states (one repo file per item); without a
  // backend the list falls back to localStorage. The item in use is per device.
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
  // Saved states are gzip + base64 as { gz } (about a tenth the size); older plain states still load.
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
  // localStorage keys for the default item (fallback when the shared store is off) and for the item in
  // use, which after a refresh is the one the live settings were saved from, not the default.
  function activeStateKey() { return `${storageKeyPrefix}.devActiveState` }
  function rememberActiveState() { try { if (activeStateName) localStorage.setItem(activeStateKey(), activeStateName); else localStorage.removeItem(activeStateKey()) } catch (err) { /* ignore */ } }
  function defaultStateKey() { return `${storageKeyPrefix}.devDefaultState` }
  function withExtra(snap) { if (devUndoCaptureExtra) snap.extra = devUndoCaptureExtra(); return snap }
  // Restore host structure (e.g. function groups) before values are applied, as Undo does.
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
    // Status lines say which item is default and which is in use, including when none is.
    savedStatesStatus.innerHTML = ''
    const defLine = el('div', 'dp-ss-status-line')
    if (def) { defLine.appendChild(document.createTextNode('\u2605 Default: ')); defLine.appendChild(el('b', null, { textContent: def })); defLine.appendChild(document.createTextNode(' \u2014 what Set Default put in the live settings')) }
    else { defLine.textContent = 'No default set. Select an item and press Set Default.'; defLine.classList.add('dp-ss-status-none') }
    savedStatesStatus.appendChild(defLine)
    // The main Save overwrites the item in use, not the default.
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
  // The main Save also overwrites the item in use; never block the real save.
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
  // Store under the new name before removing the old one, so a partial failure loses nothing.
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
  // Switch to the shared store when it answers and migrate local items once (a flag stops deleted
  // items returning; local copies stay as backup).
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
  // Collapsing must swap both inline height and min-height: the resize-set height and .dp-panel's
  // 140px floor otherwise keep the box full size. Restore both on expand.
  let heightBeforeCollapse = null
  let minHeightBeforeCollapse = null
  // Used by the button and by applyPanelGeometry(). The expanded height is kept in
  // dataset.expandedHeight so a Save while collapsed stores the real size.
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
    // A letter used by an assigned hotkey belongs to it and must not also fire D (hide) / R (reset).
    if (e.key === 'd' || e.key === 'D' || e.key === 'r' || e.key === 'R') {
      const k = e.key.toLowerCase()
      const mod = (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.shiftKey ? 'shift+' : '') + (e.altKey ? 'alt+' : '')
      const owned = mod ? !!devHotkeys[mod + k] : Object.keys(devHotkeys).some((s) => !s.includes('+') && s.includes(k))
      if (owned) return
    }
    if (e.key === 'd' || e.key === 'D') panel.classList.toggle('hidden')
    else if (e.key === 'r' || e.key === 'R') resetSettings()
  })

  // Shift+click (or a plain click once armed by right-click) selects groups/settings for Add Group to
  // fold in. Skip list-pickers: their own shift-click would be swallowed by this capture listener.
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
    // Excluded so this capture-phase listener doesn't hijack (and stopPropagation) the slider
    // multi-select's Shift+click (§12x).
    if (e.target.closest('.dp-num-primary')) return
    const headerEl = e.target.closest('.dp-group-header')
    const target = headerEl ? headerEl.closest('.dp-group') : e.target.closest('.dp-row')
    if (!target) return
    e.preventDefault()
    e.stopPropagation()
    toggleDevSelection(target)
  }, true)
  // Only a click outside the panel clears the selection (and disarms right-click select mode); clicks
  // inside leave it alone.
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
  // Track the deepest group holding the last changed control (delegated, so host-added controls
  // count).
  // see CLAUDE.md § Gotchas ("lastInteractedDevGroup")
  ;['input', 'change'].forEach((evtName) => {
    panel.addEventListener(evtName, (e) => {
      const body = e.target.closest('.dp-group-body')
      if (!body) return
      recordDevGroupInteraction(body.parentElement)
    }, true)
  })
  // Creates the group and folds any selection into it, however the selection was made.
  addGroupBtn.addEventListener('click', () => {
    // With a selection, insert the new group before the first-clicked item, in its parent. Without
    // one, put it at the top of the last-interacted group, else leave it at the bottom of the list.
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
  // First right-click arms selection; a second one creates the group.
  addGroupBtn.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (devGroupSelectionArmed) addGroupBtn.click()
    else { disarmDevDeleteGroup(); disarmSetHotkey(); devGroupSelectionArmed = true; addGroupBtn.classList.add('armed') }
  })
  // Collapse every group at any depth.
  collapseAllBtn.addEventListener('click', () => {
    groupsEl.querySelectorAll('.dp-group-header').forEach((h) => {
      const g = h.closest('.dp-group')
      if (g && !g.classList.contains('collapsed')) g.classList.add('collapsed')
    })
  })

  // Click toggles delete mode. Arming it disarms Add Group selection (and vice versa), else a title
  // click would be ambiguous.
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
  // Refuse deletion of or inside "Dev Panel", the only mandatory built-in group here.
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
    // Uses pushDevDeleteUndoEntry(), not the generic pointerdown snapshot (a value snapshot can't undo
    // a deletion). parent/nextSibling are captured before remove() so undo restores the exact spot.
    const parent = target.parentElement
    const nextSibling = target.nextElementSibling
    // Host-rebuilt groups (deleteUsesSnapshot) undo via snapshot + undoApplyExtra, not by re-inserting
    // the node; take the snapshot before the host cleanup forgets their values.
    const usesSnapshot = !!(opts.deleteUsesSnapshot && opts.deleteUsesSnapshot(target))
    if (usesSnapshot) { pushDevPanelUndoSnapshot(); devRedoStack = [] }
    target.remove()
    // Host cleanup hook. A DOM-node undo does not reverse this cleanup (deleteUsesSnapshot groups undo
    // through a snapshot instead).
    if (opts.onGroupDeleted) opts.onGroupDeleted(target)
    if (!usesSnapshot) pushDevDeleteUndoEntry(target, parent, nextSibling)
    disarmDevDeleteGroup()
  }, true)
  document.addEventListener('click', (e) => {
    if (panel.contains(e.target)) return
    if (devDeleteGroupArmed) disarmDevDeleteGroup()
  }, true)

  // Undo: a stack of full panel snapshots, plus separate entries for deletions (a value snapshot
  // cannot rebuild a deleted control). Hosts add outside state via devUndoCaptureExtra /
  // devUndoApplyExtra.
  let devUndoCaptureExtra = opts.undoCaptureExtra || null // () => json: host state outside the registered controls (main.js: which custom click functions exist)
  let devUndoApplyExtra = opts.undoApplyExtra || null // (extra) => void | Promise: puts that state back; runs BEFORE the values are applied so recreated controls exist to receive them
  // Same opt-in pair for Save / Reset, so host state survives a reload.
  let devSaveCaptureExtra = null
  let devSaveApplyExtra = null
  let devUndoStack = []
  let devRedoStack = []
  let devUndoGestureActive = false
  function pushDevPanelUndoSnapshot(liveEdit = false) {
    // Deep clone required: `values` is a shallow copy, so nested arrays/objects would change under
    // Undo.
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
  // Redo stack is filled only by undo/redo; a real edit clears it. A 'delete' entry mirrors itself.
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
  // Restore host structure first (may be async): groups must exist before values are applied.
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
  // A native color picker never delivers pointerup, so the undo gate also times out.
  const DEV_UNDO_GESTURE_TIMEOUT_MS = 2000
  let devUndoGestureTimer = null
  function resetDevUndoGesture() {
    devUndoGestureActive = false
    if (devUndoGestureTimer) { clearTimeout(devUndoGestureTimer); devUndoGestureTimer = null }
  }
  // Pressing exactly one of these wrappers is drag-scrolling, not an edit. Exact match, not closest(),
  // so real controls still snapshot.
  function isDevUndoScrollOnlyTarget(t) {
    if (t === panel) return true
    if (!t || !t.classList) return false
    return ['dp-body', 'dp-group-body', 'dp-row', 'dp-group', 'dp-header-buttons', 'dp-actions', 'dp-list-picker', 'dp-lp-group-body', 'dp-lp-ungrouped-body']
      .some((c) => t.classList.contains(c))
  }
  panel.addEventListener('pointerdown', (e) => {
    if (devUndoGestureActive) return
    if (isDevUndoScrollOnlyTarget(e.target)) return
    // While Delete is armed, the click pushes its own delete entry or changes nothing.
    if (devDeleteGroupArmed) return
    // Header buttons must not push a snapshot: Undo would pop the one its own pointerdown just pushed
    // (a silent no-op). element.click() fires no pointerdown, so it will not reproduce this.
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
  // A closing native picker refocuses the window even without a pointerup.
  window.addEventListener('focus', resetDevUndoGesture)
  undoBtn.addEventListener('click', () => runUndoRedoExclusive(undoDevPanelChange))
  redoBtn.addEventListener('click', () => runUndoRedoExclusive(redoDevPanelChange))
  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, ignored in text fields so native text undo works.
  document.addEventListener('keydown', (e) => {
    if (!(e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y') || !(e.ctrlKey || e.metaKey)) return
    const tag = document.activeElement ? document.activeElement.tagName : ''
    if (tag === 'TEXTAREA' || (tag === 'INPUT' && document.activeElement.type === 'text')) return
    e.preventDefault()
    const isRedo = (e.key === 'y' || e.key === 'Y') || ((e.key === 'z' || e.key === 'Z') && e.shiftKey)
    runUndoRedoExclusive(isRedo ? redoDevPanelChange : undoDevPanelChange)
  })
  // Save clears undo and redo. Called from saveBtn's listener, not saveSettings() (a UI concern).
  function clearDevPanelUndoStack() { devUndoStack = []; devRedoStack = [] }

  // SET HOTKEY: bind a 1-2 letter key sequence (typed in order, not held) or a modifier combo to a
  // checkbox, button, slider or header button. Not on touch devices.
  const devHotkeyIsTouchDevice = isTouchCapableDevice()
  let devHotkeys = {} // { [keySequence]: { key: ctrl.key, type: 'checkbox'|'button'|'slider' } }
  let devSetHotkeyArmed = false
  // initDevPanel() must make this call itself: buildDevPanel() cannot see this local function.
  // see CLAUDE.md § Gotchas ("refreshHotkeysListSubgroup()")
  if (!devHotkeyIsTouchDevice) refreshHotkeysListSubgroup()
  // Find a control's row by data-key (controls have no DOM id), then its element by type.
  function findHotkeyRow(key) { return groupsEl.querySelector(`.dp-row[data-key="${CSS.escape(key)}"]`) }
  function findHotkeyControlEl(row, type) {
    if (!row) return null
    if (type === 'checkbox') return row.querySelector(':scope > input[type=checkbox]')
    if (type === 'slider') return row.querySelector(':scope > input[type=range]')
    return row.querySelector(':scope > button.dp-action-button')
  }
  // Row controls only: not group headers, list-picker rows or the badge / input. Header buttons have
  // their own path.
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
      // Only one armed mode at a time: disarm Add Group and Delete.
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
  // (Re)render a row's hotkey badge, leftmost after the drag handle; none if unset.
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
      // Intercept only modified keys: preventDefault() on plain letters blocks typing and clears the
      // box.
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
  // Capturing listener: after Set Hotkey is armed, the next control clicked gets bound.
  if (!devHotkeyIsTouchDevice) {
    panel.addEventListener('click', (e) => {
      if (!devSetHotkeyArmed) return
      // Header buttons have no .dp-row, so they need their own path or they just fire while armed.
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
  // Re-render all badges after build and after a restore replaces devHotkeys.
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

  // Key sequences: keys typed in order within a configurable window, not held together.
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
  // Header buttons have no row: capture in a modal and store entry.key = button DOM id, entry.type =
  // 'headerButton'.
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
          // Only intercept assigned combos, else browser shortcuts (Ctrl+F, Ctrl+R, Ctrl+C) die.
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

  // Slider hotkey mode: the hotkey arms arrow-key adjustment, shown in a HUD by the DEV button.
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

  // Hotkeys listing, flat inside the "Dev Panel" group after the Sequence Window slider.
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

  // Search wiring (see collectDevSearchMatches()).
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
  // Expand only ancestors: a matched group's own title shows even when collapsed.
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
  // Re-nest subgroups: applyOrder() with an old saved order can flatten them (both calls idempotent).
  organizeDevPanelSubgroups(groupsEl)
  if (opts.organizeSubgroups) opts.organizeSubgroups(groupsEl)
  // Sync the button's pressed look with the restored textEditModeEnabled.
  textEditBtn.classList.toggle('active', textEditModeEnabled)
  // Annotation Mode -- DEV_MODE-only, same reasoning as everything else past the early return above.
  initAnnotationMode()
  return cfg
}
