(async () => {
  const V = VODIN, { el } = V;
  await V.load();
  const dark = matchMedia('(prefers-color-scheme: dark)');

  const TEXT = {
    ja: { markers: 'マーカー', settings: '設定', back: '戻る',
      version: (v) => `バージョン ${v}`, check: '更新を確認', checking: '確認中…',
      latest: '最新版です', checkFail: '確認できませんでした。時間をおいて試してください', found: (v) => `新しい版 ${v} があります`,
      download: 'ダウンロード', howto: 'zip を展開してフォルダの中身を入れ替えてから、拡張機能を再起動してください' },
    en: { markers: 'Markers', settings: 'Settings', back: 'Back',
      version: (v) => `Version ${v}`, check: 'Check for updates', checking: 'Checking…',
      latest: 'You’re up to date', checkFail: 'Couldn’t check. Try again later', found: (v) => `Version ${v} is available`,
      download: 'Download', howto: 'Unzip it, replace the files in the VODIN folder, then restart the extension' },
  };
  const t = (key, ...args) => {
    const value = TEXT[V.lang()][key];
    return typeof value === 'function' ? value(...args) : value;
  };
  const button = (onclick, className = '') => el('button', { type: 'button', onclick, className });

  let view = 'list', release = null, checkState = '', howto = false;
  // フォルダの版が動いている版と違うときは、再起動のボタンだけを出す。読めなければ通常の画面
  const stale = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })
    .then((res) => res.json()).then((m) => (m.version !== chrome.runtime.getManifest().version ? m.version : ''), () => '');

  // ---- 一覧 ----
  const list = V.markerList({
    onOpen: async (marker, newTab) => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.runtime.sendMessage({ type: 'open', marker, newTab, tabId: tab?.id });
      window.close();
    },
  });
  const heading = el('h1');
  const transfer = V.transfer(() => V.changed());
  const gear = V.iconButton('sliders', () => { show('settings'); backButton.focus(); });
  const updateText = el('span'), updateButton = button(download);
  const updateRow = el('div', { className: 'line' }, updateText, updateButton);
  const howtoText = el('p', { className: 'note' });
  const howtoReload = button(reload, 'wide');
  const listView = el('section', {}, el('header', {}, heading, transfer.importButton, transfer.exportButton, gear),
    updateRow, howtoText, howtoReload, transfer.noticeText, list.el, transfer.file);

  // ---- 設定 ----
  const settingsTitle = el('h1'), backButton = button(() => { show('list'); gear.focus(); }, 'plain');
  const langLabel = el('span');
  const select = el('select', { onchange: () => V.save({ lang: select.value }) },
    el('option', { value: 'auto' }), el('option', { value: 'ja', textContent: '日本語' }), el('option', { value: 'en', textContent: 'English' }));
  const version = el('span'), checkButton = button(() => checkUpdate(true));
  const checkText = el('p', { className: 'note', role: 'status' });
  const settingsUpdateText = el('span'), settingsUpdateButton = button(download);
  const settingsUpdateRow = el('div', { className: 'line' }, settingsUpdateText, settingsUpdateButton);
  const settingsHowto = el('p', { className: 'note' });
  const reloadButton = button(reload, 'wide'), reloadNote = el('p', { className: 'note' });
  const settingsView = el('section', {}, el('header', {}, settingsTitle, backButton),
    el('label', { className: 'line' }, langLabel, select), el('div', { className: 'line' }, version, checkButton),
    checkText, settingsUpdateRow, settingsHowto, reloadButton, reloadNote);

  function reload() {
    reloadButton.disabled = howtoReload.disabled = restart.button.disabled = true;
    chrome.runtime.sendMessage({ type: 'reload' });
  }

  // ---- 更新。ファイルは書き換えず、zip のダウンロードだけを行う ----
  function download() {
    chrome.tabs.create({ url: release.url, active: false });
    howto = true;
    V.changed();
  }
  async function checkUpdate(manual) {
    if (manual) { checkState = 'checking'; V.changed(); }
    try {
      release = await VODIN_UPDATE.check(manual);
      checkState = manual && !release ? 'latest' : '';
    } catch {
      checkState = manual ? 'checkFail' : '';
    }
    V.changed();
  }

  const restart = V.restartView(reload);
  const status = el('div', { role: 'status' });
  const main = el('main', { className: 'theme' }, restart.el, listView, transfer.view, settingsView, status);
  document.head.append(el('style', { textContent: V.CSS + `
main{background:var(--bg);padding:12px;min-height:160px;color-scheme:light} main.dark{color-scheme:dark}
header,.xhead{display:flex;align-items:center;gap:4px;margin-bottom:8px}
.line{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
.note{margin:0 0 8px}
.wide{width:100%;margin-bottom:8px}
.rows,.rows.scroll{max-height:420px;overflow-y:auto;padding:2px} .rows:empty{display:none}
.choices{max-height:400px;margin-bottom:12px}
` }));
  document.body.append(main);

  function show(next) {
    view = next;
    V.changed();
  }
  addEventListener('keydown', (e) => {
    const row = e.target.vodinRow;
    if (!row || e.isComposing || e.keyCode === 229 || !['Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    row.finish(e.key === 'Enter');
  }, true);
  V.onSaveError = (retry) => status.replaceChildren(V.t('saveFail'),
    el('button', { type: 'button', textContent: V.t('retry'), onclick: () => { status.replaceChildren(); retry(); } }));
  V.changed = () => {
    main.classList.toggle('dark', dark.matches);
    document.documentElement.lang = V.lang();
    transfer.render();
    listView.hidden = view !== 'list' || transfer.active;
    settingsView.hidden = view !== 'settings';

    list.render(V.state.markers, { showVideo: true, emptyKey: 'emptyPopup' });
    V.text(heading, t('markers'));
    V.label(gear, t('settings'));
    V.text(settingsTitle, t('settings'));
    V.text(backButton, t('back'));
    V.text(langLabel, V.t('lang'));
    V.text(select.options[0], V.t('auto'));
    select.value = V.state.lang;
    V.text(version, t('version', VODIN_UPDATE.current()));
    V.text(checkButton, t('check'));
    checkButton.disabled = checkState === 'checking';
    V.text(checkText, checkState ? t(checkState) : '');
    updateRow.hidden = settingsUpdateRow.hidden = !release;
    for (const [text, b] of [[updateText, updateButton], [settingsUpdateText, settingsUpdateButton]]) {
      V.text(text, release ? t('found', release.version) : '');
      V.text(b, t('download'));
    }
    restart.render(stale);
    if (stale) listView.hidden = transfer.view.hidden = settingsView.hidden = true;
    main.style.minHeight = stale ? '0' : '';
    for (const node of [howtoText, settingsHowto]) V.text(node, howto ? t('howto') : '');
    howtoReload.hidden = !howto;
    V.text(howtoReload, V.t('restart'));
    V.text(reloadButton, V.t('restart'));
    V.text(reloadNote, V.t('reloadNote'));
  };
  dark.addEventListener('change', V.changed);
  V.changed();
  await checkUpdate(false);
})();
