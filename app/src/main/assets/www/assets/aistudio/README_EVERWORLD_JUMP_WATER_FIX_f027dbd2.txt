EVERWORLD - PATCH LOMPAT & PERMUKAAN AIR
=======================================

Paket ini berbasis proyek EVERWORLD AI World Architect yang terakhir
kamu gunakan. Perubahan hanya difokuskan pada kontrol lompat dan level air.

PERBAIKAN LOMPAT
----------------
1. Input SPACE ditangkap langsung dari event keyboard, selain InputMap.
2. Tombol LOMPAT pada kontrol sentuh tetap didukung.
3. Ditambahkan jump buffer 0,20 detik agar input tidak hilang di antara
   physics frame atau ketika karakter sedang mendarat.
4. Ditambahkan coyote time 0,14 detik agar karakter masih bisa melompat
   sesaat setelah meninggalkan tepi permukaan.
5. Pemeriksaan pijakan terrain prosedural ditambahkan sebagai fallback
   ketika is_on_floor() belum terdeteksi oleh collision terrain.
6. Kecepatan awal lompat disesuaikan menjadi 6,2.

PERBAIKAN AIR / TERRAIN
----------------------
1. Ketinggian air dunia diturunkan dari -1,2 menjadi -2,25 agar bidang air
   global tidak menutupi terlalu banyak lembah dekat desa.
2. Semua sistem yang menggunakan level air disamakan:
   - everworld_main.gd
   - terrain_chunk_streamer.gd
   - world_visual_upgrade.gd
   - village_manager.gd
3. Transisi material pasir pantai sekarang dihitung relatif terhadap
   water_level, bukan angka elevasi tetap.
4. Warna air dibuat lebih natural dan tidak terlalu cyan/biru terang.
5. Petunjuk SPACE - Lompat ditambahkan ke panel kontrol di dalam game.

KOMPATIBILITAS SAVE
-------------------
Tidak ada perubahan format save pemain, inventaris, NPC, atau AI World
Architect. Disarankan tetap menyimpan salinan save lama sebelum mencoba.

CARA MEMASANG
-------------
1. Ekstrak ZIP ke folder baru.
2. Buka Godot Project Manager.
3. Import file project.godot yang berada langsung di folder utama.
4. Jalankan proyek dengan F5.
5. Di PC tekan SPACE untuk lompat.
6. Di perangkat sentuh tekan tombol LOMPAT.

PENGUJIAN
---------
Pemeriksaan statis dilakukan untuk:
- referensi preload/load dan file resource;
- fungsi duplikat pada seluruh GDScript;
- kesamaan nilai water_level antar sistem;
- keberadaan jalur input lompat dan parameter shader.

Godot executable tidak tersedia pada lingkungan pembuatan paket ini.
Karena itu parser dan runtime belum dapat dijalankan di sini. Hasil visual
akhir dan respons fisika masih perlu dikonfirmasi di Godot pada perangkatmu.
