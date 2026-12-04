import type { MDict } from '../i18n';
import type { Shell } from '../shell';

export const mdict: MDict = {
  brand: 'NUKE AEGIS — Ruang Situasi Terpadu', brandSub: 'Pemantauan AI Korea: pertahanan, bencana nuklir, keselamatan', modeFull: 'Langsung · server lengkap', modeLite: 'Langsung · mode ringan', live: 'LIVE', offline: 'Terputus',
  utc: 'UTC', kst: 'KST', lastUpdate: 'Pembaruan terakhir', display: 'Tampilan', desktop: 'Desktop', wall: 'Dinding 4K', sim: 'Simulator bencana nuklir', earth: 'Penjelajah Bumi', login: 'Masuk', logout: 'Keluar', admin: 'Admin',
  search: 'Cari', searchPh: 'Negara · kota · alamat · tempat perlindungan · koordinat', countries: 'Negara', cities: 'Kota', capital: 'Ibu kota', noResults: 'Tidak ada hasil', layers: 'Lapisan data',
  lyEvents: 'Kejadian bencana', lyBorders: 'Batas negara', lyCapitals: 'Ibu kota dan kota besar', lyWind: 'Aliran angin (model)', lyTemp: 'Kisi suhu (model)', lyShelters: 'Tempat perlindungan pertahanan sipil', lyWatch: 'Area pantauan',
  basemap: 'Peta', bmSat: 'Satelit', bmHybrid: 'Satelit + nama', bmRoad: 'Jalan', bmNight: 'Malam', bmDate: 'Citra per tanggal', date: 'Tanggal (UTC)', terrain3d: 'Bangunan 3D',
  filters: 'Filter kejadian', hazard: 'Jenis bahaya', minRisk: 'Tingkat minimum', window: 'Periode', h24: '24 jam', h72: '72 jam', d7: '7 hari', d30: '30 hari',
  tools: 'Alat', measureDist: 'Ukur jarak', measureArea: 'Ukur luas', clear: 'Hapus',
  earthquake: 'Gempa bumi', tropical_cyclone: 'Siklon tropis', flood: 'Banjir', volcano: 'Gunung api', drought: 'Kekeringan', wildfire: 'Kebakaran hutan', tsunami: 'Tsunami', other: 'Lainnya',
  riskIndex: 'Indeks risiko global', riskNote: 'Tingkat analisis internal — bukan tingkat peringatan resmi pemerintah', topEvents: 'Kejadian utama', aiTitle: 'Analisis situasi AI', aiNone: 'Belum ada laporan AI.',
  aiGenerate: 'Buat laporan AI', aiNeedLogin: 'Operator dapat membuat laporan setelah masuk.', aiNote: 'Analisis AI tidak menggantikan peringatan dan pengumuman resmi pemerintah.', aiSources: 'Kejadian dasar',
  anomalies: 'Kenaikan tidak biasa', noAnomaly: 'Tidak ada kenaikan tidak biasa', nuclear: 'Nuklir · radiasi (resmi)', radNotConnected: 'Jaringan pemantauan radiasi resmi belum terhubung', korea: 'Republik Korea',
  koreaEvents: 'Kejadian di sekitar semenanjung (7 hari)', koreaWeather: 'Cuaca Seoul (model)', watch: 'Area pantauan', watchAdd: 'Tambah pusat tampilan', watchNeedLogin: 'Masuk untuk menyimpan area pantauan.',
  timeline: 'Linimasa kejadian', replay: 'Putar ulang', stop: 'Berhenti', byCountry: 'Kejadian per negara', trend: 'Tren risiko', sources: 'Sumber data',
  occurred: 'Waktu kejadian', published: 'Waktu terbit', collected: 'Waktu dikumpulkan', updated: 'Sumber diperbarui', source: 'Sumber', reliability: 'Keandalan', verification: 'Verifikasi',
  verified: 'Terverifikasi', unverified: 'Belum terverifikasi', in_review: 'Sedang ditinjau', valueType: 'Jenis nilai', measured: 'Terukur', estimated: 'Perkiraan', simulated: 'Simulasi',
  accuracy: 'Akurasi lokasi', severity: 'Kekuatan', basis: 'Dasar tingkat', original: 'Buka sumber', depth: 'Kedalaman', duplicates: 'Kejadian sama (dicek silang)', close: 'Tutup',
  weather: 'Cuaca', temp: 'Suhu', humidity: 'Kelembapan', precip: 'Curah hujan', pressure: 'Tekanan', cloud: 'Awan', wind: 'Angin', air: 'Kualitas udara', forecast24: 'Prakiraan 24 jam',
  shelters: 'Tempat perlindungan terdekat', shelterNone: 'Tidak ada tempat perlindungan terdaftar dalam 2 km.', directions: 'Rute', capacity: 'Kapasitas', underground: 'Bawah tanah', aboveground: 'Di atas tanah', unknown: 'Tidak diketahui',
  distance: 'Jarak', people: 'orang', region: 'Wilayah', area: 'Luas', countryEvents: 'Kejadian terbaru', noEvents: 'Tidak ada kejadian pada periode ini', loading: 'Memuat…', errorPrefix: 'Galat',
  liteNote: 'Mode ringan: USGS, GDACS, dan Open-Meteo ditanyakan langsung. Tempat perlindungan, admin, AI, dan riwayat memerlukan server lengkap.', email: 'Email', password: 'Kata sandi', coords: 'Posisi', alt: 'Ketinggian', cam: 'Kamera',
};

export const shell: Shell = {
  m_situation: 'Bola dunia 3D', d_situation: 'Situasi bencana global · analisis AI', m_scenario: 'Simulasi ledakan nuklir', d_scenario: 'Skenario edukasi · hasil model yang disetujui',
  m_weather: 'Cuaca langsung', d_weather: 'Pengamatan · prakiraan singkat · prakiraan · peringatan', m_radiation: 'Debu radioaktif', d_radiation: 'Radiasi lingkungan · model dispersi',
  m_evacuation: 'Rute evakuasi', d_evacuation: 'Rute di jaringan jalan · berlindung di dalam', m_shelters: 'Tempat perlindungan', d_shelters: 'Basis data tempat perlindungan sipil · 3D',
  m_report: 'Laporan analisis', d_report: 'Laporan PDF · Word · cetak', m_settings: 'Pengaturan sistem', d_settings: 'Tampilan · bahasa · akun · layar lain',
  sub: 'Pusat kendali bencana nuklir · simulasi pelatihan', nowCta: 'Apa yang harus dilakukan', panel: 'Panel kontrol', panelClose: 'Tutup panel kontrol', panelOpen: 'Buka panel kontrol',
  railCollapse: 'Ciutkan bilah samping', railExpand: 'Bentangkan bilah samping', menuOpen: 'Buka menu', menuClose: 'Tutup menu', menu: 'Menu',
  language: 'Bahasa', sidebar: 'Bilah samping', sidebarNames: 'Tampilkan nama menu', a11y: 'Tampilan dan aksesibilitas', safety: 'Keselamatan pribadi', other: 'Layar lain',
  account: 'Akun', role: 'Peran', signedIn: 'Masuk', settingsClose: 'Tutup pengaturan',
  ln_now: 'Apa yang harus saya lakukan di lokasi ini', ln_alerts: 'Peringatan SMS bencana resmi', ln_prepare: 'Rencana darurat keluarga', ln_training: 'Latihan evakuasi bertahap', ln_explosion: 'Visualisasi ledakan', ln_reports: 'Otomatisasi laporan',
  unit: 'Satuan', source: 'Sumber', server: 'Server', worker: 'Pengumpul', ok: 'normal', down: 'terputus', stopped: 'berhenti',
  fine: 'NUKE AEGIS adalah platform pendidikan dan pelatihan. Dalam keadaan darurat nyata ikuti peringatan dan instruksi resmi pemerintah. Angka bahaya hanya muncul bila ada data yang disetujui; jika tidak, ditampilkan "tidak ada data".',
  modOnlyKo: 'Panel di dalam setiap modul berbahasa Korea.',
  k_observed: 'Pengamatan', k_forecast: 'Prakiraan', k_model: 'Hasil model (simulasi)', k_visual: 'Visual edukasi (bukan perhitungan)', k_official: 'Resmi', k_reference: 'Data rujukan', k_sample: 'Contoh (bukan nyata)',
  s_connected: 'Terhubung', s_stale: 'Tertunda', s_error: 'Galat', s_not_configured: 'Kunci API belum diatur', s_pending: 'Belum dibuat', s_manual: 'Unggah manual', s_disabled: 'Nonaktif',
  s_no_data: 'Tidak ada data (belum terhubung)', s_offline: 'Server tidak terjangkau',
  l_events: 'Kejadian bencana', l_wx_field: 'Kisi angin (ECMWF/KMA)', l_wx_stations: 'Stasiun cuaca', l_scn_visual: 'Efek visual ledakan', l_scn_blast: 'Tekanan ledakan (model disetujui)',
  l_scn_thermal: 'Radiasi termal (model disetujui)', l_scn_fallout: 'Debu radioaktif (model disetujui)', l_scn_other: 'Radiasi awal, perlindungan, dll. (model)', l_rad_stations: 'Stasiun pemantau radiasi',
  l_rad_dispersion: 'Hasil model dispersi', l_evac_routes: 'Rute evakuasi', l_evac_overlays: 'Penutupan jalan · zona bahaya', l_shelters: 'Tempat perlindungan',
};
export const risk = ['', 'Normal', 'Pantau', 'Waspada', 'Siaga', 'Gawat'];
export const locale = 'id-ID';
