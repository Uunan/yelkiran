# Yelkıran

Three.js ile hazırlanmış, Türkçe bir ejderha uçuş oyunu. Süvarini ve ejderhanı özelleştir, dağların arasında süzül veya süreye karşı uç.

## Yerelde çalıştırma

PHP 8.2 veya üzeri kurulu bir bilgisayarda proje dizininden çalıştırın.

```sh
php -S 127.0.0.1:8173 router.php
```

[Oyunu aç](http://127.0.0.1:8173/). Tarayıcıda WebGL etkin olmalı. Three.js r128 ve PeerJS 1.5.4 dosyaları lisanslarıyla birlikte `vendor/` dizinindedir.

## Uçuşlar

- **Serbest uçuş** sırasında süre sınırı yoktur.
- **Zamana karşı** modunda kalkıştan itibaren havada 1 km yol alın.
- **Halka avı** için 5 halkadan geçin. Ateşle vurulan halkalar puan verir, görev sayacını artırmaz.

Kişisel süreler ve görünüm tarayıcıda saklanır. Halka 5, ağaç 3, rakip düşürme 20 puandır.

| Tuş | İşlev |
| --- | --- |
| Boşluk | Kalkış ve turbo |
| W / S | Tırmanış ve dalış, yerde ileri ve geri |
| A / D | Dönüş |
| E veya sol tık | Ateş |
| C | Fareyle yönlendirme |
| M / F / P | Ses, tam ekran, duraklatma |

Telefonda sol çubukla yön verin. Kalkış için Gaz düğmesine dokunun.

## Veri ve bağlantı

Yerelde aynı adresi iki sekmede açarak çok oyunculu uçuşu deneyebilirsiniz. Yerel adreslerde PeerJS bulut bağlantısı kapalıdır. Diğer alan adlarında WebRTC ve yedek HTTP eşitlemesi kullanılır. Özel TURN sunucusu yapılandırılmamıştır.

PHP, yazılabilir bir `data/` dizininde `scores.jsonl` dosyasını oluşturur. Sıralama aynı adla oynanan uçuşların puanlarını toplar. Skor olayları oyuncu cihazında üretilir ve sunucuda oyun simülasyonuyla doğrulanmaz.

`router.php` yalnızca yerel PHP sunucusu içindir. Başka bir sunucu kullanırken `data/`, yedekler ve gizli dosyalara doğrudan HTTP erişimini kapatın.
