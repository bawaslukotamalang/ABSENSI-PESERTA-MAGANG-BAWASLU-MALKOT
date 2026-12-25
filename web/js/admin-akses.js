import { api } from './api.js';
import { h, icon, toast, setBusy, loadInto } from './ui.js';
import { AI, iconBtn, iconBox, person, pill } from './komponen.js';
import { withBusy, setDirty } from './busy.js';

/** Kartu kelola admin di tab Info. Mengembalikan { el, dispose }. */
export function kartuAdmin(me) {
  const email = h('input', { type: 'email', placeholder: 'nama@gmail.com', autocomplete: 'off' });
  const nama = h('input', { type: 'text', maxlength: 100, placeholder: 'Nama lengkap' });
  const addBtn = iconBtn(AI.tambah, 'Tambah admin', { class: 'primary', type: 'submit' });
  const list = h('div', { class: 'info-list' });
  const updateDirty = () => setDirty('akses', Boolean(email.value || nama.value));
  [email, nama].forEach((x) => x.addEventListener('input', updateDirty));

  /** Kirim perubahan; server membalas daftar terbaru. Mengembalikan true bila berhasil. */
  async function kirim(btn, action, data, pesan, pesanFolder) {
    let ok = false;
    setBusy(btn, true, 'Memproses...');
    await withBusy(async () => {
      try {
        const res = await api(action, data);
        list.replaceChildren(...res.admin.map(baris));
        toast(res.folder ? pesan : `${pesan} ${pesanFolder}`, res.folder ? 'success' : 'error');
        ok = true;
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        setBusy(btn, false);
      }
    });
    return ok;
  }

  const baris = (a) => h('div', { class: 'admin-row' }, person(a.nama, a.email, a.email === me.email
    ? pill('Kamu', 'green')
    : iconBtn(AI.hapus, 'Hapus', { class: 'small danger', 'aria-label': `Hapus ${a.nama}`, onclick: (ev) => {
      if (window.confirm(`Hapus ${a.nama} dari admin? Aksesnya ke aplikasi dan folder foto langsung dicabut.`)) {
        kirim(ev.currentTarget, 'admin.akses.delete', { email: a.email }, `${a.nama} bukan admin lagi.`, 'Akses folder fotonya gagal dicabut; cabut manual di Google Drive.');
      }
    } })));

  const el = h('form', { class: 'card', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    if (addBtn.disabled) return;
    const data = { email: email.value.trim(), nama: nama.value.trim() };
    if (await kirim(addBtn, 'admin.akses.save', data, `${data.nama} sekarang admin.`, 'Folder foto gagal dibagikan; bagikan manual di Google Drive.')) {
      email.value = '';
      nama.value = '';
      updateDirty();
    }
  } },
  h('div', { class: 'card-title top' }, iconBox(AI.perisai, 'green'), h('div', {}, h('h3', {}, 'Admin'), h('p', { class: 'muted small' }, 'Admin login dengan akun Google masing-masing.'))),
  h('label', {}, 'Email Google', email), h('label', {}, 'Nama', nama),
  h('p', { class: 'note' }, icon(AI.info), h('span', {}, 'Admin bisa melihat semua data peserta, termasuk foto selfie, lokasi, dan surat sakit. Tambahkan hanya orang yang berwenang.')),
  addBtn, list);

  loadInto(list, () => api('admin.akses.list'), (data) => h('div', {}, data.admin.map(baris)));
  return { el, dispose: () => setDirty('akses', false) };
}
