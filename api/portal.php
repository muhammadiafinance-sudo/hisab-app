<?php
/**
 * Student / guardian portal, fee invoices and online payment.
 * Included from index.php (shares db(), out(), fail(), arg(), sessions…).
 *
 *  - Accounts: one per student, keyed by the student's record; the login ID is the
 *    student ID (e.g. 2601001). Passwords are hashed; the admin hands out a first
 *    password on a printed slip and the student must change it at first login.
 *  - Invoices live in the "invoices" collection (admin manages them). Only the server
 *    marks an invoice paid after an online payment — and only after it has verified
 *    the transaction with the payment gateway itself.
 *  - Gateways: "none" (online payment off), "sslcommerz" (bKash, Nagad, Rocket, cards…),
 *    "demo" (test only — a local page that simulates a payment; never use it live).
 */
declare(strict_types=1);

const PORTAL_PUBLIC_FIELDS = ['name', 'nameEn', 'className', 'group', 'roll', 'session', 'studentId', 'status', 'dob', 'gender', 'blood', 'photoUrl',
    'fatherName', 'motherName', 'guardianPhone', 'address', 'permanentAddress'];

function portal_tables(): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    $pdo = db();
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $text = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $pdo->exec("CREATE TABLE IF NOT EXISTS portal_users (
        student_ref VARCHAR(191) NOT NULL PRIMARY KEY, sid VARCHAR(40) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
        must_change SMALLINT NOT NULL DEFAULT 1, created_at BIGINT NOT NULL DEFAULT 0, last_login BIGINT NOT NULL DEFAULT 0)$tail");
    $pdo->exec("CREATE TABLE IF NOT EXISTS payments (
        tran_id VARCHAR(64) NOT NULL PRIMARY KEY, student_ref VARCHAR(191) NOT NULL, invoice_ids $text NOT NULL,
        amount VARCHAR(20) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', gateway VARCHAR(20) NOT NULL DEFAULT '',
        val_id VARCHAR(100) NOT NULL DEFAULT '', method VARCHAR(60) NOT NULL DEFAULT '', info $text,
        created_at BIGINT NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0)$tail");
}

function pay_cfg(): array
{
    global $CFG;
    $p = $CFG['payment'] ?? [];
    return [
        'gateway' => in_array($p['gateway'] ?? 'none', ['none', 'sslcommerz', 'demo'], true) ? ($p['gateway'] ?? 'none') : 'none',
        'sandbox' => (bool) ($p['sandbox'] ?? true),
        'store_id' => (string) ($p['store_id'] ?? ''),
        'store_pass' => (string) ($p['store_pass'] ?? ''),
    ];
}
/** Server secret for signing (created on first use, kept in api/data/). */
function app_secret(): string
{
    $f = __DIR__ . '/data/secret.key';
    if (!is_file($f)) { if (!is_dir(dirname($f))) mkdir(dirname($f), 0750, true); file_put_contents($f, bin2hex(random_bytes(32))); @chmod($f, 0640); }
    return trim((string) file_get_contents($f));
}
/** Public address of the website (where portal.html lives). */
function site_base(): string
{
    global $CFG;
    if (!empty($CFG['site_url'])) return rtrim((string) $CFG['site_url'], '/') . '/';
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $dir = rtrim(str_replace('\\', '/', dirname(dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/api/index.php')))), '/');
    return ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . $dir . '/';
}
function money(float $v): string { return number_format($v, 2, '.', ''); }

// ------------------------------------------------------------------ portal session
function portal_student(): ?array
{
    start_session();
    $ref = $_SESSION['pstu'] ?? '';
    if ($ref === '') return null;
    $s = doc_get('students', $ref);
    if ($s === null) { unset($_SESSION['pstu']); return null; }
    return ['id' => $ref] + $s;
}
function require_portal(): array
{
    $s = portal_student();
    if (!$s) fail('লগইন প্রয়োজন', 401);
    $t = $_SERVER['HTTP_X_PORTAL_TOKEN'] ?? '';
    if (!is_string($t) || !hash_equals((string) ($_SESSION['pcsrf'] ?? ''), $t)) fail('Invalid token', 403);
    return $s;
}
function portal_account(string $ref): ?array
{
    $q = db()->prepare('SELECT * FROM portal_users WHERE student_ref = ?'); $q->execute([$ref]);
    return $q->fetch() ?: null;
}
function student_invoices(string $ref): array
{
    $rows = array_values(array_filter(doc_list('invoices', false), fn($r) => ($r['studentRef'] ?? '') === $ref));
    usort($rows, fn($a, $b) => strcmp((string) ($b['dueDate'] ?? ''), (string) ($a['dueDate'] ?? '')) ?: (($b['createdAt'] ?? 0) <=> ($a['createdAt'] ?? 0)));
    return $rows;
}
function new_password(): string
{
    $chars = 'abcdefghjkmnpqrstuvwxyz23456789';  // no look-alikes (i, l, o, 0, 1)
    $p = ''; for ($i = 0; $i < 8; $i++) $p .= $chars[random_int(0, strlen($chars) - 1)];
    return $p;
}

// ------------------------------------------------------------------ marking invoices paid
/** Mark a verified payment paid (idempotent). */
function settle_payment(array $pay, string $valId, string $method, array $info): void
{
    if ($pay['status'] === 'paid') return;
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $now = now_ms();
        foreach (json_decode($pay['invoice_ids'], true) ?: [] as $iid) {
            $inv = doc_get('invoices', (string) $iid);
            if ($inv === null || ($inv['status'] ?? '') === 'paid') continue;
            $inv = array_merge($inv, ['status' => 'paid', 'paidAt' => $now, 'paidAmount' => (float) ($inv['amount'] ?? 0), 'method' => 'অনলাইন' . ($method !== '' ? " ($method)" : ''),
                'tranId' => $pay['tran_id'], 'receiptNo' => $pay['tran_id']]);
            doc_put('invoices', (string) $iid, $inv);
        }
        $pdo->prepare('UPDATE payments SET status = ?, val_id = ?, method = ?, info = ?, updated_at = ? WHERE tran_id = ?')
            ->execute(['paid', $valId, $method, json_encode($info, JSON_UNESCAPED_UNICODE), $now, $pay['tran_id']]);
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
}
function payment_row(string $tran): ?array
{
    $q = db()->prepare('SELECT * FROM payments WHERE tran_id = ?'); $q->execute([$tran]);
    return $q->fetch() ?: null;
}
function http_post(string $url, array $fields): ?array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query($fields), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30, CURLOPT_SSL_VERIFYPEER => true]);
    $r = curl_exec($ch); curl_close($ch);
    $j = is_string($r) ? json_decode($r, true) : null;
    return is_array($j) ? $j : null;
}
function http_get_json(string $url): ?array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30, CURLOPT_SSL_VERIFYPEER => true]);
    $r = curl_exec($ch); curl_close($ch);
    $j = is_string($r) ? json_decode($r, true) : null;
    return is_array($j) ? $j : null;
}
function ssl_host(): string { return pay_cfg()['sandbox'] ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com'; }
/** Ask SSLCommerz whether val_id is a real, completed payment of this transaction. */
function sslcommerz_verify(array $pay, string $valId): ?array
{
    $c = pay_cfg();
    if ($valId === '') return null;
    $v = http_get_json(ssl_host() . '/validator/api/validationserverAPI.php?' . http_build_query(['val_id' => $valId, 'store_id' => $c['store_id'], 'store_passwd' => $c['store_pass'], 'format' => 'json', 'v' => 1]));
    if (!$v || !in_array($v['status'] ?? '', ['VALID', 'VALIDATED'], true)) return null;
    if (($v['tran_id'] ?? '') !== $pay['tran_id']) return null;
    if (($v['currency_type'] ?? $v['currency'] ?? 'BDT') !== 'BDT') return null;
    if (abs((float) ($v['currency_amount'] ?? $v['amount'] ?? 0) - (float) $pay['amount']) > 0.009) return null;
    return $v;
}
function demo_sig(string $tran): string { return hash_hmac('sha256', 'demo|' . $tran, app_secret()); }
function back_to_portal(string $result, string $tran): never
{
    header('Location: ' . site_base() . 'portal.html#fees?pay=' . rawurlencode($result) . '&t=' . rawurlencode($tran), true, 303);
    exit;
}

/** Requests that do not use JSON (gateway call-backs, the test payment page). */
function portal_route_raw(string $a): void
{
    if ($a === 'pay_return') {
        portal_tables();
        $r = (string) ($_GET['r'] ?? '');
        $tran = (string) ($_POST['tran_id'] ?? $_GET['t'] ?? '');
        $pay = preg_match('/^[A-Za-z0-9_-]{6,64}$/', $tran) ? payment_row($tran) : null;
        if (!$pay) back_to_portal('fail', '');
        if ($pay['status'] === 'paid') back_to_portal('success', $tran);
        $gw = pay_cfg()['gateway'];
        if ($r === 'success' && $gw === 'sslcommerz' && $pay['gateway'] === 'sslcommerz') {
            $v = sslcommerz_verify($pay, (string) ($_POST['val_id'] ?? ''));
            if ($v) { settle_payment($pay, (string) $v['val_id'], (string) ($v['card_issuer'] ?? $v['card_type'] ?? ''), ['bank_tran_id' => $v['bank_tran_id'] ?? '', 'card_type' => $v['card_type'] ?? '']); back_to_portal('success', $tran); }
        }
        if ($r === 'success' && $gw === 'demo' && $pay['gateway'] === 'demo' && hash_equals(demo_sig($tran), (string) ($_POST['sig'] ?? ''))) {
            settle_payment($pay, 'DEMO', 'পরীক্ষামূলক', ['demo' => true]); back_to_portal('success', $tran);
        }
        $st = $r === 'cancel' ? 'cancelled' : 'failed';
        db()->prepare("UPDATE payments SET status = ?, updated_at = ? WHERE tran_id = ? AND status = 'pending'")->execute([$st, now_ms(), $tran]);
        back_to_portal($r === 'cancel' ? 'cancel' : 'fail', $tran);
    }
    if ($a === 'pay_ipn') {
        // SSLCommerz server-to-server notification: verify and settle; the answer is not shown to anyone.
        portal_tables();
        header('Content-Type: text/plain; charset=utf-8');
        $tran = (string) ($_POST['tran_id'] ?? '');
        $pay = preg_match('/^[A-Za-z0-9_-]{6,64}$/', $tran) ? payment_row($tran) : null;
        if ($pay && $pay['status'] !== 'paid' && pay_cfg()['gateway'] === 'sslcommerz') {
            $v = sslcommerz_verify($pay, (string) ($_POST['val_id'] ?? ''));
            if ($v) settle_payment($pay, (string) $v['val_id'], (string) ($v['card_issuer'] ?? $v['card_type'] ?? ''), ['bank_tran_id' => $v['bank_tran_id'] ?? '', 'ipn' => true]);
        }
        exit('OK');
    }
    if ($a === 'demo_pay') {
        // Test-only payment page (gateway = "demo").
        portal_tables();
        header('Content-Type: text/html; charset=utf-8');
        header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");
        $tran = (string) ($_GET['t'] ?? '');
        $pay = (pay_cfg()['gateway'] === 'demo' && preg_match('/^[A-Za-z0-9_-]{6,64}$/', $tran)) ? payment_row($tran) : null;
        if (!$pay || $pay['status'] !== 'pending') { http_response_code(404); exit('Not found'); }
        $h = fn($s) => htmlspecialchars((string) $s, ENT_QUOTES);
        $ok = $h('index.php?a=pay_return&r=success'); $no = $h('index.php?a=pay_return&r=cancel');
        echo '<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>পরীক্ষামূলক পেমেন্ট</title>
<style>body{font-family:system-ui,sans-serif;background:#f4f4f4;margin:0;display:grid;place-items:center;min-height:100vh}.c{background:#fff;max-width:380px;width:92%;padding:28px;border-top:4px solid #e8b742;box-shadow:0 4px 13px -3px #2323234d}h1{font-size:20px;color:#052e59;margin:0 0 6px}.w{background:#fff8e6;color:#a14b06;padding:8px 10px;font-size:14px;margin:12px 0}.a{font-size:30px;font-weight:700;color:#052e59;margin:10px 0}button{font:inherit;font-weight:700;padding:12px;width:100%;border:0;margin-top:8px;cursor:pointer}.p{background:#e8b742;color:#052e59}.x{background:#eee}</style></head><body><div class="c">
<h1>পরীক্ষামূলক পেমেন্ট</h1><div class="w">এটি শুধু পরীক্ষার জন্য — কোনো টাকা কাটা হবে না।</div><div>লেনদেন: ' . $h($tran) . '</div><div class="a">৳ ' . $h($pay['amount']) . '</div>
<form method="post" action="' . $ok . '"><input type="hidden" name="tran_id" value="' . $h($tran) . '"><input type="hidden" name="sig" value="' . $h(demo_sig($tran)) . '"><button class="p">পরিশোধ সম্পন্ন করুন</button></form>
<form method="post" action="' . $no . '"><input type="hidden" name="tran_id" value="' . $h($tran) . '"><button class="x">বাতিল</button></form></div></body></html>';
        exit;
    }
}

/** JSON actions of the portal (called from the router; returns only through out()/fail()). */
function portal_route(string $a): void
{
    global $CFG;
    portal_tables();
    switch ($a) {
        case 'portal_login': {
            if (rate_limited('plogin', 10, 15 * 60)) fail('অনেকবার ভুল চেষ্টা। ১৫ মিনিট পরে আবার চেষ্টা করুন।', 429);
            $sid = preg_replace('/\s+/', '', strtr((string) arg('sid', ''), array_combine(preg_split('//u', '০১২৩৪৫৬৭৮৯', -1, PREG_SPLIT_NO_EMPTY), str_split('0123456789'))));
            $q = db()->prepare('SELECT * FROM portal_users WHERE sid = ?'); $q->execute([$sid]);
            $acc = $q->fetch();
            if (!$acc || !password_verify((string) arg('password', ''), $acc['password_hash']) || doc_get('students', $acc['student_ref']) === null) {
                record_attempt('plogin');
                fail('আইডি বা পাসওয়ার্ড ভুল', 401);
            }
            db()->prepare("DELETE FROM attempts WHERE kind = 'plogin' AND ip = ?")->execute([client_ip()]);
            db()->prepare('UPDATE portal_users SET last_login = ? WHERE student_ref = ?')->execute([now_ms(), $acc['student_ref']]);
            start_session();
            session_regenerate_id(true);
            $_SESSION['pstu'] = $acc['student_ref'];
            $_SESSION['pcsrf'] = bin2hex(random_bytes(24));
            out(['token' => $_SESSION['pcsrf'], 'mustChange' => (bool) $acc['must_change']]);
        }
        case 'portal_me': {
            $s = portal_student();
            if (!$s) out(['student' => null, 'gateway' => pay_cfg()['gateway']]);
            $acc = portal_account($s['id']);
            out(['student' => ['name' => $s['name'] ?? '', 'studentId' => $s['studentId'] ?? ''], 'token' => $_SESSION['pcsrf'] ?? null, 'mustChange' => (bool) ($acc['must_change'] ?? 0), 'gateway' => pay_cfg()['gateway']]);
        }
        case 'portal_logout': {
            start_session();
            unset($_SESSION['pstu'], $_SESSION['pcsrf']);
            out(true);
        }
        case 'portal_password': {
            $s = require_portal();
            $acc = portal_account($s['id']);
            if (!$acc || !password_verify((string) arg('current', ''), $acc['password_hash'])) fail('বর্তমান পাসওয়ার্ড ভুল', 403);
            $new = (string) arg('password', '');
            if (strlen($new) < 6) fail('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে');
            if (hash_equals((string) arg('current', ''), $new)) fail('নতুন পাসওয়ার্ড আগেরটি থেকে আলাদা হতে হবে');
            db()->prepare('UPDATE portal_users SET password_hash = ?, must_change = 0 WHERE student_ref = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $s['id']]);
            out(true);
        }
        case 'portal_data': {
            $s = require_portal();
            $profile = array_intersect_key($s, array_flip(PORTAL_PUBLIC_FIELDS));
            // results: published, and either tagged with this student ID or matching class + roll (+ year)
            $results = array_values(array_filter(doc_list('results', true), function ($r) use ($s) {
                if (!empty($r['studentId']) && !empty($s['studentId'])) return (string) $r['studentId'] === (string) $s['studentId'];
                return ($r['className'] ?? '') === ($s['className'] ?? '-') && (string) ($r['roll'] ?? '') === (string) ($s['roll'] ?? '-')
                    && (empty($s['session']) || str_contains((string) $s['session'], (string) ($r['year'] ?? '#')));
            }));
            $q = db()->prepare('SELECT tran_id, amount, status, method, created_at, updated_at FROM payments WHERE student_ref = ? ORDER BY created_at DESC LIMIT 50');
            $q->execute([$s['id']]);
            $routines = array_values(array_filter(doc_list('routines', true), fn($r) => empty($r['className']) || $r['className'] === 'সকল' || ($r['className'] ?? '') === ($s['className'] ?? '')));
            out(['profile' => $profile, 'results' => $results, 'invoices' => student_invoices($s['id']), 'payments' => $q->fetchAll(),
                'notices' => array_slice(doc_list('notices', true), 0, 30), 'routines' => $routines, 'gateway' => pay_cfg()['gateway']]);
        }
        case 'portal_pay': {
            $s = require_portal();
            $c = pay_cfg();
            if ($c['gateway'] === 'none') fail('অনলাইন পেমেন্ট এখনো চালু হয়নি। অফিসে ফি জমা দিন।', 403);
            if ($c['gateway'] === 'sslcommerz' && ($c['store_id'] === '' || $c['store_pass'] === '')) fail('পেমেন্ট গেটওয়ে ঠিকমতো সেট করা হয়নি', 500);
            if (rate_limited('pay', 30, 3600)) fail('অনেকবার চেষ্টা করা হয়েছে। পরে আবার চেষ্টা করুন।', 429);
            $ids = arg('invoices', []);
            if (!is_array($ids) || !$ids || count($ids) > 24) fail('ফি বাছাই করুন');
            $total = 0.0; $titles = [];
            foreach (array_unique(array_map('strval', $ids)) as $iid) {
                $inv = valid_id($iid) ? doc_get('invoices', $iid) : null;
                if (!$inv || ($inv['studentRef'] ?? '') !== $s['id']) fail('ফি পাওয়া যায়নি', 404);
                if (($inv['status'] ?? '') === 'paid') fail('"' . ($inv['title'] ?? '') . '" আগেই পরিশোধ করা হয়েছে', 409);
                $amt = (float) ($inv['amount'] ?? 0);
                if ($amt <= 0) fail('ফির পরিমাণ সঠিক নয়');
                $total += $amt; $titles[] = (string) ($inv['title'] ?? '');
            }
            record_attempt('pay');
            $tran = 'SIAM' . date('ymdHis') . strtoupper(bin2hex(random_bytes(3)));
            db()->prepare('INSERT INTO payments (tran_id, student_ref, invoice_ids, amount, status, gateway, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute([$tran, $s['id'], json_encode(array_values(array_unique(array_map('strval', $ids)))), money($total), 'pending', $c['gateway'], now_ms(), now_ms()]);
            $api = site_base() . 'api/index.php?a=';
            if ($c['gateway'] === 'demo') out(['url' => $api . 'demo_pay&t=' . $tran, 'tranId' => $tran]);
            $settings = doc_get('settings', 'main') ?? [];
            $r = http_post(ssl_host() . '/gwprocess/v4/api.php', [
                'store_id' => $c['store_id'], 'store_passwd' => $c['store_pass'], 'total_amount' => money($total), 'currency' => 'BDT', 'tran_id' => $tran,
                'success_url' => $api . 'pay_return&r=success', 'fail_url' => $api . 'pay_return&r=fail', 'cancel_url' => $api . 'pay_return&r=cancel', 'ipn_url' => $api . 'pay_ipn',
                'cus_name' => mb_substr((string) ($s['nameEn'] ?? '') ?: (string) ($s['name'] ?? 'Student'), 0, 50), 'cus_email' => (string) ($settings['email'] ?? '') ?: 'noreply@example.com',
                'cus_add1' => 'Bangladesh', 'cus_city' => 'Bangladesh', 'cus_country' => 'Bangladesh', 'cus_phone' => (string) ($s['guardianPhone'] ?? '') ?: '01700000000',
                'shipping_method' => 'NO', 'num_of_item' => count($titles), 'product_name' => mb_substr(implode(', ', $titles), 0, 250), 'product_category' => 'Education', 'product_profile' => 'non-physical-goods',
                'value_a' => (string) ($s['studentId'] ?? ''),
            ]);
            if (!$r || ($r['status'] ?? '') !== 'SUCCESS' || empty($r['GatewayPageURL'])) {
                db()->prepare("UPDATE payments SET status = 'failed', info = ?, updated_at = ? WHERE tran_id = ?")->execute([json_encode(['init' => $r['failedreason'] ?? 'no response'], JSON_UNESCAPED_UNICODE), now_ms(), $tran]);
                fail('পেমেন্ট গেটওয়েতে সংযোগ করা যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 502);
            }
            out(['url' => $r['GatewayPageURL'], 'tranId' => $tran]);
        }

        // ------------------------------------------------------------- admin side
        case 'portal_accounts': {
            require_admin();
            out(db()->query('SELECT student_ref, sid, must_change, created_at, last_login FROM portal_users')->fetchAll());
        }
        case 'portal_reset': {
            require_admin();
            $ref = id_arg('studentRef');
            $s = doc_get('students', $ref);
            if ($s === null) fail('শিক্ষার্থী পাওয়া যায়নি', 404);
            $sid = trim((string) ($s['studentId'] ?? ''));
            if ($sid === '') fail('এই শিক্ষার্থীর স্টুডেন্ট আইডি নেই — আগে আইডি দিন');
            $other = db()->prepare('SELECT student_ref FROM portal_users WHERE sid = ? AND student_ref <> ?'); $other->execute([$sid, $ref]);
            if ($other->fetchColumn()) fail('এই স্টুডেন্ট আইডি অন্য শিক্ষার্থীর অ্যাকাউন্টে আছে', 409);
            $pw = new_password();
            $hash = password_hash($pw, PASSWORD_DEFAULT);
            if (portal_account($ref)) db()->prepare('UPDATE portal_users SET sid = ?, password_hash = ?, must_change = 1 WHERE student_ref = ?')->execute([$sid, $hash, $ref]);
            else db()->prepare('INSERT INTO portal_users (student_ref, sid, password_hash, must_change, created_at) VALUES (?, ?, ?, 1, ?)')->execute([$ref, $sid, $hash, now_ms()]);
            audit('portal_reset', 'students', $ref, $sid);
            out(['sid' => $sid, 'password' => $pw]);
        }
        case 'portal_disable': {
            require_admin();
            db()->prepare('DELETE FROM portal_users WHERE student_ref = ?')->execute([id_arg('studentRef')]);
            audit('portal_disable', 'students', id_arg('studentRef'));
            out(true);
        }
        case 'payments_log': {
            require_admin();
            $rows = db()->query('SELECT tran_id, student_ref, invoice_ids, amount, status, gateway, method, val_id, created_at, updated_at FROM payments ORDER BY created_at DESC LIMIT 500')->fetchAll();
            out(['rows' => $rows, 'gateway' => pay_cfg()['gateway'], 'sandbox' => pay_cfg()['sandbox']]);
        }
    }
}
