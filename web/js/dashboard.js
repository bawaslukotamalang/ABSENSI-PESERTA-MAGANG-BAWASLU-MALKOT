import { api } from './api.js';
import { h, formatTanggal, badge, stats, loadInto, monthOf, formatJam, formatFlags } from './ui.js';

const pad = (n) => String(n).padStart(2, '0');
/** Map tanggal → keterangan libur (kosong bila backend belum mendukung). */
const liburMap = (me) => new Map((me.libur || []).map((l) => [l.tanggal, l.keterangan]));

function liburNotice(me) {
  const ket = liburMap(me).get(me.today);
  return ket ? h('div', { class: 'card notice' }, h('strong', {}, 'Hari ini libur'), h('div', { class: 'small' }, ket)) : null;
}

const isWeekend = (y, m, d) => [0, 6].includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay());

/** Cincin persentase (conic-gradient). */
function ring(pct, label) {
  return h('div', { class: 'ring', style: `--p:${Math.round(pct)}` }, h('div', {}, h('strong', {}, `${Math.round(pct)}%`), h('span', {}, label)));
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
    ...(me.pengumuman || []).map((p) => h('div', { class: 'card notice' }, h('strong', {}, p.judul), h('p', { class: 'multiline' }, p.isi))),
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
      h('div', { class: 'card panel' },
        ring(Math.min(100, (hadir / hk) * 100), 'kehadiran'),
        h('div', {},
          h('h3', {}, 'Bulan ini'),
          h('p', { class: 'muted small' }, `${hadir} hadir dari ${hk} hari kerja berjalan.`)),
        stats([['Hadir', hadir, 'ok'], ['Izin', count('Izin'), 'warn'], ['Sakit', count('Sakit'), 'bad']])),
      h('div', { class: 'grid2' },
        h('div', { class: 'card' }, h('h3', {}, 'Kalender kehadiran'), calendar(bulan, me.today, byDay, libur)),
        h('div', { class: 'card' }, h('h3', {}, 'Presensi terakhir'),
        rows.length
          ? rows.slice(-5).reverse().map((r) => h('div', { class: 'item' }, h('span', {}, formatTanggal(r.tanggal)), badge(r.status), h('span', { class: 'muted small time' }, r.jam_masuk ? `${formatJam(r.jam_masuk)} – ${formatJam(r.jam_pulang) || '...'}` : '')))
          : h('p', { class: 'muted' }, 'Belum ada data bulan ini.'))));
  });
}

export function renderDasborAdmin(el, me) {
  const out = h('div');
  const bulan = monthOf(me.today);
  el.append(h('div', { class: 'welcome' }, h('div', { class: 'small muted' }, formatTanggal(me.today)), h('h2', {}, 'Dasbor Admin')), liburNotice(me) || '', out);
  loadInto(out, async () => {
    const [harian, rekap] = await Promise.all([api('admin.harian', { tanggal: me.today }), api('admin.rekap', { bulan })]);
    return { harian, rekap };
  }, ({ harian, rekap }) => {
    const st = (s) => harian.filter((r) => r.absensi?.status === s).length;
    const hadir = st('Masuk');
    const belum = harian.filter((r) => !r.absensi);
    const flagged = harian.filter((r) => String(r.absensi?.flags || '').split(',').some((f) => f && f !== 'KOREKSI_ADMIN'));
    const telat = rekap.filter((r) => r.telat > 0).sort((a, b) => b.telat - a.telat).slice(0, 5);
    const list = (rows, render, empty) => (rows.length ? rows.map(render) : h('p', { class: 'muted small' }, empty));
    return h('div', {},
      h('div', { class: 'card panel' },
        ring(harian.length ? (hadir / harian.length) * 100 : 0, 'hadir hari ini'),
        h('div', {},
          h('h3', {}, 'Hari ini'),
          h('p', { class: 'muted small' }, `${hadir} dari ${harian.length} peserta aktif sudah hadir.`)),
        stats([['Hadir', hadir, 'ok'], ['Izin', st('Izin'), 'warn'], ['Sakit', st('Sakit'), 'bad'], ['Belum', belum.length]])),
      h('div', { class: 'grid2' },
        h('div', { class: 'card' }, h('h3', {}, `Belum absen (${belum.length})`),
          list(belum, (r) => h('div', { class: 'item' }, h('span', {}, r.nama), h('span', { class: 'muted small' }, r.instansi)), 'Semua peserta sudah presensi.')),
        h('div', { class: 'card' }, h('h3', {}, `Perlu dicek (${flagged.length})`),
          list(flagged, (r) => h('div', { class: 'item' }, h('span', {}, r.nama), h('span', { class: 'warn small' }, formatFlags(r.absensi.flags))), 'Tidak ada tanda mencurigakan hari ini.'))),
      h('div', { class: 'card' }, h('h3', {}, 'Paling sering telat bulan ini'),
        list(telat, (r) => h('div', { class: 'item' }, h('span', {}, r.nama), h('strong', {}, `${r.telat}x`)), 'Belum ada yang telat bulan ini.')));
  });
}
