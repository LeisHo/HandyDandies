// Writes data/processed/hand-models-meta.json (size, triangles, dates per HAND_MODEL_BUILTINS url in
// src/main.js) for the model selectors. Run: node scripts/active/build-hand-model-meta.js, then commit
// the JSON, after adding or re-exporting a model (a model missing from it shows "-").
// tris: skinned meshes only, without OUTLINE shell primitives or helper meshes; multi-version models
// count them all.
// modified: file mtime. uploaded: first git commit adding the file, else creation time.
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8')
const start = src.indexOf('const HAND_MODEL_BUILTINS = [')
const end = src.slice(start).search(/\r?\n\]\r?\n/) + start // the array ends at the first line that is just "]"
const block = src.slice(start, end)
const urls = Array.from(block.matchAll(/url:\s*'([^']+\.glb)'/g)).map((m) => m[1]) // the entries are one-liners: { id, name, url, source }

function glbJson(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(20)
    fs.readSync(fd, head, 0, 20, 0)
    if (head.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a glb')
    const len = head.readUInt32LE(12)
    const buf = Buffer.alloc(len)
    fs.readSync(fd, buf, 0, len, 20)
    return JSON.parse(buf.toString('utf8'))
  } finally { fs.closeSync(fd) }
}
function triangles(j) {
  // Only skinned meshes count (a clipping block or helper mesh is not the model), and primitives whose
  // material is OUTLINE are skipped (the baked outline shell repeats the hand's triangles). A file
  // with no skinned mesh counts every mesh.
  let only = new Set((j.nodes || []).filter((n) => n.mesh !== undefined && n.skin !== undefined).map((n) => n.mesh))
  if (!only.size) only = new Set((j.meshes || []).map((_, i) => i))
  let t = 0
  ;(j.meshes || []).forEach((m, mi) => {
    if (!only.has(mi)) return
    for (const p of m.primitives || []) {
      const mat = p.material !== undefined && j.materials ? j.materials[p.material] : null
      if (mat && /outline/i.test(mat.name || '')) continue
      const mode = p.mode === undefined ? 4 : p.mode
      const acc = p.indices !== undefined ? j.accessors[p.indices] : j.accessors[p.attributes.POSITION]
      const n = acc.count
      if (mode === 4) t += Math.floor(n / 3)
      else if (mode === 5 || mode === 6) t += Math.max(0, n - 2)
    }
  })
  return t
}
function firstCommit(rel) {
  try {
    const out = execFileSync('git', ['log', '--diff-filter=A', '--follow', '--format=%aI', '--', rel], { cwd: root, encoding: 'utf8' }).trim()
    const lines = out.split(/\r?\n/).filter(Boolean)
    return lines.length ? lines[lines.length - 1] : null
  } catch (err) { return null }
}

const out = {}
const seen = new Set()
for (const url of urls) {
  if (seen.has(url)) continue
  seen.add(url)
  const rel = decodeURIComponent(url.replace(/^\.\.\//, ''))
  const file = path.join(root, rel)
  if (!fs.existsSync(file)) { console.warn('missing: ' + rel); continue }
  const st = fs.statSync(file)
  let tris = null
  try { tris = triangles(glbJson(file)) } catch (err) { console.warn('no triangle count for ' + rel + ': ' + err.message) }
  out[url] = {
    bytes: st.size,
    tris,
    modified: st.mtime.toISOString(),
    uploaded: firstCommit(rel) || (st.birthtime && st.birthtime.getTime() > 0 ? st.birthtime : st.mtime).toISOString()
  }
}
const dest = path.join(root, 'data', 'processed', 'hand-models-meta.json')
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + '\n')
console.log('wrote ' + Object.keys(out).length + ' models to ' + path.relative(root, dest))
