'use strict';

const STORAGE_KEY = 'gita-prefs-v1';
const READING_STORAGE_KEY = 'gita-reading-v1';
const DEFAULT_TRANSLATIONS = ['english_translation_sivananda'];
const DEFAULT_COMMENTARIES = [];
const DEFAULT_PREFS = {
  show_sanskrit: true,
  show_labels: true,
  font_size: 18,
  selected: ['mool_shloka', ...DEFAULT_TRANSLATIONS, ...DEFAULT_COMMENTARIES],
  chapter: 1,
  verse: 1,
};

const state = {
  manifest: null,
  fieldsByKey: {},
  chapterCache: {},
  renderToken: 0,
  prefs: loadPrefs(),
  reading: loadReadingState(),
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const saved = JSON.parse(raw);
    return { ...DEFAULT_PREFS, ...saved };
  } catch (e) {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.prefs));
  } catch (e) {}
}

function verseKey(chapter, verse) {
  return `${chapter}.${verse}`;
}

function parseVerseKey(key) {
  const match = String(key).match(/^(\d+)\.(\d+)$/);
  if (!match) return null;
  return { chapter: parseInt(match[1], 10), verse: parseInt(match[2], 10) };
}

function loadReadingState() {
  try {
    const saved = JSON.parse(localStorage.getItem(READING_STORAGE_KEY) || '{}');
    const bookmarks = Array.isArray(saved.bookmarks)
      ? [...new Set(saved.bookmarks.filter(key => parseVerseKey(key)))]
      : [];
    const savedLastReads = Array.isArray(saved.last_reads)
      ? saved.last_reads
      : [saved.last_read];
    const lastReads = [...new Set(savedLastReads
      .map(key => parseVerseKey(key))
      .filter(Boolean)
      .map(location => verseKey(location.chapter, location.verse)))]
      .slice(0, 3);
    return { bookmarks, last_reads: lastReads };
  } catch (e) {
    return { bookmarks: [], last_reads: [] };
  }
}

function saveReadingState() {
  try {
    localStorage.setItem(READING_STORAGE_KEY, JSON.stringify(state.reading));
  } catch (e) {}
}

function isValidVerse(chapter, verse) {
  const chapterMeta = state.manifest.chapters.find(ch => ch.number === chapter);
  return Boolean(chapterMeta && verse >= 1 && verse <= chapterMeta.verse_count);
}

function markLastRead(chapter, verse) {
  const key = verseKey(chapter, verse);
  if (state.reading.last_reads[0] === key) return;
  state.reading.last_reads = [
    key,
    ...state.reading.last_reads.filter(savedKey => savedKey !== key),
  ].slice(0, 3);
  saveReadingState();
}

function isBookmarked(chapter, verse) {
  return state.reading.bookmarks.includes(verseKey(chapter, verse));
}

function toggleBookmark(chapter, verse) {
  const key = verseKey(chapter, verse);
  const index = state.reading.bookmarks.indexOf(key);
  if (index === -1) state.reading.bookmarks.unshift(key);
  else state.reading.bookmarks.splice(index, 1);
  saveReadingState();
  buildBookmarks();
  updateBookmarkButton();
}

function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
  return res.json();
}

async function loadManifest() {
  state.manifest = await fetchJSON('data/manifest.json');
  state.fieldsByKey = {};
  state.manifest.fields.forEach(f => { state.fieldsByKey[f.key] = f; });
}

async function loadChapter(ch) {
  if (state.chapterCache[ch]) return state.chapterCache[ch];
  const data = await fetchJSON(`data/chapters/${String(ch).padStart(2, '0')}.json`);
  state.chapterCache[ch] = data;
  return data;
}

function buildChapterSelect() {
  const sel = $('#chapter-select');
  sel.innerHTML = '';
  state.manifest.chapters.forEach(ch => {
    const opt = document.createElement('option');
    opt.value = ch.number;
    opt.textContent = `Ch ${ch.number}. ${ch.title}`;
    sel.appendChild(opt);
  });
  sel.value = state.prefs.chapter;
}

function buildVerseSelect(chapterNum) {
  const ch = state.manifest.chapters.find(c => c.number === chapterNum);
  const sel = $('#verse-select');
  sel.innerHTML = '';
  for (let v = 1; v <= ch.verse_count; v++) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = `${chapterNum}.${v}`;
    sel.appendChild(opt);
  }
  sel.value = state.prefs.verse;
}

function buildSettingsLists() {
  const tList = $('#translations-list');
  const cList = $('#commentaries-list');
  tList.innerHTML = '';
  cList.innerHTML = '';
  const sorted = [...state.manifest.fields].sort((a, b) => a.order - b.order);
  sorted.forEach(f => {
    if (f.key === 'mool_shloka') return;
    const row = document.createElement('label');
    row.className = 'checkbox-row';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = f.key;
    cb.checked = state.prefs.selected.includes(f.key);
    cb.addEventListener('change', () => onFieldToggle(f.key, cb.checked));
    const span = document.createElement('span');
    span.textContent = f.label;
    const tag = document.createElement('span');
    tag.className = 'lang-tag';
    tag.textContent = f.lang;
    row.append(cb, span, tag);
    if (f.type === 'translation') tList.appendChild(row);
    else if (f.type === 'commentary') cList.appendChild(row);
  });
}

function onFieldToggle(key, checked) {
  const set = new Set(state.prefs.selected);
  if (checked) set.add(key); else set.delete(key);
  state.prefs.selected = Array.from(set);
  savePrefs();
  render();
}

function buildToc() {
  const list = $('#toc-list');
  list.innerHTML = '';
  state.manifest.chapters.forEach(ch => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="num">${ch.number}</span><span class="title">${ch.title}</span><span class="count">${ch.verse_count}v</span>`;
    li.addEventListener('click', () => {
      goTo(ch.number, 1);
      closeDrawer('toc-panel');
    });
    list.appendChild(li);
  });
}

function bookmarkLabel(chapter, verse) {
  const chapterMeta = state.manifest.chapters.find(ch => ch.number === chapter);
  return {
    reference: `Verse ${chapter}.${verse}`,
    chapter: chapterMeta ? chapterMeta.title : `Chapter ${chapter}`,
  };
}

function goToSavedVerse(chapter, verse) {
  goTo(chapter, verse);
  closeDrawer('bookmarks-panel');
}

function buildBookmarks() {
  if (!state.manifest) return;

  const count = $('#bookmark-count');
  count.textContent = state.reading.bookmarks.length;
  count.hidden = state.reading.bookmarks.length === 0;

  const lastReadList = $('#last-read-list');
  lastReadList.innerHTML = '';
  const lastReads = state.reading.last_reads
    .map(key => parseVerseKey(key))
    .filter(location => location && isValidVerse(location.chapter, location.verse));

  if (!lastReads.length) {
    const empty = document.createElement('p');
    empty.className = 'bookmark-empty';
    empty.textContent = 'Start reading to save your place.';
    lastReadList.appendChild(empty);
  } else {
    lastReads.forEach((location, index) => {
      const label = bookmarkLabel(location.chapter, location.verse);
      const button = document.createElement('button');
      button.className = 'last-read-card';
      button.type = 'button';
      button.setAttribute('aria-label', `${index === 0 ? 'Continue at' : 'Go to'} ${label.reference}`);
      const reference = document.createElement('strong');
      reference.textContent = `${index === 0 ? 'Continue · ' : ''}${label.reference}`;
      const chapter = document.createElement('span');
      chapter.textContent = label.chapter;
      button.append(reference, chapter);
      button.addEventListener('click', () => goToSavedVerse(location.chapter, location.verse));
      lastReadList.appendChild(button);
    });
  }

  const list = $('#bookmarks-list');
  list.innerHTML = '';
  const validBookmarks = state.reading.bookmarks
    .map(key => ({ key, location: parseVerseKey(key) }))
    .filter(item => item.location && isValidVerse(item.location.chapter, item.location.verse));

  if (!validBookmarks.length) {
    const empty = document.createElement('p');
    empty.className = 'bookmark-empty';
    empty.textContent = 'Bookmark a verse to keep it here.';
    list.appendChild(empty);
    return;
  }

  validBookmarks.forEach(({ key, location }) => {
    const label = bookmarkLabel(location.chapter, location.verse);
    const row = document.createElement('div');
    row.className = 'bookmark-row';

    const link = document.createElement('button');
    link.className = 'bookmark-link';
    link.type = 'button';
    const reference = document.createElement('strong');
    reference.textContent = label.reference;
    const chapter = document.createElement('span');
    chapter.textContent = label.chapter;
    link.append(reference, chapter);
    link.addEventListener('click', () => goToSavedVerse(location.chapter, location.verse));

    const remove = document.createElement('button');
    remove.className = 'icon-btn remove-bookmark';
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove bookmark for ${label.reference}`);
    remove.title = 'Remove bookmark';
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      state.reading.bookmarks = state.reading.bookmarks.filter(savedKey => savedKey !== key);
      saveReadingState();
      buildBookmarks();
      updateBookmarkButton();
    });

    row.append(link, remove);
    list.appendChild(row);
  });
}

async function render() {
  const renderToken = ++state.renderToken;
  const { chapter, verse } = state.prefs;
  const ch = state.manifest.chapters.find(c => c.number === chapter);
  const main = $('#content');
  main.innerHTML = '<div class="loading">Loading…</div>';
  let chapterData;
  try {
    chapterData = await loadChapter(chapter);
  } catch (e) {
    if (renderToken !== state.renderToken) return;
    main.innerHTML = `<div class="empty-msg">Failed to load chapter ${chapter}.</div>`;
    return;
  }
  if (renderToken !== state.renderToken) return;
  const v = chapterData.verses.find(x => x.verse === verse);
  if (!v) {
    main.innerHTML = '<div class="empty-msg">Verse not found.</div>';
    return;
  }

  const heading = document.createElement('div');
  heading.className = 'chapter-heading';
  heading.innerHTML = `<span class="num">CHAPTER ${chapter}</span>${ch.title}`;

  const verseId = document.createElement('div');
  verseId.className = 'verse-id';
  const verseLabel = document.createElement('span');
  verseLabel.textContent = `Verse ${v.verse_id}`;
  const bookmarkButton = document.createElement('button');
  bookmarkButton.id = 'bookmark-verse';
  bookmarkButton.className = 'bookmark-verse';
  bookmarkButton.type = 'button';
  bookmarkButton.addEventListener('click', () => toggleBookmark(chapter, verse));
  verseId.append(verseLabel, bookmarkButton);

  const wrap = document.createDocumentFragment();
  wrap.appendChild(heading);
  wrap.appendChild(verseId);

  const orderedFields = [...state.manifest.fields].sort((a, b) => a.order - b.order);
  let renderedAny = false;
  for (const meta of orderedFields) {
    const text = v.fields[meta.key];
    if (!text) continue;

    if (meta.key === 'mool_shloka') {
      if (!state.prefs.show_sanskrit) continue;
    } else if (!state.prefs.selected.includes(meta.key)) {
      continue;
    }

    renderedAny = true;
    const section = document.createElement('section');
    section.className = `field field-${meta.key === 'mool_shloka' ? 'mool' : meta.type}`;
    section.dataset.lang = meta.lang;

    if (state.prefs.show_labels && meta.key !== 'mool_shloka') {
      const lab = document.createElement('h2');
      lab.className = 'field-label';
      lab.textContent = meta.label;
      section.appendChild(lab);
    }
    const body = document.createElement('div');
    body.className = 'field-text';
    body.textContent = text;
    section.appendChild(body);
    wrap.appendChild(section);
  }

  if (!renderedAny) {
    const empty = document.createElement('div');
    empty.className = 'empty-msg';
    empty.textContent = 'No content selected. Open settings to choose a translation or commentary.';
    wrap.appendChild(empty);
  }

  main.innerHTML = '';
  main.appendChild(wrap);
  markLastRead(chapter, verse);
  buildBookmarks();
  updateBookmarkButton();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  updateNavButtons();
  updateUrl();
}

function updateBookmarkButton() {
  const button = $('#bookmark-verse');
  if (!button) return;
  const { chapter, verse } = state.prefs;
  const saved = isBookmarked(chapter, verse);
  button.classList.toggle('saved', saved);
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', saved ? 'Remove bookmark' : 'Bookmark this verse');
  button.title = saved ? 'Remove bookmark' : 'Bookmark this verse';
  button.innerHTML = saved
    ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"></path></svg>'
    : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"></path></svg>';
}

function updateNavButtons() {
  const { chapter, verse } = state.prefs;
  const chMeta = state.manifest.chapters.find(c => c.number === chapter);
  const isFirst = chapter === 1 && verse === 1;
  const isLast = chapter === 18 && verse === chMeta.verse_count;
  $('#prev-verse').disabled = isFirst;
  $('#prev-verse-2').disabled = isFirst;
  $('#next-verse').disabled = isLast;
  $('#next-verse-2').disabled = isLast;
}

function updateUrl() {
  const { chapter, verse } = state.prefs;
  const newHash = `#${chapter}.${verse}`;
  if (window.location.hash !== newHash) {
    history.replaceState(null, '', newHash);
  }
}

function parseHash() {
  const h = window.location.hash.replace(/^#/, '');
  const m = h.match(/^(\d+)\.(\d+)$/);
  if (!m) return null;
  const ch = parseInt(m[1], 10);
  const v = parseInt(m[2], 10);
  if (ch < 1 || ch > 18) return null;
  return { ch, v };
}

function goTo(ch, v) {
  state.prefs.chapter = ch;
  state.prefs.verse = v;
  savePrefs();
  $('#chapter-select').value = ch;
  buildVerseSelect(ch);
  $('#verse-select').value = v;
  render();
}

function nav(direction) {
  let { chapter, verse } = state.prefs;
  const chMeta = state.manifest.chapters.find(c => c.number === chapter);
  if (direction === 1) {
    if (verse < chMeta.verse_count) verse++;
    else if (chapter < 18) { chapter++; verse = 1; }
    else return;
  } else {
    if (verse > 1) verse--;
    else if (chapter > 1) {
      chapter--;
      verse = state.manifest.chapters.find(c => c.number === chapter).verse_count;
    } else return;
  }
  goTo(chapter, verse);
}

function openDrawer(id) {
  $$('.drawer.open').forEach(drawer => {
    if (drawer.id !== id) closeDrawer(drawer.id);
  });
  $(`#${id}`).setAttribute('aria-hidden', 'false');
  $(`#${id}`).classList.add('open');
  $('#backdrop').classList.add('show');
  $('#backdrop').hidden = false;
}
function closeDrawer(id) {
  $(`#${id}`).setAttribute('aria-hidden', 'true');
  $(`#${id}`).classList.remove('open');
  if (!$$('.drawer.open').length) {
    $('#backdrop').classList.remove('show');
    setTimeout(() => {
      if (!$$('.drawer.open').length) $('#backdrop').hidden = true;
    }, 200);
  }
}

function applyFontSize(px) {
  document.documentElement.style.setProperty('--reading-size', px + 'px');
  $('#font-size').value = px;
  $('#font-size-val').textContent = px;
}

function bindEvents() {
  $('#chapter-select').addEventListener('change', e => {
    const ch = parseInt(e.target.value, 10);
    goTo(ch, 1);
  });
  $('#verse-select').addEventListener('change', e => {
    const v = parseInt(e.target.value, 10);
    goTo(state.prefs.chapter, v);
  });
  $('#prev-verse').addEventListener('click', () => nav(-1));
  $('#next-verse').addEventListener('click', () => nav(1));
  $('#prev-verse-2').addEventListener('click', () => nav(-1));
  $('#next-verse-2').addEventListener('click', () => nav(1));

  $('#open-settings').addEventListener('click', () => openDrawer('settings-panel'));
  $('#open-bookmarks').addEventListener('click', () => {
    buildBookmarks();
    openDrawer('bookmarks-panel');
  });
  $('#open-toc').addEventListener('click', () => openDrawer('toc-panel'));
  $$('.close-drawer').forEach(b => b.addEventListener('click', () => closeDrawer(b.dataset.drawer)));
  $('#backdrop').addEventListener('click', () => $$('.drawer.open').forEach(d => closeDrawer(d.id)));

  $('#show-sanskrit').addEventListener('change', e => {
    state.prefs.show_sanskrit = e.target.checked;
    savePrefs(); render();
  });
  $('#show-labels').addEventListener('change', e => {
    state.prefs.show_labels = e.target.checked;
    savePrefs(); render();
  });
  $('#font-size').addEventListener('input', e => {
    const px = parseInt(e.target.value, 10);
    state.prefs.font_size = px;
    applyFontSize(px);
    savePrefs();
  });

  $$('.ghost-btn[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const type = btn.dataset.type;
      const keys = state.manifest.fields.filter(f => f.type === type).map(f => f.key);
      const set = new Set(state.prefs.selected);
      if (action === 'all') keys.forEach(k => set.add(k));
      else keys.forEach(k => set.delete(k));
      state.prefs.selected = Array.from(set);
      savePrefs();
      buildSettingsLists();
      render();
    });
  });

  document.addEventListener('keydown', e => {
    if (e.target.matches('input, select, textarea')) return;
    if (e.key === 'ArrowLeft') nav(-1);
    else if (e.key === 'ArrowRight') nav(1);
    else if (e.key.toLowerCase() === 'b') toggleBookmark(state.prefs.chapter, state.prefs.verse);
    else if (e.key === 'Escape') $$('.drawer.open').forEach(d => closeDrawer(d.id));
  });

  // Swipe navigation
  let touchStartX = null, touchStartY = null;
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    if (e.target.closest('.drawer, select, input, button')) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) nav(1); else nav(-1);
    }
    touchStartX = null;
  }, { passive: true });

  window.addEventListener('hashchange', () => {
    const parsed = parseHash();
    if (parsed) goTo(parsed.ch, parsed.v);
  });
}

async function init() {
  await loadManifest();
  buildChapterSelect();
  buildVerseSelect(state.prefs.chapter);
  buildSettingsLists();
  buildToc();
  buildBookmarks();
  applyFontSize(state.prefs.font_size);
  $('#show-sanskrit').checked = state.prefs.show_sanskrit;
  $('#show-labels').checked = state.prefs.show_labels;

  const parsed = parseHash();
  if (parsed) {
    state.prefs.chapter = parsed.ch;
    state.prefs.verse = parsed.v;
    $('#chapter-select').value = parsed.ch;
    buildVerseSelect(parsed.ch);
    $('#verse-select').value = parsed.v;
  }

  bindEvents();
  render();
}

init().catch(err => {
  console.error(err);
  document.getElementById('content').innerHTML = `<div class="empty-msg">Error: ${err.message}</div>`;
});
