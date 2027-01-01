import './log.js';

const DRAFT = 'npplus.quick-draft';
const T = window.__TAURI__;
const ta = document.getElementById('qn');
const hide = () => T?.window.getCurrentWindow().hide();

ta.value = localStorage.getItem(DRAFT) || '';
ta.oninput = () => localStorage.setItem(DRAFT, ta.value);

function save() {
  const text = ta.value.trim();
  if (!text) return hide();
  localStorage.setItem('npplus.quick.' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text);
  localStorage.removeItem(DRAFT);
  ta.value = '';
  document.getElementById('qstate').textContent = '· saved';
  setTimeout(() => { document.getElementById('qstate').textContent = ''; hide(); }, 350);
}

addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
  else if (e.key === 'Escape') { e.preventDefault(); hide(); }
});
addEventListener('focus', () => ta.focus());
const top = document.getElementById('qtop');
const onTop = () => localStorage.getItem('npplus.quick-top') !== '0';
const applyTop = () => { top.setAttribute('aria-pressed', onTop()); T?.window.getCurrentWindow().setAlwaysOnTop(onTop()).catch(() => {}); };
top.onclick = () => { localStorage.setItem('npplus.quick-top', onTop() ? '0' : '1'); applyTop(); ta.focus(); };
applyTop();
ta.focus();
