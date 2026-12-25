import { api } from './api.js';
import { h, table, formatTanggal, formatBulan, formatJam, tandaHari } from './ui.js';

/** Gabungkan presensi dan logbook satu bulan menjadi satu baris per tanggal, urut dari awal bulan. */
export function gabungLaporan(absensi, logbook) {
  const byDate = new Map();
  for (const r of absensi) byDate.set(r.tanggal, { ...r, kegiatan: '' });
  for (const l of logbook) byDate.set(l.tanggal, { ...(byDate.get(l.tanggal) || { tanggal: l.tanggal }), kegiatan: l.kegiatan });
  return [...byDate.values()].sort((a, z) => (a.tanggal < z.tanggal ? -1 : 1));
}

/**
 * Buang laporan dari halaman. Dipanggil saat meninggalkan tab, bukan di 'afterprint': sebagian browser HP
 * memicu 'afterprint' sebelum pratinjau selesai digambar sehingga hasil cetaknya kosong.
 */
export function buangLaporan() {
  document.querySelector('.report')?.remove();
}

/** Buka dialog cetak berisi laporan bulanan peserta (presensi + logbook) untuk kampus/sekolah. */
export async function cetakLaporan(me, bulan, batal = () => false) {
  const [absensi, logbook] = await Promise.all([api('absen.riwayat', { bulan }), api('logbook.list', { bulan })]);
  if (batal()) return; // tab sudah ditinggalkan saat data dimuat
  const rows = gabungLaporan(absensi, logbook).map((r) => ({ ...r, tanda: tandaHari(r, { batasTelat: me.config.batasTelat, today: me.today }).join(', ') }));
  if (!rows.length) throw new Error('Belum ada presensi atau logbook di bulan ini.');
  const n = (s) => absensi.filter((r) => r.status === s).length;
  cetak(me, bulan, `${n('Masuk')} hadir, ${n('Izin')} izin, ${n('Sakit')} sakit`, rows);
}

/** Cetak rekap satu peserta dari data admin.rekap.peserta; tiap baris rincian sudah punya teks `tanda`. */
export function cetakRekapPeserta({ rekap: r, rincian }, bulan) {
  cetak(r, bulan, `${r.hadir} hadir dari ${r.hariKerja} hari kerja (WFO ${r.wfo}, WFH ${r.wfh}), ${r.izin} izin, ${r.sakit} sakit, ${r.telat} telat, ${r.lupaPulang ? `${r.lupaPulang} lupa absen pulang, ` : ''}${r.lupaMasuk ? `${r.lupaMasuk} lupa absen masuk, ` : ''}${r.tanpaKeterangan} tanpa keterangan`, rincian);
}

function cetak(orang, bulan, ringkasan, rows) {
  const info = [['Nama', orang.nama], ['Instansi', orang.instansi], ['Bulan', formatBulan(bulan)], ['Ringkasan', ringkasan]];
  buangLaporan();
  const report = h('section', { class: 'report' },
    h('h1', {}, 'Laporan Kegiatan Magang, Bawaslu Kota Malang'),
    h('dl', {}, info.filter(([, v]) => v).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, `: ${v}`)])),
    table([
      { label: 'Tanggal', render: (r) => formatTanggal(r.tanggal) },
      { label: 'Status', key: 'status' }, { label: 'Mode', key: 'mode' },
      { label: 'Masuk', render: (r) => formatJam(r.jam_masuk) }, { label: 'Pulang', render: (r) => formatJam(r.jam_pulang) },
      { label: 'Keterangan', key: 'tanda' },
      { label: 'Kegiatan', render: (r) => h('div', { class: 'multiline' }, r.kegiatan) },
    ], rows),
    h('div', { class: 'sign' }, 'Mengetahui,', h('br'), 'Pembimbing lapangan', h('div')));
  document.body.append(report);
  window.print();
}
