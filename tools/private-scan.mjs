#!/usr/bin/env node
// Scans the files of the current git repository for private data before a release.
//
//   node tools/private-scan.mjs [--patterns <file>] [--no-external] [--json]
//
// Files: every tracked and every not-ignored untracked file (git ls-files), text files only, plus the text chunks
// (tEXt, zTXt, iTXt) of every PNG. Built-in patterns cover generic leaks (private IPv4 ranges, e-mail addresses,
// home directories, tokens). External patterns, one regex per line (# starts a comment, case-insensitive), come from
// --patterns, else $GRAFIT_PRIVATE_PATTERNS, else private-patterns.txt in the grafit-card folder of the user config directory. That file holds the
// private literals and never enters the repository. tools/private-allow.txt lists regexes for lines that may match.
// Output: "path:line: pattern" per hit (never the matched text), exit 0 clean, 1 hits, 2 usage or setup error.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

const args = process.argv.slice(2)
const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null }
const fail = msg => { console.error(`private-scan: ${msg}`); process.exit(2) }
const json = args.includes('--json')

const BUILTIN = [
  ['private IPv4 class A', /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/],
  ['private IPv4 class C', /\b19[2]\.168\.\d{1,3}\.\d{1,3}\b/],
  ['private IPv4 class B', /\b172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/],
  ['IPv4 with port', /\b\d{1,3}(\.\d{1,3}){3}:\d{2,5}\b/],
  ['e-mail address', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/, m => !/^noreply@|@example\./i.test(m)],
  ['macOS home path', /\/Users\//],
  ['Linux home path', /\/home\/[a-z]/],
  ['bearer token', /Bearer\s+[A-Za-z0-9._-]{20,}/],
  ['JWT-like string', /ey[J][A-Za-z0-9_-]{10,}\./],
  ['access token word', /access_tok[e]n/],
  ['HA token storage', /hassToken[s]/],
  ['long hex string', /\b[0-9a-fA-F]{40,}\b/],
]

const clean = process.env
const gitEnv = Object.fromEntries(Object.entries(clean).filter(([k]) => !k.startsWith('GIT_')))
const git = (...a) => execFileSync('git', a, { env: gitEnv, encoding: 'buffer', maxBuffer: 1 << 28 })
let root
try { root = git('rev-parse', '--show-toplevel').toString().trim() } catch { fail('not inside a git repository') }

const readPatterns = file => readFileSync(file, 'utf8').split('\n').map((l, i) => [l.trim(), i + 1]).filter(([l]) => l && !l.startsWith('#'))
// hits are labelled by line number only: the pattern text itself is private and never printed
const compile = (list, file) => list.map(([src, n]) => {
  try { return [`external pattern, line ${n} of the pattern file`, new RegExp(src, 'i')] } catch { fail(`invalid regex on line ${n} of ${file}`) }
})

const patterns = BUILTIN.map(([label, re, keep]) => ({ label, re, keep }))
if (!args.includes('--no-external')) {
  const file = opt('patterns') || process.env.GRAFIT_PRIVATE_PATTERNS || join(homedir(), '.config', 'grafit-card', 'private-patterns.txt')
  if (!existsSync(file)) fail(`pattern file not found: ${file} (create it, pass --patterns <file>, or use --no-external)`)
  for (const [label, re] of compile(readPatterns(file), file)) patterns.push({ label, re })
}

const allowFile = join(root, 'tools/private-allow.txt')
const allow = existsSync(allowFile) ? readPatterns(allowFile).map(([s]) => new RegExp(s)) : []

const hits = []
const scanText = (path, text) => {
  text.split('\n').forEach((line, i) => {
    if (allow.some(re => re.test(line))) return
    for (const { label, re, keep } of patterns) {
      const g = new RegExp(re.source, re.flags.replace('g', '') + 'g')
      const found = [...line.matchAll(g)].filter(m => !keep || keep(m[0]))
      if (found.length) hits.push({ file: path, line: i + 1, pattern: label })
    }
  })
}

// text chunks of a PNG: tEXt keyword NUL text, zTXt keyword NUL method deflate, iTXt with optional compression
const pngTexts = buf => {
  const out = []
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) return out
  for (let p = 8; p + 12 <= buf.length;) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len)
    const nul = body.indexOf(0)
    try {
      if (type === 'tEXt') out.push(`${body.toString('latin1', 0, nul)} ${body.toString('latin1', nul + 1)}`)
      if (type === 'zTXt') out.push(`${body.toString('latin1', 0, nul)} ${inflateSync(body.subarray(nul + 2)).toString('latin1')}`)
      if (type === 'iTXt') {
        const compressed = body[nul + 1] === 1
        let q = nul + 3
        q = body.indexOf(0, q) + 1 // language tag
        q = body.indexOf(0, q) + 1 // translated keyword
        const data = body.subarray(q)
        out.push(`${body.toString('utf8', 0, nul)} ${(compressed ? inflateSync(data) : data).toString('utf8')}`)
      }
    } catch { /* a damaged chunk is skipped */ }
    p += 12 + len
  }
  return out
}

const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').toString().split('\0').filter(Boolean)
for (const path of [...new Set(files)]) {
  const abs = join(root, path)
  if (!existsSync(abs) || !lstatSync(abs).isFile()) continue // a symlink (node_modules linked into a clone) or a directory holds no text of its own
  const buf = readFileSync(abs)
  if (/\.png$/i.test(path)) {
    pngTexts(buf).forEach((t, i) => {
      const before = hits.length
      scanText(path, t)
      for (let k = before; k < hits.length; k++) hits[k].line = i + 1 // line = number of the text chunk
    })
  } else if (!buf.subarray(0, 8000).includes(0)) scanText(path, buf.toString('utf8'))
}

if (json) console.log(JSON.stringify(hits, null, 2))
else if (hits.length) for (const h of hits) console.log(`${h.file}:${h.line}: ${h.pattern}`)
else console.log('clean')
process.exit(hits.length ? 1 : 0)
