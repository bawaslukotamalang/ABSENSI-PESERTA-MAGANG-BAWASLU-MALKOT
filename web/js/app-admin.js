import { api } from './api.js';
import { h, icon, toast, setBusy, link, thumb, monthOf, formatTanggal, table, badge, tabs, loadInto, modal, formatBulan, formatJam, formatFlags, flagCuriga, tandaHari } from './ui.js';
import { AI, pageHead, person, kpi, tiles, pill, iconBtn, emptyState, searchList, tandaPills } from './komponen.js';
import { toCsv, downloadCsv } from './csv.js';
import { renderDasborAdmin } from './admin-dasbor.js';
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
  return h('div', { class: 'card toolbar no-print' }, ...children);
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
  const button = iconBtn(AI.unduh, 'Export CSV', { disabled: true, onclick: () => {
    if (!rows.length) return toast('Tidak ada data untuk diekspor.', 'error');
    downloadCsv(filename(key), toCsv(rows, columns));
  } });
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
      h('p', { class: 'note' }, icon(AI.info), h('span', {}, `${formatTanggal(day)} · ${hadir} hadir dari ${rows.length} peserta`)),
      kpi([
        ['Hadir', hadir, 'green'],
        ['Izin', rows.filter((r) => r.absensi?.status === 'Izin').length, 'amber'],
        ['Sakit', rows.filter((r) => r.absensi?.status === 'Sakit').length, 'rose'],
        ['Belum absen', rows.filter((r) => !r.absensi).length, 'stone'],
      ]),
      rows.length ? searchList(rows, ['nama', 'instansi'], (r) => kartuHarian(r, day))
        : emptyState(AI.libur, 'Belum ada data presensi harian', 'Tidak ada peserta aktif pada tanggal ini. Coba pilih tanggal lain.'));
  };
  const kartuHarian = (r, day) => {
    const a = r.absensi;
    const bukti = [thumb(a?.link_selfie_masuk, 'Masuk'), thumb(a?.link_selfie_pulang, 'Pulang'), link(a?.link_surat, 'Surat'), link(mapsUrl(a?.lat_masuk, a?.lng_masuk), 'Lokasi')].filter(Boolean);
    return h('article', { class: 'card' }, person(r.nama, r.instansi, badge(a?.status)),
      a?.status === 'Masuk' ? tiles([['Mode', a.mode], ['Masuk', formatJam(a.jam_masuk) || '-'], ['Pulang', formatJam(a.jam_pulang) || '-'], ['Jarak', a.jarak_masuk ? `${a.jarak_masuk} m` : '-']]) : null,
      a ? tandaPills(tandaHari({ ...a, tanggal: day }, { batasTelat: me.config.batasTelat, today: me.today })) : null,
      flagCuriga(a?.flags) ? h('p', { class: 'flag' }, icon(AI.awas), formatFlags(flagCuriga(a.flags))) : null,
      a?.catatan ? h('p', { class: 'muted small multiline' }, a.catatan) : null,
      bukti.length || fiturBaru(me) ? h('div', { class: 'card-foot' }, bukti,
        fiturBaru(me) ? iconBtn(AI.edit, 'Koreksi', { class: 'small', 'aria-label': `Koreksi presensi ${r.nama}`, onclick: () => { dialog = bukaKoreksi(r, day, me, load); } }) : null) : null);
  };
  tanggal.addEventListener('change', load);
  el.append(pageHead('Presensi Harian', 'Pantau kehadiran peserta magang berdasarkan tanggal.'), toolbar(h('label', {}, 'Tanggal', tanggal), exp.button), out);
  load();
  return () => dialog?.close();
}

/* ---------------- Rekap ---------------- */

const REKAP_COLS = [
  { label: 'Nama', key: 'nama', cls: 'c-title' }, { label: 'Instansi', key: 'instansi', cls: 'c-sub muted' }, { label: 'Hari Kerja', key: 'hariKerja' },
  { label: 'Hadir', key: 'hadir' }, { label: 'WFO', key: 'wfo' }, { label: 'WFH', key: 'wfh' }, { label: 'Izin', key: 'izin' },
  { label: 'Sakit', key: 'sakit' }, { label: 'Telat', key: 'telat' }, { label: 'Lupa Masuk', key: 'lupaMasuk' }, { label: 'Lupa Pulang', key: 'lupaPulang' },
  { label: 'Tanpa Ket.', key: 'tanpaKeterangan' },
];

// Ekspor menambahkan Email setelah Nama (tabel di layar tidak, supaya muat di HP).
const REKAP_CSV = [REKAP_COLS[0], { label: 'Email', key: 'email' }, ...REKAP_COLS.slice(1)];

const RINCIAN_CSV = [
  { label: 'Tanggal', key: 'tanggal' }, { label: 'Status', key: 'status' }, { label: 'Mode', key: 'mode' },
  { label: 'Jam Masuk', key: 'jam_masuk' }, { label: 'Jam Pulang', key: 'jam_pulang' }, { label: 'Telat', key: 'telat' },
  { label: 'Kegiatan', key: 'kegiatan' }, { label: 'Keterangan', key: 'tanda' }, { label: 'Tanda GPS', key: 'gps' }, { label: 'Catatan', key: 'catatan' },
];

/** CSV satu peserta: ringkasan sebulan di atas, lalu rincian per hari (bila ada). */
function csvPeserta(r, bulan, rincian) {
  const ringkasan = [{ k: 'Bulan', v: formatBulan(bulan) }, ...REKAP_CSV.map((c) => ({ k: c.label, v: r[c.key] }))];
  const atas = toCsv(ringkasan, [{ label: 'Rekap Presensi Magang', key: 'k' }, { label: '', key: 'v' }]);
  if (!rincian) return atas;
  return `${atas}\r\n\r\n${toCsv(rincian.map((d) => ({ ...d, gps: formatFlags(flagCuriga(d.flags)) })), RINCIAN_CSV)}`;
}

function renderRekap(el, me) {
  let disposed = false;
  const lengkap = Number(me.versi) >= 3; // rincian harian butuh backend versi 3; sebelumnya hanya ringkasan CSV
  const unduh = async (btn, r, bulan, format) => {
    setBusy(btn, true, '...');
    try {
      const data = lengkap ? await api('admin.rekap.peserta', { email: r.email, bulan }) : { rekap: r };
      if (disposed) return;
      data.rincian = data.rincian?.map((d) => ({ ...d, tanda: tandaHari(d, { batasTelat: me.config.batasTelat, today: me.today }).join(', ') }));
      if (format === 'pdf') cetakRekapPeserta(data, bulan);
      else downloadCsv(`rekap-${bulan}-${r.nama.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, csvPeserta(data.rekap, bulan, data.rincian));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(btn, false);
    }
  };
  const tombolUnduh = (r, bulan, format) => iconBtn(format === 'pdf' ? AI.cetak : AI.unduh, format.toUpperCase(), { class: 'small', 'aria-label': `Download ${format.toUpperCase()} ${r.nama}`, onclick: (ev) => unduh(ev.currentTarget, r, bulan, format) });
  const month = h('input', { type: 'month', value: monthOf(me.today), max: monthOf(me.today) });
  const out = h('div');
  const exp = exporter(REKAP_CSV, (bulan) => `rekap-${bulan}.csv`);
  const kartuRekap = (r, bulan) => h('article', { class: 'card' },
    person(r.nama, r.instansi, pill(`${r.hadir} hadir`, r.hadir > 0 ? 'green' : '')),
    tiles([['Hari Kerja', r.hariKerja], ['Hadir', r.hadir, 'green'], ['WFO', r.wfo], ['WFH', r.wfh],
      ['Izin', r.izin, 'amber'], ['Sakit', r.sakit, 'rose'], ['Telat', r.telat, r.telat > 0 ? 'amber strong' : ''], ['Tanpa Ket.', r.tanpaKeterangan]]),
    tandaPills([r.lupaPulang ? `${r.lupaPulang}x lupa absen pulang` : null, r.lupaMasuk ? `${r.lupaMasuk}x lupa absen masuk` : null].filter(Boolean)),
    h('div', { class: 'card-foot' }, h('span', { class: 'muted small' }, 'Unduh rekap'), tombolUnduh(r, bulan, 'csv'), lengkap ? tombolUnduh(r, bulan, 'pdf') : null));
  const load = () => {
    if (!month.value) month.value = monthOf(me.today);
    const bulan = month.value;
    exp.reset();
    return loadInto(out, () => api('admin.rekap', { bulan }), (data) => renderRows(data, bulan));
  };
  const renderRows = (data, bulan) => {
    exp.set(data, bulan);
    return h('div', {},
      h('h2', { class: 'rekap-title' }, `Rekap Presensi Magang Bawaslu Malang, ${formatBulan(bulan)}`),
      h('details', { class: 'help no-print' }, h('summary', {}, icon(AI.tanya), h('span', {}, 'Cara membaca rekap'), icon(AI.panah)),
        h('p', {}, `Hari kerja = Senin–Jumat dalam periode magang sampai hari ini. Hadir bisa termasuk kerja di akhir pekan. ${fiturBaru(me) ? 'Hari libur di tab Info tidak dihitung. ' : ''}Tanpa Ket. = hari kerja tanpa catatan presensi (hari ini belum dihitung). Lupa absen pulang = hari yang sudah lewat tanpa jam pulang, atau ditandai admin saat koreksi; hari itu tetap dihitung hadir.`)),
      data.length ? h('div', { class: 'no-print' }, searchList(data, ['nama', 'instansi'], (r) => kartuRekap(r, bulan)))
        : emptyState(AI.kalender, 'Belum ada data rekap', 'Tidak ada peserta pada bulan ini.'),
      h('div', { class: 'print-only' }, table(REKAP_COLS, data))); // hasil cetak tetap berupa tabel supaya hemat kertas
  };
  month.addEventListener('change', load);
  el.append(toolbar(h('label', {}, 'Bulan', month), exp.button,
    iconBtn(AI.cetak, 'Cetak / PDF', { class: 'primary', onclick: () => { buangLaporan(); window.print(); } })), out);
  load();
  return () => { disposed = true; buangLaporan(); };
}

/* ---------------- Peserta ---------------- */

function renderPeserta(el) {
  let known = []; // peserta yang sudah dimuat, untuk mencegah email ganda saat menambah
  let dialog = null;
  const jumlah = h('p', { class: 'muted small' }, 'Memuat...');
  // Baru aktif setelah daftar termuat: cek email ganda butuh daftar.
  const addBtn = iconBtn(AI.tambah, 'Tambah Peserta', { class: 'primary', disabled: true, onclick: () => { dialog = formPeserta({}, known, load); } });
  const out = h('div');

  const load = () => {
    addBtn.disabled = true;
    return loadInto(out, () => api('admin.peserta.list'), (rows) => {
      known = rows;
      addBtn.disabled = false;
      jumlah.textContent = `${rows.length} peserta terdaftar`;
      return rows.length
        ? searchList(rows, ['nama', 'instansi', 'email'], kartuPeserta, { label: 'Cari nama, instansi, atau email', minRows: 2 })
        : emptyState(AI.userCek, 'Belum ada peserta', 'Tekan Tambah Peserta untuk mendaftarkan yang pertama.');
    });
  };

  const tgl = (t) => (t ? formatTanggal(t).split(', ').pop() : '...');
  const kartuPeserta = (p) => {
    const aktif = p.aktif === 'Y';
    return h('article', { class: 'card' },
      person(p.nama, p.email, badge(aktif ? 'Aktif' : 'Nonaktif')),
      h('div', { class: 'meta' },
        p.instansi ? h('span', {}, icon(AI.toga), p.instansi) : null,
        h('span', {}, icon(AI.kalender), `${tgl(p.tanggal_mulai)} – ${tgl(p.tanggal_selesai)}`)),
      h('div', { class: 'card-foot start' },
        iconBtn(AI.edit, 'Edit', { class: 'small', 'aria-label': `Edit ${p.nama}`, onclick: () => { dialog = formPeserta(p, known, load); } }),
        iconBtn(aktif ? AI.userX : AI.userCek, aktif ? 'Nonaktifkan' : 'Aktifkan', { class: `small ${aktif ? 'danger' : 'ok'}`, 'aria-label': `${aktif ? 'Nonaktifkan' : 'Aktifkan'} ${p.nama}`, onclick: (ev) => toggleAktif(p, ev.currentTarget) })));
  };

  // Nonaktif/aktif cepat dari kartu; semua kolom lain dikirim apa adanya (admin.peserta.save mengganti seluruh baris).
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

  const head = pageHead('Peserta', null, addBtn);
  head.firstChild.append(jumlah);
  el.append(head, out);
  load();
  return () => dialog?.close();
}

/** Dialog tambah (p = {}) atau edit peserta. onSaved dipanggil setelah tersimpan. */
function formPeserta(p, known, onSaved) {
  const edit = Boolean(p.email);
  let saving = false;
  const f = {
    email: h('input', { type: 'email', placeholder: 'nama@gmail.com', readonly: edit }),
    nama: h('input', { type: 'text', maxlength: 100, placeholder: 'Nama lengkap peserta' }),
    instansi: h('input', { type: 'text', maxlength: 150, placeholder: 'Kampus / sekolah' }),
    aktif: h('select', {}, h('option', { value: 'Y' }, 'Aktif'), h('option', { value: 'N' }, 'Nonaktif')),
    tanggal_mulai: h('input', { type: 'date' }),
    tanggal_selesai: h('input', { type: 'date' }),
  };
  const nilai = () => Object.fromEntries(Object.entries(f).map(([k, input]) => [k, input.value]));
  const isi = () => Object.entries(f).forEach(([k, input]) => { input.value = p[k] || (k === 'aktif' ? 'Y' : ''); });
  isi();
  const base = JSON.stringify(nilai());
  const updateDirty = () => setDirty('peserta', JSON.stringify(nilai()) !== base);
  const error = h('p', { class: 'error small', role: 'alert' });
  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Simpan Peserta');
  const resetBtn = h('button', { class: 'btn', type: 'button', onclick: () => { if (edit) return dlg.close(); isi(); error.textContent = ''; updateDirty(); } }, edit ? 'Batal' : 'Kosongkan');

  const form = h('form', { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    if (saving) return;
    error.textContent = '';
    const email = f.email.value.trim().toLowerCase();
    if (!edit && known.some((k) => String(k.email).trim().toLowerCase() === email)) {
      error.textContent = 'Email sudah terdaftar. Tekan Edit di kartu peserta untuk mengubah.';
      return;
    }
    saving = true;
    setBusy(saveBtn, true, 'Menyimpan...');
    resetBtn.disabled = true;
    await withBusy(async () => {
      try {
        await api('admin.peserta.save', nilai());
        saving = false;
        toast('Peserta tersimpan.', 'success');
        dlg.close();
        onSaved();
      } catch (e) {
        error.textContent = e.message;
        saving = false;
        setBusy(saveBtn, false);
        resetBtn.disabled = false;
      }
    });
  } },
  h('label', {}, 'Email Google', f.email), h('label', {}, 'Nama lengkap', f.nama), h('label', {}, 'Instansi', f.instansi), h('label', {}, 'Status', f.aktif),
  h('div', { class: 'times' }, h('label', {}, 'Tanggal mulai', f.tanggal_mulai), h('label', {}, 'Tanggal selesai', f.tanggal_selesai)),
  h('p', { class: 'note' }, icon(AI.info), h('span', {}, 'Ganti email peserta: nonaktifkan baris lama (dan isi tanggal selesai), lalu tambah peserta baru.')),
  error, h('div', { class: 'row actions' }, resetBtn, saveBtn));
  Object.values(f).forEach((input) => { input.addEventListener('input', updateDirty); input.addEventListener('change', updateDirty); });
  const dlg = modal(edit ? 'Edit Peserta' : 'Tambah Peserta', form);
  dlg.addEventListener('cancel', (ev) => { if (saving) ev.preventDefault(); });
  dlg.addEventListener('close', () => setDirty('peserta', false));
  return dlg;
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
      ? h('div', { class: 'cards' }, data.map((r) => h('article', { class: 'card' },
        person(r.nama, formatTanggal(r.tanggal)), h('p', { class: 'multiline' }, r.kegiatan), r.link_lampiran ? h('p', {}, link(r.link_lampiran, 'Lihat lampiran')) : null)))
      : emptyState(AI.buku, 'Belum ada logbook', `Belum ada catatan kegiatan untuk ${formatBulan(key.bulan)}.`);
  };
  month.addEventListener('change', load);
  who.addEventListener('change', load);
  el.append(pageHead('Logbook Magang', 'Tinjau laporan aktivitas harian peserta magang.'), toolbar(h('label', {}, 'Bulan', month), h('label', {}, 'Peserta', who),
    exp.button), out);
  load();
}
