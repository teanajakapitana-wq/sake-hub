'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const MamunQR = require('../site/assets/qr.v1.js');

async function startTempServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sake-hub-test-'));
  const server = createServer({ dataDir: tmpDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    cleanup: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('1. UI contract: classic 3D UI assets versioned, mandatory credit present, zero default password hints', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
  assert.match(html, /Developed by <strong>Muhammad Ma'mun, S\.Sos<\/strong>/);
  assert.match(html, /\/assets\/sake\.v1\.css\?v=1\.0\.0/);
  assert.match(html, /\/assets\/sake\.v1\.js\?v=1\.0\.0/);
  assert.match(html, /\/assets\/qr\.v1\.js\?v=1\.0\.0/);
  assert.doesNotMatch(html, /Sake@Mamun2026!/i);
  assert.doesNotMatch(html, /default password/i);
});

test('2. Offline ISO-18004 QR module encodes sake.my.id shortlinks cleanly', () => {
  const qr = MamunQR.toSVG('https://sake.my.id/cv', { pixelSize: 320 });
  assert.ok(qr.svg.startsWith('<svg'));
  assert.ok(qr.size >= 21);
});

test('3. Public API returns seeded ecosystem shortlinks & blocks unauthenticated admin writes', async () => {
  const ctx = await startTempServer();
  try {
    const pubRes = await fetch(`${ctx.baseUrl}/api/public`);
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.ok, true);
    assert.ok(pub.links.some((l) => l.slug === 'cv'));
    assert.ok(pub.links.some((l) => l.slug === 'inv'));

    const unauth = await fetch(`${ctx.baseUrl}/api/admin/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'hack', url: 'https://example.com' })
    });
    assert.equal(unauth.status, 401);
  } finally {
    await ctx.cleanup();
  }
});

test('4. Admin login + create shortlink + 302 redirect + click telemetry + delete', async () => {
  const ctx = await startTempServer();
  try {
    const badLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' })
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'Sake@Mamun2026!' })
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token);

    const createRes = await fetch(`${ctx.baseUrl}/api/admin/links`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        slug: 'promo-gumroad',
        title: 'Promo LaunchKit Pro',
        url: 'https://mamundigitaltools.online',
        badge: 'PROMO',
        category: 'creator',
        featured: true
      })
    });
    assert.equal(createRes.status, 200);

    const redir = await fetch(`${ctx.baseUrl}/promo-gumroad`, { redirect: 'manual' });
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.get('location'), 'https://mamundigitaltools.online');

    const adminList = await (await fetch(`${ctx.baseUrl}/api/admin/links`, {
      headers: { Authorization: `Bearer ${token}` }
    })).json();
    const created = adminList.links.find((l) => l.slug === 'promo-gumroad');
    assert.equal(created.clicks, 1);

    const delRes = await fetch(`${ctx.baseUrl}/api/admin/links?slug=promo-gumroad`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(delRes.status, 200);
  } finally {
    await ctx.cleanup();
  }
});
