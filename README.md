# E60 M5 / Multi-Brand 3D WebGL Studio & Highway Simulator

React Three Fiber, Three.js, Post-Processing Bloom, Zustand ve Web Audio API ile geliştirilmiş etkileşimli **3D araç stüdyosu, konfigüratör ve 3 şeritli otoyol sürüş simülatörü**.

**Canlı Demo:** [https://atakan1910.github.io/e60m5/](https://atakan1910.github.io/e60m5/)

---

## Öne Çıkan Özellikler

- **48 Araçlık Çok Markalı 3D Filo:** BMW M serisi (E30–G80 M3, E39–F90 M5), Mercedes-AMG, Audi RS, Porsche 911, VW (Arteon BiTDI, Passat CC) ve JDM ikonları; her araç için özgün aktarma/Vmax parametreleri (`carDrivetrains.ts`) ve marka göstergeleri (`BrandGaugeCluster.tsx`).
- **3 Şeritli Otoyol AI Trafiği & Sürüş Fiziği:** Eğri tabanlı otoyol matematiği (`highwayCurveMath.ts`), yol tutuş/fren fiziği (`highwayHandlingMath.ts`), AI trafik yoğunluğu (`highwayTrafficMath.ts`), Türkiye KGM tabelaları ve çarpışma/yeniden başlatma akışı.
- **Stage 1–3 Tuning & E60 LCI Optik Ayrıştırma:** 4 halkalı E60 LCI Angel Eyes (8 RGBW efekti), LED sinyaller, açılabilir kaput/bagaj, 5 farklı stüdyo mekanı, hava durumu efektleri ve kokpit içi gösterge paneli (`CockpitClusterCanvas.ts`).
- **Gerçek Zamanlı V10 Motor Sesi (Web Audio API):** Marş, rölanti ve 8.250 RPM'e kadar devirlenen S85B50 V10 armonik sentezi (`v10EngineAudio.ts`) + özel `.mp3`/`.wav` ses dosyası yükleme desteği.
- **3D Performans Optimizasyonu:** En ağır 13 GLB modelinde WebP (1024px) doku sıkıştırma, `KHR_mesh_quantization`, mesh birleştirme (`meshBatcher.ts`) ve kaynak önbellekleme (`carResourceCache.ts`).

## Teknoloji Yığını

- **React 19**, **TypeScript 5.8**, **Vite 6**
- **Three.js**, **React Three Fiber**, **Drei**, **Postprocessing**
- **Zustand** (Durum yönetimi)
- **Web Audio API** (Gerçek zamanlı ses sentezi)
- **Vitest** (14 birim test dosyası) & **ESLint**

## Kurulum ve Doğrulama

> **Not:** Repo yüksek detaylı 3D `.glb` modelleri içerdiğinden ilk klonlama boyutu yüksektir; hızlı klonlama için `--depth 1` önerilir.

```bash
git clone --depth 1 https://github.com/Atakan1910/e60m5.git
cd e60m5
npm install
npm run dev
```

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
