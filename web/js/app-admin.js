import { api } from './api.js';
import { h, toast, setBusy, link, thumb, monthOf, formatTanggal, table, badge, tabs, loadInto, stats, formatBulan, formatJam, formatFlags, empty, searchTable } from './ui.js';
import { toCsv, downloadCsv } from './csv.js';
import { renderDasborAdmin } from './dashboard.js';
import { withBusy, setDirty } from './busy.js';
import { bukaKoreksi } from './koreksi.js';
import { cetakRekapPeserta, buangLaporan } from './laporan.js';
import { renderInfo } from './admin-info.js';

/** Koreksi, libur, dan pengumuman butuh backend versi 2; disembunyikan bila Apps Script belum diperbarui. */
const fiturBaru = (me) => Number(me.versi) >= 2;

export function mountAdmin(main, me, initialTab) {
  return tabs(main, [
    { id: 'dasbor', label: 'Dasbor', render: (el) => renderDasborAdmin(el, me) },
    { id: 'harian', label: 'Harian', render: (el) => renderHarian(el, me) },
    { id: 'rekap', label: 'Rekap', render: (el) => renderRekap(el, me) },
    { id: 'peserta', label: 'Peserta', render: (el) => renderPeserta(el) },
    { id: 'logbook', label: 'Logbook', render: (el) => renderLogbook(el, me) },
    ...(fiturBaru(me) ? [{ id: 'info', label: 'Info', render: (el) => renderInfo(el, me) }] : []),
  ], initialTab);
}

function toolbar(...children) {
  return h('div', { class: 'toolbar no-print' }, ...children);
}

/**
 * Tombol Export CSV yang konsisten dengan data yang sedang tampil: baris + kunci (tanggal/bulan/...)
 * yang menghasilkannya disimpan bersama, nama file dibuat dari kunci itu, dan tombol nonaktif
 * selama memuat, saat gagal memuat, atau saat tidak ada data. Panggil reset() di awal tiap load()
 * dan set(rows, key) hanya setelah load berhasil.
 */
function exporter(columns, filename) {
  let rows = [];
  let key = null;
  const button = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => {
    if (!rows.length) return toast('Tidak ada data untuk diekspor.', 'error');
    downloadCsv(filename(key), toCsv(rows, columns));
  } }, 'Export CSV');
  return {
    button,
    reset() { rows = []; key = null; button.disabled = true; },
    set(newRows, newKey) { rows = newRows; key = newKey; button.disabled = rows.length === 0; },
  };
}

/* ---------------- Harian ---------------- */

const HARIAN_CSV = [
  { label: 'Tanggal', key: 'tanggal' }, { label: 'Nama', key: 'nama' }, { label: 'Instansi', key: 'instansi' }, { label: 'Email', key: 'email' },
  { label: 'Status', key: 'status' }, { label: 'Mode', key: 'mode' }, { label: 'Jam Masuk', key: 'jam_masuk' },
  { label: 'Jam Pulang', key: 'jam_pulang' }, { label: 'Lat Masuk', key: 'lat_masuk' }, { label: 'Lng Masuk', key: 'lng_masuk' },
  { label: 'Akurasi Masuk (m)', key: 'akurasi_masuk' }, { label: 'Jarak Masuk (m)', key: 'jarak_masuk' },
  { label: 'Lat Pulang', key: 'lat_pulang' }, { label: 'Lng Pulang', key: 'lng_pulang' },
  { label: 'Akurasi Pulang (m)', key: 'akurasi_pulang' }, { label: 'Jarak Pulang (m)', key: 'jarak_pulang' },
  { label: 'Flags', key: 'flags' }, { label: 'Selfie Masuk', key: 'link_selfie_masuk' },
  { label: 'Selfie Pulang', key: 'link_selfie_pulang' }, { label: 'Surat', key: 'link_surat' }, { label: 'Catatan', key: 'catatan' },
];

function mapsUrl(lat, lng) {
  return lat && lng ? `https://www.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(lng)}` : null;
}

function renderHarian(el, me) {
  let dialog = null;
  const tanggal = h('input', { type: 'date', value: me.today, max: me.today });
  const out = h('div');
  const exp = exporter(HARIAN_CSV, (day) => `presensi-${day}.csv`);
  const load = () => {
    if (!tanggal.value) tanggal.value = me.today; // input kosong → pulihkan, jangan minta/ekspor tanggal kosong
    const day = tanggal.value;
    exp.reset();
    return loadInto(out, () => api('admin.harian', { tanggal: day }), (rows) => renderRows(rows, day));
  };
  const renderRows = (rows, day) => {
    exp.set(rows.map((r) => ({ nama: r.nama, instansi: r.instansi, email: r.email, ...(r.absensi || { status: 'Belum absen' }), tanggal: day })), day);
    const hadir = rows.filter((r) => r.absensi?.status === 'Masuk').length;
    return h('div', {},
      h('p', { class: 'muted' }, `${formatTanggal(day)} · ${hadir} hadir dari ${rows.length} peserta`),
      stats([
        ['Hadir', hadir, 'ok'],
        ['Izin', rows.filter((r) => r.absensi?.status === 'Izin').length, 'warn'],
        ['Sakit', rows.filter((r) => r.absensi?.status === 'Sakit').length, 'bad'],
        ['Belum absen', rows.filter((r) => !r.absensi).length],
      ]),
      searchTable([
        { label: 'Nama', cls: 'c-title', render: (r) => h('div', {}, r.nama, h('div', { class: 'muted small' }, r.instansi)) },
        { label: 'Status', cls: 'c-side', render: (r) => h('div', {}, badge(r.absensi?.status), r.absensi?.catatan ? h('div', { class: 'muted small' }, r.absensi.catatan) : null) },
        { label: 'Mode', render: (r) => r.absensi?.mode || '' },
        { label: 'Masuk', render: (r) => formatJam(r.absensi?.jam_masuk) },
        { label: 'Pulang', render: (r) => formatJam(r.absensi?.jam_pulang) },
        { label: 'Jarak', render: (r) => (r.absensi?.jarak_masuk ? `${r.absensi.jarak_masuk} m` : '') },
        { label: 'Tanda', cls: 'c-sub', render: (r) => (r.absensi?.flags ? h('span', { class: 'warn small' }, formatFlags(r.absensi.flags)) : '') },
        { label: 'Bukti', cls: 'c-sub', render: (r) => h('div', { class: 'row' },
          thumb(r.absensi?.link_selfie_masuk, 'Masuk'), thumb(r.absensi?.link_selfie_pulang, 'Pulang'),
          link(r.absensi?.link_surat, 'Surat'), link(mapsUrl(r.absensi?.lat_masuk, r.absensi?.lng_masuk), 'Lokasi')) },
        ...(fiturBaru(me) ? [{ label: '', cls: 'c-actions', render: (r) => h('button', { class: 'btn small', type: 'button', 'aria-label': `Koreksi presensi ${r.nama}`, onclick: () => { dialog = bukaKoreksi(r, day, load); } }, 'Koreksi') }] : []),
      ], rows, ['nama', 'instansi']));
  };
  tanggal.addEventListener('change', load);
  el.append(toolbar(h('label', {}, 'Tanggal', tanggal), exp.button), out);
  load();
  return () => dialog?.close();
}

/* ---------------- Rekap ---------------- */

const REKAP_COLS = [
  { label: 'Nama', key: 'nama', cls: 'c-title' }, { label: 'Instansi', key: 'instansi', cls: 'c-sub muted' }, { label: 'Hari Kerja', key: 'hariKerja' },
  { label: 'Hadir', key: 'hadir' }, { label: 'WFO', key: 'wfo' }, { label: 'WFH', key: 'wfh' }, { label: 'Izin', key: 'izin' },
  { label: 'Sakit', key: 'sakit' }, { label: 'Telat', key: 'telat' }, { label: 'Tanpa Ket.', key: 'tanpaKeterangan' },
];

// Ekspor menambahkan Email setelah Nama (tabel di layar tidak, supaya muat di HP).
const REKAP_CSV = [REKAP_COLS[0], { label: 'Email', key: 'email' }, ...REKAP_COLS.slice(1)];

const RINCIAN_CSV = [
  { label: 'Tanggal', key: 'tanggal' }, { label: 'Status', key: 'status' }, { label: 'Mode', key: 'mode' },
  { label: 'Jam Masuk', key: 'jam_masuk' }, { label: 'Jam Pulang', key: 'jam_pulang' }, { label: 'Telat', key: 'telat' },
  { label: 'Kegiatan', key: 'kegiatan' }, { label: 'Tanda', key: 'tanda' }, { label: 'Catatan', key: 'catatan' },
];

/** CSV satu peserta: ringkasan sebulan di atas, lalu rincian per hari (bila ada). */
function csvPeserta(r, bulan, rincian) {
  const ringkasan = [{ k: 'Bulan', v: formatBulan(bulan) }, ...REKAP_CSV.map((c) => ({ k: c.label, v: r[c.key] }))];
  const atas = toCsv(ringkasan, [{ label: 'Rekap Presensi Magang', key: 'k' }, { label: '', key: 'v' }]);
  if (!rincian) return atas;
  return `${atas}\r\n\r\n${toCsv(rincian.map((d) => ({ ...d, tanda: formatFlags(d.flags) })), RINCIAN_CSV)}`;
}

function renderRekap(el, me) {
  let disposed = false;
  const lengkap = Number(me.versi) >= 3; // rincian harian butuh backend versi 3; sebelumnya hanya ringkasan CSV
  const unduh = async (btn, r, bulan, format) => {
    setBusy(btn, true, '...');
    try {
      const data = lengkap ? await api('admin.rekap.peserta', { email: r.email, bulan }) : { rekap: r };
      if (disposed) return;
      if (format === 'pdf') cetakRekapPeserta(data, bulan);
      else downloadCsv(`rekap-${bulan}-${r.nama.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, csvPeserta(data.rekap, bulan, data.rincian));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(btn, false);
    }
  };
  const tombolUnduh = (r, bulan, format) => h('button', { class: 'btn small', type: 'button', 'aria-label': `Download ${format.toUpperCase()} ${r.nama}`, onclick: (ev) => unduh(ev.currentTarget, r, bulan, format) }, format.toUpperCase());
  const month = h('input', { type: 'month', value: monthOf(me.today), max: monthOf(me.today) });
  const out = h('div');
  const exp = exporter(REKAP_CSV, (bulan) => `rekap-${bulan}.csv`);
  const load = () => {
    if (!month.value) month.value = monthOf(me.today);
    const bulan = month.value;
    exp.reset();
    return loadInto(out, () => api('admin.rekap', { bulan }), (data) => renderRows(data, bulan));
  };
  const renderRows = (data, bulan) => {
    exp.set(data, bulan);
    return h('div', {},
      h('h3', {}, `Rekap Presensi Magang Bawaslu Malang, ${formatBulan(bulan)}`),
      h('p', { class: 'muted small' }, `Hari kerja = Senin–Jumat dalam periode magang sampai hari ini. Hadir bisa termasuk kerja di akhir pekan. ${fiturBaru(me) ? 'Hari libur di tab Info tidak dihitung. ' : ''}Tanpa Ket. = hari kerja tanpa catatan presensi (hari ini belum dihitung).`),
      searchTable([...REKAP_COLS, { label: 'Download', cls: 'c-actions', render: (r) => h('div', { class: 'row' }, tombolUnduh(r, bulan, 'csv'), lengkap ? tombolUnduh(r, bulan, 'pdf') : null) }], data, ['nama', 'instansi']));
  };
  month.addEventListener('change', load);
  el.append(toolbar(h('label', {}, 'Bulan', month), exp.button,
    h('button', { class: 'btn', type: 'button', onclick: () => { buangLaporan(); window.print(); } }, 'Cetak / PDF')), out);
  load();
  return () => { disposed = true; buangLaporan(); };
}

/* ---------------- Peserta ---------------- */

function renderPeserta(el) {
  const f = {
    email: h('input', { type: 'email', placeholder: 'nama@gmail.com' }),
    nama: h('input', { type: 'text', maxlength: 100 }),
    instansi: h('input', { type: 'text', maxlength: 150, placeholder: 'Kampus / sekolah' }),
    aktif: h('select', {}, h('option', { value: 'Y' }, 'Aktif'), h('option', { value: 'N' }, 'Nonaktif')),
    tanggal_mulai: h('input', { type: 'date' }),
    tanggal_selesai: h('input', { type: 'date' }),
  };
  const saveBtn = h('button', { class: 'btn primary', type: 'button', disabled: true }, 'Simpan Peserta');
  let listLoaded = false; // simpan baru boleh setelah daftar termuat (cek email ganda butuh daftar)
  let base = {}; // isian form saat terakhir diisi (fill) untuk mendeteksi form kotor
  const editHint = h('p', { class: 'warn small hidden', 'aria-live': 'polite' });
  let known = []; // peserta yang sudah dimuat, untuk mencegah email ganda saat menambah
  const resetBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => fill({}) }, 'Kosongkan');
  const out = h('div');

  function fill(p) {
    Object.entries(f).forEach(([k, input]) => { input.value = p[k] || (k === 'aktif' ? 'Y' : ''); });
    f.email.readOnly = Boolean(p.email);
    editHint.textContent = p.email ? `Mode edit: ${p.email}` : '';
    editHint.classList.toggle('hidden', !p.email);
    base = Object.fromEntries(Object.entries(f).map(([k, input]) => [k, input.value]));
    updateDirty();
  }

  function updateDirty() {
    setDirty('peserta', Object.entries(f).some(([k, input]) => input.value !== base[k]));
  }

  const load = () => {
    listLoaded = false;
    saveBtn.disabled = true;
    return loadInto(out, () => api('admin.peserta.list'), renderList);
  };
  const renderList = (rows) => {
    known = rows;
    listLoaded = true;
    saveBtn.disabled = false;
    return rows.length
    ? searchTable([
      { label: 'Nama', key: 'nama', cls: 'c-title' }, { label: 'Email', key: 'email', cls: 'c-sub muted' }, { label: 'Instansi', key: 'instansi', cls: 'c-sub muted' },
      { label: 'Periode', cls: 'c-sub muted', render: (p) => [p.tanggal_mulai, p.tanggal_selesai].map((t) => (t ? formatTanggal(t).split(', ').pop() : '...')).join(' – ') },
      { label: 'Status', cls: 'c-side', render: (p) => badge(p.aktif === 'Y' ? 'Aktif' : 'Nonaktif') },
      { label: '', cls: 'c-actions', render: (p) => h('div', { class: 'row' },
        h('button', { class: 'btn small', type: 'button', onclick: () => { fill(p); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, 'Edit'),
        h('button', { class: 'btn small', type: 'button', onclick: (ev) => toggleAktif(p, ev.currentTarget) }, p.aktif === 'Y' ? 'Nonaktifkan' : 'Aktifkan')) },
    ], rows, ['nama', 'instansi', 'email'], 'Cari nama, instansi, atau email')
    : empty('Belum ada peserta.');
  };

  // Nonaktif/aktif cepat dari tabel; semua kolom lain dikirim apa adanya (admin.peserta.save mengganti seluruh baris).
  async function toggleAktif(p, btn) {
    const aktif = p.aktif === 'Y' ? 'N' : 'Y';
    if (aktif === 'N' && !window.confirm(`Nonaktifkan ${p.nama}? Peserta tidak bisa absen sampai diaktifkan lagi.`)) return;
    setBusy(btn, true, 'Menyimpan...');
    await withBusy(async () => {
      try {
        await api('admin.peserta.save', { ...p, aktif });
        toast(`${p.nama} ${aktif === 'Y' ? 'diaktifkan' : 'dinonaktifkan'}.`, 'success');
        load();
      } catch (e) {
        toast(e.message, 'error');
        setBusy(btn, false);
      }
    });
  }

  saveBtn.addEventListener('click', async () => {
    const email = f.email.value.trim().toLowerCase();
    if (!f.email.readOnly && known.some((p) => String(p.email).trim().toLowerCase() === email)) {
      return toast('Email sudah terdaftar. Klik Edit di tabel untuk mengubah.', 'error');
    }
    setBusy(saveBtn, true, 'Menyimpan...');
    await withBusy(async () => {
      try {
        const data = Object.fromEntries(Object.entries(f).map(([k, input]) => [k, input.value]));
        await api('admin.peserta.save', data);
        toast('Peserta tersimpan.', 'success');
        fill({});
        load();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        setBusy(saveBtn, false);
        saveBtn.disabled = !listLoaded;
      }
    });
  });
  Object.values(f).forEach((input) => { input.addEventListener('input', updateDirty); input.addEventListener('change', updateDirty); });

  el.append(h('div', { class: 'card' },
    h('h3', {}, 'Tambah / Edit Peserta'), editHint,
    h('div', { class: 'form-grid' }, h('label', {}, 'Email Google', f.email), h('label', {}, 'Nama', f.nama), h('label', {}, 'Instansi', f.instansi),
    h('label', {}, 'Status', f.aktif), h('label', {}, 'Tanggal mulai', f.tanggal_mulai), h('label', {}, 'Tanggal selesai', f.tanggal_selesai)),
    h('div', { class: 'row', style: 'margin-bottom:12px' }, saveBtn, resetBtn),
    h('p', { class: 'muted small' }, 'Ganti email peserta: nonaktifkan baris lama (dan isi tanggal selesai), lalu tambah peserta baru.')), out);
  fill({});
  load();
  return () => setDirty('peserta', false);
}

/* ---------------- Logbook ---------------- */

const LOGBOOK_CSV = [
  { label: 'Tanggal', key: 'tanggal' }, { label: 'Nama', key: 'nama' }, { label: 'Email', key: 'email' },
  { label: 'Kegiatan', key: 'kegiatan' }, { label: 'Lampiran', key: 'link_lampiran' },
];

function renderLogbook(el, me) {
  const month = h('input', { type: 'month', value: monthOf(me.today), max: monthOf(me.today) });
  const who = h('select', {}, h('option', { value: '' }, 'Semua peserta'));
  const out = h('div');
  const exp = exporter(LOGBOOK_CSV, ({ bulan, email }) => `logbook-${bulan}${email ? `-${email.split('@')[0].replace(/[^\w.-]/g, '_')}` : ''}.csv`);

  api('admin.peserta.list')
    .then((list) => list.forEach((p) => who.append(h('option', { value: p.email }, p.nama))))
    .catch((e) => toast(e.message, 'error'));

  const load = () => {
    if (!month.value) month.value = monthOf(me.today);
    const key = { bulan: month.value, email: who.value };
    exp.reset();
    return loadInto(out, () => api('admin.logbook', key), (data) => renderRows(data, key));
  };
  const renderRows = (data, key) => {
    exp.set(data, key);
    return data.length
      ? table([
        { label: 'Nama', key: 'nama', cls: 'c-title' }, { label: 'Tanggal', cls: 'c-sub muted', render: (r) => formatTanggal(r.tanggal) },
        { label: 'Kegiatan', key: 'kegiatan', cls: 'c-sub' }, { label: 'Lampiran', cls: 'c-sub', render: (r) => link(r.link_lampiran, 'Lihat lampiran') },
      ], data)
      : empty('Belum ada logbook.');
  };
  month.addEventListener('change', load);
  who.addEventListener('change', load);
  el.append(toolbar(h('label', {}, 'Bulan', month), h('label', {}, 'Peserta', who),
    exp.button), out);
  load();
}
