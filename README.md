# Dizipal Plus (userscript)

Birlikte çalışan iki userscript. dizipal* sitelerinde:

- Site reklamlarını, video öncesi reklamı ve oynatıcı içindeki bahis katmanlarını kaldırır.
- İzleme konumunu ve izleme listesini cihazların arasında eşitler; bir cihazda kaldığın yerden diğerinde
  devam edersin.

Senkron için sunucu gerekmez. Veriler kendi GitHub hesabındaki gizli bir Gist'te durur, ücretsizdir.
Senkronu kurmazsan betik yine reklam temizler ve konumu yalnızca o cihazda hatırlar.

| Dosya | Görevi | Çalıştığı yer |
|---|---|---|
| `dizipal-televisorium.user.js` | Senkron, arayüz, reklam temizliği | Yalnızca dizipal alan adları |
| `dizipal-player.user.js` | Gömülü oynatıcıda konum okuma, sarma, otomatik başlatma, bonus penceresini silme | `formationfeed.net` ve dizipal alan adları |

İki betik de diğer sitelerde hiç çalışmaz.

## 1. Betikleri kur

Aşağıdaki adımları **iki dosya için de** uygula.

**Bilgisayar (Tampermonkey / Violentmonkey):** Eklentiyi kur, `.user.js` dosyalarını eklentiye sürükle ya da
dosyaları açıp "Install" de.

**iPhone (Userscripts):**
1. App Store'dan ücretsiz "Userscripts" uygulamasını kur ve bir kez aç.
2. Ayarlar'dan Safari uzantıları içinde Userscripts'i aç, dizipal için izin ver.
3. İki `.user.js` dosyasını da Userscripts'in klasörüne koy.
4. Safari'de Dizipal sayfasını aç. Sayfa menüsünden **Userscripts**'i seç ve **Televisorium Sync · Dizipal**
   ile **Dizipal Plus · Oynatıcı** satırlarının etkin olduğunu kontrol et. Sayfayı yenile.

Rozet hiç görünmüyorsa yönlendirme sonrası açılan alan adı için uzantıya izin verildiğini kontrol et.
Güncellerken aynı klasördeki eski dosyanın üzerine yaz.

**3.5.0 veya öncesinden güncelliyorsan** — 3.6.0 ile oynatıcı kodu ayrı dosyaya taşındı.
`dizipal-player.user.js` dosyasını her cihaza bir kez kendin kurmalısın. Kurmazsan reklam temizliği ve
senkron çalışır ama gömülü videoda doğrudan kontrol ve otomatik başlatma çalışmaz.

**Oynatıcı izni** — Uzantıya Dizipal'in yanında `formationfeed.net` için de erişim ver ve bölüm sayfasını
yenile. Tüm sitelere erişim gerekmez; önceki sürüm için verdiysen kaldırabilirsin.

Oynatıcı betiğinin GitHub anahtarına ve kayıtlarına erişimi yoktur. Video olaylarını yalnızca doğrudan
üstteki Dizipal sayfasından bağlantı isteği gelirse dinler.

### Oynatıcının alan adı değişirse

Bölüm sayfasında Geliştirici panelini aç. **Oynatıcı betiği** satırı "bağlı değil" diyorsa ve betik kuruluysa
**iframe** satırındaki alan adını oynatıcı betiğine ekle:

- **Tampermonkey / Violentmonkey:** Oynatıcı betiğinin ayarlarında kullanıcı eşleşmelerine (User matches /
  @match) `https://yeni-alan-adi/*` ekle. Bu ayar güncellemelerde korunur.
- **Userscripts (iPhone):** `dizipal-player.user.js` dosyasının başına
  `// @match        https://yeni-alan-adi/*` satırını ekle. Dosya güncellenince satırı yeniden eklemen gerekir.

Ardından uzantıya yeni alan adı için izin ver ve sayfayı yenile.

## 2. GitHub anahtarı oluştur

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. Depo erişimi verme. Account permissions altında yalnızca **Gists: Read and write** seç.
3. Oluşan anahtarı kopyala. Şifre gibi sakla, kimseyle paylaşma.

Bu anahtar çalışmazsa klasik anahtar (Tokens (classic)) oluştur ve yalnızca `gist` kapsamını seç.

## 3. İki cihazı bağla

Her cihazda dizipal'ı aç, sağ alttaki rozete dokun, **GitHub anahtarını gir** de ve aynı anahtarı yapıştır.
Panelde iki cihazda da aynı Gist kodu ve "2 cihaz" yazıyorsa bağlantı tamamdır.

## Yeni bölümleri takip et

Dizi veya bölüm sayfasında Dizipal Plus'ın **İzleme Listesi** düğmesine bas. Düğme **Listede ✓**
olunca takip başlar. Sitenin kendi **Listeye Ekle** düğmesi ayrı bir listeyi yönetir.

Ana sayfada **İzlemeye Devam Et** ile **Trend Diziler** arasında **Yeni Bölümler** sırası görünür.
Kartı seçtiğinde doğrudan bölüm açılır. Yeni bölüm yoksa sıra gizlenir.

- Betik, takibe başladığında sayfada bulunan son bölümden ve izlediğin en ileri bölümden sonraki
  bölümleri gösterir. İzlediğin veya en az 30 saniye devam ettiğin bölümler bu sıradan çıkar.
- Önceden eklediğin diziler için izleme geçmişin kullanılır. Geçmiş yoksa ana sayfadaki güncel
  bölümlerle başlanır ve dizi sayfasındaki sonraki değişiklikler takip edilir.
- Ana sayfa açılınca **Son Bölümler** hemen taranır. Betik ayrıca takip ettiğin dizilerin
  Dizipal sayfalarını sırayla kontrol eder ve dizi başına son 20 bölümü cihazda 30 dakika
  önbelleğe alır. Ana sayfa açık ve görünür kaldığında kontrol tekrarlanır.

## Kullanım

- Film veya bölüm sayfasını açtığında betik kapağı açar ve desteklenen gömülü oynatıcının
  ortasındaki Play düğmesine bir kez basar. Bu adımı Geliştirici günlüğünden kontrol edebilirsin.
  Oynatma başlamazsa betik videoyu doğrudan başlatmayı dener.
  Tarayıcı sesli oynatmaya izin vermezse sessiz dener. Sesi oynatıcıdan açabilirsin.
  Tarayıcı iki denemeyi de engellerse oynat düğmesine dokun. Elle duraklatınca otomatik başlamaz.
- Gömülü videoda otomatik başlatma ve bonus penceresini kaldırma için oynatıcı betiği kurulu olmalı ve
  uzantının oynatıcı alan adında izni bulunmalı.
- Ana sayfada **İzlemeye Devam Et**, Trend Diziler'in üzerinde en son izlediğin 20 yarım kalmış
  film ve bölümü gösterir. Kartı seçerek bölüm veya film sayfasını açabilirsin. En az 30 saniyelik,
  süresi bilinen gerçek konumlar gösterilir. %90'a ulaşmış içerikler ve tahmini kayıtlar görünmez.
  Uygun kayıt yoksa bu sıra gizlenir.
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

- Doğrudan kontrol, Dizipal sayfasına tek iframe ile gömülen, süresi en az iki dakika olan
  HTML5 videoları destekler. İç içe iframe'lerde, kaynağı gizlenmiş çerçevelerde ve canlı
  yayınlarda doğrudan kontrol çalışmayabilir. Oynatıcı betiği bağlanamıyorsa uyumlu oynatıcı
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
