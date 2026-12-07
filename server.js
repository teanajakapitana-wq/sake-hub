'use strict';

/**
 * SAKE.MY.ID — Local Node.js 22 Parity Server (matches site/api.php & site/go.php)
 * Developed by Muhammad Ma'mun, S.Sos
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SITE_DIR = path.join(__dirname, 'site');
const RESERVED_SLUGS = new Set([
  'api', 'assets', 'data', 'admin', 'login', 'logout',
  'index', 'index.html', 'favicon.svg', 'favicon.ico',
  'api.php', 'go.php', 'store.php', 'robots.txt'
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function defaultLinks() {
  const now = new Date().toISOString();
  return [
    { slug: 'cv', title: 'CV Builder Pro — ATS Score & 4 Vector A4', url: 'https://cv.sake.my.id', category: 'app', badge: 'LIVE APP', featured: true, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] },
    { slug: 'inv', title: 'Invoice & Quotation Pro — PPN/PPh23 & A4 PDF', url: 'https://inv.sake.my.id', category: 'app', badge: 'LIVE APP', featured: true, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] },
    { slug: 'ai', title: 'Private AI Server — Gemma 3 27B (NVIDIA L4)', url: 'https://ai.sake.my.id', category: 'ai', badge: 'AI TUNNEL', featured: true, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] },
    { slug: 'tools', title: 'Mamun Digital Tools — 18-in-1 Tactile Suite', url: 'https://mamundigitaltools.online', category: 'app', badge: '18 TOOLS', featured: true, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] },
    { slug: 'hookforge', title: 'HookForge AI — Chrome Viral Hook & Script Studio', url: 'https://github.com/teanajakapitana-wq/hookforge-chrome-ext', category: 'creator', badge: 'CHROME EXT', featured: true, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] },
    { slug: 'github', title: "GitHub Arsenal — Muhammad Ma'mun (20+ Repos)", url: 'https://github.com/teanajakapitana-wq', category: 'profile', badge: 'GITHUB', featured: true, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] },
    { slug: 'clipper', title: 'N3ON Clipper Studio — AI Auto Short Video Engine', url: 'https://github.com/teanajakapitana-wq/n3on-clipper-studio', category: 'creator', badge: 'REPO', featured: false, active: true, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] }
  ];
}

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
}

function normalizeSlug(slug) {
  return String(slug || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 48);
}

function validateUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function createServer(opts = {}) {
  const dataDir = opts.dataDir || process.env.SAKE_DATA_DIR || path.join(SITE_DIR, 'data');
  const linksFile = path.join(dataDir, 'links.json');
  const configFile = path.join(dataDir, 'config.json');

  function atomicWrite(file, data) {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  function ensureStore() {
    fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(configFile)) {
      atomicWrite(configFile, {
        salt: 'sake_n3on_2026_v1',
        passwordHash: 'ee09765b2b817f19fe8a124fa93e7334a70a2dfeb29cb792241ca2c632142c70',
        sessionSecret: crypto.randomBytes(32).toString('hex'),
        updatedAt: new Date().toISOString()
      });
    }
    if (!fs.existsSync(linksFile)) {
      atomicWrite(linksFile, defaultLinks());
    }
  }

  function readConfig() {
    ensureStore();
    return JSON.parse(fs.readFileSync(configFile, 'utf8'));
  }

  function readLinks() {
    ensureStore();
    return JSON.parse(fs.readFileSync(linksFile, 'utf8'));
  }

  function issueToken(cfg) {
    const exp = Math.floor(Date.now() / 1000) + 7 * 86400;
    const payload = `${exp}.${cfg.passwordHash.slice(0, 16)}`;
    const sig = crypto.createHmac('sha256', cfg.sessionSecret).update(payload).digest('hex');
    return `${payload}.${sig}`;
  }

  function verifyToken(token, cfg) {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [expStr, prefix, sig] = parts;
    if (!/^\d+$/.test(expStr) || Number(expStr) < Math.floor(Date.now() / 1000)) return false;
    if (prefix !== cfg.passwordHash.slice(0, 16)) return false;
    const expected = crypto.createHmac('sha256', cfg.sessionSecret).update(`${expStr}.${prefix}`).digest('hex');
    return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
  }

  function getAuthToken(req) {
    const auth = req.headers['authorization'] || '';
    if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
    const cookie = req.headers['cookie'] || '';
    const m = cookie.match(/(?:^|;\s*)sake_admin=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function sendJson(res, status, obj, extraHeaders = {}) {
    res.writeHead(status, Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders));
    res.end(JSON.stringify(obj));
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
        if (raw.length > 256 * 1024) reject(new Error('Payload too large'));
      });
      req.on('end', () => {
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch (_) {
          resolve({});
        }
      });
      req.on('error', reject);
    });
  }

  return http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    const pathname = u.pathname;
    const method = (req.method || 'GET').toUpperCase();
    const cfg = readConfig();
    const isAuthed = verifyToken(getAuthToken(req), cfg);

    if (pathname.startsWith('/data') || pathname === '/store.php') {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, app: 'SAKE.MY.ID Command Hub & Shortener', engine: 'node', version: '1.0.0' });
    }

    if (pathname === '/api/public' && method === 'GET') {
      const all = readLinks();
      const totalClicks = all.reduce((acc, x) => acc + Number(x.clicks || 0), 0);
      const activeLinks = all.filter((x) => x.active).length;
      const links = all.filter((x) => x.active && x.featured).map((x) => ({
        slug: x.slug,
        title: x.title,
        url: x.url,
        category: x.category || 'general',
        badge: x.badge || 'LINK',
        clicks: Number(x.clicks || 0)
      }));
      return sendJson(res, 200, {
        ok: true,
        authenticated: isAuthed,
        stats: { activeLinks, totalClicks, liveNodes: 4 },
        links
      });
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readBody(req);
      const pass = String(body.password || '');
      if (!pass) return sendJson(res, 400, { error: 'Masukkan password admin terlebih dahulu.' });
      const candidate = hashPassword(pass, cfg.salt);
      if (candidate !== cfg.passwordHash) {
        return sendJson(res, 401, { error: 'Password admin tidak valid.' });
      }
      const token = issueToken(cfg);
      return sendJson(res, 200, { ok: true, token }, {
        'Set-Cookie': `sake_admin=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`
      });
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': 'sake_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
      });
    }

    if (pathname.startsWith('/api/')) {
      if (!isAuthed) return sendJson(res, 401, { error: 'Akses ditolak. Silakan login Admin terlebih dahulu.' });

      if (pathname === '/api/admin/links' && method === 'GET') {
        return sendJson(res, 200, { ok: true, links: readLinks() });
      }

      if (pathname === '/api/admin/links' && method === 'POST') {
        const body = await readBody(req);
        const slug = body.slug ? normalizeSlug(body.slug) : crypto.randomBytes(3).toString('hex').slice(0, 5);
        if (!slug || RESERVED_SLUGS.has(slug)) {
          return sendJson(res, 400, { error: 'Slug tidak valid atau termasuk kata sistem terproteksi.' });
        }
        const targetUrl = String(body.url || '').trim();
        if (!validateUrl(targetUrl)) {
          return sendJson(res, 400, { error: 'URL tujuan wajib diawali https:// atau http:// yang valid.' });
        }
        const title = String(body.title || `sake.my.id/${slug}`).trim().slice(0, 110);
        const category = normalizeSlug(body.category || 'general') || 'general';
        const badge = String(body.badge || 'SHORT').trim().toUpperCase().slice(0, 14) || 'SHORT';
        const featured = Boolean(body.featured);
        const active = body.active === undefined ? true : Boolean(body.active);

        const links = readLinks();
        const now = new Date().toISOString();
        const idx = links.findIndex((x) => x.slug === slug);
        let saved;
        if (idx >= 0) {
          links[idx] = Object.assign({}, links[idx], { title, url: targetUrl, category, badge, featured, active, updatedAt: now });
          saved = links[idx];
        } else {
          saved = { slug, title, url: targetUrl, category, badge, featured, active, clicks: 0, createdAt: now, updatedAt: now, recentClicks: [] };
          links.unshift(saved);
        }
        atomicWrite(linksFile, links);
        return sendJson(res, 200, { ok: true, created: idx < 0, link: saved, links });
      }

      if (pathname === '/api/admin/links' && method === 'DELETE') {
        const slug = normalizeSlug(u.searchParams.get('slug') || '');
        const links = readLinks();
        const filtered = links.filter((x) => x.slug !== slug);
        if (filtered.length === links.length) return sendJson(res, 404, { error: 'Shortlink tidak ditemukan.' });
        atomicWrite(linksFile, filtered);
        return sendJson(res, 200, { ok: true, deleted: slug, links: filtered });
      }

      return sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
    }

    // Serve static files from site/
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filePath = path.resolve(SITE_DIR, rel);
    if (filePath.startsWith(SITE_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile() && !filePath.endsWith('.php')) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      return res.end(fs.readFileSync(filePath));
    }

    // Shortlink redirector (/slug)
    const slugMatch = pathname.match(/^\/([A-Za-z0-9_-]{1,48})\/?$/);
    if (slugMatch) {
      const slug = normalizeSlug(slugMatch[1]);
      const links = readLinks();
      const item = links.find((x) => x.slug === slug && x.active);
      if (item) {
        item.clicks = Number(item.clicks || 0) + 1;
        item.recentClicks = [{ at: new Date().toISOString(), device: 'Desktop', ref: 'direct' }].concat(item.recentClicks || []).slice(0, 25);
        atomicWrite(linksFile, links);
        res.writeHead(302, { Location: item.url, 'Cache-Control': 'no-store' });
        return res.end();
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Shortlink Not Found');
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3458;
  const server = createServer();
  server.listen(port, () => {
    console.log(`SAKE.MY.ID Command Hub running at http://127.0.0.1:${port}`);
  });
}

module.exports = { createServer };
