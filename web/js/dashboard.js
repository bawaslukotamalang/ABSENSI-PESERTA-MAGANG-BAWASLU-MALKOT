import { api } from './api.js';
import { h, icon, formatTanggal, badge, stats, loadInto, monthOf, formatJam } from './ui.js';
import { AI, iconBox, pill, ringSvg } from './komponen.js';

const pad = (n) => String(n).padStart(2, '0');
/** Map tanggal → keterangan libur (kosong bila backend belum mendukung). */
const liburMap = (me) => new Map((me.libur || []).map((l) => [l.tanggal, l.keterangan]));

export function liburNotice(me) {
  const ket = liburMap(me).get(me.today);
  return ket ? h('div', { class: 'card notice' }, h('strong', {}, 'Hari ini libur'), h('div', { class: 'small' }, ket)) : null;
}

const isWeekend = (y, m, d) => [0, 6].includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay());

const TUTUP_KEY = 'pengumuman-ditutup';
function idDitutup() {
  try { return new Set(JSON.parse(localStorage.getItem(TUTUP_KEY)) || []); } catch { return new Set(); }
}

/** Kartu pengumuman. Yang ditutup tidak tampil lagi di perangkat ini; pengumuman baru tetap muncul. */
function kartuPengumuman(list) {
  const ditutup = idDitutup();
  return list.filter((p) => !ditutup.has(p.id)).map((p) => {
    const card = h('div', { class: 'card announce' }, iconBox(AI.toa, 'amber'),
      h('div', {}, h('div', { class: 'announce-head' }, h('h3', {}, p.judul), pill('Pengumuman', 'amber')), h('p', { class: 'multiline' }, p.isi)),
      h('button', { class: 'announce-close', type: 'button', 'aria-label': `Tutup pengumuman ${p.judul}`, onclick: () => {
        card.remove();
        // Simpan hanya id yang masih tayang supaya daftarnya tidak terus bertambah.
        const ids = [...idDitutup(), p.id].filter((id) => list.some((x) => x.id === id));
        try { localStorage.setItem(TUTUP_KEY, JSON.stringify(ids)); } catch { /* storage diblokir: tampil lagi nanti */ }
      } }, icon('M18 6L6 18M6 6l12 12')));
    return card;
  });
}

/** Kalender bulan berwarna menurut status; hari akhir pekan/mendatang diredupkan. */
function calendar(bulan, today, byDay, libur) {
  const [y, m] = bulan.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Minggu
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array.from({ length: first }, () => h('i'));
  for (let d = 1; d <= days; d++) {
    const date = `${bulan}-${pad(d)}`;
    const st = byDay.get(date);
    const cls = ['day', st ? `s-${st}` : '', date === today ? 'today' : '', date > today ? 'future' : '', isWeekend(y, m, d) ? 'off' : '', libur.has(date) ? 'libur' : ''].join(' ');
    const ket = [st, libur.get(date)].filter(Boolean).join(', ');
    cells.push(h('div', { class: cls, title: ket ? `${formatTanggal(date)}: ${ket}` : formatTanggal(date) }, d));
  }
  const liburBulanIni = [...libur].filter(([t]) => monthOf(t) === bulan);
  return h('div', {},
    h('div', { class: 'cal-head' }, ['M', 'S', 'S', 'R', 'K', 'J', 'S'].map((x) => h('span', {}, x))),
    h('div', { class: 'cal' }, cells),
    h('div', { class: 'legend small muted' },
      h('span', { class: 'dot s-Masuk' }), 'Hadir', h('span', { class: 'dot s-Izin' }), 'Izin',
      h('span', { class: 'dot s-Sakit' }), 'Sakit', h('span', { class: 'dot' }), 'Belum',
      liburBulanIni.length ? [h('span', { class: 'dot libur' }), 'Libur'] : null),
    liburBulanIni.length ? h('ul', { class: 'libur-list small muted' }, liburBulanIni.map(([t, ket]) => h('li', {}, `${formatTanggal(t)}: ${ket}`))) : null);
}

function workdaysUntil(bulan, today, libur) {
  const [y, m] = bulan.split('-').map(Number);
  const last = bulan === monthOf(today) ? Number(today.slice(8)) : new Date(Date.UTC(y, m, 0)).getUTCDate();
  let n = 0;
  for (let d = 1; d <= last; d++) if (!isWeekend(y, m, d) && !libur.has(`${bulan}-${pad(d)}`)) n++;
  return n;
}

export function renderDasborPeserta(el, me) {
  const bulan = monthOf(me.today);
  const out = h('div');
  el.append(h('div', { class: 'welcome' }, h('div', { class: 'small muted' }, formatTanggal(me.today)), h('h2', {}, `Halo, ${String(me.nama).split(' ')[0]}`)),
    ...kartuPengumuman(me.pengumuman || []),
    out);
  const libur = liburMap(me);
  loadInto(out, () => api('absen.riwayat', { bulan }), (rows) => {
    const byDay = new Map(rows.map((r) => [r.tanggal, r.status]));
    const count = (s) => rows.filter((r) => r.status === s).length;
    const hadir = count('Masuk');
    const hk = workdaysUntil(bulan, me.today, libur) || 1;
    const row = me.absensiHariIni;
    const selesai = row && (row.status !== 'Masuk' || row.jam_pulang);
    const liburHariIni = row ? null : libur.get(me.today);
    const goto = () => document.querySelector('[data-tab="presensi"]')?.click();
    return h('div', {},
      h('div', { class: `card cta${selesai ? ' done' : liburHariIni ? ' notice' : ''}` },
        h('div', {},
          h('strong', {}, liburHariIni ? `Hari ini libur: ${liburHariIni}` : !row ? 'Belum presensi hari ini' : selesai ? 'Presensi hari ini selesai' : 'Sudah masuk, belum pulang'),
          h('div', { class: 'small muted' }, row ? (row.status === 'Masuk' ? `Masuk ${formatJam(row.jam_masuk) || '-'} · Pulang ${formatJam(row.jam_pulang) || '-'}` : `Keterangan: ${row.status}`) : liburHariIni ? 'Tetap bisa presensi kalau kamu bertugas.' : `Batas telat ${me.config.batasTelat}`)),
        h('button', { class: 'btn', type: 'button', onclick: goto }, selesai ? 'Lihat' : 'Presensi')),
      h('div', { class: 'card' },
        h('div', { class: 'summary' }, ringSvg(Math.min(100, (hadir / hk) * 100), 'kehadiran'),
          h('div', {}, h('h3', {}, 'Bulan ini'), h('p', { class: 'muted' }, `${hadir} hadir dari ${hk} hari kerja berjalan.`))),
        stats([['Hadir', hadir, 'ok'], ['Izin', count('Izin'), 'warn'], ['Sakit', count('Sakit'), 'bad']])),
      h('div', { class: 'grid2' },
        h('div', { class: 'card' }, h('h3', {}, 'Kalender kehadiran'), calendar(bulan, me.today, byDay, libur)),
        h('div', { class: 'card' }, h('h3', {}, 'Presensi terakhir'),
        rows.length
          ? [...rows].sort((a, z) => (a.tanggal < z.tanggal ? 1 : -1)).slice(0, 5).map((r) => h('div', { class: 'item' }, h('span', {}, formatTanggal(r.tanggal)), badge(r.status), h('span', { class: 'muted small time' }, r.jam_masuk ? `${formatJam(r.jam_masuk)} – ${formatJam(r.jam_pulang) || '...'}` : '')))
          : h('p', { class: 'muted' }, 'Belum ada data bulan ini.'))));
  });
}
