<?php
// One-time setup: stores the info@ mailbox password outside the web root so contact
// form messages are saved straight into the info@ inbox. Locks itself afterwards.
declare(strict_types=1);
date_default_timezone_set('Europe/Istanbul');
require __DIR__ . '/mail-lib.php';
const SETUP_KEY_HASH = '3bf9f3f076c8192781ae669622295dd9594596c6d99f0c52953ca59f99f0c0d5';
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

$done = sv_inbox_config() !== null;
$msg = ''; $ok = false;
if (!$done && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $key  = strtoupper(trim((string)($_POST['key'] ?? '')));
    $pass = (string)($_POST['pass'] ?? '');
    if (!hash_equals(SETUP_KEY_HASH, hash('sha256', $key))) {
        sleep(2); $msg = 'Kurulum kodu yanlış.';
    } elseif ($pass === '') {
        $msg = 'Şifre boş olamaz.';
    } else {
        $cfg = ['user' => 'info@swipeverse.net', 'pass' => $pass, 'host' => 'ssl://imap.hostinger.com:993'];
        [$fp, $err] = sv_imap_open($cfg);
        if (!$fp) {
            $msg = $err === 'auth' ? 'Şifre kabul edilmedi. info@swipeverse.net şifresini kontrol et.' : 'E-posta sunucusuna bağlanılamadı: ' . htmlspecialchars($err);
        } else {
            fwrite($fp, "a9 LOGOUT\r\n"); fclose($fp);
            if (@file_put_contents(SV_INBOX_CONFIG, "<?php\nreturn " . var_export($cfg, true) . ";\n", LOCK_EX) === false) {
                $msg = 'Ayar dosyası kaydedilemedi.';
            } else {
                @chmod(SV_INBOX_CONFIG, 0600);
                $text = "Merhaba,\n\nİletişim formu kurulumu tamamlandı. Siteden gelen talepler artık doğrudan bu gelen kutusuna düşecek.\n\nSwipeVerse\nhttps://swipeverse.net\n";
                $test = sv_build_message('talep@swipeverse.net', 'info@swipeverse.net', 'Yeni talep: Kurulum tamamlandı', $text, '<p>' . nl2br(htmlspecialchars($text)) . '</p>', 'talep@swipeverse.net', 'SwipeVerse');
                $err = sv_imap_append($cfg, $test);
                $ok = true; $done = true;
                $msg = $err === null ? 'Kurulum tamamlandı! Gelen Kutusu\'na "Yeni talep: Kurulum tamamlandı" mesajı eklendi.' : 'Şifre kaydedildi ama deneme mesajı eklenemedi: ' . htmlspecialchars($err);
            }
        }
    }
}
if ($done && !$ok) { http_response_code(404); echo 'Not found'; exit; }
?><!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Gelen kutusu kurulumu | SwipeVerse</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0718;color:#f4f1ff;font:16px/1.5 system-ui,sans-serif;padding:20px}
.c{width:100%;max-width:420px;background:#170e30;border:1px solid #3d2a6a;border-radius:20px;padding:26px;display:grid;gap:14px}
h1{margin:0;font-size:1.4rem}p{margin:0;color:#b3acd0;font-size:.95rem}label{display:grid;gap:6px;font-weight:600;font-size:.9rem}
input{font:inherit;color:#fff;background:#0b0718;border:1px solid #3d2a6a;border-radius:12px;padding:12px}
button{font:inherit;font-weight:700;color:#fff;border:0;border-radius:999px;padding:14px;background:linear-gradient(100deg,#ff9a1f,#ff3d9a,#e13cff);cursor:pointer}
.m{padding:12px;border-radius:12px;background:<?= $ok ? '#0f3b2a' : '#3b0f1f' ?>;color:<?= $ok ? '#7cf0b8' : '#ff9ab0' ?>;font-weight:600}</style></head><body>
<div class="c"><h1>Gelen kutusu kurulumu</h1>
<?php if ($msg): ?><div class="m"><?= $msg ?></div><?php endif; ?>
<?php if (!$ok): ?>
<p>info@swipeverse.net hesabının şifresini gir. Şifre önce denenir, sonra web klasörünün dışında güvenli bir dosyaya kaydedilir ve bu sayfa kapanır.</p>
<form method="post" class="c" style="padding:0;border:0;background:none">
<label>Kurulum kodu<input name="key" autocomplete="off" required></label>
<label>info@swipeverse.net şifresi<input name="pass" type="password" autocomplete="current-password" required></label>
<button type="submit">Kaydet ve test et</button></form>
<?php endif; ?></div></body></html>
