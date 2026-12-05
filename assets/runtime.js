/* Adapted from html-ppt's keyboard deck / presenter-mode-reveal template.
 * Local, dependency-free navigation. Window messages use source checks because
 * file:// previews have opaque origins and cannot use an origin allowlist.
 */
(() => {
  'use strict';

  const MESSAGE = 'preparation-deck-v1';
  const root = document.documentElement;
  const slides = Array.from(document.querySelectorAll('.deck > .slide'));
  if (!slides.length) return;

  const params = new URLSearchParams(location.search);
  const validIndex = value => Number.isInteger(value) && value >= 0 && value < slides.length;
  const isMessage = value => value && typeof value === 'object' && value.channel === MESSAGE;
  const create = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const button = (text, action) => {
    const element = create('button', '', text);
    element.type = 'button';
    element.addEventListener('click', action);
    return element;
  };
  const titleAt = index => slides[index].dataset.title || `第 ${index + 1} 页`;
  const noteAt = index => slides[index].querySelector('.notes');
  const fillNotes = (target, index) => {
    const notes = noteAt(index);
    target.replaceChildren(...(notes ? Array.from(notes.childNodes, node => node.cloneNode(true)) :
      [create('p', '', '这一页没有附加讲稿。')]));
    target.scrollTop = 0;
  };
  const send = (target, type, index) => target.postMessage({ channel: MESSAGE, type, index }, '*');
  const showSlide = index => {
    slides.forEach((slide, position) => {
      const active = position === index;
      slide.hidden = !active;
      slide.inert = !active;
      slide.classList.toggle('is-active', active);
      slide.setAttribute('aria-hidden', String(!active));
    });
  };
  const editable = target => target instanceof Element &&
    Boolean(target.closest('input,textarea,select,[contenteditable="true"]'));

  root.classList.add('deck-ready');
  if (params.get('presenter') === '1') {
    root.dataset.mode = 'presenter';
    initPresenter();
  } else if (params.has('preview') && validIndex(Number(params.get('preview')) - 1)) {
    root.dataset.mode = 'preview';
    root.dataset.preview = '1';
    initPreview(Number(params.get('preview')) - 1);
  } else {
    root.dataset.mode = 'audience';
    initAudience();
  }

  function initPreview(index) {
    document.querySelectorAll('.deck-controls').forEach(element => { element.hidden = true; });
    showSlide(index);
    window.addEventListener('message', event => {
      if (event.source !== window.parent || !isMessage(event.data)) return;
      if (event.data.type === 'preview-goto' && validIndex(event.data.index)) showSlide(event.data.index);
    });
    if (window.parent !== window) send(window.parent, 'preview-ready', index);
  }

  function initAudience() {
    let index = -1;
    let presenter = null;
    let returnFocus = null;
    const status = create('p', 'sr-only runtime-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    document.body.append(status);

    const dialog = create('dialog', 'deck-dialog');
    const dialogTitle = create('h2');
    dialogTitle.id = 'deck-dialog-title';
    dialog.setAttribute('aria-labelledby', dialogTitle.id);
    const close = button('关闭', () => dialog.close());
    close.className = 'dialog-close';
    close.setAttribute('aria-label', '关闭窗口');
    const dialogContent = create('div');
    dialog.append(close, dialogTitle, dialogContent);
    document.body.append(dialog);
    dialog.addEventListener('close', () => {
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected && !returnFocus.closest('[hidden]')) {
        returnFocus.focus({ preventScroll: true });
      }
    });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });

    function openDialog(title, content, className = '') {
      if (!dialog.open) returnFocus = document.activeElement;
      dialogTitle.textContent = title;
      dialogContent.className = className;
      dialogContent.replaceChildren(content);
      if (!dialog.open) dialog.showModal();
    }

    function notice(message) {
      openDialog('操作提示', create('p', '', message));
    }

    function syncPresenter() {
      if (presenter && !presenter.closed) send(presenter, 'state', index);
    }

    function go(next, updateHash = true) {
      if (!Number.isInteger(next)) return;
      next = Math.max(0, Math.min(slides.length - 1, next));
      if (next === index) return;
      const focusWasInSlide = document.activeElement?.closest('.slide');
      index = next;
      showSlide(index);
      // Narrow screens use a scrolling reading layout; each new page starts at its heading.
      window.scrollTo(0, 0);
      document.querySelectorAll('[data-page-current]').forEach(element => { element.textContent = String(index + 1).padStart(2, '0'); });
      document.querySelectorAll('[data-page-total]').forEach(element => { element.textContent = String(slides.length).padStart(2, '0'); });
      document.querySelectorAll('[data-progress]').forEach(element => {
        element.style.width = `${(index + 1) / slides.length * 100}%`;
        element.setAttribute('aria-valuenow', String(index + 1));
        element.setAttribute('aria-valuemax', String(slides.length));
      });
      document.querySelectorAll('[data-action="prev"]').forEach(element => { element.disabled = index === 0; });
      document.querySelectorAll('[data-action="next"]').forEach(element => { element.disabled = index === slides.length - 1; });
      status.textContent = `第 ${index + 1} 页，共 ${slides.length} 页。${titleAt(index)}`;
      if (updateHash && location.hash !== `#/${index + 1}`) location.hash = `/${index + 1}`;
      if (focusWasInSlide) {
        slides[index].tabIndex = -1;
        slides[index].focus({ preventScroll: true });
      }
      syncPresenter();
      document.dispatchEvent(new CustomEvent('deckchange', { detail: { index, total: slides.length } }));
    }

    function overview() {
      const grid = create('div', 'overview-grid');
      slides.forEach((slide, position) => {
        const item = button('', () => { go(position); dialog.close(); });
        item.className = 'overview-item';
        item.append(create('span', 'overview-number', String(position + 1).padStart(2, '0')),
          create('span', 'overview-title', titleAt(position)));
        if (position === index) item.setAttribute('aria-current', 'page');
        grid.append(item);
      });
      openDialog(`全部 ${slides.length} 页`, grid);
    }

    function notes() {
      const content = create('div', 'notes-content');
      fillNotes(content, index);
      openDialog(`第 ${index + 1} 页讲稿`, content);
    }

    function help() {
      const list = create('dl', 'shortcut-list');
      [['鼠标点击左 / 右半屏', '上一页 / 下一页'], ['← / →、空格', '上一页 / 下一页'], ['Page Up / Page Down', '上一页 / 下一页'],
        ['Home / End', '第一页 / 最后一页'], ['F', '进入或退出全屏'], ['O', '页面总览'],
        ['S', '独立演讲者窗口'], ['N', '查看当前页讲稿'], ['Esc', '关闭当前对话框']].forEach(([key, value]) => {
          list.append(create('dt', '', key), create('dd', '', value));
        });
      openDialog('演示操作', list);
    }

    async function fullscreen() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (root.requestFullscreen) await root.requestFullscreen();
        else notice('当前浏览器未提供全屏接口。可以使用浏览器的全屏菜单或 F11。');
      } catch (error) {
        notice(`浏览器未允许切换全屏（${error.name}）。请使用浏览器的全屏菜单或 F11。`);
      }
    }

    function openPresenter() {
      if (presenter && !presenter.closed) { presenter.focus(); return; }
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('presenter', '1');
      url.searchParams.set('slide', String(index + 1));
      url.hash = '';
      presenter = window.open(url.href, '', 'popup,width=1280,height=850');
      if (!presenter) notice('浏览器阻止了演讲者窗口。请允许本页面弹出窗口，再按 S；也可以按 N 查看当前页讲稿。');
    }

    const actions = { prev: () => go(index - 1), next: () => go(index + 1), overview,
      presenter: openPresenter, fullscreen, help, notes };
    document.querySelectorAll('[data-action]').forEach(element => {
      const action = actions[element.dataset.action];
      if (action) element.addEventListener('click', action);
    });
    document.addEventListener('fullscreenchange', () => {
      document.querySelectorAll('[data-action="fullscreen"]').forEach(element => {
        element.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
      });
    });
    document.addEventListener('keydown', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || editable(event.target) || dialog.open) return;
      if (event.key === ' ' && event.target instanceof Element && event.target.closest('button,a,summary')) return;
      const keys = { ArrowRight: actions.next, ' ': actions.next, PageDown: actions.next,
        ArrowLeft: actions.prev, PageUp: actions.prev, Home: () => go(0), End: () => go(slides.length - 1),
        f: fullscreen, F: fullscreen, o: overview, O: overview, s: openPresenter, S: openPresenter,
        n: notes, N: notes, '?': help };
      if (keys[event.key]) { event.preventDefault(); keys[event.key](); }
    });
    document.addEventListener('click', event => {
      // Ignore synthetic keyboard clicks and touch clicks following swipe navigation.
      if (event.button !== 0 || event.detail === 0 || (event.pointerType && event.pointerType !== 'mouse') ||
          event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || dialog.open || event.defaultPrevented) return;
      if (!(event.target instanceof Element) ||
          event.target.closest('a,button,input,textarea,select,summary,[contenteditable],[role="button"],[role="link"],dialog,.deck-controls')) return;
      if (window.getSelection()?.toString()) return;
      go(index + (event.clientX < window.innerWidth / 2 ? -1 : 1));
    });
    window.addEventListener('message', event => {
      if (!presenter || event.source !== presenter || !isMessage(event.data)) return;
      if (event.data.type === 'ready') syncPresenter();
      if (event.data.type === 'navigate' && validIndex(event.data.index)) go(event.data.index);
    });
    const readHash = () => {
      const match = /^#\/(\d+)$/.exec(location.hash);
      const requested = match ? Number(match[1]) - 1 : 0;
      go(Number.isSafeInteger(requested) ? requested : 0, false);
    };
    window.addEventListener('hashchange', readHash);
    let gesture = null;
    const deck = document.querySelector('.deck');
    deck.addEventListener('touchstart', event => {
      if (event.touches.length !== 1 || event.target.closest('a,button,input,textarea,select')) { gesture = null; return; }
      const point = event.touches[0];
      gesture = { x: point.clientX, y: point.clientY, id: point.identifier, at: Date.now() };
    }, { passive: true });
    deck.addEventListener('touchend', event => {
      if (!gesture || dialog.open) return;
      const point = Array.from(event.changedTouches).find(touch => touch.identifier === gesture.id);
      if (point) {
        const dx = point.clientX - gesture.x;
        const dy = point.clientY - gesture.y;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - gesture.at < 700) go(index + (dx < 0 ? 1 : -1));
      }
      gesture = null;
    }, { passive: true });
    deck.addEventListener('touchcancel', () => { gesture = null; }, { passive: true });
    readHash();
  }

  function initPresenter() {
    const requestedIndex = Number(params.get('slide')) - 1;
    let index = validIndex(requestedIndex) ? requestedIndex : 0;
    let startedAt = Date.now();
    const opener = window.opener;
    const css = create('style');
    css.textContent = `
      html[data-mode="presenter"] { --p-bg:#eeece6; --p-surface:#faf8f2; --p-ink:#272922; --p-muted:#66695f; --p-accent:#ba4027; --p-line:#cecfc4; }
      html[data-mode="presenter"],html[data-mode="presenter"] body { display:block;width:100%;height:100%;overflow:auto;background:var(--p-bg);color:var(--p-ink);font:16px/1.6 var(--font); }
      .presenter-shell { box-sizing:border-box;padding:24px;max-width:1800px;margin:auto;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:20px; }
      .presenter-head { grid-column:1/-1;display:flex;justify-content:space-between;gap:16px;align-items:center; }
      .presenter-head h1 { font-size:20px;margin:0;letter-spacing:0; }
      .presenter-head p { font-size:13px;color:var(--p-muted);margin:0; }
      .presenter-panel { padding:18px;background:var(--p-surface);border:1px solid var(--p-line);min-width:0; }
      .presenter-panel h2 { font-size:14px;font-weight:600;margin:0 0 12px;color:var(--p-muted);letter-spacing:.08em; }
      .presenter-current { grid-column:1;grid-row:2; }
      .presenter-next { grid-column:2;grid-row:2; }
      .presenter-notes { grid-column:2;grid-row:3; }
      .presenter-timer { grid-column:1;grid-row:3; }
      .presenter-preview { aspect-ratio:16/9;position:relative;overflow:hidden;background:var(--p-bg); }
      .presenter-preview iframe { width:1280px;height:720px;position:absolute;left:0;top:0;border:0;transform-origin:top left;pointer-events:none; }
      .presenter-end { position:absolute;inset:0;display:grid;place-items:center;font-size:24px;color:var(--p-muted); }
      .presenter-end[hidden],.presenter-preview iframe[hidden] { display:none; }
      .presenter-script { font-size:22px;line-height:1.85;max-height:300px;overflow:auto; }
      .presenter-script p { margin:0 0 1em; }
      .presenter-script strong { color:var(--p-accent); }
      .presenter-script a { color:var(--p-accent); }
      .presenter-clock { font-size:64px;font-variant-numeric:tabular-nums;line-height:1.2; }
      .presenter-count { font-size:18px;margin:10px 0 22px; }
      .presenter-buttons { display:flex;gap:10px;flex-wrap:wrap; }
      .presenter-buttons button { font:inherit;border:1px solid var(--p-line);background:var(--p-surface);color:var(--p-ink);padding:8px 16px;cursor:pointer; }
      .presenter-buttons button:disabled { opacity:.45;cursor:default; }
      .presenter-buttons button:focus-visible { outline:3px solid var(--p-accent);outline-offset:3px; }
      .presenter-status { grid-column:1/-1;font-size:14px;color:var(--p-muted);margin:0; }
      @media(max-width:800px) { .presenter-shell { grid-template-columns:1fr;padding:14px; } .presenter-shell>* { grid-column:1;grid-row:auto; } .presenter-head { align-items:flex-start;flex-direction:column; } }
    `;
    document.head.append(css);
    const shell = create('main', 'presenter-shell');
    const header = create('header', 'presenter-head');
    header.append(create('h1', '', '演讲者视图'), create('p', '', '← → 翻页　R 重置计时　Esc 关闭窗口'));
    const panel = (heading, className) => {
      const element = create('section', `presenter-panel ${className}`);
      element.append(create('h2', '', heading));
      return element;
    };
    const currentPanel = panel('当前页', 'presenter-current');
    const nextPanel = panel('下一页', 'presenter-next');
    const notesPanel = panel('讲稿', 'presenter-notes');
    const timerPanel = panel('演讲计时', 'presenter-timer');
    const notes = create('div', 'presenter-script');
    const clock = create('div', 'presenter-clock', '00:00');
    const count = create('p', 'presenter-count');
    const status = create('p', 'presenter-status');
    status.setAttribute('role', 'status');
    const controls = create('div', 'presenter-buttons');
    const prev = button('上一页', () => navigate(index - 1));
    const next = button('下一页', () => navigate(index + 1));
    const reset = button('重新计时', () => { startedAt = Date.now(); clock.textContent = '00:00'; });
    controls.append(prev, next, reset);
    timerPanel.append(clock, count, controls);
    notesPanel.append(notes);
    const previews = [currentPanel, nextPanel].map((parent, position) => {
      const box = create('div', 'presenter-preview');
      const frame = create('iframe');
      frame.title = position === 0 ? '当前演示页预览' : '下一演示页预览';
      frame.tabIndex = -1;
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('preview', String(Math.min(index + position, slides.length - 1) + 1));
      url.hash = '';
      frame.src = url.href;
      const end = create('div', 'presenter-end', '分享结束');
      end.hidden = true;
      box.append(frame, end);
      parent.append(box);
      return { frame, box, end, ready: false };
    });
    shell.append(header, currentPanel, nextPanel, timerPanel, notesPanel, status);
    document.body.replaceChildren(shell);
    document.title = `演讲者视图 · ${document.title}`;

    function update(nextIndex) {
      index = nextIndex;
      count.textContent = `${index + 1} / ${slides.length}　${titleAt(index)}`;
      prev.disabled = index === 0;
      next.disabled = index === slides.length - 1;
      fillNotes(notes, index);
      previews.forEach((preview, position) => {
        const atEnd = index + position >= slides.length;
        preview.frame.hidden = atEnd;
        preview.end.hidden = !atEnd;
        if (preview.ready && !atEnd) send(preview.frame.contentWindow, 'preview-goto', index + position);
      });
    }

    function connected() { return opener && !opener.closed; }
    function navigate(nextIndex) {
      const bounded = Math.max(0, Math.min(slides.length - 1, nextIndex));
      update(bounded);
      if (connected()) send(opener, 'navigate', bounded);
      else status.textContent = '观众窗口已关闭或未连接。当前窗口仍可独立查看页面和讲稿。';
    }

    function scalePreviews() {
      previews.forEach(({ frame, box }) => { frame.style.transform = `scale(${box.clientWidth / 1280})`; });
    }
    window.addEventListener('resize', scalePreviews);
    const observer = new ResizeObserver(scalePreviews);
    previews.forEach(({ box }) => observer.observe(box));
    window.addEventListener('message', event => {
      if (!isMessage(event.data)) return;
      if (event.source === opener && event.data.type === 'state' && validIndex(event.data.index)) update(event.data.index);
      const preview = previews.find(item => item.frame.contentWindow === event.source);
      if (preview && event.data.type === 'preview-ready') {
        preview.ready = true;
        update(index);
        scalePreviews();
      }
    });
    document.addEventListener('keydown', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || editable(event.target)) return;
      if (event.key === ' ' && event.target instanceof Element && event.target.closest('button,a')) return;
      const keys = { ArrowRight: () => navigate(index + 1), PageDown: () => navigate(index + 1),
        ' ': () => navigate(index + 1), ArrowLeft: () => navigate(index - 1), PageUp: () => navigate(index - 1),
        Home: () => navigate(0), End: () => navigate(slides.length - 1), r: () => reset.click(), R: () => reset.click(),
        Escape: () => window.close() };
      if (keys[event.key]) { event.preventDefault(); keys[event.key](); }
    });
    const timer = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
      if (!connected()) status.textContent = '观众窗口已关闭或未连接。当前窗口仍可独立查看页面和讲稿。';
    }, 1000);
    window.addEventListener('pagehide', () => { window.clearInterval(timer); observer.disconnect(); });
    update(index);
    scalePreviews();
    if (connected()) {
      status.textContent = '已连接观众窗口。将原窗口放到投影屏幕，本窗口留在自己的屏幕。';
      send(opener, 'ready', index);
    } else {
      status.textContent = '当前为独立预览。请在观众窗口按 S 打开，以同步翻页。';
    }
  }
})();
