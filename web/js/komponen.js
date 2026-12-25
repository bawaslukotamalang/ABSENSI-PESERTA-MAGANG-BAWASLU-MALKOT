// Komponen tampilan bersama untuk halaman admin dan peserta (gaya di css/app.css).
import { h, icon } from './ui.js';

const CIRCLE = 'M12 2a10 10 0 100 20 10 10 0 000-20z';
const CAL = 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z';
const USER = 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 3a4 4 0 100 8 4 4 0 000-8z';
export const AI = {
  keluar: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  kalender: CAL,
  libur: `${CAL}M9.5 13.5l5 5M14.5 13.5l-5 5`,
  cek: `${CIRCLE}M8.5 12l2.5 2.5 4.5-5`,
  jam: `${CIRCLE}M12 6v6l4 2`,
  sakit: 'M14 4v10.5a4 4 0 11-4 0V4a2 2 0 014 0z',
  belum: `${CIRCLE}M8 12h8`,
  tanya: `${CIRCLE}M9.1 9a3 3 0 015.8 1c0 2-2.9 2.5-2.9 4M12 17.5h.01`,
  info: `${CIRCLE}M12 11v5M12 8h.01`,
  userCek: `${USER}M16 11l2 2 4-4`,
  userX: `${USER}M17 8l5 5M22 8l-5 5`,
  perisai: 'M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3zM9 12l2 2 4-4',
  awas: 'M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0zM12 9v4M12 17h.01',
  unduh: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3',
  cetak: 'M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z',
  tambah: 'M12 5v14M5 12h14',
  edit: 'M17 3a2.8 2.8 0 014 4L7.5 20.5 2 22l1.5-5.5z',
  hapus: 'M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2',
  kirim: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  toga: 'M22 10L12 5 2 10l10 5zM6 12v5c3 3 9 3 12 0v-5',
  panah: 'M6 9l6 6 6-6',
  segarkan: 'M21 12a9 9 0 01-15.5 6.2L3 16M3 21v-5h5M3 12a9 9 0 0115.5-6.2L21 8M21 3v5h-5',
  kamera: 'M14.5 4h-5L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2h-3zM12 10a3 3 0 100 6 3 3 0 000-6z',
  cermin: 'M12 3v18M8 7l-5 10h5zM16 7l5 10h-5z',
  toa: 'M4 10v4h3l8 5V5L7 10zM18.5 9a4 4 0 010 6',
  klip: 'M21 11l-9 9a5.5 5.5 0 01-8-8l9-9a3.7 3.7 0 015.2 5.2l-9 9a1.8 1.8 0 01-2.6-2.6L15 6.5',
  cari: 'M11 3a8 8 0 100 16 8 8 0 000-16zM21 21l-4.3-4.3',
  lokasi: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0116 0zM12 7a3 3 0 100 6 3 3 0 000-6z',
  buku: 'M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14',
};

/** Tombol dengan ikon. Teksnya di .btn-label supaya setBusy() tidak menghapus ikonnya. */
export function iconBtn(d, label, attrs = {}) {
  return h('button', { type: 'button', ...attrs, class: `btn ${attrs.class || ''}` }, icon(d), h('span', { class: 'btn-label' }, label));
}

export function pageHead(title, sub, action) {
  return h('div', { class: 'page-head no-print' }, h('div', {}, h('h2', {}, title), sub ? h('p', { class: 'muted small' }, sub) : null), action || null);
}

/** Lingkaran inisial (dua kata pertama); warna tetap per nama. */
export function initials(nama) {
  const kata = String(nama || '?').trim().split(/\s+/);
  const teks = (kata.length > 1 ? kata[0][0] + kata[1][0] : kata[0].slice(0, 2)).toUpperCase();
  const tone = [...String(nama)].reduce((n, c) => n + c.charCodeAt(0), 0) % 3;
  return h('div', { class: `inisial t${tone}`, 'aria-hidden': 'true' }, teks);
}

/** Baris identitas: inisial, nama, keterangan di bawahnya, dan elemen kanan (badge). */
export function person(nama, sub, right) {
  return h('div', { class: 'person' }, initials(nama), h('div', { class: 'person-text' }, h('h3', {}, nama), sub ? h('p', {}, sub) : null), right || null);
}

/** Empat kotak angka. items: [[label, nilai, warna, ikon?]] */
export function kpi(items) {
  return h('div', { class: 'kpi' }, items.map(([label, value, tone, d]) => h('div', { class: `kpi-item ${tone}` },
    d ? h('span', { class: 'kpi-icon' }, icon(d)) : null, h('strong', {}, value), h('span', {}, label))));
}

/** Kisi angka kecil berlabel di dalam kartu. items: [[label, nilai, warna?]] ; nilai kosong dilewati. */
export function tiles(items) {
  return h('div', { class: 'tiles' }, items.filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .map(([label, value, tone]) => h('div', { class: `tile ${tone || ''}` }, h('span', {}, label), h('strong', {}, value))));
}

export function emptyState(d, title, text) {
  return h('div', { class: 'empty-state' }, h('span', { class: 'empty-icon' }, icon(d)), h('h3', {}, title), text ? h('p', {}, text) : null);
}

export function iconBox(d, tone) {
  return h('span', { class: `icon-box ${tone || ''}` }, icon(d));
}

export function pill(text, tone) {
  return h('span', { class: `pill ${tone || ''}` }, text);
}

/** Deretan label tanda (telat, lupa absen, dikoreksi); null bila tidak ada. */
export function tandaPills(list) {
  return list.length ? h('div', { class: 'tanda' }, list.map((t) => pill(t, t === 'Dikoreksi admin' ? 'sky' : 'amber'))) : null;
}

/** Cincin persentase SVG. */
export function ringSvg(pct, label) {
  const p = Math.round(pct);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('aria-hidden', 'true');
  ['track', 'bar'].forEach((cls) => {
    if (cls === 'bar' && p === 0) return; // ujung membulat akan tampak sebagai titik di 0%
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', '60'); c.setAttribute('cy', '60'); c.setAttribute('r', '50');
    c.setAttribute('pathLength', '100');
    c.setAttribute('class', cls);
    if (cls === 'bar') c.setAttribute('stroke-dasharray', `${p} 100`);
    svg.append(c);
  });
  return h('div', { class: 'ring-svg' }, svg, h('div', {}, h('strong', {}, `${p}%`), h('span', {}, label)));
}

/** Daftar kartu dengan kotak cari. minRows: kotak cari baru muncul bila datanya sebanyak itu. */
export function searchList(rows, keys, render, { label = 'Cari nama atau instansi', minRows = 6 } = {}) {
  const list = (r) => h('div', { class: 'cards' }, r.map(render));
  if (rows.length < minRows) return list(rows);
  const input = h('input', { type: 'search', placeholder: label, 'aria-label': label });
  const info = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const out = h('div', {}, list(rows));
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    const found = rows.filter((r) => keys.some((k) => String(r[k] ?? '').toLowerCase().includes(q)));
    info.textContent = q ? `${found.length} dari ${rows.length} peserta` : '';
    out.replaceChildren(found.length ? list(found) : emptyState(AI.cari, 'Peserta tidak ditemukan', 'Coba kata kunci lain.'));
  });
  return h('div', {}, h('div', { class: 'searchbar no-print' }, icon(AI.cari), input), info, out);
}
