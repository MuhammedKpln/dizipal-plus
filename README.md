# Dizipal Plus (userscript)

Tek dosyalık bir userscript. dizipal* sitelerinde:

- Site reklamlarını, video öncesi reklamı ve oynatıcı içindeki bahis katmanlarını kaldırır.
- İzleme konumunu ve izleme listesini cihazların arasında eşitler; bir cihazda kaldığın yerden diğerinde
  devam edersin.

Senkron için sunucu gerekmez. Veriler kendi GitHub hesabındaki gizli bir Gist'te durur, ücretsizdir.
Senkronu kurmazsan betik yine reklam temizler ve konumu yalnızca o cihazda hatırlar.

Dosya: `dizipal-televisorium.user.js`

## 1. Betiği kur

**Bilgisayar (Tampermonkey / Violentmonkey):** Eklentiyi kur, `.user.js` dosyasını eklentiye sürükle ya da
dosyayı açıp "Install" de.

**iPhone (Userscripts):**
1. App Store'dan ücretsiz "Userscripts" uygulamasını kur ve bir kez aç.
2. Ayarlar'dan Safari uzantıları içinde Userscripts'i aç, dizipal için izin ver.
3. `.user.js` dosyasını Userscripts'in klasörüne koy.
4. Safari'de Dizipal sayfasını aç. Sayfa menüsünden **Userscripts**'i seç ve **Televisorium Sync · Dizipal**
   satırının etkin olduğunu kontrol et. Sayfayı yenile.

Rozet hiç görünmüyorsa yönlendirme sonrası açılan alan adı için uzantıya izin verildiğini kontrol et.
Betik `dizipal*.com` ve alt alanlarında çalışır. Güncellerken aynı klasördeki eski dosyanın üzerine yaz.

## 2. GitHub anahtarı oluştur

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. Depo erişimi verme. Account permissions altında yalnızca **Gists: Read and write** seç.
3. Oluşan anahtarı kopyala. Şifre gibi sakla, kimseyle paylaşma.

Bu anahtar çalışmazsa klasik anahtar (Tokens (classic)) oluştur ve yalnızca `gist` kapsamını seç.

## 3. İki cihazı bağla

Her cihazda dizipal'ı aç, sağ alttaki rozete dokun, **GitHub anahtarını gir** de ve aynı anahtarı yapıştır.
Panelde iki cihazda da aynı Gist kodu ve "2 cihaz" yazıyorsa bağlantı tamamdır.

## Kullanım

- Oynatıcı duraklamayı bildirdiğinde konum hemen gönderilir. İzlerken yaklaşık 20 saniyede bir gönderilir.
- Cihaz değiştirirken ilk cihazda videoyu durdur ve "Kaydedildi" yazısını bekle. İkinci cihazda
  bölüm zaten açıksa sekmeye geri dön veya rozete dokunup **Şimdi eşitle**'yi seç.
- Diğer cihazda aynı bölümü başlatınca video kaldığın yere atlar.
- Bölümün %90'ı izlenince "izlendi" olur. **İzledim** ve **İzleme Listesi** düğmeleri sayfadadır; liste
  rozetten açılan panelde görünür.
- İnternet yoksa kayıt cihazda bekler, sonraki açılışta gönderilir.

## Sorun giderme

Rozete dokun, **Geliştirici** düğmesine bas (Tampermonkey menüsünde de var). Altta açılan panel oynatıcının,
senkronun ve o bölümün kaydının durumunu canlı gösterir; günlükte son 200 olay ve hata bulunur.

**Raporu kopyala** hepsini metin olarak alır. Raporda GitHub anahtarı yoktur ama izlediğin bölümün adı vardır.
Günlük yalnızca o cihazda durur.

## Sınırlar

- Gömülü oynatıcı `formationfeed.net/i` adresindeyse uzantının bu alan adına erişimi doğrudan
  video kontrolünü sağlar. Bu çerçevede betik GitHub'a bağlanmaz. Erişim yoksa oynatıcının kendi
  mesajları kullanılır ve ilk konumun gelmesi 10-15 saniye sürebilir.
- **Oynatıcı mesajı** gelen süreyi, **Gömülü videoyu sarma** ise hedefi ve sarma sonucunu gösterir.
  Sarma doğrulanamazsa kaydı korumak için oynatıcıyı gösterilen süreye elle getir.
- Mesaj göndermeyen bir oynatıcıda yalnızca izlemeye başladığın kaydedilir; otomatik devam çalışmaz.
- Cihazların saatleri doğru olmalı; çakışmada en yeni kayıt geçerli olur.

## Gizlilik

- Anahtar yalnızca userscript deposunda durur ve yalnızca `api.github.com` adresine gönderilir.
- Gists izni hesabındaki diğer Gist'lere de erişir.
- Gizli Gist'i bağlantısını bilen herkes açabilir. İçinde yalnızca izleme geçmişin ve listen vardır.
- Bir cihazı kaybedersen anahtarı GitHub'dan iptal et.

## Eski sürümden geçiş

Nextcloud / Televisorium senkronu kaldırıldı. Betik, eski sürümün sakladığı Nextcloud giriş bilgilerini
siler. Güncelleme eskisinin yerine geçsin diye betik ve dosya adı aynı tutuldu.
