// Helper DOM kecil. Selalu pakai textContent (lewat h) → aman dari XSS.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) {
      if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      continue; // jangan pernah jadikan inline handler (setAttribute)
    }
    if (k === 'class') el.className = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SVGNS = 'http://www.w3.org/2000/svg';
/** Ikon garis 24x24 dari satu path SVG (dekoratif, disembunyikan dari pembaca layar). */
export function icon(d) {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVGNS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

export const ICONS = {
  dasbor: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  presensi: 'M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21zM9.5 9.8l1.9 1.9 3.3-3.6',
  riwayat: 'M12 7v5l3.5 2M21 12a9 9 0 11-9-9 9 9 0 019 9z',
  logbook: 'M6 3h11a2 2 0 012 2v16H7a2 2 0 01-2-2V4a1 1 0 011-1zM5 18a2 2 0 012-2h12M9 8h6',
  harian: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  rekap: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
  info: 'M4 10v4h3l8 5V5L7 10zM18.5 9a4 4 0 010 6',
  peserta: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20v-1a5 5 0 0110 0v1M16 11a2.5 2.5 0 100-5M18 14.5a4 4 0 013 4V20',
};

export function clear(el) {
  el.replaceChildren();
}

let toastTimers = [];
export function toast(message, type = 'info') {
  const el = document.getElementById('toast');
  const isError = type === 'error';
  // Dialog modal menutupi seluruh halaman (top layer): tampilkan toast di dalamnya supaya tetap terlihat.
  (document.querySelector('dialog.modal[open]') || document.body).append(el);
  toastTimers.forEach(clearTimeout);
  el.setAttribute('role', isError ? 'alert' : 'status');
  el.setAttribute('aria-live', isError ? 'assertive' : 'polite');
  el.textContent = message;
  el.className = `toast ${type} show`;
  toastTimers = [setTimeout(() => {
    el.classList.remove('show');
    // kosongkan teks setelah fade-out supaya teks lama tidak tertinggal di DOM
    toastTimers = [setTimeout(() => { el.textContent = ''; }, 400)];
  }, isError ? 10_000 : 3000)];
}

export function setBusy(btn, busy, busyLabel = 'Memproses...') {
  const el = btn.querySelector?.('.btn-label') || btn; // tombol berikon: hanya teksnya yang diganti
  if (busy) {
    if (btn.dataset.label === undefined) btn.dataset.label = el.textContent; // jangan timpa label asli
    el.textContent = busyLabel;
    btn.disabled = true;
  } else {
    if (btn.dataset.label !== undefined) el.textContent = btn.dataset.label;
    delete btn.dataset.label;
    btn.disabled = false;
  }
}

// Hanya link ke Google Drive/Docs/Maps. Mengembalikan URL ter-normalisasi atau null.
const ALLOWED_HOSTS = new Set(['drive.google.com', 'docs.google.com', 'www.google.com']);
export function safeUrl(url) {
  try {
    const u = new URL(String(url ?? ''));
    return u.protocol === 'https:' && ALLOWED_HOSTS.has(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

export function link(url, label) {
  const href = safeUrl(url);
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label) : '';
}

/** ID file dari tautan Drive (…/file/d/ID/…), atau null. */
export function driveId(url) {
  const href = safeUrl(url);
  return href ? (/\/file\/d\/([\w-]+)/.exec(new URL(href).pathname)?.[1] ?? null) : null;
}

const thumbSrc = (id, w) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w}`;

/** Thumbnail foto Drive; klik → <dialog> ukuran besar. Gagal dimuat → tautan teks biasa. */
export function thumb(url, label) {
  const id = driveId(url);
  if (!id) return link(url, label);
  const img = h('img', { class: 'thumb', src: thumbSrc(id, 160), alt: label, loading: 'lazy', referrerpolicy: 'no-referrer' });
  const btn = h('button', { class: 'thumb-btn', type: 'button', title: label, 'aria-label': `Perbesar ${label}` }, img, h('span', { class: 'small muted' }, label));
  img.addEventListener('error', () => btn.replaceWith(link(url, label)));
  btn.addEventListener('click', () => {
    const dlg = h('dialog', { class: 'lightbox' },
      h('img', { src: thumbSrc(id, 1000), alt: label, referrerpolicy: 'no-referrer' }),
      h('div', { class: 'row' }, link(url, 'Buka di Drive'), h('button', { class: 'btn small', type: 'button', onclick: () => dlg.close() }, 'Tutup')));
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    dlg.showModal();
  });
  return btn;
}

export function monthOf(dateStr) {
  return String(dateStr).slice(0, 7);
}

/** Geser tanggal 'yyyy-MM-dd' sebanyak n hari (aritmetika UTC, bebas zona waktu perangkat). */
export function addDays(dateStr, n) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function formatTanggal(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return String(dateStr);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${HARI[dow]}, ${String(d).padStart(2, '0')} ${BULAN[m - 1]} ${y}`;
}

const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/** 'yyyy-MM' → 'Oktober 2026'. */
export function formatBulan(bulan) {
  const [y, m] = String(bulan).split('-').map(Number);
  return BULAN_PANJANG[m - 1] ? `${BULAN_PANJANG[m - 1]} ${y}` : String(bulan);
}

/** '07:15:00' → '07:15' (detik tetap ada di Sheet dan CSV). */
export function formatJam(jam) {
  return String(jam ?? '').slice(0, 5);
}

const FLAG_TEKS = { AKURASI_RENDAH: 'Akurasi GPS rendah', KOREKSI_ADMIN: 'Dikoreksi admin', LUPA_CHECKIN: 'Lupa absen masuk', LUPA_CHECKOUT: 'Lupa absen pulang', TELAT_ABSEN: 'Telat absen' };
/** Keterangan yang bisa dipilih admin saat koreksi (sama dengan CORE_JENIS_KOREKSI di Core.js). */
export const JENIS_KOREKSI = ['LUPA_CHECKIN', 'LUPA_CHECKOUT', 'TELAT_ABSEN'].map((id) => [id, FLAG_TEKS[id]]);
const BUKAN_CURIGA = new Set(['KOREKSI_ADMIN', ...JENIS_KOREKSI.map(([id]) => id)]);

export const daftarFlag = (flags) => String(flags ?? '').split(',').map((f) => f.trim()).filter(Boolean);
/** Hanya flag yang perlu diperiksa admin (mis. GPS tidak akurat), tanpa tanda koreksi. */
export const flagCuriga = (flags) => daftarFlag(flags).filter((f) => !BUKAN_CURIGA.has(f)).join(',');

/**
 * Tanda untuk satu hari presensi: telat, lupa absen, dikoreksi. Telat dan lupa pulang juga dihitung otomatis
 * tanpa menunggu koreksi, dengan aturan yang sama seperti rekap di server.
 */
export function tandaHari(r, { batasTelat, today }) {
  if (r.status !== 'Masuk') return daftarFlag(r.flags).includes('KOREKSI_ADMIN') ? ['Dikoreksi admin'] : [];
  const f = new Set(daftarFlag(r.flags));
  const jam = String(r.jam_masuk || '').padStart(8, '0');
  return [
    f.has('TELAT_ABSEN') ? 'Telat absen' : r.telat === 'Ya' || (r.jam_masuk && jam > `${batasTelat}:00`) ? 'Telat' : null,
    f.has('LUPA_CHECKIN') ? 'Lupa absen masuk' : null,
    f.has('LUPA_CHECKOUT') || (!r.jam_pulang && r.tanggal < today) ? 'Lupa absen pulang' : null,
    f.has('KOREKSI_ADMIN') ? 'Dikoreksi admin' : null,
  ].filter(Boolean);
}
/** Kode flag backend → teks yang mudah dibaca; kode tak dikenal ditampilkan apa adanya. */
export function formatFlags(flags) {
  return String(flags ?? '').split(',').filter(Boolean).map((f) => {
    const kode = f.trim().replace(/_PULANG$/, '');
    const teks = FLAG_TEKS[kode];
    return teks ? teks + (kode === f.trim() ? '' : ' (pulang)') : f.trim();
  }).join(', ');
}

/** Kembalikan toast ke <body> sebelum dialog yang menampungnya dibuang. */
function lepasToast(dlg) {
  const el = dlg.querySelector('#toast');
  if (el) document.body.append(el);
}

/**
 * Dialog form. Mengembalikan elemen <dialog> yang sudah terbuka; elemen dibuang otomatis saat ditutup.
 * Tombol tutup memicu event 'cancel' seperti Esc, jadi bisa dicegah dengan preventDefault().
 */
export function modal(title, ...children) {
  const tutup = h('button', { class: 'modal-close', type: 'button', 'aria-label': 'Tutup', onclick: () => { if (dlg.dispatchEvent(new Event('cancel', { cancelable: true }))) dlg.close(); } }, icon('M18 6L6 18M6 6l12 12'));
  const dlg = h('dialog', { class: 'modal', 'aria-label': title }, h('div', { class: 'modal-head' }, h('h3', {}, title), tutup), ...children);
  dlg.addEventListener('close', () => { lepasToast(dlg); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function segmented(options, initial, onChange, label) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  options.forEach((opt) => {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(opt === initial), class: opt === initial ? 'active' : '' }, opt);
    b.addEventListener('click', () => {
      wrap.querySelectorAll('button').forEach((x) => { x.classList.remove('active'); x.setAttribute('aria-checked', 'false'); });
      b.classList.add('active');
      b.setAttribute('aria-checked', 'true');
      onChange(opt);
    });
    wrap.append(b);
  });
  // Matikan/hidupkan semua pilihan (mis. saat form sedang mengirim).
  wrap.setDisabled = (disabled) => wrap.querySelectorAll('button').forEach((x) => { x.disabled = Boolean(disabled); });
  return wrap;
}

/**
 * columns: [{ label, key } | { label, render: (row) => Node|string }], plus cls opsional untuk tata letak HP:
 * c-title (judul), c-side (kanan atas), c-sub (baris penuh), c-actions (tombol); tanpa cls = sel kecil berlabel.
 */
export function table(columns, rows) {
  return h('div', { class: 'table-wrap' },
    h('table', {},
      h('thead', {}, h('tr', {}, columns.map((c) => h('th', { class: c.cls }, c.label)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, columns.map((c) => h('td', { class: c.cls || 'c-num', 'data-label': c.label }, c.render ? c.render(r) : (r[c.key] ?? '')))))),
    ));
}

/** Deretan kartu ringkasan angka. items: [[label, nilai, kelas?]] */
export function stats(items) {
  return h('div', { class: 'stats' }, items.map(([label, value, cls]) => h('div', { class: `stat ${cls || ''}` }, h('strong', {}, value), h('span', {}, label))));
}

export function badge(status) {
  return h('span', { class: `badge ${status || 'Belum'}` }, status || 'Belum absen');
}

/**
 * Tab sederhana. render(el) boleh mengembalikan fungsi cleanup (mis. matikan kamera).
 * initialId (opsional): tab yang dibuka pertama; id tak dikenal → tab pertama.
 * Mengembalikan dispose(): menjalankan cleanup tab aktif (idempotent); dispose.current() = id tab aktif.
 */
export function tabs(container, defs, initialId) {
  const nav = h('nav', { class: 'tabs', role: 'tablist' });
  const body = h('div', { role: 'tabpanel' });
  let cleanup = null;
  let currentId = null;
  let observer = null;
  const cleanupTab = () => {
    const fn = cleanup;
    cleanup = null;
    if (typeof fn === 'function') fn();
  };
  // dispose akhir: cleanup tab aktif + lepas ResizeObserver (idempotent)
  const dispose = () => {
    observer?.disconnect();
    observer = null;
    cleanupTab();
  };
  const show = (id) => {
    cleanupTab();
    currentId = id;
    nav.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    clear(body);
    cleanup = defs.find((d) => d.id === id).render(body);
  };
  defs.forEach((d) => nav.append(h('button', { type: 'button', role: 'tab', 'aria-selected': 'false', 'data-tab': d.id, onclick: () => show(d.id) }, ICONS[d.id] ? icon(ICONS[d.id]) : null, d.label)));
  // Petunjuk visual (class "more") bila tab masih bisa digulir ke kanan.
  const updateFade = () => nav.classList.toggle('more', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
  nav.addEventListener('scroll', updateFade, { passive: true });
  container.append(nav, body);
  show(defs.some((d) => d.id === initialId) ? initialId : defs[0].id);
  updateFade();
  if (typeof ResizeObserver !== 'undefined') { observer = new ResizeObserver(updateFade); observer.observe(nav); }
  dispose.current = () => currentId;
  return dispose;
}

/** Muat data async ke dalam `out` dengan state loading/error. Respons lama diabaikan. */
export async function loadInto(out, loader, renderRows) {
  const id = String((Number(out.dataset.req) || 0) + 1);
  out.dataset.req = id;
  out.replaceChildren(h('p', { class: 'muted' }, 'Memuat...'));
  try {
    const data = await loader();
    if (out.dataset.req !== id) return;
    out.replaceChildren(renderRows(data));
  } catch (e) {
    if (out.dataset.req !== id) return;
    out.replaceChildren(h('p', { class: 'error' }, e.message));
  }
}
