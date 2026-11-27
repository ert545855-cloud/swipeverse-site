<?php
// Temporary deliverability test (key-protected). Will be removed.
declare(strict_types=1);
date_default_timezone_set('Europe/Istanbul');
require __DIR__ . '/mail-lib.php';
header('Content-Type: text/plain; charset=utf-8'); header('X-Robots-Tag: noindex');
if (!hash_equals('fb30feaf2c3d7d4fdaf1262e5ffdd539ae2ac1eb67c64b22ea69ab5cf16d1844', hash('sha256', (string)($_GET['k'] ?? '')))) { http_response_code(404); exit('Not found'); }
$cfg = sv_mail_config(); if (!$cfg) exit('not configured');
$text = "Merhaba,\n\nswipeverse.net iletişim formu üzerinden yeni bir talep geldi.\n\nAd soyad: Deneme Müşteri\nE-posta: deneme.musteri@gmail.com\nKonu: Test talebi\n\nMesaj:\nBu, iletişim formunun gelen kutusuna ulaşıp ulaşmadığını kontrol etmek için gönderilen bir test mesajıdır.\n\nSwipeVerse\nhttps://swipeverse.net\n";
$err = sv_smtp_send($cfg, 'info@swipeverse.net', 'Yeni talep: Test talebi (' . date('H:i') . ')', $text, 'deneme.musteri@gmail.com', 'Deneme Musteri');
echo $err === null ? 'SENT' : 'ERR ' . $err;
