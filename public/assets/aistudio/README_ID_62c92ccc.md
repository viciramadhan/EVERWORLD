# EVERWORLD — Tropical Ruins Environment Starter Pack

Paket starter berisi katalog dan downloader untuk 10 model 3D `.glb` gratis yang sesuai untuk lingkungan hutan tropis, reruntuhan kuno, dan area altar EVERWORLD.

> **Catatan penting:** ZIP ini berisi manifest dan skrip pengunduh, bukan binary model GLB. Lingkungan eksekusi ChatGPT saat ini tidak dapat mengambil file binary dari CDN sumber. Jalankan skrip di PC Windows yang memiliki internet untuk mengunduh model aslinya. Tidak ada file model palsu atau placeholder yang disamarkan sebagai aset.

## Cara mengunduh model (Windows 10/11)

1. Ekstrak ZIP ini.
2. Buka PowerShell pada folder hasil ekstrak.
3. Jalankan:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\DOWNLOAD_ASSETS.ps1
```

Secara default file masuk ke `models/environment/`. Untuk langsung mengunduh ke folder aset proyek React/Vite EVERWORLD:

```powershell
.\DOWNLOAD_ASSETS.ps1 -OutputDir ".\..\EVERWORLD\public\assets\everworld\environment"
```

Sesuaikan path `EVERWORLD` dengan lokasi repository lokal Anda. Skrip memvalidasi header binary GLB (`glTF`) dan melewati file valid yang sudah ada.

## Isi katalog

| File | Kegunaan | Perkiraan tris |
|---|---|---:|
| `undergrowth_patch.glb` | Semak, pakis, moss lantai hutan | 1.7k |
| `fallen_log.glb` | Batang pohon tumbang | 1.8k |
| `palm_sapling.glb` | Palem muda | 1.1k |
| `moss_draped_branch.glb` | Cabang berlumut | 1.8k |
| `fern_cluster.glb` | Kelompok pakis | 984 |
| `vine_curtain_ruin.glb` | Reruntuhan berpintu sulur | 4.0k |
| `strangler_fig_on_ruin.glb` | Pohon tumbuh di reruntuhan | 6.1k |
| `buttress_root_tree.glb` | Pohon akar papan | 5.0k |
| `jungle_canopy_tree.glb` | Pohon kanopi | 5.3k |
| `jungle_floor_tile.glb` | Modul lantai hutan 3 m | 3.0k |

## Integrasi ke EVERWORLD (React + Three.js)

Simpan file hasil unduhan di `public/assets/everworld/environment/`. File di dalam `public` dapat diakses dengan URL relatif dari root aplikasi. Contoh loader (sesuaikan dengan pola lifecycle/scene yang sudah ada; jangan membuat scene kedua):

```ts
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
loader.load('/assets/everworld/environment/jungle_canopy_tree.glb', (gltf) => {
  const model = gltf.scene;
  model.position.set(0, 0, 0);
  model.scale.setScalar(1);
  existingScene.add(model); // gunakan scene EVERWORLD yang sudah ada
});
```

Jangan menambahkan semua 10 model ke setiap region sekaligus. Gunakan instancing/LOD untuk vegetasi berulang, culling untuk objek jauh, dan batasi jumlah material unik. Periksa skala, orientasi, collider, shadow cost, dan performa Android/WebView sebelum produksi. Model GLB tidak otomatis menyediakan collision/physics.

## Lisensi dan sumber

Katalog sumber menyatakan asetnya CC0, termasuk penggunaan dan modifikasi untuk game komersial tanpa atribusi. Simpan salinan ketentuan lisensi/sumber bersama build rilis dan periksa halaman aset lagi sebelum publikasi.

Sumber katalog: https://3dassets.dev/assets?category=nature&sort=newest&style=realistic&theme=fantasy
Lisensi: https://3dassets.dev/licence
