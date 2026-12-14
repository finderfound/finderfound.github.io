#!/usr/bin/env node
// Validates data/library.json: required fields, known categories/types, https URLs,
// and NO duplicate entries (compared by normalized URL). Exits 1 on any problem.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'data', 'library.json');
const artistsFile = path.join(__dirname, '..', 'data', 'artists.json');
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
const artistData = JSON.parse(fs.readFileSync(artistsFile, 'utf8'));
if (lib.collectedArtists) { console.error('library.json must not contain collectedArtists; they live in data/artists.json'); process.exit(1); }
const catIds = new Set(lib.categories.map((c) => c.id));
const seen = new Map();
const problems = [];

lib.entries.forEach((e, i) => {
  const label = '#' + (i + 1) + ' "' + (e.title || '?') + '"';
  for (const k of ['category', 'title', 'url', 'type', 'platform', 'note']) {
    if (!e[k] || typeof e[k] !== 'string') problems.push(label + ': missing ' + k);
  }
  if (e.category && !catIds.has(e.category)) problems.push(label + ': unknown category ' + e.category);
  const cat = lib.categories.find((c) => c.id === e.category);
  if (cat && cat.subgroups && !cat.subgroups.some((s) => s.id === e.subgroup)) problems.push(label + ': missing or unknown subgroup ' + e.subgroup);
  if (e.type && !TYPES.includes(e.type)) problems.push(label + ': unknown type ' + e.type);
  try {
    if (!/^https:\/\//.test(e.url)) problems.push(label + ': URL must be https');
    const n = normalizeUrl(e.url);
    if (seen.has(n)) problems.push(label + ': DUPLICATE of ' + seen.get(n) + ' (' + n + ')');
    else seen.set(n, label);
  } catch (err) {
    problems.push(label + ': invalid URL ' + e.url);
  }
  (e.links || []).forEach((l) => {
    if (!l.label || !l.url) { problems.push(label + ': link missing label or url'); return; }
    try {
      if (!/^https:\/\//.test(l.url)) problems.push(label + ': link must be https ' + l.url);
      const n = normalizeUrl(l.url);
      if (seen.has(n)) problems.push(label + ': link DUPLICATE of ' + seen.get(n) + ' (' + n + ')');
      else seen.set(n, label + ' link ' + l.label);
    } catch (err) {
      problems.push(label + ': invalid link URL ' + l.url);
    }
  });
});

const CONF = ['high', 'medium', 'low'];
const handles = new Set();
(artistData.collectedArtists || []).forEach((a, i) => {
  const label = 'artist #' + (i + 1) + ' "' + (a.name || '?') + '"';
  if (!a.name || !a.note) problems.push(label + ': missing name or note');
  if (!CONF.includes(a.confidence)) problems.push(label + ': bad confidence ' + a.confidence);
  if (!Array.isArray(a.evidence) || !a.evidence.length) problems.push(label + ': missing evidence');
  if (a.xUrl) {
    if (!/^https:\/\/(x\.com\/[A-Za-z0-9_]{1,15}|www\.instagram\.com\/[A-Za-z0-9_.]+\/)$/.test(a.xUrl)) problems.push(label + ": bad xUrl " + a.xUrl);
    const h = a.xUrl.split('/').pop().toLowerCase();
    if (handles.has(h)) problems.push(label + ': DUPLICATE artist handle ' + h);
    handles.add(h);
  }
  if (a.portfolio && !/^https:\/\//.test(a.portfolio)) problems.push(label + ': portfolio must be https');
  if (a.portfolio) { try { const n = normalizeUrl(a.portfolio); if (seen.has(n)) problems.push(label + ': portfolio duplicates ' + seen.get(n)); } catch (err) { problems.push(label + ': invalid portfolio'); } }
});

if (problems.length) {
  console.error('library.json problems:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('library.json OK: ' + lib.entries.length + ' entries, ' + seen.size + ' unique URLs, ' + (artistData.collectedArtists || []).length + ' collected artists (data/artists.json)');
