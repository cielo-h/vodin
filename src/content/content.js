(async () => {
  const V = VODIN, A = V.adapter, { el } = V;
  await V.load();
  let ctx = null, editing = false, flashTimer, toastTimer, stepsKey = '';
  const S = V.state;

  // ---- DOM(一度だけ作り、以後は差分を反映) ----
  const host = el('div', { id: 'vodin-host' });
  const shadow = host.attachShadow({ mode: 'open' });
  const style = el('style', { textContent: V.CSS + `
.panel{position:fixed;width:308px;padding:8px;background:var(--bg);border:1px solid var(--line);border-radius:10px;
  z-index:2147483646;transform-origin:0 0;pointer-events:auto}
.bar{display:flex;align-items:center;margin:-8px -8px 0;padding:8px 8px 0;cursor:move;touch-action:none;user-select:none}
.handle,.handle:hover{flex:1;cursor:move;background:none;padding:0 0 0 90px;color:var(--sub)}
.mini,.mini:hover{position:fixed;width:40px;height:40px;padding:0;display:grid;place-items:center;border-radius:50%;background:none;
  box-shadow:0 0 0 1.5px rgba(255,255,255,.7),0 2px 8px rgba(0,0,0,.45);z-index:2147483646;pointer-events:auto;cursor:pointer;touch-action:none}
.mini svg{width:40px;height:40px} .mini:hover{filter:brightness(1.15)}
/* 一覧が長くてもパネルが画面に収まるようにする */
.panel .rows{max-height:min(240px,30vh);overflow-y:auto;overscroll-behavior:contain;padding:2px}
.transfer{display:flex;justify-content:flex-end;gap:4px;margin-top:6px}
.steps{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:4px}
.steps button{padding:4px 2px;font-weight:600;border:2px solid transparent;white-space:nowrap}
.steps button[aria-pressed=true]{border-color:var(--accent);color:var(--accent)}
.steps button.removable{display:flex;justify-content:center;align-items:center;gap:2px} .steps .removable svg{width:13px}
.move{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px}
.move button{display:flex;justify-content:center;align-items:center;gap:6px;min-height:36px}
.wide{width:100%;margin-top:4px} .toggle{display:flex;justify-content:space-between;align-items:center;background:none}
.toggle[aria-expanded=true] svg{transform:rotate(180deg)}
.tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px} .tabs button{background:none;border-radius:0;border-bottom:2px solid transparent}
.tabs [aria-selected=true]{border-bottom-color:var(--fg)}
.fields{display:flex;gap:4px;margin-top:6px;align-items:center} .fields input{width:100%;min-width:0;padding:4px 6px}
.msg{margin:4px 2px 0;color:var(--sub)} .lang{display:flex;justify-content:space-between;align-items:center;margin-top:6px}
.resize{position:absolute;right:-6px;bottom:-6px;width:18px;height:18px;min-height:0;padding:0;background:none;cursor:nwse-resize;touch-action:none;color:var(--sub)}
.resize svg{width:14px;height:14px}
.toast{position:fixed;left:50%;top:16px;transform:translateX(-50%);background:var(--bg);border:1px solid var(--line);border-radius:8px;
  padding:6px 12px;z-index:2147483647;white-space:nowrap;pointer-events:auto}
.toast button{margin-left:8px}
.fallback{position:fixed;z-index:2147483645;background:rgba(0,0,0,.7);color:#fff;pointer-events:auto}
.fallback[aria-pressed=true]{box-shadow:inset 0 -2px #fff}` });

  const handle = V.iconButton('grip', null, 'handle');
  let dragged = false;
  const pencil = V.iconButton('pencil', (e) => {
    if (dragged && e.detail) return; // ドラッグの終わりは押したことにしない(キー操作は detail が 0)
    transfer.close(); editing = !editing; stepMsg.textContent = ''; update();
  });
  const minimize = V.iconButton('minimize', () => {
    const box = panel.getBoundingClientRect();
    // 未移動なら今の位置を保存し、同じ場所に小さくする
    V.save({ panelMinimized: true, [posKey()]: S[posKey()] ?? { x: box.left / innerWidth, y: box.top / innerHeight } });
    mini.focus();
  });
  const close = V.iconButton('x', () => {
    V.save({ panelEnabled: false });
    playerButton.focus();
  });
  const mini = V.el('button', { type: 'button', className: 'mini', onclick: (e) => {
    if (dragged && e.detail) return (dragged = false);
    V.save({ panelMinimized: false });
    minimize.focus();
  } }, V.miniIcon());
  const steps = el('div', { className: 'steps' });
  const moveButton = (dir) => {
    const text = el('span');
    const b = el('button', { type: 'button', onclick: () => seek(dir * S.selectedSeconds) });
    b.append(...(dir < 0 ? [V.icon('left'), text] : [text, V.icon('right')]));
    return { b, text };
  };
  const back = moveButton(-1), fwd = moveButton(1);
  const move = el('div', { className: 'move' }, back.b, fwd.b);

  const inputs = ['h', 'm', 's'].map(() => el('input', { inputMode: 'numeric' }));
  const units = ['h', 'm', 's'].map(() => el('span'));
  const addStep = el('button', { type: 'button', className: 'wide primary', onclick: () => submitStep() });
  const reset = el('button', { type: 'button', className: 'wide', onclick: () => V.save({ seconds: [...V.DEFAULTS.seconds], selectedSeconds: 10 }) });
  const stepMsg = el('p', { className: 'msg', role: 'status' });
  const langLabel = el('span');
  const langSelect = el('select', { onchange: () => V.save({ lang: langSelect.value }) },
    el('option', { value: 'auto' }), el('option', { value: 'ja', textContent: '日本語' }), el('option', { value: 'en', textContent: 'English' }));
  // フォルダの版が動いている版と違うときは、これだけを出す
  const restart = V.restartView(() => {
    restart.button.disabled = true;
    chrome.runtime.sendMessage({ type: 'reload' });
  });
  const editor = el('div', {}, el('div', { className: 'fields' }, inputs[0], units[0], inputs[1], units[1], inputs[2], units[2]),
    addStep, stepMsg, reset, el('label', { className: 'lang' }, langLabel, langSelect));

  const add = el('button', { type: 'button', className: 'wide', onclick: () => addMarker() });
  const toggleText = el('span');
  const toggle = el('button', { type: 'button', className: 'wide toggle', onclick: () => V.save({ markerListOpen: !S.markerListOpen }) }, toggleText, V.icon('down'));
  const tabs = ['video', 'all'].map((id) => el('button', { type: 'button', role: 'tab', onclick: () => V.save({ markerTab: id }) }));
  const tabBar = el('div', { className: 'tabs', role: 'tablist' }, ...tabs);
  const lists = { video: V.markerList({ onOpen: (m) => jumpHere(m) }), all: V.markerList({ onOpen: (m, newTab) => openMarker(m, newTab) }) };
  const transfer = V.transfer(() => update());
  const transferBar = el('div', { className: 'transfer' }, transfer.importButton, transfer.exportButton, transfer.file);
  const section = el('div', {}, tabBar, lists.video.el, lists.all.el, transfer.noticeText, transferBar);
  const resize = V.iconButton('resize', null, 'resize');
  const bar = el('div', { className: 'bar' }, handle, pencil, minimize, close);
  const panel = el('div', { className: 'panel theme' }, bar, restart.el, steps, editor, move, add, toggle, section, transfer.view, resize);
  const toast = el('div', { className: 'toast theme', hidden: true, role: 'status' });
  const playerButton = V.iconButton('player', () => V.save({ panelEnabled: !S.panelEnabled }), 'vodin-btn');
  shadow.append(style, panel, mini, toast);
  // マウス操作の後はボタンにフォーカスを残さない(Space や矢印キーをサイトに返す)。キー操作は detail が 0
  const release = (e) => {
    const active = shadow.activeElement ?? document.activeElement;
    if (e.detail && active?.tagName === 'BUTTON' && (shadow.contains(active) || active === playerButton)) active.blur();
  };
  shadow.addEventListener('click', release);
  playerButton.addEventListener('click', release);

  // ---- 状態 ----
  const usable = () => {
    if (!ctx) return { reason: 'loading' };
    if (ctx.ad) return { reason: 'ad' };
    if (ctx.video.readyState < 1) return { reason: 'loading' };
    const range = A.range(ctx);
    return range ? { range } : { reason: A.reason };
  };
  const sameVideo = (m, c = ctx) => !!c && m.site === c.site && m.videoId === c.videoId &&
    (c.site !== 'twitch' || (m.kind === 'live') === (c.kind === 'live')) &&
    // Twitch ライブはチャンネル名で識別するため、配信開始時刻で同じ配信かを見る
    (c.site !== 'twitch' || c.kind !== 'live' || A.offset(c) == null || Math.abs(m.startedAt - startedAt(c)) < 6e5);
  const startedAt = (c) => Date.now() - ((c.video.buffered.length ? c.video.buffered.end(c.video.buffered.length - 1) : c.video.currentTime) + A.offset(c)) * 1000;
  const videoMarkers = () => S.markers.filter((m) => sameVideo(m)).sort((a, b) => a.time - b.time);

  function show(message, retry) {
    clearTimeout(toastTimer);
    toast.replaceChildren(message);
    if (retry) toast.append(el('button', { type: 'button', textContent: V.t('retry'), onclick: () => { toast.hidden = true; retry(); } }));
    toast.hidden = false;
    place();
    if (!retry) toastTimer = setTimeout(() => (toast.hidden = true), 2500);
  }
  V.onSaveError = (retry) => show(V.t('saveFail'), retry);

  function seek(delta) {
    ctx = A.context();
    const { range } = usable();
    if (!range) return;
    const from = ctx.video.currentTime;
    const to = Math.min(range[1], Math.max(range[0], from + delta));
    ctx.video.currentTime = to;
    const actual = Math.round(Math.abs(to - from));
    // パネル非表示、または端で移動量が減ったときに知らせる
    if (!S.panelEnabled || S.panelMinimized || actual < Math.abs(delta)) show(V.t('moved', V.duration(actual)));
  }

  async function addMarker() {
    ctx = A.context();
    if (!ctx || ctx.ad || ctx.video.readyState < 1) return;
    const offset = A.offset(ctx);
    if (offset == null) return show(V.t('noTime'));
    const time = Math.max(0, Math.round((ctx.video.currentTime + offset) * 1000) / 1000);
    const marker = { id: crypto.randomUUID(), site: ctx.site, kind: ctx.kind, videoId: ctx.videoId,
      channel: ctx.channel, title: ctx.title, time, name: '', savedAt: Date.now() };
    if (ctx.site === 'twitch' && ctx.kind === 'live') marker.startedAt = startedAt(ctx);
    let dup;
    const c = ctx;
    const ok = await V.editMarkers((all) => {
      dup = all.find((m) => sameVideo(m, c) && Math.abs(m.time - time) < 1);
      return dup ? all : [...all, marker];
    });
    if (!ok) return;
    if (dup) { show(V.t('dup')); lists[S.markerTab].flash(dup.id); } else show(V.t('added', V.clock(time)));
  }

  function jumpHere(m) {
    ctx = A.context();
    const { range } = usable();
    const offset = range && A.offset(ctx);
    if (offset == null || !range) return;
    ctx.video.currentTime = Math.min(range[1], Math.max(range[0], m.time - offset));
  }
  function openMarker(m, newTab) {
    // 同じ動画ならページを開き直さない
    if (!newTab && sameVideo(m)) return jumpHere(m);
    chrome.runtime.sendMessage({ type: 'open', marker: m, newTab });
  }

  function submitStep() {
    if (S.seconds.length >= 12) return;
    const values = inputs.map((i) => i.value.trim().normalize('NFKC') || '0');
    const total = values.reduce((a, v) => a * 60 + Number(v), 0);
    if (!values.every((v) => /^\d+$/.test(v)) || total < 1 || total > 3600) return (stepMsg.textContent = V.t('range'));
    if (S.seconds.includes(total)) return (stepMsg.textContent = V.t('dup'));
    inputs.forEach((i) => (i.value = ''));
    stepMsg.textContent = '';
    V.save({ seconds: [...S.seconds, total].sort((a, b) => a - b) });
  }
  function removeStep(sec) {
    if (S.seconds.length <= 1) return;
    const next = S.seconds.filter((s) => s !== sec);
    const selected = next.includes(S.selectedSeconds) ? S.selectedSeconds
      : next.reduce((a, b) => (Math.abs(b - sec) < Math.abs(a - sec) ? b : a));
    V.save({ seconds: next, selectedSeconds: selected });
  }

  // ---- フォルダの版の確認 ----
  let stale = '', versionAt = 0; // stale: 食い違っているときのフォルダの版
  async function checkVersion() {
    if (!S.panelEnabled || document.hidden || Date.now() < versionAt) return;
    versionAt = Date.now() + 10000;
    try {
      const folder = await chrome.runtime.sendMessage({ type: 'version' });
      const next = folder && folder !== chrome.runtime.getManifest().version ? folder : '';
      if (next !== stale) { stale = next; update(); }
    } catch { /* 拡張機能の再読み込み中 */ }
  }
  // タブに戻ったときは、待たずに確認する
  document.addEventListener('visibilitychange', () => { versionAt = 0; });

  // ---- 表示の更新 ----
  const disable = (b, off, title) => { b.setAttribute('aria-disabled', String(!!off)); if (title != null) b.title = title; };

  function update() {
    if (!ctx) return;
    const { reason } = usable();
    const why = reason ? V.t(reason) : '';
    const key = `${S.seconds}|${editing}|${V.lang()}`;
    if (key !== stepsKey) {
      stepsKey = key;
      const focused = shadow.activeElement?.dataset.sec;
      steps.replaceChildren(...S.seconds.map((sec) => {
        const b = el('button', { type: 'button', textContent: V.duration(sec),
          onclick: () => (editing ? removeStep(sec) : V.save({ selectedSeconds: sec })) });
        b.dataset.sec = sec;
        if (editing) { b.className = 'removable'; b.append(V.icon('x')); V.label(b, V.t('remove', V.duration(sec))); }
        return b;
      }));
      steps.querySelector(`[data-sec="${focused}"]`)?.focus();
    }
    for (const b of steps.children) {
      if (editing) { b.removeAttribute('aria-pressed'); disable(b, S.seconds.length <= 1); continue; }
      b.setAttribute('aria-pressed', String(+b.dataset.sec === S.selectedSeconds));
      disable(b, reason, why);
    }
    for (const [{ b, text }, k, arrow] of [[back, 'back', '←'], [fwd, 'fwd', '→']]) {
      V.text(text, V.t(k, V.duration(S.selectedSeconds)));
      disable(b, reason, why || `Alt+Shift+${arrow}`);
    }
    V.text(add, V.t('addMarker'));
    disable(add, ctx.ad || ctx.video.readyState < 1, ctx.ad ? why : 'Alt+M');
    // エクスポートの選択中は、選択の画面だけを出す
    if (!S.markerListOpen) transfer.close();
    transfer.render();
    const picking = transfer.active;
    editor.hidden = !editing;
    steps.hidden = picking;
    move.hidden = add.hidden = toggle.hidden = editing || picking;
    section.hidden = editing || picking || !S.markerListOpen;
    // 差し替えは変わったときだけ(押している最中に中身が消えるとクリックが抜ける)
    if (pencil.dataset.icon !== String(editing)) {
      pencil.dataset.icon = String(editing);
      pencil.replaceChildren(V.icon(editing ? 'check' : 'pencil'));
    }
    restart.render(stale);
    pencil.hidden = resize.hidden = !!stale;
    handle.style.paddingLeft = stale ? '60px' : ''; // つまみを中央に保つ
    if (stale) {
      transfer.close();
      for (const node of [steps, editor, move, add, toggle, section, transfer.view]) node.hidden = true;
    }
    V.label(pencil, V.t(editing ? 'done' : 'edit'));
    V.label(handle, V.t('move'));
    V.label(resize, V.t('resize'));
    V.label(minimize, V.t('minimize'));
    V.label(mini, V.t('restore'));
    V.label(close, V.t('close'));
    ['h', 'm', 's'].forEach((u, i) => { V.text(units[i], V.t(u)); inputs[i].setAttribute('aria-label', V.t(u)); });
    V.text(addStep, V.t('addStep'));
    V.text(reset, V.t('reset'));
    V.text(langLabel, V.t('lang'));
    V.text(langSelect.options[0], V.t('auto'));
    langSelect.value = S.lang;
    const full = S.seconds.length >= 12;
    inputs.forEach((i) => (i.disabled = full));
    addStep.disabled = full;
    if (full) stepMsg.textContent = V.t('full');
    else if (stepMsg.textContent === V.t('full')) stepMsg.textContent = '';
    V.text(toggleText, V.t('markerList'));
    toggle.setAttribute('aria-expanded', String(S.markerListOpen));
    ['video', 'all'].forEach((id, i) => {
      V.text(tabs[i], V.t(id === 'video' ? 'thisVideo' : 'all'));
      tabs[i].setAttribute('aria-selected', String(S.markerTab === id));
      lists[id].el.hidden = S.markerTab !== id;
    });
    const blocked = reason === A.reason || reason === 'ad' || reason === 'loading';
    // 見えていない一覧は描かない(件数が多いと重くなる)
    if (S.panelEnabled && !S.panelMinimized && !section.hidden) {
      if (S.markerTab === 'video') lists.video.render(videoMarkers(), { emptyKey: 'emptyVideo', disabled: blocked, tip: why });
      else lists.all.render(S.markers, { emptyKey: 'emptyAll', showVideo: true });
    }
    V.label(playerButton, V.t(S.panelEnabled ? 'hide' : 'show'));
    playerButton.setAttribute('aria-pressed', String(S.panelEnabled));
    place();
  }
  V.changed = update;

  // ---- 配置 ----
  let drag = null;
  const full = () => !!document.fullscreenElement;
  const posKey = () => (full() ? 'panelPositionFullscreen' : 'panelPosition');
  const miniOffset = () => 254 * S.panelScale - 20; // 「−」の中心に◯の中心を合わせる
  const clamp = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));
  function place() {
    if (!ctx) return;
    panel.hidden = !S.panelEnabled || S.panelMinimized;
    mini.hidden = !S.panelEnabled || !S.panelMinimized;
    for (const n of [panel, mini, toast]) n.classList.toggle('dark', A.dark());
    const rect = ctx.player.getBoundingClientRect();
    if (!panel.hidden && drag?.type !== 'resize') panel.style.transform = `scale(${S.panelScale})`;
    const node = !S.panelEnabled ? null : S.panelMinimized ? mini : panel;
    if (node && !drag) {
      const size = node.getBoundingClientRect(), saved = S[posKey()];
      const x = saved ? saved.x * innerWidth + (node === mini ? miniOffset() : 0) : rect.right - size.width - 12;
      const y = saved ? saved.y * innerHeight : rect.top + 12;
      node.style.left = clamp(x, innerWidth - size.width) + 'px';
      node.style.top = clamp(y, innerHeight - size.height) + 'px';
    }
    const box = node?.getBoundingClientRect();
    const below = box && box.bottom + 44 < innerHeight;
    toast.style.left = clamp(box ? box.left + box.width / 2 : rect.left + rect.width / 2, innerWidth) + 'px';
    toast.style.top = (box ? (below ? box.bottom + 6 : box.top - 44) : rect.top + 16) + 'px';
    if (playerButton.classList.contains('fallback')) {
      playerButton.style.left = rect.right - 44 + 'px';
      playerButton.style.top = rect.top + 8 + 'px';
    }
  }

  function mountButton() {
    if (ctx.controls) {
      if (playerButton.parentElement !== ctx.controls) {
        playerButton.className = 'vodin-btn';
        // サイトのボタンと同じ大きさと色にする
        playerButton.style.cssText = `width:${ctx.site === 'youtube' ? '48px' : '30px'};height:100%;min-height:30px;padding:0;border:0;background:none;color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;vertical-align:top;position:relative`;
        ctx.controls.prepend(playerButton);
      }
      Object.assign(playerButton.firstChild.style, { width: '24px', height: '24px' });
      playerButton.style.boxShadow = S.panelEnabled ? 'inset 0 -2px currentColor' : 'none';
    } else if (playerButton.parentNode !== shadow) {
      playerButton.style.cssText = '';
      playerButton.className = 'vodin-btn icon fallback';
      shadow.append(playerButton);
    }
  }

  const finishDrag = () => {
    if (!drag) return;
    const box = drag.target.getBoundingClientRect();
    if (!box.width) return (drag = null); // 途中で非表示になった。(0, 0) を保存しない
    const pos = { x: (box.left - (drag.target === mini ? miniOffset() : 0)) / innerWidth, y: box.top / innerHeight };
    const patch = { [posKey()]: pos };
    if (drag.type === 'resize') patch.panelScale = drag.scale;
    drag = null;
    V.save(patch);
  };
  for (const [node, type, target] of [[bar, 'move', panel], [resize, 'resize', panel], [mini, 'move', mini]]) {
    node.addEventListener('pointerdown', (e) => {
      // 左ボタンだけ。上部バーは「−」と「×」以外のどこからでも移動できる
      const button = e.target.closest('button');
      if (e.button !== 0 || button === minimize || button === close) return;
      const box = target.getBoundingClientRect();
      dragged = false;
      drag = { type, target, moved: false, x: e.clientX, y: e.clientY, box, start: S.panelScale, scale: S.panelScale };
      // 押したボタン自身で捕捉し、動かさなければ通常のクリックになるようにする
      (button ?? node).setPointerCapture(e.pointerId);
      if (node !== mini) e.preventDefault();
    });
    node.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!e.buttons) return finishDrag(); // ボタンを離した通知が届かなかった
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      // 数ピクセルの揺れはクリックとして扱う
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      dragged = true;
      if (type === 'move') {
        target.style.left = clamp(drag.box.left + dx, innerWidth - drag.box.width) + 'px';
        target.style.top = clamp(drag.box.top + dy, innerHeight - drag.box.height) + 'px';
      } else {
        drag.scale = Math.min(1.5, Math.max(0.75, drag.start * (drag.box.width + dx) / drag.box.width));
        panel.style.transform = `scale(${drag.scale})`;
      }
    });
    node.addEventListener('pointerup', () => (drag?.moved ? finishDrag() : (drag = null)));
    node.addEventListener('pointercancel', finishDrag);
    node.addEventListener('lostpointercapture', () => (drag?.moved ? finishDrag() : (drag = null)));
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => { if (msg.type === 'ping') reply(true); });

  // ---- キー操作 ----
  VODIN_HOOKS.panelKey = (e, target) => {
    if (target.vodinRow && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault();
      target.vodinRow.finish(e.key === 'Enter');
    } else if (e.key === 'Enter' && inputs.includes(target)) submitStep();
    else if (e.key.startsWith('Arrow') && (target === handle || target === resize || target === mini)) {
      e.preventDefault();
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (target === resize) return V.save({ panelScale: Math.min(1.5, Math.max(0.75, S.panelScale + (d[0] + d[1]) * 0.05)) });
      const box = (target === mini ? mini : panel).getBoundingClientRect();
      V.save({ [posKey()]: { x: (clamp(box.left + d[0] * 10, innerWidth - box.width) - (target === mini ? miniOffset() : 0)) / innerWidth,
        y: clamp(box.top + d[1] * 10, innerHeight - box.height) / innerHeight } });
    }
  };
  VODIN_HOOKS.shortcut = (e, target) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || !ctx) return;
    if (target.isContentEditable || target.matches?.('input,textarea,select,[role=textbox]')) return;
    let run;
    if (!e.shiftKey && e.code === 'KeyM') run = () => !e.repeat && addMarker();
    else if (e.shiftKey && e.code.startsWith('Arrow') && usable().range) {
      const i = S.seconds.indexOf(S.selectedSeconds);
      const pick = (n) => {
        const sec = S.seconds[Math.min(S.seconds.length - 1, Math.max(0, n))];
        V.save({ selectedSeconds: sec });
        if (!S.panelEnabled || S.panelMinimized) show(V.duration(sec));
      };
      run = { ArrowLeft: () => seek(-S.selectedSeconds), ArrowRight: () => seek(S.selectedSeconds),
        ArrowUp: () => pick(i + 1), ArrowDown: () => pick(i - 1) }[e.code];
    }
    if (!run) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run();
  };

  // ---- 別ページからの移動 ----
  let applying = false, waiting = false, checkUntil = Date.now() + 60000;
  async function applyPending() {
    if (applying) return;
    applying = true;
    try {
      const p = await chrome.runtime.sendMessage({ type: 'pending' });
      waiting = !!p;
      if (!p) return;
      const m = p.marker, done = () => chrome.runtime.sendMessage({ type: 'done' });
      if (m.kind === 'live' && m.site === 'twitch') {
        if (location.pathname.endsWith('/videos')) { show(V.t('elapsed', V.clock(m.time))); await done(); }
        return;
      }
      const c = A.context();
      if (c && c.videoId === m.videoId && !c.ad && c.video.readyState >= 1) {
        const offset = A.offset(c);
        if (offset == null) return;
        const target = m.time - offset;
        c.video.currentTime = target;
        // サイトが再生位置を復元して上書きする場合に一度だけやり直す
        setTimeout(() => { if (Math.abs(c.video.currentTime - target) > 5) c.video.currentTime = target; }, 1500);
        await done();
      } else if (Date.now() - p.at > 20000 && !c?.ad) {
        show(V.t('cantOpen'));
        await done();
      }
    } catch { /* 拡張機能の再読み込み後は何もしない */ } finally { applying = false; }
  }

  // ---- 監視。一定間隔なので、DOM の更新が続いても後回しにならない ----
  function tick() {
    ctx = A.context();
    // 移動先の確認は、ページを開いた直後と、待っている移動があるときだけ
    if (waiting || Date.now() < checkUntil) applyPending();
    const root = document.fullscreenElement ?? document.documentElement;
    // video 要素そのものが全画面のときは子を表示できない
    if (root.tagName !== 'VIDEO' && host.parentElement !== root) root.append(host);
    host.hidden = !ctx;
    if (!ctx) { playerButton.remove(); panel.hidden = mini.hidden = true; host.hidden = toast.hidden; return; }
    mountButton();
    checkVersion();
    update();
  }
  let url = location.href;
  const timer = setInterval(() => {
    // 拡張機能が再読み込みされたら、動かない画面を残さず片付ける
    if (!chrome.runtime?.id) {
      clearInterval(timer);
      ctx = null;
      VODIN_HOOKS.shortcut = VODIN_HOOKS.panelKey = undefined;
      playerButton.remove();
      host.remove();
      return;
    }
    if (url !== location.href) { url = location.href; editing = false; checkUntil = Date.now() + 60000; }
    tick();
  }, 500);
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true });
  const refresh = () => { if (chrome.runtime?.id) tick(); };
  document.addEventListener('fullscreenchange', () => { drag = null; refresh(); });
  document.addEventListener('yt-navigate-finish', refresh);
  tick();
})();
