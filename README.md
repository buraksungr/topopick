# TopoPick

Haritadan alan seç, eş yükselti eğrili topografya haritasını indir. Ücretsiz, üyeliksiz, tarayıcıda çalışır.

![TopoPick 3D render](assets/render-gercekci.webp)

## Ne yapar

- **Harita:** 500 m, 1, 2 ve 5 km hazır boyutlar ya da 300 m ile 8 km arasında serbest kare alan; otomatik ya da 5, 10, 25, 50, 100 m eğri aralığı. Seçilen alan linke yazılır; "Linki kopyala" ile başkası aynı haritayı açar.
- **İndirme:** ölçekli PDF, DWG (AutoCAD 2000 biçimi), DXF ve JPEG. Bina, yol, su ve eğriler ayrı katmandadır; koordinatlar WGS84 / UTM, birim metredir.
- **3D ve render:** arazi, eğri, ağaç, su, yol ve bina kütleleri veriden çizilir. Renk, ışık, bina ve ağaç düzenlenir. Üç görünüm var: Gerçekçi, Yumuşak renkli, Beyaz maket. Hazır kamera açıları kareyi doldurur; eğri çizgileri ve taban açılıp kapanır. En az 3000 px PNG ve metre ölçekli `.dae`.
- **Gerçekçi görünüm:** çim, orman toprağı, kaya, asfalt ve su dokuları ile ağaç ve çatı modelleri kodla üretilir. Dış doku, hazır model ya da uydu fotoğrafı kullanılmaz. Çatı tipi, cephe rengi ve pencereler temsilîdir. Ağaçlar uzaktan okunsun diye olduğundan büyük çizilir.
- **Maket modu:** ölçek ve karton kalınlığına göre numaralı katmanlar, hiza çizgileri, tabaka sayısı; lazer kesim için DXF ve SVG.
- **Kesit, eğim haritası ve hazır pafta.**
- **Diller:** Türkçe, İngilizce, İspanyolca, Almanca, Fransızca, İtalyanca, Portekizce. Varsayılan tarayıcı dilidir, desteklenmiyorsa İngilizce. Pafta ve harita çıktıları da seçilen dilde iner.

## Hassasiyet

Yükseklik verisi yaklaşık 30 m hassasiyetlidir ve **resmî ölçüm yerine geçmez**. Uygulama projesinde onaylı halihazır harita kullan. Ağaç konumları temsilîdir. Yüksekliği bilinmeyen binalar 5 m çizilir. 3D ekranında yapılan bina değişiklikleri PDF, DWG ve DXF dosyalarına yansımaz.

## Veri ve servisler

| Veri | Kaynak | Atıf |
| --- | --- | --- |
| Yükseklik | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS Open Data) | Mapzen; SRTM ve GMTED2010 (USGS), ETOPO1 (NOAA) |
| Çizgili harita, bina, yol, su, yeşil | [OpenFreeMap](https://openfreemap.org) | OpenFreeMap © OpenMapTiles, veri © OpenStreetMap katkıcıları (ODbL) |
| Uydu görüntüsü | [Esri World Imagery](https://developers.arcgis.com/rest/basemap-styles/) (ArcGIS Location Platform) | Powered by Esri; veri sağlayıcılar Esri'den gelen metinle gösterilir |
| Yedek uydu ve 3D referansı | [EOxCloudless 2016](https://cloudless.eox.at) (CC BY 4.0) | EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017) |
| Yer arama | [Photon](https://photon.komoot.io) | © OpenStreetMap katkıcıları |

Esri karoları yalnızca "Uydu" düğmesine basılınca istenir. Anahtar geçersizse, ücretsiz kota bittiyse ya da servis hata verirse harita kendiliğinden EOxCloudless görüntüsüne döner; bu görüntü yaklaşık 10 m çözünürlüktedir. Anahtar `js/esri.js` içindedir. Arama yalnızca Enter'a ya da düğmeye basınca istek gönderir.

## Geliştirme

Derleme adımı ve sunucu yoktur.

```
node tools/serve.mjs   # http://localhost:4173
npm test
```

Yeni dil: `js/lang/` altına aynı anahtarlarla dosya ekle, `js/i18n.js` içindeki listeye yaz.

`js/dwgtemplate.js`, `tools/seed-r2000.dwg` dosyasından `tools/make-dwg-template.mjs` ile üretilir.

## Lisans

Kod MIT lisanslıdır. `vendor/` altındaki MapLibre GL JS (BSD-3), three.js (MIT), jsPDF (MIT) ve vektör karo kitaplıkları ile Instrument Sans yazı tipi (OFL) kendi lisanslarına tabidir.
