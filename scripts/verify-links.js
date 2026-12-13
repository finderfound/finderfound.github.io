#!/usr/bin/env node
// Optional: checks every URL in data/library.json is still reachable (needs network, Node 18+).
// YouTube playlists are checked through oEmbed. 403/429 are reported as "blocked" (often bot protection), not dead.
const fs = require('fs');
const path = require('path');
const lib = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'library.json'), 'utf8'));
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function check(e) {
  try {
    if (/youtube\.com\/playlist\?list=/.test(e.url)) {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(e.url), { headers: { 'user-agent': UA } });
      return r.status;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 25000);
    const r = await fetch(e.url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: ctl.signal });
    clearTimeout(t);
    return r.status;
  } catch (err) {
    return 'ERR ' + String(err).slice(0, 60);
  }
}

(async () => {
  const queue = [...lib.entries];
  const bad = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const e = queue.shift();
      const s = await check(e);
      if (s !== 200) bad.push(s + '  ' + e.url + '  (' + e.title + ')');
    }
  }));
  console.log(bad.length ? 'Not 200:\n' + bad.join('\n') : 'All ' + lib.entries.length + ' URLs returned 200');
})();
