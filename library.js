(function () {
  'use strict';

  var TYPES = [
    { id: 'playlist', label: 'Playlists' },
    { id: 'community', label: 'Communities' },
    { id: 'guide', label: 'PDFs & guides' },
    { id: 'reference', label: 'Reference' },
    { id: 'tool', label: 'Tools & projects' }
  ];
  var TYPE_LABEL = { playlist: 'Playlist', community: 'Community', guide: 'PDF / guide', reference: 'Reference', tool: 'Tool / project' };

  var state = { cat: 'all', type: 'all', q: '' };
  var lib = null;

  var elTabs = document.getElementById('libTabs');
  var elTypes = document.getElementById('libTypes');
  var elContent = document.getElementById('libContent');
  var elStatus = document.getElementById('libStatus');
  var elSearch = document.getElementById('libSearch');

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
  }

  function chip(label, count, pressed, onClick, isTab) {
    var b = el('button', 'ff-lib-chip');
    b.type = 'button';
    b.appendChild(document.createTextNode(label));
    if (count != null) b.appendChild(el('small', null, String(count)));
    if (isTab) b.setAttribute('aria-selected', pressed ? 'true' : 'false');
    else b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    b.addEventListener('click', onClick);
    return b;
  }

  function matches(e) {
    if (state.cat !== 'all' && e.category !== state.cat) return false;
    if (state.type !== 'all' && e.type !== state.type) return false;
    if (state.q) {
      var hay = (e.title + ' ' + e.note + ' ' + e.platform + ' ' + (e.links || []).map(function (l) { return l.label + ' ' + hostOf(l.url); }).join(' ') + ' ' + TYPE_LABEL[e.type] + ' ' + hostOf(e.url)).toLowerCase();
      var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) === -1) return false;
    }
    return true;
  }

  function card(e) {
    var a = el('a', 'ff-lib-card');
    a.href = e.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    var meta = el('div', 'ff-lib-meta');
    meta.appendChild(el('span', 'ff-lib-type ff-type-' + e.type, TYPE_LABEL[e.type] || e.type));
    meta.appendChild(el('span', 'ff-lib-platform', e.platform));
    a.appendChild(meta);
    a.appendChild(el('div', 'ff-lib-title', e.title));
    a.appendChild(el('div', 'ff-lib-note', e.note));
    a.appendChild(el('div', 'ff-lib-host', hostOf(e.url) + ' \u2197'));
    if (e.featured) a.classList.add('ff-lib-featured');
    if (e.links && e.links.length) {
      // Card holds several links, so the outer element becomes a div and the main link moves inside.
      var wrap = el('div', 'ff-lib-card ff-lib-multi' + (e.featured ? ' ff-lib-featured' : ''));
      var main = el('a', 'ff-lib-main');
      main.href = e.url; main.target = '_blank'; main.rel = 'noopener noreferrer';
      while (a.firstChild) main.appendChild(a.firstChild);
      wrap.appendChild(main);
      var chips = el('div', 'ff-lib-links');
      e.links.forEach(function (l) {
        var c = el('a', 'ff-lib-linkchip', l.label);
        c.href = l.url; c.target = '_blank'; c.rel = 'noopener noreferrer';
        chips.appendChild(c);
      });
      wrap.appendChild(chips);
      return wrap;
    }
    return a;
  }

  function artistsBlock() {
    var box = el('div', 'ff-lib-artists');
    var list = lib.collectedArtists || [];
    box.appendChild(el('h3', null, 'Collected artists'));
    if (!list.length) {
      box.appendChild(el('p', null, 'Coming soon: a showcase of artists from my collection, each linking out to their own pages. (Placeholder: no artists added yet.)'));
      return box;
    }
    box.appendChild(el('p', null, list.length + ' artists whose work I have collected. Each links to their own page.'));
    var g = el('div', 'ff-lib-artists-grid');
    list.forEach(function (x) {
      var isLink = !!x.xUrl;
      var a = el(isLink ? 'a' : 'div', 'ff-lib-card ff-lib-artist');
      if (isLink) { a.href = x.xUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      var meta = el('div', 'ff-lib-meta');
      meta.appendChild(el('span', 'ff-lib-type ff-type-reference', 'Artist'));
      meta.appendChild(el('span', 'ff-lib-platform', x.handle ? '@' + x.handle : 'not on X'));
      a.appendChild(meta);
      a.appendChild(el('div', 'ff-lib-title', x.name));
      a.appendChild(el('div', 'ff-lib-note', x.note || ''));
      var tags = el('div', 'ff-lib-tags');
      if (x.confidence && x.confidence !== 'high') tags.appendChild(el('span', 'ff-tag ff-tag-confirm', 'to confirm'));
      if (x.active === false) tags.appendChild(el('span', 'ff-tag ff-tag-quiet', 'quiet 90+ days'));
      if (x.profileStatus && x.handle) tags.appendChild(el('span', 'ff-tag ff-tag-quiet', 'profile not found'));
      if (tags.childNodes.length) a.appendChild(tags);
      if (x.portfolio) {
        var p = el('span', 'ff-lib-host', hostOf(x.portfolio) + ' \u2197');
        a.appendChild(p);
      } else if (isLink) {
        a.appendChild(el('div', 'ff-lib-host', 'x.com/' + x.handle + ' \u2197'));
      }
      g.appendChild(a);
    });
    box.appendChild(g);
    return box;
  }

  function render() {
    // tabs
    elTabs.textContent = '';
    var base = lib.entries.filter(function (e) {
      return state.type === 'all' || e.type === state.type;
    });
    elTabs.appendChild(chip('All subjects', base.length, state.cat === 'all', function () { state.cat = 'all'; render(); }, true));
    lib.categories.forEach(function (c) {
      var n = base.filter(function (e) { return e.category === c.id; }).length;
      elTabs.appendChild(chip(c.title, n, state.cat === c.id, function () { state.cat = c.id; render(); }, true));
    });

    // type chips
    elTypes.textContent = '';
    elTypes.appendChild(chip('All types', null, state.type === 'all', function () { state.type = 'all'; render(); }, false));
    TYPES.forEach(function (t) {
      elTypes.appendChild(chip(t.label, null, state.type === t.id, function () { state.type = t.id; render(); }, false));
    });

    // content
    elContent.textContent = '';
    var total = 0;
    lib.categories.forEach(function (c) {
      var items = lib.entries.filter(function (e) { return e.category === c.id && matches(e); });
      var showArtists = c.id === 'art' && (state.cat === 'all' || state.cat === 'art') && state.type === 'all' && !state.q;
      if (!items.length && !showArtists) return;
      total += items.length;
      var sec = el('section', 'ff-lib-section');
      sec.id = c.id;
      sec.appendChild(el('h2', null, c.title));
      sec.appendChild(el('p', 'ff-lib-blurb', c.blurb));
      var grid = el('div', 'ff-lib-grid');
      items.slice().sort(function (x, y) { return (y.featured ? 1 : 0) - (x.featured ? 1 : 0); }).forEach(function (e) { grid.appendChild(card(e)); });
      sec.appendChild(grid);
      if (showArtists) sec.appendChild(artistsBlock());
      elContent.appendChild(sec);
    });
    if (!total) elContent.appendChild(el('p', 'ff-lib-empty', 'No matches. Try a different word or clear the filters.'));
    elStatus.textContent = total + (total === 1 ? ' resource' : ' resources') + ' shown';
  }

  elSearch.addEventListener('input', function () { state.q = elSearch.value.trim(); render(); });

  fetch('data/library.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) { lib = data; render(); })
    .catch(function () {
      elContent.appendChild(el('p', 'ff-lib-empty', 'Could not load the library list. Please refresh.'));
    });
})();
