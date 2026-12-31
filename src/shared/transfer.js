// マーカーの書き出しと取り込み。前半のデータ処理は DOM と chrome API に触れない。
globalThis.VODIN_TRANSFER = (() => {
  const KINDS = { youtube: ['video', 'shorts', 'live'], twitch: ['live', 'vod', 'clip'] };
  const text = (v) => (typeof v === 'string' ? v : '');
  const liveTwitch = (m) => m.site === 'twitch' && m.kind === 'live';

  // 知っている項目だけを取り出す。壊れた項目は null
  function clean(m) {
    if (!m || !KINDS[m.site]?.includes(m.kind) || !text(m.id) || !text(m.videoId) || !(Number.isFinite(m.time) && m.time >= 0)) return null;
    const out = { id: m.id, site: m.site, kind: m.kind, videoId: m.videoId, channel: text(m.channel), title: text(m.title),
      time: m.time, name: text(m.name).slice(0, 80), savedAt: Number.isFinite(m.savedAt) ? m.savedAt : Date.now() };
    if (liveTwitch(m)) {
      if (!Number.isFinite(m.startedAt)) return null;
      out.startedAt = m.startedAt;
    }
    return out;
  }

  // 追加時の重複判定と同じく、同じ動画で1秒未満の差なら同じ場面とみなす
  const sameScene = (a, b) => a.site === b.site && a.videoId === b.videoId && Math.abs(a.time - b.time) < 1 &&
    (a.site !== 'twitch' || (liveTwitch(a) === liveTwitch(b) && (!liveTwitch(a) || Math.abs(a.startedAt - b.startedAt) < 6e5)));

  return {
    stringify: (markers) => JSON.stringify({ app: 'VODIN', format: 1, markers }, null, 2),
    parse(json) {
      const data = JSON.parse(json);
      if (data?.app !== 'VODIN' || data.format !== 1 || !Array.isArray(data.markers)) throw new Error('not a VODIN file');
      const markers = data.markers.map(clean).filter(Boolean);
      return { markers, skipped: data.markers.length - markers.length };
    },
    // 重複は取り込む側で置き換え、それ以外の既存マーカーは残す
    merge(current, incoming) {
      const list = [...current];
      const fromFile = new Set();
      let added = 0, replaced = 0;
      for (const m of incoming) {
        let i = list.findIndex((x) => x.id === m.id);
        if (i < 0) i = list.findIndex((x) => sameScene(x, m));
        if (i < 0) { list.push(m); fromFile.add(m.id); added++; continue; }
        const id = list[i].id;
        list[i] = { ...m, id };
        if (!fromFile.has(id)) { replaced++; fromFile.add(id); }
      }
      return { list, added, replaced };
    },
  };
})();

// インポート / エクスポートの画面部品。ポップアップとパネルで共有する。
(() => {
  const V = VODIN, T = VODIN_TRANSFER, { el } = V;
  const TEXT = {
    ja: { import: 'インポート', export: 'エクスポート', cancel: 'キャンセル', selectAll: 'すべて選択',
      exportN: (n) => (n ? `${n}件をエクスポート` : 'エクスポート'),
      imported: (a, r, s) => `${a}件を追加し、${r}件を置き換えました` + (s ? `。読み込めない${s}件は除きました` : ''),
      badFile: 'VODIN でエクスポートしたファイルを選んでください' },
    en: { import: 'Import', export: 'Export', cancel: 'Cancel', selectAll: 'Select all',
      exportN: (n) => (n ? `Export ${n}` : 'Export'),
      imported: (a, r, s) => `Added ${a}, replaced ${r}` + (s ? `. Skipped ${s} unreadable` : ''),
      badFile: 'Choose a file exported from VODIN' },
  };
  const t = (key, ...args) => {
    const value = TEXT[V.lang()][key];
    return typeof value === 'function' ? value(...args) : value;
  };

  // onChange: 表示を変える必要があるときに呼ぶ。呼ばれた側は render() を呼ぶ
  V.transfer = (onChange) => {
    const selected = new Set();
    let active = false, notice = null, timer, drawn = '';
    const button = (onclick, className = '') => el('button', { type: 'button', onclick, className });
    const set = (next) => { active = next; onChange(); };
    const say = (message) => {
      clearTimeout(timer);
      notice = message;
      timer = setTimeout(() => { notice = null; onChange(); }, 8000);
      onChange();
    };

    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    const importButton = button(() => file.click(), 'plain');
    const exportButton = button(() => { selected.clear(); notice = null; set(true); everything.focus(); }, 'plain');
    const noticeText = el('p', { className: 'note', role: 'status' });

    file.onchange = async () => {
      const chosen = file.files[0];
      if (!chosen) return;
      file.value = '';
      let data;
      try {
        data = T.parse(await chosen.text());
      } catch {
        return say(() => t('badFile'));
      }
      let result;
      const ok = await V.editMarkers((current) => (result = T.merge(current, data.markers)).list);
      if (ok) say(() => t('imported', result.added, result.replaced, data.skipped));
    };

    const title = el('h1');
    const cancel = button(() => { set(false); exportButton.focus(); }, 'plain');
    const everything = el('input', { type: 'checkbox' }), everythingText = el('span');
    const choices = el('div', { className: 'choices' });
    const confirm = button(() => {
      const markers = V.state.markers.filter((m) => selected.has(m.id));
      if (!markers.length) return;
      const url = URL.createObjectURL(new Blob([T.stringify(markers)], { type: 'application/json' }));
      const now = new Date(), p = (n) => String(n).padStart(2, '0');
      el('a', { href: url, download: `vodin-markers-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      set(false);
    }, 'primary');
    const view = el('div', {}, el('div', { className: 'xhead' }, title, cancel),
      el('label', { className: 'pick' }, everything, everythingText), choices, confirm);
    everything.onchange = () => {
      for (const m of V.state.markers) everything.checked ? selected.add(m.id) : selected.delete(m.id);
      onChange();
    };

    const mark = (box, ids) => {
      const n = ids.filter((id) => selected.has(id)).length;
      box.checked = n > 0 && n === ids.length;
      box.indeterminate = n > 0 && n < ids.length;
    };
    function renderChoices() {
      // パネルは一定間隔で描き直すので、内容が同じなら触らない(クリックとフォーカスを保つ)
      const signature = JSON.stringify([V.lang(), [...selected], V.state.markers]);
      if (signature === drawn) return;
      drawn = signature;
      const focused = choices.getRootNode().activeElement?.dataset.key, scroll = choices.scrollTop;
      const row = (className, key, ids, ...content) => {
        const box = el('input', { type: 'checkbox', onchange: () => {
          for (const id of ids) box.checked ? selected.add(id) : selected.delete(id);
          onChange();
        } });
        box.dataset.key = key;
        mark(box, ids);
        return el('label', { className }, box, ...content);
      };
      choices.replaceChildren(...V.group(V.state.markers).flatMap((g) => [
        row('pick ghead', g.key, g.items.map((m) => m.id), el('span', { className: 'meta' },
          el('span', { className: 'name', textContent: g.title, title: g.title }),
          el('span', { className: 'sub', textContent: g.site === 'youtube' ? 'YouTube' : 'Twitch' }))),
        ...g.items.map((m) => row('pick item', m.id, [m.id], el('span', { className: 'time', textContent: V.clock(m.time) }),
          el('span', { className: 'name', textContent: m.name || V.t('noName') }))),
      ]));
      choices.scrollTop = scroll;
      if (focused) choices.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
    }

    return {
      importButton, exportButton, noticeText, file, view,
      get active() { return active; },
      close() { active = false; },
      render() {
        const ids = V.state.markers.map((m) => m.id);
        for (const id of selected) if (!ids.includes(id)) selected.delete(id);
        V.text(importButton, t('import'));
        V.text(exportButton, t('export'));
        exportButton.hidden = !ids.length;
        V.text(noticeText, notice?.() ?? '');
        view.hidden = !active;
        if (!active) return;
        renderChoices();
        mark(everything, ids);
        V.text(title, t('export'));
        V.text(cancel, t('cancel'));
        V.text(everythingText, t('selectAll'));
        V.text(confirm, t('exportN', selected.size));
        confirm.disabled = !selected.size;
      },
    };
  };
})();
