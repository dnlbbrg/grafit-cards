// The video cards of both front pages: tools/video-cards.mjs and the Videos sections. Run: node --test tests/video-cards.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { CHANNEL, VIDEOS, cardHtml, cardProblems, duration } from '../tools/video-cards.mjs'

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
const german = readFileSync(new URL('../docs/guide.de.md', import.meta.url), 'utf8')
const listing = readFileSync(new URL('../docs/images/README.md', import.meta.url), 'utf8')

test('duration is written as YouTube writes it', () => {
  assert.equal(duration(854), '14:14')
  assert.equal(duration(451), '7:31')
  assert.equal(duration(60), '1:00')
  assert.equal(duration(3725), '1:02:05')
})

test('a card is a WebP under 1 MB', () => {
  const webp = n => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(n)])
  assert.deepEqual(cardProblems(webp(100)), [])
  assert.deepEqual(cardProblems(Buffer.from('\x89PNG\r\n\x1a\n0000')), ['not a WebP'])
  assert.match(cardProblems(webp(1_000_000))[0], /not under 1 MB$/)
})

test('the card shows the length, the channel and the escaped title', () => {
  const html = cardHtml('', Buffer.from('x'), { seconds: 451, title: 'A <b> & "c"' })
  assert.match(html, />7:31</)
  assert.ok(html.includes(CHANNEL))
  assert.ok(html.includes('A &lt;b&gt; &amp; &quot;c&quot;'))
})

test('every video has a card in the repository, a place in the Videos section and a line in the image listing', () => {
  const section = text => text.slice(text.indexOf('\n## Videos\n') + 1).split('\n## ')[0]
  const videos = section(readme), videosDe = section(german)
  assert.ok(videos.startsWith('## Videos') && videos.length > 20, 'the README has a Videos section')
  assert.ok(videosDe.startsWith('## Videos') && videosDe.length > 20, 'the German page has a Videos section')
  for (const v of VIDEOS) {
    assert.match(v.id, /^[A-Za-z0-9_-]{11}$/)
    assert.ok(existsSync(new URL(`../docs/images/${v.file}`, import.meta.url)), `${v.file} is rendered`)
    assert.ok(videos.includes(`href="https://www.youtube.com/watch?v=${v.id}"><img`), `${v.id}: the card links to the video`)
    assert.ok(videos.includes(`/docs/images/${v.file}"`), `${v.id}: the section shows ${v.file}`)
    assert.ok(videos.includes(`${duration(v.seconds)}, German: ${v.title}"`), `${v.id}: the alt text names length and title`)
    assert.ok(videosDe.includes(`href="https://www.youtube.com/watch?v=${v.id}"><img`), `${v.id}: the German card links to the video`)
    assert.ok(videosDe.includes(`/docs/images/${v.file}"`), `${v.id}: the German page shows ${v.file}`)
    assert.ok(videosDe.includes(`${duration(v.seconds)}: ${v.title}"`), `${v.id}: the German alt text names length and title`)
    assert.ok(listing.includes(`| \`${v.file}\` | \`node tools/video-cards.mjs --only ${v.id}\` |`), `${v.id}: listed`)
  }
  for (const page of [readme, german]) assert.ok(page.includes('<a href="#videos">Videos</a>'), 'the jump links reach the section')
})
