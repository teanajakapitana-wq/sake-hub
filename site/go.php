<?php
declare(strict_types=1);

/**
 * SAKE.MY.ID — High-Speed Shortlink Redirector & Click Tracker
 * Developed by Muhammad Ma'mun, S.Sos
 */
require_once __DIR__ . '/store.php';

$slug = sake_normalize_slug((string)($_GET['slug'] ?? ''));
$links = sake_read_links();
$target = null;

foreach ($links as &$item) {
    if (($item['slug'] ?? '') === $slug && !empty($item['active'])) {
        $item['clicks'] = (int)($item['clicks'] ?? 0) + 1;
        $ua = strtolower((string)($_SERVER['HTTP_USER_AGENT'] ?? ''));
        $device = (str_contains($ua, 'mobile') || str_contains($ua, 'android') || str_contains($ua, 'iphone'))
            ? 'Mobile'
            : (str_contains($ua, 'bot') || str_contains($ua, 'curl') ? 'Bot/CLI' : 'Desktop');
        $refHost = parse_url((string)($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_HOST) ?: 'direct';
        $recent = is_array($item['recentClicks'] ?? null) ? $item['recentClicks'] : [];
        array_unshift($recent, [
            'at' => gmdate('c'),
            'device' => $device,
            'ref' => substr((string)$refHost, 0, 80)
        ]);
        $item['recentClicks'] = array_slice($recent, 0, 25);
        $target = (string)$item['url'];
        break;
    }
}
unset($item);

if ($target !== null) {
    sake_atomic_write(SAKE_LINKS_FILE, $links);
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Location: ' . $target, true, 302);
    exit;
}

http_response_code(404);
$safeSlug = htmlspecialchars($slug ?: 'unknown', ENT_QUOTES, 'UTF-8');
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Link Tidak Ditemukan — SAKE.MY.ID</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/sake.v1.css?v=1.0.0">
</head>
<body class="notfound-body">
  <div class="bg-orb orb-1"></div>
  <div class="bg-orb orb-2"></div>
  <main class="notfound-card card-3d">
    <div class="emblem-3d">⚡</div>
    <div class="eyebrow">404 • SHORTLINK NOT FOUND</div>
    <h1>sake.my.id/<span><?= $safeSlug ?></span></h1>
    <p>Shortlink ini belum dibuat atau sedang dinonaktifkan oleh Operator.</p>
    <div style="margin-top:22px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
      <a href="/" class="btn-3d btn-cyan">🚀 Kembali ke Command Hub</a>
    </div>
    <div class="credit-line" style="margin-top:24px;">Developed by <strong>Muhammad Ma'mun, S.Sos</strong></div>
  </main>
</body>
</html>
