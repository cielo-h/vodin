importScripts('shared/updater.js');
const checkUpdate = () => VODIN_UPDATE.check().catch(() => {}); // オフラインなどは次の回に任せる
chrome.alarms.get('update').then((a) => a || chrome.alarms.create('update', { periodInMinutes: 360 }));
chrome.alarms.onAlarm.addListener(checkUpdate);
chrome.runtime.onStartup.addListener(checkUpdate);
chrome.runtime.onInstalled.addListener(checkUpdate);

// 画面から再読み込みした場合は、古いスクリプトが残るタブを読み直す
chrome.storage.local.get('vodin.reload').then(async ({ 'vodin.reload': ids }) => {
  if (!ids) return;
  await chrome.storage.local.remove('vodin.reload');
  for (const id of ids) chrome.tabs.reload(id).catch(() => {}); // 閉じられたタブは飛ばす
});

// 別のページを開いた後の移動先を、タブごとに storage.session で保持する。
const key = (tabId) => 'vodin.pending.' + tabId;

function urlFor(m) {
  const id = encodeURIComponent(m.videoId), s = Math.floor(m.time);
  if (m.site === 'youtube') {
    return m.kind === 'shorts' ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}&t=${s}`;
  }
  if (m.kind === 'clip') return `https://clips.twitch.tv/${id}`;
  if (m.kind === 'vod') {
    return `https://www.twitch.tv/videos/${id}?t=${Math.floor(s / 3600)}h${Math.floor(s / 60) % 60}m${s % 60}s`;
  }
  return `https://www.twitch.tv/${encodeURIComponent(m.channel)}/videos?filter=archives`;
}

// ディスク上のファイルを読み直す。VODIN が動いているタブを控えてから再起動する
async function reloadExtension() {
  const tabs = await chrome.tabs.query({});
  const ids = await Promise.all(tabs.map((tab) => chrome.tabs.sendMessage(tab.id, { type: 'ping' }).then((ok) => ok && tab.id, () => null)));
  await chrome.storage.local.set({ 'vodin.reload': ids.filter(Boolean) });
  chrome.runtime.reload();
}

async function handle(msg, sender) {
  if (msg.type === 'reload') return reloadExtension();
  // フォルダにある manifest.json の版。入れ替え途中などで読めなければ、呼び出し元には null が返る
  if (msg.type === 'version') return (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version;
  if (msg.type === 'open') {
    const url = urlFor(msg.marker);
    const data = { marker: msg.marker, at: Date.now() };
    let tabId = msg.tabId ?? sender.tab?.id;
    if (msg.newTab || tabId == null) tabId = (await chrome.tabs.create({ url: 'about:blank' })).id;
    await chrome.storage.session.set({ [key(tabId)]: data });
    await chrome.tabs.update(tabId, { url });
    return true;
  }
  const k = sender.tab && key(sender.tab.id);
  if (!k) return null;
  if (msg.type === 'pending') return (await chrome.storage.session.get(k))[k] ?? null;
  if (msg.type === 'done') await chrome.storage.session.remove(k);
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg, sender).then(reply, () => reply(null));
  return true;
});
chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove(key(id)));
