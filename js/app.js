/**
 * SIDISIPLIN SPENTAP v3 - Main App Controller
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
  currentView: 'dashboard'
};

const VIEW_TITLES = {
  dashboard:  { title: 'Dashboard', sub: 'Ringkasan kehadiran & kedisiplinan hari ini' },
  attendance: { title: 'Presensi Harian', sub: 'Input presensi massal per kelas' },
  violations: { title: 'Pelanggaran', sub: 'Catat & pantau riwayat pelanggaran siswa' },
  master:     { title: 'Data Master', sub: 'Daftar siswa, kelas, & kode pelanggaran' },
  admin:      { title: 'Admin & Log', sub: 'Backup database & riwayat aktivitas' }
};

window.onSessionExpired = () => showLoginView();

function todayIso() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function showLoginView() {
  document.getElementById('loginView').classList.remove('hidden');
  document.getElementById('appView').classList.add('hidden');
}

function showAppView() {
  const user = Auth.getUser();
  if (!user) return showLoginView();

  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('appView').classList.remove('hidden');
  document.getElementById('userBadge').textContent = `${user.full_name} (${user.role})`;

  // Tampilkan/sembunyikan menu Admin sesuai permission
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

  const info = VIEW_TITLES[viewName] || VIEW_TITLES.dashboard;
  document.getElementById('pageTitle').textContent = info.title;
  document.getElementById('pageSub').textContent = info.sub;

  if (viewName === 'dashboard') loadDashboard();
  if (viewName === 'attendance') ensureMaster().then(populateAttendanceSelectors);
  if (viewName === 'violations') ensureMaster().then(() => { populateViolationSelectors(); loadRecentViolations(); });
  if (viewName === 'master') ensureMaster(true).then(renderMasterTables);
  if (viewName === 'admin') loadAdminPanel();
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
async function loadDashboard() {
  try {
    const res = await apiCall('getDashboardSummary');
    if (!res || !res.success) {
      showToast(res?.message || 'Gagal memuat dashboard.', 'error');
      return;
    }

    document.getElementById('dashStudents').textContent = res.stats.totalStudents;
    document.getElementById('dashClasses').textContent = res.stats.totalClasses;
    document.getElementById('dashPctToday').textContent = `${res.attendance.today.pct}%`;
    document.getElementById('dashVioMonth').textContent = res.violations.monthCount;

    const missingWrap = document.getElementById('dashMissingClasses');
    if (!res.attendance.missingClasses.length) {
      missingWrap.innerHTML = '<p style="color:var(--color-success); font-size:0.88rem; margin:0;">Semua kelas sudah mengisi presensi hari ini.</p>';
    } else {
      missingWrap.innerHTML = res.attendance.missingClasses
        .map(c => `<span class="badge badge-ALPA" style="margin:3px;">${c}</span>`).join('');
    }

    const latestWrap = document.getElementById('dashLatestViolations');
    if (!res.violations.latest5.length) {
      latestWrap.innerHTML = '<p style="color:var(--text-muted); font-size:0.88rem; margin:0;">Belum ada catatan pelanggaran.</p>';
    } else {
      latestWrap.innerHTML = `
        <div class="table-wrap"><table>
          <thead><tr><th>Tanggal</th><th>Siswa</th><th>Pelanggaran</th><th>Poin</th></tr></thead>
          <tbody>
            ${res.violations.latest5.map(v => `
              <tr>
                <td>${v.date}</td>
                <td><strong>${v.name}</strong><br><small style="color:var(--text-muted)">${v.className}</small></td>
                <td>${v.description}</td>
                <td style="color:var(--color-danger); font-weight:700;">+${v.points}</td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;
    }
  } catch (e) {
    showToast('Gagal memuat ringkasan dashboard.', 'error');
  }
}

/* ==================== PRESENSI ==================== */
function populateAttendanceSelectors() {
  const dateEl = document.getElementById('attDate');
  if (!dateEl.value) dateEl.value = todayIso();

  const sel = document.getElementById('attClass');
  const prev = sel.value;
  sel.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
    State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');
  if (prev) sel.value = prev;
}

async function loadAttendanceSheet() {
  const classId = document.getElementById('attClass').value;
  const dateStr = document.getElementById('attDate').value;
  if (!classId || !dateStr) return showToast('Pilih kelas dan tanggal terlebih dahulu.', 'warning');

  const students = State.master.students
    .filter(s => String(s.class_id) === String(classId))
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));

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

  document.getElementById('attSaveWrap').classList.remove('hidden');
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
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';
  try {
    const res = await apiCall('saveBulkAttendance', { payload: { class_id: classId, date: dateStr, entries } });
    if (res && res.success) showToast(res.message, 'success');
    else showToast(res?.message || 'Gagal menyimpan presensi.', 'error');
  } catch (e) {
    showToast('Terjadi kesalahan saat menyimpan presensi.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Simpan Presensi';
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
  const list = State.master.students.filter(s => !cid || String(s.class_id) === String(cid));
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
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Belum ada riwayat pelanggaran.</td></tr>';
      return;
    }
    const nameMap = {};
    State.master.students.forEach(s => { nameMap[s.student_id] = s.full_name; });

    tbody.innerHTML = res.records.slice(0, 20).map(r => `
      <tr>
        <td>${String(r.date).substring(0, 10)}</td>
        <td><strong>${nameMap[r.student_id] || r.student_id}</strong></td>
        <td>${r.description_snapshot}</td>
        <td style="color:var(--color-danger); font-weight:700;">+${r.points_snapshot}</td>
        <td>
          <button class="btn btn-danger btn-sm" onclick="deleteViolation('${r.violation_id}')">Hapus</button>
        </td>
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

/* ==================== DATA MASTER ==================== */
function renderMasterTables() {
  const classSel = document.getElementById('mStdClass');
  classSel.innerHTML = State.master.classes.map(c => `<option value="${c.class_id}">${c.class_name}</option>`).join('');

  const classMap = {};
  State.master.classes.forEach(c => { classMap[c.class_id] = c.class_name; });

  const tbody = document.getElementById('mStudentsBody');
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

/* ==================== EVENT BINDINGS ==================== */
document.getElementById('loginForm').addEventListener('submit', async (e) => {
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

document.getElementById('vioClass').addEventListener('change', updateViolationStudents);
document.getElementById('vioForm').addEventListener('submit', submitViolation);
document.getElementById('addStudentForm').addEventListener('submit', addStudent);

async function doLogout() {
  try { await apiCall('logoutUser'); } catch (e) {}
  Auth.clearSession();
  showToast('Anda telah keluar.', 'info');
  showLoginView();
}

// Init
if (Auth.getToken() && Auth.getUser()) {
  showAppView();
} else {
  showLoginView();
}
