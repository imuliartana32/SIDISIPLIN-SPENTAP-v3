/**
 * SIDISIPLIN SPENTAP v3 - API Client & Session Helper
 * File: js/api.js
 * Fungsi: Wrapper fetch() ke 02_Router.gs, manajemen token, & toast tunggal.
 */

const Auth = {
  getToken() {
    return localStorage.getItem(APP_CONFIG.STORAGE_KEYS.TOKEN) || '';
  },
  getUser() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.USER);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  },
  setSession(token, user) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.TOKEN, token);
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.USER, JSON.stringify(user));
  },
  clearSession() {
    localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.TOKEN);
    localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.USER);
  },
  hasPermission(perm) {
    const user = this.getUser();
    return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(perm));
  }
};

/**
 * Notifikasi Toast tunggal (menggantikan duplikasi showToast di versi lama).
 * type: 'success' | 'error' | 'warning' | 'info'
 */
function showToast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  // Trigger animasi masuk
  requestAnimationFrame(() => toast.classList.add('show'));

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

/**
 * Memanggil endpoint API di 02_Router.gs.
 * Token sesi otomatis disisipkan jika requireAuth = true.
 */
async function apiCall(action, data = {}, { requireAuth = true } = {}) {
  const payload = { action, ...data };

  if (requireAuth) {
    const token = Auth.getToken();
    if (!token) {
      showToast('Sesi tidak ditemukan. Silakan login kembali.', 'warning');
      throw new Error('NO_TOKEN');
    }
    payload.token = token;
  }

  try {
    // Menggunakan text/plain agar terhindar dari CORS preflight (OPTIONS) di Apps Script
    const response = await fetch(APP_CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status}`);
    }

    const result = await response.json();

    // Deteksi otomatis jika sesi sudah kedaluwarsa di backend
    if (result && result.message && String(result.message).includes('SESI_TIDAK_VALID')) {
      Auth.clearSession();
      showToast('Sesi Anda telah berakhir. Silakan login kembali.', 'warning');
      if (typeof window.onSessionExpired === 'function') {
        window.onSessionExpired();
      }
      throw new Error(result.message);
    }

    return result;
  } catch (err) {
    if (err.message !== 'NO_TOKEN') {
      console.error(`[API Error - ${action}]:`, err);
    }
    throw err;
  }
}

/**
 * Manajemen Tema Dark/Light yang konsisten (tanpa bentrok selektor).
 */
const Theme = {
  init() {
    const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.THEME) || 'dark';
    this.apply(saved);
  },
  apply(mode) {
    const cleanMode = mode === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', cleanMode);
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.THEME, cleanMode);
  },
  toggle() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    this.apply(current === 'dark' ? 'light' : 'dark');
  }
};
