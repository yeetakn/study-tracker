# AUR paketleme

`calisma-defteri/PKGBUILD`, masaüstü uygulamasını GitHub üzerindeki
`v1.0.0` etiketli kaynaktan derler. Paket, Tauri'nin ürettiği pacman
paketlemesini kullanır; Plasma widget'ı uygulama paketinin içinde gelir.

## Ön koşullar

- Kaynak sürümüyle uyumlu `v$pkgver` etiketi (ör. `v1.0.0`) GitHub'a
  gönderilmiş olmalı.
- Yerel derleme için `base-devel`, `nodejs`, `npm`, `rust` ve Tauri Linux
  bağımlılıkları (`webkit2gtk-4.1`, `gtk3`, `libsoup3`, `librsvg`, `openssl`)
  kurulu olmalı.

## AUR'a gönderme

```bash
cd packaging/aur/calisma-defteri
makepkg --printsrcinfo > .SRCINFO

git clone ssh://aur@aur.archlinux.org/calisma-defteri.git /tmp/calisma-defteri-aur
cp PKGBUILD .SRCINFO /tmp/calisma-defteri-aur/
cd /tmp/calisma-defteri-aur
git add PKGBUILD .SRCINFO
git commit -m "Initial upload: calisma-defteri 1.0.0-1"
git push
```

Yerel test için `makepkg -si` (veya paket kurmadan `makepkg`) çalıştırılabilir.
Bir sürüm yükseltmesinde `pkgver` ve kaynak etiketi güncellenmeli; `.SRCINFO`
yeniden üretilmelidir.
