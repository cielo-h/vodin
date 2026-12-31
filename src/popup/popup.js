(async () => {
  const V = VODIN, { el } = V;
  await V.load();
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const list = V.markerList({
    onOpen: async (marker, newTab) => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.runtime.sendMessage({ type: 'open', marker, newTab, tabId: tab?.id });
      window.close();
    },
  });
  const status = el('div', { role: 'status' });
  const langLabel = el('span');
  const select = el('select', { onchange: () => V.save({ lang: select.value }) },
    el('option', { value: 'auto' }), el('option', { value: 'ja', textContent: '日本語' }), el('option', { value: 'en', textContent: 'English' }));
  const main = el('main', { className: 'theme' }, list.el, status, el('label', { className: 'lang' }, langLabel, select));
  document.head.append(el('style', { textContent: V.CSS + `
main{background:var(--bg);padding:8px;min-height:120px} .lang{display:flex;justify-content:flex-end;gap:8px;align-items:center;margin-top:8px}
.rows.scroll{max-height:400px}` }));
  document.body.append(main);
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
    list.render(V.state.markers, { showVideo: true, emptyKey: 'emptyPopup' });
    V.text(langLabel, V.t('lang'));
    V.text(select.options[0], V.t('auto'));
    select.value = V.state.lang;
  };
  dark.addEventListener('change', V.changed);
  V.changed();

  // 更新の確認と実行
  const version = el('span', { className: 'sub' }), result = el('div', { role: 'status' });
  const checkButton = el('button', { type: 'button', onclick: () => checkUpdate(true) });
  let release = null;
  // ファイルは書き換えず、zip のダウンロードだけを行う。ポップアップは開いたままにして手順を示す
  const updateButton = el('button', { type: 'button', hidden: true, onclick: () => {
    chrome.tabs.create({ url: release.url, active: false });
    V.text(result, V.lang() === 'ja' ? 'zip を展開してフォルダの中身を入れ替え、chrome://extensions で再読み込みしてください'
      : 'Unzip it, replace the files in the VODIN folder, then reload at chrome://extensions');
  } });
  main.append(el('div', { className: 'undo' }, version, el('div', {}, checkButton, ' ', updateButton)), result);
  async function checkUpdate(manual) {
    const t = (ja, en) => (V.lang() === 'ja' ? ja : en);
    V.text(version, t('バージョン ', 'Version ') + VODIN_UPDATE.current());
    V.text(checkButton, t('更新を確認', 'Check for updates'));
    V.text(updateButton, t('ダウンロード', 'Download'));
    checkButton.disabled = true;
    if (manual) V.text(result, t('確認中…', 'Checking…'));
    try {
      release = await VODIN_UPDATE.check(manual);
      updateButton.hidden = !release;
      V.text(result, release ? t(`新しい版 ${release.version} があります`, `Version ${release.version} is available`)
        : manual ? t('最新版です', 'You’re up to date') : '');
    } catch {
      V.text(result, manual ? t('確認できませんでした。時間をおいて試してください', 'Couldn’t check. Try again later') : '');
    }
    checkButton.disabled = false;
  }
  select.addEventListener('change', () => checkUpdate(false)); // 言語の切り替えを反映する
  await checkUpdate(false);
})();
