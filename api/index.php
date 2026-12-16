<?php
/**
 * Singchapair Islamia Alim Madrasha — self-hosted backend (PHP 8 + SQLite/MySQL)
 *
 * One JSON endpoint: api/index.php?a=<action>
 * The website's assets/js/store.js talks to it automatically when this file
 * runs as PHP (on GitHub Pages it is served as plain text, so the site falls
 * back to browser-only demo mode).
 */
declare(strict_types=1);

const API_VERSION = '1.0';
const COLLECTIONS = ['notices', 'events', 'results', 'admissions', 'students', 'teachers', 'gallery', 'downloads', 'routines', 'messages', 'settings', 'staffRecords', 'admissionStatus', 'admissionFiles', 'publicFiles', 'certificates', 'importantDocs', 'invoices'];
const PRIVATE_DIR = __DIR__ . '/data/private';
function valid_private_name(string $n): bool { return (bool) preg_match('/^\d{8}_[a-f0-9]{16}\.[a-z0-9]{2,5}$/', $n); }
const PUBLISHABLE = ['notices', 'events', 'teachers', 'gallery', 'downloads', 'routines'];
const ADMISSION_FIELDS = ['studentNameBn', 'studentName', 'dob', 'birthReg', 'gender', 'blood', 'className', 'group', 'fatherName', 'motherName', 'guardianPhone', 'guardianJob', 'address', 'permanentAddress', 'prevInstitution', 'prevResult', 'notes', 'photo', 'session',
    'fatherNid', 'motherNid', 'birthCertFile', 'fatherNidFile', 'motherNidFile',
    'preDivision', 'preDistrict', 'preUpazila', 'preUpazilaOther', 'prePostOffice', 'prePostCode', 'preVillage', 'sameAddress',
    'perDivision', 'perDistrict', 'perUpazila', 'perUpazilaOther', 'perPostOffice', 'perPostCode', 'perVillage',
    'stipend', 'stipendBank', 'stipendBankOther', 'stipendAccountNo', 'stipendAccountName', 'stipendOwn', 'stipendRelation'];
const ADMISSION_FILES = ['birthCertFile', 'fatherNidFile', 'motherNidFile'];
// Always required; the rest follow Admin → Settings ("admissionRequired"), with these defaults.
const ADMISSION_REQUIRED = ['studentName', 'className', 'guardianPhone'];
const ADMISSION_REQ_DEFAULT = ['photo' => false, 'dob' => true, 'birthReg' => true, 'gender' => true, 'blood' => false, 'birthCertDoc' => true,
    'fatherName' => true, 'fatherNid' => false, 'fatherNidDoc' => false, 'motherName' => true, 'motherNid' => false, 'motherNidDoc' => false, 'guardianJob' => false,
    'address' => true, 'permanentAddress' => true, 'postCode' => false, 'prevInstitution' => false, 'prevResult' => false];
const ADMISSION_REQ_FIELD = ['birthCertDoc' => 'birthCertFile', 'fatherNidDoc' => 'fatherNidFile', 'motherNidDoc' => 'motherNidFile', 'postCode' => 'prePostCode'];

$CFG = require __DIR__ . '/config.php';
// Server-only overrides (database password, payment keys…) live in config.local.php,
// which is never committed, so a git deploy can update config.php without touching them.
if (is_file(__DIR__ . '/config.local.php')) $CFG = array_replace_recursive($CFG, (array) require __DIR__ . '/config.local.php');
require __DIR__ . '/portal.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

function out($data = null, int $code = 200): never
{
    http_response_code($code);
    echo json_encode(['ok' => $code < 400, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(string $msg, int $code = 400): never
{
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
set_exception_handler(function (Throwable $e) {
    error_log('[madrasha-api] ' . $e);
    fail('সার্ভারে সমস্যা হয়েছে। পরে আবার চেষ্টা করুন।', 500);
});

// ===================================================================== Database
function db(): PDO
{
    static $pdo = null;
    global $CFG;
    if ($pdo) return $pdo;
    if (str_starts_with($CFG['dsn'], 'sqlite:')) {
        $dir = dirname(substr($CFG['dsn'], 7));
        if (!is_dir($dir)) mkdir($dir, 0750, true);
    }
    $pdo = new PDO($CFG['dsn'], $CFG['db_user'], $CFG['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    if ($sqlite) {
        $pdo->exec('PRAGMA journal_mode=WAL');
        $pdo->exec('PRAGMA busy_timeout=5000');
    }
    $text = $sqlite ? 'TEXT' : 'LONGTEXT';
    $auto = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS docs (
        col VARCHAR(40) NOT NULL, id VARCHAR(191) NOT NULL, data $text NOT NULL,
        published SMALLINT NOT NULL DEFAULT 0, created_at BIGINT NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0,
        PRIMARY KEY (col, id))$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id $auto, username VARCHAR(60) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL DEFAULT '',
        password_hash VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'admin', created_at BIGINT NOT NULL DEFAULT 0)$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS attempts (kind VARCHAR(20) NOT NULL, ip VARCHAR(64) NOT NULL, at BIGINT NOT NULL)$tail");
    // Who did what, when (Admin → Activity log).
    $pdo->exec("CREATE TABLE IF NOT EXISTS audit (id $auto, at BIGINT NOT NULL, username VARCHAR(60) NOT NULL DEFAULT '', ip VARCHAR(64) NOT NULL DEFAULT '',
        action VARCHAR(30) NOT NULL, col VARCHAR(40) NOT NULL DEFAULT '', doc VARCHAR(191) NOT NULL DEFAULT '', info VARCHAR(255) NOT NULL DEFAULT '')$tail");
    // Documents uploaded with an online application that has not been submitted yet;
    // anything left here for a day is deleted (see clean_pending_files).
    $pdo->exec("CREATE TABLE IF NOT EXISTS pending_files (name VARCHAR(64) NOT NULL PRIMARY KEY, at BIGINT NOT NULL)$tail");
    // Two-step login (authenticator app). Older databases get the column added once.
    try { $pdo->query('SELECT totp_secret FROM users WHERE 1 = 0'); }
    catch (Throwable $e) { $pdo->exec("ALTER TABLE users ADD COLUMN totp_secret VARCHAR(64) NOT NULL DEFAULT ''"); }
    return $pdo;
}
function now_ms(): int { return (int) floor(microtime(true) * 1000); }

function doc_get(string $col, string $id): ?array
{
    $s = db()->prepare('SELECT data FROM docs WHERE col = ? AND id = ?');
    $s->execute([$col, $id]);
    $r = $s->fetchColumn();
    if ($r === false) return null;
    $d = json_decode($r, true);
    return is_array($d) ? $d : [];
}
function doc_put(string $col, string $id, array $data): void
{
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (strlen($json) > 3_000_000) fail('তথ্যের আকার অনেক বড় (৩ MB-এর বেশি)।', 413);
    $pub = (isset($data['published']) && $data['published'] === true) ? 1 : 0;
    $created = isset($data['createdAt']) && is_numeric($data['createdAt']) ? (int) $data['createdAt'] : now_ms();
    $pdo = db();
    $u = $pdo->prepare('UPDATE docs SET data = ?, published = ?, created_at = ?, updated_at = ? WHERE col = ? AND id = ?');
    $u->execute([$json, $pub, $created, now_ms(), $col, $id]);
    if ($u->rowCount() === 0 && doc_get($col, $id) === null) {
        $pdo->prepare('INSERT INTO docs (col, id, data, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$col, $id, $json, $pub, $created, now_ms()]);
    }
}
function doc_list(string $col, bool $publishedOnly): array
{
    $sql = 'SELECT id, data FROM docs WHERE col = ?' . ($publishedOnly ? ' AND published = 1' : '') . ' ORDER BY created_at DESC';
    $s = db()->prepare($sql);
    $s->execute([$col]);
    $out = [];
    foreach ($s as $r) {
        $d = json_decode($r['data'], true);
        if (is_array($d)) $out[] = ['id' => $r['id']] + $d;
    }
    return $out;
}

// ===================================================================== Request helpers
function client_ip(): string { return substr((string) ($_SERVER['REMOTE_ADDR'] ?? '0'), 0, 64); }
function body(): array
{
    static $b = null;
    if ($b !== null) return $b;
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    if (!str_starts_with($ct, 'application/json')) fail('Content-Type must be application/json', 415);
    $raw = file_get_contents('php://input');
    if (strlen($raw) > 20_000_000) fail('Request too large', 413);
    $b = json_decode($raw ?: '{}', true);
    if (!is_array($b)) fail('Invalid JSON');
    return $b;
}
function arg(string $k, $default = null) { return body()[$k] ?? $default; }
function col_arg(): string
{
    $c = (string) arg('col', '');
    if (!in_array($c, COLLECTIONS, true)) fail('Unknown collection');
    return $c;
}
function id_arg(string $key = 'id'): string
{
    $id = (string) arg($key, '');
    return valid_id($id) ? $id : fail('Invalid id');
}
function valid_id(string $id): bool
{
    return $id !== '' && strlen($id) <= 191 && !preg_match('/[\/\\\\\x00-\x1f]/', $id) && mb_check_encoding($id, 'UTF-8');
}
function new_id(): string { return base_convert((string) now_ms(), 10, 36) . bin2hex(random_bytes(4)); }

function rate_limited(string $kind, int $max, int $windowSec): bool
{
    $since = now_ms() - $windowSec * 1000;
    db()->prepare('DELETE FROM attempts WHERE at < ?')->execute([now_ms() - 86_400_000]);
    $s = db()->prepare('SELECT COUNT(*) FROM attempts WHERE kind = ? AND ip = ? AND at > ?');
    $s->execute([$kind, client_ip(), $since]);
    return (int) $s->fetchColumn() >= $max;
}
function record_attempt(string $kind): void
{
    db()->prepare('INSERT INTO attempts (kind, ip, at) VALUES (?, ?, ?)')->execute([$kind, client_ip(), now_ms()]);
}
/** Site-wide cap for public submissions, so a flood from many addresses is stopped too. */
function flood_limited(string $kind, int $max, int $windowSec): bool
{
    $s = db()->prepare('SELECT COUNT(*) FROM attempts WHERE kind = ? AND at > ?');
    $s->execute([$kind, now_ms() - $windowSec * 1000]);
    return (int) $s->fetchColumn() >= $max;
}
function audit(string $action, string $col = '', string $doc = '', string $info = '', ?string $username = null): void
{
    try {
        if ($username === null) { $u = current_user(); $username = $u['username'] ?? ''; }
        db()->prepare('INSERT INTO audit (at, username, ip, action, col, doc, info) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([now_ms(), mb_substr($username, 0, 60), client_ip(), $action, mb_substr($col, 0, 40), mb_substr($doc, 0, 191), mb_substr($info, 0, 255)]);
        if (random_int(1, 200) === 1) db()->prepare('DELETE FROM audit WHERE at < ?')->execute([now_ms() - 400 * 86_400_000]);
    } catch (Throwable $e) { error_log('[madrasha-api] audit: ' . $e->getMessage()); }
}
/** Short readable label of a record for the activity log. */
function doc_label(?array $d): string
{
    if (!$d) return '';
    foreach (['title', 'studentName', 'name', 'studentNameBn', 'exam', 'subject'] as $k) if (!empty($d[$k]) && is_scalar($d[$k])) return mb_substr((string) $d[$k], 0, 120);
    return '';
}
function clean_pending_files(): void
{
    $old = db()->prepare('SELECT name FROM pending_files WHERE at < ?');
    $old->execute([now_ms() - 86_400_000]);
    foreach ($old->fetchAll(PDO::FETCH_COLUMN) as $n) {
        if (valid_private_name((string) $n)) @unlink(PRIVATE_DIR . "/$n");
        db()->prepare('DELETE FROM pending_files WHERE name = ?')->execute([$n]);
    }
}

// ===================================================================== Session & auth
function start_session(): void
{
    global $CFG;
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_name('SIAMSESS');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Strict']);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.gc_maxlifetime', (string) ($CFG['session_hours'] * 3600));
    session_start();
}
function current_user(): ?array
{
    global $CFG;
    start_session();
    if (empty($_SESSION['uid'])) return null;
    if (($_SESSION['login_at'] ?? 0) < time() - $CFG['session_hours'] * 3600) { $_SESSION = []; return null; }
    $s = db()->prepare('SELECT id, username, name, role FROM users WHERE id = ?');
    $s->execute([$_SESSION['uid']]);
    $u = $s->fetch();
    return $u ?: null;
}
/** Any signed-in member of the office: the main admin ('admin') or staff ('staff'). */
function is_admin(): bool
{
    static $r = null;
    if ($r === null) { $u = current_user(); $r = $u !== null && in_array($u['role'], ['admin', 'staff'], true); }
    return $r;
}
/** Main admin: manages users, settings and restores backups. */
function is_super(): bool
{
    $u = current_user();
    return $u !== null && $u['role'] === 'admin';
}
/** Admin + CSRF header check (the token is given to the browser at login / me). */
function csrf_ok(): bool
{
    start_session();
    $t = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    return is_string($t) && $t !== '' && hash_equals((string) ($_SESSION['csrf'] ?? ''), $t);
}
function require_admin(): void
{
    if (!is_admin()) fail('লগইন প্রয়োজন', 401);
    if (!csrf_ok()) fail('Invalid CSRF token', 403);
}
function require_super(): void
{
    require_admin();
    if (!is_super()) fail('শুধু প্রধান অ্যাডমিন এটি করতে পারেন', 403);
}
/** Staff may not change the site settings (institution info, subjects, fee rates). */
function guard_col(string $col): void
{
    if ($col === 'settings' && !is_super()) fail('সেটিংস শুধু প্রধান অ্যাডমিন পরিবর্তন করতে পারেন', 403);
}
function super_count(): int { return (int) db()->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn(); }
function totp_secret_of(int $id): string
{
    $s = db()->prepare('SELECT totp_secret FROM users WHERE id = ?'); $s->execute([$id]);
    return (string) $s->fetchColumn();
}
function user_count(): int { return (int) db()->query('SELECT COUNT(*) FROM users')->fetchColumn(); }
function setup_allowed(): bool { return user_count() === 0 || is_file(__DIR__ . '/data/allow-setup.txt'); }
function begin_login(array $u): array
{
    session_regenerate_id(true);
    $_SESSION['uid'] = (int) $u['id'];
    $_SESSION['login_at'] = time();
    $_SESSION['csrf'] = bin2hex(random_bytes(24));
    return ['user' => ['username' => $u['username'], 'name' => $u['name'], 'role' => $u['role']], 'csrf' => $_SESSION['csrf']];
}
function check_new_user(string $username, string $password): void
{
    if (!preg_match('/^[A-Za-z0-9._@-]{3,60}$/', $username)) fail('ইউজারনেম ৩–৬০ অক্ষরের হতে হবে (ইংরেজি অক্ষর, সংখ্যা, . _ - @)');
    if (strlen($password) < 8) fail('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
}

// ----- Two-step login: time-based codes (RFC 6238) from Google Authenticator & co.
function b32_encode(string $bin): string
{
    $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $o = '';
    foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 5) as $ch) $o .= $a[bindec(str_pad($ch, 5, '0'))];
    return $o;
}
function b32_decode(string $b32): string
{
    $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $o = '';
    foreach (str_split(strtoupper(preg_replace('/[^A-Za-z2-7]/', '', $b32))) as $c) $bits .= str_pad(decbin(strpos($a, $c)), 5, '0', STR_PAD_LEFT);
    foreach (str_split($bits, 8) as $by) if (strlen($by) === 8) $o .= chr(bindec($by));
    return $o;
}
function totp_code(string $secret, int $step): string
{
    $h = hash_hmac('sha1', pack('N2', 0, $step), b32_decode($secret), true);
    $o = ord($h[19]) & 0xf;
    $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
    return str_pad((string) ($n % 1_000_000), 6, '0', STR_PAD_LEFT);
}
function totp_ok(string $secret, string $code): bool
{
    $code = preg_replace('/\D/', '', strtr($code, ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']));
    if ($secret === '' || strlen($code) !== 6) return false;
    $t = intdiv(time(), 30);
    foreach ([-1, 0, 1] as $d) if (hash_equals(totp_code($secret, $t + $d), $code)) return true;
    return false;
}

// ===================================================================== Validation of public submissions
function clean_str($v, int $max): string
{
    $v = is_scalar($v) ? trim((string) $v) : '';
    $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $v) ?? '';
    return mb_substr($v, 0, $max);
}
/** Spam guards for the public forms: hidden trap field, per-address and site-wide limits,
 *  and Cloudflare Turnstile ("I am human") when it is set up in config.local.php. */
function check_public_submission(array $in): void
{
    global $CFG;
    if (trim((string) ($in['_hp'] ?? '')) !== '') { audit('spam_blocked', '', '', 'trap field', ''); fail('জমা দেওয়া যায়নি', 400); }
    if (rate_limited('submit', 10, 3600)) fail('অনেকবার চেষ্টা করা হয়েছে। এক ঘণ্টা পরে আবার চেষ্টা করুন।', 429);
    if (flood_limited('submit', 300, 3600)) fail('এই মুহূর্তে অনেক আবেদন আসছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 429);
    $secret = (string) ($CFG['turnstile']['secret'] ?? '');
    if ($secret !== '') {
        $tok = (string) ($in['_ts'] ?? '');
        if ($tok === '') fail('"আমি মানুষ" যাচাই সম্পন্ন করুন', 400);
        $ch = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
            CURLOPT_POSTFIELDS => http_build_query(['secret' => $secret, 'response' => $tok, 'remoteip' => client_ip()])]);
        $r = json_decode((string) curl_exec($ch), true);
        curl_close($ch);
        if (!is_array($r) || ($r['success'] ?? false) !== true) fail('"আমি মানুষ" যাচাই ব্যর্থ হয়েছে। আবার চেষ্টা করুন।', 400);
    }
}
function public_admission(string $id, array $in): array
{
    if (!preg_match('/^SIAM\d{2}-[A-Z0-9]{7}$/', $id)) fail('Invalid tracking id');
    $settings = doc_get('settings', 'main') ?? [];
    if (array_key_exists('admissionOpen', $settings) && $settings['admissionOpen'] === false) fail('অনলাইন ভর্তি আবেদন বর্তমানে বন্ধ', 403);
    check_public_submission($in);
    if (doc_get('admissions', $id) !== null) fail('Duplicate', 409);
    $d = [];
    foreach (ADMISSION_FIELDS as $f) $d[$f] = $f === 'photo' ? '' : clean_str($in[$f] ?? '', 600);
    if ($d['studentNameBn'] === '') $d['studentNameBn'] = $d['studentName'];  // the form asks for one name only
    foreach (ADMISSION_REQUIRED as $f) if ($d[$f] === '') fail('প্রয়োজনীয় তথ্য পূরণ করুন');
    // Document references must be files this visitor uploaded in this session (see admupload).
    start_session();
    $mine = $_SESSION['adm_files'] ?? [];
    foreach (ADMISSION_FILES as $f) {
        $n = str_starts_with($d[$f], 'private:') ? substr($d[$f], 8) : '';
        $d[$f] = ($n !== '' && in_array($n, $mine, true) && valid_private_name($n) && is_file(PRIVATE_DIR . "/$n")) ? "private:$n" : '';
    }
    $photo = is_string($in['photo'] ?? null) ? $in['photo'] : '';
    if ($photo !== '' && preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$#', $photo) && strlen($photo) <= 200_000) $d['photo'] = $photo;
    $req = is_array($settings['admissionRequired'] ?? null) ? $settings['admissionRequired'] : [];
    foreach (ADMISSION_REQ_DEFAULT as $k => $def) {
        if (!(is_bool($req[$k] ?? null) ? $req[$k] : $def)) continue;
        $f = ADMISSION_REQ_FIELD[$k] ?? $k;
        if ($d[$f] === '') fail('প্রয়োজনীয় তথ্য পূরণ করুন');
    }
    $d += ['status' => 'Pending', 'adminNote' => '', 'createdAt' => now_ms()];
    // The attached documents now belong to a saved application: keep them.
    foreach (ADMISSION_FILES as $f) if ($d[$f] !== '') db()->prepare('DELETE FROM pending_files WHERE name = ?')->execute([substr($d[$f], 8)]);
    record_attempt('submit');
    return $d;
}
function public_message(array $in): array
{
    check_public_submission($in);
    $d = ['name' => clean_str($in['name'] ?? '', 100), 'contact' => clean_str($in['contact'] ?? '', 120), 'subject' => clean_str($in['subject'] ?? '', 200), 'message' => clean_str($in['message'] ?? '', 2000)];
    if ($d['name'] === '' || $d['contact'] === '' || $d['message'] === '') fail('প্রয়োজনীয় তথ্য পূরণ করুন');
    record_attempt('submit');
    return $d + ['status' => 'New', 'createdAt' => now_ms()];
}

// ===================================================================== Router
$a = (string) ($_GET['a'] ?? '');
if ($a === 'ping') {
    $info = ['backend' => 'php', 'version' => API_VERSION];
    if (!empty($CFG['turnstile']['site_key']) && !empty($CFG['turnstile']['secret'])) $info['turnstile'] = (string) $CFG['turnstile']['site_key'];
    // ?a=ping&db=1 — setup check: is the database reachable? Reports only a short reason
    // (never the DSN, user name or password).
    if (isset($_GET['db'])) {
        $info['driver'] = explode(':', (string) $CFG['dsn'], 2)[0];
        try { db(); $info['db'] = 'ok'; }
        catch (Throwable $e) {
            $code = preg_match('/\[(\d{4})\]/', $e->getMessage(), $m) ? (int) $m[1] : 0;
            $info['db'] = [1044 => 'wrong_database_name_or_no_access', 1045 => 'wrong_user_or_password', 1049 => 'unknown_database_name',
                2002 => 'cannot_connect', 2005 => 'unknown_host'][$code] ?? ('error ' . ($code ?: get_class($e)));
        }
    }
    out($info);
}
if ($a === 'file') {
    // Admin-only download of a confidential document (opened in a new tab by the admin panel).
    if (!is_admin()) { header('Content-Type: text/plain; charset=utf-8'); http_response_code(401); exit('লগইন প্রয়োজন'); }
    $n = (string) ($_GET['n'] ?? '');
    if (!valid_private_name($n) || !is_file(PRIVATE_DIR . "/$n")) { header('Content-Type: text/plain; charset=utf-8'); http_response_code(404); exit('ফাইল পাওয়া যায়নি'); }
    $ext = strtolower(pathinfo($n, PATHINFO_EXTENSION));
    $types = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif'];
    header('Content-Type: ' . ($types[$ext] ?? 'application/octet-stream'));
    header('Content-Disposition: ' . (isset($types[$ext]) ? 'inline' : 'attachment') . '; filename="' . $n . '"');
    header('Content-Length: ' . filesize(PRIVATE_DIR . "/$n"));
    header('Cache-Control: private, no-store');
    header('Content-Security-Policy: sandbox');
    readfile(PRIVATE_DIR . "/$n");
    exit;
}
if (in_array($a, ['pay_return', 'pay_ipn', 'demo_pay'], true)) portal_route_raw($a);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Method not allowed', 405);
if ($a === 'admupload') {
    // Public: a document (birth certificate / parent NID, JPG/PNG or PDF, max 5 MB) sent with
    // an online application. Stored privately; only admins can open it via ?a=file.
    $settings = doc_get('settings', 'main') ?? [];
    if (array_key_exists('admissionOpen', $settings) && $settings['admissionOpen'] === false) fail('অনলাইন ভর্তি আবেদন বর্তমানে বন্ধ', 403);
    if (rate_limited('admfile', 30, 3600)) fail('অনেকবার চেষ্টা করা হয়েছে। এক ঘণ্টা পরে আবার চেষ্টা করুন।', 429);
    if (flood_limited('admfile', 600, 3600)) fail('এই মুহূর্তে অনেক আবেদন আসছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 429);
    clean_pending_files();
    $f = $_FILES['file'] ?? null;
    if (!$f || !is_array($f) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK) fail('ফাইল আপলোড হয়নি');
    if ($f['size'] > 500 * 1024) fail('ফাইল ৫০০ KB-এর বেশি', 413);
    $ext = strtolower(pathinfo((string) $f['name'], PATHINFO_EXTENSION));
    if ($ext === 'jpeg') $ext = 'jpg';
    if (!in_array($ext, ['jpg', 'png', 'webp', 'pdf'], true)) fail('শুধু ছবি (JPG/PNG) অথবা PDF ফাইল দিন');
    if ($ext === 'pdf') { if (file_get_contents($f['tmp_name'], false, null, 0, 5) !== '%PDF-') fail('PDF ফাইলটি সঠিক নয়'); }
    elseif (@getimagesize($f['tmp_name']) === false) fail('ছবিটি সঠিক নয়');
    if (!is_dir(PRIVATE_DIR) && !mkdir(PRIVATE_DIR, 0750, true)) fail('আপলোড ফোল্ডার তৈরি করা যায়নি', 500);
    $name = date('Ymd') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], PRIVATE_DIR . "/$name")) fail('ফাইল সংরক্ষণ করা যায়নি', 500);
    @chmod(PRIVATE_DIR . "/$name", 0640);
    db()->prepare('INSERT INTO pending_files (name, at) VALUES (?, ?)')->execute([$name, now_ms()]);
    record_attempt('admfile');
    start_session();
    $_SESSION['adm_files'] = array_slice(array_merge($_SESSION['adm_files'] ?? [], [$name]), -20);
    out("private:$name");
}

switch ($a) {
    // ----------------------------------------------------------------- data
    case 'list': {
        $col = col_arg();
        $admin = is_admin();
        if ($admin) {
            $t = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
            if (!hash_equals((string) ($_SESSION['csrf'] ?? ''), (string) $t)) $admin = false;
        }
        if (!$admin && !in_array($col, PUBLISHABLE, true)) fail('অনুমতি নেই', 403);
        $rows = doc_list($col, !$admin || (bool) arg('publicOnly', false));
        $where = arg('where', []);
        if (is_array($where) && $where) {
            $rows = array_values(array_filter($rows, function ($r) use ($where) {
                foreach ($where as $k => $v) if (($r[$k] ?? null) !== $v) return false;
                return true;
            }));
        }
        out($rows);
    }
    case 'get': {
        $col = col_arg(); $id = id_arg();
        $d = doc_get($col, $id);
        if ($d === null) out(null);
        if (is_admin()) out(['id' => $id] + $d);
        if ($col === 'settings' || $col === 'publicFiles') out(['id' => $id] + $d);
        if (in_array($col, PUBLISHABLE, true) || $col === 'results') out(($d['published'] ?? false) === true ? ['id' => $id] + $d : null);
        if ($col === 'admissions') out(array_intersect_key(['id' => $id] + $d, array_flip(['id', 'studentNameBn', 'studentName', 'className', 'createdAt', 'status', 'adminNote'])));
        out(null);
    }
    case 'set': {
        $col = col_arg(); $id = id_arg();
        $data = arg('data');
        if (!is_array($data)) fail('Invalid data');
        if (!is_admin() || ($col === 'admissions' && !csrf_ok())) {
            if ($col !== 'admissions') fail('লগইন প্রয়োজন', 401);
            $rec = public_admission($id, $data);
            doc_put('admissions', $id, $rec);
            audit('public_admission', 'admissions', $id, doc_label($rec), '');
            out($id);
        }
        require_admin(); guard_col($col);
        $old = doc_get($col, $id);
        if (arg('merge', false)) $data = array_merge($old ?? [], $data);
        doc_put($col, $id, $data);
        audit($old === null ? 'create' : 'edit', $col, $id, doc_label($data));
        out($id);
    }
    case 'add': {
        $col = col_arg();
        $data = arg('data');
        if (!is_array($data)) fail('Invalid data');
        $id = new_id();
        if (!is_admin() || ($col === 'messages' && !csrf_ok())) {
            if ($col !== 'messages') fail('লগইন প্রয়োজন', 401);
            doc_put('messages', $id, public_message($data));
            out($id);
        }
        require_admin(); guard_col($col);
        doc_put($col, $id, $data + ['createdAt' => now_ms()]);
        audit('create', $col, $id, doc_label($data));
        out($id);
    }
    case 'update': {
        require_admin();
        $col = col_arg(); $id = id_arg();
        $data = arg('data');
        if (!is_array($data)) fail('Invalid data');
        guard_col($col);
        $cur = doc_get($col, $id);
        if ($cur === null) fail('Record not found', 404);
        doc_put($col, $id, array_merge($cur, $data));
        audit('edit', $col, $id, doc_label(array_merge($cur, $data)) . (isset($data['status']) && is_scalar($data['status']) ? ' → ' . $data['status'] : ''));
        out($id);
    }
    case 'remove': {
        require_admin();
        $col = col_arg(); $id = id_arg();
        guard_col($col);
        $old = doc_get($col, $id);
        db()->prepare('DELETE FROM docs WHERE col = ? AND id = ?')->execute([$col, $id]);
        if ($old !== null) audit('delete', $col, $id, doc_label($old));
        out(true);
    }
    case 'batch': {
        require_admin();
        $items = arg('items', []);
        if (!is_array($items) || count($items) > 5000) fail('Invalid batch');
        $cols = [];
        foreach ($items as $it) if (is_array($it) && is_string($it['col'] ?? null)) $cols[$it['col']] = ($cols[$it['col']] ?? 0) + 1;
        foreach (array_keys($cols) as $c) guard_col((string) $c);
        $pdo = db();
        $pdo->beginTransaction();
        try {
            foreach ($items as $it) {
                if (!is_array($it) || !in_array($it['col'] ?? '', COLLECTIONS, true) || !valid_id((string) ($it['id'] ?? '')) || !is_array($it['data'] ?? null)) throw new InvalidArgumentException('bad item');
                doc_put($it['col'], (string) $it['id'], $it['data']);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof InvalidArgumentException) fail('Invalid batch item');
            throw $e;
        }
        audit('bulk_save', implode(',', array_keys($cols)), '', count($items) . ' records');
        out(count($items));
    }
    case 'upload': {
        global $CFG;
        if (!is_admin()) fail('লগইন প্রয়োজন', 401);
        $t = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!hash_equals((string) ($_SESSION['csrf'] ?? ''), (string) $t)) fail('Invalid CSRF token', 403);
        $f = $_FILES['file'] ?? null;
        if (!$f || !is_array($f) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK) fail('ফাইল আপলোড হয়নি (সার্ভারের আপলোড সীমা দেখুন)');
        if ($f['size'] > 500 * 1024) fail('ফাইল ৫০০ KB-এর বেশি', 413);  // photos are compressed under 100 KB in the browser
        $ext = strtolower(pathinfo((string) $f['name'], PATHINFO_EXTENSION));
        if (!in_array($ext, $CFG['allowed_ext'], true)) fail('এই ধরনের ফাইল অনুমোদিত নয়');
        if (in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif'], true) && @getimagesize($f['tmp_name']) === false) fail('ছবিটি সঠিক নয়');
        if (($_POST['private'] ?? '') === '1') {
            // Confidential documents (NID, appointment letters…): kept in api/data/private,
            // which the web server never serves directly; only admins can fetch them via ?a=file.
            if (!is_dir(PRIVATE_DIR) && !mkdir(PRIVATE_DIR, 0750, true)) fail('আপলোড ফোল্ডার তৈরি করা যায়নি', 500);
            $name = date('Ymd') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
            if (!move_uploaded_file($f['tmp_name'], PRIVATE_DIR . "/$name")) fail('ফাইল সংরক্ষণ করা যায়নি', 500);
            @chmod(PRIVATE_DIR . "/$name", 0640);
            audit('upload', 'private', $name, mb_substr((string) $f['name'], 0, 120));
            out("private:$name");
        }
        $folder = preg_replace('/[^a-z0-9-]/', '', strtolower((string) ($_POST['folder'] ?? 'files'))) ?: 'files';
        $dir = $CFG['upload_dir'] . '/' . $folder;
        if (!is_dir($dir) && !mkdir($dir, 0755, true)) fail('আপলোড ফোল্ডার তৈরি করা যায়নি', 500);
        $name = date('Ymd') . '_' . bin2hex(random_bytes(6)) . '.' . $ext;
        if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) fail('ফাইল সংরক্ষণ করা যায়নি', 500);
        @chmod("$dir/$name", 0644);
        audit('upload', $folder, $name, mb_substr((string) $f['name'], 0, 120));
        out($CFG['upload_url'] . "/$folder/$name");
    }
    case 'removeFile': {
        require_admin();
        $n = (string) arg('n', '');
        if (!valid_private_name($n)) fail('Invalid file');
        @unlink(PRIVATE_DIR . "/$n");
        audit('delete_file', 'private', $n);
        out(true);
    }

    // ----------------------------------------------------------------- auth
    case 'me': {
        $u = current_user();
        out([
            'user' => $u ? ['username' => $u['username'], 'name' => $u['name'], 'role' => $u['role'], 'totp' => totp_secret_of((int) $u['id']) !== ''] : null,
            'csrf' => $u ? ($_SESSION['csrf'] ?? null) : null,
            'needsSetup' => setup_allowed(),
        ]);
    }
    case 'setup': {
        if (!setup_allowed()) fail('সেটআপ ইতোমধ্যে সম্পন্ন হয়েছে', 403);
        $username = trim((string) arg('username', '')); $password = (string) arg('password', '');
        check_new_user($username, $password);
        $pdo = db();
        $ex = $pdo->prepare('SELECT id FROM users WHERE username = ?'); $ex->execute([$username]);
        if ($id = $ex->fetchColumn()) {
            // Password recovery (allow-setup.txt): new password, main-admin role, two-step login off.
            $pdo->prepare("UPDATE users SET password_hash = ?, role = ?, totp_secret = '' WHERE id = ?")->execute([password_hash($password, PASSWORD_DEFAULT), 'admin', $id]);
        } else {
            $pdo->prepare('INSERT INTO users (username, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
                ->execute([$username, clean_str(arg('name', ''), 120), password_hash($password, PASSWORD_DEFAULT), 'admin', now_ms()]);
            $id = (int) $pdo->lastInsertId();
        }
        @unlink(__DIR__ . '/data/allow-setup.txt');
        audit('setup', 'users', $username, 'main admin account set up', $username);
        start_session();
        out(begin_login(['id' => $id, 'username' => $username, 'name' => clean_str(arg('name', ''), 120), 'role' => 'admin']));
    }
    case 'login': {
        global $CFG;
        if (rate_limited('login', $CFG['login_max_attempts'], $CFG['login_window_min'] * 60)) fail("অনেকবার ভুল চেষ্টা। {$CFG['login_window_min']} মিনিট পরে আবার চেষ্টা করুন।", 429);
        $s = db()->prepare('SELECT * FROM users WHERE username = ?');
        $s->execute([trim((string) arg('username', ''))]);
        $u = $s->fetch();
        if (!$u || !password_verify((string) arg('password', ''), $u['password_hash'])) {
            record_attempt('login');
            audit('login_failed', '', '', '', mb_substr(trim((string) arg('username', '')), 0, 60));
            fail('ইউজারনেম বা পাসওয়ার্ড ভুল', 401);
        }
        if ((string) ($u['totp_secret'] ?? '') !== '') {
            $code = (string) arg('code', '');
            if ($code === '') fail('totp_required', 401);
            if (!totp_ok((string) $u['totp_secret'], $code)) {
                record_attempt('login');
                audit('login_failed', '', '', 'wrong 2-step code', $u['username']);
                fail('যাচাই কোড ভুল', 401);
            }
        }
        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
            db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash((string) arg('password'), PASSWORD_DEFAULT), $u['id']]);
        }
        db()->prepare("DELETE FROM attempts WHERE kind = 'login' AND ip = ?")->execute([client_ip()]);
        start_session();
        $res = begin_login($u);
        audit('login', '', '', '', $u['username']);
        out($res);
    }
    case 'logout': {
        start_session();
        $_SESSION = [];
        session_destroy();
        out(true);
    }
    case 'changePassword': {
        require_admin();
        $s = db()->prepare('SELECT password_hash FROM users WHERE id = ?'); $s->execute([$_SESSION['uid']]);
        if (!password_verify((string) arg('current', ''), (string) $s->fetchColumn())) fail('বর্তমান পাসওয়ার্ড ভুল', 403);
        $new = (string) arg('password', '');
        if (strlen($new) < 8) fail('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
        db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $_SESSION['uid']]);
        audit('password_change', 'users', (string) (current_user()['username'] ?? ''));
        out(true);
    }
    case 'users': {
        require_super();
        out(db()->query("SELECT id, username, name, role, created_at, CASE WHEN totp_secret <> '' THEN 1 ELSE 0 END AS totp FROM users ORDER BY id")->fetchAll());
    }
    case 'addUser': {
        require_super();
        $username = trim((string) arg('username', '')); $password = (string) arg('password', '');
        check_new_user($username, $password);
        $ex = db()->prepare('SELECT 1 FROM users WHERE username = ?'); $ex->execute([$username]);
        if ($ex->fetchColumn()) fail('এই ইউজারনেম আগে থেকেই আছে', 409);
        $role = arg('role', 'staff') === 'admin' ? 'admin' : 'staff';
        db()->prepare('INSERT INTO users (username, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$username, clean_str(arg('name', ''), 120), password_hash($password, PASSWORD_DEFAULT), $role, now_ms()]);
        audit('user_add', 'users', $username, $role);
        out(true);
    }
    case 'deleteUser': {
        require_super();
        $id = (int) arg('id', 0);
        if ($id === (int) $_SESSION['uid']) fail('নিজের অ্যাকাউন্ট মুছতে পারবেন না');
        if (user_count() <= 1) fail('কমপক্ষে একজন অ্যাডমিন থাকতে হবে');
        $t = db()->prepare('SELECT username, role FROM users WHERE id = ?'); $t->execute([$id]); $target = $t->fetch();
        if (!$target) fail('ব্যবহারকারী পাওয়া যায়নি', 404);
        if ($target['role'] === 'admin' && super_count() <= 1) fail('কমপক্ষে একজন প্রধান অ্যাডমিন থাকতে হবে');
        db()->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
        audit('user_delete', 'users', $target['username']);
        out(true);
    }
    case 'setUserRole': {
        require_super();
        $id = (int) arg('id', 0);
        $role = arg('role', '') === 'admin' ? 'admin' : 'staff';
        if ($id === (int) $_SESSION['uid']) fail('নিজের ভূমিকা পরিবর্তন করতে পারবেন না');
        $t = db()->prepare('SELECT username, role FROM users WHERE id = ?'); $t->execute([$id]); $target = $t->fetch();
        if (!$target) fail('ব্যবহারকারী পাওয়া যায়নি', 404);
        if ($target['role'] === 'admin' && $role !== 'admin' && super_count() <= 1) fail('কমপক্ষে একজন প্রধান অ্যাডমিন থাকতে হবে');
        db()->prepare('UPDATE users SET role = ? WHERE id = ?')->execute([$role, $id]);
        audit('user_role', 'users', $target['username'], $role);
        out(true);
    }
    case 'audit': {
        require_super();
        $limit = max(1, min(1000, (int) arg('limit', 300)));
        $before = (int) arg('before', 0);
        $q = db()->prepare('SELECT id, at, username, ip, action, col, doc, info FROM audit' . ($before ? ' WHERE id < ?' : '') . " ORDER BY id DESC LIMIT $limit");
        $q->execute($before ? [$before] : []);
        out($q->fetchAll());
    }
    // ----- two-step login (each user for their own account)
    case 'totp_begin': {
        require_admin();
        $secret = b32_encode(random_bytes(20));
        $_SESSION['totp_pending'] = $secret;
        $u = current_user();
        $settings = doc_get('settings', 'main') ?? [];
        $issuer = preg_replace('/[^A-Za-z0-9 .-]/', '', (string) ($settings['nameEn'] ?? '')) ?: 'Madrasha';
        out(['secret' => $secret, 'uri' => 'otpauth://totp/' . rawurlencode($issuer . ':' . $u['username']) . '?secret=' . $secret . '&issuer=' . rawurlencode($issuer) . '&digits=6&period=30']);
    }
    case 'totp_enable': {
        require_admin();
        $secret = (string) ($_SESSION['totp_pending'] ?? '');
        if ($secret === '') fail('আবার শুরু করুন');
        if (!totp_ok($secret, (string) arg('code', ''))) fail('কোড মেলেনি — অ্যাপে দেখানো বর্তমান ৬ সংখ্যার কোডটি দিন');
        db()->prepare('UPDATE users SET totp_secret = ? WHERE id = ?')->execute([$secret, $_SESSION['uid']]);
        unset($_SESSION['totp_pending']);
        audit('totp_on', 'users', (string) (current_user()['username'] ?? ''));
        out(true);
    }
    case 'totp_disable': {
        require_admin();
        $s = db()->prepare('SELECT password_hash FROM users WHERE id = ?'); $s->execute([$_SESSION['uid']]);
        if (!password_verify((string) arg('password', ''), (string) $s->fetchColumn())) fail('পাসওয়ার্ড ভুল', 403);
        db()->prepare("UPDATE users SET totp_secret = '' WHERE id = ?")->execute([$_SESSION['uid']]);
        audit('totp_off', 'users', (string) (current_user()['username'] ?? ''));
        out(true);
    }
    case 'resetUserPassword': {
        require_super();
        $password = (string) arg('password', '');
        if (strlen($password) < 8) fail('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
        // A reset also turns two-step login off (the usual reason is a lost phone).
        $t = db()->prepare('SELECT username FROM users WHERE id = ?'); $t->execute([(int) arg('id', 0)]);
        $who = $t->fetchColumn();
        if ($who === false) fail('ব্যবহারকারী পাওয়া যায়নি', 404);
        db()->prepare("UPDATE users SET password_hash = ?, totp_secret = '' WHERE id = ?")->execute([password_hash($password, PASSWORD_DEFAULT), (int) arg('id', 0)]);
        audit('password_reset', 'users', (string) $who);
        out(true);
    }
    default:
        if (str_starts_with($a, 'portal_') || $a === 'payments_log') portal_route($a);
        fail('Unknown action', 404);
}
