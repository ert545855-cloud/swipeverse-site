<?php
// Temporary deliverability test (key-protected). Will be removed.
declare(strict_types=1);
date_default_timezone_set('Europe/Istanbul');
require __DIR__ . '/mail-lib.php';
header('Content-Type: text/plain; charset=utf-8'); header('X-Robots-Tag: noindex');
if (!hash_equals('4712bea4dcc3fb63d40c4eb9a3f41f86d7322970a80a185ca6fe85c340f92e34', hash('sha256', (string)($_GET['k'] ?? '')))) { http_response_code(404); exit('Not found'); }
$cfg = sv_mail_config(); if (!$cfg) exit('not configured');
$text = "Merhaba,\n\nswipeverse.net iletişim formu üzerinden yeni bir talep geldi.\n\nAd soyad: Deneme Müşteri\nE-posta: deneme.musteri@gmail.com\nKonu: Web sitesi teklifi\n\nMesaj:\nMerhaba, kafemiz için menü ve rezervasyon bölümü olan bir web sitesi yaptırmak istiyoruz. Fiyat ve süre hakkında bilgi alabilir miyiz?\n\nSwipeVerse\nhttps://swipeverse.net\n";
$err = sv_smtp_send($cfg, 'info@swipeverse.net', 'Yeni talep: Web sitesi teklifi (' . date('H:i:s') . ')', $text, 'deneme.musteri@gmail.com', 'Deneme Musteri');
echo $err === null ? 'SENT' : 'ERR ' . $err;
