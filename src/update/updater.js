// GitHub Releases からの更新。background / popup / update.html で共有する。
globalThis.VODIN_UPDATE = (() => {
  const REPO = 'cielo-h/vodin', ASSET = 'vodin.zip', KEY = 'vodin.update';
  const current = () => chrome.runtime.getManifest().version;
  const newer = (a, b) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };
  const badge = async (on) => {
    await chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
    await chrome.action.setBadgeText({ text: on ? '1' : '' });
  };
  // 最新リリースを調べる。更新があれば { version, url, digest }、なければ null
  async function check(force) {
    let saved = (await chrome.storage.local.get(KEY))[KEY];
    if (force || !saved || Date.now() - saved.at > 6 * 36e5) {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: 'no-store' });
      let release = null;
      if (res.ok) {
        const json = await res.json();
        const asset = json.assets.find((a) => a.name === ASSET);
        if (asset) release = { version: json.tag_name.replace(/^v/, ''), url: asset.browser_download_url, digest: asset.digest ?? null };
      } else if (res.status !== 404) throw new Error('GitHub ' + res.status); // 404 はリリースがまだない
      saved = { at: Date.now(), release };
      await chrome.storage.local.set({ [KEY]: saved });
    }
    const found = saved.release && newer(saved.release.version, current()) ? saved.release : null;
    await badge(found);
    return found;
  }
  return { check, current, newer };
})();
