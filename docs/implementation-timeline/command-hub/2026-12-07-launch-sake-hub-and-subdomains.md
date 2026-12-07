# Launch SAKE.MY.ID 3D Command Hub, Offline Vector QR & Shortlink Studio

> Date: 2026-12-07
> Status: verified (`https://sake.my.id`, `https://cv.sake.my.id`, `https://inv.sake.my.id`)
> Change type: feature & deployment
> Scope: `site/`, `server.js`, `test/hub.test.js`

## Curated intent

Turn the newly registered 4-letter domain `sake.my.id` into a unified Personal Cloud Command Hub + High-Speed URL Shortener (`sake.my.id/<slug>`) using the Operator's classic pre-`superior-skills` 3D Tactile UI (floating ambient orbs, physical beveled cards, mechanical press-down buttons), and deploy `cv.sake.my.id` (`CV Builder Pro`) and `inv.sake.my.id` (`Invoice & Quotation Pro`) alongside it.

## Implementation & Decisions

- **Zero-Cold-Start LiteSpeed PHP 8.3 Production Engine (`site/`):** Hostinger CloudLinux LVE caps concurrent background Node.js containers across the shared hosting account (`absen.`, `pkkm.`, `ppdb.` already occupy 3 slots). Running `sake.my.id`, `cv.sake.my.id`, and `inv.sake.my.id` on native LiteSpeed PHP 8.3 + `.htaccess` + atomic `LOCK_EX` JSON storage delivers `7–21 ms` upstream response times and zero `503` process-limit contention while retaining 100% Node.js 22 parity locally (`server.js` + `node --test`).
- **DirectorySlash Off for Subdomain Coexistence (`site/.htaccess`):** Because Hostinger places subdomain roots at `public_html/cv` and `public_html/inv`, disabling `DirectorySlash` and checking `-f` only ensures `https://sake.my.id/cv` and `https://sake.my.id/inv` execute `go.php` (`302 Found`) rather than Apache directory trailing-slash redirects.
- **PBKDF2-HMAC-SHA256 Cross-Runtime Auth:** Uses identical `100,000`-iteration PBKDF2-SHA256 digests in PHP (`hash_pbkdf2`) and Node.js (`crypto.pbkdf2Sync`) with zero password hints rendered in client markup.

## Verification

- `node --test test/hub.test.js`: **4/4** tests passed (`405 ms`).
- Live HTTPS verification: `https://sake.my.id` (`200 OK`), `https://sake.my.id/cv` (`302 -> https://cv.sake.my.id`), `https://cv.sake.my.id/api/health` (`200 OK`), `https://inv.sake.my.id/api/health` (`200 OK`), and `/seed.json` (`403 Forbidden`).
