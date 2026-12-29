# Günlük

Bilgisayar, tablet ve telefonda aynı günlük. Yazılar önce cihaza, sonra kendi Google Drive'ındaki `Günlük` klasörüne kaydedilir.

Uygulama: <https://melihkocak.github.io/gunluk/>

## Bilgisayarda geliştirmek

```
python -m http.server 8123 --bind 127.0.0.1
```

Ardından <http://localhost:8123>. Bu adreste yazılanlar, Drive bağlanana kadar yalnızca bu tarayıcıda durur.

## Google Drive'ı bağlamak (bir kez)

1. <https://console.cloud.google.com> adresinde yeni bir proje aç ve **Google Drive API**'yi etkinleştir.
2. **Google Auth Platform** bölümünde uygulama adını ve e-postanı gir, kullanıcı türünü **External** seç.
3. **Clients > Create client > Web application** ile istemci oluştur. **Authorized JavaScript origins** alanına `https://melihkocak.github.io` ve `http://localhost:8123` ekle (sonda `/` ya da `/gunluk` olmadan).
4. **Branding** sayfasına `bilgi/` içindeki sayfaların adreslerini ve yetkili alan olarak `melihkocak.github.io` yaz; Google bunlar olmadan yayına aldırmaz. Sonra **Audience > Publish app** ile yayına al. Test durumunda kalırsa Google izni 7 günde bir sıfırlar.
5. İstemci kimliğini `config.js` içine yaz, `npm test` çalıştır ve söylediği değeri `sw.js` içindeki `VERSION` yerine koy.

İstemci kimliği gizli değildir; “client secret” gerekmez, kimseyle paylaşma. Uygulama yalnızca kendi oluşturduğu dosyaları görebilir (`drive.file` izni).

## Telefona ve tablete kurmak

Adresi Chrome'da aç, sağ üstteki **Uygulamayı kur**'a dokun (görünmüyorsa Chrome menüsünde **Ana ekrana ekle**). iPhone ve iPad'de Safari'de **Paylaş > Ana Ekrana Ekle**. Kurulunca kendi simgesiyle, adres çubuğu olmadan ve internetsiz açılır. Yeni sürüm kendiliğinden gelir; yazarken sayfa yenilenmez, uygulamadan çıkınca geçilir.

## Yedek ve başka hesaba geçiş

Sağ üstteki kutu simgesi:

- **Yedek al:** bütün günlük tek bir ZIP dosyası olarak iner (`2026-12-29.json`, `tahta.json`, `foto-…` ve her programda okunan `gunluk.txt`).
- **Yedekten geri yükle:** cihazdaki yazıyı silmez. Aynı günleri atlar, farklı olanın altına “(Yedekten)” diye ekler. Drive'daki `Günlük` klasörünün ZIP olarak indirilmiş hali de yüklenir.
- **Başka hesaba geç:** önce eski hesaptaki her şeyi cihaza alır, sonra yeni hesabı seçtirip hepsini oraya yükler. Eski hesaptaki kopya silinmez. Bütün cihazlarda ayrı ayrı yapılır.

Hangi Google hesabıyla yazdığın ile istemci kimliğini açan hesap ayrı olabilir. İstemci kimliğini açan hesap kapanırsa yeni bir kimlik alıp `config.js` içine yaz; uygulama değişikliği anlar ve cihazdaki her şeyi yeniden yükler.

## Kullanım

- **Yazı boyutu:** günlük sayfasında iki parmağı aç ya da kapat; bilgisayarda **Sayfa > Yazı boyutu**. Her cihaz kendi boyutunu hatırlar.
- **Kalem alanı ve tahta:** kalem, vurgulayıcı, silgi, şekiller (çizgi, ok, daire, kare, üçgen), renk, boyut ve çizgi tipi. Shift basılıyken şekiller eşit kenarlı, çizgiler 45 derecelik olur.
- **Fotoğraf ve çıkartma:** dokununca çerçeve çıkar. Ortasından taşınır, mavi köşeden büyütülüp döndürülür, kırmızı düğmeyle silinir. Tahtada önce **Seç** aracı gerekir.
- **Tahta:** fare tekerleği kaydırır, Ctrl ve tekerlek yakınlaştırır; dokunmatikte iki parmak. Sağ alttaki **−** ve **+** da yakınlaştırır, yüzdeye dokununca %100 olur. **Tümü** her şeyi ekrana sığdırır.
- **Güne ekle:** tahtadaki bir çizimi kutu içine al; saydam bir resim olarak son açtığın güne gelir. Günlük sayfasında **Çıkartma > Tahtadaki çizimimi ekle** ile de başlar. Tahtadaki çizim yerinde kalır, sonradan değişirse gündeki kopya değişmez.
- **Parmak:** açıkken bir parmak çizer, iki parmak kaydırır; kapalıyken bir parmak da kaydırır. Kalem ilk kez kullanılınca kendiliğinden kapanır.
- **Sayfa:** arka plan, kâğıt rengi ve yazı rengi. Yeni günler bu cihazda son seçilen görünümle açılır.

## Bilinmesi gerekenler

- Her gün Drive'da ayrı bir dosyadır: `2026-12-29.json`. Tahta `tahta.json`, fotoğraflar `foto-…` adıyla durur. Hiçbiri şifreli değildir.
- Sayfadan silinen fotoğrafın dosyası Drive'da kalır.
- Yazı rengi günün bütün yazısına uygulanır.
- Aynı gün iki cihazda değişirse iki yazı da saklanır, araya “(Diğer cihazdan)” yazılır.
- Drive'dan elle silinen gün, onu bilen bir cihaz açılınca geri yüklenir. Bir günü boşaltmak için uygulamada yazısını sil.
- Google izni yaklaşık bir saat sürer. Dolunca sağ üstte “Eşitlemek için dokun” yazar; yazmaya devam edebilirsin.
- Herhangi bir dosya değişince `sw.js` içindeki `VERSION` da değişmelidir. `npm test` unutulursa uyarır.

## Dosyalar

`core.js` eşitleme ve birleştirme kuralları (testleri `test/` içinde), `store.js` cihaz deposu, `drive.js` Google Drive, `backup.js` ve `zip.js` yedek dosyası, `sheet.js` çizim motoru (kalem alanı ve tahta), `tool.js` seçili kalem ayarları, `toolbar.js` araç çubuğu, `pageitems.js` sayfadaki fotoğraf ve çıkartmalar, `frame.js` seçim çerçevesi, `motion.js` kısa animasyonlar, `photos.js` fotoğraf küçültme ve indirme, `stickers.js` çıkartma çizimleri, `app.js` ekranlar.
