<?php
// SwipeVerse contact form -> info@swipeverse.net
declare(strict_types=1);
date_default_timezone_set('Europe/Istanbul');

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

$encode = static fn(string $s): string => '=?UTF-8?B?' . base64_encode($s) . '?=';
$mailSubject = $encode('SwipeVerse İletişim: ' . $subject);
$body = "swipeverse.net iletişim formundan yeni mesaj\n"
      . "----------------------------------------\n"
      . "Ad soyad : {$name}\n"
      . "E-posta  : {$email}\n"
      . "Konu     : {$subject}\n"
      . "Dil      : " . strtoupper($lang) . "\n"
      . "Tarih    : " . date('d.m.Y H:i') . "\n"
      . "----------------------------------------\n\n"
      . $message . "\n\n"
      . "----------------------------------------\n"
      . "Yanıtla'ya basarak doğrudan {$email} adresine cevap verebilirsin.\n";

// Hostinger rejects web-server mail that claims From: @swipeverse.net (SPF/DMARC mismatch),
// so the server's own sender address is kept and only the display name is set.
$serverFrom = (string)ini_get('sendmail_from');
$headers = [
    ($serverFrom !== '' ? 'From: ' . $encode('SwipeVerse Web Sitesi') . ' <' . $serverFrom . '>' : 'X-Sender-Name: SwipeVerse Web Sitesi'),
    'Reply-To: ' . $encode($name) . ' <' . $email . '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    'X-Mailer: SwipeVerse-Contact',
];

$sent = @mail(TO_EMAIL, $mailSubject, $body, implode("\r\n", $headers));

if ($sent) {
    $hits[] = $now;
    @file_put_contents($rlFile, json_encode(array_values($hits)), LOCK_EX);
    respond(true, 'ok', $isAjax, $back);
}
respond(false, 'send', $isAjax, $back);
