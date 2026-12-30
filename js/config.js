/**
 * SIDISIPLIN SPENTAP v3 - Frontend Configuration
 * File: js/config.js
 * Fungsi: Satu sumber konfigurasi untuk index.html, portal.html, & kartu.html.
 */

const APP_CONFIG = {
  // GANTI DENGAN URL WEB APP APPS SCRIPT BARU ANDA:
  API_URL: 'https://script.google.com/macros/s/AKfycbz-Ez69GhqQtnWWhzOyYVEnUrKdMayZKcjTHNoXt3x7UJ424pGHicVkwW1XKqefALPXWQ/exec',

  APP_NAME: 'SIDISIPLIN SPENTAP',
  SCHOOL_NAME: 'SMP Negeri Satu Atap 3 Sukasada',
  VERSION: '3.0.0',

  // Kunci penyimpanan lokal (localStorage)
  STORAGE_KEYS: {
    TOKEN: 'sidisiplin_v3_token',
    USER: 'sidisiplin_v3_user',
    THEME: 'sidisiplin_v3_theme'
  },

  // Satu standar status presensi (selalu huruf kapital, cocok dengan 01_Config.gs)
  ATTENDANCE_STATUS: ['HADIR', 'SAKIT', 'IZIN', 'ALPA', 'TERLAMBAT'],

  STATUS_LABELS: {
    HADIR: 'Hadir',
    SAKIT: 'Sakit',
    IZIN: 'Izin',
    ALPA: 'Alpa',
    TERLAMBAT: 'Terlambat'
  },

  STATUS_COLORS: {
    HADIR: '#10b981',
    SAKIT: '#f59e0b',
    IZIN: '#3b82f6',
    ALPA: '#ef4444',
    TERLAMBAT: '#f97316'
  }
};
