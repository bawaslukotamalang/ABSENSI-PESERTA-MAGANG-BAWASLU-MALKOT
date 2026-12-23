import { api } from './api.js';
import { h, clear, toast, setBusy, segmented, modal, formatTanggal, formatJam } from './ui.js';
import { withBusy, setDirty } from './busy.js';

/** Dialog admin untuk membetulkan presensi satu peserta (r = baris admin.harian). onSaved dipanggil setelah tersimpan. */
export function bukaKoreksi(r, tanggal, onSaved) {
  const a = r.absensi;
  let status = a?.status || 'Masuk';
  let mode = a?.mode || 'WFO';
  let saving = false;
  const masuk = h('input', { type: 'time', value: formatJam(a?.jam_masuk) });
  const pulang = h('input', { type: 'time', value: formatJam(a?.jam_pulang) });
  const alasan = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Contoh: lupa absen pulang, sudah dikonfirmasi' });
  const error = h('p', { class: 'error small', role: 'alert' });
  const area = h('div');
  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Simpan koreksi');
  const cancelBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => dlg.close() }, 'Batal');

  const draw = () => {
    clear(area);
    if (status !== 'Masuk') return;
    area.append(
      h('div', { class: 'field' }, h('div', { class: 'label' }, 'Mode kerja'), segmented(['WFO', 'WFH'], mode, (v) => { mode = v; }, 'Mode kerja')),
      h('div', { class: 'times' }, h('label', {}, 'Jam masuk', masuk), h('label', {}, 'Jam pulang', pulang)));
  };

  const form = h('form', { novalidate: true },
    h('p', { class: 'muted small' }, `${r.nama} · ${formatTanggal(tanggal)}`),
    h('div', { class: 'field' }, h('div', { class: 'label' }, 'Status'), segmented(['Masuk', 'Izin', 'Sakit'], status, (v) => { status = v; draw(); }, 'Status presensi')),
    area,
    h('label', {}, 'Alasan koreksi', alasan),
    h('p', { class: 'muted small' }, 'Alasan dan data semula dicatat di kolom catatan, dan bisa dilihat peserta.'),
    error,
    h('div', { class: 'row actions' }, cancelBtn, saveBtn));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (saving) return;
    error.textContent = '';
    if (status === 'Masuk' && !masuk.value) { error.textContent = 'Jam masuk wajib diisi.'; return masuk.focus(); }
    if (alasan.value.trim().length < 5) { error.textContent = 'Tulis alasan koreksi (minimal 5 karakter).'; return alasan.focus(); }
    saving = true;
    setBusy(saveBtn, true, 'Menyimpan...');
    cancelBtn.disabled = true;
    await withBusy(async () => {
      try {
        // Tanpa retry otomatis: request yang terulang akan menambah jejak koreksi dua kali.
        await api('admin.absensi.koreksi', { email: r.email, tanggal, status, mode, jam_masuk: masuk.value, jam_pulang: pulang.value, alasan: alasan.value }, { retries: 0 });
        toast(`Presensi ${r.nama} dikoreksi.`, 'success');
        saving = false;
        dlg.close();
        onSaved();
      } catch (e) {
        error.textContent = e.message; // toast tertutup dialog, jadi tampilkan di dalam form
        saving = false;
        setBusy(saveBtn, false);
        cancelBtn.disabled = false;
      }
    });
  });
  draw();
  const dlg = modal('Koreksi presensi', form);
  setDirty('koreksi', true); // jangan muat ulang aplikasi selama dialog terbuka
  dlg.addEventListener('cancel', (ev) => { if (saving) ev.preventDefault(); });
  dlg.addEventListener('close', () => setDirty('koreksi', false));
  return dlg;
}
