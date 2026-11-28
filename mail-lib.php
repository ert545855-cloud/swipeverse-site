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

// ---- Direct delivery into the info@ inbox (IMAP APPEND), set up via setup-inbox.php ----
const SV_INBOX_CONFIG = __DIR__ . '/../.swipeverse-inbox.php';

function sv_inbox_config(): ?array {
    if (!is_file(SV_INBOX_CONFIG)) return null;
    $cfg = include SV_INBOX_CONFIG;
    return is_array($cfg) && !empty($cfg['user']) && !empty($cfg['pass']) ? $cfg : null;
}

/** Opens an authenticated IMAP session. Returns [socket, null] or [null, error]. */
function sv_imap_open(array $cfg): array {
    $host = $cfg['host'] ?? 'ssl://imap.hostinger.com:993';
    $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
    $fp = @stream_socket_client($host, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) return [null, "connect: $errstr"];
    stream_set_timeout($fp, 20);
    $greet = fgets($fp, 2048);
    if ($greet === false || !str_starts_with($greet, '* OK')) { fclose($fp); return [null, 'greeting']; }
    fwrite($fp, 'a1 AUTHENTICATE PLAIN ' . base64_encode("\0" . $cfg['user'] . "\0" . $cfg['pass']) . "\r\n");
    [$ok] = sv_imap_wait($fp, 'a1');
    if (!$ok) { fclose($fp); return [null, 'auth']; }
    return [$fp, null];
}

function sv_imap_wait($fp, string $tag): array {
    while (($line = fgets($fp, 4096)) !== false) {
        if (str_starts_with($line, "$tag ")) return [str_starts_with($line, "$tag OK"), trim($line)];
    }
    return [false, 'eof'];
}

/** Saves a message (unread) into the mailbox INBOX. Returns null on success. */
function sv_imap_append(array $cfg, string $message): ?string {
    [$fp, $err] = sv_imap_open($cfg);
    if (!$fp) return $err;
    $message = preg_replace("/\r?\n/", "\r\n", $message);
    fwrite($fp, 'a2 APPEND INBOX {' . strlen($message) . "}\r\n");
    $cont = fgets($fp, 2048);
    if ($cont === false || $cont[0] !== '+') { fclose($fp); return 'append: ' . trim((string)$cont); }
    fwrite($fp, $message . "\r\n");
    [$ok, $resp] = sv_imap_wait($fp, 'a2');
    fwrite($fp, "a3 LOGOUT\r\n");
    fclose($fp);
    return $ok ? null : "append: $resp";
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

function sv_hdr(string $s): string {
    return preg_match('/[^\x20-\x7E]/', $s) ? mb_encode_mimeheader($s, 'UTF-8', 'Q', "\r\n") : $s;
}

/** Builds a clean multipart (text + HTML) message. */
function sv_build_message(string $from, string $to, string $subject, string $text, string $html, string $replyEmail, string $replyName): string {
    $b = 'sv' . bin2hex(random_bytes(10));
    $qp = static fn(string $s): string => quoted_printable_encode(str_replace(["\r\n", "\n"], ["\n", "\r\n"], $s));
    $reply = preg_match('/^[A-Za-z0-9 .\-]+$/', $replyName) ? "\"$replyName\" <$replyEmail>" : sv_hdr($replyName) . " <$replyEmail>";
    $h = [
        'Date: ' . date('r'),
        "From: SwipeVerse <$from>",
        "To: $to",
        'Subject: ' . sv_hdr($subject),
        "Reply-To: $reply",
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@swipeverse.net>',
        'MIME-Version: 1.0',
        'Content-Language: tr',
        "Content-Type: multipart/alternative; boundary=\"$b\"",
    ];
    return implode("\r\n", $h) . "\r\n\r\n"
        . "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n" . $qp($text) . "\r\n"
        . "--$b\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n" . $qp($html) . "\r\n"
        . "--$b--";
}

function sv_smtp_send(array $cfg, string $to, string $subject, string $text, string $replyEmail, string $replyName, string $html = ''): ?string {
    [$fp, $err] = sv_smtp_open($cfg);
    if (!$fp) return $err;
    $from = $cfg['user'];
    if ($html === '') $html = '<p>' . nl2br(htmlspecialchars($text, ENT_QUOTES, 'UTF-8')) . '</p>';
    $data = sv_build_message($from, $to, $subject, $text, $html, $replyEmail, $replyName);
    // dot-stuffing
    $data = preg_replace('/^\./m', '..', $data);
    foreach ([["MAIL FROM:<$from>", 250], ["RCPT TO:<$to>", 250], ['DATA', 354], [$data . "\r\n.", 250]] as [$cmd, $want]) {
        fwrite($fp, $cmd . "\r\n");
        [$code, $resp] = sv_smtp_read($fp);
        if ($code !== $want) { fclose($fp); return "smtp $code $resp"; }
    }
    fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return null;
}
