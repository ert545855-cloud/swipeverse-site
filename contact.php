<?php
// SwipeVerse contact form -> info@swipeverse.net
declare(strict_types=1);
date_default_timezone_set('Europe/Istanbul');
require __DIR__ . '/mail-lib.php';

const TO_EMAIL   = 'info@swipeverse.net';
const RATE_LIMIT = 5;      // max messages
const RATE_WINDOW = 3600;  // per hour, per IP

$isAjax = (($_SERVER['HTTP_ACCEPT'] ?? '') !== '' && str_contains($_SERVER['HTTP_ACCEPT'], 'application/json'));
$lang = (($_POST['lang'] ?? '') === 'en') ? 'en' : 'tr';
$back = $lang === 'en' ? '/en/contact/' : '/contact/';

function respond(bool $ok, string $code, bool $isAjax, string $back): void {
    if ($isAjax) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code($ok ? 200 : ($code === 'rate' ? 429 : 400));
        echo json_encode(['ok' => $ok, 'code' => $code]);
    } else {
        header('Location: ' . $back . '?' . ($ok ? 'sent=1' : 'error=' . rawurlencode($code)) . '#form-h', true, 303);
    }
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Location: /contact/', true, 302);
    exit;
}

// Honeypot: real visitors never fill this hidden field.
if (trim((string)($_POST['website'] ?? '')) !== '') {
    respond(true, 'ok', $isAjax, $back);
}

$clean = static function (string $v, int $max): string {
    $v = str_replace(["\r\n", "\r"], "\n", $v);
    $v = preg_replace('/[^\P{C}\n\t]/u', '', $v) ?? '';
    return mb_substr(trim($v), 0, $max);
};
$oneLine = static fn(string $v): string => trim(preg_replace('/[\r\n]+/', ' ', $v) ?? '');

$name    = $oneLine($clean((string)($_POST['name'] ?? ''), 120));
$email   = $oneLine($clean((string)($_POST['email'] ?? ''), 254));
$subject = $oneLine($clean((string)($_POST['subject'] ?? ''), 120));
$message = $clean((string)($_POST['message'] ?? ''), 4000);

if ($name === '' || $subject === '' || mb_strlen($message) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(false, 'invalid', $isAjax, $back);
}

// Simple per-IP rate limit stored in the temp dir.
$ip = $_SERVER['REMOTE_ADDR'] ?? '0';
$rlFile = rtrim(sys_get_temp_dir(), '/') . '/sv_contact_' . hash('sha256', $ip) . '.json';
$now = time();
$hits = [];
if (is_file($rlFile)) {
    $hits = array_filter((array)json_decode((string)@file_get_contents($rlFile), true), static fn($t) => is_int($t) && $t > $now - RATE_WINDOW);
}
if (count($hits) >= RATE_LIMIT) {
    respond(false, 'rate', $isAjax, $back);
}

$text = "Merhaba,\n\nswipeverse.net iletişim formu üzerinden yeni bir talep geldi.\n\n"
      . "Ad soyad: {$name}\n"
      . "E-posta: {$email}\n"
      . "Konu: {$subject}\n"
      . "Tarih: " . date('d.m.Y H:i') . "\n\n"
      . "Mesaj:\n{$message}\n\n"
      . "Bu e-postayı yanıtlayarak doğrudan {$name} ile iletişime geçebilirsin.\n\n"
      . "SwipeVerse\nhttps://swipeverse.net\n";
$e = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
$html = '<!doctype html><html lang="tr"><body style="margin:0;padding:24px;background:#f4f2fa;font-family:Arial,Helvetica,sans-serif;color:#1d1530">'
      . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">'
      . '<tr><td style="background:#160b30;padding:18px 24px;color:#ffffff;font-size:18px;font-weight:bold">SwipeVerse &middot; Yeni talep</td></tr>'
      . '<tr><td style="padding:24px;font-size:15px;line-height:1.6">'
      . '<p style="margin:0 0 16px">Merhaba, swipeverse.net iletişim formu üzerinden yeni bir talep geldi.</p>'
      . '<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;margin-bottom:16px">'
      . '<tr><td style="padding:4px 16px 4px 0;color:#6b6385">Ad soyad</td><td style="padding:4px 0"><b>' . $e($name) . '</b></td></tr>'
      . '<tr><td style="padding:4px 16px 4px 0;color:#6b6385">E-posta</td><td style="padding:4px 0">' . $e($email) . '</td></tr>'
      . '<tr><td style="padding:4px 16px 4px 0;color:#6b6385">Konu</td><td style="padding:4px 0">' . $e($subject) . '</td></tr>'
      . '<tr><td style="padding:4px 16px 4px 0;color:#6b6385">Tarih</td><td style="padding:4px 0">' . date('d.m.Y H:i') . '</td></tr></table>'
      . '<div style="background:#f4f2fa;border-radius:10px;padding:14px 16px;white-space:pre-wrap">' . nl2br($e($message)) . '</div>'
      . '<p style="margin:16px 0 0;color:#6b6385;font-size:13px">Bu e-postayı yanıtlayarak doğrudan ' . $e($name) . ' ile iletişime geçebilirsin.</p>'
      . '</td></tr><tr><td style="padding:14px 24px;border-top:1px solid #eee;font-size:12px;color:#8a83a3">SwipeVerse &middot; swipeverse.net</td></tr></table></body></html>';

$sent = false;
// 1) Preferred: save straight into the info@ inbox.
$inbox = sv_inbox_config();
if ($inbox !== null) {
    $msg = sv_build_message('talep@swipeverse.net', TO_EMAIL, 'Yeni talep: ' . $subject, $text, $html, $email, $name);
    $err = sv_imap_append($inbox, $msg);
    if ($err !== null) error_log('SwipeVerse contact IMAP error: ' . $err);
    $sent = $err === null;
}
// 2) Fallback: send by SMTP from talep@.
if (!$sent && ($cfg = sv_mail_config()) !== null) {
    $err = sv_smtp_send($cfg, TO_EMAIL, 'Yeni talep: ' . $subject, $text, $email, $name, $html);
    if ($err !== null) error_log('SwipeVerse contact SMTP error: ' . $err);
    $sent = $err === null;
}

if ($sent) {
    $hits[] = $now;
    @file_put_contents($rlFile, json_encode(array_values($hits)), LOCK_EX);
    respond(true, 'ok', $isAjax, $back);
}
respond(false, 'send', $isAjax, $back);
