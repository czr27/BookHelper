/* =========================================================
   BookHelper · 前端核心引擎
   ========================================================= */

const SVG_NS = 'http://www.w3.org/2000/svg';

const REL_STYLE = {
  family: { color: 'var(--rel-family)', dash: '', label: '家族' },
  marriage: { color: 'var(--rel-marriage)', dash: '', label: '婚姻' },
  love: { color: 'var(--rel-love)', dash: '5 4', label: '情感' },
  friend: { color: 'var(--rel-friend)', dash: '', label: '挚友' },
  rival: { color: 'var(--rel-rival)', dash: '3 3', label: '对立' },
  servant: { color: 'var(--rel-servant)', dash: '2 3', label: '主仆' },
  ally: { color: 'var(--rel-ally)', dash: '', label: '盟友' },
};

const LOCATION_TYPE_META = {
  estate: { color: '#a04532', label: '庄园/宅邸' },
  city: { color: '#365c7d', label: '城镇/都会' },
  landmark: { color: '#b27b2b', label: '地标/街道' },
  region: { color: '#4f7356', label: '区域/周边' },
};

const state = {
  route: 'shelf', // 'shelf' | 'book' | 'admin'
  books: [],
  sortMode: 'custom', // 'custom' | 'lastVisited' | 'addedAt'
  bookOrder: [],
  activeBook: null,
  bookTab: 'graph', // 'graph' | 'map' | 'roster'
  spoilerGuard: true,
  theme: localStorage.getItem('bh-theme') || 'light',
  selectedFaction: 'all',
  graphSearch: '',
  selectedEntity: null, // { type: 'character' | 'location', id }
  drawerEditMode: false,
  adminTab: 'books',
  adminEditingId: null,
  graphTransform: { x: 0, y: 0, scale: 1 },
  mapTransform: { x: 0, y: 0, scale: 1 },
};

const $ = (id) => document.getElementById(id);

/* ---------- 工具函数 ---------- */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = msg;
  $('toastStack').appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2800);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/* ---------- 主题与防剧透 ---------- */
function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('bh-theme', theme);
  $('themeIconSun').hidden = theme !== 'dark';
  $('themeIconMoon').hidden = theme === 'dark';
}

function updateSpoilerGuardUI() {
  const btn = $('spoilerGuardBtn');
  btn.classList.toggle('active', state.spoilerGuard);
  $('spoilerGuardLabel').textContent = state.spoilerGuard ? '防剧透：开' : '防剧透：关';
}

/* ---------- 路由与视图切换 ---------- */
function switchRoute(route) {
  state.route = route;
  $('viewShelf').hidden = route !== 'shelf';
  $('viewBook').hidden = route !== 'book';
  $('viewAdmin').hidden = route !== 'admin';
  $('bookViewTabs').hidden = route !== 'book';

  $('navShelf').classList.toggle('active', route === 'shelf');
  $('navAdmin').classList.toggle('active', route === 'admin');

  if (route === 'shelf') {
    $('topbarTitle').textContent = '书架索引';
    $('topbarMeta').textContent = `共 ${state.books.length} 本藏书`;
    renderSidebarBooks();
    renderShelf();
  } else if (route === 'admin') {
    $('topbarTitle').textContent = '书库管理';
    $('topbarMeta').textContent = '管理本地藏书 · 生成外部 AI 提示词与一键导入';
    renderSidebarBooks();
    renderAdminBooks();
    updateGeneratedPrompt();
  }
  hideHoverCard();
}

function switchBookTab(tab) {
  if (tab === 'map' && !(state.activeBook?.map?.locations?.length)) {
    tab = 'graph';
  }
  state.bookTab = tab;
  document.querySelectorAll('#bookViewTabs .tab-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  $('subviewGraph').hidden = tab !== 'graph';
  $('subviewMap').hidden = tab !== 'map';
  $('subviewRoster').hidden = tab !== 'roster';
  hideHoverCard();

  if (tab === 'graph') renderGraph();
  if (tab === 'map') renderMap();
  if (tab === 'roster') renderRoster();
}

/* ---------- 数据加载与排序 ---------- */
function getSortedBooks() {
  const list = [...state.books];
  if (state.sortMode === 'lastVisited') {
    return list.sort((a, b) => {
      const ta = a.lastVisitedAt ? Date.parse(a.lastVisitedAt) : 0;
      const tb = b.lastVisitedAt ? Date.parse(b.lastVisitedAt) : 0;
      if (tb !== ta) return tb - ta;
      return (Date.parse(b.addedAt || 0) || 0) - (Date.parse(a.addedAt || 0) || 0);
    });
  }
  if (state.sortMode === 'addedAt') {
    return list.sort((a, b) => {
      const ta = a.addedAt ? Date.parse(a.addedAt) : 0;
      const tb = b.addedAt ? Date.parse(b.addedAt) : 0;
      if (tb !== ta) return tb - ta;
      return a.title.localeCompare(b.title, 'zh-CN');
    });
  }
  // custom order
  const orderMap = new Map(state.bookOrder.map((id, idx) => [id, idx]));
  return list.sort((a, b) => {
    const ia = orderMap.has(a.id) ? orderMap.get(a.id) : 999999;
    const ib = orderMap.has(b.id) ? orderMap.get(b.id) : 999999;
    if (ia !== ib) return ia - ib;
    return (Date.parse(a.addedAt || 0) || 0) - (Date.parse(b.addedAt || 0) || 0);
  });
}

function updateSortUI() {
  document.querySelectorAll('#shelfSortPills .sort-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sort === state.sortMode);
  });
  const sel = $('sidebarSortSelect');
  if (sel) sel.value = state.sortMode;
}

async function setSortMode(mode) {
  if (!['custom', 'lastVisited', 'addedAt'].includes(mode)) return;
  state.sortMode = mode;
  updateSortUI();
  renderSidebarBooks();
  if (state.route === 'shelf') renderShelf();
  try {
    await api('/api/books/order', {
      method: 'PUT',
      body: JSON.stringify({ sortMode: mode, order: state.bookOrder }),
    });
  } catch (err) {
    console.warn('Save sortMode failed:', err.message);
  }
}

async function reorderBooks(draggedId, targetId) {
  if (!draggedId || !targetId || draggedId === targetId) return;
  const currentSortedIds = getSortedBooks().map((b) => b.id);
  const fromIdx = currentSortedIds.indexOf(draggedId);
  const toIdx = currentSortedIds.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return;

  currentSortedIds.splice(fromIdx, 1);
  currentSortedIds.splice(toIdx, 0, draggedId);

  state.bookOrder = currentSortedIds;
  const switchedToCustom = state.sortMode !== 'custom';
  state.sortMode = 'custom';
  updateSortUI();
  renderSidebarBooks();
  if (state.route === 'shelf') renderShelf();

  try {
    await api('/api/books/order', {
      method: 'PUT',
      body: JSON.stringify({ order: state.bookOrder, sortMode: 'custom' }),
    });
    showToast(switchedToCustom ? '已切换为自定义排序并保存顺序' : '已保存自定义书架顺序');
  } catch (err) {
    showToast(`保存排序失败：${err.message}`, true);
  }
}

function bindBookDragDrop(container, selector) {
  let draggedId = null;
  container.querySelectorAll(selector).forEach((el) => {
    el.setAttribute('draggable', 'true');
    el.addEventListener('dragstart', (e) => {
      draggedId = el.dataset.bookId;
      el.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedId);
    });
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (el.dataset.bookId !== draggedId) {
        el.classList.add('drag-over');
      }
    });
    el.addEventListener('dragleave', () => {
      el.classList.remove('drag-over');
    });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      const sourceId = draggedId || e.dataTransfer.getData('text/plain');
      reorderBooks(sourceId, el.dataset.bookId);
    });
    el.addEventListener('dragend', () => {
      draggedId = null;
      container.querySelectorAll(selector).forEach((node) => {
        node.classList.remove('dragging', 'drag-over');
      });
    });
  });
}

async function loadBooks() {
  try {
    const data = await api('/api/books');
    state.books = data.books || [];
    if (data.sortMode) state.sortMode = data.sortMode;
    if (Array.isArray(data.order)) state.bookOrder = data.order;
    updateSortUI();
    $('sidebarBookCount').textContent = String(state.books.length);
    renderSidebarBooks();
    if (state.route === 'shelf') {
      $('topbarMeta').textContent = `共 ${state.books.length} 本藏书`;
      renderShelf();
    }
    if (state.route === 'admin') {
      renderAdminBooks();
    }
  } catch (err) {
    showToast(`加载书单失败：${err.message}`, true);
  }
}

async function openBook(bookId, initialTab = 'graph') {
  try {
    const book = await api(`/api/books/${encodeURIComponent(bookId)}`);
    // 异步记录最后访问时间并更新本地状态
    api(`/api/books/${encodeURIComponent(bookId)}/visit`, { method: 'POST' })
      .then((res) => {
        const entry = state.books.find((b) => b.id === bookId);
        if (entry && res?.lastVisitedAt) {
          entry.lastVisitedAt = res.lastVisitedAt;
          if (state.sortMode === 'lastVisited') renderSidebarBooks();
        }
      })
      .catch(() => {});

    state.activeBook = book;
    state.selectedFaction = 'all';
    state.graphSearch = '';
    $('graphSearchInput').value = '';
    $('rosterSearchInput').value = '';
    closeDrawer();

    // 同步书本主题强调色（仅浅色模式或做柔和适配）
    document.documentElement.style.setProperty('--book-accent', book.themeColor || '#8b3a2b');

    $('topbarTitle').textContent = `《${book.title}》`;
    const metaParts = [book.author, book.translator ? `${book.translator}译本` : '', book.era].filter(Boolean);
    $('topbarMeta').textContent = metaParts.join(' · ');

    const hasMap = Boolean(book.map && Array.isArray(book.map.locations) && book.map.locations.length > 0);
    $('tabMapBtn').hidden = !hasMap;

    state.graphTransform = { x: 0, y: 0, scale: 1 };
    state.mapTransform = { x: 0, y: 0, scale: 1 };

    switchRoute('book');
    renderSidebarBooks();
    renderFactionFilters();
    switchBookTab(initialTab === 'map' && !hasMap ? 'graph' : initialTab);
  } catch (err) {
    showToast(`打开书籍失败：${err.message}`, true);
  }
}

/* ---------- 侧边栏与书架渲染 ---------- */
function renderSidebarBooks() {
  const container = $('sidebarBookList');
  const sorted = getSortedBooks();
  if (!sorted.length) {
    container.innerHTML = '<div class="muted-text small-text" style="padding:10px 8px;">暂无藏书，去「系统配置与 AI」添加一本吧。</div>';
    return;
  }
  container.innerHTML = sorted
    .map((b) => {
      const active = state.route === 'book' && state.activeBook?.id === b.id;
      return `
        <button class="sidebar-book-item${active ? ' active' : ''}" data-book-id="${escapeHtml(b.id)}">
          ${renderBookCoverHtml(b, true)}
          <div class="sidebar-book-info">
            <div class="sidebar-book-title">${escapeHtml(b.title)}</div>
            <div class="sidebar-book-sub">${escapeHtml(b.translator ? `${b.translator}译` : b.author || '未标注作者')}</div>
          </div>
          <span class="drag-grip" title="拖拽调整顺序">⋮⋮</span>
        </button>`;
    })
    .join('');

  container.querySelectorAll('.sidebar-book-item').forEach((btn) => {
    btn.addEventListener('click', () => openBook(btn.dataset.bookId));
  });
  bindBookDragDrop(container, '.sidebar-book-item');
}

function renderTextCoverHtml(book, isMini = false) {
  const bg = escapeHtml(book.themeColor || '#8B3A2B');
  const titleText = isMini ? (book.title || '书').slice(0, 1) : book.title || '未命名';
  return `<div class="book-cover-text" style="background:${bg}">
    <div class="book-cover-text-title">${escapeHtml(titleText)}</div>
    ${isMini ? '' : `<div class="book-cover-text-author">${escapeHtml(book.author || '')}</div>`}
  </div>`;
}

function renderBookCoverHtml(book, isMini = false) {
  const cls = isMini ? 'book-cover-wrap mini' : 'book-cover-wrap';
  const cover = book.cover;
  const fallback = renderTextCoverHtml(book, isMini);
  if (!cover) return `<div class="${cls}">${fallback}</div>`;

  // 直接传 base64 字符串或 { type: 'image', data: 'data:image/...' }
  const imgSrc = typeof cover === 'string' && cover.startsWith('data:image/') ? cover : cover.type === 'image' ? cover.data || cover.src : '';
  if (imgSrc) {
    return `<div class="${cls}">
      <img class="book-cover-img" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(book.title)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
      <div style="display:none;width:100%;height:100%;">${fallback}</div>
    </div>`;
  }

  // 像素风封面：{ type: 'pixel', bg, palette, grid }
  if (cover.type === 'pixel' && Array.isArray(cover.grid) && cover.grid.length > 0 && cover.palette) {
    const rows = cover.grid.length;
    const cols = Math.max(...cover.grid.map((r) => String(r).length), 1);
    const bg = cover.bg || book.themeColor || '#2A221C';
    let rects = `<rect width="${cols}" height="${rows}" fill="${escapeHtml(bg)}"/>`;
    for (let y = 0; y < rows; y++) {
      const row = String(cover.grid[y]);
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        const color = cover.palette[ch];
        if (!color || color === 'transparent' || color === 'none') continue;
        rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${escapeHtml(color)}"/>`;
      }
    }
    return `<div class="${cls}">
      <svg class="book-cover-svg" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges">${rects}</svg>
    </div>`;
  }

  // 矢量风封面：{ type: 'vector', viewBox, bg, svg }
  if (cover.type === 'vector' && cover.svg) {
    const vb = escapeHtml(cover.viewBox || '0 0 120 160');
    const bg = cover.bg ? `<rect width="100%" height="100%" fill="${escapeHtml(cover.bg)}"/>` : '';
    return `<div class="${cls}">
      <svg class="book-cover-svg" viewBox="${vb}" preserveAspectRatio="xMidYMid slice">${bg}${cover.svg}</svg>
    </div>`;
  }

  return `<div class="${cls}">${fallback}</div>`;
}

function getShelfTitleFontSize(title, hasTranslator) {
  const len = Array.from(String(title || '')).length + (hasTranslator ? 2 : 0);
  if (len <= 7) return 18;
  if (len <= 9) return 16;
  if (len <= 11) return 15;
  return 14;
}

function renderShelf() {
  const q = ($('shelfSearchInput').value || '').trim().toLowerCase();
  const list = getSortedBooks().filter((b) => {
    if (!q) return true;
    return [b.title, b.originalTitle, b.author, b.translator, b.summary]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const grid = $('shelfGrid');
  if (!list.length) {
    grid.innerHTML = `<div class="muted-text" style="grid-column:1/-1;padding:30px 0;">未找到匹配的书籍。</div>`;
    return;
  }

  grid.innerHTML = list
    .map(
      (b) => `
      <article class="book-card" data-book-id="${escapeHtml(b.id)}">
        ${renderBookCoverHtml(b)}
        <div class="book-card-content">
          <div class="book-card-top">
            <h3 class="book-card-title" style="font-size:${getShelfTitleFontSize(b.title, Boolean(b.translator))}px;">《${escapeHtml(b.title)}》</h3>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              ${b.translator ? `<span class="book-card-translator">${escapeHtml(b.translator)}译本</span>` : ''}
              <span class="drag-grip" title="按住拖拽调整书籍顺序">⋮⋮</span>
            </div>
          </div>
          <div class="book-card-author">${escapeHtml(b.author || '')}${b.originalTitle ? ` · ${escapeHtml(b.originalTitle)}` : ''}</div>
          <p class="book-card-summary">${escapeHtml(b.summary || '点击进入查看人物关系图与场景总览。')}</p>
          <div class="book-card-stats">
            <span class="stat-chip">👤 ${b.characterCount} 位人物</span>
            <span class="stat-chip">🔗 ${b.relationCount} 条关系</span>
            ${b.hasMap ? `<span class="stat-chip">🗺️ ${b.locationCount} 处场景</span>` : ''}
          </div>
        </div>
      </article>`
    )
    .join('');

  grid.querySelectorAll('.book-card').forEach((card) => {
    card.addEventListener('click', () => openBook(card.dataset.bookId));
  });
  bindBookDragDrop(grid, '.book-card');
}

/* ---------- 悬浮记忆卡 ---------- */
function showHoverCard(html, evt) {
  const card = $('hoverCard');
  card.innerHTML = html;
  card.hidden = false;
  positionHoverCard(evt);
}

function positionHoverCard(evt) {
  const card = $('hoverCard');
  if (card.hidden) return;
  const pad = 16;
  const rect = card.getBoundingClientRect();
  let x = evt.clientX + 18;
  let y = evt.clientY + 14;
  if (x + rect.width + pad > window.innerWidth) {
    x = evt.clientX - rect.width - 18;
  }
  if (y + rect.height + pad > window.innerHeight) {
    y = window.innerHeight - rect.height - pad;
  }
  card.style.left = `${Math.max(pad, x)}px`;
  card.style.top = `${Math.max(pad, y)}px`;
}

function hideHoverCard() {
  $('hoverCard').hidden = true;
}

function buildCharacterHoverHtml(char) {
  const book = state.activeBook;
  const rels = (book.relations || [])
    .filter((r) => (!state.spoilerGuard || !r.spoiler) && (r.from === char.id || r.to === char.id))
    .slice(0, 4)
    .map((r) => {
      const otherId = r.from === char.id ? r.to : r.from;
      const other = (book.characters || []).find((c) => c.id === otherId);
      return other ? `<span class="mini-rel-chip">${escapeHtml(r.label)} · ${escapeHtml(other.shortName || other.name)}</span>` : '';
    })
    .filter(Boolean)
    .join('');

  return `
    <div class="hover-card-head">
      <div class="hover-card-name">${escapeHtml(char.name)}</div>
      ${char.originalName ? `<div class="hover-card-orig">${escapeHtml(char.originalName)}</div>` : ''}
    </div>
    <div class="hover-card-role">${escapeHtml(char.role || '主要人物')}</div>
    <div class="hover-card-hook">${escapeHtml(char.memoryHook || char.bio || '')}</div>
    ${char.notes ? `<div class="hover-card-note">📝 笔记：${escapeHtml(char.notes.slice(0, 60))}${char.notes.length > 60 ? '…' : ''}</div>` : ''}
    ${rels ? `<div class="hover-card-rels">${rels}</div>` : ''}
    <div class="hover-card-foot">点击人物查看详情、修改注释或记录笔记</div>
  `;
}

function buildLocationHoverHtml(loc) {
  const book = state.activeBook;
  const typeMeta = LOCATION_TYPE_META[loc.type] || LOCATION_TYPE_META.landmark;
  const chars = (loc.characters || [])
    .slice(0, 5)
    .map((cid) => {
      const c = (book.characters || []).find((item) => item.id === cid);
      return c ? `<span class="mini-rel-chip">${escapeHtml(c.shortName || c.name)}</span>` : '';
    })
    .filter(Boolean)
    .join('');

  return `
    <div class="hover-card-head">
      <div class="hover-card-name">${escapeHtml(loc.name)}</div>
      ${loc.originalName ? `<div class="hover-card-orig">${escapeHtml(loc.originalName)}</div>` : ''}
    </div>
    <div class="hover-card-role">${escapeHtml(typeMeta.label)}</div>
    <div class="hover-card-hook">${escapeHtml(loc.memoryHook || loc.description || '')}</div>
    ${loc.notes ? `<div class="hover-card-note">📝 笔记：${escapeHtml(loc.notes.slice(0, 60))}${loc.notes.length > 60 ? '…' : ''}</div>` : ''}
    ${chars ? `<div class="hover-card-rels">${chars}</div>` : ''}
    <div class="hover-card-foot">点击地点查看详情、修改注释或记录笔记</div>
  `;
}

/* ---------- 右侧详情抽屉（查看 + 原地编辑名称/注释/笔记） ---------- */
function openCharacterDrawer(charId, editMode = false) {
  const book = state.activeBook;
  const char = (book?.characters || []).find((c) => c.id === charId);
  if (!char) return;
  state.selectedEntity = { type: 'character', id: charId };
  state.drawerEditMode = editMode;

  const faction = (book.factions || []).find((f) => f.id === char.faction);
  $('drawerTypeBadge').textContent = faction ? faction.name : '人物档案';
  $('drawerEditBtn').textContent = editMode ? '← 返回查看' : '✎ 编辑 / 笔记';

  if (editMode) {
    renderCharacterEditForm(char);
  } else {
    const rels = (book.relations || []).filter(
      (r) => (!state.spoilerGuard || !r.spoiler) && (r.from === char.id || r.to === char.id)
    );
    const locs = (book.map?.locations || []).filter(
      (l) => (char.locations || []).includes(l.id) || (l.characters || []).includes(char.id)
    );

    $('drawerBody').innerHTML = `
      <div>
        <div class="drawer-name">${escapeHtml(char.name)}</div>
        ${char.originalName ? `<div class="drawer-orig">${escapeHtml(char.originalName)}</div>` : ''}
        ${char.aliases?.length ? `<div class="drawer-aliases">别称 / 旧译：${escapeHtml(char.aliases.join('、'))}</div>` : ''}
        <div style="margin-top:8px;"><span class="hover-card-role">${escapeHtml(char.role || '')}</span></div>
      </div>

      ${char.memoryHook ? `<div class="drawer-hook-box"><strong>记忆点：</strong>${escapeHtml(char.memoryHook)}</div>` : ''}

      <div>
        <div class="drawer-section-title">人物注释与速写（无剧透）</div>
        <div class="drawer-bio">${escapeHtml(char.bio || '暂无简介')}</div>
      </div>

      <div class="drawer-notes-box">
        <div class="drawer-section-title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>📝 我的阅读笔记</span>
          <button class="btn btn-secondary btn-xs" id="quickEditNoteBtn">${char.notes ? '编辑笔记' : '+ 添加笔记'}</button>
        </div>
        ${
          char.notes
            ? `<div class="drawer-notes-text">${escapeHtml(char.notes)}</div>`
            : `<div class="muted-text small-text">暂无个人笔记，可随时记录读到某章时的想法或区分要点。</div>`
        }
      </div>

      ${
        rels.length
          ? `<div>
              <div class="drawer-section-title">关联人物（点击跳转）</div>
              <div class="link-chip-list">
                ${rels
                  .map((r) => {
                    const otherId = r.from === char.id ? r.to : r.from;
                    const other = (book.characters || []).find((c) => c.id === otherId);
                    if (!other) return '';
                    return `<button class="link-chip" data-jump-char="${escapeHtml(other.id)}">
                      <span>${escapeHtml(other.shortName || other.name)}</span>
                      <span class="chip-sub">${escapeHtml(r.label)}</span>
                    </button>`;
                  })
                  .join('')}
              </div>
            </div>`
          : ''
      }

      ${
        locs.length
          ? `<div>
              <div class="drawer-section-title">关联场景（点击在地图查看）</div>
              <div class="link-chip-list">
                ${locs
                  .map(
                    (l) => `<button class="link-chip" data-jump-loc="${escapeHtml(l.id)}">
                      <span>📍 ${escapeHtml(l.name)}</span>
                    </button>`
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      ${
        char.spoiler
          ? `<div class="spoiler-box">
              <div class="drawer-section-title">剧透折叠区（转折与结局）</div>
              ${
                state.spoilerGuard
                  ? `<button class="spoiler-reveal-btn" id="revealSpoilerBtn">点击展开剧透内容</button>
                     <div class="spoiler-content" id="spoilerContent" hidden>${escapeHtml(char.spoiler)}</div>`
                  : `<div class="spoiler-content">${escapeHtml(char.spoiler)}</div>`
              }
            </div>`
          : ''
      }
    `;
    bindDrawerEvents();
  }

  $('detailDrawer').classList.add('open');
  $('detailDrawer').setAttribute('aria-hidden', 'false');
  highlightGraphSelection();
}

function renderCharacterEditForm(char) {
  $('drawerBody').innerHTML = `
    <form class="drawer-edit-form" id="drawerEditForm">
      <label class="field">
        <span>人物全名</span>
        <input type="text" id="editName" value="${escapeHtml(char.name || '')}" required />
      </label>
      <div class="form-grid-2">
        <label class="field">
          <span>图上简称</span>
          <input type="text" id="editShortName" value="${escapeHtml(char.shortName || '')}" placeholder="2-5字" />
        </label>
        <label class="field">
          <span>身份标签</span>
          <input type="text" id="editRole" value="${escapeHtml(char.role || '')}" />
        </label>
      </div>
      <label class="field">
        <span>一句话记忆点（悬浮卡片显示）</span>
        <textarea id="editHook" rows="2">${escapeHtml(char.memoryHook || '')}</textarea>
      </label>
      <label class="field">
        <span>人物注释 / 简介</span>
        <textarea id="editBio" rows="4">${escapeHtml(char.bio || '')}</textarea>
      </label>
      <label class="field">
        <span>📝 我的阅读笔记</span>
        <textarea id="editNotes" rows="4" placeholder="记下你自己的理解、读到的章节印象或出场情节...">${escapeHtml(char.notes || '')}</textarea>
      </label>
      <div class="btn-row" style="justify-content:flex-end;margin-top:4px;">
        <button type="button" class="btn btn-secondary btn-sm" id="cancelDrawerEditBtn">取消</button>
        <button type="submit" class="btn btn-primary btn-sm">保存修改</button>
      </div>
    </form>
  `;

  $('cancelDrawerEditBtn').addEventListener('click', () => openCharacterDrawer(char.id, false));
  $('drawerEditForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nextName = $('editName').value.trim();
    if (!nextName) return showToast('名称不能为空', true);
    char.name = nextName;
    char.shortName = $('editShortName').value.trim() || nextName;
    char.role = $('editRole').value.trim();
    char.memoryHook = $('editHook').value.trim();
    char.bio = $('editBio').value.trim();
    char.notes = $('editNotes').value.trim();

    await persistActiveBookEdits(`已保存「${char.shortName}」的修改与笔记`);
    openCharacterDrawer(char.id, false);
  });
}

function openLocationDrawer(locId, editMode = false) {
  const book = state.activeBook;
  const loc = (book?.map?.locations || []).find((l) => l.id === locId);
  if (!loc) return;
  state.selectedEntity = { type: 'location', id: locId };
  state.drawerEditMode = editMode;

  const typeMeta = LOCATION_TYPE_META[loc.type] || LOCATION_TYPE_META.landmark;
  $('drawerTypeBadge').textContent = `场景 · ${typeMeta.label}`;
  $('drawerEditBtn').textContent = editMode ? '← 返回查看' : '✎ 编辑 / 笔记';

  if (editMode) {
    renderLocationEditForm(loc);
  } else {
    const chars = (book.characters || []).filter(
      (c) => (loc.characters || []).includes(c.id) || (c.locations || []).includes(loc.id)
    );

    $('drawerBody').innerHTML = `
      <div>
        <div class="drawer-name">${escapeHtml(loc.name)}</div>
        ${loc.originalName ? `<div class="drawer-orig">${escapeHtml(loc.originalName)}</div>` : ''}
      </div>

      ${loc.memoryHook ? `<div class="drawer-hook-box"><strong>场景印象：</strong>${escapeHtml(loc.memoryHook)}</div>` : ''}

      <div>
        <div class="drawer-section-title">场景注释与介绍（无剧透）</div>
        <div class="drawer-bio">${escapeHtml(loc.description || '暂无介绍')}</div>
      </div>

      <div class="drawer-notes-box">
        <div class="drawer-section-title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>📝 我的阅读笔记</span>
          <button class="btn btn-secondary btn-xs" id="quickEditNoteBtn">${loc.notes ? '编辑笔记' : '+ 添加笔记'}</button>
        </div>
        ${
          loc.notes
            ? `<div class="drawer-notes-text">${escapeHtml(loc.notes)}</div>`
            : `<div class="muted-text small-text">暂无个人笔记，可随时记录此地发生的情节或阅读感想。</div>`
        }
      </div>

      ${
        chars.length
          ? `<div>
              <div class="drawer-section-title">相关人物（点击查看档案）</div>
              <div class="link-chip-list">
                ${chars
                  .map(
                    (c) => `<button class="link-chip" data-jump-char="${escapeHtml(c.id)}">
                      <span>👤 ${escapeHtml(c.shortName || c.name)}</span>
                      <span class="chip-sub">${escapeHtml(c.role?.split('·')[0]?.trim() || '')}</span>
                    </button>`
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      ${
        loc.spoiler
          ? `<div class="spoiler-box">
              <div class="drawer-section-title">剧透折叠区（此地关键剧情）</div>
              ${
                state.spoilerGuard
                  ? `<button class="spoiler-reveal-btn" id="revealSpoilerBtn">点击展开剧透内容</button>
                     <div class="spoiler-content" id="spoilerContent" hidden>${escapeHtml(loc.spoiler)}</div>`
                  : `<div class="spoiler-content">${escapeHtml(loc.spoiler)}</div>`
              }
            </div>`
          : ''
      }
    `;
    bindDrawerEvents();
  }

  $('detailDrawer').classList.add('open');
  $('detailDrawer').setAttribute('aria-hidden', 'false');
}

function renderLocationEditForm(loc) {
  $('drawerBody').innerHTML = `
    <form class="drawer-edit-form" id="drawerEditForm">
      <label class="field">
        <span>地点名称</span>
        <input type="text" id="editName" value="${escapeHtml(loc.name || '')}" required />
      </label>
      <label class="field">
        <span>外文原名 / 别称（选填）</span>
        <input type="text" id="editOrigName" value="${escapeHtml(loc.originalName || '')}" />
      </label>
      <label class="field">
        <span>一句话场景印象（悬浮卡片显示）</span>
        <textarea id="editHook" rows="2">${escapeHtml(loc.memoryHook || '')}</textarea>
      </label>
      <label class="field">
        <span>场景注释 / 介绍</span>
        <textarea id="editDesc" rows="4">${escapeHtml(loc.description || '')}</textarea>
      </label>
      <label class="field">
        <span>📝 我的阅读笔记</span>
        <textarea id="editNotes" rows="4" placeholder="记下你对这个地点的阅读笔记...">${escapeHtml(loc.notes || '')}</textarea>
      </label>
      <div class="btn-row" style="justify-content:flex-end;margin-top:4px;">
        <button type="button" class="btn btn-secondary btn-sm" id="cancelDrawerEditBtn">取消</button>
        <button type="submit" class="btn btn-primary btn-sm">保存修改</button>
      </div>
    </form>
  `;

  $('cancelDrawerEditBtn').addEventListener('click', () => openLocationDrawer(loc.id, false));
  $('drawerEditForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nextName = $('editName').value.trim();
    if (!nextName) return showToast('地点名称不能为空', true);
    loc.name = nextName;
    loc.originalName = $('editOrigName').value.trim();
    loc.memoryHook = $('editHook').value.trim();
    loc.description = $('editDesc').value.trim();
    loc.notes = $('editNotes').value.trim();

    await persistActiveBookEdits(`已保存「${loc.name}」的修改与笔记`);
    openLocationDrawer(loc.id, false);
  });
}

async function persistActiveBookEdits(successMsg) {
  const book = state.activeBook;
  if (!book) return;
  try {
    await api(`/api/books/${encodeURIComponent(book.id)}`, {
      method: 'PUT',
      body: JSON.stringify(book),
    });
    if (state.bookTab === 'graph') renderGraph();
    if (state.bookTab === 'map') renderMap();
    if (state.bookTab === 'roster') renderRoster();
    showToast(successMsg || '修改已保存到本地文件');
  } catch (err) {
    showToast(`保存失败：${err.message}`, true);
  }
}

function bindDrawerEvents() {
  const revealBtn = $('revealSpoilerBtn');
  if (revealBtn) {
    revealBtn.addEventListener('click', () => {
      $('spoilerContent').hidden = false;
      revealBtn.hidden = true;
    });
  }
  const quickNoteBtn = $('quickEditNoteBtn');
  if (quickNoteBtn) {
    quickNoteBtn.addEventListener('click', () => {
      if (!state.selectedEntity) return;
      if (state.selectedEntity.type === 'character') {
        openCharacterDrawer(state.selectedEntity.id, true);
      } else {
        openLocationDrawer(state.selectedEntity.id, true);
      }
      setTimeout(() => $('editNotes')?.focus(), 40);
    });
  }
  $('drawerBody').querySelectorAll('[data-jump-char]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.jumpChar;
      openCharacterDrawer(cid);
    });
  });
  $('drawerBody').querySelectorAll('[data-jump-loc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lid = btn.dataset.jumpLoc;
      if (state.bookTab !== 'map') switchBookTab('map');
      openLocationDrawer(lid);
    });
  });
}

function closeDrawer() {
  state.selectedEntity = null;
  state.drawerEditMode = false;
  $('detailDrawer').classList.remove('open');
  $('detailDrawer').setAttribute('aria-hidden', 'true');
  highlightGraphSelection();
}

/* ---------- 人物关系图引擎 ---------- */
function renderFactionFilters() {
  const book = state.activeBook;
  const wrap = $('factionFilterPills');
  const factions = book?.factions || [];
  wrap.innerHTML =
    `<button class="faction-pill${state.selectedFaction === 'all' ? ' active' : ''}" data-faction="all">全部阵营</button>` +
    factions
      .map(
        (f) => `<button class="faction-pill${state.selectedFaction === f.id ? ' active' : ''}" data-faction="${escapeHtml(f.id)}">
          <span class="swatch" style="background:${escapeHtml(f.color || '#8B3A2B')}"></span>
          ${escapeHtml(f.name)}
        </button>`
      )
      .join('');

  wrap.querySelectorAll('.faction-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedFaction = btn.dataset.faction;
      renderFactionFilters();
      applyGraphFilterHighlight();
    });
  });
}

/* ---------- 通用 2D 碰撞检测与自动错位 ---------- */
function resolveBoxCollisions(items, { padX = 12, padY = 10, bounds = null, iterations = 48 } = {}) {
  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.fixed && b.fixed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDx = (a.w + b.w) / 2 + padX;
        const minDy = (a.h + b.h) / 2 + padY;
        const overlapX = minDx - Math.abs(dx);
        const overlapY = minDy - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY * 1.15) {
            const sign = dx === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const shift = overlapX * 0.55;
            if (a.fixed) b.x += sign * overlapX;
            else if (b.fixed) a.x -= sign * overlapX;
            else {
              a.x -= sign * shift;
              b.x += sign * shift;
            }
          } else {
            const sign = dy === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dy);
            const shift = overlapY * 0.55;
            if (a.fixed) b.y += sign * overlapY;
            else if (b.fixed) a.y -= sign * overlapY;
            else {
              a.y -= sign * shift;
              b.y += sign * shift;
            }
          }
          if (bounds) {
            for (const item of [a, b]) {
              if (item.fixed) continue;
              item.x = Math.min(bounds.maxX - item.w / 2, Math.max(bounds.minX + item.w / 2, item.x));
              item.y = Math.min(bounds.maxY - item.h / 2, Math.max(bounds.minY + item.h / 2, item.y));
            }
          }
        }
      }
    }
    if (!moved) break;
  }
}

function getCharCardSize(char) {
  const isMajor = (char.importance || 2) >= 3;
  const labelLen = (char.shortName || char.name || '').length;
  const baseW = isMajor ? 132 : 114;
  const cardW = Math.max(baseW, labelLen * (isMajor ? 15.5 : 14) + 26);
  const cardH = isMajor ? 52 : 46;
  return { isMajor, cardW, cardH };
}

function computeGraphLayout(book) {
  const WORLD_W = 1280;
  const WORLD_H = 780;
  const chars = book.characters || [];
  const factions = book.factions || [];
  const positions = new Map();

  const hasAllPos = chars.length > 0 && chars.every((c) => c.pos && typeof c.pos.x === 'number' && typeof c.pos.y === 'number');

  if (hasAllPos) {
    for (const c of chars) {
      positions.set(c.id, {
        x: (c.pos.x / 100) * WORLD_W,
        y: (c.pos.y / 100) * WORLD_H,
      });
    }
  } else {
    // 自动按阵营分区网格排布（保障 AI 生成的新书也清爽不重叠）
    const groupIds = factions.map((f) => f.id);
    const ungrouped = chars.filter((c) => !groupIds.includes(c.faction));
    const activeGroups = factions
      .map((f) => ({ id: f.id, members: chars.filter((c) => c.faction === f.id) }))
      .filter((g) => g.members.length > 0);
    if (ungrouped.length) activeGroups.push({ id: '__other', members: ungrouped });

    const cols = activeGroups.length <= 2 ? activeGroups.length : activeGroups.length <= 4 ? 2 : 3;
    const rows = Math.ceil(activeGroups.length / Math.max(1, cols));
    const cellW = (WORLD_W - 80) / Math.max(1, cols);
    const cellH = (WORLD_H - 80) / Math.max(1, rows);

    activeGroups.forEach((g, gi) => {
      const col = gi % cols;
      const row = Math.floor(gi / cols);
      const startX = 40 + col * cellW;
      const startY = 40 + row * cellH;
      const innerCols = Math.ceil(Math.sqrt(g.members.length));
      const innerRows = Math.ceil(g.members.length / innerCols);
      const stepX = (cellW - 70) / Math.max(1, innerCols);
      const stepY = (cellH - 95) / Math.max(1, innerRows);

      g.members.forEach((m, mi) => {
        const ic = mi % innerCols;
        const ir = Math.floor(mi / innerCols);
        positions.set(m.id, {
          x: startX + 35 + stepX * (ic + 0.5),
          y: startY + 62 + stepY * (ir + 0.5),
        });
      });
    });
  }

  // 自动检测并错开重叠的人物节点卡片
  const nodeBoxes = chars.map((c) => {
    const p = positions.get(c.id) || { x: WORLD_W / 2, y: WORLD_H / 2 };
    const { cardW, cardH } = getCharCardSize(c);
    return { id: c.id, x: p.x, y: p.y, w: cardW, h: cardH, fixed: false };
  });
  resolveBoxCollisions(nodeBoxes, {
    padX: 16,
    padY: 14,
    bounds: { minX: 36, maxX: WORLD_W - 36, minY: 42, maxY: WORLD_H - 36 },
    iterations: 50,
  });
  for (const nb of nodeBoxes) {
    positions.set(nb.id, { x: nb.x, y: nb.y });
  }

  // 计算每个阵营的柔和背景区
  const zones = [];
  for (const f of factions) {
    const members = chars.filter((c) => c.faction === f.id);
    if (!members.length) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const m of members) {
      const p = positions.get(m.id);
      if (!p) continue;
      const { cardW, cardH } = getCharCardSize(m);
      minX = Math.min(minX, p.x - cardW / 2 - 8);
      maxX = Math.max(maxX, p.x + cardW / 2 + 8);
      minY = Math.min(minY, p.y - cardH / 2 - 18);
      maxY = Math.max(maxY, p.y + cardH / 2 + 12);
    }
    if (minX < Infinity) {
      zones.push({
        faction: f,
        x: minX - 16,
        y: minY - 22,
        w: maxX - minX + 32,
        h: maxY - minY + 34,
      });
    }
  }

  return { WORLD_W, WORLD_H, positions, zones };
}

function computeEdgeGeometry(p1, p2, rel, seenIndex) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;

  const padStart = 46;
  const padEnd = rel.bidirectional === false ? 52 : 46;
  const sx = p1.x + (dx / dist) * Math.min(padStart, dist * 0.35);
  const sy = p1.y + (dy / dist) * Math.min(padStart, dist * 0.35);
  const ex = p2.x - (dx / dist) * Math.min(padEnd, dist * 0.35);
  const ey = p2.y - (dy / dist) * Math.min(padEnd, dist * 0.35);

  const curveSign = seenIndex % 2 === 0 ? 1 : -1;
  const curveAmp = seenIndex === 0 ? Math.min(28, dist * 0.1) : 26 + seenIndex * 22;
  const cx = (sx + ex) / 2 + nx * curveAmp * curveSign;
  const cy = (sy + ey) / 2 + ny * curveAmp * curveSign;

  const mx = 0.25 * sx + 0.5 * cx + 0.25 * ex;
  const my = 0.25 * sy + 0.5 * cy + 0.25 * ey;
  const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  return { d, mx, my };
}

function renderGraph() {
  const book = state.activeBook;
  if (!book) return;
  const svg = $('graphSvg');
  svg.innerHTML = '';

  const { WORLD_W, WORLD_H, positions, zones } = computeGraphLayout(book);
  const chars = book.characters || [];
  const factionsMap = new Map((book.factions || []).map((f) => [f.id, f]));
  const visibleRelations = (book.relations || []).filter((r) => !state.spoilerGuard || !r.spoiler);

  // 定义箭头 marker
  const defs = svgEl('defs');
  for (const [type, style] of Object.entries(REL_STYLE)) {
    const marker = svgEl('marker', {
      id: `arrow-${type}`,
      viewBox: '0 0 10 10',
      refX: '9',
      refY: '5',
      markerWidth: '6',
      markerHeight: '6',
      orient: 'auto-start-reverse',
    });
    const path = svgEl('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: style.color });
    marker.appendChild(path);
    defs.appendChild(marker);
  }
  svg.appendChild(defs);

  // 根变换组（支持缩放拖拽）
  const rootG = svgEl('g', { id: 'graphRootGroup' });
  svg.appendChild(rootG);

  // 1) 阵营分区背景
  const zoneLayer = svgEl('g');
  for (const z of zones) {
    const color = z.faction.color || '#8B3A2B';
    const rect = svgEl('rect', {
      class: 'graph-zone-rect',
      x: z.x,
      y: z.y,
      width: z.w,
      height: z.h,
      fill: z.faction.bg || `${color}12`,
      stroke: `${color}66`,
      'data-zone-faction': z.faction.id,
    });
    const label = svgEl('text', {
      class: 'graph-zone-title',
      x: z.x + 14,
      y: z.y + 20,
      fill: color,
    });
    label.textContent = z.faction.name;
    zoneLayer.appendChild(rect);
    zoneLayer.appendChild(label);
  }
  rootG.appendChild(zoneLayer);

  // 2) 关系连线层（强制低于所有关系标签与人物节点层）
  const edgeLineLayer = svgEl('g', { class: 'graph-edge-line-layer' });
  const edgeLabelLayer = svgEl('g', { class: 'graph-edge-label-layer' });
  const pairCount = new Map();
  const edgeRecords = [];

  visibleRelations.forEach((rel, idx) => {
    const p1 = positions.get(rel.from);
    const p2 = positions.get(rel.to);
    if (!p1 || !p2) return;

    const pairKey = [rel.from, rel.to].sort().join('::');
    const seen = pairCount.get(pairKey) || 0;
    pairCount.set(pairKey, seen + 1);

    const geom = computeEdgeGeometry(p1, p2, rel, seen);
    const textW = rel.label ? Math.max(38, rel.label.length * 11.5 + 12) : 0;
    edgeRecords.push({
      rel,
      idx,
      seen,
      geom,
      labelBox: rel.label ? { x: geom.mx, y: geom.my, w: textW, h: 20, fixed: false } : null,
    });
  });

  // 固定节点卡片作为障碍物，自动错开重叠的关系标签
  const fixedNodeObstacles = chars.map((c) => {
    const p = positions.get(c.id);
    const { cardW, cardH } = getCharCardSize(c);
    return { x: p.x, y: p.y, w: cardW, h: cardH, fixed: true };
  });
  const labelBoxes = edgeRecords.map((er) => er.labelBox).filter(Boolean);
  resolveBoxCollisions([...fixedNodeObstacles, ...labelBoxes], {
    padX: 6,
    padY: 5,
    bounds: { minX: 24, maxX: WORLD_W - 24, minY: 24, maxY: WORLD_H - 24 },
    iterations: 35,
  });

  for (const rec of edgeRecords) {
    const { rel, idx, geom, labelBox } = rec;
    const style = REL_STYLE[rel.type] || REL_STYLE.friend;
    const lineGroup = svgEl('g', {
      class: 'graph-edge-group',
      'data-from': rel.from,
      'data-to': rel.to,
      'data-edge-idx': idx,
    });

    const pathAttrs = {
      class: 'edge-path',
      d: geom.d,
      stroke: style.color,
    };
    if (style.dash) pathAttrs['stroke-dasharray'] = style.dash;
    if (rel.bidirectional === false) pathAttrs['marker-end'] = `url(#arrow-${rel.type in REL_STYLE ? rel.type : 'friend'})`;

    const pathEl = svgEl('path', pathAttrs);
    lineGroup.appendChild(pathEl);
    rec.pathEl = pathEl;
    edgeLineLayer.appendChild(lineGroup);

    if (rel.label && labelBox) {
      rec.manualOffset = { dx: labelBox.x - geom.mx, dy: labelBox.y - geom.my };
      const labelGroup = svgEl('g', {
        class: 'graph-edge-label-group',
        'data-from': rel.from,
        'data-to': rel.to,
        'data-edge-idx': idx,
      });
      const rectEl = svgEl('rect', {
        class: 'edge-label-bg',
        x: (labelBox.x - labelBox.w / 2).toFixed(1),
        y: (labelBox.y - 10).toFixed(1),
        width: labelBox.w.toFixed(1),
        height: '20',
      });
      const textEl = svgEl('text', {
        class: 'edge-label-text',
        x: labelBox.x.toFixed(1),
        y: labelBox.y.toFixed(1),
      });
      textEl.textContent = rel.label;
      labelGroup.appendChild(rectEl);
      labelGroup.appendChild(textEl);

      let labelDragMoved = false;
      labelGroup.addEventListener('mousedown', (evt) => {
        if (evt.button !== 0) return;
        evt.stopPropagation();
        labelDragMoved = false;
        const startX = evt.clientX;
        const startY = evt.clientY;
        const originX = labelBox.x;
        const originY = labelBox.y;

        const onMove = (moveEvt) => {
          const dxScreen = moveEvt.clientX - startX;
          const dyScreen = moveEvt.clientY - startY;
          if (!labelDragMoved && Math.hypot(dxScreen, dyScreen) < 4) return;
          if (!labelDragMoved) {
            labelDragMoved = true;
            labelGroup.classList.add('is-dragging');
            hideHoverCard();
          }
          const scale = state.graphTransform.scale || 1;
          labelBox.x = originX + dxScreen / scale;
          labelBox.y = originY + dyScreen / scale;
          rec.manualOffset.dx = labelBox.x - rec.geom.mx;
          rec.manualOffset.dy = labelBox.y - rec.geom.my;
          rectEl.setAttribute('x', (labelBox.x - labelBox.w / 2).toFixed(1));
          rectEl.setAttribute('y', (labelBox.y - 10).toFixed(1));
          textEl.setAttribute('x', labelBox.x.toFixed(1));
          textEl.setAttribute('y', labelBox.y.toFixed(1));
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          labelGroup.classList.remove('is-dragging');
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });

      labelGroup.addEventListener('mouseenter', (evt) => {
        if (labelGroup.classList.contains('is-dragging')) return;
        highlightEdgeFocus(rel.from, rel.to, idx);
        const cFrom = chars.find((c) => c.id === rel.from);
        const cTo = chars.find((c) => c.id === rel.to);
        if (cFrom && cTo) {
          showHoverCard(
            `<div class="hover-card-head"><div class="hover-card-name">${escapeHtml(rel.label)}</div></div>
             <div class="hover-card-hook">${escapeHtml(cFrom.shortName || cFrom.name)} ${rel.bidirectional === false ? '→' : '↔'} ${escapeHtml(cTo.shortName || cTo.name)}</div>
             <div class="hover-card-foot">按住标签可临时拖动避让（不保存）</div>`,
            evt
          );
        }
      });
      labelGroup.addEventListener('mousemove', (evt) => {
        if (!labelGroup.classList.contains('is-dragging')) positionHoverCard(evt);
      });
      labelGroup.addEventListener('mouseleave', () => {
        if (labelGroup.classList.contains('is-dragging')) return;
        applyGraphFilterHighlight();
        hideHoverCard();
      });
      labelGroup.addEventListener('click', (evt) => {
        evt.stopPropagation();
        if (labelDragMoved) labelDragMoved = false;
      });

      edgeLabelLayer.appendChild(labelGroup);
      rec.rectEl = rectEl;
      rec.textEl = textEl;
    }
  }
  rootG.appendChild(edgeLineLayer);
  rootG.appendChild(edgeLabelLayer);

  const updateConnectedEdges = (charId) => {
    for (const rec of edgeRecords) {
      if (rec.rel.from !== charId && rec.rel.to !== charId) continue;
      const p1 = positions.get(rec.rel.from);
      const p2 = positions.get(rec.rel.to);
      if (!p1 || !p2) continue;
      const geom = computeEdgeGeometry(p1, p2, rec.rel, rec.seen);
      rec.geom = geom;
      rec.pathEl.setAttribute('d', geom.d);
      if (rec.rectEl && rec.textEl && rec.labelBox) {
        const lx = geom.mx + (rec.manualOffset ? rec.manualOffset.dx : 0);
        const ly = geom.my + (rec.manualOffset ? rec.manualOffset.dy : 0);
        rec.labelBox.x = lx;
        rec.labelBox.y = ly;
        rec.rectEl.setAttribute('x', (lx - rec.labelBox.w / 2).toFixed(1));
        rec.rectEl.setAttribute('y', (ly - 10).toFixed(1));
        rec.textEl.setAttribute('x', lx.toFixed(1));
        rec.textEl.setAttribute('y', ly.toFixed(1));
      }
    }
  };

  // 3) 人物节点卡片（支持临时拖动避让，不保存）
  const nodeLayer = svgEl('g');
  for (const char of chars) {
    const p = positions.get(char.id);
    if (!p) continue;
    const faction = factionsMap.get(char.faction);
    const color = faction?.color || '#8B3A2B';
    const { isMajor, cardW, cardH } = getCharCardSize(char);

    const g = svgEl('g', {
      class: 'graph-node',
      transform: `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
      'data-char-id': char.id,
      'data-faction': char.faction || '',
    });

    g.appendChild(
      svgEl('rect', {
        class: 'node-card-bg',
        x: (-cardW / 2).toFixed(1),
        y: (-cardH / 2).toFixed(1),
        width: cardW,
        height: cardH,
        rx: isMajor ? 12 : 10,
        ry: isMajor ? 12 : 10,
        stroke: color,
      })
    );

    // 顶部阵营色细条
    g.appendChild(
      svgEl('rect', {
        x: (-cardW / 2 + 12).toFixed(1),
        y: (-cardH / 2).toFixed(1),
        width: cardW - 24,
        height: isMajor ? 4 : 3,
        rx: 2,
        fill: color,
      })
    );

    const nameText = svgEl('text', {
      class: 'node-name',
      x: 0,
      y: isMajor ? -2 : -1,
      'font-size': isMajor ? '15' : '13.5',
    });
    nameText.textContent = char.shortName || char.name;
    g.appendChild(nameText);

    const roleShort = (char.role || '').split('·')[0].trim().slice(0, 9);
    const roleText = svgEl('text', {
      class: 'node-role',
      x: 0,
      y: isMajor ? 15 : 13,
    });
    roleText.textContent = roleShort;
    g.appendChild(roleText);

    let dragMoved = false;
    g.addEventListener('mousedown', (evt) => {
      if (evt.button !== 0) return;
      evt.stopPropagation();
      dragMoved = false;
      const startX = evt.clientX;
      const startY = evt.clientY;
      const curPos = positions.get(char.id);
      const originX = curPos.x;
      const originY = curPos.y;

      const onMove = (moveEvt) => {
        const dxScreen = moveEvt.clientX - startX;
        const dyScreen = moveEvt.clientY - startY;
        if (!dragMoved && Math.hypot(dxScreen, dyScreen) < 5) return;
        if (!dragMoved) {
          dragMoved = true;
          g.classList.add('is-dragging');
          hideHoverCard();
        }
        const scale = state.graphTransform.scale || 1;
        curPos.x = originX + dxScreen / scale;
        curPos.y = originY + dyScreen / scale;
        g.setAttribute('transform', `translate(${curPos.x.toFixed(1)}, ${curPos.y.toFixed(1)})`);
        updateConnectedEdges(char.id);
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        g.classList.remove('is-dragging');
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    g.addEventListener('mouseenter', (evt) => {
      if (g.classList.contains('is-dragging')) return;
      highlightGraphFocus(char.id);
      showHoverCard(buildCharacterHoverHtml(char), evt);
    });
    g.addEventListener('mousemove', (evt) => {
      if (!g.classList.contains('is-dragging')) positionHoverCard(evt);
    });
    g.addEventListener('mouseleave', () => {
      if (g.classList.contains('is-dragging')) return;
      applyGraphFilterHighlight();
      hideHoverCard();
    });
    g.addEventListener('click', (evt) => {
      evt.stopPropagation();
      if (dragMoved) {
        dragMoved = false;
        return;
      }
      openCharacterDrawer(char.id);
    });

    nodeLayer.appendChild(g);
  }
  rootG.appendChild(nodeLayer);

  // 自动适应视口居中
  fitSvgTransform('graph', WORLD_W, WORLD_H);
  applyGraphFilterHighlight();
  highlightGraphSelection();
}

function highlightGraphFocus(charId) {
  const svg = $('graphSvg');
  const connected = new Set([charId]);
  svg.querySelectorAll('.graph-edge-group, .graph-edge-label-group').forEach((edge) => {
    const isLinked = edge.dataset.from === charId || edge.dataset.to === charId;
    edge.classList.toggle('dimmed', !isLinked);
    edge.classList.toggle('highlighted', isLinked);
    if (isLinked) {
      connected.add(edge.dataset.from);
      connected.add(edge.dataset.to);
    }
  });
  svg.querySelectorAll('.graph-node').forEach((node) => {
    node.classList.toggle('dimmed', !connected.has(node.dataset.charId));
  });
}

function highlightEdgeFocus(fromId, toId, edgeIdx) {
  const svg = $('graphSvg');
  const connected = new Set([fromId, toId]);
  const targetIdx = String(edgeIdx);
  svg.querySelectorAll('.graph-edge-group, .graph-edge-label-group').forEach((edge) => {
    const isTarget = edge.dataset.edgeIdx === targetIdx;
    edge.classList.toggle('dimmed', !isTarget);
    edge.classList.toggle('highlighted', isTarget);
  });
  svg.querySelectorAll('.graph-node').forEach((node) => {
    node.classList.toggle('dimmed', !connected.has(node.dataset.charId));
  });
}

function applyGraphFilterHighlight() {
  const svg = $('graphSvg');
  const book = state.activeBook;
  if (!book) return;
  const q = (state.graphSearch || '').trim().toLowerCase();
  const faction = state.selectedFaction;

  const matchedIds = new Set();
  for (const c of book.characters || []) {
    const matchFaction = faction === 'all' || c.faction === faction;
    const matchSearch =
      !q ||
      [c.name, c.shortName, c.originalName, c.role, ...(c.aliases || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    if (matchFaction && matchSearch) matchedIds.add(c.id);
  }

  const isFiltered = faction !== 'all' || Boolean(q);
  svg.querySelectorAll('.graph-node').forEach((node) => {
    node.classList.toggle('dimmed', isFiltered && !matchedIds.has(node.dataset.charId));
  });
  svg.querySelectorAll('.graph-edge-group, .graph-edge-label-group').forEach((edge) => {
    edge.classList.remove('highlighted');
    const keep = !isFiltered || (matchedIds.has(edge.dataset.from) && matchedIds.has(edge.dataset.to));
    edge.classList.toggle('dimmed', !keep);
  });
}

function highlightGraphSelection() {
  const svg = $('graphSvg');
  const selId = state.selectedEntity?.type === 'character' ? state.selectedEntity.id : null;
  svg.querySelectorAll('.graph-node').forEach((node) => {
    node.classList.toggle('selected', node.dataset.charId === selId);
  });
}

/* ---------- 场景与地图总览引擎（自动防遮挡 + 临时拖动标签） ---------- */
function renderMap() {
  const book = state.activeBook;
  if (!book?.map) return;
  const map = book.map;
  $('mapTitleBadge').textContent = map.title || '场景与地理总览';
  $('mapSubtitleText').textContent = map.subtitle || '';

  const svg = $('mapSvg');
  svg.innerHTML = '';

  const vb = (map.viewBox || '0 0 1000 620').split(/\s+/).map(Number);
  const mapW = vb[2] || 1000;
  const mapH = vb[3] || 620;

  const rootG = svgEl('g', { id: 'mapRootGroup' });
  svg.appendChild(rootG);

  // 1) 手绘风底图
  const bgLayer = svgEl('g', { class: 'map-bg-layer' });
  if (map.backgroundSvg) {
    bgLayer.innerHTML = map.backgroundSvg;
  } else {
    bgLayer.innerHTML = buildFallbackMapSvg(mapW, mapH, map.locations || []);
  }
  rootG.appendChild(bgLayer);

  const leaderLayer = svgEl('g', { class: 'map-leader-layer' });
  const pinLayer = svgEl('g', { class: 'map-pin-layer' });
  const labelLayer = svgEl('g', { class: 'map-label-layer' });
  rootG.appendChild(leaderLayer);
  rootG.appendChild(pinLayer);
  rootG.appendChild(labelLayer);

  const charsById = new Map((book.characters || []).map((c) => [c.id, c]));
  const locations = map.locations || [];

  // 2) 收集固定地理锚点、地名铭牌盒、人物小标签盒，统一做碰撞检测自动错位
  const fixedAnchors = [];
  const locPlates = [];
  const charTags = [];

  for (const loc of locations) {
    fixedAnchors.push({ x: loc.x, y: loc.y, w: 22, h: 22, fixed: true });

    const labelW = Math.max(76, loc.name.length * 14 + 22);
    locPlates.push({
      loc,
      anchorX: loc.x,
      anchorY: loc.y,
      x: loc.x,
      y: loc.y - 28,
      w: labelW,
      h: 25,
      fixed: false,
    });

    const repChars = (loc.characters || [])
      .map((cid) => charsById.get(cid))
      .filter(Boolean)
      .slice(0, 3);

    const tagMetrics = repChars.map((ch) => {
      const short = ch.shortName || ch.name;
      return { ch, short, w: Math.max(46, short.length * 12 + 16) };
    });
    const gap = 8;
    const totalW = tagMetrics.reduce((acc, m) => acc + m.w, 0) + Math.max(0, tagMetrics.length - 1) * gap;
    let cursorX = loc.x - totalW / 2;
    for (const m of tagMetrics) {
      charTags.push({
        loc,
        ch: m.ch,
        short: m.short,
        anchorX: loc.x,
        anchorY: loc.y,
        x: cursorX + m.w / 2,
        y: loc.y + 27,
        w: m.w,
        h: 20,
        fixed: false,
      });
      cursorX += m.w + gap;
    }
  }

  resolveBoxCollisions([...fixedAnchors, ...locPlates, ...charTags], {
    padX: 7,
    padY: 6,
    bounds: { minX: 26, maxX: mapW - 26, minY: 26, maxY: mapH - 26 },
    iterations: 55,
  });

  const bindTempMapDrag = (el, item, leaderLine, onClick) => {
    let moved = false;
    el.addEventListener('mousedown', (evt) => {
      if (evt.button !== 0) return;
      evt.stopPropagation();
      moved = false;
      const startX = evt.clientX;
      const startY = evt.clientY;
      const originX = item.x;
      const originY = item.y;

      const onMove = (moveEvt) => {
        const dx = moveEvt.clientX - startX;
        const dy = moveEvt.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        if (!moved) {
          moved = true;
          el.classList.add('is-dragging');
          hideHoverCard();
        }
        const scale = state.mapTransform.scale || 1;
        item.x = originX + dx / scale;
        item.y = originY + dy / scale;
        el.setAttribute('transform', `translate(${item.x.toFixed(1)}, ${item.y.toFixed(1)})`);
        if (leaderLine) {
          leaderLine.setAttribute('x2', item.x.toFixed(1));
          leaderLine.setAttribute('y2', item.y.toFixed(1));
          leaderLine.style.display = '';
        }
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        el.classList.remove('is-dragging');
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    el.addEventListener('click', (evt) => {
      evt.stopPropagation();
      if (moved) {
        moved = false;
        return;
      }
      onClick();
    });
  };

  // 3) 绘制固定地点圆点
  for (const loc of locations) {
    const typeMeta = LOCATION_TYPE_META[loc.type] || LOCATION_TYPE_META.landmark;
    const g = svgEl('g', {
      class: 'map-pin-group',
      transform: `translate(${loc.x}, ${loc.y})`,
      'data-loc-id': loc.id,
    });
    g.appendChild(svgEl('circle', { r: 16, fill: typeMeta.color, opacity: '0.16' }));
    g.appendChild(svgEl('circle', { r: 8, fill: typeMeta.color, stroke: '#fffaf3', 'stroke-width': '2.5' }));
    g.addEventListener('mouseenter', (evt) => showHoverCard(buildLocationHoverHtml(loc), evt));
    g.addEventListener('mousemove', positionHoverCard);
    g.addEventListener('mouseleave', hideHoverCard);
    g.addEventListener('click', (evt) => {
      evt.stopPropagation();
      openLocationDrawer(loc.id);
    });
    pinLayer.appendChild(g);
  }

  // 4) 绘制地名铭牌（可临时拖动 + 偏移自动指引线）
  for (const plate of locPlates) {
    const distFromDefault = Math.hypot(plate.x - plate.anchorX, plate.y - (plate.anchorY - 28));
    const leader = svgEl('line', {
      class: 'map-leader-line',
      x1: plate.anchorX.toFixed(1),
      y1: plate.anchorY.toFixed(1),
      x2: plate.x.toFixed(1),
      y2: plate.y.toFixed(1),
    });
    if (distFromDefault < 6) leader.style.display = 'none';
    leaderLayer.appendChild(leader);

    const lg = svgEl('g', {
      class: 'map-pin-label-group',
      transform: `translate(${plate.x.toFixed(1)}, ${plate.y.toFixed(1)})`,
      'data-loc-id': plate.loc.id,
    });
    lg.appendChild(
      svgEl('rect', {
        class: 'map-pin-label-bg',
        x: (-plate.w / 2).toFixed(1),
        y: (-plate.h / 2).toFixed(1),
        width: plate.w.toFixed(1),
        height: plate.h,
      })
    );
    const labelText = svgEl('text', { class: 'map-pin-label', x: 0, y: 4.5 });
    labelText.textContent = plate.loc.name;
    lg.appendChild(labelText);

    lg.addEventListener('mouseenter', (evt) => {
      if (!lg.classList.contains('is-dragging')) showHoverCard(buildLocationHoverHtml(plate.loc), evt);
    });
    lg.addEventListener('mousemove', (evt) => {
      if (!lg.classList.contains('is-dragging')) positionHoverCard(evt);
    });
    lg.addEventListener('mouseleave', hideHoverCard);
    bindTempMapDrag(lg, plate, leader, () => openLocationDrawer(plate.loc.id));
    labelLayer.appendChild(lg);
  }

  // 5) 绘制人物小标签（已按真实宽度排布并自动错位，同样支持临时拖动）
  for (const tag of charTags) {
    const distFromAnchor = Math.hypot(tag.x - tag.anchorX, tag.y - tag.anchorY);
    const leader = svgEl('line', {
      class: 'map-leader-line',
      x1: tag.anchorX.toFixed(1),
      y1: tag.anchorY.toFixed(1),
      x2: tag.x.toFixed(1),
      y2: tag.y.toFixed(1),
    });
    if (distFromAnchor < 42) leader.style.display = 'none';
    leaderLayer.appendChild(leader);

    const cg = svgEl('g', {
      class: 'map-char-tag',
      transform: `translate(${tag.x.toFixed(1)}, ${tag.y.toFixed(1)})`,
    });
    cg.appendChild(svgEl('rect', { x: (-tag.w / 2).toFixed(1), y: -10, width: tag.w.toFixed(1), height: 20 }));
    const ct = svgEl('text', { x: 0, y: 0 });
    ct.textContent = tag.short;
    cg.appendChild(ct);

    cg.addEventListener('mouseenter', (evt) => {
      evt.stopPropagation();
      if (!cg.classList.contains('is-dragging')) showHoverCard(buildCharacterHoverHtml(tag.ch), evt);
    });
    cg.addEventListener('mousemove', (evt) => {
      if (!cg.classList.contains('is-dragging')) positionHoverCard(evt);
    });
    cg.addEventListener('mouseleave', hideHoverCard);
    bindTempMapDrag(cg, tag, leader, () => openCharacterDrawer(tag.ch.id));
    labelLayer.appendChild(cg);
  }

  fitSvgTransform('map', mapW, mapH);
}

function buildFallbackMapSvg(w, h, locations) {
  let routes = '';
  for (let i = 0; i < locations.length - 1; i++) {
    const a = locations[i];
    const b = locations[i + 1];
    routes += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="var(--border-strong)" stroke-width="1.6" stroke-dasharray="6 6" opacity="0.65"/>`;
  }
  return `
    <rect x="24" y="24" width="${w - 48}" height="${h - 48}" rx="16" fill="none" stroke="var(--border-strong)" stroke-width="1.5" stroke-dasharray="8 4" opacity="0.7"/>
    <g transform="translate(${w - 86}, 82)" opacity="0.55">
      <circle r="24" fill="none" stroke="var(--text-muted)" stroke-width="1.2"/>
      <path d="M 0 -20 L 5 0 L 0 20 L -5 0 Z" fill="var(--text-muted)"/>
      <text x="0" y="-28" text-anchor="middle" font-size="11" fill="var(--text-muted)" font-family="serif">N</text>
    </g>
    ${routes}
  `;
}

/* ---------- 缩放与平移通用控制器 ---------- */
function applySvgTransform(kind) {
  const t = kind === 'graph' ? state.graphTransform : state.mapTransform;
  const g = document.getElementById(kind === 'graph' ? 'graphRootGroup' : 'mapRootGroup');
  if (g) {
    g.setAttribute('transform', `translate(${t.x.toFixed(1)}, ${t.y.toFixed(1)}) scale(${t.scale.toFixed(3)})`);
  }
}

function fitSvgTransform(kind, contentW, contentH) {
  const vp = $(kind === 'graph' ? 'graphViewport' : 'mapViewport');
  const rect = vp.getBoundingClientRect();
  const vw = rect.width || 1000;
  const vh = rect.height || 640;
  const scale = Math.min((vw - 40) / contentW, (vh - 40) / contentH, 1.12);
  const x = (vw - contentW * scale) / 2;
  const y = (vh - contentH * scale) / 2;
  if (kind === 'graph') {
    state.graphTransform = { x, y, scale };
  } else {
    state.mapTransform = { x, y, scale };
  }
  applySvgTransform(kind);
}

function bindPanZoom(kind) {
  const vp = $(kind === 'graph' ? 'graphViewport' : 'mapViewport');
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;

  vp.addEventListener('mousedown', (e) => {
    if (e.target.closest('.graph-node, .graph-edge-label-group, .map-pin-group, .map-pin-label-group, .map-char-tag')) return;
    dragging = true;
    vp.classList.add('dragging');
    const t = kind === 'graph' ? state.graphTransform : state.mapTransform;
    startX = e.clientX;
    startY = e.clientY;
    originX = t.x;
    originY = t.y;
  });

  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const t = kind === 'graph' ? state.graphTransform : state.mapTransform;
    t.x = originX + (e.clientX - startX);
    t.y = originY + (e.clientY - startY);
    applySvgTransform(kind);
  });

  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    vp.classList.remove('dragging');
  });

  vp.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const t = kind === 'graph' ? state.graphTransform : state.mapTransform;
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const nextScale = Math.min(2.4, Math.max(0.42, t.scale * factor));
      const ratio = nextScale / t.scale;
      t.x = mx - (mx - t.x) * ratio;
      t.y = my - (my - t.y) * ratio;
      t.scale = nextScale;
      applySvgTransform(kind);
    },
    { passive: false }
  );

  const zoomStep = (factor) => {
    const t = kind === 'graph' ? state.graphTransform : state.mapTransform;
    const rect = vp.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const nextScale = Math.min(2.4, Math.max(0.42, t.scale * factor));
    const ratio = nextScale / t.scale;
    t.x = cx - (cx - t.x) * ratio;
    t.y = cy - (cy - t.y) * ratio;
    t.scale = nextScale;
    applySvgTransform(kind);
  };

  $(kind === 'graph' ? 'graphZoomIn' : 'mapZoomIn').addEventListener('click', () => zoomStep(1.18));
  $(kind === 'graph' ? 'graphZoomOut' : 'mapZoomOut').addEventListener('click', () => zoomStep(0.84));
  $(kind === 'graph' ? 'graphZoomReset' : 'mapZoomReset').addEventListener('click', () => {
    if (kind === 'graph') {
      renderGraph();
    } else {
      renderMap();
    }
  });
}

/* ---------- 子视图 C：人物速查表 ---------- */
function renderRoster() {
  const book = state.activeBook;
  if (!book) return;
  $('rosterBookTitle').textContent = `《${book.title}》人物速查表`;
  $('rosterReadingTips').textContent = book.readingTips || book.summary || '';

  const q = ($('rosterSearchInput').value || '').trim().toLowerCase();
  const container = $('rosterGroups');
  const factions = book.factions || [];
  const chars = (book.characters || []).filter((c) => {
    if (!q) return true;
    return [c.name, c.shortName, c.originalName, c.role, c.memoryHook, ...(c.aliases || [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const sections = factions
    .map((f) => ({
      name: f.name,
      color: f.color || '#8B3A2B',
      desc: f.description || '',
      members: chars.filter((c) => c.faction === f.id),
    }))
    .filter((s) => s.members.length > 0);

  const knownFactions = new Set(factions.map((f) => f.id));
  const others = chars.filter((c) => !knownFactions.has(c.faction));
  if (others.length) sections.push({ name: '其他人物', color: '#7d6b52', desc: '', members: others });

  if (!sections.length) {
    container.innerHTML = '<div class="muted-text">没有找到符合条件的人物。</div>';
    return;
  }

  container.innerHTML = sections
    .map(
      (s) => `
      <div class="roster-group">
        <div class="roster-group-title">
          <span class="roster-group-dot" style="background:${escapeHtml(s.color)}"></span>
          <span>${escapeHtml(s.name)}</span>
          ${s.desc ? `<span class="muted-text small-text" style="font-family:var(--sans);font-weight:400;">— ${escapeHtml(s.desc)}</span>` : ''}
        </div>
        <div class="roster-grid">
          ${s.members
            .map(
              (c) => `
            <div class="roster-card" data-char-id="${escapeHtml(c.id)}">
              <div>
                <span class="roster-card-name">${escapeHtml(c.name)}</span>
                ${c.originalName ? `<span class="roster-card-orig">${escapeHtml(c.originalName)}</span>` : ''}
              </div>
              <div class="roster-card-role">${escapeHtml(c.role || '')}</div>
              <div class="roster-card-hook">${escapeHtml(c.memoryHook || c.bio || '')}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>`
    )
    .join('');

  container.querySelectorAll('.roster-card').forEach((card) => {
    card.addEventListener('click', () => openCharacterDrawer(card.dataset.charId));
  });
}

/* ---------- 管理后台：Prompt 生成 + 一键导入 JSON + 书库增删改 ---------- */
function switchAdminTab(tab) {
  state.adminTab = tab;
  document.querySelectorAll('.admin-tabs .tab-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.adminTab === tab);
  });
  $('adminPanelAiCreate').hidden = tab !== 'ai-create';
  $('adminPanelBooks').hidden = tab !== 'books';
  if (tab === 'ai-create') updateGeneratedPrompt();
}

function buildExternalBookPrompt({ title, translator, author, includeMap, coverStyle = 'pixel', extraNotes }) {
  const bookTitle = title || '《请填入书名》';
  const transText = translator || '通行经典中译本（若为中文原著请留空）';
  const authorText = author || '请自动补全作者';
  const mapRequirement = includeMap
    ? `是：请梳理书中最关键、最有空间脉络的场景地点，并务必编写精美的复古手绘风 \`backgroundSvg\`（使用 \`viewBox="0 0 1000 620"\`，包含双线边框、地形/河流/海域/道路或建筑区块、区域中文标注、指南针；线条和文字色优先用 \`var(--border-strong)\` / \`var(--text-muted)\` / \`var(--text-main)\` 以兼容浅色与夜间模式；地点坐标 x 在 140–860、y 在 120–520 之间分散不重叠）。`
    : '否（省略 map 字段）';

  const coverReqMap = {
    pixel: '像素风（type: "pixel"）：绘制一张 15列×20行（经典 3:4 书封比例）的像素画封面（palette 放单字符调色板，grid 放 20 行长度为 15 的字符串，用 "." 表示透明底色），紧扣本书最具代表性的意象（如建筑剪影、夕阳、帆船、月亮等），色彩复古协调。',
    vector: '矢量风（type: "vector"）：提供 viewBox="0 0 120 160"（经典 3:4 书封比例）、bg 底色与精简典雅的 svg 矢量图形标签（path/rect/circle/polygon 等），突出本书核心视觉意象。',
    image: 'Base64 图片（type: "image"）：在 cover.data 中提供完整的 3:4 比例 "data:image/png;base64,..." 或 "data:image/jpeg;base64,..." 图片数据（若当前无法生成位图，可改用 pixel 或省略 cover 由系统文字封面兜底）。',
    text: '仅文字封面兜底（省略 cover 字段即可，系统会自动用 themeColor 生成典雅文字封面）。',
  };
  const coverRequirement = coverReqMap[coverStyle] || coverReqMap.pixel;

  const coverExampleMap = {
    pixel: `
  "cover": {
    "type": "pixel",
    "bg": "#3A201A",
    "palette": {
      ".": "transparent",
      "s": "#D96B43",
      "o": "#F2A65A",
      "y": "#FAD689",
      "w": "#FBF4E4",
      "r": "#7C2D1E",
      "g": "#3A5A40"
    },
    "grid": [
      "sssssssssssssss",
      "ssoooooooooooss",
      "sooooyyyyyoooos",
      "soooyyyyyyyooos",
      "sooooyyyyyoooos",
      "ssoooooooooooss",
      ".....wwwww.....",
      "...wwwwwwwww...",
      "..wwwwwwwwwww..",
      "..w..w.w.w..w..",
      "..w..w.w.w..w..",
      "..w..w.w.w..w..",
      "..wwwwwwwwwww..",
      "ggwwwwwwwwwwwgg",
      "ggggwwwwwwwgggg",
      "rrrrrrrrrrrrrrr",
      "rrrrrrrrrrrrrrr",
      "rrrrrrrrrrrrrrr",
      "rrrrrrrrrrrrrrr",
      "rrrrrrrrrrrrrrr"
    ]
  },`,
    vector: `
  "cover": {
    "type": "vector",
    "viewBox": "0 0 120 160",
    "bg": "#4A251B",
    "svg": "<circle cx='60' cy='52' r='26' fill='#F2A65A' opacity='0.9'/><path d='M 0 112 Q 60 96 120 112 L 120 160 L 0 160 Z' fill='#8B3A2B'/><polygon points='60,64 26,86 94,86' fill='#FBF4E4'/><rect x='32' y='86' width='56' height='28' fill='#FBF4E4'/><rect x='40' y='92' width='6' height='22' fill='#C9B59C'/><rect x='57' y='92' width='6' height='22' fill='#C9B59C'/><rect x='74' y='92' width='6' height='22' fill='#C9B59C'/>"
  },`,
    image: `
  "cover": {
    "type": "image",
    "data": "data:image/png;base64,<请替换为完整Base64图片编码>"
  },`,
    text: '',
  };
  const coverExample = coverExampleMap[coverStyle] ?? coverExampleMap.pixel;

  const mapExample = includeMap
    ? `,
  "map": {
    "title": "佐治亚州与塔拉庄园场景总览",
    "subtitle": "克莱顿县红土地庄园群 · 亚特兰大铁路枢纽 · 南方沿海故乡",
    "viewBox": "0 0 1000 620",
    "backgroundSvg": "<defs><linearGradient id='redClay' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#C97B5A' stop-opacity='0.18'/><stop offset='100%' stop-color='#A04532' stop-opacity='0.06'/></linearGradient></defs><rect x='18' y='18' width='964' height='584' rx='18' fill='none' stroke='var(--border-strong)' stroke-width='1.5' opacity='0.75'/><rect x='25' y='25' width='950' height='570' rx='14' fill='none' stroke='var(--border)' stroke-width='0.9' stroke-dasharray='6 4'/><path d='M 60 250 Q 220 210 380 265 Q 490 320 450 455 Q 350 535 160 510 Q 55 440 60 250 Z' fill='url(#redClay)' stroke='#A04532' stroke-opacity='0.28' stroke-width='1.4' stroke-dasharray='5 5'/><text x='135' y='255' font-family='serif' font-size='13' fill='#A04532' opacity='0.72' letter-spacing='2'>克莱顿县 · 红土地庄园带</text><path d='M 70 430 Q 170 390 255 435 T 430 490' fill='none' stroke='#5A8AA8' stroke-width='5' stroke-linecap='round' opacity='0.32'/><path d='M 215 365 Q 290 340 370 315' fill='none' stroke='#8B5E3C' stroke-width='2' stroke-dasharray='4 4' opacity='0.6'/><g transform='translate(915, 86)' opacity='0.62'><circle r='26' fill='none' stroke='var(--text-muted)' stroke-width='1.2'/><path d='M 0 -22 L 5 0 L 0 22 L -5 0 Z' fill='var(--text-muted)'/><text x='0' y='-30' text-anchor='middle' font-family='serif' font-size='11' fill='var(--text-muted)'>北 N</text></g>",
    "locations": [
      {
        "id": "tara",
        "name": "塔拉庄园",
        "originalName": "Tara",
        "type": "estate",
        "x": 215,
        "y": 365,
        "memoryHook": "奥哈拉家的红土地棉花庄园，斯佳丽永恒的精神图腾。",
        "description": "位于佐治亚州克莱顿县弗林特河畔，全书第一章就在塔拉门廊上拉开帷幕。",
        "spoiler": "北军洗劫后斯佳丽在荒芜的萝卜地里发誓“再也不挨饿”；结局她仍决定回到塔拉重振旗鼓。",
        "characters": ["scarlett"]
      }
    ]
  }`
    : '';

  return `你是一位精通世界文学与不同中译本差异的阅读导览专家。请为 BookHelper（书海人物志）生成一本完整的书籍图谱 JSON 数据，让我直接一键导入网页查看。

【目标书籍】
- 书名：${bookTitle}
- 指定译本/译者：${transText}
- 作者：${authorText}
- 书本封面风格：${coverRequirement}
- 是否生成场景/地图总览：${mapRequirement}
- 额外要求：${extraNotes || '人物与阵营不硬性限制数量，核心标准是「足够重要、对理清剧情与克服人名混乱有帮助」，宁精勿滥。'}

【核心编写准则】
1. 译名严格统一：所有人物名与地名必须严格遵循指定译本；可在 aliases 中附上外文原名、小名、外号或常见旧译，方便读者对照。
2. 人物与阵营以“重要度”为准：不限数量，但必须覆盖所有推动主线或极易混淆的关键角色与家族/阵营；不堆砌无关龙套。
3. 严格防剧透：role、memoryHook、bio、description 绝对不能剧透结局或后期反转；重大转折与结局统一写入 spoiler 字段；后期才发生的剧透关系请标注 "spoiler": true。
4. 排版坐标清晰：为每位人物提供合理的 pos: { "x": 12-88, "y": 16-86 }（百分比坐标），同一阵营聚拢在同一区块、节点之间留足间距避免卡片重叠，主角放画布中段便于连线辐射。
5. 场景地图精美化（如启用地图）：请参考下方范例中的 \`backgroundSvg\`，结合本书真实地理或建筑格局绘制简洁典雅的矢量底图（边框、河流/海湾/道路、区域色块、地名文字与指南针），让读者打开一目了然。
6. 纯净输出：只输出一个合法的 \`\`\`json 代码块，不要输出代码块之外的多余解释。

【高质量参考范例（节选自《飘》李美华译本）】
\`\`\`json
{
  "id": "gone-with-the-wind-lmh",
  "title": "飘",
  "originalTitle": "Gone with the Wind",
  "author": "玛格丽特·米切尔",
  "translator": "李美华",
  "publisher": "译林出版社",
  "themeColor": "#8B3A2B",${coverExample}
  "era": "1861–1873 · 美国南北战争及战后重建",
  "summary": "以佐治亚州红土地上的塔拉庄园与亚特兰大为舞台，讲述奥哈拉家族长女斯佳丽在战争狂风中蜕变为坚韧生存者的命运史诗。",
  "readingTips": "先记四大核心圈：塔拉奥哈拉家、十二橡树威尔克斯家、亚特兰大社交圈、塔拉忠仆与邻里。",
  "factions": [
    {
      "id": "ohara",
      "name": "奥哈拉家族（塔拉庄园）",
      "color": "#A04532",
      "bg": "rgba(160, 69, 50, 0.07)",
      "description": "爱尔兰移民杰拉尔德在红土地上建立的棉花庄园家族"
    }
  ],
  "characters": [
    {
      "id": "scarlett",
      "name": "斯佳丽·奥哈拉",
      "shortName": "斯佳丽",
      "originalName": "Scarlett O'Hara",
      "aliases": ["凯蒂·斯佳丽", "郝思嘉（旧译）"],
      "faction": "ohara",
      "role": "女主角 · 塔拉长女",
      "importance": 3,
      "memoryHook": "翡翠绿眼、十七寸纤腰，既有父亲的爱尔兰野性与果敢，又极具实用主义生存本能。",
      "bio": "塔拉庄园的大女儿，开篇十六岁，是克莱顿县最受年轻绅士追捧的娇小姐，对邻居艾希礼怀有炽热执念。",
      "spoiler": "经历三段婚姻，战后靠铁腕经营撑起塔拉，直到梅兰妮去世、瑞特离开才惊觉自己真正深爱的是瑞特。",
      "locations": ["tara"],
      "pos": { "x": 35, "y": 42 }
    }
  ],
  "relations": [
    {
      "from": "scarlett",
      "to": "ashley",
      "label": "执着单恋",
      "type": "love",
      "bidirectional": false,
      "spoiler": false
    }
  ]${mapExample}
}
\`\`\`

（说明：relations 的 type 可选值为 family / marriage / love / friend / rival / servant / ally；locations 的 type 可选值为 estate / city / landmark / region；importance 为 1/2/3；cover.type 可选 pixel / vector / image，省略则自动使用文字封面兜底。）
现在请严格按以上标准，为《${title || '目标书籍'}》输出完整的 \`\`\`json 代码块：`;
}

function updateGeneratedPrompt() {
  const box = $('generatedPromptBox');
  if (!box) return;
  box.value = buildExternalBookPrompt({
    title: $('aiTitle')?.value.trim() || '',
    translator: $('aiTranslator')?.value.trim() || '',
    author: $('aiAuthor')?.value.trim() || '',
    includeMap: $('aiIncludeMap')?.checked ?? true,
    coverStyle: $('aiCoverStyle')?.value || 'pixel',
    extraNotes: $('aiExtraNotes')?.value.trim() || '',
  });
}

async function copyTextToClipboard(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg || '已复制到剪贴板！');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(okMsg || '已复制到剪贴板！');
  }
}

function parseJsonLenient(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('尚未检测到完整的 JSON 对象');
  }
}

function updateImportPreview() {
  const raw = $('importJsonInput').value;
  const preview = $('importPreviewBox');
  const btn = $('btnImportJson');

  if (!raw.trim()) {
    btn.disabled = true;
    preview.innerHTML =
      '在下方粘贴外部 AI 返回的整段回复（支持自动提取 ```json 代码块），或点击右上角选择本地 <code>.json</code> 文件。系统会自动识别书名、译本与人物数；重复导入会自动命名为「书名（2）」「书名（3）」。';
    return;
  }

  try {
    const book = parseJsonLenient(raw);
    if (!book || typeof book !== 'object' || !book.title) {
      btn.disabled = true;
      preview.innerHTML = '⚠️ 已解析 JSON，但缺少必填的 <code>title</code>（书名）字段。';
      return;
    }
    const existingTitles = new Set(state.books.map((b) => b.title));
    const willRename = existingTitles.has(String(book.title).trim());
    btn.disabled = false;
    preview.innerHTML = `✅ 已自动识别：<strong>《${escapeHtml(book.title)}》</strong>${
      book.translator ? `（${escapeHtml(book.translator)}译本）` : ''
    }${book.author ? ` · ${escapeHtml(book.author)}` : ''} — <strong>${
      book.characters?.length || 0
    }</strong> 位人物、<strong>${book.relations?.length || 0}</strong> 条关系${
      book.map?.locations?.length ? `、<strong>${book.map.locations.length}</strong> 处场景` : ''
    }。${willRename ? '<br>ℹ️ 书架中已有同名书籍，导入时将自动重命名为「书名（2）」「（3）」等。' : ''}`;
  } catch (err) {
    btn.disabled = true;
    preview.innerHTML = `⚠️ JSON 解析提示：${escapeHtml(err.message)}`;
  }
}

function renderAdminBooks() {
  const list = $('adminBookList');
  const sorted = getSortedBooks();
  if (!sorted.length) {
    list.innerHTML = '<div class="muted-text small-text">暂无书籍，点击右上角「新建模板」或切换到「生成 AI 提示词 & 一键导入」。</div>';
    return;
  }
  list.innerHTML = sorted
    .map(
      (b) => `
      <div class="admin-book-row${state.adminEditingId === b.id ? ' active' : ''}" data-edit-id="${escapeHtml(b.id)}">
        <div class="admin-book-row-main">
          ${renderBookCoverHtml(b, true)}
          <div class="admin-book-row-info">
            <div class="admin-book-row-title">《${escapeHtml(b.title)}》</div>
            <div class="admin-book-row-sub">${escapeHtml(b.translator ? `${b.translator}译本` : b.author || '')} · ${b.characterCount}人</div>
          </div>
        </div>
        <button class="btn btn-danger-ghost btn-xs" data-del-id="${escapeHtml(b.id)}" data-del-title="${escapeHtml(b.title)}">删除</button>
      </div>`
    )
    .join('');

  list.querySelectorAll('.admin-book-row').forEach((row) => {
    row.addEventListener('click', async (e) => {
      if (e.target.closest('[data-del-id]')) return;
      const id = row.dataset.editId;
      try {
        const book = await api(`/api/books/${encodeURIComponent(id)}`);
        state.adminEditingId = id;
        $('editorTitle').textContent = `正在编辑：《${book.title}》 (${id}.json)`;
        $('bookJsonEditor').value = JSON.stringify(book, null, 2);
        $('btnCopyEnrichPrompt').disabled = false;
        renderAdminBooks();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  list.querySelectorAll('[data-del-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.delId;
      const title = btn.dataset.delTitle;
      if (!confirm(`确定要从本地删除《${title}》吗？（将删除 data/books/${id}.json）`)) return;
      try {
        await api(`/api/books/${encodeURIComponent(id)}`, { method: 'DELETE' });
        showToast(`已删除《${title}》`);
        if (state.adminEditingId === id) {
          state.adminEditingId = null;
          $('bookJsonEditor').value = '';
          $('editorTitle').textContent = '选择左侧书籍编辑，或新建模板';
          $('btnCopyEnrichPrompt').disabled = true;
        }
        if (state.activeBook?.id === id) state.activeBook = null;
        await loadBooks();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });
}

function createBlankTemplate() {
  state.adminEditingId = null;
  const tpl = {
    id: 'new-book-id',
    title: '新书书名',
    originalTitle: '',
    author: '作者名',
    translator: '译本名（可选）',
    themeColor: '#3A5F52',
    era: '时代背景',
    summary: '无剧透的一两句话总览。',
    readingTips: '记住本书人物的小技巧。',
    factions: [
      { id: 'main', name: '核心家族/阵营', color: '#8B3A2B', description: '阵营简介' },
    ],
    characters: [
      {
        id: 'protagonist',
        name: '主角全名',
        shortName: '主角',
        originalName: '',
        aliases: [],
        faction: 'main',
        role: '主角 · 身份',
        importance: 3,
        memoryHook: '一句话核心记忆点',
        bio: '无剧透基础介绍。',
        spoiler: '后续关键转折或结局（默认折叠）。',
        notes: '',
        locations: [],
      },
    ],
    relations: [],
  };
  $('editorTitle').textContent = '新建书籍模板（保存时以 JSON 中的 id 命名）';
  $('bookJsonEditor').value = JSON.stringify(tpl, null, 2);
  $('btnCopyEnrichPrompt').disabled = false;
  renderAdminBooks();
}

/* ---------- 事件绑定与初始化 ---------- */
function bindEvents() {
  $('brandHome').addEventListener('click', () => switchRoute('shelf'));
  $('navShelf').addEventListener('click', () => switchRoute('shelf'));
  $('navAdmin').addEventListener('click', () => {
    switchRoute('admin');
    switchAdminTab('books');
  });
  $('shelfAddBookBtn').addEventListener('click', () => {
    switchRoute('admin');
    switchAdminTab('ai-create');
  });

  $('sidebarToggle').addEventListener('click', () => $('sidebar').classList.toggle('collapsed'));
  $('mobileMenuBtn').addEventListener('click', () => $('sidebar').classList.remove('collapsed'));

  $('themeToggleBtn').addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  $('spoilerGuardBtn').addEventListener('click', () => {
    state.spoilerGuard = !state.spoilerGuard;
    updateSpoilerGuardUI();
    if (state.route === 'book') {
      if (state.bookTab === 'graph') renderGraph();
      if (state.selectedEntity?.type === 'character') openCharacterDrawer(state.selectedEntity.id, state.drawerEditMode);
      if (state.selectedEntity?.type === 'location') openLocationDrawer(state.selectedEntity.id, state.drawerEditMode);
    }
    showToast(state.spoilerGuard ? '已开启防剧透模式' : '已关闭防剧透模式（将直接展示剧透内容）');
  });

  document.querySelectorAll('#bookViewTabs .tab-pill').forEach((btn) => {
    btn.addEventListener('click', () => switchBookTab(btn.dataset.tab));
  });

  $('shelfSearchInput').addEventListener('input', renderShelf);
  document.querySelectorAll('#shelfSortPills .sort-pill').forEach((btn) => {
    btn.addEventListener('click', () => setSortMode(btn.dataset.sort));
  });
  $('sidebarSortSelect').addEventListener('change', (e) => setSortMode(e.target.value));
  $('graphSearchInput').addEventListener('input', (e) => {
    state.graphSearch = e.target.value;
    applyGraphFilterHighlight();
  });
  $('rosterSearchInput').addEventListener('input', renderRoster);
  $('drawerCloseBtn').addEventListener('click', closeDrawer);
  $('drawerEditBtn').addEventListener('click', () => {
    if (!state.selectedEntity) return;
    const nextMode = !state.drawerEditMode;
    if (state.selectedEntity.type === 'character') {
      openCharacterDrawer(state.selectedEntity.id, nextMode);
    } else {
      openLocationDrawer(state.selectedEntity.id, nextMode);
    }
  });

  // 点击画布空白处关闭详情抽屉
  $('graphViewport').addEventListener('click', (e) => {
    if (!e.target.closest('.graph-node')) closeDrawer();
  });
  $('mapViewport').addEventListener('click', (e) => {
    if (!e.target.closest('.map-pin-group, .map-pin-label-group, .map-char-tag')) closeDrawer();
  });

  // Admin tabs
  document.querySelectorAll('.admin-tabs .tab-pill').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  // Prompt 生成器实时更新 & 复制
  ['aiTitle', 'aiTranslator', 'aiAuthor', 'aiExtraNotes'].forEach((id) => {
    $(id).addEventListener('input', updateGeneratedPrompt);
  });
  $('aiIncludeMap').addEventListener('change', updateGeneratedPrompt);
  $('aiCoverStyle')?.addEventListener('change', updateGeneratedPrompt);
  $('btnCopyPrompt').addEventListener('click', () => {
    updateGeneratedPrompt();
    copyTextToClipboard($('generatedPromptBox').value, '已复制外部 AI 建书提示词！直接粘贴给任意 AI 即可');
  });

  // 一键导入外部 AI 生成的 JSON（支持粘贴与文件选择）
  $('importJsonInput').addEventListener('input', updateImportPreview);
  $('importJsonFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      $('importJsonInput').value = text;
      updateImportPreview();
      showToast(`已读取文件：${file.name}`);
    } catch (err) {
      showToast(`读取文件失败：${err.message}`, true);
    } finally {
      e.target.value = '';
    }
  });

  $('btnImportJson').addEventListener('click', async () => {
    const rawText = $('importJsonInput').value.trim();
    if (!rawText) return;
    const btn = $('btnImportJson');
    btn.disabled = true;
    try {
      const res = await api('/api/books/import', {
        method: 'POST',
        body: JSON.stringify({ rawText }),
      });
      $('importJsonInput').value = '';
      updateImportPreview();
      showToast(
        res.renamed
          ? `检测到同名书籍，已自动重命名为《${res.title}》并导入！`
          : `已成功导入《${res.title}》到书架！`
      );
      await loadBooks();
      openBook(res.id);
    } catch (err) {
      showToast(`导入失败：${err.message}`, true);
      btn.disabled = false;
    }
  });

  // 书库 JSON 管理
  $('btnNewBlankBook').addEventListener('click', createBlankTemplate);

  $('btnCopyEnrichPrompt').addEventListener('click', () => {
    const jsonText = $('bookJsonEditor').value.trim();
    if (!jsonText) return;
    const prompt = `请帮我补充完善以下 BookHelper 书籍 JSON（例如补全遗漏的重要配角、关系连线或场景细节）。请严格保持原有译本译名、原有 id 与 JSON 结构不变，并遵守防剧透原则（剧透放 spoiler 字段）。只输出更新后的完整 \`\`\`json 代码块：\n\n\`\`\`json\n${jsonText}\n\`\`\``;
    copyTextToClipboard(prompt, '已复制「AI 补全此书」提示词！');
  });

  $('btnSaveBookJson').addEventListener('click', async () => {
    try {
      const parsed = JSON.parse($('bookJsonEditor').value);
      if (!parsed.title) throw new Error('JSON 中缺少 title 字段');
      const id = parsed.id || state.adminEditingId;
      let res;
      if (state.adminEditingId && state.adminEditingId === id) {
        res = await api(`/api/books/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(parsed),
        });
      } else {
        res = await api('/api/books', {
          method: 'POST',
          body: JSON.stringify(parsed),
        });
      }
      state.adminEditingId = res.id;
      $('bookJsonEditor').value = JSON.stringify(res.book, null, 2);
      $('editorTitle').textContent = `正在编辑：《${res.book.title}》 (${res.id}.json)`;
      showToast(`已保存《${res.book.title}》到本地！`);
      await loadBooks();
    } catch (err) {
      showToast(`保存失败：${err.message}`, true);
    }
  });

  bindPanZoom('graph');
  bindPanZoom('map');
}

async function init() {
  applyTheme(state.theme);
  updateSpoilerGuardUI();
  bindEvents();
  await loadBooks();
  switchRoute('shelf');
}

init();
