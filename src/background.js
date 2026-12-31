importScripts('update/updater.js');
const checkUpdate = () => VODIN_UPDATE.check().catch(() => {}); // オフラインなどは次の回に任せる
chrome.alarms.get('update').then((a) => a || chrome.alarms.create('update', { periodInMinutes: 360 }));
chrome.alarms.onAlarm.addListener(checkUpdate);
chrome.runtime.onStartup.addListener(checkUpdate);
chrome.runtime.onInstalled.addListener(async () => {
  // 更新直後は、古いスクリプトが残る対象のタブを再読み込みする
  if ((await chrome.storage.local.get('vodin.updated'))['vodin.updated']) {
    await chrome.storage.local.remove('vodin.updated');
    const tabs = await chrome.tabs.query({ url: ['https://www.youtube.com/*', 'https://www.twitch.tv/*', 'https://clips.twitch.tv/*'] });
    for (const tab of tabs) chrome.tabs.reload(tab.id);
  }
  await checkUpdate();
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

async function handle(msg, sender) {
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
