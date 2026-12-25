/*
 * Similar-papers graph (Connected Papers style) for the Graph tab.
 *
 * Similarity is computed in the browser from what the catalog already records:
 * the title and summary text (TF-IDF cosine), the topic-map sections, the loop
 * design axes and shared authors. It does not use citation links. The origin
 * paper and its most similar papers are laid out with a small force simulation:
 * node size follows citations, node shade follows publication year, and lines
 * join papers that are strongly similar to each other.
 */
(function() {
  'use strict';

  var STOPWORDS = new Set(('a an and are as at be by can for from has have in into is it its of on or that the their '
    + 'this to via was were which while with without within than then these those such using use uses used show shows '
    + 'shown paper introduces introduce proposes propose presents present study studies new each one two three over '
    + 'under per vs versus about across after before between both more most less only also so not no up down out it '
    + 'they them we our but when where how what who all any some other same model models method methods approach '
    + 'result results reaching reaches reach achieves achieve achieving improves improve improving based gives give '
    + 'makes make making lets let first second higher lower better than without against while times point points').split(' '));
  var GRAPH_SIZES = [20, 30, 40];
  var WEIGHTS = { text: 0.55, sections: 0.25, axes: 0.12, authors: 0.08 };
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WIDTH = 900;
  var HEIGHT = 640;

  var index = null;           // Lazily built similarity index over ALL_PAPERS.
  var originId = '';
  var graphSize = 30;
  var selectedId = '';
  var pinnedId = '';          // Node whose neighbourhood stays highlighted after a click.
  var comboResults = [];      // Current origin-search suggestions.
  var comboActive = -1;       // Index of the keyboard-highlighted suggestion.
  var built = false;
  var current = null;         // { nodes, edges, byId }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function(ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function catalogPapers() {
    /* global ALL_PAPERS */
    return (typeof ALL_PAPERS !== 'undefined' && Array.isArray(ALL_PAPERS)) ? ALL_PAPERS : [];
  }

  function tokenize(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(function(token) {
      return token.length > 2 && !STOPWORDS.has(token) && !/^\d+$/.test(token);
    }).map(function(token) {
      return token.length > 4 && /[^s]s$/.test(token) ? token.slice(0, -1) : token;
    });
  }

  function paperAuthors(paper) {
    if (Array.isArray(paper.authors_list)) return paper.authors_list;
    if (Array.isArray(paper.authors)) return paper.authors;
    return String(paper._authorsText || '').split(/,\s*/).filter(Boolean);
  }

  function paperYear(paper) {
    var date = String(paper.published_date || '');
    var year = parseInt(date.slice(0, 4), 10);
    return Number.isFinite(year) ? year : (parseInt(paper.year, 10) || 0);
  }

  function citationLabel(count) {
    return count.toLocaleString('en-US') + (count === 1 ? ' citation' : ' citations');
  }

  function citationCount(paper) {
    var value = Number(paper.citations);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  /** Build TF-IDF vectors plus section, axis and author features once per catalog load. */
  function buildIndex(papers) {
    var docFreq = new Map();
    var docs = papers.map(function(paper) {
      // The title counts twice so that short summaries do not drown it out.
      var tokens = tokenize([paper.title, paper.title, paper.desc].join(' '));
      var counts = new Map();
      tokens.forEach(function(token) { counts.set(token, (counts.get(token) || 0) + 1); });
      counts.forEach(function(_, token) { docFreq.set(token, (docFreq.get(token) || 0) + 1); });
      return counts;
    });
    var total = papers.length;
    var entries = papers.map(function(paper, i) {
      var vector = new Map();
      var norm = 0;
      docs[i].forEach(function(count, token) {
        var df = docFreq.get(token) || 1;
        if (df < 2) return; // Terms unique to one paper cannot connect it to anything.
        var weight = (1 + Math.log(count)) * Math.log(total / df);
        vector.set(token, weight);
        norm += weight * weight;
      });
      norm = Math.sqrt(norm) || 1;
      vector.forEach(function(weight, token) { vector.set(token, weight / norm); });
      var sections = Array.isArray(paper.survey_section) ? paper.survey_section : [];
      var sectionWeights = new Map();
      sections.forEach(function(section, position) {
        if (!sectionWeights.has(section)) sectionWeights.set(section, position === 0 ? 2 : 1);
      });
      var sectionNorm = 0;
      sectionWeights.forEach(function(weight) { sectionNorm += weight * weight; });
      return {
        paper: paper,
        vector: vector,
        sections: sectionWeights,
        sectionNorm: Math.sqrt(sectionNorm) || 1,
        axes: ['loop_topology', 'sharing', 'depth_control'].map(function(key) {
          var value = paper[key];
          return value && value !== 'unspecified' ? value : '';
        }),
        claims: new Set(Array.isArray(paper.claims) ? paper.claims : []),
        authors: new Set(paperAuthors(paper).map(function(name) { return String(name).trim().toLowerCase(); }).filter(Boolean))
      };
    });
    var byId = new Map();
    entries.forEach(function(entry) { byId.set(entry.paper.id, entry); });
    return { entries: entries, byId: byId, cache: new Map() };
  }

  function textSimilarity(a, b) {
    var small = a.vector.size <= b.vector.size ? a.vector : b.vector;
    var large = small === a.vector ? b.vector : a.vector;
    var dot = 0;
    small.forEach(function(weight, token) {
      var other = large.get(token);
      if (other) dot += weight * other;
    });
    return dot;
  }

  function sectionSimilarity(a, b) {
    var dot = 0;
    a.sections.forEach(function(weight, section) {
      var other = b.sections.get(section);
      if (other) dot += weight * other;
    });
    return dot / (a.sectionNorm * b.sectionNorm);
  }

  function axisSimilarity(a, b) {
    var matches = 0;
    var compared = 0;
    for (var i = 0; i < a.axes.length; i += 1) {
      if (!a.axes[i] || !b.axes[i]) continue;
      compared += 1;
      if (a.axes[i] === b.axes[i]) matches += 1;
    }
    var union = new Set([].concat(Array.from(a.claims), Array.from(b.claims)));
    var shared = 0;
    a.claims.forEach(function(claim) { if (b.claims.has(claim)) shared += 1; });
    var axisPart = compared ? matches / compared : 0;
    var claimPart = union.size ? shared / union.size : 0;
    return 0.7 * axisPart + 0.3 * claimPart;
  }

  function sharesAuthor(a, b) {
    var small = a.authors.size <= b.authors.size ? a.authors : b.authors;
    var large = small === a.authors ? b.authors : a.authors;
    var found = false;
    small.forEach(function(name) { if (large.has(name)) found = true; });
    return found ? 1 : 0;
  }

  function similarity(a, b) {
    if (a === b) return 1;
    var key = a.paper.id < b.paper.id ? a.paper.id + '|' + b.paper.id : b.paper.id + '|' + a.paper.id;
    if (index.cache.has(key)) return index.cache.get(key);
    var score = WEIGHTS.text * textSimilarity(a, b)
      + WEIGHTS.sections * sectionSimilarity(a, b)
      + WEIGHTS.axes * axisSimilarity(a, b)
      + WEIGHTS.authors * sharesAuthor(a, b);
    index.cache.set(key, score);
    return score;
  }

  /** Pick the origin's nearest papers, then connect each node to its closest neighbours in that set. */
  function buildGraph(origin, size) {
    var neighbours = index.entries.filter(function(entry) { return entry !== origin; }).map(function(entry) {
      return { entry: entry, score: similarity(origin, entry) };
    }).sort(function(x, y) { return y.score - x.score; }).slice(0, size);
    var members = [{ entry: origin, score: 1 }].concat(neighbours);
    var nodes = members.map(function(member, i) {
      return {
        id: member.entry.paper.id,
        paper: member.entry.paper,
        entry: member.entry,
        score: member.score,
        origin: i === 0,
        year: paperYear(member.entry.paper),
        citations: citationCount(member.entry.paper)
      };
    });
    var edgeMap = new Map();
    nodes.forEach(function(node, i) {
      var ranked = nodes.map(function(other, j) {
        return { j: j, score: i === j ? -1 : similarity(node.entry, other.entry) };
      }).sort(function(x, y) { return y.score - x.score; });
      ranked.slice(0, 3).forEach(function(item) {
        var a = Math.min(i, item.j);
        var b = Math.max(i, item.j);
        var key = a + '-' + b;
        if (!edgeMap.has(key)) edgeMap.set(key, { source: nodes[a], target: nodes[b], score: item.score });
      });
    });
    var edges = Array.from(edgeMap.values());
    layout(nodes, edges);
    var byId = new Map();
    nodes.forEach(function(node) { byId.set(node.id, node); });
    return { nodes: nodes, edges: edges, byId: byId };
  }

  function nodeRadius(node) {
    return Math.min(26, 6 + 2.4 * Math.log2(1 + node.citations));
  }

  /** Deterministic force layout: springs along edges, repulsion between all nodes, origin held at the centre. */
  function layout(nodes, edges) {
    var cx = WIDTH / 2;
    var cy = HEIGHT / 2;
    var count = nodes.length;
    nodes.forEach(function(node, i) {
      node.r = nodeRadius(node);
      if (node.origin) {
        node.x = cx;
        node.y = cy;
        return;
      }
      // Start on a spiral ordered by similarity, so the result does not depend on randomness.
      var angle = i * 2.399963;
      var dist = 60 + (1 - Math.max(0, Math.min(1, node.score))) * 260 + i * 3;
      node.x = cx + Math.cos(angle) * dist;
      node.y = cy + Math.sin(angle) * dist * 0.75;
    });
    var maxScore = edges.reduce(function(max, edge) { return Math.max(max, edge.score); }, 0.01);
    for (var step = 0; step < 420; step += 1) {
      var cooling = 1 - step / 420;
      nodes.forEach(function(node) { node.fx = 0; node.fy = 0; });
      for (var i = 0; i < count; i += 1) {
        for (var j = i + 1; j < count; j += 1) {
          var a = nodes[i];
          var b = nodes[j];
          var dx = b.x - a.x;
          var dy = b.y - a.y;
          var distSq = dx * dx + dy * dy || 0.01;
          var dist = Math.sqrt(distSq);
          var minGap = a.r + b.r + 14;
          var push = 5200 / distSq + (dist < minGap ? (minGap - dist) * 0.9 : 0);
          var ux = dx / dist;
          var uy = dy / dist;
          a.fx -= ux * push; a.fy -= uy * push;
          b.fx += ux * push; b.fy += uy * push;
        }
      }
      edges.forEach(function(edge) {
        var s = edge.source;
        var t = edge.target;
        var dx = t.x - s.x;
        var dy = t.y - s.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        var strength = edge.score / maxScore;
        var rest = 70 + (1 - strength) * 150 + s.r + t.r;
        var pull = (dist - rest) * 0.035 * (0.4 + strength);
        var ux = dx / dist;
        var uy = dy / dist;
        s.fx += ux * pull; s.fy += uy * pull;
        t.fx -= ux * pull; t.fy -= uy * pull;
      });
      nodes.forEach(function(node) {
        if (node.origin) return;
        node.fx += (cx - node.x) * 0.006;
        node.fy += (cy - node.y) * 0.008;
        var limit = 14 * cooling + 0.6;
        node.x += Math.max(-limit, Math.min(limit, node.fx));
        node.y += Math.max(-limit, Math.min(limit, node.fy));
      });
    }
    fitToView(nodes);
  }

  /** Scale the finished layout into the drawing area, keeping room for labels. */
  function fitToView(nodes) {
    var pad = 46;
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    nodes.forEach(function(node) {
      minX = Math.min(minX, node.x - node.r); maxX = Math.max(maxX, node.x + node.r);
      minY = Math.min(minY, node.y - node.r); maxY = Math.max(maxY, node.y + node.r);
    });
    var scaleX = Math.min((WIDTH - 2 * pad) / Math.max(1, maxX - minX), 1.8);
    var scaleY = Math.min((HEIGHT - 2 * pad) / Math.max(1, maxY - minY), 1.8);
    // Fill the frame, but never stretch one axis more than 1.5x the other.
    scaleX = Math.min(scaleX, scaleY * 1.5);
    scaleY = Math.min(scaleY, scaleX * 1.5);
    var offsetX = (WIDTH - (maxX - minX) * scaleX) / 2;
    var offsetY = (HEIGHT - (maxY - minY) * scaleY) / 2;
    nodes.forEach(function(node) {
      node.x = offsetX + (node.x - minX) * scaleX;
      node.y = offsetY + (node.y - minY) * scaleY;
    });
  }

  function shortLabel(paper) {
    var authors = paperAuthors(paper);
    var first = String(authors[0] || '').trim();
    var surname = first ? first.split(/\s+/).pop() : '';
    var year = paperYear(paper);
    return (surname ? surname + (authors.length > 1 ? ' et al.' : '') : 'Anon.') + (year ? ', ' + year : '');
  }

  /** Shade by publication-date rank within the graph, so a mostly recent graph still shows its order. */
  function dateShades(nodes) {
    var dated = nodes.map(function(node) {
      return { id: node.id, date: String(node.paper.published_date || node.year || '') };
    }).sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var shades = new Map();
    dated.forEach(function(item, rank) {
      shades.set(item.id, Math.round(25 + 75 * (dated.length > 1 ? rank / (dated.length - 1) : 1)));
    });
    return shades;
  }

  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function(key) { el.setAttribute(key, String(attrs[key])); });
    return el;
  }

  function primaryUrl(paper) {
    /* global getPrimaryPaperUrl */
    if (typeof getPrimaryPaperUrl === 'function') {
      var url = getPrimaryPaperUrl(paper);
      if (url) return url;
    }
    var links = paper.links || {};
    return links.arxiv || links.paper || links.openreview || '';
  }

  function venueLabel(paper) {
    /* global getPaperVenueLabel */
    if (typeof getPaperVenueLabel === 'function') return getPaperVenueLabel(paper);
    return paper.venue || '';
  }

  function panel() {
    return document.getElementById('graph-panel');
  }

  function buildShell() {
    var root = panel();
    if (!root || built) return;
    built = true;
    root.innerHTML = ''
      + '<header class="graph-header">'
      + '  <div>'
      + '    <div class="stats-eyebrow">Connected papers</div>'
      + '    <h2>Similar-papers graph</h2>'
      + '    <p class="graph-scope">Pick a paper to see the catalog papers most similar to it. Similarity comes from the papers\' summaries, topic-map sections, loop design and shared authors, not from citation links. Click a paper to keep its neighbours highlighted; click empty space to clear.</p>'
      + '  </div>'
      + '  <div class="graph-controls">'
      + '    <div class="graph-control graph-origin-control">'
      + '      <label for="graph-origin-input">Origin paper</label>'
      + '      <div class="graph-combobox">'
      + '        <svg class="graph-combobox-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
      + '        <input id="graph-origin-input" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="graph-origin-listbox" autocomplete="off" spellcheck="false" placeholder="Search by title or author…">'
      + '        <ul class="graph-combobox-list" id="graph-origin-listbox" role="listbox" aria-label="Matching papers" hidden></ul>'
      + '      </div>'
      + '    </div>'
      + '    <label class="graph-control"><span>Papers</span><select id="graph-size-select">'
      + GRAPH_SIZES.map(function(size) { return '<option value="' + size + '">' + size + '</option>'; }).join('')
      + '    </select></label>'
      + '  </div>'
      + '</header>'
      + '<div class="graph-body">'
      + '  <div class="graph-canvas-wrap">'
      + '    <svg id="graph-svg" class="graph-svg" viewBox="0 0 ' + WIDTH + ' ' + HEIGHT + '" role="group" aria-labelledby="graph-svg-title"><title id="graph-svg-title">Similar-papers graph</title></svg>'
      + '    <div class="graph-legend" aria-hidden="true">'
      + '      <span><i class="graph-legend-size"></i>Size: citations</span>'
      + '      <span><i class="graph-legend-year"></i>Shade: older → newer</span>'
      + '      <span><i class="graph-legend-line"></i>Line: strong similarity</span>'
      + '      <span><i class="graph-legend-origin"></i>Origin</span>'
      + '    </div>'
      + '    <div class="graph-tooltip" id="graph-tooltip" hidden></div>'
      + '  </div>'
      + '  <aside class="graph-side" aria-label="Papers in the graph">'
      + '    <div class="graph-selected" id="graph-selected" aria-live="polite"></div>'
      + '    <h3 class="graph-list-title">Most similar papers</h3>'
      + '    <ol class="graph-list" id="graph-list"></ol>'
      + '  </aside>'
      + '</div>';

    initCombobox();
    var sizeSelect = document.getElementById('graph-size-select');
    sizeSelect.value = String(graphSize);
    sizeSelect.addEventListener('change', function() {
      graphSize = parseInt(sizeSelect.value, 10) || 30;
      render();
    });
    root.addEventListener('click', function(event) {
      var recenter = event.target.closest('[data-graph-origin]');
      if (recenter) {
        setOrigin(recenter.getAttribute('data-graph-origin'));
        // The pressed button is gone; continue from the new origin's title.
        var heading = document.querySelector('#graph-selected h3');
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
        return;
      }
      var pick = event.target.closest('[data-graph-select]');
      if (pick) {
        pinNode(pick.getAttribute('data-graph-select'));
        return;
      }
    });
    // A click on empty canvas space releases the pinned neighbourhood.
    document.getElementById('graph-svg').addEventListener('click', function(event) {
      if (event.target.closest('.graph-node')) return;
      var near = nearestNode(this, event);
      if (near) pinNode(near.id);
      else clearPin();
    });
  }

  /* ── Origin search: a styled combobox instead of the browser's native datalist ── */

  var COMBO_LIMIT = 40;

  /** Rank catalog papers for a query: title prefix, then title phrase, then all words in title or authors. */
  function searchPapers(query) {
    var text = String(query || '').trim().toLowerCase();
    if (!index) return [];
    if (!text) {
      return index.entries.slice().sort(function(a, b) { return citationCount(b.paper) - citationCount(a.paper); })
        .slice(0, 8).map(function(entry) { return entry.paper; });
    }
    var words = text.split(/\s+/).filter(Boolean);
    var scored = [];
    index.entries.forEach(function(entry) {
      var title = String(entry.paper.title || '').toLowerCase();
      var haystack = title + ' ' + paperAuthors(entry.paper).join(' ').toLowerCase();
      if (!words.every(function(word) { return haystack.indexOf(word) !== -1; })) return;
      var rank = title.indexOf(text) === 0 ? 0 : title.indexOf(text) !== -1 ? 1 : words.every(function(word) { return title.indexOf(word) !== -1; }) ? 2 : 3;
      scored.push({ paper: entry.paper, rank: rank });
    });
    scored.sort(function(a, b) { return a.rank - b.rank || citationCount(b.paper) - citationCount(a.paper); });
    return scored.slice(0, COMBO_LIMIT).map(function(item) { return item.paper; });
  }

  /** Escape a title and wrap each query word in <mark>. */
  function markMatches(title, query) {
    var words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    var safe = String(title || '');
    if (!words.length) return esc(safe);
    var lower = safe.toLowerCase();
    var marks = new Array(safe.length).fill(false);
    words.forEach(function(word) {
      var at = lower.indexOf(word);
      while (at !== -1) {
        for (var k = at; k < at + word.length; k += 1) marks[k] = true;
        at = lower.indexOf(word, at + word.length);
      }
    });
    var out = '';
    var open = false;
    for (var i = 0; i < safe.length; i += 1) {
      if (marks[i] && !open) { out += '<mark>'; open = true; }
      if (!marks[i] && open) { out += '</mark>'; open = false; }
      out += esc(safe[i]);
    }
    return out + (open ? '</mark>' : '');
  }

  function comboElements() {
    return { input: document.getElementById('graph-origin-input'), list: document.getElementById('graph-origin-listbox') };
  }

  function openCombo(query) {
    var el = comboElements();
    if (!el.input || !el.list || !index) return;
    comboResults = searchPapers(query);
    comboActive = comboResults.length ? 0 : -1;
    var heading = String(query || '').trim() ? '' : '<li class="graph-combobox-heading" role="presentation">Most cited</li>';
    el.list.innerHTML = comboResults.length
      ? heading + comboResults.map(function(paper, i) {
        var meta = [shortLabel(paper), paper.citations ? citationLabel(Number(paper.citations)) : ''].filter(Boolean).join(' · ');
        return '<li class="graph-combobox-option' + (paper.id === originId ? ' is-current' : '') + '" role="option" id="graph-origin-option-' + i
          + '" data-index="' + i + '" aria-selected="' + (i === comboActive) + '">'
          + '<span class="graph-combobox-title">' + markMatches(paper.title, query) + '</span>'
          + '<span class="graph-combobox-meta">' + esc(meta) + (paper.id === originId ? ' · current origin' : '') + '</span></li>';
      }).join('')
      : '<li class="graph-combobox-empty" role="presentation">No catalog paper matches “' + esc(String(query).trim()) + '”.</li>';
    el.list.hidden = false;
    el.input.setAttribute('aria-expanded', 'true');
    syncComboActive();
  }

  function closeCombo(restoreTitle) {
    var el = comboElements();
    if (!el.list) return;
    el.list.hidden = true;
    el.input.setAttribute('aria-expanded', 'false');
    el.input.removeAttribute('aria-activedescendant');
    comboActive = -1;
    if (restoreTitle && index && index.byId.has(originId)) el.input.value = index.byId.get(originId).paper.title;
  }

  function syncComboActive() {
    var el = comboElements();
    var options = el.list.querySelectorAll('.graph-combobox-option');
    options.forEach(function(option, i) {
      var on = i === comboActive;
      option.setAttribute('aria-selected', String(on));
      option.classList.toggle('is-active', on);
      if (on) {
        el.input.setAttribute('aria-activedescendant', option.id);
        var top = option.offsetTop;
        var bottom = top + option.offsetHeight;
        if (top < el.list.scrollTop) el.list.scrollTop = top;
        else if (bottom > el.list.scrollTop + el.list.clientHeight) el.list.scrollTop = bottom - el.list.clientHeight;
      }
    });
    if (comboActive < 0) el.input.removeAttribute('aria-activedescendant');
  }

  function chooseComboResult(i) {
    var paper = comboResults[i];
    if (!paper) return;
    var el = comboElements();
    el.input.value = paper.title;
    closeCombo(false);
    // Focus stays in the field for the next search; on touch it leaves so the keyboard closes.
    if (window.matchMedia('(pointer: coarse)').matches) el.input.blur();
    setOrigin(paper.id);
  }

  function initCombobox() {
    var el = comboElements();
    el.input.addEventListener('focus', function() {
      el.input.select();
      openCombo('');
    });
    el.input.addEventListener('input', function() { openCombo(el.input.value); });
    el.input.addEventListener('keydown', function(event) {
      var open = !el.list.hidden;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!open) { openCombo(el.input.value); return; }
        if (!comboResults.length) return;
        var step = event.key === 'ArrowDown' ? 1 : -1;
        comboActive = (comboActive + step + comboResults.length) % comboResults.length;
        syncComboActive();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (open && comboActive >= 0) chooseComboResult(comboActive);
      } else if (event.key === 'Escape') {
        if (open) {
          event.preventDefault();
          closeCombo(true);
        }
      }
    });
    el.input.addEventListener('blur', function() { closeCombo(true); });
    // mousedown (not click) so the choice lands before the input's blur closes the list.
    el.list.addEventListener('mousedown', function(event) {
      var option = event.target.closest('.graph-combobox-option');
      event.preventDefault();
      if (option) chooseComboResult(parseInt(option.getAttribute('data-index'), 10));
    });
    el.list.addEventListener('mousemove', function(event) {
      var option = event.target.closest('.graph-combobox-option');
      if (!option) return;
      var i = parseInt(option.getAttribute('data-index'), 10);
      if (i !== comboActive) {
        comboActive = i;
        syncComboActive();
      }
    });
  }

  function defaultOriginId() {
    var selected = typeof readingDeskSelectedId !== 'undefined' ? readingDeskSelectedId : ''; /* global readingDeskSelectedId */
    if (selected && index.byId.has(selected)) return selected;
    var best = index.entries.slice().sort(function(a, b) { return citationCount(b.paper) - citationCount(a.paper); })[0];
    return best ? best.paper.id : '';
  }

  function setOrigin(id) {
    if (!index || !index.byId.has(id)) return;
    originId = id;
    selectedId = id;
    pinnedId = '';
    render();
  }

  function render() {
    var origin = index.byId.get(originId);
    if (!origin) return;
    current = buildGraph(origin, graphSize);
    var input = document.getElementById('graph-origin-input');
    if (input && document.activeElement !== input) input.value = origin.paper.title;
    drawGraph();
    drawList();
    if (pinnedId && !current.byId.has(pinnedId)) pinnedId = '';
    showDetails(selectedId && current.byId.has(selectedId) ? selectedId : originId);
    restoreHighlight();
  }

  function drawGraph() {
    var svg = document.getElementById('graph-svg');
    var title = document.getElementById('graph-svg-title');
    Array.from(svg.childNodes).forEach(function(child) { if (child !== title) svg.removeChild(child); });
    title.textContent = 'Similar-papers graph around ' + current.nodes[0].paper.title;
    var shades = dateShades(current.nodes);
    var maxEdge = current.edges.reduce(function(max, edge) { return Math.max(max, edge.score); }, 0.01);
    var edgeLayer = svgEl('g', { class: 'graph-edges' });
    current.edges.forEach(function(edge) {
      var line = svgEl('line', {
        x1: edge.source.x.toFixed(1), y1: edge.source.y.toFixed(1),
        x2: edge.target.x.toFixed(1), y2: edge.target.y.toFixed(1),
        class: 'graph-edge',
        'data-a': edge.source.id, 'data-b': edge.target.id
      });
      line.style.strokeOpacity = (0.18 + 0.6 * edge.score / maxEdge).toFixed(2);
      line.style.strokeWidth = (0.8 + 2.2 * edge.score / maxEdge).toFixed(2);
      edgeLayer.appendChild(line);
    });
    svg.appendChild(edgeLayer);
    var nodeLayer = svgEl('g', { class: 'graph-nodes' });
    var labelled = new Set(current.nodes.slice().sort(function(a, b) { return b.r - a.r; }).slice(0, 12).map(function(node) { return node.id; }));
    current.nodes.forEach(function(node) {
      var group = svgEl('g', {
        class: 'graph-node' + (node.origin ? ' is-origin' : ''),
        transform: 'translate(' + node.x.toFixed(1) + ',' + node.y.toFixed(1) + ')',
        tabindex: '0',
        role: 'button',
        'data-id': node.id,
        'aria-label': node.paper.title + ' (' + shortLabel(node.paper) + ')' + (node.origin ? ', origin paper' : '')
      });
      var circle = svgEl('circle', { r: node.r.toFixed(1) });
      circle.style.setProperty('--graph-shade', shades.get(node.id) + '%');
      group.appendChild(circle);
      if (node.origin || labelled.has(node.id)) {
        var label = svgEl('text', { y: (node.r + 13).toFixed(1), class: 'graph-label' });
        label.textContent = shortLabel(node.paper);
        group.appendChild(label);
      }
      group.addEventListener('mouseenter', function(event) { highlight(node.id, true); showTooltip(node, event); });
      group.addEventListener('mousemove', function(event) { showTooltip(node, event); });
      group.addEventListener('mouseleave', function() { restoreHighlight(); hideTooltip(); });
      group.addEventListener('focus', function() { highlight(node.id, true); });
      group.addEventListener('blur', function() { restoreHighlight(); });
      group.addEventListener('click', function() { pinNode(node.id); });
      group.addEventListener('dblclick', function() { setOrigin(node.id); });
      group.addEventListener('keydown', function(event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          pinNode(node.id);
        } else if (event.key === 'Escape') {
          clearPin();
        }
      });
      nodeLayer.appendChild(group);
    });
    svg.appendChild(nodeLayer);
  }

  function drawList() {
    var list = document.getElementById('graph-list');
    list.innerHTML = current.nodes.slice(1).map(function(node) {
      return '<li><button type="button" class="graph-list-item" data-graph-select="' + esc(node.id) + '">'
        + '<span class="graph-list-name">' + esc(node.paper.title) + '</span>'
        + '<span class="graph-list-meta">' + esc(shortLabel(node.paper))
        + (node.citations ? ' · ' + citationLabel(node.citations) : '')
        + ' · ' + Math.round(node.score * 100) + '% similar</span></button></li>';
    }).join('');
  }

  /**
   * Highlight one node and its direct neighbours. With dim set, everything else fades;
   * hover and keyboard focus use this, and so does a pinned (clicked) node.
   */
  function highlight(id, dim) {
    var svg = document.getElementById('graph-svg');
    if (!svg) return;
    var linked = new Set(id ? [id] : []);
    svg.querySelectorAll('.graph-edge').forEach(function(line) {
      var on = id && (line.getAttribute('data-a') === id || line.getAttribute('data-b') === id);
      line.classList.toggle('is-active', Boolean(on));
      if (on) {
        linked.add(line.getAttribute('data-a'));
        linked.add(line.getAttribute('data-b'));
      }
    });
    svg.classList.toggle('has-focus', Boolean(id && dim));
    svg.querySelectorAll('.graph-node').forEach(function(group) {
      var nodeId = group.getAttribute('data-id');
      group.classList.toggle('is-linked', linked.has(nodeId));
      group.classList.toggle('is-selected', nodeId === pinnedId);
    });
  }

  /** Return to the resting state: the pinned neighbourhood if any, otherwise no highlight. */
  function restoreHighlight() {
    highlight(pinnedId, Boolean(pinnedId));
  }

  /** Click on a node (or its list row): keep only it and its neighbours highlighted until cleared. */
  function pinNode(id) {
    if (!current || !current.byId.has(id)) return;
    pinnedId = id;
    selectedId = id;
    showDetails(id);
    restoreHighlight();
  }

  /** On a phone the drawing shrinks to small dots: a tap that just misses one still means that paper. */
  function nearestNode(svg, event) {
    if (!current || !window.matchMedia('(pointer: coarse)').matches) return null;
    var box = svg.getBoundingClientRect();
    var scale = Math.min(box.width / WIDTH, box.height / HEIGHT);
    var left = box.left + (box.width - WIDTH * scale) / 2;
    var top = box.top + (box.height - HEIGHT * scale) / 2;
    var reach = 24;
    return current.nodes.reduce(function(best, node) {
      var distance = Math.hypot(left + node.x * scale - event.clientX, top + node.y * scale - event.clientY);
      return distance < reach && (!best || distance < best.distance) ? { id: node.id, distance: distance } : best;
    }, null);
  }

  /** Click on empty canvas space: release the pin and show the origin again. */
  function clearPin() {
    if (!pinnedId) return;
    pinnedId = '';
    selectedId = originId;
    showDetails(originId);
    restoreHighlight();
  }

  function showDetails(id) {
    var node = current && current.byId.get(id);
    if (!node) return;
    var paper = node.paper;
    var url = primaryUrl(paper);
    var authors = paperAuthors(paper);
    document.getElementById('graph-selected').innerHTML = ''
      + '<div class="graph-selected-kicker">' + (node.origin ? 'Origin paper' : Math.round(node.score * 100) + '% similar to the origin') + '</div>'
      + '<h3>' + esc(paper.title) + '</h3>'
      + '<p class="graph-selected-meta">' + esc(authors.slice(0, 4).join(', ') + (authors.length > 4 ? ', et al.' : ''))
      + '<br>' + esc([venueLabel(paper), paperYear(paper) || ''].filter(Boolean).join(' · '))
      + (node.citations ? ' · ' + citationLabel(node.citations) : '') + '</p>'
      + (paper.desc ? '<p class="graph-selected-desc">' + esc(paper.desc) + '</p>' : '')
      + '<div class="graph-selected-actions">'
      + (url ? '<a class="graph-action graph-action-primary" href="' + esc(url) + '" target="_blank" rel="noopener">Open paper ↗</a>' : '')
      + (node.origin ? '' : '<button type="button" class="graph-action" data-graph-origin="' + esc(paper.id) + '">Build graph from this paper</button>')
      + '</div>';
    document.querySelectorAll('.graph-list-item').forEach(function(button) {
      var on = button.getAttribute('data-graph-select') === pinnedId;
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
  }

  function showTooltip(node, event) {
    var tip = document.getElementById('graph-tooltip');
    var wrap = tip && tip.parentElement;
    if (!tip || !wrap) return;
    tip.innerHTML = '<strong>' + esc(node.paper.title) + '</strong><span>' + esc(shortLabel(node.paper))
      + (node.citations ? ' · ' + citationLabel(node.citations) : '') + '</span>';
    tip.hidden = false;
    var box = wrap.getBoundingClientRect();
    var x = event.clientX - box.left + 14;
    var y = event.clientY - box.top + 14;
    tip.style.left = Math.min(x, box.width - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.min(y, box.height - tip.offsetHeight - 8) + 'px';
  }

  function hideTooltip() {
    var tip = document.getElementById('graph-tooltip');
    if (tip) tip.hidden = true;
  }

  function ensureIndex() {
    var papers = catalogPapers();
    if (!papers.length) return false;
    if (!index || index.entries.length !== papers.length) {
      index = buildIndex(papers);
    }
    return true;
  }

  /** Called whenever the Graph tab becomes visible. Safe to call before the catalog has loaded. */
  function showPaperGraph() {
    buildShell();
    if (!ensureIndex()) {
      var list = document.getElementById('graph-list');
      /* global CATALOG_DATA_ERROR, createCatalogRetryButton */
      var failed = typeof CATALOG_DATA_ERROR !== 'undefined' && CATALOG_DATA_ERROR;
      if (list) {
        list.innerHTML = '<li class="graph-loading">' + (failed ? 'The catalog could not be loaded. ' : 'Loading the catalog…') + '</li>';
        if (failed) list.firstChild.appendChild(createCatalogRetryButton());
      }
      return;
    }
    if (!originId || !index.byId.has(originId)) originId = defaultOriginId();
    if (!current || current.nodes[0].id !== originId) {
      selectedId = originId;
      render();
    }
  }

  /** Open the Graph tab centred on one paper (used by the reading-desk detail pane). */
  function openPaperGraph(id) {
    originId = id;
    selectedId = id;
    pinnedId = '';
    current = null;
    /* global setTopLevelTab */
    if (typeof setTopLevelTab === 'function') setTopLevelTab('graph', { userInitiated: true });
    else showPaperGraph();
  }

  // "Similar papers graph" buttons in the reading-desk detail pane.
  document.addEventListener('click', function(event) {
    var trigger = event.target.closest && event.target.closest('[data-graph-paper]');
    if (!trigger) return;
    event.preventDefault();
    // Switching tabs closes the reading-desk dialog through syncReadingDeskPanel().
    openPaperGraph(trigger.getAttribute('data-graph-paper'));
  });

  window.showPaperGraph = showPaperGraph;
  window.openPaperGraph = openPaperGraph;
  // Exposed for tests.
  window.PaperGraphInternals = { tokenize: tokenize, buildIndex: buildIndex, buildGraph: function(papers, id, size) {
    index = buildIndex(papers);
    return buildGraph(index.byId.get(id), size);
  } };
})();
