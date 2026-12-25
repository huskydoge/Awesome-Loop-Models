/* Reading-desk selection, resizable columns and saved light/dark preference. No dependencies. */
let readingDeskTheme = 'light';
const readingDeskWide = window.matchMedia('(min-width: 1120px)');
let readingDeskSelectedId = '';
let readingDeskSplit = 47.5;
let readingDeskDetailCollapsed = false;
// Paper whose row opened the narrow-screen modal; its row gets focus back when the modal closes.
let readingDeskModalOpener = '';
// Set once the reader opens a paper; see syncReadingDeskButtons().
let readingDeskOpened = false;
const READING_DESK_COLLAPSE_WIDTH = 220;

/** Resolve a saved preference, including invalid or missing storage values. */
function resolveReadingDeskTheme(preference) {
  return preference === 'dark' ? 'dark' : 'light';
}

/** Apply before first paint; storage failure must not prevent manual switching. */
function applyReadingDeskTheme(preference) {
  readingDeskTheme = resolveReadingDeskTheme(preference);
  document.documentElement.dataset.theme = readingDeskTheme;
  const button = document.getElementById('desk-theme-toggle');
  if (button) {
    const label = readingDeskTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
  }
}

/** Toggle the two themes even when browser storage is unavailable. */
function toggleReadingDeskTheme() {
  const next = readingDeskTheme === 'dark' ? 'light' : 'dark';
  const root = document.documentElement;
  // Per-control colour transitions would make the switch uneven, so they pause while the theme changes.
  const apply = function() {
    if (root.classList) root.classList.add('theme-switching');
    applyReadingDeskTheme(next);
  };
  const done = function() { if (root.classList) root.classList.remove('theme-switching'); };
  // The transition applies the theme a frame later; a second click must already see the new target.
  readingDeskTheme = next;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition === 'function' && !reduceMotion) {
    // One even cross-fade of the whole page where View Transitions exist.
    const transition = document.startViewTransition(apply);
    // A second click skips the running transition; its theme is still applied, so the rejection is expected.
    if (transition.ready) transition.ready.catch(function() {});
    transition.finished.then(done, done);
  } else {
    apply();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function() { requestAnimationFrame(done); });
    else done();
  }
  try { localStorage.setItem('loop-models-theme', next); } catch (_) { /* Switching still works without persistence. */ }
}

try { readingDeskTheme = localStorage.getItem('loop-models-theme') || 'light'; } catch (_) { /* Private browsing may deny storage. */ }
applyReadingDeskTheme(readingDeskTheme);

/** Retain a visible selection, otherwise use the first displayed record. */
function chooseReadingDeskPaper(papers, selectedId) {
  return papers.find(function(paper) { return paper.id === selectedId; }) || papers[0] || null;
}

/** Position table explanations in the viewport, outside the horizontal scroll clip. */
function positionInfluenceExplanation(button) {
  if (!button.closest('.paper-table-number')) return;
  const box = button.querySelector('.influence-explanation');
  const rect = button.getBoundingClientRect();
  box.style.left = Math.max(12, Math.min(rect.right - box.offsetWidth, window.innerWidth - box.offsetWidth - 12)) + 'px';
  box.style.top = (rect.bottom + box.offsetHeight <= window.innerHeight - 12
    ? rect.bottom : Math.max(12, rect.top - box.offsetHeight)) + 'px';
}

/** Build a best-effort alphaXiv image URL only from a validated arXiv identifier. */
function getReadingDeskThumbnailUrl(paper) {
  if (paper.entry_type === 'blog') return '';
  const links = paper.links || {};
  const match = String(links.arxiv || links.alphaxiv || '').match(/^https?:\/\/(?:www\.)?(?:arxiv\.org\/(?:abs|pdf)|alphaxiv\.org\/abs)\/(\d{4}\.\d{4,5})(v[1-9]\d*)?(?:\.pdf)?\/?(?:[?#].*)?$/)
    || String(paper.arxiv_id || paper.id || '').match(/^(\d{4}\.\d{4,5})(v[1-9]\d*)?$/);
  // ponytail: Unversioned records try v1; resolve alphaXiv version IDs if coverage needs it.
  return match ? 'https://thumbnails.assets.alphaxiv.org/' + match[1] + (match[2] || 'v1') + '.png' : '';
}

/** Return the small preview stored with the site, when the build recorded one. */
function getLocalThumbnailUrl(paper) {
  return paper.thumb ? 'assets/thumbs/' + encodeURIComponent(paper.id) + '.webp' : '';
}

/** Render a page preview: the stored thumbnail, or alphaXiv's image for papers added since the last thumbnail run. */
function renderThumbnailHtml(paper) {
  const url = getLocalThumbnailUrl(paper) || getReadingDeskThumbnailUrl(paper);
  return url ? '<img src="' + escapeHtml(url) + '" alt="" width="48" height="62" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">' : '';
}

/** Describe every section placement and design axis, including unspecified values. */
function renderReadingDeskSurveyHtml(paper) {
  const sections = paper._sections || [];
  const sectionsHtml = sections.length
    ? '<div class="desk-survey-sections">' + sections.map(function(sectionId, index) {
      return renderSectionBadgeHtml(sectionId, index === 0, false);
    }).join('') + '</div>'
    : '<p>Not yet placed in a section.</p>';
  if (paper.entry_type === 'blog') return sectionsHtml;
  const axesHtml = FACET_GROUPS.map(function(group) {
    const entries = (paper._axisEntries || []).filter(function(entry) { return entry.group === group; });
    const specified = entries.filter(function(entry) { return entry.value !== 'unspecified'; });
    const valueHtml = specified.length
      ? '<div class="paper-chips">' + specified.map(function(entry) { return renderAxisChipHtml(entry, true); }).join('') + '</div>'
      : '<span class="desk-axis-unspecified">' + (entries.length ? 'unspecified' : 'none recorded') + '</span>';
    return '<div><dt>' + escapeHtml(getFacetGroupLabel(group)) + '</dt><dd>' + valueHtml + '</dd></div>';
  }).join('');
  return sectionsHtml + '<dl class="desk-axis-list">' + axesHtml + '</dl>';
}

let readingDeskRenderedId = '';

/** Reuse catalog renderers so section placements, scope notes and every source stay available. */
function renderReadingDeskDetail(paper) {
  const content = document.getElementById('paper-detail-content');
  // index.html ships the first paper's details; the first render of that paper keeps them.
  const shipped = content.dataset && content.dataset.paper;
  if (shipped) delete content.dataset.paper;
  if (paper && shipped === paper.id && content.dataset.catalog === CATALOG_KEY) { readingDeskRenderedId = paper.id; return; }
  if (!paper) {
    content.innerHTML = '<header class="desk-detail-header"><div class="desk-detail-kicker">Reading desk</div><h2 id="paper-detail-title">Nothing selected</h2></header>';
    return;
  }
  const primaryUrl = getPrimaryPaperUrl(paper);
  const thumbnailUrl = getReadingDeskThumbnailUrl(paper);
  const previewUrl = getLocalThumbnailUrl(paper);
  const metricsHtml = renderMetricsHtml(paper);
  // The pane is one persistent scroller, so a different paper must start at its top.
  if (readingDeskRenderedId !== paper.id) { content.scrollTop = 0; readingDeskRenderedId = paper.id; }
  content.innerHTML = '<header class="desk-detail-header"><div class="desk-detail-kicker">' + (paper.entry_type === 'blog' ? 'From the blogs' : 'From the collection') + '</div>'
    + (thumbnailUrl ? '<div class="desk-detail-visual">' : '')
    + (thumbnailUrl ? '<a class="desk-card-preview desk-detail-preview" href="' + escapeHtml(primaryUrl || thumbnailUrl)
      + '" target="_blank" rel="noopener noreferrer" aria-label="Open paper: ' + escapeHtml(paper.title) + '">'
      // The stored thumbnail shows at once; the full-size page fades in over it.
      + (previewUrl ? '<img class="desk-preview-small" src="' + escapeHtml(previewUrl) + '" alt="" width="144" height="186">' : '')
      + '<img src="' + thumbnailUrl + '" alt="" width="144" height="186" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="'
      + (previewUrl ? 'this.remove()' : 'this.parentElement.remove()') + '"></a>' : '')
    + (thumbnailUrl ? '</div>' : '')
    + '<h2 id="paper-detail-title">' + escapeHtml(paper.title) + '</h2>'
    + '<p class="desk-detail-authors">' + escapeHtml(paper._authorsText) + '</p>'
    + '<div class="desk-detail-meta"><span>' + escapeHtml(getPaperVenueLabel(paper)) + '</span><time datetime="' + escapeHtml(getPaperDisplayDate(paper)) + '">' + escapeHtml(formatRowDate(getPaperDisplayDate(paper), true) || getPaperDisplayDate(paper)) + '</time>'
    + (paper.must_read ? '<span class="desk-must-read">Must read</span>' : '')
    + renderSurveyCoreBadgeHtml(paper) + renderCatalogFitBadgeHtml(paper) + metricsHtml + '</div>'
    + '<div class="desk-primary-actions">'
    + (primaryUrl ? '<a class="desk-open-paper" href="' + escapeHtml(primaryUrl) + '" target="_blank" rel="noopener">Open ' + (paper.entry_type === 'blog' ? 'blog' : 'paper') + ' ↗</a>' : '')
    + (paper.entry_type === 'blog' ? '' : '<button type="button" class="desk-graph-link" data-graph-paper="' + escapeHtml(paper.id) + '">Similar papers graph</button>')
    + '</div></header>'
    + '<div class="desk-detail-body" tabindex="0" role="region" aria-label="Resource details">'
    + '<section class="desk-detail-section"><h3>Summary</h3><p>' + escapeHtml(paper.desc || 'No summary is available yet. Follow the source for the full text.') + '</p>' + renderCatalogFitNoteHtml(paper) + '</section>'
    + '<section class="desk-detail-section"><h3>Topic-map placement</h3>' + renderReadingDeskSurveyHtml(paper) + '</section>'
    + '<section class="desk-detail-section" aria-labelledby="desk-sources-title"><h3 id="desk-sources-title">Sources</h3><div class="paper-links">' + renderPaperLinksHtml(paper, false) + '</div>'
    + (paper._addedDate ? '<p class="desk-added-date">Added to the collection ' + escapeHtml(formatRowDate(paper._addedDate, true) || paper._addedDate) + '</p>' : '') + '</section>'
    + '<section class="desk-detail-section desk-discussion" aria-labelledby="desk-discussion-title"><h3 id="desk-discussion-title">Discussion</h3>' + renderCommunityCommentsHtml(paper, true) + '</section></div>';
}

/** Update selection from real visible records, never from presentation text. */
function syncReadingDeskSelection(papers) {
  // Section order is the displayed order, which can differ from a global date sort.
  const firstCard = document.querySelector('.paper-card[data-id]');
  const firstId = firstCard ? firstCard.dataset.id : '';
  const retained = papers.some(function(paper) { return paper.id === readingDeskSelectedId; });
  const paper = chooseReadingDeskPaper(papers, retained ? readingDeskSelectedId : firstId);
  readingDeskSelectedId = paper ? paper.id : '';
  syncReadingDeskButtons();
  renderReadingDeskDetail(paper);
}

/** Keep selection and disclosure state consistent after every open or close path. */
function syncReadingDeskButtons() {
  const open = document.getElementById('paper-detail').open;
  // Without the details column nothing is selected until the reader opens a paper; then the row marks the place.
  const marksSelection = readingDeskWide.matches || readingDeskOpened;
  document.querySelectorAll('.desk-paper-select').forEach(function(button) {
    const selected = marksSelection && button.dataset.paperId === readingDeskSelectedId;
    button.setAttribute('aria-pressed', String(selected));
    button.setAttribute('aria-expanded', String(selected && open));
    button.closest('.paper-card').classList.toggle('is-selected', selected);
  });
}

/** Keep a nonmodal desktop column; narrow screens use the native modal focus trap. */
function syncReadingDeskPanel() {
  const dialog = document.getElementById('paper-detail');
  if (!dialog) return;
  const layout = document.querySelector('.layout');
  const wideList = readingDeskWide.matches && !document.body.classList.contains('stats-mode')
    && !document.body.classList.contains('briefing-mode')
    && !layout.classList.contains('table-view-active');
  const collapsed = wideList && readingDeskDetailCollapsed;
  const showColumn = wideList && !collapsed;
  layout.classList.toggle('desk-detail-collapsed', collapsed);
  document.getElementById('desk-show-details').hidden = !collapsed;
  // The open property skips the dialog focusing steps that show() runs; a side column must not take focus.
  if (showColumn && !dialog.open) dialog.open = true;
  if (!showColumn && dialog.open) dialog.close();
  document.getElementById('desk-divider').hidden = !showColumn;
  if (showColumn) setReadingDeskSplit(readingDeskSplit);
  syncReadingDeskButtons();
}

/** Move focus back to the list row whose details were showing; false when that row is not rendered. */
function focusReadingDeskSelectedRow() {
  const button = Array.prototype.find.call(document.querySelectorAll('.desk-paper-select'), function(candidate) {
    return candidate.dataset.paperId === readingDeskSelectedId;
  });
  if (!button) return false;
  button.focus({ preventScroll: true });
  return true;
}

/** Desktop closing widens the unchanged cards; both layouts return focus to the row that opened the details. */
function closeReadingDeskDetail() {
  if (readingDeskWide.matches) {
    setReadingDeskDetailCollapsed(true);
    focusReadingDeskSelectedRow();
  } else document.getElementById('paper-detail').close();
}

/** Clicking the visible selection toggles it closed; other papers replace the detail. */
function selectReadingDeskPaper(paper) {
  const dialog = document.getElementById('paper-detail');
  if (dialog.open && paper.id === readingDeskSelectedId) {
    closeReadingDeskDetail();
    return;
  }
  readingDeskSelectedId = paper.id;
  readingDeskOpened = true;
  renderReadingDeskDetail(paper);
  if (!readingDeskWide.matches) {
    readingDeskModalOpener = paper.id;
    dialog.showModal();
  }
  else if (readingDeskDetailCollapsed) setReadingDeskDetailCollapsed(false);
  syncReadingDeskButtons();
}

/** Keep the list readable and allow the detail pane to reach its collapse threshold. */
function clampReadingDeskSplit(percent, width) {
  const minimum = Math.min(50, 360 / Math.max(1, width) * 100);
  const maximum = 100 - Math.min(50, READING_DESK_COLLAPSE_WIDTH / Math.max(1, width) * 100);
  return Math.max(minimum, Math.min(maximum, Number.isFinite(percent) ? percent : 47.5));
}

/** Only explicit dragging or keyboard resizing can collapse the detail column. */
function shouldCollapseReadingDeskSplit(percent, width) {
  return Number.isFinite(percent) && width > 0 && percent >= 100 * (1 - READING_DESK_COLLAPSE_WIDTH / width);
}

/** Preserve the user's layout choice independently of Table, Stats and mobile dialogs. */
function setReadingDeskDetailCollapsed(collapsed) {
  readingDeskDetailCollapsed = collapsed;
  if (!collapsed) readingDeskSplit = 47.5;
  document.querySelector('.layout').classList.remove('is-resizing');
  syncReadingDeskPanel();
  if (collapsed) document.getElementById('desk-show-details').focus();
}

/** Set flexible grid tracks without overriding the tablet, Table or Stats layouts. */
function setReadingDeskSplit(percent, allowCollapse) {
  const layout = document.querySelector('.layout');
  const divider = document.getElementById('desk-divider');
  const width = layout.clientWidth - layout.querySelector('.sidebar').getBoundingClientRect().width - divider.offsetWidth;
  if (allowCollapse && shouldCollapseReadingDeskSplit(percent, width)) {
    setReadingDeskDetailCollapsed(true);
    return;
  }
  readingDeskSplit = clampReadingDeskSplit(percent, width);
  layout.style.setProperty('--desk-list-fr', readingDeskSplit + 'fr');
  layout.style.setProperty('--desk-detail-fr', (100 - readingDeskSplit) + 'fr');
  divider.setAttribute('aria-valuemin', clampReadingDeskSplit(0, width).toFixed(1));
  divider.setAttribute('aria-valuemax', '100');
  divider.setAttribute('aria-valuenow', readingDeskSplit.toFixed(1));
  divider.setAttribute('aria-valuetext', Math.round(readingDeskSplit) + '% paper list');
}

/** Keep navigation visible and reserve at least 360px for the neighboring content. */
function clampReadingDeskSidebarWidth(width, layoutWidth) {
  const maximum = Math.max(200, Math.min(420, layoutWidth - 360));
  return Math.max(200, Math.min(maximum, Number.isFinite(width) ? width : 236));
}

/** Resize navigation without collapsing either pane or overriding the mobile layout. */
function setReadingDeskSidebarWidth(width) {
  // Below the desktop width the rail has a fixed size of its own; measuring it would shrink the real one.
  if (!readingDeskWide.matches) return;
  const layout = document.querySelector('.layout');
  const divider = document.getElementById('desk-sidebar-divider');
  const nextWidth = clampReadingDeskSidebarWidth(width, layout.clientWidth);
  document.body.style.setProperty('--desk-rail', nextWidth + 'px');
  divider.setAttribute('aria-valuemax', String(clampReadingDeskSidebarWidth(420, layout.clientWidth)));
  divider.setAttribute('aria-valuenow', String(Math.round(nextWidth)));
  divider.setAttribute('aria-valuetext', Math.round(nextWidth) + ' pixels navigation width');
  if (!document.getElementById('desk-divider').hidden) setReadingDeskSplit(readingDeskSplit);
}

/** Share native pointer capture and keyboard controls across both column boundaries. */
function initReadingDeskResize() {
  const divider = document.getElementById('desk-divider');
  const sidebarDivider = document.getElementById('desk-sidebar-divider');
  const layout = document.querySelector('.layout');
  const sidebar = document.getElementById('desk-sidebar');
  [divider, sidebarDivider].forEach(function(handle) {
    const isSidebar = handle === sidebarDivider;
    handle.addEventListener('pointerdown', function(event) {
      if (event.button !== 0) return;
      event.preventDefault();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add('is-dragging');
      layout.classList.add('is-resizing');
    });
    handle.addEventListener('pointermove', function(event) {
      if (handle.hidden || !handle.hasPointerCapture(event.pointerId)) return;
      if (isSidebar) {
        setReadingDeskSidebarWidth(event.clientX - layout.getBoundingClientRect().left);
      } else {
        const main = document.getElementById('main').getBoundingClientRect();
        const width = main.width + document.getElementById('paper-detail').getBoundingClientRect().width;
        setReadingDeskSplit((event.clientX - main.left) / width * 100, true);
        if (handle.hidden) handle.releasePointerCapture(event.pointerId);
      }
    });
    handle.addEventListener('lostpointercapture', function() {
      handle.classList.remove('is-dragging');
      layout.classList.remove('is-resizing');
    });
    handle.addEventListener('keydown', function(event) {
      const current = isSidebar ? sidebar.getBoundingClientRect().width : readingDeskSplit;
      const step = isSidebar ? 16 : 2;
      const next = { ArrowLeft: current - step, ArrowRight: current + step, Home: 0, End: isSidebar ? 420 : 100 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      if (isSidebar) setReadingDeskSidebarWidth(next);
      else setReadingDeskSplit(next, true);
    });
    handle.addEventListener('dblclick', function() {
      if (isSidebar) {
        document.body.style.removeProperty('--desk-rail');
        setReadingDeskSidebarWidth(sidebar.getBoundingClientRect().width);
      } else setReadingDeskSplit(47.5);
    });
  });
  document.getElementById('desk-show-details').addEventListener('click', function() {
    setReadingDeskDetailCollapsed(false);
    divider.focus();
  });
  window.addEventListener('resize', function() {
    setReadingDeskSidebarWidth(sidebar.getBoundingClientRect().width);
  });
  setReadingDeskSidebarWidth(sidebar.getBoundingClientRect().width);
}

// A row clicked before the catalog arrived: index.html ships rows that can be seen, and clicked, earlier.
let readingDeskWaitingId = '';

/** Open the paper whose shipped row was clicked while the catalog was still loading. */
function openPaperClickedWhileLoading() {
  const paper = readingDeskWaitingId && ALL_RESOURCES.find(function(record) { return record.id === readingDeskWaitingId; });
  readingDeskWaitingId = '';
  // On wide screens the first paper is already open, and selecting it again would close it.
  if (paper && !(readingDeskWide.matches && paper.id === readingDeskSelectedId)) selectReadingDeskPaper(paper);
}

/** Bind once; native buttons supply keyboard activation and the dialog handles Escape. */
function initReadingDesk() {
  applyReadingDeskTheme(readingDeskTheme);
  const deskLayout = document.querySelector('.layout');
  document.addEventListener('scroll', function() {
    // Influence explanations are fixed-positioned only in Table view; List scrolling stays free of queries.
    if (!deskLayout.classList.contains('table-view-active')) return;
    document.querySelectorAll('.paper-table-number .metric-influence:hover, .paper-table-number .metric-influence:focus-visible')
      .forEach(positionInfluenceExplanation);
  }, true);
  document.getElementById('desk-theme-toggle').addEventListener('click', toggleReadingDeskTheme);
  document.getElementById('sections-container').addEventListener('click', function(event) {
    const card = event.target.closest('.paper-card');
    const chipToggle = event.target.closest('.paper-chip-overflow');
    if (card && chipToggle) {
      const expanded = card.classList.toggle('show-all-chips');
      chipToggle.setAttribute('aria-expanded', String(expanded));
      chipToggle.textContent = expanded ? 'Fewer' : '+' + chipToggle.dataset.extraChips + ' more';
      return;
    }
    if (!card || (event.target.closest('a, button, summary') && !event.target.closest('.desk-paper-select'))) return;
    if (readingDeskDetailCollapsed && readingDeskWide.matches && !event.target.closest('.desk-paper-select')) return;
    const paper = ALL_RESOURCES.find(function(record) { return record.id === card.dataset.id; });
    if (!paper) {
      if (!CATALOG_DATA_READY) readingDeskWaitingId = card.dataset.id;
      return;
    }
    selectReadingDeskPaper(paper);
  });
  document.getElementById('paper-detail').addEventListener('close', function() {
    syncReadingDeskButtons();
    // A tap on the row itself focuses nothing, so native focus return has no target on phones.
    if (readingDeskModalOpener && readingDeskModalOpener === readingDeskSelectedId) focusReadingDeskSelectedRow();
    readingDeskModalOpener = '';
  });
  readingDeskWide.addEventListener('change', function() {
    document.getElementById('paper-detail').close();
    syncReadingDeskPanel();
  });
  initReadingDeskResize();
  syncReadingDeskPanel();
}
