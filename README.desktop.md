# Çalışma Defteri 1.0.0 — Masaüstü (Tauri + Rust + SQLite)

Bu belge, Çalışma Defteri 1.0.0 masaüstü hedefini açıklar. Masaüstü sürümü mevcut React + TypeScript arayüzünü Tauri 2 içinde çalıştırır. Yerel masaüstü veritabanı Rust tarafında açılan SQLite veritabanıdır. Web sürümü IndexedDB kullanmaya devam eder.

## Arch Linux gereksinimleri

Tauri 2 için sistem kütüphaneleri:

```bash
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
```

Rust toolchain kurulu değilse:

```bash
sudo pacman -S --needed rustup
rustup default stable
```

Node.js 20.19+ veya 22.12+ kullan. Proje Node.js 22 ile geliştirilmiştir.

## İlk kurulum

ZIP'i çıkartıp proje klasöründe çalıştır:

```bash
npm install
```

Bu komut Tauri JavaScript paketlerini kurar ve eski `package-lock.json` dosyasını yeni bağımlılıklarla eşitler. Sonraki kurulumlarda `npm ci` kullanabilirsin.

## Masaüstü uygulamasını geliştirme modunda açma

```bash
npm run desktop:dev
```

## Linux masaüstü paketini oluşturma

```bash
npm run desktop:build
```

Paketler `src-tauri/target/release/bundle/` altında oluşturulur.

## Web sürümünü çalıştırma

```bash
npm run dev
```

Web sürümü IndexedDB kullanmaya devam eder; masaüstü sürümü SQLite kullanır.

## Tarayıcıdaki IndexedDB verilerini masaüstüne taşıma

Tarayıcı depolaması ve Tauri WebView depolaması birbirinden ayrıdır. Bu nedenle masaüstü uygulaması Chrome/Firefox profilindeki IndexedDB'yi doğrudan okuyamaz.

1. Mevcut web sürümünü aç.
2. **Ayarlar → JSON yedeğini kaydet** seçeneğiyle tam yedek al.
3. Masaüstü uygulamasını aç.
4. **Ayarlar → Yedekten geri yükle** ile JSON dosyasını seç.
5. İçe aktarma mevcut masaüstü verilerini silmez. Kategoriler ve dersler eşleştirilir, çalışma kayıtları aynı kimlikle yinelenmeden aktarılır; konu listeleri ve tamamlanma durumları birleştirilir. Haftalık program, Pomodoro ayarları, YKS denemeleri, aylık rapor notları, tema ve aksan tercihleri de yedekteki ayarlardan taşınır.

İçe aktarma tamamlanıp masaüstü verilerini kontrol edene kadar web sürümünü ve JSON yedeğini silme.

## SQLite konumu

Veritabanı Tauri'nin uygulama veri dizininde `calisma-defteri.sqlite3` adıyla tutulur. Bu dizin uygulamayı kaldırmak veya kullanıcı verilerini temizlemek sırasında ayrıca etkilenebilir; düzenli JSON yedeği almaya devam et.


## Kaydedilen dosyaların konumu

Masaüstü sürümünde yedekler ve raporlar Tauri'nin işletim sisteminden çözdüğü Belgeler dizinine kaydedilir. Linux'ta `XDG_DOCUMENTS_DIR` (ör. `xdg-user-dir DOCUMENTS`) dikkate alınır; klasör adını elle `Documents` veya `Belgeler` olarak varsaymayız.

```text
<Belgeler dizini>/Study Tracker/Yedekler/
<Belgeler dizini>/Study Tracker/Raporlar/
```

JSON yedekleri ilk klasöre; rapor PDF'leri ve haftalık program PDF/PNG çıktıları ikinci klasöre kaydedilir. Web sürümünde tarayıcının kendi kayıt/indirme davranışı kullanılır.

## Masaüstü bildirimleri

Pomodoro ayarlarından masaüstü bildirimlerini etkinleştirebilirsin. Linux masaüstü ortamı bildirimi kendi bildirim servisi üzerinden gösterir. Uygulama 20 saniyelik görünürlük süresi ister; KDE veya diğer bildirim sunucuları bu süreyi kendi ayarlarıyla değiştirebilir.

## KDE Plasma masaüstü widget'ı

Uygulama, YKS geri sayımını KDE Plasma masaüstüne taşıyan yerel widget'ı
(plasmoid) kendi paketinden kurabilir. YKS sayfasındaki **Widget Ekle**
düğmesi:

1. Oturumun KDE Plasma olup olmadığını denetler.
2. Widget'ın sistemde kurulu olup olmadığını `kpackagetool6` ile denetler.
3. Kurulu değilse, paketle birlikte gelen kurulum betiğini çalıştırır.
4. Widget'ı Plasma'nın kendi betik API'siyle masaüstüne ekler.

**Widget Ayarları** bağlantısı, yerleştirilmiş widget'ın KDE yapılandırma
penceresini açar (uygulama içi bir ayar sayfası değil). Bu bölüm yalnızca KDE
Plasma oturumunda görünür; diğer masaüstü ortamlarında ve web sürümünde
tamamen gizlenir. Ayrıntılar için `docs/ARCHITECTURE.md` → "In-app install &
placement" ve `plasma-widget/README.md`.

