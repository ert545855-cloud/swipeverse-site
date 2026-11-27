<?php
// One-time setup: stores the SMTP password outside the web root, then locks itself.
declare(strict_types=1);
require __DIR__ . '/mail-lib.php';
const SETUP_KEY_HASH = 'd6601d750a5b57c8acaba32d1b9e0f2ab078a46449a26aecde37836f9ba3faf4';
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

$done = sv_mail_config() !== null;
$msg = ''; $ok = false;
if (!$done && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $key  = strtoupper(trim((string)($_POST['key'] ?? '')));
    $pass = (string)($_POST['pass'] ?? '');
    if (!hash_equals(SETUP_KEY_HASH, hash('sha256', $key))) {
        sleep(2); $msg = 'Kurulum kodu yanlış.';
    } elseif ($pass === '') {
        $msg = 'Şifre boş olamaz.';
    } else {
        $cfg = ['user' => 'info@swipeverse.net', 'pass' => $pass, 'host' => 'ssl://smtp.hostinger.com:465'];
        [$fp, $err] = sv_smtp_open($cfg);
        if (!$fp) {
            $msg = $err === 'auth' ? 'Şifre kabul edilmedi. info@swipeverse.net e-posta şifresini kontrol et.' : 'E-posta sunucusuna bağlanılamadı: ' . htmlspecialchars($err);
        } else {
            fwrite($fp, "QUIT\r\n"); fclose($fp);
            $php = "<?php\nreturn " . var_export($cfg, true) . ";\n";
            if (@file_put_contents(SV_MAIL_CONFIG, $php, LOCK_EX) === false) {
                $msg = 'Ayar dosyası kaydedilemedi.';
            } else {
                @chmod(SV_MAIL_CONFIG, 0600);
                $err = sv_smtp_send($cfg, 'info@swipeverse.net', 'SwipeVerse İletişim: Kurulum tamamlandı', "İletişim formu artık bu adrese mesaj gönderebiliyor.\n", 'info@swipeverse.net', 'SwipeVerse');
                $ok = true; $done = true;
                $msg = $err === null ? 'Kurulum tamamlandı! info@swipeverse.net kutuna bir deneme e-postası gönderildi.' : 'Şifre kaydedildi ama deneme e-postası gönderilemedi: ' . htmlspecialchars($err);
            }
        }
    }
}
if ($done && !$ok) { http_response_code(404); echo 'Not found'; exit; }
?><!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>E-posta kurulumu | SwipeVerse</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0718;color:#f4f1ff;font:16px/1.5 system-ui,sans-serif;padding:20px}
.c{width:100%;max-width:420px;background:#170e30;border:1px solid #3d2a6a;border-radius:20px;padding:26px;display:grid;gap:14px}
h1{margin:0;font-size:1.4rem}p{margin:0;color:#b3acd0;font-size:.95rem}label{display:grid;gap:6px;font-weight:600;font-size:.9rem}
input{font:inherit;color:#fff;background:#0b0718;border:1px solid #3d2a6a;border-radius:12px;padding:12px}
button{font:inherit;font-weight:700;color:#fff;border:0;border-radius:999px;padding:14px;background:linear-gradient(100deg,#ff9a1f,#ff3d9a,#e13cff);cursor:pointer}
.m{padding:12px;border-radius:12px;background:<?= $ok ? '#0f3b2a' : '#3b0f1f' ?>;color:<?= $ok ? '#7cf0b8' : '#ff9ab0' ?>;font-weight:600}</style></head><body>
<div class="c"><h1>İletişim formu e-posta kurulumu</h1>
<?php if ($msg): ?><div class="m"><?= $msg ?></div><?php endif; ?>
<?php if (!$ok): ?>
<p>info@swipeverse.net e-posta hesabının şifresini gir. Şifre önce denenir, sonra web klasörünün dışında güvenli bir dosyaya kaydedilir ve bu sayfa kapanır.</p>
<form method="post" class="c" style="padding:0;border:0;background:none">
<label>Kurulum kodu<input name="key" autocomplete="off" required></label>
<label>info@swipeverse.net şifresi<input name="pass" type="password" autocomplete="current-password" required></label>
<button type="submit">Kaydet ve test et</button></form>
<?php endif; ?></div></body></html>
