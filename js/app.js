/**
 * SIDISIPLIN SPENTAP v3 - Main App Controller (Versi Final Bersih & Sinkron Backend)
 * File: js/app.js
 */

Theme.init();

const State = {
  master: {
    classes: [],
    students: [],
    violationTypes: [],
    violationDetails: []
  },
  violations: [],
  currentView: 'dashboard'
};

const VIEW_TITLES = {
  dashboard:  { title: 'Dashboard', sub: 'Ringkasan kehadiran & kedisiplinan hari ini' },
  attendance: { title: 'Presensi Harian', sub: 'Input presensi massal per kelas' },
  violations: { title: 'Pelanggaran', sub: 'Catat & pantau riwayat pelanggaran siswa' },
  master:     { title: 'Data Master', sub: 'Daftar siswa, kelas, & kode pelanggaran' },
  recap:      { title: 'Rekap Presensi Siswa', sub: 'Rekap persiswa, harian, mingguan, bulanan & semester' },
  profile:    { title: 'Profil & PDF', sub: 'Profil & riwayat kedisiplinan siswa siap cetak A4' },
  bk:         { title: 'Guru BK', sub: 'Catatan rahasia konseling & pembinaan' },
  kesiswaan:  { title: 'Kesiswaan', sub: 'Penanganan & tindak lanjut kesiswaan' },
  masterVio:  { title: 'Master Pelanggaran', sub: 'Kelola jenis, kode, poin & uraian pelanggaran' },
  admin:      { title: 'Admin & Log', sub: 'Backup database & riwayat aktivitas' }
};

window.onSessionExpired = () => showLoginView();

/* ==================== HELPER UMUM ==================== */
function todayIso() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Helper pintar: cocokkan siswa berdasarkan class_id MAUPUN class_name (tanpa peduli huruf besar/spasi)
function getStudentsByClass(cid) {
  const all = (State.master && State.master.students) || [];
  if (!cid) return [...all].sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));

  const selectedClass = (State.master.classes || []).find(c =>
    String(c.class_id) === String(cid) || String(c.class_name) === String(cid)
  );
  const targetId = String(cid || '').trim().toUpperCase();
  const targetName = String(selectedClass?.class_name || cid || '').trim().toUpperCase();

  return all
    .filter(s => {
      const sc = String(s.class_id || s.kelas || s.class_name || '').trim().toUpperCase();
      return sc === targetId || sc === targetName;
    })
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
}

/* ==================== NAVIGASI & SESI ==================== */
function showLoginView() {
  document.getElementById('loginView')?.classList.remove('hidden');
  document.getElementById('appView')?.classList.add('hidden');
}

function showAppView() {
  const user = Auth.getUser();
  if (!user) return showLoginView();

  document.getElementById('loginView')?.classList.add('hidden');
  document.getElementById('appView')?.classList.remove('hidden');
  const badge = document.getElementById('userBadge');
  if (badge) badge.textContent = `${user.full_name} (${user.role})`;

  const btnAdmin = document.getElementById('navAdmin');
  if (btnAdmin) {
    btnAdmin.classList.toggle('hidden', !Auth.hasPermission('AUDIT_LOG_VIEW') && !Auth.hasPermission('BACKUP_MANAGE'));
  }

  switchView('dashboard');
}

function switchView(viewName) {
  State.currentView = viewName;
  document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-panel').forEach(panel => {
    panel.classList.toggle('hidden', panel.id !== `panel-${viewName}`);
  });

  document.querySelectorAll('.floating-mascot').forEach(el => {
    el.style.display = (viewName === 'dashboard') ? '' : 'none';
  });

  const info = VIEW_TITLES[viewName] || VIEW_TITLES.dashboard;
  const elTitle = document.getElementById('pageTitle');
  const elSub = document.getElementById('pageSub');
  if (elTitle) elTitle.textContent = info.title;
  if (elSub) elSub.textContent = info.sub;

  if (viewName === 'dashboard') loadDashboard();
  if (viewName === 'attendance') ensureMaster().then(populateAttendanceSelectors);
  if (viewName === 'violations') ensureMaster().then(() => { populateViolationSelectors(); loadRecentViolations(); });
  if (viewName === 'master') ensureMaster(true).then(renderMasterTables);
  if (viewName === 'admin') loadAdminPanel();
  if (viewName === 'recap')     ensureMaster().then(initRecapView);
  if (viewName === 'profile')   ensureMaster().then(initProfileView);
  if (viewName === 'bk')        ensureMaster().then(initBkView);
  if (viewName === 'kesiswaan') ensureMaster().then(initKesiswaanView);
  if (viewName === 'masterVio') ensureMaster(true).then(renderMasterViolationTables);
}

async function ensureMaster(force = false) {
  if (!force && State.master.students.length > 0) return State.master;
  try {
    const res = await apiCall('getMasterBundle');
    if (res && res.success) {
      State.master = {
        classes: res.classes || [],
        students: res.students || [],
        violationTypes: res.violationTypes || [],
        violationDetails: res.violationDetails || []
      };
    }
  } catch (e) {
    showToast('Gagal memuat data master.', 'error');
  }
  return State.master;
}

/* ==================== DASHBOARD ==================== */
const DashCharts = { today: null, month: null, byClass: null, trend: null };
let clockTimer = null;

function startWitaClock() {
  if (clockTimer) return;
  const update = () => {
    const now = new Date();
    const tgl = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    }).format(now);
    const jam = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(now).replace(/\./g, ':');

    const elClock = document.getElementById('dashLiveClock');
    const elSub = document.getElementById('dashSubTime');
    if (elClock) elClock.textContent = `${tgl} • ${jam} WITA`;
    if (elSub) elSub.textContent = `${jam.replace(/:/g, '.')} WITA`;

    const hour = Number(jam.slice(0, 2));
    let greet = 'Selamat Malam', icon = '🌙';
    if (hour >= 4 && hour < 11) { greet = 'Selamat Pagi'; icon = '🌤️'; }
    else if (hour >= 11 && hour < 15) { greet = 'Selamat Siang'; icon = '☀️'; }
    else if (hour >= 15 && hour < 18) { greet = 'Selamat Sore'; icon = '🌅'; }

    const user = Auth.getUser();
    const elGreet = document.getElementById('dashGreeting');
    if (elGreet && user) elGreet.textContent = `${icon} ${greet}, ${user.full_name}`;
  };
  update();
  clockTimer = setInterval(update, 1000);
}

function animateCount(elId, target, suffix = '') {
  const el = document.getElementById(elId);
  if (!el) return;
  if (target === null || target === undefined || isNaN(target)) {
    el.textContent = '-';
    return;
  }
  const end = Number(target);
  const startTime = performance.now();
  const duration = 650;
  const step = (now) => {
    const p = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(end * eased) + suffix;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderPieChart(key, canvasId, attObj) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === 'undefined') return;
  if (DashCharts[key]) DashCharts[key].destroy();

  const hasData = (attObj.total || 0) > 0;
  DashCharts[key] = new Chart(ctx, {
    type: 'pie',
    data: hasData ? {
      labels: ['Hadir', 'Sakit', 'Izin', 'Alpa', 'Terlambat'],
      datasets: [{
        data: [attObj.HADIR, attObj.SAKIT, attObj.IZIN, attObj.ALPA, attObj.TERLAMBAT],
        backgroundColor: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#a855f7'],
        borderColor: '#1a1226',
        borderWidth: 2
      }]
    } : {
      labels: ['Belum Ada Data'],
      datasets: [{
        data: [100],
        backgroundColor: ['#3b4a5e'],
        borderColor: '#1a1226',
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } }
    }
  });
}

function toggleBgMusic() {
  const audio = document.getElementById('bgMusic');
  const btn = document.getElementById('btnMusicToggle');
  if (!audio || !btn) return;
  if (audio.paused) {
    audio.play().then(() => { btn.textContent = '🔊 Musik On'; }).catch(() => {
      showToast('File assets/musik-latar.mp3 belum tersedia.', 'info');
    });
  } else {
    audio.pause();
    btn.textContent = '🔇 Musik Off';
  }
}

async function renderDashClassPills() {
  const box = document.getElementById('dashClassPills');
  if (!box || !Auth.getToken()) return;
  try {
    await ensureMaster();
    const students = (State.master && State.master.students) || [];
    const classes = (State.master && State.master.classes) || [];

    const classMap = {};
    const map = {};
    classes.forEach(c => {
      const name = c.class_name || c.name || c.class_id;
      if (name) {
        map[name] = { total: 0, L: 0, P: 0 };
        classMap[String(c.class_id).trim().toUpperCase()] = name;
        classMap[String(name).trim().toUpperCase()] = name;
      }
    });

    let grandTotal = 0, grandL = 0, grandP = 0;
    students.forEach(s => {
      const rawCls = String(s.class_id || s.class_name || s.kelas || 'Lainnya').trim().toUpperCase();
      const cls = classMap[rawCls] || s.class_name || s.class_id || 'Lainnya';
      if (!map[cls]) map[cls] = { total: 0, L: 0, P: 0 };
      const g = String(s.gender || s.jk || s.jenis_kelamin || '').trim().toUpperCase();
      map[cls].total++;
      grandTotal++;
      if (g === 'L' || g.startsWith('LAKI')) { map[cls].L++; grandL++; }
      else if (g === 'P' || g.startsWith('PEREM')) { map[cls].P++; grandP++; }
    });

    const entries = Object.entries(map);
    if (!entries.length) {
      box.innerHTML = '<div class="class-pill">Belum ada data kelas & siswa.</div>';
      return;
    }

    const pillsHtml = entries.map(([cls, d]) => `
      <div class="class-pill">
        <span>${cls}: <strong>${d.total}</strong></span>
        <span style="opacity:0.65;">(</span><span class="cnt-l">♂${d.L}</span>
        <span class="cnt-p">♀${d.P}</span><span style="opacity:0.65;">)</span>
      </div>
    `).join('');

    const totalHtml = `
      <div class="class-pill class-pill-total">
        <span>Total: <strong>${grandTotal}</strong> •</span>
        <span class="cnt-l">♂ ${grandL}</span>
        <span style="opacity:0.75;">|</span>
        <span class="cnt-p">♀ ${grandP}</span>
      </div>
    `;

    box.innerHTML = pillsHtml + totalHtml;
  } catch (err) {
    box.innerHTML = '<div class="class-pill">Gagal memuat rincian kelas.</div>';
  }
}

async function loadDashboard() {
  startWitaClock();
  try {
    const res = await apiCall('getDashboardSummary');
    if (!res || !res.success) {
      showToast(res?.message || 'Gagal memuat dashboard.', 'error');
      return;
    }

    document.getElementById('dashActivePeriod').textContent = res.activePeriod;
    animateCount('dashClasses', res.stats.totalClasses);
    animateCount('dashStudents', res.stats.totalStudents);
    animateCount('dashUsers', res.stats.totalUsers);
    animateCount('dashAuditCount', res.stats.totalAuditLogs);
    renderDashClassPills();

    const t = res.attendance.today;
    const m = res.attendance.month;
    document.getElementById('dashPctToday').textContent = `${t.pct}% Hadir`;
    document.getElementById('dashPctMonth').textContent = `${m.pct}% Hadir`;

    document.getElementById('legendAttToday').innerHTML =
      `<span class="lg-hadir">● Hadir: ${t.HADIR}</span><span class="lg-sakit">● Sakit: ${t.SAKIT}</span>` +
      `<span class="lg-izin">● Izin: ${t.IZIN}</span><span class="lg-alpa">● Alpa: ${t.ALPA}</span><span class="lg-telat">● Terlambat: ${t.TERLAMBAT}</span>`;
    document.getElementById('legendAttMonth').innerHTML =
      `<span class="lg-hadir">● Hadir: ${m.HADIR}</span><span class="lg-sakit">● Sakit: ${m.SAKIT}</span>` +
      `<span class="lg-izin">● Izin: ${m.IZIN}</span><span class="lg-alpa">● Alpa: ${m.ALPA}</span><span class="lg-telat">● Terlambat: ${m.TERLAMBAT}</span>`;

    renderPieChart('today', 'chartAttToday', t);
    renderPieChart('month', 'chartAttMonth', m);

    const missEl = document.getElementById('dashMissingClasses');
    missEl.textContent = res.attendance.missingClasses.length
      ? 'Kelas belum isi presensi: ' + res.attendance.missingClasses.join(', ')
      : 'Semua kelas sudah mengisi presensi hari ini.';

    const alertBody = document.getElementById('dashAlertTodayBody');
    alertBody.innerHTML = res.attendance.alertToday.length
      ? res.attendance.alertToday.map(a => `
          <tr>
            <td><strong>${a.name}</strong></td>
            <td>${a.className}</td>
            <td><span class="badge badge-${a.status}">${a.status}</span></td>
            <td>${a.notes || '-'}</td>
          </tr>`).join('')
      : '<tr><td colspan="4" class="empty-td">Tidak ada siswa Alpa atau Terlambat hari ini.</td></tr>';

    animateCount('dashVioMonth', res.violations.monthCount);
    animateCount('dashVioPoints', res.violations.monthPoints);

    const labels = res.violations.byClassLabels || [];
    const vals = res.violations.byClassValues || [];
    const minVal = vals.length ? Math.min(...vals) : 0;
    const bestClasses = labels.filter((_, i) => vals[i] === minVal);
    document.getElementById('dashBestClasses').textContent = bestClasses.length ? 'Kelas ' + bestClasses.join(', ') : '-';
    document.getElementById('dashBestBadge').textContent = `✨ ${minVal} Pelanggaran`;
    document.getElementById('dashBestSub').textContent = minVal === 0
      ? 'Luar biasa! Nol pelanggaran tercatat bulan ini.'
      : `Paling tertib dengan ${minVal} catatan pelanggaran.`;

    if (typeof Chart !== 'undefined') {
      if (DashCharts.byClass) DashCharts.byClass.destroy();
      DashCharts.byClass = new Chart(document.getElementById('chartVioByClass'), {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Pelanggaran', data: vals, backgroundColor: '#a855f7', borderRadius: 6 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, suggestedMax: 3, ticks: { stepSize: 1, color: '#b0a3c6' }, grid: { color: 'rgba(255,255,255,0.06)' } },
            x: { ticks: { color: '#f8f5ff' }, grid: { display: false } }
          }
        }
      });

      if (DashCharts.trend) DashCharts.trend.destroy();
      DashCharts.trend = new Chart(document.getElementById('chartVioTrend'), {
        type: 'line',
        data: {
          labels: res.violations.trendLabels || [],
          datasets: [{
            label: 'Kejadian', data: res.violations.trendValues || [],
            borderColor: '#a855f7', backgroundColor: 'rgba(168,85,247,0.18)',
            pointBackgroundColor: '#f8f5ff', pointBorderColor: '#a855f7',
            pointRadius: 5, fill: true, tension: 0.35
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, suggestedMax: 3, ticks: { stepSize: 1, color: '#b0a3c6' }, grid: { color: 'rgba(255,255,255,0.06)' } },
            x: { ticks: { color: '#f8f5ff' }, grid: { display: false } }
          }
        }
      });
    }

    const latestBody = document.getElementById('dashLatestVioBody');
    latestBody.innerHTML = res.violations.latest5.length
      ? res.violations.latest5.map(v => `
          <tr>
            <td>${v.date}</td><td><strong>${v.name}</strong></td><td>${v.className}</td>
            <td>${v.description}</td><td style="color:var(--color-danger); font-weight:700;">+${v.points}</td>
          </tr>`).join('')
      : '<tr><td colspan="5" class="empty-td">Belum ada data pelanggaran.</td></tr>';

    const topBody = document.getElementById('dashTopStudentsBody');
    topBody.innerHTML = res.violations.top5Students.length
      ? res.violations.top5Students.map(s => `
          <tr>
            <td><strong>${s.name}</strong></td><td>${s.className}</td>
            <td>${s.count}x</td><td style="color:var(--color-danger); font-weight:800;">${s.totalPoints}</td>
          </tr>`).join('')
      : '<tr><td colspan="4" class="empty-td">Belum ada data pelanggaran.</td></tr>';
  } catch (e) {
    showToast('Gagal memuat ringkasan dashboard.', 'error');
  }
}

/* ==================== PRESENSI (HYBRID: MANUAL & QR) ==================== */
function switchAttMode(mode) {
  document.getElementById('tabAttManual')?.classList.toggle('active', mode === 'manual');
  document.getElementById('tabAttQr')?.classList.toggle('active', mode === 'qr');
  document.getElementById('attManualArea')?.classList.toggle('hidden', mode !== 'manual');
  document.getElementById('attQrArea')?.classList.toggle('hidden', mode !== 'qr');
}

function populateAttendanceSelectors() {
  const dateEl = document.getElementById('attDate');
  if (dateEl && !dateEl.value) dateEl.value = todayIso();

  const sel = document.getElementById('attClass');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  if (prev) sel.value = prev;
}

async function loadAttendanceSheet() {
  const classId = document.getElementById('attClass').value;
  const dateStr = document.getElementById('attDate').value;
  if (!classId || !dateStr) return showToast('Pilih kelas dan tanggal terlebih dahulu.', 'warning');

  const students = getStudentsByClass(classId);

  let existing = {};
  try {
    const res = await apiCall('getAttendanceByClassDate', { class_id: classId, date: dateStr });
    if (res && res.success) {
      (res.records || []).forEach(r => { existing[r.student_id] = r; });
    }
  } catch (e) {}

  const tbody = document.getElementById('attTableBody');
  if (!students.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Belum ada siswa di kelas ini.</td></tr>';
    return;
  }

  tbody.innerHTML = students.map((s, idx) => {
    const rec = existing[s.student_id] || {};
    const curStatus = rec.status || 'HADIR';
    return `
      <tr data-sid="${s.student_id}">
        <td>${idx + 1}</td>
        <td><strong>${s.full_name}</strong><br><small style="color:var(--text-muted)">NIS: ${s.nis || '-'}</small></td>
        <td>
          <select class="att-status">
            ${APP_CONFIG.ATTENDANCE_STATUS.map(st => `<option value="${st}" ${curStatus === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
        </td>
        <td><input type="text" class="att-notes" value="${rec.notes || ''}" placeholder="Catatan opsional" /></td>
      </tr>`;
  }).join('');

  document.getElementById('attSaveWrap')?.classList.remove('hidden');
}

async function saveAttendance() {
  const classId = document.getElementById('attClass').value;
  const dateStr = document.getElementById('attDate').value;
  const rows = [...document.querySelectorAll('#attTableBody tr[data-sid]')];
  if (!rows.length) return showToast('Tidak ada data siswa untuk disimpan.', 'warning');

  const entries = rows.map(tr => ({
    student_id: tr.dataset.sid,
    status: tr.querySelector('.att-status').value,
    notes: tr.querySelector('.att-notes').value.trim()
  }));

  const btn = document.getElementById('btnSaveAtt');
  if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
  try {
    const res = await apiCall('saveBulkAttendance', { payload: { class_id: classId, date: dateStr, entries } });
    if (res && res.success) showToast(res.message, 'success');
    else showToast(res?.message || 'Gagal menyimpan presensi.', 'error');
  } catch (e) {
    showToast('Terjadi kesalahan saat menyimpan presensi.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 Simpan Presensi'; }
  }
}

/* ==================== PELANGGARAN ==================== */
function populateViolationSelectors() {
  document.getElementById('vioDate').value = todayIso();
  document.getElementById('vioClass').innerHTML = '<option value="">-- Pilih Kelas --</option>' +
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  document.getElementById('vioDetail').innerHTML = '<option value="">-- Pilih Uraian Pelanggaran --</option>' +
    State.master.violationDetails.map(d =>
      `<option value="${d.detail_code}">[${d.detail_code}] ${d.description} (+${d.default_points} poin)</option>`
    ).join('');
  updateViolationStudents();
}

function updateViolationStudents() {
  const cid = document.getElementById('vioClass').value;
  const list = getStudentsByClass(cid);
  document.getElementById('vioStudent').innerHTML = '<option value="">-- Pilih Siswa --</option>' +
    list.map(s => `<option value="${s.student_id}">${s.full_name} (${s.nis || '-'})</option>`).join('');
}

async function submitViolation(e) {
  e.preventDefault();
  const payload = {
    date: document.getElementById('vioDate').value,
    class_id: document.getElementById('vioClass').value,
    student_id: document.getElementById('vioStudent').value,
    detail_code: document.getElementById('vioDetail').value,
    notes: document.getElementById('vioNotes').value.trim()
  };

  try {
    const res = await apiCall('recordViolation', { payload });
    if (res && res.success) {
      showToast(res.message, 'success');
      document.getElementById('vioNotes').value = '';
      loadRecentViolations();
    } else {
      showToast(res?.message || 'Gagal mencatat pelanggaran.', 'error');
    }
  } catch (err) {
    showToast('Terjadi kesalahan saat menyimpan pelanggaran.', 'error');
  }
}

async function loadRecentViolations() {
  try {
    const res = await apiCall('getRecentViolations');
    const tbody = document.getElementById('vioTableBody');
    if (!res || !res.success || !res.records.length) {
      State.violations = [];
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Belum ada riwayat pelanggaran.</td></tr>';
      return;
    }
    const nameMap = {};
    State.master.students.forEach(s => { nameMap[s.student_id] = s.full_name; });

    State.violations = res.records.map(r => ({
      date: String(r.date).substring(0, 10),
      student_name: nameMap[r.student_id] || r.student_id,
      detail_code: r.detail_code || '',
      description: r.description_snapshot || '',
      points: r.points_snapshot || 0,
      recorded_by: r.recorded_by || ''
    }));

    tbody.innerHTML = res.records.slice(0, 20).map(r => `
      <tr>
        <td>${String(r.date).substring(0, 10)}</td>
        <td><strong>${nameMap[r.student_id] || r.student_id}</strong></td>
        <td>${r.description_snapshot}</td>
        <td style="color:var(--color-danger); font-weight:700;">+${r.points_snapshot}</td>
        <td><button class="btn btn-danger btn-sm" onclick="deleteViolation('${r.violation_id}')">Hapus</button></td>
      </tr>`).join('');
  } catch (e) {}
}

async function deleteViolation(id) {
  if (!confirm('Hapus catatan pelanggaran ini?')) return;
  try {
    const res = await apiCall('deleteViolationRecord', { violation_id: id });
    if (res && res.success) {
      showToast(res.message, 'success');
      loadRecentViolations();
    } else {
      showToast(res?.message || 'Gagal menghapus.', 'error');
    }
  } catch (e) {}
}

function exportViolationsExcel() {
  const rows = State.violations || [];
  const csv = '\uFEFFTanggal;Siswa;Kode;Uraian;Poin;Petugas\n' +
    rows.map(v => `"${v.date}";"${v.student_name}";"${v.detail_code}";"${String(v.description || '').replace(/"/g,'""')}";${v.points};"${v.recorded_by || ''}"`).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'riwayat_pelanggaran.csv';
  a.click();
}

/* ==================== DATA MASTER SISWA ==================== */
function renderMasterTables() {
  const classSel = document.getElementById('mStdClass');
  if (classSel) {
    classSel.innerHTML = State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  }
  const classMap = {};
  State.master.classes.forEach(c => { classMap[c.class_id] = c.class_name; });

  const tbody = document.getElementById('mStudentsBody');
  if (!tbody) return;
  if (!State.master.students.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Belum ada data siswa.</td></tr>';
    return;
  }
  tbody.innerHTML = State.master.students.map(s => `
    <tr>
      <td>${s.nis || '-'}</td>
      <td>${s.nisn || '-'}</td>
      <td><strong>${s.full_name}</strong></td>
      <td>${classMap[s.class_id] || s.class_id}</td>
      <td><button class="btn btn-danger btn-sm" onclick="removeStudent('${s.student_id}')">Hapus</button></td>
    </tr>`).join('');
}

async function addStudent(e) {
  e.preventDefault();
  const payload = {
    nis: document.getElementById('mStdNis').value.trim(),
    nisn: document.getElementById('mStdNisn').value.trim(),
    full_name: document.getElementById('mStdName').value.trim(),
    class_id: document.getElementById('mStdClass').value,
    gender: document.getElementById('mStdGender').value
  };
  try {
    const res = await apiCall('saveStudent', { payload });
    if (res && res.success) {
      showToast(res.message, 'success');
      e.target.reset();
      await ensureMaster(true);
      renderMasterTables();
    } else {
      showToast(res?.message || 'Gagal menambah siswa.', 'error');
    }
  } catch (err) {}
}

async function removeStudent(id) {
  if (!confirm('Hapus data siswa ini?')) return;
  try {
    const res = await apiCall('deleteStudent', { student_id: id });
    if (res && res.success) {
      showToast(res.message, 'success');
      await ensureMaster(true);
      renderMasterTables();
    } else {
      showToast(res?.message || 'Gagal menghapus siswa.', 'error');
    }
  } catch (err) {}
}

/* ==================== CSV SISWA (TEMPLATE, IMPORT BULK, EXPORT) ==================== */
function downloadStudentTemplateCsv() {
  const csv = '\uFEFFfull_name;class_id;gender;nis;nisn;parent_name;whatsapp_number\nI Putu Adi Saputra;VIIA;L;456;0012345678;Bapak Adi;081234567890\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'template_siswa.csv';
  a.click();
}

function exportStudentCsv() {
  const csv = '\uFEFFstudent_id;full_name;class_id;gender;nis;nisn;status\n' +
    (State.master.students || []).map(s =>
      `"${s.student_id}";"${s.full_name}";"${s.class_id}";"${s.gender || ''}";"${s.nis || ''}";"${s.nisn || ''}";"${s.status || 'AKTIF'}"`
    ).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'data_siswa.csv';
  a.click();
}

function importStudentCsv(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function(evt) {
    const text = String(evt.target.result || '').replace(/^\uFEFF/, '').trim();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) {
      showToast('File CSV kosong atau tidak memiliki baris data.', 'error');
      return;
    }

    const sep = lines[0].includes(';') ? ';' : ',';
    const headers = lines[0].split(sep).map(h => h.replace(/^"|"$/g, '').trim().toLowerCase());

    const rows = lines.slice(1).map(line => {
      const cols = line.split(sep).map(c => c.replace(/^"|"$/g, '').trim());
      const obj = {};
      headers.forEach((h, i) => { obj[h] = cols[i] || ''; });
      return obj;
    }).filter(r => r.full_name);

    if (!rows.length) {
      showToast('Tidak ada data siswa yang valid di dalam CSV.', 'error');
      return;
    }

    if (!confirm(`Ditemukan ${rows.length} data siswa.\nLanjutkan proses import sekaligus ke server?`)) {
      e.target.value = '';
      return;
    }

    showToast(`Mengimport ${rows.length} siswa sekaligus... mohon tunggu.`, 'info');

    try {
      const res = await apiCall('importStudentsBulk', {
        rows: rows.map(r => ({
          nis: r.nis || '',
          nisn: r.nisn || '',
          full_name: r.full_name || '',
          class_id: r.class_id || '',
          class_name: r.class_name || r.class_id || '',
          gender: (r.gender || 'L').toUpperCase(),
          parent_name: r.parent_name || '',
          whatsapp_number: r.whatsapp_number || r.parent_wa || ''
        }))
      });
      if (res && res.success) {
        showToast(res.message || `${rows.length} siswa berhasil diimport!`, 'success');
      } else {
        showToast(res?.message || 'Gagal mengimport data siswa.', 'error');
      }
    } catch (err) {
      showToast('Terjadi kesalahan saat mengimport CSV.', 'error');
    } finally {
      e.target.value = '';
      await ensureMaster(true);
      renderMasterTables();
    }
  };
  reader.readAsText(file);
}

/* ==================== REKAP PRESENSI (SINKRON 06_Attendance.gs) ==================== */
let activeRecapTab = 'persiswa';

function initRecapView() {
  const daySel = document.getElementById('recapDay');
  if (daySel && !daySel.innerHTML) {
    let opts = '';
    for (let i = 1; i <= 31; i++) {
      opts += `<option value="${i}" ${i === new Date().getDate() ? 'selected' : ''}>${i}</option>`;
    }
    daySel.innerHTML = opts;
  }

  document.getElementById('recapClass').innerHTML =
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  populateRecapStudents();
  switchRecapTab('persiswa');
}

function populateRecapStudents() {
  const cid = document.getElementById('recapClass').value;
  const list = getStudentsByClass(cid);
  document.getElementById('recapStudent').innerHTML = list.length
    ? list.map(s => `<option value="${s.student_id}">${s.full_name}</option>`).join('')
    : '<option value="">-- Tidak ada siswa --</option>';
}

function switchRecapTab(tab) {
  activeRecapTab = tab;
  document.querySelectorAll('#recapTabs .pill-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('recapStudentWrap')?.classList.toggle('hidden', tab !== 'persiswa');
  document.getElementById('recapDayWrap')?.classList.toggle('hidden', tab !== 'harian');
  document.getElementById('recapWeekWrap')?.classList.toggle('hidden', tab !== 'mingguan');
  document.getElementById('recapMonthWrap')?.classList.toggle('hidden', !['harian', 'mingguan', 'bulanan'].includes(tab));
  document.getElementById('recapYearWrap')?.classList.toggle('hidden', !['harian', 'mingguan', 'bulanan'].includes(tab));
  document.getElementById('recapSemesterWrap')?.classList.toggle('hidden', tab !== 'semester');
  document.getElementById('recapAcademicYearWrap')?.classList.toggle('hidden', tab !== 'semester');
}

async function loadRecapData() {
  const class_id = document.getElementById('recapClass').value;
  const student_id = document.getElementById('recapStudent').value;
  const area = document.getElementById('recapResultArea');
  area.innerHTML = 'Memuat data rekap...';

  const modeMap = {
    persiswa: 'student',
    harian: 'daily',
    mingguan: 'weekly',
    bulanan: 'monthly',
    semester: 'semester'
  };

function initRecapView() {
  const now = new Date();
  const curDay = now.getDate();
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();

  const daySel = document.getElementById('recapDay');
  if (daySel && daySel.options.length === 0) {
    daySel.innerHTML = Array.from({ length: 31 }, (_, i) => {
      const d = i + 1;
      return `<option value="${d}" ${d === curDay ? 'selected' : ''}>${d}</option>`;
    }).join('');
  }

  const weekSel = document.getElementById('recapWeek');
  if (weekSel && weekSel.options.length === 0) {
    weekSel.innerHTML = [1, 2, 3, 4, 5].map(w =>
      `<option value="${w}">Minggu ke-${w}</option>`
    ).join('');
  }

  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const monthSel = document.getElementById('recapMonth');
  if (monthSel && monthSel.options.length === 0) {
    monthSel.innerHTML = monthNames.map((name, i) => {
      const m = i + 1;
      return `<option value="${m}" ${m === curMonth ? 'selected' : ''}>${name}</option>`;
    }).join('');
  }

  const yearSel = document.getElementById('recapYear');
  if (yearSel && yearSel.options.length === 0) {
    yearSel.innerHTML = [curYear - 1, curYear, curYear + 1].map(y =>
      `<option value="${y}" ${y === curYear ? 'selected' : ''}>${y}</option>`
    ).join('');
  }

  const semSel = document.getElementById('recapSemester');
  if (semSel && semSel.options.length === 0) {
    semSel.innerHTML = `
      <option value="Ganjil" ${curMonth >= 7 ? 'selected' : ''}>Ganjil</option>
      <option value="Genap" ${curMonth < 7 ? 'selected' : ''}>Genap</option>
    `;
  }

  const aySel = document.getElementById('recapAcademicYear');
  if (aySel && aySel.options.length === 0) {
    const startYear = curMonth >= 7 ? curYear : curYear - 1;
    const curAy = `${startYear}/${startYear + 1}`;
    const prevAy = `${startYear - 1}/${startYear}`;
    aySel.innerHTML = `
      <option value="${curAy}" selected>${curAy}</option>
      <option value="${prevAy}">${prevAy}</option>
    `;
  }

  const classSel = document.getElementById('recapClass');
  if (classSel) {
    classSel.innerHTML =
      State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  }
  populateRecapStudents();
  switchRecapTab('persiswa');
}

async function loadRecapData() {
  const now = new Date();
  const class_id = document.getElementById('recapClass')?.value || '';
  const student_id = document.getElementById('recapStudent')?.value || '';
  const area = document.getElementById('recapResultArea');
  area.innerHTML = 'Memuat data rekap...';

  const modeMap = {
    persiswa: 'student',
    harian: 'daily',
    mingguan: 'weekly',
    bulanan: 'monthly',
    semester: 'semester'
  };

  const params = {
    mode: modeMap[activeRecapTab] || 'student',
    class_id,
    student_id,
    day: Number(document.getElementById('recapDay')?.value) || now.getDate(),
    week: Number(document.getElementById('recapWeek')?.value) || Math.ceil(now.getDate() / 7),
    month: Number(document.getElementById('recapMonth')?.value) || (now.getMonth() + 1),
    year: Number(document.getElementById('recapYear')?.value) || now.getFullYear(),
    semester: document.getElementById('recapSemester')?.value || (now.getMonth() + 1 >= 7 ? 'Ganjil' : 'Genap'),
    academic_year: document.getElementById('recapAcademicYear')?.value || '2026/2027'
  };

  try {
    const res = await apiCall('getAttendanceRecap', { params });
    if (!res || !res.success) {
      area.innerHTML = `<p style="color:var(--text-muted);">${res?.message || 'Belum ada data rekap untuk filter ini.'}</p>`;
      return;
    }
    const rows = res.summary || [];
    if (!rows.length) {
      area.innerHTML = '<p style="color:var(--text-muted);">Tidak ada catatan presensi pada periode ini.</p>';
      return;
    }
    area.innerHTML = `
      <h4 style="color:#f5c542; margin:0 0 10px;">${res.title || 'Hasil Rekap'} (${res.className || ''})</h4>
      <div class="table-wrap"><table class="table-purple">
        <thead>
          <tr><th>Nama</th><th>Hadir</th><th>Sakit</th><th>Izin</th><th>Alpa</th><th>Terlambat</th><th>% Hadir</th></tr>
        </thead>
        <tbody>
          ${rows.map(r => `<tr>
            <td><strong>${r.full_name}</strong></td>
            <td>${r.HADIR || 0}</td>
            <td>${r.SAKIT || 0}</td>
            <td>${r.IZIN || 0}</td>
            <td style="color:var(--color-danger)">${r.ALPA || 0}</td>
            <td style="color:#f59e0b">${r.TERLAMBAT || 0}</td>
            <td><strong>${r.pct || 0}%</strong></td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
  } catch (e) {
    area.innerHTML = '<p style="color:var(--text-muted);">Gagal memuat rekap dari server.</p>';
  }
}

  try {
    const res = await apiCall('getAttendanceRecap', { params });
    if (!res || !res.success) {
      area.innerHTML = `<p style="color:var(--text-muted);">${res?.message || 'Belum ada data rekap untuk filter ini.'}</p>`;
      return;
    }
    const rows = res.summary || [];
    if (!rows.length) {
      area.innerHTML = '<p style="color:var(--text-muted);">Tidak ada catatan presensi pada periode ini.</p>';
      return;
    }
    area.innerHTML = `
      <h4 style="color:#f5c542; margin:0 0 10px;">${res.title || 'Hasil Rekap'} (${res.className || ''})</h4>
      <div class="table-wrap"><table class="table-purple">
        <thead>
          <tr><th>Nama</th><th>Hadir</th><th>Sakit</th><th>Izin</th><th>Alpa</th><th>Terlambat</th><th>% Hadir</th></tr>
        </thead>
        <tbody>
          ${rows.map(r => `<tr>
            <td><strong>${r.full_name}</strong></td>
            <td>${r.HADIR || 0}</td>
            <td>${r.SAKIT || 0}</td>
            <td>${r.IZIN || 0}</td>
            <td style="color:var(--color-danger)">${r.ALPA || 0}</td>
            <td style="color:#f59e0b">${r.TERLAMBAT || 0}</td>
            <td><strong>${r.pct || 0}%</strong></td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
  } catch (e) {
    area.innerHTML = '<p style="color:var(--text-muted);">Gagal memuat rekap dari server.</p>';
  }
}

/* ==================== PROFIL & PDF ==================== */
function initProfileView() {
  document.getElementById('profClass').innerHTML = '<option value="">-- Filter Kelas (Semua Kelas) --</option>' +
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  populateProfileStudents();
}

function populateProfileStudents() {
  const cid = document.getElementById('profClass').value;
  const list = getStudentsByClass(cid);
  document.getElementById('profStudent').innerHTML = list.map(s => {
    const cls = (State.master.classes || []).find(c =>
      String(c.class_id) === String(s.class_id) || String(c.class_name) === String(s.class_id)
    )?.class_name || s.class_id;
    return `<option value="${s.student_id}">${s.full_name} (${cls})</option>`;
  }).join('');
}

async function loadStudentProfile() {
  const sid = document.getElementById('profStudent').value;
  if (!sid) return showToast('Pilih siswa terlebih dahulu.', 'warning');
  const s = State.master.students.find(x => String(x.student_id) === String(sid));
  if (!s) return;
  const cls = State.master.classes.find(c =>
    String(c.class_id) === String(s.class_id) || String(c.class_name) === String(s.class_id)
  )?.class_name || s.class_id || '-';

  document.getElementById('profResultCard').classList.remove('hidden');
  document.getElementById('profResultArea').innerHTML = `
    <h2 style="color:#f5c542; margin:0 0 6px;">${s.full_name}</h2>
    <p style="color:var(--text-muted); margin:0 0 14px;">Kelas: <strong>${cls}</strong> &bull; NIS: <strong>${s.nis || '-'}</strong> &bull; NISN: <strong>${s.nisn || '-'}</strong></p>
    <p style="font-size:0.88rem; color:var(--text-muted);">Gunakan tombol <strong>Cetak PDF A4</strong> di atas untuk menyimpan laporan ke PDF.</p>`;
}

/* ==================== GURU BK ==================== */
function initBkView() {
  document.getElementById('bkDate').value = todayIso();
  document.getElementById('bkClass').innerHTML = '<option value="">-- Filter Kelas (Semua Kelas) --</option>' +
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  populateBkStudents();
}

function populateBkStudents() {
  const cid = document.getElementById('bkClass').value;
  const list = getStudentsByClass(cid);
  document.getElementById('bkStudent').innerHTML = list.map(s => `<option value="${s.student_id}">${s.full_name}</option>`).join('');
}

document.getElementById('bkForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiCall('saveBkCase', {
      payload: {
        student_id: document.getElementById('bkStudent').value,
        date: document.getElementById('bkDate').value,
        status: document.getElementById('bkStatus').value,
        notes: document.getElementById('bkNotes').value.trim(),
        followup_plan: document.getElementById('bkPlan').value.trim()
      }
    });
    if (res && res.success) { showToast(res.message || 'Catatan BK disimpan.', 'success'); e.target.reset(); }
    else showToast(res?.message || 'Gagal menyimpan catatan BK.', 'error');
  } catch (err) { showToast('Gagal terhubung ke server.', 'error'); }
});

/* ==================== KESISWAAN ==================== */
function initKesiswaanView() {
  document.getElementById('kesDate').value = todayIso();
  document.getElementById('kesClass').innerHTML = '<option value="">-- Filter Kelas (Semua Kelas) --</option>' +
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  populateKesStudents();
}

function populateKesStudents() {
  const cid = document.getElementById('kesClass').value;
  const list = getStudentsByClass(cid);
  document.getElementById('kesStudent').innerHTML = list.map(s => `<option value="${s.student_id}">${s.full_name}</option>`).join('');
}

document.getElementById('kesiswaanForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiCall('saveKesiswaanCase', {
      payload: {
        student_id: document.getElementById('kesStudent').value,
        date: document.getElementById('kesDate').value,
        issue_type: document.getElementById('kesType').value,
        notes: document.getElementById('kesNotes').value.trim(),
        action_taken: document.getElementById('kesAction').value.trim()
      }
    });
    if (res && res.success) { showToast(res.message || 'Penanganan disimpan.', 'success'); e.target.reset(); }
    else showToast(res?.message || 'Gagal menyimpan penanganan.', 'error');
  } catch (err) { showToast('Gagal terhubung ke server.', 'error'); }
});

/* ==================== MASTER PELANGGARAN ==================== */
function renderMasterViolationTables() {
  const types = State.master.violationTypes || [];
  const details = State.master.violationDetails || [];

  document.getElementById('vdType').innerHTML = types.map(t =>
    `<option value="${t.type_code}">${t.type_code} - ${t.type_name}</option>`).join('');

  document.getElementById('mvTypesBody').innerHTML = types.length
    ? types.map(t => `<tr>
        <td><span class="code-circle">${t.type_code}</span></td>
        <td><strong>${t.type_name}</strong></td>
        <td><button class="btn-icon-edit" onclick="document.getElementById('vtCode').value='${t.type_code}';document.getElementById('vtName').value='${t.type_name}';">✏️</button></td>
      </tr>`).join('')
    : '<tr><td colspan="3" class="empty-td">Belum ada jenis pelanggaran.</td></tr>';

  document.getElementById('mvDetailsBody').innerHTML = details.length
    ? details.map(d => `<tr>
        <td><span class="code-circle">${d.detail_code}</span></td>
        <td>${d.type_code || '-'}</td>
        <td>${d.description}</td>
        <td><strong>${d.default_points}</strong></td>
        <td>${d.recommended_followup || d.recommended_action || '-'}</td>
        <td><button class="btn-icon-edit" onclick="document.getElementById('vdCode').value='${d.detail_code}';document.getElementById('vdPoints').value='${d.default_points}';document.getElementById('vdDesc').value='${String(d.description).replace(/'/g,"\\'")}';">✏️</button></td>
      </tr>`).join('')
    : '<tr><td colspan="6" class="empty-td">Belum ada uraian pelanggaran.</td></tr>';
}

function downloadVioTemplateCsv() {
  const csv = '\uFEFFdetail_code;type_code;description;default_points;recommended_action\nA1;RG;Terlambat masuk sekolah;5;Teguran lisan\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'template_pelanggaran.csv';
  a.click();
}

function exportVioCsv() {
  const rows = (State.master.violationDetails || []).map(d =>
    `"${d.detail_code}";"${d.type_code}";"${String(d.description).replace(/"/g,'""')}";${d.default_points};"${d.recommended_action || d.recommended_followup || ''}"`);
  const csv = '\uFEFFdetail_code;type_code;description;default_points;recommended_action\n' + rows.join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'master_pelanggaran.csv';
  a.click();
}

function importVioCsv(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  showToast(`File "${file.name}" dipilih. Siap diproses ke server.`, 'info');
}

/* ==================== ADMIN & LOG ==================== */
async function loadAdminPanel() {
  try {
    const res = await apiCall('getAuditLogs');
    const tbody = document.getElementById('auditBody');
    if (res && res.success && res.logs.length) {
      tbody.innerHTML = res.logs.slice(0, 25).map(l => `
        <tr>
          <td>${l.timestamp}</td>
          <td>${l.username} (${l.role})</td>
          <td><strong>${l.action}</strong></td>
          <td>${l.module}</td>
        </tr>`).join('');
    } else {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Belum ada log aktivitas.</td></tr>';
    }
  } catch (e) {}
}

async function triggerBackup() {
  const btn = document.getElementById('btnBackup');
  btn.disabled = true;
  btn.textContent = 'Memproses backup...';
  try {
    const res = await apiCall('runDatabaseBackup');
    if (res && res.success) showToast(res.message, 'success', 5000);
    else showToast(res?.message || 'Backup gagal.', 'error');
  } catch (e) {
    showToast('Gagal menjalankan backup.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Jalankan Backup Sekarang';
  }
}

document.getElementById('createUserForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiCall('createUser', {
      payload: {
        username: document.getElementById('newUsername').value.trim(),
        full_name: document.getElementById('newFullName').value.trim(),
        password: document.getElementById('newPassword').value,
        role: document.getElementById('newRole').value
      }
    });
    if (res && res.success) { showToast('Akun pengguna berhasil dibuat.', 'success'); e.target.reset(); }
    else showToast(res?.message || 'Gagal membuat akun.', 'error');
  } catch (err) { showToast('Gagal terhubung ke server.', 'error'); }
});

/* ==================== SCANNER KAMERA QR PRESENSI ==================== */
let qrScannerInstance = null;
let qrScanBusy = false;

async function startQrScanner() {
  const resultEl = document.getElementById('qrScanResult');
  const btnStart = document.getElementById('btnStartQr');
  const btnStop = document.getElementById('btnStopQr');

  if (typeof Html5Qrcode === 'undefined') {
    if (resultEl) resultEl.textContent = 'Library QR belum dimuat. Cek script html5-qrcode di index.html.';
    return;
  }

  try {
    if (!qrScannerInstance) qrScannerInstance = new Html5Qrcode('qrReader');
    btnStart?.classList.add('hidden');
    btnStop?.classList.remove('hidden');
    if (resultEl) resultEl.textContent = 'Kamera aktif. Arahkan ke Kartu QR siswa...';

    await qrScannerInstance.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (decodedText) => {
        if (qrScanBusy) return;
        qrScanBusy = true;
        await handleQrAttendanceScan(decodedText);
        setTimeout(() => { qrScanBusy = false; }, 2000);
      },
      () => {}
    );
  } catch (err) {
    btnStart?.classList.remove('hidden');
    btnStop?.classList.add('hidden');
    if (resultEl) resultEl.textContent = 'Gagal membuka kamera. Pastikan izin kamera browser diizinkan.';
  }
}

async function stopQrScanner() {
  const btnStart = document.getElementById('btnStartQr');
  const btnStop = document.getElementById('btnStopQr');
  const resultEl = document.getElementById('qrScanResult');
  try {
    if (qrScannerInstance && qrScannerInstance.isScanning) await qrScannerInstance.stop();
  } catch (e) {}
  btnStart?.classList.remove('hidden');
  btnStop?.classList.add('hidden');
  if (resultEl) resultEl.textContent = 'Kamera dimatikan.';
}

async function handleQrAttendanceScan(code) {
  const resultEl = document.getElementById('qrScanResult');
  const raw = String(code || '').trim();
  const std = (State.master.students || []).find(s =>
    String(s.student_id || '') === raw || String(s.nis || '') === raw || String(s.nisn || '') === raw
  );

  if (!std) {
    showToast(`QR tidak dikenali: ${raw}`, 'warning');
    if (resultEl) resultEl.innerHTML = `<span style="color:#f87171;">QR tidak ditemukan di data siswa: <strong>${raw}</strong></span>`;
    return;
  }

  const dateStr = document.getElementById('attDate')?.value || todayIso();
  try {
    const res = await apiCall('saveBulkAttendance', {
      payload: { class_id: std.class_id, date: dateStr, entries: [{ student_id: std.student_id, status: 'HADIR', notes: 'Scan QR' }] }
    });
    if (res && res.success) {
      showToast(`${std.full_name} berhasil dicatat HADIR!`, 'success');
      if (resultEl) resultEl.innerHTML = `<span style="color:#4ade80;">✅ <strong>${std.full_name}</strong> (${std.nis || '-'}) tercatat HADIR</span>`;
    } else {
      showToast(res?.message || 'Gagal mencatat presensi QR.', 'error');
    }
  } catch (e) {
    showToast('Terjadi kesalahan saat menyimpan presensi QR.', 'error');
  }
}

/* ==================== TOGGLE SIDEBAR & HOVER GLOW ==================== */
function toggleSidebar() {
  const sb = document.getElementById('sidebar');
  if (!sb) return;
  const collapsed = sb.classList.toggle('collapsed');
  document.body.classList.toggle('sidebar-is-collapsed', collapsed);
  localStorage.setItem('sidisiplin_sidebar_collapsed', collapsed ? '1' : '0');
}

if (localStorage.getItem('sidisiplin_sidebar_collapsed') === '1') {
  const sb = document.getElementById('sidebar');
  if (sb) {
    sb.classList.add('collapsed');
    document.body.classList.add('sidebar-is-collapsed');
  }
}

document.addEventListener('mousemove', e => {
  const card = e.target.closest('#panel-dashboard .card, #panel-dashboard .stat-card, #panel-dashboard .dash-trophy-banner');
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', `${e.clientX - r.left}px`);
  card.style.setProperty('--my', `${e.clientY - r.top}px`);
});

/* ==================== EVENT BINDINGS & INIT ==================== */
document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btnLogin');
  btn.disabled = true;
  btn.textContent = 'Memeriksa...';
  try {
    const res = await apiCall('loginUser', {
      username: document.getElementById('loginUsername').value.trim(),
      password: document.getElementById('loginPassword').value
    }, { requireAuth: false });

    if (res && res.success) {
      Auth.setSession(res.token, res.user);
      showToast(`Selamat datang, ${res.user.full_name}!`, 'success');
      showAppView();
    } else {
      showToast(res?.message || 'Login gagal.', 'error');
    }
  } catch (err) {
    showToast('Gagal terhubung ke server API.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
});

document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

document.getElementById('vioClass')?.addEventListener('change', updateViolationStudents);
document.getElementById('vioForm')?.addEventListener('submit', submitViolation);
document.getElementById('addStudentForm')?.addEventListener('submit', addStudent);

async function doLogout() {
  try { await apiCall('logoutUser'); } catch (e) {}
  Auth.clearSession();
  showToast('Anda telah keluar.', 'info');
  showLoginView();
}

if (Auth.getToken() && Auth.getUser()) {
  showAppView();
} else {
  showLoginView();
}
