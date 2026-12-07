<?php
declare(strict_types=1);

/**
 * SAKE.MY.ID — Public Hub & Admin Shortener REST API
 * Developed by Muhammad Ma'mun, S.Sos
 */
require_once __DIR__ . '/store.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');

function sake_json(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function sake_body(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function sake_get_auth_token(): ?string {
    if (!empty($_COOKIE['sake_admin'])) {
        return (string)$_COOKIE['sake_admin'];
    }
    $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+(.+)$/i', $hdr, $m)) {
        return trim($m[1]);
    }
    return null;
}

function sake_set_auth_cookie(string $token, int $maxAge): void {
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    setcookie('sake_admin', $token, [
        'expires' => $maxAge > 0 ? time() + $maxAge : time() - 3600,
        'path' => '/',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax'
    ]);
}

$route = trim((string)($_GET['route'] ?? ''), '/');
if ($route === '') {
    $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $route = trim((string)preg_replace('#^/api/?#', '', $uriPath), '/');
}
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$cfg = sake_read_config();
$isAuthed = sake_verify_token(sake_get_auth_token(), $cfg);

if ($route === 'health' && $method === 'GET') {
    sake_json(200, [
        'ok' => true,
        'app' => 'SAKE.MY.ID Command Hub & Shortener',
        'engine' => 'php',
        'version' => '1.0.0',
        'timestamp' => gmdate('c')
    ]);
}

if ($route === 'public' && $method === 'GET') {
    $all = sake_read_links();
    $publicLinks = [];
    $totalClicks = 0;
    $activeCount = 0;
    foreach ($all as $item) {
        $clicks = (int)($item['clicks'] ?? 0);
        $totalClicks += $clicks;
        if (!empty($item['active'])) {
            $activeCount++;
        }
        if (!empty($item['active']) && !empty($item['featured'])) {
            $publicLinks[] = [
                'slug' => $item['slug'],
                'title' => $item['title'],
                'url' => $item['url'],
                'category' => $item['category'] ?? 'general',
                'badge' => $item['badge'] ?? 'LINK',
                'clicks' => $clicks
            ];
        }
    }
    sake_json(200, [
        'ok' => true,
        'authenticated' => $isAuthed,
        'stats' => [
            'activeLinks' => $activeCount,
            'totalClicks' => $totalClicks,
            'liveNodes' => 4
        ],
        'links' => $publicLinks
    ]);
}

if ($route === 'auth/login' && $method === 'POST') {
    $body = sake_body();
    $password = (string)($body['password'] ?? '');
    if ($password === '') {
        sake_json(400, ['error' => 'Masukkan password admin terlebih dahulu.']);
    }
    $candidate = sake_hash_password($password, (string)$cfg['salt']);
    if (!hash_equals((string)$cfg['passwordHash'], $candidate)) {
        usleep(250000);
        sake_json(401, ['error' => 'Password admin tidak valid.']);
    }
    $token = sake_issue_token($cfg);
    sake_set_auth_cookie($token, 7 * 86400);
    sake_json(200, ['ok' => true, 'token' => $token]);
}

if ($route === 'auth/logout' && $method === 'POST') {
    sake_set_auth_cookie('', 0);
    sake_json(200, ['ok' => true]);
}

if (!$isAuthed) {
    sake_json(401, ['error' => 'Akses ditolak. Silakan login Admin terlebih dahulu.']);
}

if ($route === 'auth/password' && $method === 'POST') {
    $body = sake_body();
    $current = (string)($body['currentPassword'] ?? '');
    $next = (string)($body['newPassword'] ?? '');
    if (strlen($next) < 8) {
        sake_json(400, ['error' => 'Password baru minimal 8 karakter.']);
    }
    if (!hash_equals((string)$cfg['passwordHash'], sake_hash_password($current, (string)$cfg['salt']))) {
        sake_json(401, ['error' => 'Password saat ini salah.']);
    }
    $newSalt = bin2hex(random_bytes(12));
    $cfg['salt'] = $newSalt;
    $cfg['passwordHash'] = sake_hash_password($next, $newSalt);
    $cfg['sessionSecret'] = bin2hex(random_bytes(32));
    $cfg['updatedAt'] = gmdate('c');
    sake_atomic_write(SAKE_CONFIG_FILE, $cfg);
    $token = sake_issue_token($cfg);
    sake_set_auth_cookie($token, 7 * 86400);
    sake_json(200, ['ok' => true, 'token' => $token]);
}

if ($route === 'admin/links' && $method === 'GET') {
    sake_json(200, [
        'ok' => true,
        'links' => sake_read_links()
    ]);
}

if ($route === 'admin/links' && $method === 'POST') {
    $body = sake_body();
    $rawSlug = (string)($body['slug'] ?? '');
    $slug = $rawSlug !== '' ? sake_normalize_slug($rawSlug) : substr(bin2hex(random_bytes(3)), 0, 5);
    if ($slug === '' || in_array($slug, SAKE_RESERVED_SLUGS, true)) {
        sake_json(400, ['error' => 'Slug tidak valid atau termasuk kata sistem terproteksi.']);
    }
    $url = trim((string)($body['url'] ?? ''));
    if (!sake_validate_url($url)) {
        sake_json(400, ['error' => 'URL tujuan wajib diawali https:// atau http:// yang valid.']);
    }
    $title = trim((string)($body['title'] ?? ''));
    if ($title === '') {
        $title = 'sake.my.id/' . $slug;
    }
    $title = mb_substr($title, 0, 110);
    $category = preg_replace('/[^a-z0-9_-]/', '', strtolower((string)($body['category'] ?? 'general'))) ?: 'general';
    $badge = mb_substr(strtoupper(trim((string)($body['badge'] ?? 'SHORT'))), 0, 14) ?: 'SHORT';
    $featured = !empty($body['featured']);
    $active = !isset($body['active']) || !empty($body['active']);

    $links = sake_read_links();
    $now = gmdate('c');
    $found = false;
    foreach ($links as &$item) {
        if ($item['slug'] === $slug) {
            $item['title'] = $title;
            $item['url'] = $url;
            $item['category'] = $category;
            $item['badge'] = $badge;
            $item['featured'] = $featured;
            $item['active'] = $active;
            $item['updatedAt'] = $now;
            $found = true;
            $saved = $item;
            break;
        }
    }
    unset($item);

    if (!$found) {
        $saved = [
            'slug' => $slug,
            'title' => $title,
            'url' => $url,
            'category' => $category,
            'badge' => $badge,
            'featured' => $featured,
            'active' => $active,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ];
        array_unshift($links, $saved);
    }

    sake_atomic_write(SAKE_LINKS_FILE, $links);
    sake_json(200, ['ok' => true, 'created' => !$found, 'link' => $saved, 'links' => $links]);
}

if ($route === 'admin/links' && $method === 'DELETE') {
    $slug = sake_normalize_slug((string)($_GET['slug'] ?? ''));
    if ($slug === '') {
        sake_json(400, ['error' => 'Parameter slug wajib diisi.']);
    }
    $links = sake_read_links();
    $filtered = array_values(array_filter($links, fn($item) => ($item['slug'] ?? '') !== $slug));
    if (count($filtered) === count($links)) {
        sake_json(404, ['error' => 'Shortlink tidak ditemukan.']);
    }
    sake_atomic_write(SAKE_LINKS_FILE, $filtered);
    sake_json(200, ['ok' => true, 'deleted' => $slug, 'links' => $filtered]);
}

sake_json(404, ['error' => 'Endpoint tidak ditemukan.']);
