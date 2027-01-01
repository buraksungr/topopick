# TopoPick

Haritadan alan seç, eş yükselti eğrili topografya haritasını indir. Ücretsiz, üyeliksiz, tarayıcıda çalışır.

![TopoPick 3D render](assets/render-gercekci.webp)

## Ne yapar

- **Harita:** köşe ve kenarlarından çekilen dikdörtgen alan (uzun kenar 300 m ile 8 km arası; 1:1, 4:3, 16:9 ve yatay ya da dikey A kâğıdı hazır oranları); otomatik ya da 5, 10, 25, 50, 100 m eğri aralığı. Seçilen alan linke yazılır; "Linki kopyala" ile başkası aynı haritayı açar.
- **Katmanlar:** altlık harita, topografya çizgileri ve harita yazıları ayrı açılıp kapanır; opaklık, renk, kalınlık ve yazı tipi (5 açık lisanslı font) ayarlanır.
- **Önizleme:** PDF, JPEG, PNG, DWG ve DXF indirilmeden önce görülür. İndirilen dosya önizlemeyle aynıdır; kapalı katmanlar DWG ve DXF'e girmez. DXF R12 biçimi çizgi kalınlığı taşımaz.
- **İndirme:** ölçekli PDF, DWG (AutoCAD 2000 biçimi), DXF ve JPEG. Bina, yol, su ve eğriler ayrı katmandadır, veri kaynağı `KAYNAK` katmanında yazar; koordinatlar WGS84 / UTM, birim metredir.
- **3D ve render:** arazi, eğri, ağaç, su, yol ve bina kütleleri veriden çizilir. Renk, ışık, bina ve ağaç düzenlenir. Üç görünüm var: Gerçekçi, Yumuşak renkli, Beyaz maket. Hazır kamera açılarında model ve gölgesi kayıt alanına tamamen sığar; eğri çizgileri ve taban açılıp kapanır. Binalar tek renk yapılabilir, gölgeler kapatılabilir. "Kaydet" şeffaf arka planlı PNG ya da beyaz zeminli JPEG ve PDF verir; ayrıca metre ölçekli `.dae`. Telefonda görsel boyutu 4K ile sınırlıdır; WebGL yoksa ya da ekran kartı yavaşsa uyarı çıkar.
- **Gerçekçi görünüm:** çim, orman toprağı, kaya, asfalt ve su dokuları ile ağaç ve çatı modelleri kodla üretilir. Dış doku, hazır model ya da uydu fotoğrafı kullanılmaz. Çatı tipi, cephe rengi ve pencereler temsilîdir. Ağaçlar uzaktan okunsun diye olduğundan büyük çizilir.
- **Kendi planın:** JPG, PNG, PDF ya da ASCII DXF yüklenir; dosya tarayıcıda işlenir, hiçbir yere gönderilmez. Plan gerçek konumuna oturtulabilir (taşıma, döndürme, 2-3 noktayla çakıştırma; yükseklik arazi verisinden ya da plandaki eğrilerden) ya da konumsuz, bilinen bir mesafe ve eğri aralığıyla ölçeklenir. DXF'te katmanların ne olduğu seçilir; görsel ve PDF'te eş yükselti çizgileri otomatik aranır. Otomatik arama her planda doğru çalışmaz: çizgi rengi seçilince iyileşir, sonuç gözden geçirilip elle düzeltilmelidir.
- **Düz arazi:** 3D'de topografya kapatılıp açılır; bina, ağaç ve yeşil alanlar düz plakada yerinde kalır.
- **Maket modu:** ölçek ve karton kalınlığına göre numaralı katmanlar, hiza çizgileri, tabaka sayısı; lazer kesim için DXF ve SVG.
- **Kesitler:** A-A', B-B', C-C'… istediğin kadar kesit 3D modelin üstünde çizilir, listeden seçilir, taşınır, silinir, bakış yönü çevrilir; ayrı ya da birlikte iner. Çizgi alanın dışında başlayıp bitebilir, paftaya yalnızca alanın içi girer. Pafta gerçek geometriden üretilir (arazi profili, kesilen ve arkada görünen binalar, ağaçlar, kotlar, vaziyet planı) ve PDF, PNG, JPEG, DWG olarak iner.
- **Toplu düzenleme:** binalar ve ağaçlar tıklayarak ya da kutuyla seçilir; toplu silinir, bina yükseklikleri birlikte değişir, geri alınır.
- **Eğim haritası ve hazır pafta.**
- **Rehberler ve il sayfaları:** 7 Türkçe rehber (`/rehber/…/`), 10 il sayfası (`/harita/ankara/` gibi), Hakkında ve Gizlilik (7 dilde).
- **Diller:** Türkçe, İngilizce, İspanyolca, Almanca, Fransızca, İtalyanca, Portekizce. Her dilin kendi adresi vardır: `/` Türkçe, `/en/`, `/es/`, `/de/`, `/fr/`, `/it/`, `/pt/`. Pafta ve harita çıktıları da seçilen dilde iner.

## Hassasiyet

Yükseklik verisi yaklaşık 30 m hassasiyetlidir ve **resmî ölçüm yerine geçmez**. Uygulama projesinde onaylı halihazır harita kullan. Ağaç konumları temsilîdir. Yüksekliği bilinmeyen binalar 5 m çizilir. 3D ekranında yapılan bina değişiklikleri PDF, DWG ve DXF dosyalarına yansımaz.

## Veri ve servisler

| Veri | Kaynak | Atıf |
| --- | --- | --- |
| Yükseklik | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS Open Data) | Mapzen; SRTM ve GMTED2010 (USGS), ETOPO1 (NOAA) |
| Yedek yükseklik | [Mapterhorn](https://mapterhorn.com) | © Mapterhorn |
| Çizgili harita, bina, yol, su, yeşil | [OpenFreeMap](https://openfreemap.org) | OpenFreeMap © OpenMapTiles, veri © OpenStreetMap katkıcıları (ODbL) |
| Uydu görüntüsü | [Esri World Imagery](https://developers.arcgis.com/rest/basemap-styles/) (ArcGIS Location Platform) | Powered by Esri; veri sağlayıcılar Esri'den gelen metinle gösterilir |
| Yedek uydu ve 3D referansı | [EOxCloudless 2016](https://cloudless.eox.at) (CC BY 4.0) | EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017) |
| Yer arama | [Photon](https://photon.komoot.io) | © OpenStreetMap katkıcıları |
| Yedek arama | [Nominatim](https://nominatim.org) | © OpenStreetMap katkıcıları |

Bir servis yanıt vermezse ya da kotası dolarsa yedeğine geçilir; yedeği yoksa (OpenFreeMap) uyarı ve "Tekrar dene" düğmesi çıkar. Süre sınırları `js/net.js` ve `js/altlik.js` içindedir.

Esri karoları yalnızca "Uydu" düğmesine basılınca istenir. Anahtar geçersizse, ücretsiz kota bittiyse ya da servis hata verirse harita kendiliğinden EOxCloudless görüntüsüne döner; bu görüntü yaklaşık 10 m çözünürlüktedir. Anahtar `js/esri.js` içindedir. Arama yalnızca Enter'a ya da düğmeye basınca istek gönderir.

Ziyaret sayısı Cloudflare Web Analytics ile ölçülür; çerez kullanmaz. Kodu `tools/build.mjs` içindeki `SAYAC` satırındadır ve bütün sayfalara oradan eklenir.

## Geliştirme

Sunucu yoktur. `index.html`, `js/lang/`, `tools/metin/` (ana sayfa bölümü, Hakkında, Gizlilik), `tools/rehber/` ya da `tools/harita.mjs` (il sayfaları) değişince `node tools/build.mjs` bütün sayfaları, `404.html`, `sitemap.xml` ve `robots.txt`'yi yeniden üretir. Sayfa tarihi (`lastmod`) aynı dosyadaki `MOD` satırındadır. Alan adı yalnızca `tools/build.mjs` içindeki `SITE` satırında durur.

```
node tools/serve.mjs   # http://localhost:4173
npm test
```

Yeni dil: `js/lang/` ve `tools/metin/` altına aynı anahtarlarla dosya ekle, `js/i18n.js` içindeki listeye yaz.

`js/dwgtemplate.js`, `tools/seed-r2000.dwg` dosyasından `tools/make-dwg-template.mjs` ile üretilir.

## Lisans

Kod MIT lisanslıdır. `vendor/` altındaki MapLibre GL JS (BSD-3), three.js (MIT), jsPDF (MIT), PDF.js (Apache-2.0) ve vektör karo kitaplıkları ile Instrument Sans, Barlow Condensed, Poppins, PT Serif ve IBM Plex Mono yazı tipleri (OFL) kendi lisanslarına tabidir.
