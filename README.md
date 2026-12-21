# Yelkıran

Three.js ile hazırlanmış, Türkçe bir ejderha uçuş oyunu. Süvarini ve ejderhanı özelleştir, dağların arasında süzül veya süreye karşı uç.

![Köz ve süvarisi gün doğumunda körfezin üzerinde](docs/gun-dogumu.png)

## Yerelde çalıştırma

PHP 8.2 veya üzeri kurulu bir bilgisayarda proje dizininden çalıştırın.

```sh
php -S 127.0.0.1:8173 router.php
```

[Oyunu aç](http://127.0.0.1:8173/). Tarayıcıda WebGL etkin olmalı. Three.js r128 ve PeerJS 1.5.4 dosyaları lisanslarıyla birlikte `vendor/` dizinindedir.

## Ejderhalar ve ultiler

Seçim ekranında oklarla türler arasında geçiş yapın. Her türün başı, kanatları, kuyruğu ve renkleri ortak bir iskelet üzerinde üretilir. Ulti ilk kalkıştan önce hazırdır ve kullandıktan 22 saniye sonra yenilenir. Telefonda ekrandaki ulti adına dokunun.

| Tür | Ulti | Etki |
| --- | --- | --- |
| Köz | Alev yelpazesi | Öne doğru 7 ateş topu |
| Kırağı | Buz fanusu | 6 saniye hasar koruması |
| Yıldırım | Şimşek adımı | 160 m ileri sıçrama |
| Filiz | Can çiçeği | 8 saniyede en fazla 64 can |
| Bora | Kasırga | 5 saniye kesintisiz turbo |
| Obsidyen | Taş yağmuru | Öndeki alana 5 göktaşı |
| Şafak | Işık çekimi | 8 saniye boyunca 85 m içindeki halkaları toplama |
| Girdap | Gelgit | 4 saniye boyunca 65 m içindeki rakip atışlarını söndürme ve her atıştan 25 enerji |
| Diken | Diken çemberi | Her yöne toplam 12 ateş topu |
| Ayaz | Ay sıçrayışı | Kalkış ve 80 m ek yükseliş |

## Uçuşlar

- **Serbest uçuş** sırasında süre sınırı yoktur.
- **Zamana karşı** modunda kalkıştan itibaren havada 1 km yol alın.
- **Halka avı** için 5 halkadan geçin. Ateşle vurulan veya ultiyle çekilen halkalar puan verir, görev sayacını artırmaz.

Kişisel süreler ve görünüm tarayıcıda saklanır. Halka 5, ağaç 3, rakip düşürme 20 puandır.

| Tuş | İşlev |
| --- | --- |
| Boşluk | Kalkış ve turbo |
| W / S | Tırmanış ve dalış, yerde ileri ve geri |
| A / D | Dönüş |
| E veya sol tık | Ateş |
| Q | Ulti |
| C | Fareyle yönlendirme |
| M / F / P | Ses, tam ekran, duraklatma |

Telefonda sol çubukla yön verin. Kalkış için Gaz düğmesine dokunun.

## Gökyüzü

Gün döngüsü yaklaşık 5 dakika 20 saniye sürer. Gün doğumu, öğle, gün batımı ve gece seçenekleri ışığı sabitler. Su, arazinin ve gökyüzünün yansımasını ikinci bir kamerayla iki karede bir günceller.

![Obsidyen ve süvarisi gün batımında](docs/gun-batimi.png)

## Tarayıcı testleri

Yerel sunucu ve Chrome açıkken proje dizininde çalıştırın. Testler skor ve konum isteklerini yerelde taklit eder.

```sh
npm install --no-save --package-lock=false playwright-core@1.66.1
node tests/game.mjs
node tests/duel.mjs
```

## Veri ve bağlantı

Yerelde aynı adresi iki sekmede açarak çok oyunculu uçuşu deneyebilirsiniz. Yerel adreslerde PeerJS bulut bağlantısı kapalıdır. Diğer alan adlarında WebRTC ve yedek HTTP eşitlemesi kullanılır. Özel TURN sunucusu yapılandırılmamıştır.

PHP, yazılabilir bir `data/` dizininde `scores.jsonl` dosyasını oluşturur. Sıralama aynı adla oynanan uçuşların puanlarını toplar. Skor olayları oyuncu cihazında üretilir ve sunucuda oyun simülasyonuyla doğrulanmaz.

`router.php` yalnızca yerel PHP sunucusu içindir. Başka bir sunucu kullanırken `data/`, yedekler ve gizli dosyalara doğrudan HTTP erişimini kapatın.
