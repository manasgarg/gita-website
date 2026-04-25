'use strict';

const STORAGE_KEY = 'gita-prefs-v1';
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
  prefs: loadPrefs(),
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

async function render() {
  const { chapter, verse } = state.prefs;
  const ch = state.manifest.chapters.find(c => c.number === chapter);
  const main = $('#content');
  main.innerHTML = '<div class="loading">Loading…</div>';
  let chapterData;
  try {
    chapterData = await loadChapter(chapter);
  } catch (e) {
    main.innerHTML = `<div class="empty-msg">Failed to load chapter ${chapter}.</div>`;
    return;
  }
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
  verseId.textContent = `Verse ${v.verse_id}`;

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
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  updateNavButtons();
  updateUrl();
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
    setTimeout(() => { $('#backdrop').hidden = true; }, 200);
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
