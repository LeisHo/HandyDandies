// Top-level load check for src/main.js: runs it in a vm under stubs to catch load-order errors
// (temporal dead zone) that node --check cannot see and that kill the whole page. It does not reach
// async paths or logic bugs.
// Usage: node tests/top-level-load-check.js [path/to/main.js] (exit 0 = ok, 1 = threw)
// see CLAUDE.md § Gotchas ("node tests/top-level-load-check.js")
const fs = require('fs')
const vm = require('vm')
const path = require('path')

const file = process.argv[2] || path.join(__dirname, '..', 'src', 'main.js')
let src = fs.readFileSync(file, 'utf8').replace(/\r/g, '')
// Every name main.js imports is stubbed automatically (a hand-kept list goes stale).
const importedNames = []
src.replace(/^import {([^}]*)} from .*$/gm, (m, names) => { names.split(',').forEach((n) => { const nm = n.trim().split(/s+ass+/).pop(); if (nm) importedNames.push(nm) }); return m })
src = src.replace(/^import .*$/gm, '').replace(/^export /gm, '')

function makeStub(name) {
  const fn = function () {}
  return new Proxy(fn, {
    get(t, p) {
      if (p === Symbol.toPrimitive) return () => 0
      if (p === 'then') return undefined
      if (p === 'length') return 0
      if (p === 'prototype') return t.prototype
      if (p === Symbol.iterator) return function* () {}
      return makeStub(name + '.' + String(p))
    },
    set() { return true },
    has() { return true },
    apply() { return makeStub(name + '()') },
    construct() { return makeStub('new ' + name) }
  })
}

const sandbox = {}
;['THREE', 'GLTFLoader', 'DRACOLoader', 'cloneSkeletal', 'OrbitControls', 'EffectComposer', 'RenderPass', 'OutlinePass', 'OutputPass', 'ShaderPass',
  'syncValue', 'organizeGroupSubgroups', 'refreshSelectOptions', 'refreshMultiSelectOptions', 'saveCurrentSettings', 'renderDynamicGroup',
  'createGroupElement', 'realDeviceClass', 'applyTextOverrides', 'setDevTextOverride', 'isDevRowVisible', 'setDevVisibility',
  'forEachDynamicDeviceDescendant', 'refreshRowDisplaysForEditingTab', 'window', 'document', 'navigator', 'performance',
  'localStorage', 'sessionStorage', 'location'].forEach((n) => { sandbox[n] = makeStub(n) })
importedNames.forEach((n) => { if (!(n in sandbox)) sandbox[n] = makeStub(n) })
sandbox.initDevPanel = () => new Proxy({}, { get: (t, p) => t[p], set: (t, p, v) => { t[p] = v; return true } })
Object.assign(sandbox, {
  console, Promise, URLSearchParams,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0,
  requestAnimationFrame: () => 0, addEventListener: () => {},
  fetch: () => new Promise(() => {})
})
vm.createContext(sandbox)

try {
  vm.runInContext(src, sandbox, { filename: path.basename(file), timeout: 20000 })
  console.log('OK: reached the end of main.js top level')
} catch (e) {
  console.log('FAIL: ' + e.name + ': ' + e.message)
  console.log((e.stack || '').split('\n').slice(0, 4).join('\n'))
  process.exit(1)
}
