<?php
declare(strict_types=1);

/**
 * SAKE.MY.ID — Atomic JSON Data Store & Auth Helper
 * Developed by Muhammad Ma'mun, S.Sos
 */
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'store.php') {
    http_response_code(403);
    exit('Forbidden');
}

const SAKE_DATA_DIR = __DIR__ . '/data';
const SAKE_LINKS_FILE = SAKE_DATA_DIR . '/links.json';
const SAKE_CONFIG_FILE = SAKE_DATA_DIR . '/config.json';
const SAKE_RESERVED_SLUGS = [
    'api', 'assets', 'data', 'admin', 'login', 'logout',
    'index', 'index.html', 'favicon.svg', 'favicon.ico',
    'api.php', 'go.php', 'store.php', 'robots.txt'
];

function sake_default_links(): array {
    $now = gmdate('c');
    return [
        [
            'slug' => 'cv',
            'title' => 'CV Builder Pro — ATS Score & 4 Vector A4',
            'url' => 'https://cv.sake.my.id',
            'category' => 'app',
            'badge' => 'LIVE APP',
            'featured' => true,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ],
        [
            'slug' => 'inv',
            'title' => 'Invoice & Quotation Pro — PPN/PPh23 & A4 PDF',
            'url' => 'https://inv.sake.my.id',
            'category' => 'app',
            'badge' => 'LIVE APP',
            'featured' => true,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ],
        [
            'slug' => 'ai',
            'title' => 'Private AI Server — Gemma 3 27B (NVIDIA L4)',
            'url' => 'https://ai.sake.my.id',
            'category' => 'ai',
            'badge' => 'AI TUNNEL',
            'featured' => true,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ],
        [
            'slug' => 'tools',
            'title' => 'Mamun Digital Tools — 18-in-1 Tactile Suite',
            'url' => 'https://mamundigitaltools.online',
            'category' => 'app',
            'badge' => '18 TOOLS',
            'featured' => true,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ],
        [
            'slug' => 'hookforge',
            'title' => 'HookForge AI — Chrome Viral Hook & Script Studio',
            'url' => 'https://github.com/teanajakapitana-wq/hookforge-chrome-ext',
            'category' => 'creator',
            'badge' => 'CHROME EXT',
            'featured' => true,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ],
        [
            'slug' => 'github',
            'title' => 'GitHub Arsenal — Muhammad Ma\'mun (20+ Repos)',
            'url' => 'https://github.com/teanajakapitana-wq',
            'category' => 'profile',
            'badge' => 'GITHUB',
            'featured' => true,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ],
        [
            'slug' => 'clipper',
            'title' => 'N3ON Clipper Studio — AI Auto Short Video Engine',
            'url' => 'https://github.com/teanajakapitana-wq/n3on-clipper-studio',
            'category' => 'creator',
            'badge' => 'REPO',
            'featured' => false,
            'active' => true,
            'clicks' => 0,
            'createdAt' => $now,
            'updatedAt' => $now,
            'recentClicks' => []
        ]
    ];
}

function sake_atomic_write(string $path, array $data): void {
    if (!is_dir(SAKE_DATA_DIR)) {
        mkdir(SAKE_DATA_DIR, 0750, true);
    }
    $tmp = $path . '.' . getmypid() . '.' . bin2hex(random_bytes(4)) . '.tmp';
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    file_put_contents($tmp, $json, LOCK_EX);
    rename($tmp, $path);
}

function sake_ensure_store(): void {
    if (!is_dir(SAKE_DATA_DIR)) {
        mkdir(SAKE_DATA_DIR, 0750, true);
    }
    if (!file_exists(SAKE_CONFIG_FILE)) {
        sake_atomic_write(SAKE_CONFIG_FILE, [
            'salt' => 'sake_n3on_2026_v1',
            'passwordHash' => 'ee09765b2b817f19fe8a124fa93e7334a70a2dfeb29cb792241ca2c632142c70',
            'sessionSecret' => bin2hex(random_bytes(32)),
            'updatedAt' => gmdate('c')
        ]);
    }
    if (!file_exists(SAKE_LINKS_FILE)) {
        sake_atomic_write(SAKE_LINKS_FILE, sake_default_links());
    }
}

function sake_read_config(): array {
    sake_ensure_store();
    $raw = @file_get_contents(SAKE_CONFIG_FILE);
    $cfg = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($cfg) || empty($cfg['passwordHash'])) {
        $cfg = [
            'salt' => 'sake_n3on_2026_v1',
            'passwordHash' => 'ee09765b2b817f19fe8a124fa93e7334a70a2dfeb29cb792241ca2c632142c70',
            'sessionSecret' => bin2hex(random_bytes(32)),
            'updatedAt' => gmdate('c')
        ];
        sake_atomic_write(SAKE_CONFIG_FILE, $cfg);
    }
    return $cfg;
}

function sake_read_links(): array {
    sake_ensure_store();
    $raw = @file_get_contents(SAKE_LINKS_FILE);
    $list = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($list) ? array_values($list) : sake_default_links();
}

function sake_hash_password(string $password, string $salt): string {
    return hash_pbkdf2('sha256', $password, $salt, 100000, 64, false);
}

function sake_issue_token(array $cfg): string {
    $exp = time() + (7 * 86400);
    $payload = $exp . '.' . substr($cfg['passwordHash'], 0, 16);
    $sig = hash_hmac('sha256', $payload, $cfg['sessionSecret']);
    return $payload . '.' . $sig;
}

function sake_verify_token(?string $token, array $cfg): bool {
    if (!$token || !is_string($token)) {
        return false;
    }
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return false;
    }
    [$expStr, $hashPrefix, $sig] = $parts;
    if (!ctype_digit($expStr) || (int)$expStr < time()) {
        return false;
    }
    if (!hash_equals(substr($cfg['passwordHash'], 0, 16), $hashPrefix)) {
        return false;
    }
    $expected = hash_hmac('sha256', $expStr . '.' . $hashPrefix, $cfg['sessionSecret']);
    return hash_equals($expected, $sig);
}

function sake_validate_url(string $url): bool {
    $url = trim($url);
    if ($url === '' || strlen($url) > 2048) {
        return false;
    }
    if (!preg_match('#^https?://#i', $url)) {
        return false;
    }
    return filter_var($url, FILTER_VALIDATE_URL) !== false;
}

function sake_normalize_slug(string $slug): string {
    $clean = strtolower(trim($slug));
    $clean = preg_replace('/[^a-z0-9_-]/', '', $clean) ?? '';
    return substr($clean, 0, 48);
}
