import { api } from './api.js';
import { h, icon, formatTanggal, formatFlags, loadInto, monthOf } from './ui.js';
import { liburNotice } from './dashboard.js';
import { AI, pageHead, person, kpi, iconBox, pill, ringSvg } from './admin-ui.js';

/** Flag yang perlu diperiksa admin (koreksi oleh admin sendiri tidak termasuk). */
const mencurigakan = (r) => String(r.absensi?.flags || '').split(',').some((f) => f && f !== 'KOREKSI_ADMIN');

/** Kartu status: ikon, judul, label kanan, lalu keterangan atau daftar nama. */
function statusCard(d, tone, title, label, text, rows) {
  return h('div', { class: 'card status-card' }, iconBox(d, tone),
    h('div', {}, h('div', { class: 'status-head' }, h('h3', {}, title), label),
      rows.length ? h('ul', { class: 'name-list' }, rows) : h('p', { class: 'muted small' }, text)));
}

export function renderDasborAdmin(el, me) {
  const out = h('div');
  const bulan = monthOf(me.today);
  const waktu = h('span', { class: 'pill outline hidden' });
  const head = pageHead('Dasbor Admin', null, waktu);
  head.firstChild.prepend(h('p', { class: 'date-line' }, icon(AI.kalender), formatTanggal(me.today)));
  el.append(head, liburNotice(me) || '', out);
  loadInto(out, async () => {
    const [harian, rekap] = await Promise.all([api('admin.harian', { tanggal: me.today }), api('admin.rekap', { bulan })]);
    return { harian, rekap };
  }, ({ harian, rekap }) => {
    waktu.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date())}`;
    waktu.classList.remove('hidden');
    const st = (s) => harian.filter((r) => r.absensi?.status === s).length;
    const hadir = st('Masuk');
    const belum = harian.filter((r) => !r.absensi);
    const flagged = harian.filter(mencurigakan);
    const telat = rekap.filter((r) => r.telat > 0).sort((a, b) => b.telat - a.telat).slice(0, 5);
    const kosong = harian.length === 0;
    return h('div', {},
      h('div', { class: 'card' },
        h('div', { class: 'summary' }, ringSvg(kosong ? 0 : (hadir / harian.length) * 100, 'hadir hari ini'),
          h('div', {}, pill('Ringkasan kehadiran', 'red'), h('h3', {}, 'Hari ini'),
            h('p', { class: 'muted' }, kosong ? 'Tidak ada peserta aktif hari ini.' : `${hadir} dari ${harian.length} peserta aktif sudah hadir.`))),
        kpi([['Hadir', hadir, 'green', AI.cek], ['Izin', st('Izin'), 'amber', AI.jam], ['Sakit', st('Sakit'), 'rose', AI.sakit], ['Belum', belum.length, 'stone', AI.belum]])),
      statusCard(AI.userCek, belum.length ? 'amber' : 'green', `Belum absen (${belum.length})`, kosong ? null : belum.length ? pill('Menunggu', 'amber') : pill('Aman', 'green'),
        kosong ? 'Tidak ada peserta aktif hari ini.' : 'Semua peserta sudah presensi.',
        belum.map((r) => h('li', {}, h('span', {}, r.nama), h('span', { class: 'muted small' }, r.instansi)))),
      statusCard(AI.perisai, flagged.length ? 'amber' : 'sky', `Perlu dicek (${flagged.length})`, flagged.length ? pill('Cek', 'amber') : kosong ? null : pill('Aman', 'sky'),
        'Tidak ada tanda mencurigakan hari ini.',
        flagged.map((r) => h('li', {}, h('span', {}, r.nama), h('span', { class: 'warn small' }, formatFlags(r.absensi.flags))))),
      h('div', { class: 'card' },
        h('div', { class: 'card-title' }, iconBox(AI.awas, 'amber small'), h('h3', {}, 'Paling sering telat bulan ini')),
        telat.length ? h('div', { class: 'late-list' }, telat.map((r) => person(r.nama, r.instansi, pill(`${r.telat}x`, 'amber')))) : h('p', { class: 'muted small' }, 'Belum ada yang telat bulan ini.')));
  });
}
