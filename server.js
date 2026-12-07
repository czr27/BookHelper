const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '0.0.0.0'; // 默认监听局域网，便于微信小程序同步；仅本机访问请设置 HOST=127.0.0.1
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const BOOKS_DIR = path.join(DATA_DIR, 'books');
const META_FILE = path.join(DATA_DIR, 'meta.json');

fs.mkdirSync(BOOKS_DIR, { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function readMeta() {
  if (!fs.existsSync(META_FILE)) {
    return { sortMode: 'custom', order: [], lastVisited: {}, addedAt: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(META_FILE, 'utf-8'));
    return {
      sortMode: parsed.sortMode || 'custom',
      order: Array.isArray(parsed.order) ? parsed.order : [],
      lastVisited: parsed.lastVisited && typeof parsed.lastVisited === 'object' ? parsed.lastVisited : {},
      addedAt: parsed.addedAt && typeof parsed.addedAt === 'object' ? parsed.addedAt : {},
    };
  } catch {
    return { sortMode: 'custom', order: [], lastVisited: {}, addedAt: {} };
  }
}

function writeMeta(meta) {
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2), 'utf-8');
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('请求体过大（超过 5MB）'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON 格式无效'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeBookId(id) {
  return String(id || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function getBookPath(id) {
  const safeId = sanitizeBookId(id);
  if (!safeId) return null;
  const fullPath = path.join(BOOKS_DIR, `${safeId}.json`);
  if (!fullPath.startsWith(BOOKS_DIR)) return null;
  return { safeId, fullPath };
}

function summarizeBookStats(book) {
  const stages = Array.isArray(book.stages) ? book.stages : [];
  const charIds = new Set();
  for (const c of Array.isArray(book.characters) ? book.characters : []) {
    if (c && c.id) charIds.add(c.id);
  }
  for (const st of stages) {
    if (Array.isArray(st?.characterIds)) {
      st.characterIds.forEach((id) => id && charIds.add(id));
    }
    if (Array.isArray(st?.characters)) {
      st.characters.forEach((c) => {
        if (typeof c === 'string') charIds.add(c);
        else if (c && c.id) charIds.add(c.id);
      });
    }
  }

  let relationCount = Array.isArray(book.relations) ? book.relations.length : 0;
  if (stages.length > 0) {
    const stageRelTotal = stages.reduce((acc, st) => acc + (Array.isArray(st?.relations) ? st.relations.length : 0), 0);
    if (stageRelTotal > 0) relationCount = stageRelTotal;
  }

  const locIds = new Set();
  if (book.map && Array.isArray(book.map.locations)) {
    book.map.locations.forEach((l) => l && l.id && locIds.add(l.id));
  }
  for (const st of stages) {
    if (st?.map && Array.isArray(st.map.locations)) {
      st.map.locations.forEach((l) => {
        if (typeof l === 'string') locIds.add(l);
        else if (l && l.id) locIds.add(l.id);
      });
    }
  }

  return {
    stageCount: stages.length,
    characterCount: charIds.size || (Array.isArray(book.characters) ? book.characters.length : 0),
    relationCount,
    hasMap: locIds.size > 0,
    locationCount: locIds.size,
  };
}

function listBooks() {
  const meta = readMeta();
  const files = fs.readdirSync(BOOKS_DIR).filter((f) => f.endsWith('.json'));
  const books = [];
  for (const file of files) {
    try {
      const fullPath = path.join(BOOKS_DIR, file);
      const stat = fs.statSync(fullPath);
      const content = fs.readFileSync(fullPath, 'utf-8');
      const book = JSON.parse(content);
      const id = book.id || path.basename(file, '.json');
      const addedAt =
        meta.addedAt[id] ||
        (stat.birthtime && stat.birthtime.getTime() > 0 ? stat.birthtime.toISOString() : stat.mtime.toISOString());
      const lastVisitedAt = meta.lastVisited[id] || null;
      const orderIndex = meta.order.indexOf(id);
      const stats = summarizeBookStats(book);
      books.push({
        id,
        title: book.title || '未命名书籍',
        originalTitle: book.originalTitle || '',
        author: book.author || '',
        translator: book.translator || '',
        publisher: book.publisher || '',
        era: book.era || '',
        themeColor: book.themeColor || '#8B3A2B',
        cover: book.cover || null,
        summary: book.summary || '',
        stageCount: stats.stageCount,
        characterCount: stats.characterCount,
        relationCount: stats.relationCount,
        hasMap: stats.hasMap,
        locationCount: stats.locationCount,
        addedAt,
        lastVisitedAt,
        orderIndex: orderIndex === -1 ? 999999 : orderIndex,
        updatedAt: stat.mtime.toISOString(),
      });
    } catch (err) {
      console.error(`Failed to read book file ${file}:`, err.message);
    }
  }
  return { books, sortMode: meta.sortMode, order: meta.order };
}

function extractJsonFromText(text) {
  const trimmed = String(text || '').trim();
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
    throw new Error('无法解析 JSON，请检查粘贴内容是否为完整的书籍 JSON 对象');
  }
}

/**
 * 为导入的书籍解决重名 / 重 ID 冲突：
 * 若书名或 ID 已存在，自动重命名为 书名（2）、书名（3）... 以及 id-2、id-3...
 */
function resolveUniqueBookIdentity(book) {
  const existing = listBooks().books;
  const existingIds = new Set(existing.map((b) => b.id));
  const existingTitles = new Set(existing.map((b) => String(b.title || '').trim()));

  const baseTitle = String(book.title || '未命名书籍').trim().replace(/（\d+）$/, '');
  const baseId = sanitizeBookId(book.id || `${baseTitle}-${book.translator || 'book'}`) || `book-${Date.now().toString(36)}`;

  let finalTitle = String(book.title || '未命名书籍').trim();
  let finalId = baseId;
  let renamed = false;

  if (existingTitles.has(finalTitle) || existingIds.has(finalId)) {
    renamed = true;
    let n = 2;
    while (existingTitles.has(`${baseTitle}（${n}）`) || existingIds.has(`${baseId}-${n}`)) {
      n++;
    }
    finalTitle = `${baseTitle}（${n}）`;
    finalId = `${baseId}-${n}`;
  }

  return { finalId, finalTitle, renamed };
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  // GET /api/books
  if (req.method === 'GET' && pathname === '/api/books') {
    return sendJson(res, 200, listBooks());
  }

  // PUT /api/books/order  (保存自定义拖拽顺序与排序方式)
  if (req.method === 'PUT' && pathname === '/api/books/order') {
    const body = await readBody(req);
    const meta = readMeta();
    if (Array.isArray(body.order)) {
      meta.order = body.order.map((id) => sanitizeBookId(id)).filter(Boolean);
    }
    if (['custom', 'lastVisited', 'addedAt'].includes(body.sortMode)) {
      meta.sortMode = body.sortMode;
    }
    writeMeta(meta);
    return sendJson(res, 200, { ok: true, sortMode: meta.sortMode, order: meta.order });
  }

  // POST /api/books/import  (外部 AI 生成的 JSON 一键导入，重复自动重命名（2）、（3）)
  if (req.method === 'POST' && pathname === '/api/books/import') {
    const body = await readBody(req);
    const book = typeof body.rawText === 'string' ? extractJsonFromText(body.rawText) : body.book || body;
    if (!book || typeof book !== 'object' || !book.title) {
      return sendError(res, 400, '导入的 JSON 必须包含书名（title 字段）');
    }
    if (!Array.isArray(book.characters)) book.characters = [];
    if (!Array.isArray(book.relations)) book.relations = [];
    if (!Array.isArray(book.factions)) book.factions = [];

    const { finalId, finalTitle, renamed } = resolveUniqueBookIdentity(book);
    book.id = finalId;
    book.title = finalTitle;

    const target = getBookPath(finalId);
    if (!target) return sendError(res, 400, '无法生成合法的书籍 ID');

    fs.writeFileSync(target.fullPath, JSON.stringify(book, null, 2), 'utf-8');
    const meta = readMeta();
    meta.addedAt[target.safeId] = new Date().toISOString();
    if (!meta.order.includes(target.safeId)) {
      meta.order.push(target.safeId);
    }
    writeMeta(meta);

    return sendJson(res, 201, {
      ok: true,
      id: target.safeId,
      title: book.title,
      renamed,
      book,
    });
  }

  // POST /api/books/:id/visit  (记录最后访问时间)
  const visitMatch = pathname.match(/^\/api\/books\/([^/]+)\/visit$/);
  if (visitMatch && req.method === 'POST') {
    const rawId = decodeURIComponent(visitMatch[1]);
    const target = getBookPath(rawId);
    if (!target) return sendError(res, 400, '无效的书籍 ID');
    const meta = readMeta();
    const now = new Date().toISOString();
    meta.lastVisited[target.safeId] = now;
    writeMeta(meta);
    return sendJson(res, 200, { ok: true, id: target.safeId, lastVisitedAt: now });
  }

  // GET / PUT / DELETE /api/books/:id
  const bookMatch = pathname.match(/^\/api\/books\/([^/]+)$/);
  if (bookMatch) {
    const rawId = decodeURIComponent(bookMatch[1]);
    const target = getBookPath(rawId);
    if (!target) return sendError(res, 400, '无效的书籍 ID');

    if (req.method === 'GET') {
      if (!fs.existsSync(target.fullPath)) return sendError(res, 404, '未找到该书籍');
      const data = JSON.parse(fs.readFileSync(target.fullPath, 'utf-8'));
      return sendJson(res, 200, data);
    }

    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (!body || !body.title) return sendError(res, 400, '书籍数据必须包含 title');
      body.id = target.safeId;
      fs.writeFileSync(target.fullPath, JSON.stringify(body, null, 2), 'utf-8');
      return sendJson(res, 200, { ok: true, id: target.safeId, book: body });
    }

    if (req.method === 'DELETE') {
      if (!fs.existsSync(target.fullPath)) return sendError(res, 404, '未找到该书籍');
      fs.unlinkSync(target.fullPath);
      const meta = readMeta();
      meta.order = meta.order.filter((id) => id !== target.safeId);
      delete meta.lastVisited[target.safeId];
      delete meta.addedAt[target.safeId];
      writeMeta(meta);
      return sendJson(res, 200, { ok: true, id: target.safeId });
    }
  }

  // POST /api/books
  if (req.method === 'POST' && pathname === '/api/books') {
    const body = await readBody(req);
    if (!body || !body.title) return sendError(res, 400, '书籍数据必须包含 title');
    const desiredId = body.id || `${body.title}-${body.translator || 'book'}`;
    const target = getBookPath(desiredId);
    if (!target) return sendError(res, 400, '无法生成合法的书籍 ID');
    body.id = target.safeId;
    fs.writeFileSync(target.fullPath, JSON.stringify(body, null, 2), 'utf-8');
    const meta = readMeta();
    if (!meta.addedAt[target.safeId]) {
      meta.addedAt[target.safeId] = new Date().toISOString();
    }
    if (!meta.order.includes(target.safeId)) {
      meta.order.push(target.safeId);
    }
    writeMeta(meta);
    return sendJson(res, 201, { ok: true, id: target.safeId, book: body });
  }

  return sendError(res, 404, 'API 接口不存在');
}

function serveStatic(req, res, urlObj) {
  let reqPath = decodeURIComponent(urlObj.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.join(PUBLIC_DIR, reqPath);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

function printLanHints() {
  if (HOST === '127.0.0.1' || HOST === 'localhost') return;
  const nets = require('os').networkInterfaces();
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((n) => {
      if (n.family === 'IPv4' && !n.internal) {
        console.log(`  局域网访问（小程序同步填这个）：http://${n.address}:${PORT}`);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      serveStatic(req, res, urlObj);
    }
  } catch (err) {
    console.error('[Server Error]', err);
    sendError(res, 500, err.message || '服务器内部错误');
  }
});

server.listen(PORT, HOST, () => {
  printLanHints();
  console.log(`\n  BookHelper 已启动：http://localhost:${PORT}`);
  console.log(`  书籍数据目录：${BOOKS_DIR}\n`);
});
