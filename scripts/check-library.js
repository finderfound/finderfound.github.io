#!/usr/bin/env node
// Validates data/library.json: required fields, known categories/types, https URLs,
// and NO duplicate entries (compared by normalized URL). Exits 1 on any problem.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'data', 'library.json');
const TYPES = ['playlist', 'community', 'guide', 'reference', 'tool'];

function normalizeUrl(raw) {
  const u = new URL(raw);
  let host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  if (host === 'youtu.be') {
    return 'youtube.com/watch?v=' + u.pathname.slice(1);
  }
  if (host === 'youtube.com') {
    if (u.pathname === '/playlist' && u.searchParams.get('list')) return 'youtube.com/playlist?list=' + u.searchParams.get('list');
    if (u.pathname === '/watch' && u.searchParams.get('v')) return 'youtube.com/watch?v=' + u.searchParams.get('v');
  }
  const drop = /^(utm_|si$|fbclid$|gclid$|feature$|ref$|igshid$)/i;
  const params = [...u.searchParams.entries()].filter(([k]) => !drop.test(k)).sort(([a], [b]) => a.localeCompare(b));
  let p = u.pathname.replace(/\/+$/, '');
  if (host === 'reddit.com') p = p.toLowerCase();
  const qs = params.map(([k, v]) => k + '=' + v).join('&');
  return host + p + (qs ? '?' + qs : '');
}

const lib = JSON.parse(fs.readFileSync(file, 'utf8'));
const catIds = new Set(lib.categories.map((c) => c.id));
const seen = new Map();
const problems = [];

lib.entries.forEach((e, i) => {
  const label = '#' + (i + 1) + ' "' + (e.title || '?') + '"';
  for (const k of ['category', 'title', 'url', 'type', 'platform', 'note']) {
    if (!e[k] || typeof e[k] !== 'string') problems.push(label + ': missing ' + k);
  }
  if (e.category && !catIds.has(e.category)) problems.push(label + ': unknown category ' + e.category);
  if (e.type && !TYPES.includes(e.type)) problems.push(label + ': unknown type ' + e.type);
  try {
    if (!/^https:\/\//.test(e.url)) problems.push(label + ': URL must be https');
    const n = normalizeUrl(e.url);
    if (seen.has(n)) problems.push(label + ': DUPLICATE of ' + seen.get(n) + ' (' + n + ')');
    else seen.set(n, label);
  } catch (err) {
    problems.push(label + ': invalid URL ' + e.url);
  }
});

if (problems.length) {
  console.error('library.json problems:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('library.json OK: ' + lib.entries.length + ' entries, ' + seen.size + ' unique URLs');
