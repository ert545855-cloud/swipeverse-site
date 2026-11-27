<?php
// Minimal authenticated SMTP sender for the SwipeVerse contact form.
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) { http_response_code(404); exit; }

const SV_MAIL_CONFIG = __DIR__ . '/../.swipeverse-mail.php';

function sv_mail_config(): ?array {
    if (!is_file(SV_MAIL_CONFIG)) return null;
    $cfg = include SV_MAIL_CONFIG;
    return is_array($cfg) && !empty($cfg['user']) && !empty($cfg['pass']) ? $cfg : null;
}

/** Opens an authenticated SMTP session. Returns [socket, null] or [null, error]. */
function sv_smtp_open(array $cfg): array {
    $host = $cfg['host'] ?? 'ssl://smtp.hostinger.com:465';
    $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
    $fp = @stream_socket_client($host, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) return [null, "connect: $errstr"];
    stream_set_timeout($fp, 20);
    $steps = [
        [null, 220],
        ['EHLO swipeverse.net', 250],
        ['AUTH LOGIN', 334],
        [base64_encode($cfg['user']), 334],
        [base64_encode($cfg['pass']), 235],
    ];
    foreach ($steps as [$cmd, $want]) {
        if ($cmd !== null) fwrite($fp, $cmd . "\r\n");
        [$code, $text] = sv_smtp_read($fp);
        if ($code !== $want) { fclose($fp); return [null, $want === 235 ? 'auth' : "smtp $code $text"]; }
    }
    return [$fp, null];
}

function sv_smtp_read($fp): array {
    $text = '';
    while (($line = fgets($fp, 1024)) !== false) {
        $text .= $line;
        if (strlen($line) < 4 || $line[3] === ' ') break;
    }
    return [(int)substr($text, 0, 3), trim($text)];
}

function sv_smtp_send(array $cfg, string $to, string $subject, string $body, string $replyEmail, string $replyName): ?string {
    [$fp, $err] = sv_smtp_open($cfg);
    if (!$fp) return $err;
    $from = $cfg['user'];
    $enc = static fn(string $s): string => '=?UTF-8?B?' . base64_encode($s) . '?=';
    $headers = [
        'Date: ' . date('r'),
        'From: ' . $enc('SwipeVerse Web Sitesi') . " <$from>",
        "To: <$to>",
        'Subject: ' . $enc($subject),
        'Reply-To: ' . $enc($replyName) . " <$replyEmail>",
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@swipeverse.net>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
    ];
    $data = implode("\r\n", $headers) . "\r\n\r\n" . chunk_split(base64_encode($body), 76, "\r\n");
    foreach ([["MAIL FROM:<$from>", 250], ["RCPT TO:<$to>", 250], ['DATA', 354], [$data . "\r\n.", 250]] as [$cmd, $want]) {
        fwrite($fp, $cmd . "\r\n");
        [$code, $text] = sv_smtp_read($fp);
        if ($code !== $want) { fclose($fp); return "smtp $code $text"; }
    }
    fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return null;
}
