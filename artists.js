(function () {
  'use strict';
  var grid = document.getElementById('artistsGrid');
  var intro = document.getElementById('artistsIntro');
  if (!grid) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
  }

  function card(x) {
    var isLink = !!x.xUrl;
    var a = el(isLink ? 'a' : 'div', 'ff-artist-card');
    if (isLink) { a.href = x.xUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    var meta = el('div', 'ff-artist-meta');
    meta.appendChild(el('span', 'ff-artist-badge', 'Artist'));
    var onInsta = isLink && /instagram\.com/.test(x.xUrl);
    meta.appendChild(el('span', 'ff-artist-handle', x.handle ? '@' + x.handle : (onInsta ? 'Instagram' : 'not on X')));
    a.appendChild(meta);
    a.appendChild(el('div', 'ff-artist-name', x.name));
    a.appendChild(el('div', 'ff-artist-note', x.note || ''));
    var tags = el('div', 'ff-artist-tags');
    if (x.confidence && x.confidence !== 'high') tags.appendChild(el('span', 'ff-artist-tag ff-artist-tag-confirm', 'to confirm'));
    if (x.active === false) tags.appendChild(el('span', 'ff-artist-tag ff-artist-tag-quiet', 'quiet 90+ days'));
    if (x.profileStatus && x.handle) tags.appendChild(el('span', 'ff-artist-tag ff-artist-tag-quiet', 'profile not found'));
    if (tags.childNodes.length) a.appendChild(tags);
    if (x.portfolio) a.appendChild(el('div', 'ff-artist-host', hostOf(x.portfolio) + ' \u2197'));
    else if (isLink) a.appendChild(el('div', 'ff-artist-host', hostOf(x.xUrl) + '/' + x.xUrl.split('/').filter(Boolean).pop() + ' \u2197'));
    return a;
  }

  fetch('data/artists.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var list = data.collectedArtists || [];
      grid.textContent = '';
      if (intro && list.length) intro.textContent = list.length + ' artists whose work I have collected. Each card links to their own page, so go give them a follow.';
      list.forEach(function (x) { grid.appendChild(card(x)); });
    })
    .catch(function () {
      grid.textContent = '';
      grid.appendChild(el('p', 'ff-artists-empty', 'Could not load the artist list. Please refresh.'));
    });
})();
