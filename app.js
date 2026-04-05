/* ══════════════════════════════════════════════════════════════
   GYMCORE — app.js
   Sistema de Gestión de Gimnasio
   Vanilla JS — Sin dependencias externas
   Persistencia: LocalStorage
══════════════════════════════════════════════════════════════ */

'use strict';

// ──────────────────────────────────────────────────────────────
// CONSTANTES Y CONFIGURACIÓN
// ──────────────────────────────────────────────────────────────

const STORAGE_KEY_CLIENTS = 'gymcore_clients';
const STORAGE_KEY_PAYMENTS = 'gymcore_payments';

/**
 * Duración en días de cada plan
 */
const PLAN_DAYS = {
  diario:   1,
  '1mes':   30,
  '2meses': 60,
  '3meses': 90,
  '6meses': 180,
  '12meses':365,
};

const PLAN_LABELS = {
  diario:   'Diario',
  '1mes':   '1 Mes',
  '2meses': '2 Meses',
  '3meses': '3 Meses',
  '6meses': '6 Meses',
  '12meses':'12 Meses',
};

// ──────────────────────────────────────────────────────────────
// UTILIDADES GENERALES
// ──────────────────────────────────────────────────────────────

/** Genera un ID único */
const genId = () => `_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

/** Formatea fecha ISO (YYYY-MM-DD) a dd/mm/aaaa */
const formatDate = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

/** Fecha actual en formato ISO */
const todayISO = () => new Date().toISOString().slice(0, 10);

/**
 * Calcula fecha de finalización sumando días a una fecha ISO.
 * @param {string} startISO - Fecha inicio YYYY-MM-DD
 * @param {string} plan     - Clave del plan
 * @returns {string} Fecha fin en ISO
 */
const calcFechaFin = (startISO, plan) => {
  const days = PLAN_DAYS[plan] || 0;
  const d = new Date(startISO + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Calcula días restantes entre hoy y una fecha ISO.
 * Negativo si ya venció.
 */
const diasRestantes = (fechaFinISO) => {
  const hoy  = new Date(todayISO() + 'T00:00:00');
  const fin  = new Date(fechaFinISO + 'T00:00:00');
  return Math.round((fin - hoy) / 86400000);
};

/**
 * Determina estado en función de días restantes.
 * @returns {'Activo'|'Por vencer'|'Vencido'}
 */
const calcEstado = (fechaFinISO) => {
  const dias = diasRestantes(fechaFinISO);
  if (dias < 0)  return 'Vencido';
  if (dias <= 3) return 'Por vencer';
  return 'Activo';
};

/** Clase CSS del badge según estado */
const badgeClass = (estado) => {
  if (estado === 'Activo')     return 'badge-activo';
  if (estado === 'Por vencer') return 'badge-porvencer';
  return 'badge-vencido';
};

/** Clase CSS días según estado */
const diasClass = (estado) => {
  if (estado === 'Activo')     return 'activo';
  if (estado === 'Por vencer') return 'porvencer';
  return 'vencido';
};

// ──────────────────────────────────────────────────────────────
// CAPA DE DATOS — LocalStorage
// ──────────────────────────────────────────────────────────────

const DB = {
  /** Lee la lista de clientes desde LocalStorage */
  getClients() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY_CLIENTS)) || [];
    } catch { return []; }
  },

  /** Guarda la lista completa de clientes */
  saveClients(clients) {
    localStorage.setItem(STORAGE_KEY_CLIENTS, JSON.stringify(clients));
  },

  /** Obtiene un cliente por ID */
  getClient(id) {
    return this.getClients().find(c => c.id === id) || null;
  },

  /** Obtiene cliente por CI (para validación de duplicados) */
  getClientByCI(ci, excludeId = null) {
    return this.getClients().find(c =>
      c.ci.trim().toLowerCase() === ci.trim().toLowerCase() &&
      c.id !== excludeId
    ) || null;
  },

  /** Agrega un nuevo cliente */
  addClient(data) {
    const clients = this.getClients();
    const fechaFin = calcFechaFin(data.fechaInicio, data.plan);
    const estado   = calcEstado(fechaFin);
    const client = {
      id:          genId(),
      nombre:      data.nombre.trim(),
      ci:          data.ci.trim(),
      telefono:    data.telefono.trim(),
      disciplina:  data.disciplina, // array
      plan:        data.plan,
      precio:      parseFloat(data.precio),
      fechaInicio: data.fechaInicio,
      fechaFin,
      estado,
      creadoEn:    new Date().toISOString(),
    };
    clients.push(client);
    this.saveClients(clients);
    this.addPayment({ clientId: client.id, monto: client.precio, plan: client.plan, fecha: client.fechaInicio });
    return client;
  },

  /** Actualiza datos de un cliente */
  updateClient(id, data) {
    const clients = this.getClients();
    const idx = clients.findIndex(c => c.id === id);
    if (idx === -1) return null;
    const old = clients[idx];
    const fechaFin = calcFechaFin(data.fechaInicio, data.plan);
    clients[idx] = {
      ...old,
      nombre:      data.nombre.trim(),
      ci:          data.ci.trim(),
      telefono:    data.telefono.trim(),
      disciplina:  data.disciplina,
      plan:        data.plan,
      precio:      parseFloat(data.precio),
      fechaInicio: data.fechaInicio,
      fechaFin,
      estado:      calcEstado(fechaFin),
    };
    this.saveClients(clients);
    return clients[idx];
  },

  /** Elimina un cliente por ID */
  deleteClient(id) {
    const clients = this.getClients().filter(c => c.id !== id);
    this.saveClients(clients);
  },

  /** Renueva la inscripción de un cliente */
  renewClient(id, plan, precio) {
    const clients = this.getClients();
    const idx = clients.findIndex(c => c.id === id);
    if (idx === -1) return null;
    const c = clients[idx];

    // Si ya venció, la renovación arranca desde hoy; si no, desde su fecha fin actual
    const baseDate = calcEstado(c.fechaFin) === 'Vencido' ? todayISO() : c.fechaFin;
    const nuevaFin = calcFechaFin(baseDate, plan);

    clients[idx] = {
      ...c,
      plan,
      precio:   parseFloat(precio),
      fechaFin: nuevaFin,
      estado:   calcEstado(nuevaFin),
    };
    this.saveClients(clients);
    this.addPayment({ clientId: id, monto: parseFloat(precio), plan, fecha: todayISO() });
    return clients[idx];
  },

  /** Re-calcula y actualiza estados de todos los clientes */
  refreshEstados() {
    const clients = this.getClients();
    let changed = false;
    clients.forEach(c => {
      const nuevoEstado = calcEstado(c.fechaFin);
      if (c.estado !== nuevoEstado) { c.estado = nuevoEstado; changed = true; }
    });
    if (changed) this.saveClients(clients);
    return clients;
  },

  // ─── Pagos ─────────────────────────────────────────────────

  getPayments() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_PAYMENTS)) || []; }
    catch { return []; }
  },

  addPayment(data) {
    const payments = this.getPayments();
    payments.push({ id: genId(), ...data, registradoEn: new Date().toISOString() });
    localStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(payments));
  },
};

// ──────────────────────────────────────────────────────────────
// TOAST
// ──────────────────────────────────────────────────────────────

let toastTimer = null;

/**
 * Muestra un toast flotante.
 * @param {string} msg
 * @param {'success'|'error'|'info'|'warning'} type
 * @param {number} ms - duración
 */
const showToast = (msg, type = 'success', ms = 3000) => {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast toast-${type} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
};

// ──────────────────────────────────────────────────────────────
// CONFIRM MODAL
// ──────────────────────────────────────────────────────────────

let confirmResolve = null;

/** Abre un modal de confirmación. Devuelve Promise<boolean> */
const confirm = ({ title, msg, icon = '⚠', okLabel = 'Confirmar', danger = true }) => {
  return new Promise(resolve => {
    confirmResolve = resolve;
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMsg').textContent   = msg;
    document.getElementById('confirmIcon').textContent  = icon;
    document.getElementById('confirmOk').textContent    = okLabel;
    document.getElementById('confirmOk').className      = danger ? 'btn-danger' : 'btn-primary';
    document.getElementById('confirmModal').classList.add('open');
  });
};

document.getElementById('confirmCancel').addEventListener('click', () => {
  document.getElementById('confirmModal').classList.remove('open');
  confirmResolve && confirmResolve(false);
});
document.getElementById('confirmOk').addEventListener('click', () => {
  document.getElementById('confirmModal').classList.remove('open');
  confirmResolve && confirmResolve(true);
});

// ──────────────────────────────────────────────────────────────
// NAVEGACIÓN DE SECCIONES
// ──────────────────────────────────────────────────────────────

const sections  = document.querySelectorAll('.section');
const navBtns   = document.querySelectorAll('.nav-btn');

const navigateTo = (sectionId) => {
  sections.forEach(s => s.classList.toggle('active', s.id === `section-${sectionId}`));
  navBtns.forEach(b => b.classList.toggle('active', b.dataset.section === sectionId));

  // Actualizar contenido según sección
  if (sectionId === 'dashboard')   renderDashboard();
  if (sectionId === 'clientes')    renderClients();
  if (sectionId === 'reportes')    renderReportSummary();

  // Cerrar sidebar en móvil
  closeSidebar();
};

navBtns.forEach(btn => {
  btn.addEventListener('click', () => navigateTo(btn.dataset.section));
});

// ──────────────────────────────────────────────────────────────
// SIDEBAR MOBILE
// ──────────────────────────────────────────────────────────────

const sidebar  = document.getElementById('sidebar');
const hamburger= document.getElementById('hamburger');
let overlay    = null;

const createOverlay = () => {
  overlay = document.createElement('div');
  overlay.className = 'sidebar-overlay';
  document.body.appendChild(overlay);
  overlay.addEventListener('click', closeSidebar);
};

const closeSidebar = () => {
  sidebar.classList.remove('open');
  overlay && overlay.classList.remove('active');
};

hamburger.addEventListener('click', () => {
  sidebar.classList.toggle('open');
  if (!overlay) createOverlay();
  overlay.classList.toggle('active', sidebar.classList.contains('open'));
});

// ──────────────────────────────────────────────────────────────
// RELOJ
// ──────────────────────────────────────────────────────────────

const updateClock = () => {
  const now = new Date();
  document.getElementById('clock').textContent = now.toLocaleTimeString('es-BO');
  document.getElementById('dateDisplay').textContent = now.toLocaleDateString('es-BO', {
    weekday:'short', day:'numeric', month:'short'
  });
};

updateClock();
setInterval(updateClock, 1000);

// ──────────────────────────────────────────────────────────────
// DASHBOARD
// ──────────────────────────────────────────────────────────────

const renderDashboard = () => {
  const clients = DB.refreshEstados();

  const total      = clients.length;
  const activos    = clients.filter(c => c.estado === 'Activo').length;
  const porVencer  = clients.filter(c => c.estado === 'Por vencer').length;
  const vencidos   = clients.filter(c => c.estado === 'Vencido').length;
  const ingresos   = DB.getPayments().reduce((s, p) => s + p.monto, 0);

  document.getElementById('stat-total').textContent    = total;
  document.getElementById('stat-activos').textContent  = activos;
  document.getElementById('stat-porvencer').textContent= porVencer;
  document.getElementById('stat-vencidos').textContent = vencidos;
  document.getElementById('stat-ingresos').textContent = `Bs. ${ingresos.toFixed(2)}`;

  // Clientes recientes (últimos 5 creados)
  const recentEl = document.getElementById('recentClients');
  const recents  = [...clients].sort((a,b) => b.creadoEn?.localeCompare(a.creadoEn)).slice(0, 5);
  if (recents.length === 0) {
    recentEl.innerHTML = '<p class="empty-msg">Sin clientes registrados</p>';
  } else {
    recentEl.innerHTML = recents.map(c => `
      <div class="recent-item">
        <div>
          <div class="recent-name">${esc(c.nombre)}</div>
          <div class="recent-disc">${Array.isArray(c.disciplina) ? c.disciplina.join(', ') : c.disciplina}</div>
        </div>
        <span class="badge ${badgeClass(c.estado)}">${c.estado}</span>
      </div>
    `).join('');
  }

  // Gráfico disciplinas
  const discCounts = { Zumba: 0, Máquinas: 0, Calistenia: 0 };
  clients.forEach(c => {
    const discs = Array.isArray(c.disciplina) ? c.disciplina : [c.disciplina];
    discs.forEach(d => { if (discCounts[d] !== undefined) discCounts[d]++; });
  });
  const maxDisc = Math.max(...Object.values(discCounts), 1);

  document.getElementById('discChart').innerHTML = Object.entries(discCounts).map(([name, count]) => {
    const pct = Math.round((count / maxDisc) * 100);
    const cls = name.toLowerCase().replace('á','a');
    return `
      <div class="disc-bar-wrap">
        <div class="disc-bar-label">
          <span>${name}</span>
          <span>${count} cliente${count !== 1 ? 's' : ''}</span>
        </div>
        <div class="disc-bar-track">
          <div class="disc-bar-fill ${cls}" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }).join('');
};

// ──────────────────────────────────────────────────────────────
// FORMULARIO DE REGISTRO / EDICIÓN
// ──────────────────────────────────────────────────────────────

// Establecer fecha actual como default
document.getElementById('fechaInicio').value = todayISO();

// Preview automático al cambiar plan/fecha
const updatePreview = () => {
  const plan   = document.getElementById('plan').value;
  const inicio = document.getElementById('fechaInicio').value;
  if (!plan || !inicio) {
    document.getElementById('previewFin').textContent       = '—';
    document.getElementById('previewDuracion').textContent  = '—';
    return;
  }
  const fin   = calcFechaFin(inicio, plan);
  const dias  = PLAN_DAYS[plan];
  document.getElementById('previewFin').textContent       = formatDate(fin);
  document.getElementById('previewDuracion').textContent  = `${dias} día${dias !== 1 ? 's' : ''}`;
};

document.getElementById('plan').addEventListener('change', updatePreview);
document.getElementById('fechaInicio').addEventListener('change', updatePreview);

/** Escapa HTML para evitar XSS */
const esc = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

/** Limpia todos los errores del formulario */
const clearErrors = () => {
  document.querySelectorAll('.field-error').forEach(el => el.textContent = '');
};

/** Muestra un error en un campo específico */
const showError = (id, msg) => {
  document.getElementById(`err-${id}`).textContent = msg;
};

/** Obtiene las disciplinas seleccionadas */
const getSelectedDisciplinas = () =>
  [...document.querySelectorAll('input[name="disciplina"]:checked')].map(cb => cb.value);

/** Valida el formulario. Retorna true si es válido */
const validateForm = (excludeId = null) => {
  clearErrors();
  let valid = true;

  const nombre     = document.getElementById('nombre').value.trim();
  const ci         = document.getElementById('ci').value.trim();
  const telefono   = document.getElementById('telefono').value.trim();
  const disciplinas= getSelectedDisciplinas();
  const plan       = document.getElementById('plan').value;
  const precio     = document.getElementById('precio').value;
  const fechaInicio= document.getElementById('fechaInicio').value;

  if (!nombre) { showError('nombre', 'El nombre es obligatorio'); valid = false; }
  if (!ci)     { showError('ci', 'El CI es obligatorio'); valid = false; }
  else if (DB.getClientByCI(ci, excludeId)) {
    showError('ci', 'Ya existe un cliente con este CI'); valid = false;
  }
  if (!telefono) { showError('telefono', 'El teléfono es obligatorio'); valid = false; }
  if (disciplinas.length === 0) { showError('disciplina', 'Selecciona al menos una disciplina'); valid = false; }
  if (!plan) { showError('plan', 'Selecciona un plan'); valid = false; }
  if (!precio || isNaN(Number(precio)) || Number(precio) < 0) {
    showError('precio', 'Ingresa un precio válido'); valid = false;
  }
  if (!fechaInicio) { showError('fechaInicio', 'La fecha de inicio es obligatoria'); valid = false; }

  return valid;
};

/** Limpia y resetea el formulario */
const resetForm = () => {
  document.getElementById('editId').value = '';
  document.getElementById('nombre').value = '';
  document.getElementById('ci').value     = '';
  document.getElementById('telefono').value = '';
  document.getElementById('plan').value   = '';
  document.getElementById('precio').value = '';
  document.getElementById('fechaInicio').value = todayISO();
  document.querySelectorAll('input[name="disciplina"]').forEach(cb => cb.checked = false);
  document.getElementById('submitBtn').innerHTML = '<span class="btn-icon">✦</span> Registrar Cliente';
  document.getElementById('cancelEdit').style.display = 'none';
  clearErrors();
  updatePreview();
};

/** Carga datos de un cliente en el formulario para editar */
const loadForEdit = (client) => {
  document.getElementById('editId').value      = client.id;
  document.getElementById('nombre').value      = client.nombre;
  document.getElementById('ci').value          = client.ci;
  document.getElementById('telefono').value    = client.telefono;
  document.getElementById('plan').value        = client.plan;
  document.getElementById('precio').value      = client.precio;
  document.getElementById('fechaInicio').value = client.fechaInicio;

  // Disciplinas
  const discs = Array.isArray(client.disciplina) ? client.disciplina : [client.disciplina];
  document.querySelectorAll('input[name="disciplina"]').forEach(cb => {
    cb.checked = discs.includes(cb.value);
  });

  document.getElementById('submitBtn').innerHTML = '<span class="btn-icon">✎</span> Guardar Cambios';
  document.getElementById('cancelEdit').style.display = 'inline-flex';
  updatePreview();
  navigateTo('registro');
};

// Submit del formulario
document.getElementById('registroForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const editId = document.getElementById('editId').value;

  if (!validateForm(editId || null)) return;

  const data = {
    nombre:      document.getElementById('nombre').value,
    ci:          document.getElementById('ci').value,
    telefono:    document.getElementById('telefono').value,
    disciplina:  getSelectedDisciplinas(),
    plan:        document.getElementById('plan').value,
    precio:      document.getElementById('precio').value,
    fechaInicio: document.getElementById('fechaInicio').value,
  };

  if (editId) {
    DB.updateClient(editId, data);
    showToast('✓ Cliente actualizado exitosamente', 'success');
  } else {
    DB.addClient(data);
    showToast('✓ Cliente registrado exitosamente', 'success');
  }

  resetForm();
  navigateTo('clientes');
});

document.getElementById('cancelEdit').addEventListener('click', () => {
  resetForm();
  navigateTo('clientes');
});

// ──────────────────────────────────────────────────────────────
// TABLA DE CLIENTES
// ──────────────────────────────────────────────────────────────

const renderClients = () => {
  const clients = DB.refreshEstados();
  const search  = document.getElementById('searchInput').value.trim().toLowerCase();
  const discF   = document.getElementById('filterDisc').value;
  const estadoF = document.getElementById('filterEstado').value;

  let filtered = clients.filter(c => {
    const discs = Array.isArray(c.disciplina) ? c.disciplina : [c.disciplina];
    const matchSearch = !search ||
      c.nombre.toLowerCase().includes(search) ||
      c.ci.toLowerCase().includes(search);
    const matchDisc   = !discF || discs.includes(discF);
    const matchEstado = !estadoF || c.estado === estadoF;
    return matchSearch && matchDisc && matchEstado;
  });

  const tbody = document.getElementById('clientsBody');

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty-row">No se encontraron clientes</td></tr>`;
    document.getElementById('tableFooter').textContent = '';
    return;
  }

  tbody.innerHTML = filtered.map(c => {
    const discsStr = (Array.isArray(c.disciplina) ? c.disciplina : [c.disciplina]).join(', ');
    const dias     = diasRestantes(c.fechaFin);
    const diasText = dias < 0 ? `${Math.abs(dias)}d vencido` : `${dias}d`;

    return `
      <tr>
        <td>${esc(c.nombre)}</td>
        <td>${esc(c.ci)}</td>
        <td>${esc(discsStr)}</td>
        <td>${PLAN_LABELS[c.plan] || c.plan}</td>
        <td>Bs. ${c.precio.toFixed(2)}</td>
        <td>${formatDate(c.fechaInicio)}</td>
        <td>${formatDate(c.fechaFin)}</td>
        <td class="dias-cell ${diasClass(c.estado)}">${diasText}</td>
        <td><span class="badge ${badgeClass(c.estado)}">${c.estado}</span></td>
        <td class="actions-cell">
          <button class="action-btn action-edit"    data-id="${c.id}" data-action="edit">✎ Editar</button>
          <button class="action-btn action-renew"   data-id="${c.id}" data-action="renew">↻ Renovar</button>
          <button class="action-btn action-delete"  data-id="${c.id}" data-action="delete">✕</button>
        </td>
      </tr>
    `;
  }).join('');

  document.getElementById('tableFooter').textContent =
    `Mostrando ${filtered.length} de ${clients.length} cliente${clients.length !== 1 ? 's' : ''}`;
};

// Delegación de eventos en la tabla
document.getElementById('clientsBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const { id, action } = btn.dataset;
  const client = DB.getClient(id);
  if (!client) return;

  if (action === 'edit') {
    loadForEdit(client);

  } else if (action === 'delete') {
    const ok = await confirm({
      title: '¿Eliminar cliente?',
      msg:   `Se eliminará permanentemente a "${client.nombre}". Esta acción no se puede deshacer.`,
      icon:  '✕',
      okLabel: 'Eliminar',
    });
    if (ok) {
      DB.deleteClient(id);
      showToast('✓ Cliente eliminado', 'info');
      renderClients();
      renderDashboard();
    }

  } else if (action === 'renew') {
    openRenewModal(client);
  }
});

// Filtros
['searchInput', 'filterDisc', 'filterEstado'].forEach(id => {
  document.getElementById(id).addEventListener('input', renderClients);
});

document.getElementById('clearFilters').addEventListener('click', () => {
  document.getElementById('searchInput').value  = '';
  document.getElementById('filterDisc').value   = '';
  document.getElementById('filterEstado').value = '';
  renderClients();
});

// ──────────────────────────────────────────────────────────────
// MODAL DE RENOVACIÓN
// ──────────────────────────────────────────────────────────────

let renewClientId = null;

const openRenewModal = (client) => {
  renewClientId = client.id;
  document.getElementById('renewClientName').textContent =
    `Renovando inscripción de: ${client.nombre}`;
  document.getElementById('renewPrecio').value = client.precio;
  document.getElementById('renewModal').classList.add('open');
};

document.getElementById('renewCancel').addEventListener('click', () => {
  document.getElementById('renewModal').classList.remove('open');
  renewClientId = null;
});

document.getElementById('renewOk').addEventListener('click', () => {
  if (!renewClientId) return;
  const plan   = document.getElementById('renewPlan').value;
  const precio = document.getElementById('renewPrecio').value;

  if (!precio || isNaN(Number(precio)) || Number(precio) < 0) {
    showToast('Ingresa un precio válido', 'error');
    return;
  }

  DB.renewClient(renewClientId, plan, precio);
  showToast('✓ Inscripción renovada exitosamente', 'success');
  document.getElementById('renewModal').classList.remove('open');
  renewClientId = null;
  renderClients();
  renderDashboard();
});

// Cerrar modales al click en overlay
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.classList.remove('open');
      renewClientId = null;
    }
  });
});

// ──────────────────────────────────────────────────────────────
// VERIFICACIÓN DE INGRESO
// ──────────────────────────────────────────────────────────────

const doVerify = () => {
  const ci = document.getElementById('verifCI').value.trim();
  const resultEl = document.getElementById('verifResult');

  if (!ci) {
    showToast('Ingresa un CI para verificar', 'warning');
    return;
  }

  DB.refreshEstados();
  const client = DB.getClients().find(c =>
    c.ci.trim().toLowerCase() === ci.trim().toLowerCase()
  );

  if (!client) {
    resultEl.className = 'verif-result not-found';
    resultEl.innerHTML = `
      <span class="verif-icon">✕</span>
      <div class="verif-name">No Registrado</div>
      <div class="verif-detail">No existe ningún cliente con CI: <strong>${esc(ci)}</strong></div>
    `;
  } else {
    const dias = diasRestantes(client.fechaFin);
    const diasText = dias < 0
      ? `Venció hace ${Math.abs(dias)} día${Math.abs(dias) !== 1 ? 's' : ''}`
      : dias === 0 ? 'Vence hoy'
      : `${dias} día${dias !== 1 ? 's' : ''} restante${dias !== 1 ? 's' : ''}`;

    const stateClass = {
      'Activo':     'found-active',
      'Por vencer': 'found-expiring',
      'Vencido':    'found-expired',
    }[client.estado] || 'found-expired';

    const icon = client.estado === 'Activo' ? '✓' :
                 client.estado === 'Por vencer' ? '⚠' : '✕';

    const discs = (Array.isArray(client.disciplina) ? client.disciplina : [client.disciplina]).join(', ');

    resultEl.className = `verif-result ${stateClass}`;
    resultEl.innerHTML = `
      <span class="verif-icon">${icon}</span>
      <div class="verif-name">${esc(client.nombre)}</div>
      <div class="verif-detail">
        <div>CI: <strong>${esc(client.ci)}</strong></div>
        <div>Disciplina: <strong>${esc(discs)}</strong></div>
        <div>Plan: <strong>${PLAN_LABELS[client.plan] || client.plan}</strong></div>
        <div>Estado: <strong>${client.estado}</strong></div>
        <div>${diasText}</div>
        <div>Vence: <strong>${formatDate(client.fechaFin)}</strong></div>
      </div>
    `;
  }
};

document.getElementById('verifBtn').addEventListener('click', doVerify);
document.getElementById('verifCI').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doVerify();
});

// ──────────────────────────────────────────────────────────────
// REPORTES Y EXPORTACIÓN CSV
// ──────────────────────────────────────────────────────────────

/**
 * Convierte un array de objetos a CSV.
 * @param {Object[]} rows
 * @param {string[]} headers - Columnas a incluir
 * @param {Object}   labels  - Mapeo campo → etiqueta
 */
const toCSV = (rows, headers, labels = {}) => {
  const head = headers.map(h => `"${labels[h] || h}"`).join(',');
  const body = rows.map(row =>
    headers.map(h => {
      let val = row[h];
      if (Array.isArray(val)) val = val.join(' / ');
      if (val === undefined || val === null) val = '';
      return `"${String(val).replace(/"/g, '""')}"`;
    }).join(',')
  ).join('\n');
  return `\uFEFF${head}\n${body}`; // BOM para Excel
};

/** Descarga un string como archivo */
const downloadFile = (content, filename, mimeType = 'text/csv;charset=utf-8;') => {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const CSV_HEADERS = ['nombre','ci','telefono','disciplina','plan','precio','fechaInicio','fechaFin','estado'];
const CSV_LABELS  = {
  nombre:      'Nombre',
  ci:          'CI',
  telefono:    'Teléfono',
  disciplina:  'Disciplina',
  plan:        'Plan',
  precio:      'Precio (Bs.)',
  fechaInicio: 'Fecha Inicio',
  fechaFin:    'Fecha Fin',
  estado:      'Estado',
};

// Prepara fila con plan legible y fecha formateada
const prepareRow = (c) => ({
  ...c,
  plan:        PLAN_LABELS[c.plan] || c.plan,
  fechaInicio: formatDate(c.fechaInicio),
  fechaFin:    formatDate(c.fechaFin),
});

// Reporte diario
document.getElementById('exportDiario').addEventListener('click', () => {
  const hoy = todayISO();
  const clients = DB.getClients().filter(c => c.fechaInicio === hoy || c.creadoEn?.startsWith(hoy));
  const rows    = clients.map(prepareRow);
  const total   = clients.reduce((s, c) => s + c.precio, 0);
  const sumRow  = { nombre: `TOTAL: ${clients.length} clientes`, precio: total.toFixed(2) };

  const csvData = toCSV([...rows, {}, sumRow], CSV_HEADERS, CSV_LABELS);
  downloadFile(csvData, `gymcore_diario_${hoy}.csv`);
  showToast(`✓ Reporte diario descargado (${clients.length} clientes)`, 'success');
});

// Reporte mensual
document.getElementById('exportMensual').addEventListener('click', () => {
  const now   = new Date();
  const ym    = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const clients = DB.getClients().filter(c => (c.creadoEn || c.fechaInicio)?.startsWith(ym));
  const rows  = clients.map(prepareRow);
  const total = clients.reduce((s, c) => s + c.precio, 0);

  const csvData = toCSV([...rows, {}, { nombre: `TOTAL: ${clients.length} clientes`, precio: total.toFixed(2) }],
    CSV_HEADERS, CSV_LABELS);
  downloadFile(csvData, `gymcore_mensual_${ym}.csv`);
  showToast(`✓ Reporte mensual descargado (${clients.length} clientes)`, 'success');
});

// Reporte completo
document.getElementById('exportCompleto').addEventListener('click', () => {
  const clients = DB.refreshEstados();
  const rows    = clients.map(prepareRow);
  const total   = clients.reduce((s, c) => s + c.precio, 0);

  const csvData = toCSV([...rows, {}, { nombre: `TOTAL: ${clients.length} clientes`, precio: total.toFixed(2) }],
    CSV_HEADERS, CSV_LABELS);
  downloadFile(csvData, `gymcore_completo_${todayISO()}.csv`);
  showToast(`✓ Reporte completo descargado (${clients.length} clientes)`, 'success');
});

// Resumen de reportes
const renderReportSummary = () => {
  const clients  = DB.refreshEstados();
  const payments = DB.getPayments();
  const total    = payments.reduce((s, p) => s + p.monto, 0);

  const byDisc = {};
  clients.forEach(c => {
    const discs = Array.isArray(c.disciplina) ? c.disciplina : [c.disciplina];
    discs.forEach(d => { byDisc[d] = (byDisc[d] || 0) + 1; });
  });

  const hoy    = todayISO();
  const now    = new Date();
  const ym     = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const hoy_c  = clients.filter(c => c.creadoEn?.startsWith(hoy)).length;
  const mes_c  = clients.filter(c => (c.creadoEn || '').startsWith(ym)).length;

  document.getElementById('reportSummary').innerHTML = `
    <h3 class="panel-title">Resumen General</h3>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:1rem;margin-top:0.75rem">
      <div style="padding:1rem;background:var(--bg-elevated);border-radius:var(--radius);border:1px solid var(--border)">
        <div style="font-size:.7rem;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:.3rem">Total Clientes</div>
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:2rem;font-weight:800;color:var(--accent)">${clients.length}</div>
      </div>
      <div style="padding:1rem;background:var(--bg-elevated);border-radius:var(--radius);border:1px solid var(--border)">
        <div style="font-size:.7rem;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:.3rem">Registrados Hoy</div>
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:2rem;font-weight:800;color:var(--green)">${hoy_c}</div>
      </div>
      <div style="padding:1rem;background:var(--bg-elevated);border-radius:var(--radius);border:1px solid var(--border)">
        <div style="font-size:.7rem;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:.3rem">Registrados Este Mes</div>
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:2rem;font-weight:800;color:var(--yellow)">${mes_c}</div>
      </div>
      <div style="padding:1rem;background:var(--bg-elevated);border-radius:var(--radius);border:1px solid var(--border)">
        <div style="font-size:.7rem;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:.3rem">Ingresos Totales</div>
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:1.5rem;font-weight:800;color:var(--gold)">Bs. ${total.toFixed(2)}</div>
      </div>
    </div>
    <div style="margin-top:1rem;font-size:.85rem;color:var(--text-muted)">
      Por disciplina: ${Object.entries(byDisc).map(([k,v]) => `<strong style="color:var(--text-primary)">${k}</strong>: ${v}`).join(' &nbsp;·&nbsp; ') || 'Sin datos'}
    </div>
  `;
};

// ──────────────────────────────────────────────────────────────
// INICIALIZACIÓN
// ──────────────────────────────────────────────────────────────

const init = () => {
  // Refresca estados al iniciar
  DB.refreshEstados();
  // Renderiza el dashboard inicial
  renderDashboard();
};

init();
