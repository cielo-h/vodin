// パネルとポップアップで共有する部品
const V = (globalThis.VODIN = {});

V.DEFAULTS = {
  seconds: [5, 10, 30, 60, 90, 120, 180], selectedSeconds: 10, panelEnabled: false, panelMinimized: false, panelScale: 1,
  panelPosition: null, panelPositionFullscreen: null, markerListOpen: false, markerTab: 'video', lang: 'auto',
};
V.state = { ...V.DEFAULTS, markers: [], collapsed: [] };

const TEXT = {
  ja: {
    back: '{t}戻る', fwd: '{t}進む', addMarker: 'マーカーを追加', markerList: 'マーカー一覧', thisVideo: 'この動画', all: 'すべて',
    edit: '移動幅を編集', done: '編集を終える', addStep: '移動幅を追加', reset: '初期値に戻す', remove: '{t}を削除',
    h: '時', m: '分', s: '秒', range: '1秒〜1時間の整数で入力してください', dup: '追加済みです', full: '追加できるのは12件までです',
    move: 'パネルを移動(矢印キー)', resize: '大きさを変更(矢印キー)', show: 'シークパネルを表示', hide: 'シークパネルを隠す',
    ad: '広告の再生中は使えません', loading: '動画の読み込み中です', noDvr: 'この配信は巻き戻しできません',
    noRewind: 'このライブは Stream Rewind を利用できないため、移動できません', added: '{t} に追加しました', moved: '{t}移動しました',
    noTime: '配信の経過時間を取得できません', emptyVideo: 'マーカーを追加すると、この場面にすぐ戻れます',
    emptyAll: '保存した場面を、どのページからでも開けます', emptyPopup: 'YouTube か Twitch で保存した場面が、ここに並びます',
    noName: '名前なし', editName: '名前を編集', del: 'マーカーを削除', copyLink: '時間付きリンクをコピー', copied: 'コピーしました', copyFail: 'コピーできませんでした', deleted: '削除しました', undo: '元に戻す', more: 'さらに表示',
    saveFail: '保存できませんでした', retry: '再試行', cantOpen: 'この動画は開けません', elapsed: '経過時間 {t}',
    lang: '言語', restart: '拡張機能を再起動', reloadNote: 'YouTube と Twitch のタブも再読み込みします', minimize: 'パネルを最小化', close: 'パネルを閉じる', restore: 'パネルを開く(ドラッグで移動)', auto: '自動', delGroup: 'この動画のマーカー{t}件をすべて削除', deletedMany: '{t}件削除しました',
  },
  en: {
    back: 'Back {t}', fwd: 'Forward {t}', addMarker: 'Add marker', markerList: 'Markers', thisVideo: 'This video', all: 'All',
    edit: 'Edit jump lengths', done: 'Finish editing', addStep: 'Add jump length', reset: 'Restore defaults', remove: 'Remove {t}',
    h: 'h', m: 'm', s: 's', range: 'Enter whole numbers from 1s to 1h', dup: 'Already added', full: 'You can add up to 12',
    move: 'Move panel (arrow keys)', resize: 'Resize (arrow keys)', show: 'Show seek panel', hide: 'Hide seek panel',
    ad: 'Unavailable during ads', loading: 'Video is loading', noDvr: 'This stream can’t be rewound',
    noRewind: 'Stream Rewind isn’t available for this live stream', added: 'Added at {t}', moved: 'Moved {t}',
    noTime: 'Couldn’t read the stream’s elapsed time', emptyVideo: 'Add a marker to jump back to this moment',
    emptyAll: 'Open saved moments from any page', emptyPopup: 'Moments you save on YouTube or Twitch appear here',
    noName: 'Untitled', editName: 'Edit name', del: 'Delete marker', copyLink: 'Copy link at this time', copied: 'Copied', copyFail: 'Couldn’t copy', deleted: 'Deleted', undo: 'Undo', more: 'Show more',
    saveFail: 'Couldn’t save', retry: 'Retry', cantOpen: 'This video can’t be opened', elapsed: 'Elapsed {t}',
    lang: 'Language', restart: 'Restart extension', reloadNote: 'YouTube and Twitch tabs reload too', minimize: 'Minimize panel', close: 'Close panel', restore: 'Open panel (drag to move)', auto: 'Auto', delGroup: 'Delete all {t} markers for this video', deletedMany: 'Deleted {t}',
  },
};
V.lang = () => V.state.lang !== 'auto' ? V.state.lang
  : (chrome.i18n.getUILanguage().startsWith('ja') ? 'ja' : 'en');
V.t = (k, t) => TEXT[V.lang()][k].replace('{t}', t ?? '');

V.duration = (sec) => {
  const ja = V.lang() === 'ja';
  const parts = [[Math.floor(sec / 3600), ja ? '時間' : 'h'], [Math.floor(sec / 60) % 60, ja ? '分' : 'm'], [sec % 60, ja ? '秒' : 's']];
  return parts.filter(([n]) => n).map(([n, u]) => n + u).join(ja ? '' : ' ') || (ja ? '0秒' : '0s');
};
V.clock = (sec, ms) => {
  const total = Math.round(sec * 1000), s = Math.floor(total / 1000), p = (n) => String(n).padStart(2, '0');
  const head = s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}` : `${Math.floor(s / 60)}`;
  return `${head}:${p(s % 60)}` + (ms && total % 1000 ? '.' + String(total % 1000).padStart(3, '0') : '');
};

// 共有用の時間付きリンク。時間を指定できないもの(クリップ、Twitch ライブ)は null
V.shareUrl = (m) => {
  const id = encodeURIComponent(m.videoId), s = Math.floor(m.time);
  if (m.site === 'youtube') return `https://www.youtube.com/watch?v=${id}&t=${s}`;
  if (m.kind !== 'vod') return null;
  return `https://www.twitch.tv/videos/${id}?t=${Math.floor(s / 3600)}h${Math.floor(s / 60) % 60}m${s % 60}s`;
};

const PATHS = {
  minimize: 'M6 12h12',
  link: 'M10 14a4 4 0 006 .5l3-3a4 4 0 00-5.700-5.700l-1.500 1.500M14 10a4 4 0 00-6-.5l-3 3a4 4 0 005.700 5.700l1.500-1.500',
  grip: 'M5 9h14M5 15h14', pencil: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', check: 'M5 12l5 5 9-10',
  left: 'M19 12H5M11 6l-6 6 6 6', right: 'M5 12h14M13 6l6 6-6 6', x: 'M6 6l12 12M18 6L6 18', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  play: 'M8 5l11 7-11 7z', down: 'M6 9l6 6 6-6', resize: 'M20 10L10 20M20 16l-4 4',
  sliders: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5v6M8 13v6',
  player: 'M7 8L3 12l4 4M17 8l4 4-4 4M12 8a4 4 0 100 8 4 4 0 100-8M12 10v2h1.5',
};
V.icon = (name) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
};
// 最小化中のアイコン(icons/mini.svg と同じ図形)
V.miniIcon = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const node = (tag, attrs) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const line = (d, stroke, width, more = {}) => node('path', { d, stroke, 'stroke-width': width, fill: 'none',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...more });
  const svg = node('svg', { viewBox: '0 0 128 128', 'aria-hidden': 'true' });
  svg.append(node('circle', { cx: 64, cy: 64, r: 64, fill: '#1557d6' }),
    line('M36 35L64 76L92 35', '#fff', 18),
    line('M35 100H93', '#fff', 10, { 'stroke-opacity': '.35' }),
    line('M35 100H64', '#ffc83d', 10),
    node('circle', { cx: 64, cy: 100, r: 11, fill: '#ffc83d' }));
  return svg;
};
// innerHTML は使わない(YouTube の Trusted Types を避ける)
V.el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
V.label = (e, text) => { if (e.title !== text) { e.title = text; e.setAttribute('aria-label', text); } };
V.text = (e, text) => { if (e.textContent !== text) e.textContent = text; };
V.iconButton = (icon, onclick, cls = 'icon') => V.el('button', { type: 'button', className: cls, onclick }, V.icon(icon));

// フォルダの版が動いている版と違うときの表示(パネルとポップアップで共通)
V.restartView = (onclick) => {
  const text = V.el('p', { className: 'note' });
  const button = V.el('button', { type: 'button', className: 'restart', onclick });
  return {
    el: V.el('div', { hidden: true }, text, button), button,
    render(folder) {
      this.el.hidden = !folder;
      if (!folder) return;
      const current = chrome.runtime.getManifest().version;
      V.text(text, V.lang() === 'ja' ? `バージョンが違います。実行中は ${current}、フォルダは ${folder} です`
        : `Versions differ. Running ${current}, folder has ${folder}`);
      V.text(button, V.t('restart'));
      button.title = V.t('reloadNote');
    },
  };
};

// ---- 保存 ----
V.onSaveError = () => {};
const write = (area, data) => new Promise((ok) => {
  try {
    chrome.storage[area].set(data, () => ok(!chrome.runtime.lastError));
  } catch { ok(false); }
});
// sync は書き込み回数に上限(毎分120回)があるので、続けて呼ばれた分はまとめて書く
let pending = null, saveTimer = null, savedAt = 0;
async function flush() {
  const patch = pending;
  pending = saveTimer = null;
  savedAt = Date.now();
  const data = Object.fromEntries(Object.entries(patch).map(([k, v]) => ['vodin.' + k, v]));
  if (!(await write('sync', data))) V.onSaveError(() => V.save(patch));
}
V.save = (patch) => {
  Object.assign(V.state, patch);
  pending = { ...pending, ...patch };
  V.changed();
  if (saveTimer) return;
  const wait = savedAt + 600 - Date.now();
  if (wait > 0) saveTimer = setTimeout(flush, wait);
  else flush();
};
// 書く直前に読み直し、別タブの変更を上書きしない
let queue = Promise.resolve();
V.editMarkers = (change) => (queue = queue.catch(() => {}).then(async () => {
  try {
    const list = (await chrome.storage.local.get('vodin.markers'))['vodin.markers'] ?? [];
    const next = change(list);
    if (await write('local', { 'vodin.markers': next })) {
      V.state.markers = next;
      V.changed();
      return true;
    }
  } catch { /* 下で通知する */ }
  V.onSaveError(() => V.editMarkers(change));
  return false;
}));

V.changed = () => {};
// 折り畳んだ動画。件数が増えても sync の上限に当たらないよう local に置く
V.toggleGroup = async (key) => {
  const old = V.state.collapsed;
  V.state.collapsed = old.includes(key) ? old.filter((k) => k !== key) : [...old, key];
  V.changed();
  if (!(await write('local', { 'vodin.collapsed': V.state.collapsed }))) V.onSaveError(() => V.toggleGroup(key));
};

// 同じ動画のマーカーをまとめる。並びは保存が新しい動画順、中は動画内の時刻順
V.group = (markers) => {
  const groups = [];
  for (const m of [...markers].sort((a, b) => a.savedAt - b.savedAt)) {
    const live = m.site === 'twitch' && m.kind === 'live';
    let g = groups.find((x) => x.site === m.site && x.videoId === m.videoId && x.live === live &&
      (!live || Math.abs(x.startedAt - m.startedAt) < 6e5));
    if (!g) {
      g = { site: m.site, videoId: m.videoId, live, startedAt: m.startedAt, items: [],
        key: [m.site, m.videoId, live ? m.startedAt : ''].join('|') };
      groups.push(g);
    }
    g.items.push(m);
    g.title = m.title;
    g.savedAt = m.savedAt;
  }
  groups.forEach((g) => g.items.sort((a, b) => a.time - b.time));
  return groups.sort((a, b) => b.savedAt - a.savedAt);
};
V.load = async () => {
  const sync = await chrome.storage.sync.get(Object.keys(V.DEFAULTS).map((k) => 'vodin.' + k));
  const local = await chrome.storage.local.get(['vodin.markers', 'vodin.collapsed']);
  for (const [k, v] of Object.entries({ ...sync, ...local })) V.state[k.slice(6)] = v;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session') return;
    for (const [k, c] of Object.entries(changes)) {
      if (area === 'sync' && pending && k.slice(6) in pending) continue; // 書き込み待ちの新しい値を戻さない
      if (k.startsWith('vodin.')) V.state[k.slice(6)] = c.newValue ?? V.DEFAULTS[k.slice(6)] ?? [];
    }
    V.changed();
  });
};

// ---- マーカー一覧(パネルとポップアップで共通) ----
V.markerList = ({ onOpen }) => {
  const rows = new Map();
  const groups = new Map();
  const list = V.el('div', { className: 'rows' });
  const empty = V.el('p', { className: 'empty' });
  const more = V.el('button', { type: 'button', className: 'more' });
  const undos = V.el('div');
  const root = V.el('div', { className: 'markers' }, list, empty, more, undos);
  let expanded = false, last = [[], {}];
  more.onclick = () => { expanded = true; render(...last); };

  // 確認は出さず、5秒間「元に戻す」を出す
  async function remove(ids, message) {
    let removed = [];
    const ok = await V.editMarkers((all) => {
      removed = all.filter((m) => ids.includes(m.id));
      return all.filter((m) => !ids.includes(m.id));
    });
    if (!ok || !removed.length) return;
    const undo = V.el('button', { type: 'button', textContent: V.t('undo') });
    const bar = V.el('div', { className: 'undo' }, message(removed.length), undo);
    undo.onclick = () => {
      bar.remove();
      V.editMarkers((all) => [...all.filter((m) => !ids.includes(m.id)), ...removed]);
    };
    undos.append(bar);
    setTimeout(() => bar.remove(), 5000);
  }

  function makeRow(id) {
    const r = { time: V.el('span', { className: 'time' }), name: V.el('span', { className: 'name' }),
    };
    r.open = V.el('button', { type: 'button', className: 'open' }, V.icon('play'), r.time,
      r.name);
    r.open.onclick = (e) => { if (r.open.getAttribute('aria-disabled') !== 'true') onOpen(r.marker, e.ctrlKey || e.metaKey); };
    r.input = V.el('input', { maxLength: 80, hidden: true });
    let editing = false;
    r.finish = (commit) => {
      if (!editing) return;
      editing = false;
      r.input.hidden = true; r.open.hidden = false;
      const name = r.input.value.trim();
      if (!commit) return;
      V.editMarkers((all) => all.map((m) => (m.id === id ? { ...m, name } : m)));
    };
    r.pen = V.iconButton('pencil', () => {
      editing = true;
      r.input.value = r.marker.name; r.input.hidden = false; r.open.hidden = true; r.input.focus();
    });
    r.del = V.iconButton('x', () => {
      const time = V.clock(r.marker.time);
      remove([id], () => `${V.t('deleted')} ${time}`);
    });
    r.copy = V.iconButton('link', async () => {
      try {
        await navigator.clipboard.writeText(V.shareUrl(r.marker));
      } catch {
        const note = V.el('div', { className: 'undo', role: 'status' }, V.t('copyFail'));
        undos.append(note);
        setTimeout(() => note.remove(), 5000);
        return;
      }
      // 同じ大きさのアイコンに差し替えて知らせる(行の幅は変えない)
      clearTimeout(r.copied);
      r.copy.replaceChildren(V.icon('check'));
      V.label(r.copy, V.t('copied'));
      r.copied = setTimeout(() => { r.copied = null; r.copy.replaceChildren(V.icon('link')); V.label(r.copy, V.t('copyLink')); }, 1500);
    });
    r.input.onblur = () => r.finish(true);
    r.el = V.el('div', { className: 'row' }, r.open, r.input, r.pen, r.copy, r.del);
    r.el.dataset.id = id;
    r.input.vodinRow = r;
    return r;
  }

  // 位置が違うときだけ動かし、入力中のフォーカスを保つ
  const put = (parent, i, node) => { if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null); };
  const prune = (map, keep) => { for (const [k, v] of map) if (!keep.has(k)) { v.el.remove(); map.delete(k); } };

  function makeGroup(key) {
    const g = { title: V.el('span', { className: 'name' }), info: V.el('span', { className: 'sub' }),
      body: V.el('div', { className: 'body' }) };
    g.head = V.el('button', { type: 'button', className: 'head', onclick: () => V.toggleGroup(key) },
      V.icon('down'), V.el('span', { className: 'meta' }, g.title, g.info));
    g.del = V.iconButton('trash', () => remove(g.items.map((m) => m.id), (n) => V.t('deletedMany', n)));
    g.el = V.el('div', { className: 'group' }, V.el('div', { className: 'ghead' }, g.head, g.del), g.body);
    return g;
  }

  function render(markers, options) {
    last = [markers, options];
    const { showVideo, emptyKey, disabled, tip } = options;
    // showVideo は動画別表示。「さらに表示」は動画の件数で数える
    const all = showVideo ? V.group(markers) : markers;
    const shown = expanded ? all : all.slice(0, 5);
    const items = showVideo ? shown.flatMap((g) => g.items) : shown;
    prune(rows, new Set(items.map((m) => m.id)));
    prune(groups, new Set(showVideo ? shown.map((g) => g.key) : []));
    const fill = (parent, m, i) => {
      if (!rows.has(m.id)) rows.set(m.id, makeRow(m.id));
      const r = rows.get(m.id);
      r.marker = m;
      V.text(r.time, V.clock(m.time));
      V.text(r.name, m.name || V.t('noName'));
      r.open.title = disabled ? tip : V.clock(m.time, true);
      r.open.setAttribute('aria-disabled', String(!!disabled));
      V.label(r.pen, V.t('editName'));
      V.label(r.del, V.t('del'));
      // 対象外の行も場所は残し、列を揃える
      r.copy.style.visibility = V.shareUrl(m) ? '' : 'hidden';
      V.label(r.copy, V.t(r.copied ? 'copied' : 'copyLink'));
      put(parent, i, r.el);
    };
    shown.forEach((entry, i) => {
      if (!showVideo) return fill(list, entry, i);
      if (!groups.has(entry.key)) groups.set(entry.key, makeGroup(entry.key));
      const g = groups.get(entry.key);
      const open = !V.state.collapsed.includes(entry.key);
      V.text(g.title, entry.title);
      V.text(g.info, entry.site === 'youtube' ? 'YouTube' : 'Twitch');
      g.items = entry.items;
      V.label(g.del, V.t('delGroup', entry.items.length));
      g.head.title = entry.title;
      g.head.setAttribute('aria-expanded', String(open));
      g.body.hidden = !open;
      entry.items.forEach((m, n) => fill(g.body, m, n));
      put(list, i, g.el);
    });
    empty.hidden = markers.length > 0;
    V.text(empty, V.t(emptyKey));
    more.hidden = expanded || all.length <= 5;
    V.text(more, V.t('more'));
    list.classList.toggle('scroll', expanded);
  }
  return {
    el: root, render,
    flash: (id) => {
      if (!last[1].emptyKey) return; // まだ一度も描いていない
      if (!rows.has(id)) { expanded = true; render(...last); }
      // 折り畳まれていれば開いてから示す
      const group = V.group(last[0]).find((g) => g.items.some((m) => m.id === id));
      if (last[1].showVideo && group && V.state.collapsed.includes(group.key)) V.toggleGroup(group.key);
      const row = rows.get(id)?.el;
      row?.classList.add('hit');
      row?.scrollIntoView({ block: 'nearest' });
      setTimeout(() => row?.classList.remove('hit'), 1500);
    },
  };
};

V.CSS = `
.theme{--bg:#fff;--fill:#eef0f2;--fill2:#e1e4e8;--fg:#16181b;--sub:#5f6670;--line:#c9cdd3;--accent:#0b63ce;--on:#fff;
  color:var(--fg);font:13px/1.4 system-ui,sans-serif;text-align:left}
.theme.dark{--bg:#1d1f23;--fill:#2b2e34;--fill2:#383c44;--fg:#f1f2f4;--sub:#a9afb8;--line:#454a53;--accent:#6fb0ff;--on:#0b1a2e}
*{box-sizing:border-box} [hidden]{display:none!important}
button,input,select{font:inherit;color:inherit;border:0;border-radius:6px;background:var(--fill);min-height:30px}
button{cursor:pointer;padding:4px 8px} button:hover{background:var(--fill2)}
:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
[aria-disabled=true]{opacity:.45;cursor:default}
svg{width:18px;height:18px;flex:none;vertical-align:middle}
.icon{width:30px;padding:0;background:none;display:inline-grid;place-items:center}
.row{display:flex;gap:2px;align-items:center;margin-top:4px}
.open{flex:1;min-width:0;display:flex;gap:8px;align-items:center;text-align:left}
.row input{flex:1;min-width:0;padding:4px 8px}
.time{font-variant-numeric:tabular-nums} .meta{min-width:0;display:grid}
.name,.sub{overflow:hidden;white-space:nowrap;text-overflow:ellipsis} .sub{color:var(--sub);font-size:11px} .sub:empty{display:none}
.hit .open{outline:2px solid var(--sub)}
.group{margin-top:6px} .ghead{display:flex;gap:2px;align-items:center} .head{flex:1;min-width:0;display:flex;gap:6px;align-items:center;text-align:left;background:none}
.head[aria-expanded=false] svg{transform:rotate(-90deg)} .body{padding-left:12px}
.rows.scroll{max-height:240px;overflow-y:auto;overscroll-behavior:contain;padding:2px}
.empty{color:var(--sub);margin:10px 4px} .more{width:100%;margin-top:4px}
.undo{display:flex;justify-content:space-between;align-items:center;margin-top:4px;color:var(--sub)}
.plain{background:none} .note{margin:4px 2px;color:var(--sub)} .note:empty{display:none}
.xhead{display:flex;align-items:center;gap:4px;margin-bottom:4px} h1{flex:1;margin:0;font-size:15px}
.choices{max-height:240px;overflow-y:auto;overscroll-behavior:contain;margin-bottom:8px}
.rows,.choices{scrollbar-width:thin;scrollbar-color:var(--line) transparent}
.pick{display:flex;align-items:center;gap:10px;min-height:32px;padding:2px 6px;border-radius:6px;cursor:pointer}
.pick:hover{background:var(--fill)} .pick.item{padding-left:32px} .pick.ghead{margin-top:6px}
input[type=checkbox]{width:16px;height:16px;min-height:0;margin:0;flex:none;accent-color:var(--accent);cursor:pointer}
.primary{display:block;width:100%;min-height:36px;background:var(--fg);color:var(--bg)} .primary:hover{background:var(--sub)}
.primary:disabled{opacity:.4;cursor:default}
.restart{display:block;width:100%;min-height:36px;color:#c5221f;font-weight:600} .dark .restart{color:#ff8a80}
`;
