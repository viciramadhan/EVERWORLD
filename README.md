# EVERWORLD

Simulasi open-world 3D kehidupan desa otonom, ekonomi dinamis, dan AI World Architect yang berjalan langsung di browser menggunakan React, TypeScript, Tailwind CSS, dan Three.js.

## Fitur Utama

- **Dunia 3D Prosedural & Interaktif (Three.js)**: Medan chunk dengan bioma, sungai, jembatan, bangunan arsitektur desa, pepohonan, sumber daya, NPC, satwa liar, rumput instanced, cuaca hujan, dan siklus siang-malam dinamis.
- **Pembuatan Dunia & Hero Kustom**: Atur benih dunia (seed), jenis dunia (Realistic, Fantasy, Sci-Fi, Hybrid), tingkat peradaban, iklim, kepadatan sumber daya, serta kustomisasi Hero (profesi, ras, penampilan, dan pratinjau 3D).
- **Simulasi Desa Otonom & AI World Architect**: NPC memiliki jadwal harian, kebutuhan, relasi, dan peran ekonomi (penebang, penambang, petani, pandai besi, pedagang, penjaga, peneliti, dsb.). AI World Architect mengevaluasi kebutuhan desa secara periodik dan merencanakan pembangunan otomatis.
- **Ekonomi, Politik, Teknologi & Ekologi**: Pasar dinamis dengan fluktuasi harga, riset teknologi dan sihir, kebijakan desa & diplomasi antar-wilayah, pemulihan ekosistem, misi, serta kronik sejarah dunia.
- **Audio & Persistensi Lokal**: Efek suara & ambient prosedural via Web Audio API, serta penyimpanan otomatis progres dunia di `localStorage`.

## Pengembangan Lokal

```bash
npm install
npm run dev
```

## Build Produksi & Pemeriksaan Tipe

```bash
npm run lint
npm run build
```
