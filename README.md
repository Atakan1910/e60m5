# E60 M5 / STUDIO — 3D WebGL Konfigüratör

React Three Fiber, Three.js, Post-Processing Bloom ve Web Audio API ile geliştirilmiş etkileşimli **2009 BMW M5 E60 LCI** 3D stüdyo konfigüratörü.

**Canlı Demo:** https://atakan1910.github.io/e60m5/

---

## Özellikler

- **Gerçek 2009 BMW M5 E60 LCI 3D Modeli & CAD Optik Ayrıştırma:**
  - Modelin kendi içindeki gerçek 4 halkalı **E60 LCI Angel Eyes korona halkaları** (6 hazır renk + sınırsız özel renk seçici) ve **turuncu LED far kaşı (eyebrow)** doğrudan aydınlatılır.
  - **Gerçek E60 LCI Sinyal & Dörtlü Flaşör:** Ön far dış köşe katmanlı LED sinyaller, ön çamurluk M5 yan solungaç sinyalleri ve arka stop 2 sıralı LCI LED sinyalleri (Sol / Sağ / Dörtlü bağımsız).
  - **Kısa Xenon Farlar:** Projektör mercekleri ve gerçek spot aydınlatma.
- **4 İkonik Clearcoat Metalik Renk:**
  - **Siyah** (*Black Sapphire Metallic*)
  - **Bordo** (*Barbera Red Metallic*)
  - **Lacivert** (*Monaco Blue Metallic*)
  - **Beyaz** (*Alpine White*)
- **Açılabilir Parçalar:** Menteşe eksenli yumuşak animasyonla açılan **Kaput** (altında S85 5.0L V10 motor bölmesi) ve **Bagaj**.
- **3 Jant Kaplaması:** Style 166 (Parlak Gümüş), Style 167 (Füme Metalik), M Forged (Mat Siyah).
- **S85 5.0L V10 Motor Sesi (Web Audio API):** Marş, rölanti ve `Gaz Ver` / `Space` ile 8.250 RPM'e kadar devirlenen gerçek zamanlı V10 armonik sentezi + özel `.mp3`/`.wav` V10 kaydı yükleme desteği.
- **Gece Garajı & Gündüz Stüdyo Ortamı:** Islak yansımalı zemin, prosedürel HDRI ışıklandırma, 5 kamera açısı ve Showroom Turu.
- **Sürükle-Bırak Desteği:** Farklı `.glb` 3D modelleri veya `.mp3`/`.wav` egzoz ses kayıtları doğrudan sahneye sürüklenip bırakılabilir.

---

## Teknoloji Yığını

- **Frontend:** React 19, TypeScript (strict), Vite 6
- **3D & Post-Processing:** Three.js, React Three Fiber, Drei, `@react-three/postprocessing` (Bloom)
- **State & Audio:** Zustand, Native Web Audio API
- **Test & CI/CD:** Vitest, ESLint, GitHub Actions → GitHub Pages

## Yerel Kurulum

```bash
npm install
npm run dev
```

## Doğrulama Komutları

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## Krediler & Not

- **3D Model:** *2009 BMW M5 E60* — [OUTPISTON (Sketchfab)](https://sketchfab.com/3d-models/2009-bmw-m5-e60-cf06f6e9cdd74b1687e313c12ef8b529)
- Bu proje ticari olmayan bir portföy / fan çalışmasıdır; BMW AG ile resmi bir bağlantısı yoktur.
