# Yelkıran

Three.js ile hazırlanmış, Türkçe bir ejderha uçuş oyunu. Süvarini ve ejderhanı özelleştir, dağların arasında süzül veya süreye karşı uç.

![Köz ve süvarisi gün doğumunda körfezin üzerinde](docs/gun-dogumu.png)

## Yerelde çalıştırma

PHP 8.2 veya üzeri kurulu bir bilgisayarda proje dizininden çalıştırın.

```sh
php -S 127.0.0.1:8173 router.php
```

[Oyunu aç](http://127.0.0.1:8173/). Tarayıcıda WebGL etkin olmalı. Three.js r128 ve PeerJS 1.5.4 dosyaları lisanslarıyla birlikte `vendor/` dizinindedir.

## Ejderhalar, atışlar ve ultiler

Seçim ekranında oklarla 10 tür arasında geçiş yapın. Her türün boyutu (`0,64×` – `1,52×`), azami hızı, çevikliği, boyun/baş oranı, normal element atışı, **atışın havadaki gidiş hareketi** ve kendine özgü ulti animasyonu farklıdır. Normal atışlar ejderhanın uçuş hızını devralır; türe göre S-kıvrımı, tirbuşon gibi dolanma, keskin zikzak, sekiz çizme, ağır havan parabolü, ivmelenen kamçı, geniş hilal yayı veya lazer gibi dümdüz ışık hüzmesi şeklinde ilerler ve araziyle su yüzeyini kendi renginde aydınlatır. Renk paletindeki **Göz & iz** seçimi gözleri ve gövdedeki parlayan izleri renklendirir; atış rengi ve hareketi seçilen türe bağlıdır.

Ulti ilk kalkıştan önce hazırdır ve kullandıktan 22 saniye sonra yenilenir. Telefonda ekrandaki ulti adına dokunun.

| Tür | Boyut / Yapı | Normal Atış ve Gidiş Hareketi | Ulti | Etki |
| --- | --- | --- | --- | --- |
| Köz | 1,00× · Orta | Kor kuyruğu · S-kıvrımlı savrulan alev | Alev yelpazesi | Ağızda ısınan kor ve öne doğru 7 alev atışı |
| Kırağı | 1,24× · İri | Buz mızrağı · Gergin ve düz buz hattı | Buz fanusu | Örülüp süre sonunda çatlayan buz kabuğuyla 6 saniye hasar koruması |
| Yıldırım | 0,64× · Minik | Çatal şimşek · Keskin köşeli zikzak ark | Şimşek adımı | Çatallı şimşek ve ardıl görüntülerle 160 m ileri sıçrama |
| Filiz | 0,82× · Küçük | Yaprak oku · Havada sekiz (∞) çizen süzülüş | Can çiçeği | Kanat köklerinden sarılan sarmaşıklar ve açılan yapraklarla 8 saniyede 64 can |
| Bora | 0,73× · Hafif | Rüzgâr burgusu · Dolana dolana giden 360° burgu | Kasırga | Kanat vuruşlarıyla uzayan hava tüneli ve 5 saniye kesintisiz turbo |
| Obsidyen | 1,52× · Dev | Lav çekirdeği · Yukarı dikilip ağır düşen havan yayı | Taş yağmuru | Öndeki 5 noktaya göktaşı yağmuru, çatlayan kaya ve kül |
| Şafak | 1,16× · Heybetli | Güneş çarkı · Lazer gibi dümdüz ve çok hızlı ışık hüzmesi | Işık çekimi | 8 saniye boyunca 85 m içindeki halkaları altın ışık yollarıyla toplama |
| Girdap | 1,10× · Uzun | Çift akıntı · Dalgalanıp dolanarak akan su sarmalı | Gelgit | 4 saniye boyunca 65 m içindeki rakip atışlarını su sarmallarıyla söndürüp +25 enerji alma |
| Diken | 0,91× · Çevik | Dikenli ok · Yandan açılıp ivmelenerek kilitlenen kamçı | Diken çemberi | Sırttan açılıp 12 yöne saçılan dikenli atışlar |
| Ayaz | 1,33× · Büyük | Ay hilali · Geniş hilal/bumerang yayı çizen ay ışığı | Ay sıçrayışı | Aşağıda kalan hilal ve dağılan yıldız iziyle kalkış + 80 m yükseliş |

## Uçuşlar ve fizik

- **Serbest uçuş** sırasında süre sınırı yoktur.
- **Zamana karşı** modunda kalkıştan itibaren havada 1 km yol alın.
- **Halka avı** için 5 halkadan geçin. Ateşle vurulan veya ultiyle çekilen halkalar puan verir, görev sayacını artırmaz.
- **Kanat vuruşlu turbo**: Turbo basılıyken her kanat indirişinde hız basamaklı olarak artar, kanat yukarı gelirken kazanılan hız korunur.

Kişisel süreler ve görünüm tarayıcıda saklanır. Halka 5, ağaç 3, rakip düşürme 20 puandır.

| Tuş | İşlev |
| --- | --- |
| Boşluk / Shift | Kalkış ve turbo |
| W / S | Tırmanış ve dalış, yerde ileri ve geri |
| A / D | Dönüş |
| E veya sol tık | Ateş |
| Q | Ulti |
| C | Fareyle yönlendirme |
| M / F / P | Ses, tam ekran, duraklatma |

Telefonda sol çubukla yön verin. Kalkış için Gaz düğmesine dokunun.

## Gökyüzü ve çizim

Gün döngüsü yaklaşık 5 dakika 20 saniye sürer. Gün doğumu, öğle, gün batımı ve gece seçenekleri ışığı sabitler. Su, arazinin ve gökyüzünün yansımasını ikinci bir kamerayla iki karede bir günceller. Yakındaki ve orta mesafedeki ağaçlar arazi üzerine gerçek zamanlı güneş ve ay gölgesi düşürür; uzaktaki ağaçlar düşük üçgenli toplu (instanced LOD) geometriyle çizilir ve duraklatma ekranında gereksiz 3B çizim durdurulur.

![Obsidyen ve süvarisi gün batımında](docs/gun-batimi.png)

## Tarayıcı testleri

Yerel sunucu ve Chrome açıkken proje dizininde çalıştırın. Testler skor ve konum isteklerini yerelde taklit eder.

```sh
npm install --no-save --package-lock=false playwright-core@1.66.1
node tests/game.mjs
node tests/duel.mjs
```

## Veri ve çevrimiçi ortak havuz

Canlı yayında ([yelkiran.ugurhancolak5544.workers.dev](https://yelkiran.ugurhancolak5544.workers.dev/) veya herhangi bir alan adında) siteyi açan oyuncular menü ekranındayken 6 yuvalı WebRTC işaretçi havuzuna (`yelkiran-pool-*`) otomatik bağlanır. Uçuşa başlayan yeni süvari, gökyüzündeki aktif süvarilerin arkasına doğar; ağ gecikmelerine karşı tekil atış kimlikli isabet doğrulaması ve çok sekmeli/çok eşli röle (TTL-2 mesh relay) çalışır. Yerelde (`127.0.0.1` / `localhost`) aynı adresi iki sekmede açarak çok oyunculu uçuşu deneyebilirsiniz.

PHP, yazılabilir bir `data/` dizininde `scores.jsonl` dosyasını oluşturur. Sıralama aynı adla oynanan uçuşların puanlarını toplar. Skor olayları oyuncu cihazında üretilir ve sunucuda oyun simülasyonuyla doğrulanmaz.

`router.php` yalnızca yerel PHP sunucusu içindir. Başka bir sunucu kullanırken `data/`, yedekler ve gizli dosyalara doğrudan HTTP erişimini kapatın.
