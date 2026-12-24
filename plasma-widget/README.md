# YKS Geri Sayım — KDE Plasma 6 widget'ı

Çalışma Defteri masaüstü uygulamasının YKS geri sayımını KDE Plasma 6 masaüstüne
ve paneline taşıyan yerel bir **Plasmoid**'tir. Sınav tarihini uygulamanın
SQLite veritabanından okur; **tek doğruluk kaynağı uygulamadır**, widget kendi
kopyasını tutmaz.

- Masaüstünde: yalnızca geri sayım kartı — `TYT'YE KALAN` etiketi, büyük gün
  sayısı ve sınav tarihi. Plasma'nın widget çerçevesi çizilmez; kart doğrudan
  masaüstünde durur.
- Kart, widget'ın boyutuna uyum sağlar: Plasma'nın yerleşik tutamaçlarıyla
  büyütülüp küçültülebilir; kart bu alanı doldurur ve içerik (yazı, boşluk,
  hizalama) orantılı olarak ölçeklenir. Doğal boyutta görünüm değişmez.
- Kartın her parçası (etiket, gün sayısı, "gün" yazısı, tarih) ayrı ayrı
  gizlenebilir; etiket metni serbestçe değiştirilebilir.
- Arka plan modu (opak / yarı saydam / şeffaf / blur), opaklık, blur yoğunluğu,
  aksan ve arka plan/metin renkleri ile tipografi ve boyutlar ayarlanabilir.
- Kartın çevresine şeffaf boşluk (yatay/dikey) eklenebilir; bu alan hiçbir şey
  tarafından boyanmaz, yalnızca nefes payı verir.
- Panelde: kompakt görünüm; yatay/dikey panele uyum sağlar, tıklayınca genişler.
  Küçük takvim simgesi isteğe bağlı olarak gizlenebilir.
- Uygulama kapalıyken de çalışır; arka plan servisi/daemon gerektirmez.

## Gereksinimler

- KDE Plasma 6 (Plasma 6.0+; geliştirme Plasma 6.8 üzerinde yapıldı).
- `kpackagetool6` (paket kur/kaldır).
- Rust araç zinciri (`cargo`) — yalnızca yardımcı bileşeni derlemek için.
- İsteğe bağlı: `zip` veya `bsdtar` (yalnızca `.plasmoid` paketi üretirken).

Yardımcı bileşen `rusqlite` (bundled) ve `serde_json` kullanır; ilk derlemede
internet gerekebilir, sonraki derlemeler çevrimdışı yapılabilir.

## Kurulum

```bash
cd plasma-widget
./install.sh
```

`install.sh` önce yardımcı bileşeni derler (`./build.sh`), sonra paketi
`kpackagetool6` ile kullanıcı dizinine kurar. Ardından widget'ı ekleyin:

- Masaüstüne sağ tıkla → **Widget'ları Ekle** → **YKS Geri Sayım**
- veya paneline sağ tıkla → **Paneli Düzenle** → **Widget'ları Ekle**

> **Uygulamadan kurulum:** Çalışma Defteri masaüstü uygulaması, YKS sayfasındaki
> **Widget Ekle** düğmesiyle bu paketi kendi içinden kurup masaüstüne ekler.
> Uygulama, önceden derlenmiş paketi `install-plasmoid.sh` ile kurar (cargo
> gerekmez). Ayrıntı için `docs/ARCHITECTURE.md` → "In-app install & placement".

Yalnızca önceden derlenmiş paketi kurmak için (uygulamanın kullandığı betik):

```bash
cd plasma-widget
./install-plasmoid.sh
```

Plasma'yı yeniden başlatmanız gerekirse:

```bash
kquitapp6 plasmashell && kstart plasmashell
```

### Kurulabilir paket üretme

```bash
cd plasma-widget
./package.sh
# -> com.yeetakn.calismadefteri.yks.plasmoid
kpackagetool6 --type Plasma/Applet --install com.yeetakn.calismadefteri.yks.plasmoid
```

## Kaldırma

```bash
cd plasma-widget
./uninstall.sh
```

## Ayarlar

Widget'a sağ tıklayıp **Ayarları Yapılandır** ile (KDE yapılandırma sistemi).
Ayarlar altı sayfaya ayrılmıştır.

**Genel**

| Ayar | Açıklama |
|---|---|
| Geri sayım hedefi | Büyük geri sayımın hangi sınava göre sayacağı (TYT/AYT/YDT). |
| Panel görünümü | Kompakt görünüm içeriği (ikon+gün / gün / başlık+gün). |
| Uygulamayı aç komutu | "Uygulamayı aç" eyleminin çalıştıracağı komut (varsayılan `calisma-defteri`). |

**İçerik**

| Ayar | Açıklama |
|---|---|
| Sınav etiketi | Etiketi göster/gizle. |
| Etiket metni | Serbest metin (örn. `TYT'YE KALAN`, `SINAVA KALAN`). Boş bırakılırsa etiket gizlenir. |
| Gün sayısı | Büyük sayıyı göster/gizle. |
| "gün" yazısı | Sayının yanındaki yazıyı göster/gizle. |
| Sınav tarihi | Tarihi göster/gizle. |

**Görünüm**

| Ayar | Açıklama |
|---|---|
| Renk düzeni | Plasma temasını izle ya da açık/koyu kartı zorla. |
| Aksan rengi | Çalışma Defteri aksanı (varsayılan), KDE Plasma sistem aksanı veya özel renk. |
| Kenarlık | Kartın çevresine aksan renginde ince kenarlık çiz (kapatılabilir). |
| Arka plan rengi | Tema rengini geçersiz kılmak için özel renk. |
| Metin rengi | Otomatik kontrast yerine özel metin rengi. |

**Arka plan ve efektler**

| Ayar | Açıklama |
|---|---|
| Arka plan modu | Normal (opak) / aksan rengi / yarı saydam / tamamen şeffaf / blur destekli yarı saydam. "Aksan rengi" kart arka planını seçili aksan rengiyle doldurur. |
| Opaklık | Yarı saydam ve blur modlarında arka plan opaklığı (%0–100). |
| Blur | Arka planı bulanıklaştır (masaüstünde duvar kağıdını). |
| Blur yoğunluğu | Blur miktarı (%0–100). |

**Tipografi ve boyut**

| Ayar | Açıklama |
|---|---|
| Sayı / etiket / tarih boyutu | Yüzde olarak (%50–250). |
| Kart içi boşluk | Yüzde olarak (%0–250). |
| Köşe yuvarlaklığı | Piksel (0–40). |

**Yerleşim**

| Ayar | Açıklama |
|---|---|
| Yatay boşluk | Kartın çevresine eklenen şeffaf yatay boşluk (piksel, 0–80). |
| Dikey boşluk | Kartın çevresine eklenen şeffaf dikey boşluk (piksel, 0–80). |
| Takvim simgesi | Paneldeki küçük takvim simgesini göster/gizle (yalnızca panel görünümü). |

> **Boşluk** kartın dışına eklenir ve hiçbir şey tarafından boyanmaz; arka plan,
> çerçeve veya gölge oluşturmaz. `NoBackground` korunur, kart yine doğrudan
> masaüstünde durur. Kart, boşluk değişince anında yeniden boyutlanır.

> **Yeniden boyutlandırma**: kart, şeffaf boşluk dışında widget'ın tamamını
> doldurur. Plasma'nın yerleşik tutamaçlarıyla büyütülünce kart ve içerik
> orantılı olarak büyür; küçültülünce doğal boyutun %60'ına kadar orantılı
> olarak küçülür. Doğal boyutta görünüm tam olarak eskisi gibidir. İçerik
> ölçeklenirken yazı boyutları da ölçeklenir (görsel bir `scale` dönüşümü
> yerine), bu yüzden metin büyük boyutlarda da net kalır.

> **Takvim simgesi** yalnızca panel görünümünü etkiler. Kapatıldığında simge
> tamamen gizlenir, boş yer bırakmaz ve kalan içerik ortalanır.

> Sınav tarihi widget'tan **değiştirilemez**. Tarih yalnızca uygulamadan
> değiştirilir; böylece veritabanına tek bir yazıcı kalır.

> **Blur** yalnızca masaüstünde uygulanır: kart, arkasındaki duvar kağıdını
> bulanıklaştırır (Plasma'nın kendi widget arka planıyla aynı teknik). Panel
> görünümünde blur zorlanmaz.

## Veri akışı

```
Uygulama (tek yazıcı) ──► SQLite (settings: yks.examDate, ui.accent)
                                   ▲
                                   │ salt-okunur sorgu
                                   │
Plasmoid ──► yks-widget-helper ────┘  (JSON: {ok,date,accent,source})
```

- Yardımcı bileşen veritabanını **salt-okunur** açar (`PRAGMA query_only = ON`)
  ve yalnızca `settings` satırlarını okur; hiçbir zaman yazmaz.
- Varsayılan veritabanı yolu:
  `$XDG_DATA_HOME/com.yeetakn.calismadefteri/calisma-defteri.sqlite3`
  (yoksa `~/.local/share/...`). `--db <yol>` ile geçersiz kılınabilir.
- `yks.examDate` yoksa veya geçersizse uygulamayla aynı varsayılan kullanılır:
  `2027-06-19`.
- AYT ve YDT, uygulamadaki ifadeyle uyumlu olarak TYT'den bir gün sonradır
  (`yks.tytFirstDay`: "TYT 19 Haziran · AYT / YDT 20 Haziran").
- Widget gün sayısını dakikada bir yeniden hesaplar (gece yarısı geçişi) ve
  veritabanını 5 dakikada bir yeniden okur. Ayrıca açılışta, genişletince ve
  ayar değişince anında eşitlenir. Sağ tık menüsünde **Yenile** ve
  **Uygulamayı aç** eylemleri vardır.

## Geliştirme

```bash
# Yardımcı bileşeni derle ve test et
cd plasma-widget/helper
cargo test --offline

# Widget'ı önizle (QML hatalarını gösterir)
plasmoidviewer -a com.yeetakn.calismadefteri.yks -f planar
```

Tarih matematiği (`YksData.js`) uygulamanın `src/services/yksCountdown.ts`
mantığını birebir yansıtır. İkisinin ayrışmaması için kök dizindeki
`src/services/__tests__/yksWidgetParity.test.ts` testi ikisini karşılaştırır:

```bash
npm test
```

## Dosya düzeni

| Yol | Amaç |
|---|---|
| `package/metadata.json` | Plasmoid kimliği (`com.yeetakn.calismadefteri.yks`) ve üst verisi. |
| `package/contents/ui/main.qml` | `PlasmoidItem`: veri köprüsü, zamanlayıcılar, boyutlandırma, eylemler, duvar kağıdı erişimi. |
| `package/contents/ui/FullRepresentation.qml` | Masaüstü/popup geri sayım kartı (widget'ı doldurur, içerik orantılı ölçeklenir, çevresine şeffaf boşluk; isteğe bağlı duvar kağıdı blur'u). |
| `package/contents/ui/CompactRepresentation.qml` | Panel kompakt görünümü (isteğe bağlı takvim simgesi). |
| `package/contents/ui/YksData.js` | Tarih matematiği/biçimlendirme ve renk paleti (TS ile eşleşir). |
| `package/contents/config/main.xml` | KConfigXT ayar tanımları. |
| `package/contents/config/config.qml` | Ayar kategori listesi (6 sayfa). |
| `package/contents/ui/configGeneral.qml` | Genel ayarlar sayfası. |
| `package/contents/ui/configContent.qml` | İçerik görünürlüğü/etiket sayfası. |
| `package/contents/ui/configAppearance.qml` | Renk/tema sayfası. |
| `package/contents/ui/configBackground.qml` | Arka plan/opaklık/blur sayfası. |
| `package/contents/ui/configTypography.qml` | Tipografi/boyut sayfası. |
| `package/contents/ui/configLayout.qml` | Şeffaf boşluk + panel takvim simgesi sayfası. |
| `package/contents/bin/` | Derlenen yardımcı bileşen (git-ignored). |
| `helper/` | Salt-okunur Rust yardımcı bileşeni + testleri. |
| `build.sh` / `install.sh` / `install-plasmoid.sh` / `uninstall.sh` / `package.sh` | Derleme/kurulum/kaldırma/paketleme betikleri. `install-plasmoid.sh` önceden derlenmiş paketi kurar (cargo gerekmez) ve uygulama paketiyle birlikte gelir. |
