// サイトより先に window の capture へ登録し、パネル内の入力をサイトのショートカットに渡さない。
// 伝播を止めても文字入力やボタンの Enter/Space(既定動作)は残る。Enter/Esc はフックで処理する。
globalThis.VODIN_HOOKS = {};
for (const type of ['keydown', 'keypress', 'keyup']) {
  window.addEventListener(type, (e) => {
    const path = e.composedPath();
    const inPanel = path.some((n) => n.id === 'vodin-host');
    if (type === 'keydown' && !e.isComposing) VODIN_HOOKS.shortcut?.(e, path[0]);
    if (!inPanel) return;
    e.stopImmediatePropagation();
    if (type === 'keydown' && !e.isComposing && e.keyCode !== 229) VODIN_HOOKS.panelKey?.(e, path[0]);
  }, true);
}
