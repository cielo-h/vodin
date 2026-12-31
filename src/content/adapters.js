// サイトの DOM に依存する処理はここだけに置く。セレクタは実機での確認が必要。
(() => {
  const q = (s) => document.querySelector(s);
  const seconds = (text) => /^\d+(:\d\d){1,2}$/.test(text ?? '') ? text.split(':').reduce((a, n) => a * 60 + +n, 0) : null;
  const span = (ranges) => ranges.length ? [ranges.start(0), ranges.end(ranges.length - 1)] : null;

  const youtube = {
    site: 'youtube',
    context() {
      const [, first, second] = location.pathname.split('/');
      const kind = first === 'shorts' ? 'shorts' : 'video';
      const videoId = first === 'watch' ? new URLSearchParams(location.search).get('v')
        : (first === 'shorts' || first === 'live') ? second : null;
      const player = q(kind === 'shorts' ? '#shorts-player' : '#movie_player');
      const video = player?.querySelector('video');
      if (!videoId || !video) return null;
      const live = !!player.querySelector('.ytp-time-display.ytp-live');
      return {
        site: 'youtube', kind: live ? 'live' : kind, videoId, video, player,
        channel: q('#owner ytd-channel-name a')?.textContent.trim() ?? '',
        title: document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, ''),
        controls: player.querySelector('.ytp-right-controls'),
        ad: player.classList.contains('ad-showing'),
      };
    },
    // null はシーク不可
    range(c) {
      if (c.kind !== 'live') return [0, c.video.duration || Infinity];
      return c.player.querySelector('.ytp-progress-bar')?.offsetParent ? span(c.video.seekable) : null;
    },
    // ライブの「配信開始からの経過時間」と currentTime の差(推定)
    offset(c) {
      if (c.kind !== 'live') return 0;
      const now = Number(c.player.querySelector('.ytp-progress-bar')?.getAttribute('aria-valuenow'));
      return now > 0 ? now - c.video.currentTime : 0;
    },
    reason: 'noDvr',
    dark: () => document.documentElement.hasAttribute('dark'),
  };

  const RESERVED = new Set(['directory', 'downloads', 'settings', 'subscriptions', 'inventory', 'wallet', 'drops', 'search', 'videos', 'p', 'jobs', 'turbo', 'store', 'friends']);
  const twitch = {
    site: 'twitch',
    context() {
      const parts = location.pathname.split('/').filter(Boolean);
      let kind, videoId, channel = '';
      if (location.hostname === 'clips.twitch.tv') [kind, videoId] = ['clip', parts[0]];
      else if (parts[0] === 'videos') [kind, videoId] = ['vod', parts[1]];
      else if (parts[1] === 'clip') [kind, videoId, channel] = ['clip', parts[2], parts[0]];
      else if (parts.length === 1 && !RESERVED.has(parts[0])) [kind, videoId, channel] = ['live', parts[0], parts[0]];
      const video = q('[data-a-target="video-player"] video') ?? q('video');
      if (!videoId || !video) return null;
      const player = video.closest('[data-a-target="video-player"], .video-player') ?? video.parentElement;
      channel ||= q('h1.tw-title')?.textContent.trim() ?? '';
      return {
        site: 'twitch', kind, videoId, channel, video, player,
        title: q('[data-a-target="stream-title"]')?.textContent.trim() || document.title.replace(/ - Twitch$/, ''),
        controls: q('.player-controls__right-control-group'),
        ad: !!q('[data-a-target="video-ad-label"], [data-a-target="video-ad-countdown"]'),
      };
    },
    range(c) {
      if (c.kind !== 'live') return [0, c.video.duration || Infinity];
      // 試験的: プレイヤーに公式のシークバーがあるときだけ巻き戻し可とみなす
      if (!c.player.querySelector('[data-a-target="player-seekbar"]')) return null;
      const r = span(c.video.seekable);
      return r && Number.isFinite(r[1]) ? r : span(c.video.buffered);
    },
    offset(c) {
      if (c.kind !== 'live') return 0;
      const uptime = seconds(q('.live-time')?.textContent.trim());
      const edge = span(c.video.buffered)?.[1];
      return uptime != null && edge != null ? uptime - edge : null;
    },
    reason: 'noRewind',
    dark: () => document.documentElement.classList.contains('tw-root--theme-dark'),
  };

  VODIN.adapter = location.hostname.endsWith('youtube.com') ? youtube : twitch;
})();
