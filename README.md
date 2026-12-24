# Çalışma Defteri

> **Dokümantasyon sürümü: 1.0.0** — Web (IndexedDB) ve Tauri 2 masaüstü (SQLite) sürümlerini kapsar.

Çalışma Defteri; çalışma oturumlarını kaydetmek, ders ve konu ilerlemesini takip etmek, deneme sonuçlarını ve YKS geri sayımını izlemek, günlük/haftalık programlar oluşturmak ve PDF raporları üretmek için geliştirilmiş yerel öncelikli (offline-first) bir çalışma takip uygulamasıdır. Arayüz Türkçedir.

Uygulama iki hedefte çalışır:

- **Web**: React + Vite arayüzü, tarayıcıda **IndexedDB** ile veri saklar.
- **Masaüstü**: Aynı arayüz Tauri 2 WebView içinde çalışır; veriler Rust üzerinden **SQLite** dosyasında tutulur.

Hesap, uzak sunucu veya bulut hizmeti zorunlu değildir. Tüm özellikler çevrimdışı çalışır; **Google Drive ve Google Calendar senkronizasyonu isteğe bağlıdır** ve kullanıcının kendi Google OAuth Client ID'si ile etkinleştirilir.

## İçindekiler

- [Genel Bakış](#genel-bakış)
- [Özellikler](#özellikler)
- [Google Senkronizasyonu](#google-senkronizasyonu)
- [Kullanılan Teknolojiler](#kullanılan-teknolojiler)
- [Sistem Gereksinimleri](#sistem-gereksinimleri)
- [Kurulum ve Çalıştırma](#kurulum-ve-çalıştırma)
  - [Web sürümü](#web-sürümü)
  - [Masaüstü sürümü](#masaüstü-sürümü)
  - [Yaygın komutlar](#yaygın-komutlar)
- [Veri Depolama, Yedekleme ve Senkronizasyon](#veri-depolama-yedekleme-ve-senkronizasyon)
- [Proje Yapısı ve Dokümantasyon](#proje-yapısı-ve-dokümantasyon)
- [Test ve Doğrulama](#test-ve-doğrulama)
- [Sorun Giderme](#sorun-giderme)
- [Bilinen Sınırlamalar](#bilinen-sınırlamalar)

## Genel Bakış

Çalışma Defteri 1.0.0, sekiz ana sayfadan oluşan tek sayfalık bir uygulamadır ve hash tabanlı yönlendirme (`#/page`) kullanır:

| Sayfa | Amaç |
|---|---|
| **Genel Bakış** | Günlük/aylık çalışma özetleri, soru dağılımları ve son kayıtlar. |
| **Takvim** | Ay görünümü, gün seçimi, kayıt arama/düzenleme/silme. |
| **Dersler** | Ders ve konu kontrol listeleri, kaynak atama ve ders bazında tamamlama takibi. |
| **YKS** | Sınava kalan süre, TYT/AYT/YDT deneme girişi ve net takibi. |
| **Pomodoro** | Odak, kısa mola ve uzun mola döngüsü; sesli ve masaüstü bildirimleri. |
| **Ders Planı Oluşturucu** | Haftalık ders programı çizelgesi ve ayrı **Günlük Program** / **Haftalık Program** panelleri. |
| **Raporlar** | Günlük, haftalık, iki haftalık, aylık ve özel aralıklı raporlar; PDF dışa aktarma. |
| **Ayarlar** | Görünüm, kategoriler/dersler, Google Senkronizasyonu, JSON yedekleme ve veri sıfırlama. |

## Özellikler

- Çalışma kaydı oluşturma, düzenleme, silme; ders, konu, kaynak, soru sayısı ve doğru/yanlış/boş dağılımı takibi.
- Kişisel kategoriler ve dersler; kategorisiz ders desteği; güvenli silme kontrolleri.
- Derslere kaynak (kitap, soru bankası, video serisi vb.) atama ve ders başına bağımsız tamamlanma takibi.
- Konu kontrol listeleri ve YKS müfredatı için başlangıç konuları.
- Açık/koyu tema ve altı aksan rengi; tercihler `ui.theme` / `ui.accent` olarak saklanır.
- YKS geri sayımı ve deneme sınavı net hesaplama.
- Uygulama genelinde çalışan Pomodoro zamanlayıcısı; süre özelleştirme, tamamlanan oturum istatistikleri, sesli uyarı ve masaüstü bildirimi.
- Haftalık ders planı oluşturucu: ders/öğretmen/yer/renk, çoklu gün-saat oturumları, PDF/PNG dışa aktarma ve yazdırma.
- Bağımsız **Günlük Program** ve **Haftalık Program** görev/etkinlik panelleri; tamamlama durumu takibi.
- Aylık raporlar, yansıma notları ve Türkçe karakter destekli PDF rapor çıktısı.
- JSON yedekleme ve birleştirerek geri yükleme (eski yedek sürümleri dahil).
- Onay ve yazılı doğrulama gerektiren veri sıfırlama.
- İsteğe bağlı **Google Drive** otomatik veri senkronizasyonu ve **Google Calendar** çift yönlü günlük program eşitlemesi.
- Masaüstü sürümünde isteğe bağlı **KDE Plasma YKS geri sayım widget'ı** kurulumu.

## Google Senkronizasyonu

Google entegrasyonları varsayılan olarak kapalıdır ve tamamen isteğe bağlıdır. Kurulum adımları, izinler ve yönlendirme adresleri için ayrıntılı rehber: [`docs/GOOGLE_SYNC.md`](docs/GOOGLE_SYNC.md).

### Hesap bağlantısı

- OAuth 2.0 **Authorization Code + PKCE (S256)** kullanılır; client secret gerekmez.
- İstenen minimum izinler: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/drive.appdata`, `https://www.googleapis.com/auth/calendar.events`.
- **Web**: Bağlantı bir açılır pencerede tamamlanır; yönlendirme adresi uygulamanın kendi sayfa adresidir (`${origin}${pathname}`).
- **Masaüstü**: Sistem tarayıcısı açılır; uygulama `http://127.0.0.1:<rastgele-port>` üzerinde geçici bir geri dönüş dinleyicisi başlatır (Google Desktop istemcileri için otomatik kabul edilir).
- Bağlı hesabın adı/e-postası Ayarlar'da görünür; bağlantı kesilebilir (token iptali en iyi çaba ile yapılır).
- **Token saklama**: Masaüstünde Tauri uygulama veri dizininde `0600` izinli `google-oauth-token.json`; web'de tarayıcı `localStorage` anahtarı. Tokenlar JSON yedeklerine veya Drive'a yazılmaz.

### Google Drive otomatik senkronizasyonu

- Dersler, kategoriler, çalışma kayıtları, kaynaklar, ders-kaynak ilişkileri, günlük/haftalık programlar, ders planı, konular, YKS denemeleri, Pomodoro ve rapor ayarları dahil tüm veriler Drive'daki gizli **uygulama verileri klasöründe** (`appDataFolder`) `calisma-defteri-sync-v1.json` dosyasında eşitlenir.
- Cihaza/hesaba özel `google.*` ve `sync.*` ayarları Drive'a ve yedeğe dahil edilmez.
- **Üç yönlü birleştirme** (yerel veri + uzak belge + son senkronizasyon tabanı) kullanılır. Tek taraflı değişiklikler kazanır; çakışmalarda öğe değiştirme zamanı, eşitlikte cihaz kimliği belirleyicidir. Kaybeden sürüm uzak belgedeki `conflicts` listesinde saklanır (son 50 kayıt).
- Silmeler için mezar taşları (tombstone) kullanılır.
- Uygulama açılışında, yerel veri değişikliklerinden yaklaşık 1,8 saniye sonra, internet bağlantısı geri geldiğinde ve uygulama açıkken 5 dakikada bir otomatik çalışır. Ayarlardan manuel senkronizasyon başlatılabilir.
- İnternet yoksa değişiklikler yerelde kalır; durum çevrimdışı/bekliyor olarak gösterilir ve bağlantı gelince otomatik gönderilir.
- Senkronizasyon sırasında kullanıcı yerel veri değiştirirse eski anlık görüntüyle üzerine yazmak yerine birleştirme yeniden denenir.
- Son senkronizasyon zamanı, Drive/Calendar bazlı son zamanlar, durum, ilk senkronizasyon bilgisi, bekleyen değişiklikler ve hata mesajları Ayarlar'da gösterilir.

### Google Calendar çift yönlü eşitleme

- Günlük Program görevlerinde **Google Takvim'e aktar** onay kutusu bulunur; kullanıcı hangi görevlerin takvime gideceğini görev bazında belirler (yeni görevlerde varsayılan açıktır, eski görevlerde yalnızca kullanıcı işaretlerse aktarılır).
- Tarih, başlangıç saati, isteğe bağlı bitiş saati, başlık ve not/açıklama eşitlenir. Bitiş saati yoksa etkinlik bir saat sürer.
- Saat bilgisi olmayan görevler rastgele bir saate yerleştirilmez; **tüm gün etkinliği** olarak işaretlenir.
- Yerel görevler için belirlenimci etkinlik kimliği (`cd` + görev UUID hex) ve `extendedProperties.private` içinde uygulama/görev etiketi kullanılır; aynı etkinliğin yinelenmesi önlenir.
- Yerel değişiklik/silme/takvimden çıkarma Google Calendar'a; Google Calendar'daki değişiklik/silme uygulamaya yansıtılır. İki taraf da değiştiyse çakışan sürüm takvimden çıkarılmış bir kopya görev olarak korunur.
- Senkronizasyon penceresindeki (görev tarihleri çevresinde geçmiş 14 gün / gelecek 60 gün) uygulamaya ait olmayan etkinlikler içe aktarılır ve uygulama etiketiyle ilişkilendirilir.
- Tamamlanma durumu yalnızca yereldir; takvim güncellemesi tetiklemez.

### Google Cloud Console'da yapılması gerekenler (özet)

1. Google Cloud Console'da proje oluştur/seç.
2. **Google Drive API** ve **Google Calendar API**'yi etkinleştir.
3. OAuth izin ekranını yapılandır; yukarıdaki beş kapsamı ekle; test aşamasındaysa Google hesabını test kullanıcısı olarak ekle.
4. OAuth Client ID oluştur:
   - Web için **Web application**; yetkili yönlendirme adresi uygulama sayfası URL'si (örn. `http://localhost:5173/`).
   - Masaüstü için **Desktop app**; sabit yönlendirme adresi kaydetmek gerekmez.
5. Client ID'yi uygulamada **Ayarlar → Google Senkronizasyonu** alanına gir (veya derleme sırasında `VITE_GOOGLE_CLIENT_ID` tanımla).

## Kullanılan Teknolojiler

### Ön yüz

| Teknoloji | Kullanım amacı |
|---|---|
| React 19 | Kullanıcı arayüzü |
| TypeScript | Statik tür denetimi |
| Vite | Geliştirme sunucusu ve üretim derlemesi |
| Tailwind CSS v4 | Arayüz stilleri (CSS değişkenleriyle tema/aksan) |
| IndexedDB + `idb` | Web sürümünde yerel veri depolama |
| `@tauri-apps/api` | Masaüstü IPC çağrıları |
| `date-fns` | Tarih biçimlendirme ve işlemler |
| `jsPDF` + `jspdf-autotable` | PDF rapor ve program çıktıları |
| `lucide-react` | Simgeler |

### Masaüstü arka uç (Rust / Tauri 2)

| Teknoloji | Kullanım amacı |
|---|---|
| Tauri 2 | Masaüstü kabuk ve WebView |
| Rust | Yerel komutlar |
| `rusqlite` (bundled) | SQLite veritabanı |
| `serde` / `serde_json` | IPC veri serileştirme |
| `notify-rust` | Masaüstü bildirimleri |
| Rust `std::net::TcpListener` | Masaüstü Google OAuth geri dönüş dinleyicisi |

Google entegrasyonu için ek npm veya Cargo bağımlılığı eklenmemiştir; OAuth ve Google REST çağrıları `fetch` ile yapılır.

## Sistem Gereksinimleri

### Web sürümü

- Güncel bir web tarayıcısı (IndexedDB ve Web Crypto destekli).
- Node.js **20.19+** veya **22.12+** önerilir (geliştirme sırasında Node 22 kullanılmıştır).
- npm (Node.js ile gelir).
- Google Senkronizasyonu kullanılacaksa internet bağlantısı ve Google hesabı.

### Masaüstü sürümü

- Yukarıdakilere ek olarak Rust toolchain (`rustup`/stable) ve Tauri 2 sistem kütüphaneleri.
- Arch Linux için örnek paketler:

```bash
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
```

Ayrıntılar için [`README.desktop.md`](README.desktop.md) ve [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Kurulum ve Çalıştırma

Proje kök dizini `package.json` dosyasının bulunduğu klasördür. Komutları bu dizinde çalıştır.

```bash
npm ci          # kilit dosyasına göre temiz kurulum (önerilen)
# veya
npm install
```

Windows PowerShell'de `npm.ps1` engelleniyorsa `npm.cmd` kullan: `npm.cmd ci`, `npm.cmd run dev`.

### Web sürümü

```bash
npm run dev
```

Varsayılan adres: <http://localhost:5173/>. Geliştirme sunucusu terminalde açık kalmalıdır; durdurmak için `Ctrl+C`.

Üretim derlemesi:

```bash
npm run build
npm run preview   # dist/ çıktısını yerel olarak önizler
```

### Masaüstü sürümü

```bash
npm run desktop:dev     # Tauri + Vite geliştirme modu
npm run desktop:build   # paket derleme (src-tauri/target/release/bundle/)
```

Masaüstü sürümü SQLite kullanır; tarayıcı IndexedDB verisi ayrıdır. Daha fazla ayrıntı, belge klasörü yolları, masaüstü bildirimleri ve KDE widget kurulumu için [`README.desktop.md`](README.desktop.md).

### Yaygın komutlar

| Komut | Açıklama |
|---|---|
| `npm run dev` | Vite geliştirme sunucusu (port 5173) |
| `npm run build` | `tsc -b` tür denetimi + Vite üretim derlemesi |
| `npm run lint` | ESLint denetimi |
| `npm test` | Vitest birim testleri |
| `npm run preview` | Üretim derlemesini önizleme |
| `npm run desktop:dev` | Tauri masaüstü geliştirme |
| `npm run desktop:build` | Tauri masaüstü paketleme |
| `npm run build:helper` | KDE Plasma widget yardımcı ikilisini derleme |
| `npm run tauri` | Ham Tauri CLI geçişi |

Arka uç tür/derleme kontrolü (`src-tauri/` içinde):

```bash
cargo check --offline
```

## Veri Depolama, Yedekleme ve Senkronizasyon

### Yerel depolar

| Hedef | Depo | Konum |
|---|---|---|
| Web | IndexedDB (`calisma-defteri`, sürüm 3) | Tarayıcı profili |
| Masaüstü | SQLite (`calisma-defteri.sqlite3`, WAL) | Tauri uygulama veri dizini |

Varlık depoları/tabloları: `categories`, `subjects`, `records`, `resources`, `courseResources` (`course_resources`). JSON bloklar `settings` içinde tutulur: `study.topics`, `yks.mockExam.<id>`, `schedule.weekly.v1`, `planner.daily.v1`, `planner.weekly.v1`, `pomodoro.preferences`, `pomodoro.timer`, `reports.monthlyNote.<YYYY-MM>`, `ui.theme`, `ui.accent`, `ui.language` ve Google senkronizasyon ayarları.

Tarihler veri katmanında yerel `YYYY-MM-DD` anahtarları olarak tutulur; `Date` nesneleri katmanlar arasında taşınmaz. Hata mesajları Türkçedir.

### JSON yedekleme

- **Ayarlar → JSON yedeğini kaydet** tam yedek oluşturur (`format: "calisma-defteri-backup"`, `backupVersion: 3`).
- **Yedekten geri yükle** mevcut verileri silmez; birleştirir. Yinelenen kayıtlar atlanır, konu listeleri ve tamamlama durumları birleştirilir; eski yedek sürümleri desteklenir.
- Görünüm tercihleri (`ui.theme`, `ui.accent`) yedekle taşınır.
- Google OAuth tokenları ve `google.*` / `sync.*` cihaz ayarları JSON yedeklerine dahil edilmez.
- Masaüstünde yedekler `<Belgeler>/Study Tracker/Yedekler/`, raporlar `<Belgeler>/Study Tracker/Raporlar/` altına kaydedilir (Belgeler dizini işletim sisteminden çözülür).

### Veri sıfırlama

**Ayarlar → Tüm verileri sıfırla** işlemi geri alınamaz. Çalışma kayıtlarını, deneme sonuçlarını, aylık notları ve kişisel ayarları siler; ardından varsayılan TYT/AYT/YDT derslerini ve konu listelerini yeniden oluşturur. İşlem onay ve yazılı doğrulama ister. Önemli veriler için önce JSON yedeği al.

## Proje Yapısı ve Dokümantasyon

```text
src/
  App.tsx                  Uygulama kabuğu, yönlendirme, sayfalar
  app/                     Sağlayıcılar (Pomodoro, GoogleSync), hash yönlendirme
  appearance/              Tema ve aksan bağlamı
  components/              Onay penceresi, günlük/haftalık program panelleri,
                           kaynak paneli, Google senkronizasyon ayarları, KDE widget
  db/                      Veri erişim katmanı (şema, depolar, maintenance, sync)
  hooks/                   Async veri yükleme
  localization/            Türkçe çeviriler ve t()
  pages/                   Sekiz sayfa
  services/                React'siz iş mantığı; analytics, backup, planner,
                           pomodoro, schedule, pdf, YKS
  services/google/         OAuth, Drive birleştirme/senkronizasyon, Calendar eşitleme
  types/                   Paylaşılan TypeScript tipleri
  utils/                   Tarih, kimlik, normalize, format, hata yardımcıları
src-tauri/                 Tauri 2 / Rust: SQLite, dosya kaydetme, bildirim,
                           KDE widget, Google OAuth ve token komutları
docs/                      Ayrıntılı belgeler
plasma-widget/             KDE Plasma 6 YKS geri sayım widget'ı (ayrı paket)
```

Katman kuralı: Sayfalar/bileşenler veriye yalnızca `src/db/database.ts` üzerinden erişir; saf mantık `src/services/` altında React'siz tutulur. Ayrıntılar:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — katmanlar, sağlayıcılar, veri akışı, Google senkronizasyon mimarisi
- [`docs/FILE_STRUCTURE.md`](docs/FILE_STRUCTURE.md) — dosya/dizin haritası
- [`docs/TECH_STACK.md`](docs/TECH_STACK.md) — kütüphaneler, sürümler, platform yapılandırması
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) — geliştirme iş akışı, testler, doğrulama
- [`docs/GOOGLE_SYNC.md`](docs/GOOGLE_SYNC.md) — Google Cloud Console kurulumu, izinler, token saklama, doğrulama listesi
- [`docs/TECHNICAL_DEBT.md`](docs/TECHNICAL_DEBT.md) — kırılgan alanlar ve riskler
- [`README.desktop.md`](README.desktop.md) — masaüstü sürümü ve KDE widget ayrıntıları
- [`plasma-widget/README.md`](plasma-widget/README.md) — widget kurulum/kullanımı

## Test ve Doğrulama

Değişiklikten sonra:

```bash
npm run lint
npm test
npm run build
```

`src-tauri/` değiştirildiyse ayrıca:

```bash
cd src-tauri
cargo check --offline
```

`plasma-widget/` değiştirildiyse `plasma-widget/helper` içinde `cargo check --offline` ve `cargo test --offline`; QML veri matematiği değiştiyse `src/services/yksCountdown.ts` ile senkronizasyonu (parity testi `npm test` içindedir).

Vitest testleri Node ortamında çalışır ve ağ/DOM gerektirmez. Mevcut kapsam: analitik, planlayıcı doğrulama/serileştirme, Pomodoro, ders planı, YKS geri sayımı, widget parity ve Google senkronizasyonu (üç yönlü birleştirme, çoklu cihaz/çevrimdışı değişiklikler, silme mezar taşları, çakışma çözümü, takvim etkinlik dönüşümü, belirlenimci kimlikler, güvenli ayar filtreleme). Gerçek Google API testleri için kullanıcı OAuth Client ID'si ve Google hesabı gerekir; doğrulama listesi `docs/GOOGLE_SYNC.md` içindedir.

## Sorun Giderme

### `node` veya `npm` komutu tanınmıyor

Node.js kurulumunu doğrula, terminali yeniden aç ve `node --version` / `npm --version` komutlarını çalıştır. Sorun sürüyorsa PATH ayarını kontrol et.

### Bağımlılık kurulumu başarısız oluyor

İnternet bağlantını, proje kök dizininde olduğunu ve Node.js sürümünü kontrol et. Terminal çıktısındaki ilk anlamlı hatayı incele; `package-lock.json` dosyasını rutin sorun giderme için silme.

### Aynı port kullanımda / yerel adres açılmıyor

Vite 5173 portunu zorunlu tutar (`strictPort`). Portu kullanan başka bir süreci kapat veya geliştirme sunucusunun çıktısını kontrol et.

### Google bağlantısı açılmıyor veya hata veriyor

- Client ID'nin `...apps.googleusercontent.com` biçiminde olduğunu doğrula.
- Google Cloud Console'da Drive API ve Calendar API'nin etkin olduğunu kontrol et.
- Web sürümünde kayıtlı yönlendirme adresinin uygulamada gösterilen adresle birebir aynı olduğundan emin ol (protokol, alan adı, port ve yol dahil; hash kısmı olmadan).
- OAuth izin ekranı "Testing" modundaysa hesabının test kullanıcıları arasında olduğundan emin ol.
- Masaüstünde sistem tarayıcısının açılabildiğini ve `127.0.0.1` geri dönüşünün engellenmediğini kontrol et.
- Ayrıntılar: [`docs/GOOGLE_SYNC.md`](docs/GOOGLE_SYNC.md).

### Senkronizasyon çalışmıyor veya çevrimdışı görünüyor

- Ayarlar → Google Senkronizasyonu bölümündeki durum, son senkronizasyon zamanı ve hata mesajına bak.
- Drive ve Calendar senkronizasyon anahtarlarından en az birinin açık olduğunu doğrula.
- İnternet yoksa durum "Çevrimdışı" olur ve bekleyen değişiklikler bağlantı gelince gönderilir; manuel senkronizasyon da denenebilir.
- Token süresi dolduysa hesabı bağlantıyı kesip yeniden bağla.

### Yerel veriler görünmüyor

Web'de aynı tarayıcı profili ve site kökeni kullanıldığından emin ol; site verileri temizlenmiş olabilir. Masaüstünde SQLite dosyası uygulama veri dizinindedir. Daha önce alınmış JSON yedeği varsa geri yükle. Web ve masaüstü depoları birbirinden ayrıdır; veri taşımak için JSON yedeği kullanılır.

### Derleme sırasında büyük paket uyarısı

Vite, 500 kB üzerindeki JavaScript paketi için uyarı gösterebilir; bu tek başına derleme hatası değildir. İhtiyaç halinde kod bölme (code splitting) değerlendirilebilir.

## Bilinen Sınırlamalar

- **Google senkronizasyonu isteğe bağlıdır ve kullanıcının OAuth Client ID'si ile yapılandırılmasını gerektirir.** Tokenlar veya istemci kimlik bilgileri kaynak kodda bulunmaz.
- Web sürümünde OAuth tokenı tarayıcı `localStorage` alanında saklanır; bu, sunucusuz SPA'ların bilinen bir sınırıdır. Tokenlar backup ve Drive dışında tutulur. Masaüstünde token `0600` izinli ayrı bir dosyadadır (işletim sistemi anahtar zinciri kullanılmaz).
- Google Drive senkronizasyonu tüm veriyi tek bir JSON belgesi olarak `appDataFolder` içinde tutar ve birleştirmede yerel anlık görüntüyü bütün olarak yazar; çok büyük veri kümelerinde bu yaklaşım daha maliyetli olabilir.
- Çakışma çözümü öğe zaman damgasına dayanır (eşitlikte cihaz kimliği); kaybeden sürüm sınırlı sayıda (son 50) çakışma kaydında tutulur. `Subject` varlığında `updatedAt` olmadığından konu/ders çakışmalarında oluşturma zamanına düşülebilir.
- Google Calendar eşitlemesi yalnızca birincil takvimi hedefler ve senkronizasyon penceresindeki (görev tarihleri çevresinde geçmiş 14 / gelecek 60 gün) uygulamaya ait olmayan etkinlikleri de günlük programa aktarır; tekrarlayan etkinlikler ayrı örneklere açılır. Takvim seçici yoktur.
- Web ve masaüstü yerel veri depoları ayrıdır; aralarında doğrudan geçiş için JSON yedeği kullanılmalıdır (veya aynı Google hesabıyla Drive senkronizasyonu etkinleştirilebilir).
- KDE Plasma widget'ı yalnızca KDE Plasma 6 masaüstünde ve masaüstü sürümünde görünür; web sürümünde bulunmaz.
- Uygulama yalnızca Türkçe arayüz sunar; dil seçici yoktur.
