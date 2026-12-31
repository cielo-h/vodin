(async () => {
  const U = VODIN_UPDATE, $ = (id) => document.getElementById(id);
  const saved = (await chrome.storage.sync.get('vodin.lang'))['vodin.lang'];
  const ja = saved && saved !== 'auto' ? saved === 'ja' : chrome.i18n.getUILanguage().startsWith('ja');
  const t = (j, e) => (ja ? j : e);
  const say = (text) => { $('status').textContent = text; };
  $('title').textContent = t('VODIN の更新', 'Update VODIN');

  // 選んだフォルダは次回のために覚えておく
  const idb = (mode, run) => new Promise((ok, ng) => {
    const open = indexedDB.open('vodin', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => ng(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode);
      let req;
      try { req = run(tx.objectStore('kv')); } catch (e) { tx.abort(); return ng(e); }
      tx.oncomplete = () => { open.result.close(); ok(req.result); };
      tx.onerror = () => ng(tx.error);
    };
  });
  let dir = await idb('readonly', (s) => s.get('dir')).catch(() => null);

  async function write(root, path, data) {
    const parts = path.split('/'), name = parts.pop();
    let folder = root;
    for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
    const file = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await file.write(data);
    await file.close();
  }

  // 目印のファイルを書き、拡張機能から読めれば「読み込み中のフォルダ」だと分かる
  async function isInstalledFolder(root) {
    const name = 'vodin-check.txt', token = crypto.randomUUID();
    try {
      await write(root, name, token);
      return (await (await fetch(chrome.runtime.getURL(name), { cache: 'no-store' })).text()) === token;
    } catch { return false; } finally { await root.removeEntry(name).catch(() => {}); }
  }

  async function download(release) {
    const res = await fetch(release.url, { cache: 'no-store' });
    if (!res.ok) throw new Error('download ' + res.status);
    const buffer = await res.arrayBuffer();
    if (release.digest?.startsWith('sha256:')) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
      if (release.digest.slice(7) !== [...hash].map((b) => b.toString(16).padStart(2, '0')).join('')) throw new Error('checksum mismatch');
    }
    const files = await VODIN_UNZIP(buffer);
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
    if (manifest.name !== 'VODIN' || manifest.version !== release.version) throw new Error('version mismatch');
    return files;
  }

  let release;
  try {
    release = await U.check(true);
  } catch (e) {
    return say(t('更新を確認できませんでした。時間をおいて開き直してください。', 'Couldn’t check for updates. Try again later.') + ` (${e.message})`);
  }
  if (!release) return say(t(`最新版です(${U.current()})`, `You’re up to date (${U.current()})`));

  $('note').textContent = t(
    '更新が終わると VODIN が再読み込みされ、このタブは閉じます。開いている YouTube / Twitch のタブも再読み込みされます。初回は、この拡張機能を読み込んだフォルダ(manifest.json があるフォルダ)を選んでください。',
    'VODIN reloads when the update finishes, this tab closes, and open YouTube / Twitch tabs reload. The first time, choose the folder you loaded VODIN from (the one containing manifest.json).');
  say(`${U.current()} → ${release.version}`);
  $('run').textContent = t('更新する', 'Update');
  $('pick').textContent = t('フォルダを選び直す', 'Choose another folder');
  $('run').hidden = false;
  $('pick').hidden = !dir;

  async function update(repick) {
    $('run').disabled = $('pick').disabled = true;
    try {
      // 許可の確認はクリック直後でないと出せないので、ダウンロードより先に行う
      if (repick || !dir) dir = await showDirectoryPicker({ id: 'vodin', mode: 'readwrite' });
      else if (await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error(t('書き込みが許可されていません', 'Write access was not allowed'));
      if (!(await isInstalledFolder(dir))) {
        dir = null;
        throw new Error(t('このフォルダは読み込み中の VODIN ではありません。もう一度選んでください', 'That isn’t the folder VODIN is loaded from. Choose again'));
      }
      await idb('readwrite', (s) => s.put(dir, 'dir')).catch(() => {});
      say(t('ダウンロード中…', 'Downloading…'));
      const files = await download(release);
      say(t('ファイルを置き換え中…', 'Replacing files…'));
      // manifest.json は最後。途中で失敗しても版が上がらず、やり直せる
      const paths = [...files.keys()].sort((a, b) => (a === 'manifest.json') - (b === 'manifest.json'));
      for (const path of paths) await write(dir, path, files.get(path));
      await chrome.storage.local.set({ 'vodin.updated': true });
      chrome.runtime.reload();
    } catch (e) {
      say(e.name === 'AbortError' ? t('中止しました', 'Cancelled') : t('更新できませんでした:', 'Update failed: ') + e.message);
      $('run').disabled = $('pick').disabled = false;
    }
  }
  $('run').onclick = () => update(false);
  $('pick').onclick = () => update(true);
})();
