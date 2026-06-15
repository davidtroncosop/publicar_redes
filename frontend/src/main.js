// Frontend application logic - Faculty of Medicine Instagram Automation Dashboard

// State Management
let CONFIG = {
  apiUrl: localStorage.getItem('api_url') || 'http://localhost:8788',
  makeWebhook: localStorage.getItem('make_webhook') || ''
};

let state = {
  activeTab: 'dashboard',
  metrics: { generados_hoy: 0, pendientes: 0, aprobados: 0, publicados_semana: 0 },
  profesores: [],
  pendingPosts: [],
  queuePosts: [],
  historyPosts: [],
  selectedPostIds: new Set(),
  activeFilter: 'all',
  activeHistoryFilter: 'all'
};

// On Page Load
document.addEventListener('DOMContentLoaded', () => {
  initApp();
  setupEventListeners();
  loadData();
});

// Initialize Settings Inputs
function initApp() {
  document.getElementById('config-api-url').value = CONFIG.apiUrl;
  document.getElementById('config-make-webhook').value = CONFIG.makeWebhook;
  
  // Set up live character counter on edit caption
  const captionTextarea = document.getElementById('edit-post-caption');
  const captionLiveText = document.getElementById('edit-post-caption-live');
  const charCountVal = document.getElementById('char-count-val');
  
  captionTextarea.addEventListener('input', (e) => {
    const text = e.target.value;
    charCountVal.textContent = text.length;
    captionLiveText.textContent = text || '...';
    
    if (text.length > 2200) {
      charCountVal.style.color = 'var(--danger)';
    } else {
      charCountVal.style.color = 'var(--text-tertiary)';
    }
  });

  // Sync color picker inputs
  const colorPicker = document.getElementById('profesor-color');
  const colorText = document.getElementById('profesor-color-text');
  
  if (colorPicker && colorText) {
    colorPicker.addEventListener('input', (e) => {
      colorText.value = e.target.value.toUpperCase();
    });
    colorText.addEventListener('input', (e) => {
      if (e.target.value.startsWith('#') && e.target.value.length === 7) {
        colorPicker.value = e.target.value;
      }
    });
  }
}

// Global Event Handlers
function setupEventListeners() {
  // Sidebar tab switching
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const tabName = item.getAttribute('data-tab');
      switchTab(tabName);
    });
  });

  // Config Modals opening & closing
  document.getElementById('btn-config').addEventListener('click', () => openModal('modal-config'));
  
  document.querySelectorAll('.btn-add-profesor').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('form-profesor').reset();
      document.getElementById('profesor-id').value = '';
      document.getElementById('modal-profesor-title').textContent = 'Agregar Profesor';
      // Set default avatar
      document.getElementById('profesor-avatar-url').value = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop';
      document.getElementById('profesor-color').value = '#1B3A5C';
      document.getElementById('profesor-color-text').value = '#1B3A5C';
      openModal('modal-profesor');
    });
  });

  document.querySelectorAll('.btn-close-modal').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const modal = e.target.closest('.modal-backdrop');
      closeModal(modal.id);
    });
  });

  // Configuration Form Submit
  document.getElementById('form-config').addEventListener('submit', (e) => {
    e.preventDefault();
    CONFIG.apiUrl = document.getElementById('config-api-url').value.replace(/\/$/, '');
    CONFIG.makeWebhook = document.getElementById('config-make-webhook').value;
    
    localStorage.setItem('api_url', CONFIG.apiUrl);
    localStorage.setItem('make_webhook', CONFIG.makeWebhook);
    
    closeModal('modal-config');
    showToast('Configuración guardada.', 'success');
    loadData(); // Reload data with new API URL
  });

  // Add/Edit Profesor Form Submit
  document.getElementById('form-profesor').addEventListener('submit', async (e) => {
    e.preventDefault();
    const profId = document.getElementById('profesor-id').value;
    const data = {
      nombre: document.getElementById('profesor-nombre').value,
      linkedin_url: document.getElementById('profesor-url').value,
      cargo: document.getElementById('profesor-cargo').value,
      departamento: document.getElementById('profesor-departamento').value,
      contexto: document.getElementById('profesor-contexto').value,
      avatar_url: document.getElementById('profesor-avatar-url').value,
      color: document.getElementById('profesor-color').value
    };

    const isEdit = profId !== '';
    const endpoint = isEdit ? `/api/profesores/${profId}` : '/api/profesores';
    const method = isEdit ? 'PUT' : 'POST';

    try {
      const res = await apiFetch(endpoint, {
        method: method,
        body: JSON.stringify(data)
      });

      if (res.error) {
        showToast(res.error, 'danger');
      } else {
        closeModal('modal-profesor');
        showToast(isEdit ? 'Profesor actualizado correctamente.' : 'Profesor agregado correctamente.', 'success');
        loadData();
      }
    } catch (err) {
      showToast(isEdit ? 'Error al actualizar profesor.' : 'Error al agregar profesor.', 'danger');
    }
  });

  // Edit Post Form Submit
  document.getElementById('form-edit-post').addEventListener('submit', async (e) => {
    e.preventDefault();
    const postId = document.getElementById('edit-post-id').value;
    const caption = document.getElementById('edit-post-caption').value;
    const categoria = document.getElementById('edit-post-categoria').value;
    const dateInput = document.getElementById('edit-post-date').value;
    
    // Convert local datetime input to SQLite format (YYYY-MM-DD HH:MM:SS)
    let formattedDate = null;
    if (dateInput) {
      const dt = new Date(dateInput);
      formattedDate = dt.toISOString().replace('T', ' ').slice(0, 19);
    }

    try {
      const res = await apiFetch(`/api/posts/${postId}`, {
        method: 'PUT',
        body: JSON.stringify({
          caption_generado: caption,
          fecha_programada: formattedDate,
          categoria: categoria
        })
      });

      if (res.success) {
        closeModal('modal-edit-post');
        showToast('Publicación académica actualizada.', 'success');
        loadData();
      } else {
        showToast('No se pudieron guardar los cambios.', 'danger');
      }
    } catch (err) {
      showToast('Error al actualizar publicación.', 'danger');
    }
  });

  // Filter Pills for Pending Posts
  document.querySelectorAll('.filter-pill[data-filter]').forEach(pill => {
    pill.addEventListener('click', (e) => {
      document.querySelectorAll('.filter-pill[data-filter]').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      state.activeFilter = pill.getAttribute('data-filter');
      renderPendingPosts();
    });
  });

  // Filter Pills for History
  document.querySelectorAll('.filter-pill[data-history-filter]').forEach(pill => {
    pill.addEventListener('click', (e) => {
      document.querySelectorAll('.filter-pill[data-history-filter]').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      state.activeHistoryFilter = pill.getAttribute('data-history-filter');
      renderHistoryPosts();
    });
  });

  // Bulk Approve Button Action
  document.getElementById('btn-bulk-approve').addEventListener('click', async () => {
    const ids = Array.from(state.selectedPostIds);
    if (ids.length === 0) return;

    try {
      const res = await apiFetch('/api/posts/bulk-approve', {
        method: 'POST',
        body: JSON.stringify({
          ids,
          interval_hours: 3 // Space posts 3 hours apart
        })
      });

      if (res.success) {
        showToast(`Se aprobaron ${ids.length} publicaciones académicas con éxito en patrón de mosaico.`, 'success');
        state.selectedPostIds.clear();
        document.getElementById('bulk-actions-bar').style.display = 'none';
        loadData();
      } else {
        showToast('Error al procesar la aprobación masiva.', 'danger');
      }
    } catch (err) {
      showToast('Error de comunicación con el Worker API.', 'danger');
    }
  });

  // Refresh Queue
  document.getElementById('btn-refresh-queue').addEventListener('click', () => {
    fetchQueuePosts();
    showToast('Cola de publicación de la facultad actualizada.', 'success');
  });
}

// Tab Switching Lógica
function switchTab(tabName) {
  state.activeTab = tabName;
  
  // Update nav UI
  document.querySelectorAll('.nav-item').forEach(item => {
    if (item.getAttribute('data-tab') === tabName) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Update panels
  document.querySelectorAll('.tab-panel').forEach(panel => {
    if (panel.id === `tab-${tabName}`) {
      panel.classList.add('active');
    } else {
      panel.classList.remove('active');
    }
  });

  // Update Title
  const titles = {
    dashboard: 'Revisión Diaria',
    queue: 'Cola de Publicaciones',
    profesores: 'Gestión de Profesores',
    plantillas: 'Plantillas de Diseño',
    history: 'Historial de Posteos'
  };
  document.getElementById('page-title').textContent = titles[tabName] || 'Dashboard';
  
  // Specific tab loads
  if (tabName === 'queue') fetchQueuePosts();
  if (tabName === 'history') fetchHistoryPosts();
  if (tabName === 'profesores') fetchProfesores();
}

// Load All Core Data (API calls)
async function loadData() {
  await fetchMetrics();
  await fetchProfesores();
  await fetchPendingPosts();
}

// API helper wrapper
async function apiFetch(endpoint, options = {}) {
  const url = `${CONFIG.apiUrl}${endpoint}`;
  
  // Merge headers
  options.headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  try {
    const response = await fetch(url, options);
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      return { error: errData.error || `HTTP ${response.status} error` };
    }
    return await response.json();
  } catch (error) {
    console.error(`API Fetch Error (${endpoint}):`, error);
    throw error;
  }
}

// --- Data Fetching Actions ---

async function fetchMetrics() {
  try {
    const metrics = await apiFetch('/api/metrics');
    if (!metrics.error) {
      state.metrics = metrics;
      document.getElementById('metric-generated').textContent = metrics.generados_hoy;
      document.getElementById('metric-pending').textContent = metrics.pendientes;
      document.getElementById('metric-approved').textContent = metrics.aprobados;
      document.getElementById('metric-published').textContent = metrics.publicados_semana;
    }
  } catch (err) {
    showToast('Error al conectar con la base de datos API.', 'danger');
  }
}

async function fetchProfesores() {
  try {
    const list = await apiFetch('/api/profesores');
    if (!list.error) {
      state.profesores = list;
      renderProfesoresChips();
      renderProfesoresTable();
    }
  } catch (err) {
    console.error('Error loading professors list:', err);
  }
}

async function fetchPendingPosts() {
  try {
    const posts = await apiFetch('/api/posts?estado=pendiente');
    if (!posts.error) {
      state.pendingPosts = posts;
      renderPendingPosts();
    }
  } catch (err) {
    console.error('Error loading pending posts:', err);
  }
}

async function fetchQueuePosts() {
  try {
    const posts = await apiFetch('/api/posts?estado=aprobado');
    if (!posts.error) {
      state.queuePosts = posts;
      renderQueueTimeline();
    }
  } catch (err) {
    console.error('Error loading queue:', err);
  }
}

async function fetchHistoryPosts() {
  try {
    const published = await apiFetch('/api/posts?estado=publicado');
    const discarded = await apiFetch('/api/posts?estado=descartado');
    
    if (!published.error && !discarded.error) {
      state.historyPosts = [...published, ...discarded].sort((a, b) => b.id - a.id);
      renderHistoryPosts();
    }
  } catch (err) {
    console.error('Error loading history:', err);
  }
}

// --- Rendering Functions ---

// Render Profesores Chips on Main Dashboard
function renderProfesoresChips() {
  const container = document.getElementById('active-profesores-chips');
  if (!container) return;
  container.innerHTML = '';
  
  if (state.profesores.length === 0) {
    container.innerHTML = '<span class="text-tertiary">No hay profesores registrados.</span>';
    return;
  }

  state.profesores.forEach(d => {
    const chip = document.createElement('div');
    chip.className = `divulger-chip ${d.activo ? '' : 'inactive'}`;
    chip.innerHTML = `
      <span class="chip-dot" style="background-color: ${d.color || '#1B3A5C'}"></span>
      ${d.nombre}
    `;
    chip.addEventListener('click', () => {
      showToast(`Filtrando posts del profesor ${d.nombre}`, 'info');
      // Filter the grid directly
      const cards = document.querySelectorAll('#pending-posts-grid .post-card');
      cards.forEach(card => {
        const nameNode = card.querySelector('.post-source-tag');
        if (nameNode && nameNode.textContent.includes(d.nombre)) {
          card.style.display = 'block';
        } else {
          card.style.display = 'none';
        }
      });
    });
    container.appendChild(chip);
  });
}

// Helper to get category badge visual style
function getCategoryBadgeClass(category) {
  const cat = (category || '').toLowerCase();
  if (cat.includes('diplomado') || cat.includes('docencia')) return 'badge-teal'; // Light theme
  if (cat.includes('conferencia') || cat.includes('ponencia')) return 'badge-blue'; // Medium blue theme
  if (cat.includes('premio') || cat.includes('reconocimiento')) return 'badge-amber'; // Gold/white theme
  return 'badge-primary'; // Investigation navy theme
}

// Render Pending Posts Grid
function renderPendingPosts() {
  const container = document.getElementById('pending-posts-grid');
  if (!container) return;
  container.innerHTML = '';

  // Filter posts
  const filtered = state.pendingPosts.filter(p => {
    if (state.activeFilter === 'all') return true;
    return p.categoria === state.activeFilter;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="ti ti-circle-check text-success"></i>
        <p>No hay posts pendientes de revisión en esta categoría. ¡Excelente!</p>
      </div>
    `;
    return;
  }

  filtered.forEach(p => {
    const isSelected = state.selectedPostIds.has(p.id);
    const card = document.createElement('div');
    card.className = `post-card ${isSelected ? 'selected' : ''}`;
    card.dataset.id = p.id;

    // Image section
    let imgHTML = `
      <div class="image-overlay-placeholder">
        <i class="ti ti-photo"></i>
        <span>Visual Generado (1080 x 1080)</span>
      </div>
    `;
    if (p.image_url) {
      imgHTML = `<img src="${p.image_url}" alt="Post image visual" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                 <div class="image-overlay-placeholder" style="display:none;"><i class="ti ti-photo"></i><span>Visual Error</span></div>`;
    }

    const categoryBadgeClass = getCategoryBadgeClass(p.categoria);

    card.innerHTML = `
      <div class="select-checkbox-container">
        <div class="custom-checkbox">
          <i class="ti ti-check"></i>
        </div>
      </div>
      <div class="post-card-img">
        <span class="card-badge ${categoryBadgeClass}">${p.categoria || 'Investigación'}</span>
        ${imgHTML}
      </div>
      <div class="post-card-body">
        <span class="post-source-tag">
          <img src="${p.profesor_avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop'}" style="width: 18px; height: 18px; border-radius: 50%; object-fit: cover; margin-right: 4px;">
          <strong>${p.profesor_nombre || 'Desconocido'}</strong>
        </span>
        <span style="font-size: 11px; color: var(--text-tertiary); display: block; margin-top: -4px; margin-bottom: 8px;">
          ${p.profesor_cargo || 'Profesor'} &middot; Depto. de ${p.profesor_departamento || 'Medicina'}
        </span>
        <p class="post-caption">${p.caption_generado}</p>
        <div class="post-meta-details">
          <span><i class="ti ti-news"></i> ${p.tema_inspirado || 'General'}</span>
          <span><a href="${p.fuente_original_url || '#'}" target="_blank" style="color: var(--info); text-decoration: none; display: inline-flex; align-items: center; gap: 4px;"><i class="ti ti-brand-linkedin"></i> LinkedIn</a></span>
        </div>
        <div class="post-actions">
          <button class="btn btn-success flex-1 btn-approve-post" data-id="${p.id}">
            <i class="ti ti-check"></i> Aprobar
          </button>
          <button class="btn btn-secondary btn-icon btn-edit-post" data-id="${p.id}" title="Editar post">
            <i class="ti ti-edit"></i>
          </button>
          <button class="btn btn-secondary btn-icon btn-skip-post" data-id="${p.id}" title="Descartar post">
            <i class="ti ti-trash"></i>
          </button>
        </div>
      </div>
    `;

    // Handle check selection for bulk approval
    card.querySelector('.select-checkbox-container').addEventListener('click', (e) => {
      e.stopPropagation();
      togglePostSelection(p.id, card);
    });

    // Action button listeners
    card.querySelector('.btn-approve-post').addEventListener('click', (e) => {
      e.stopPropagation();
      approvePost(p.id);
    });

    card.querySelector('.btn-edit-post').addEventListener('click', (e) => {
      e.stopPropagation();
      openEditPostModal(p);
    });

    card.querySelector('.btn-skip-post').addEventListener('click', (e) => {
      e.stopPropagation();
      skipPost(p.id);
    });

    container.appendChild(card);
  });
}

// Bulk checklist helper
function togglePostSelection(id, cardElement) {
  if (state.selectedPostIds.has(id)) {
    state.selectedPostIds.delete(id);
    cardElement.classList.remove('selected');
  } else {
    state.selectedPostIds.add(id);
    cardElement.classList.add('selected');
  }

  const bulkBar = document.getElementById('bulk-actions-bar');
  const countSpan = document.getElementById('bulk-selected-count');
  
  if (state.selectedPostIds.size > 0) {
    countSpan.textContent = `${state.selectedPostIds.size} publicación(es) seleccionada(s)`;
    bulkBar.style.display = 'flex';
  } else {
    bulkBar.style.display = 'none';
  }
}

// Render Queue Timeline View
function renderQueueTimeline() {
  const container = document.getElementById('queue-timeline');
  if (!container) return;
  container.innerHTML = '';

  if (state.queuePosts.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="ti ti-calendar-event text-secondary"></i>
        <p>No hay publicaciones aprobadas en cola para hoy.</p>
        <button class="btn btn-primary" onclick="switchTab('dashboard')">Revisar posts pendientes</button>
      </div>
    `;
    return;
  }

  state.queuePosts.forEach(p => {
    const item = document.createElement('div');
    item.className = 'timeline-item pending';
    
    // Extract formatted time
    let timeStr = 'Programado';
    if (p.fecha_programada) {
      const dt = new Date(p.fecha_programada.replace(' ', 'T'));
      timeStr = dt.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    }

    const categoryBadgeClass = getCategoryBadgeClass(p.categoria);

    item.innerHTML = `
      <div class="timeline-dot"></div>
      <div class="timeline-time">${timeStr}</div>
      <div class="timeline-content">
        <div class="timeline-post-info">
          <span class="timeline-post-source" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <img src="${p.profesor_avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop'}" style="width: 18px; height: 18px; border-radius: 50%; object-fit: cover;">
            <strong>${p.profesor_nombre}</strong> &middot; 
            <span class="badge ${categoryBadgeClass}" style="padding: 1px 6px; font-size: 10px;">${p.categoria}</span> &middot;
            ${p.tema_inspirado} &middot; 
            <a href="${p.fuente_original_url || '#'}" target="_blank" style="color: var(--info); text-decoration: none; display: inline-flex; align-items: center; gap: 2px;"><i class="ti ti-brand-linkedin"></i> LinkedIn</a>
          </span>
          <p class="timeline-post-caption">${p.caption_generado}</p>
        </div>
        <div class="post-actions">
          <button class="btn btn-primary btn-publish-now" data-id="${p.id}">
            <i class="ti ti-send"></i> Publicar Ya
          </button>
          <button class="btn btn-secondary btn-icon btn-edit-queue" data-id="${p.id}">
            <i class="ti ti-edit"></i>
          </button>
          <button class="btn btn-secondary btn-icon btn-skip-queue" data-id="${p.id}">
            <i class="ti ti-x"></i>
          </button>
        </div>
      </div>
    `;

    item.querySelector('.btn-publish-now').addEventListener('click', () => publishPost(p.id));
    item.querySelector('.btn-edit-queue').addEventListener('click', () => openEditPostModal(p));
    item.querySelector('.btn-skip-queue').addEventListener('click', () => skipPost(p.id));

    container.appendChild(item);
  });
}

// Render History (Archived: Published/Skipped) View
function renderHistoryPosts() {
  const container = document.getElementById('history-posts-grid');
  if (!container) return;
  container.innerHTML = '';

  const filtered = state.historyPosts.filter(p => {
    if (state.activeHistoryFilter === 'all') return true;
    return p.estado === state.activeHistoryFilter;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="ti ti-history text-secondary"></i>
        <p>No se encontraron publicaciones en el historial.</p>
      </div>
    `;
    return;
  }

  filtered.forEach(p => {
    const card = document.createElement('div');
    const badgeClass = p.estado === 'publicado' ? 'badge-published' : 'badge-skipped';
    const badgeLabel = p.estado === 'publicado' ? 'Publicado' : 'Descartado';
    const categoryBadgeClass = getCategoryBadgeClass(p.categoria);
    
    card.className = 'post-card';
    card.style.opacity = p.estado === 'descartado' ? '0.7' : '1';

    let imgHTML = `<div class="image-overlay-placeholder"><i class="ti ti-photo"></i><span>Visual del Post</span></div>`;
    if (p.image_url) {
      imgHTML = `<img src="${p.image_url}" alt="Post visual">`;
    }

    card.innerHTML = `
      <div class="post-card-img">
        <span class="card-badge ${badgeClass}">${badgeLabel}</span>
        <span class="card-badge ${categoryBadgeClass}" style="top: auto; bottom: 10px;">${p.categoria || 'Investigación'}</span>
        ${imgHTML}
      </div>
      <div class="post-card-body">
        <span class="post-source-tag">
          <img src="${p.profesor_avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop'}" style="width: 18px; height: 18px; border-radius: 50%; object-fit: cover; margin-right: 4px;">
          <strong>${p.profesor_nombre}</strong>
        </span>
        <p class="post-caption">${p.caption_generado}</p>
        <div class="post-meta-details">
          <span><i class="ti ti-calendar"></i> ${p.estado === 'publicado' ? 'Publicado: ' + p.fecha_publicacion.slice(0, 16) : 'Creado: ' + p.created_at.slice(0, 16)}</span>
          <span><a href="${p.fuente_original_url || '#'}" target="_blank" style="color: var(--info); text-decoration: none; display: inline-flex; align-items: center; gap: 4px;"><i class="ti ti-brand-linkedin"></i> LinkedIn</a></span>
        </div>
        <div class="post-actions">
          ${p.estado === 'descartado' 
            ? `<button class="btn btn-secondary flex-1 btn-restore-post" data-id="${p.id}"><i class="ti ti-refresh"></i> Recuperar</button>` 
            : `<button class="btn btn-secondary flex-1 btn-view-ig" onclick="window.open('${p.fuente_original_url || '#'}')"><i class="ti ti-external-link"></i> Ver Original</button>`
          }
        </div>
      </div>
    `;

    const restoreBtn = card.querySelector('.btn-restore-post');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', () => restorePost(p.id));
    }

    container.appendChild(card);
  });
}

// Render Professors Management Table
function renderProfesoresTable() {
  const tbody = document.getElementById('profesores-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (state.profesores.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center">No hay profesores registrados.</td></tr>';
    return;
  }

  state.profesores.forEach(d => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="${d.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop'}" style="width: 28px; height: 28px; border-radius: 50%; object-fit: cover;">
          <strong>${d.nombre}</strong>
        </div>
      </td>
      <td><a href="${d.linkedin_url}" target="_blank" class="text-secondary">${d.linkedin_url.slice(0, 35)}...</a></td>
      <td><span class="text-primary">${d.cargo || 'Profesor'}</span></td>
      <td><span class="filter-pill" style="border-color: var(--border-color); color: var(--text-primary); cursor: default;">Depto. ${d.departamento}</span></td>
      <td>
        <span class="badge ${d.activo ? 'badge-approved' : 'badge-skipped'}">
          ${d.activo ? 'Activo' : 'Pausado'}
        </span>
      </td>
      <td class="text-right">
        <button class="btn btn-secondary btn-icon btn-edit-profesor" data-id="${d.id}" title="Editar">
          <i class="ti ti-edit"></i>
        </button>
        <button class="btn btn-secondary btn-icon btn-toggle-profesor" data-id="${d.id}" data-active="${d.activo}" title="${d.activo ? 'Pausar' : 'Activar'}">
          <i class="ti ${d.activo ? 'ti-player-pause' : 'ti-player-play'}"></i>
        </button>
      </td>
    `;

    tr.querySelector('.btn-edit-profesor').addEventListener('click', () => openEditProfesorModal(d));
    tr.querySelector('.btn-toggle-profesor').addEventListener('click', () => toggleProfesorStatus(d.id, d.activo));
    tbody.appendChild(tr);
  });
}

// --- Action Logic Functions ---

async function approvePost(id) {
  try {
    const res = await apiFetch(`/api/posts/${id}/approve`, { method: 'POST' });
    if (res.success) {
      showToast('Publicación académica aprobada y en cola.', 'success');
      loadData();
    } else {
      showToast('No se pudo aprobar la publicación.', 'danger');
    }
  } catch (err) {
    showToast('Error al conectar con la API.', 'danger');
  }
}

async function skipPost(id) {
  try {
    const res = await apiFetch(`/api/posts/${id}/skip`, { method: 'POST' });
    if (res.success) {
      showToast('Publicación descartada y guardada en el historial.', 'warning');
      loadData();
    } else {
      showToast('Error al descartar la publicación.', 'danger');
    }
  } catch (err) {
    showToast('Error al conectar con la API.', 'danger');
  }
}

async function restorePost(id) {
  try {
    const res = await apiFetch(`/api/posts/${id}/restore`, { method: 'POST' });
    if (res.success) {
      showToast('Publicación devuelta a pendientes.', 'success');
      if (state.activeTab === 'history') {
        fetchHistoryPosts();
      }
      loadData();
    }
  } catch (err) {
    showToast('Error al recuperar post.', 'danger');
  }
}

async function publishPost(id) {
  showToast('Publicando en Instagram de la Facultad (Make.com Webhook)...', 'info');
  try {
    const res = await apiFetch(`/api/posts/${id}/publish`, { method: 'POST' });
    if (res.success) {
      showToast('¡Publicación exitosa en Instagram!', 'success');
      if (state.activeTab === 'queue') fetchQueuePosts();
      loadData();
    } else {
      showToast(res.error || 'Fallo al publicar post.', 'danger');
    }
  } catch (err) {
    showToast('Error al iniciar la publicación.', 'danger');
  }
}

async function toggleProfesorStatus(id, currentActive) {
  try {
    const newStatus = currentActive === 1 ? 0 : 1;
    const res = await apiFetch(`/api/profesores/${id}/toggle`, {
      method: 'PUT',
      body: JSON.stringify({ activo: newStatus })
    });

    if (res.success) {
      showToast(newStatus ? 'Profesor reactivado.' : 'Profesor pausado.', 'success');
      fetchProfesores();
    }
  } catch (err) {
    showToast('Error al modificar estado.', 'danger');
  }
}

// Open Edit Profesor Modal
function openEditProfesorModal(prof) {
  document.getElementById('profesor-id').value = prof.id;
  document.getElementById('profesor-nombre').value = prof.nombre;
  document.getElementById('profesor-url').value = prof.linkedin_url;
  document.getElementById('profesor-cargo').value = prof.cargo || 'Profesor Adjunto';
  document.getElementById('profesor-departamento').value = prof.departamento || 'Medicina';
  document.getElementById('profesor-contexto').value = prof.contexto || '';
  document.getElementById('profesor-avatar-url').value = prof.avatar_url || '';
  document.getElementById('profesor-color').value = prof.color || '#1B3A5C';
  document.getElementById('profesor-color-text').value = prof.color || '#1B3A5C';

  document.getElementById('modal-profesor-title').textContent = 'Editar Profesor';
  openModal('modal-profesor');
}

// Edit Modal Opening with details mapping
function openEditPostModal(post) {
  document.getElementById('edit-post-id').value = post.id;
  document.getElementById('edit-post-caption').value = post.caption_generado;
  document.getElementById('edit-post-caption-live').textContent = post.caption_generado;
  document.getElementById('char-count-val').textContent = post.caption_generado.length;
  document.getElementById('preview-profesor-name').textContent = post.profesor_nombre || 'Tania Gutiérrez';
  
  const roleDept = `${post.profesor_cargo || 'Profesor'} &middot; Depto. de ${post.profesor_departamento || 'Medicina'}`;
  document.getElementById('preview-profesor-cargo-dept').innerHTML = roleDept;
  document.getElementById('preview-profesor-avatar').src = post.profesor_avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop';
  
  // Set category selector
  document.getElementById('edit-post-categoria').value = post.categoria || 'Investigación';

  const imagePreview = document.getElementById('edit-post-image-preview');
  if (post.image_url) {
    imagePreview.innerHTML = `<img src="${post.image_url}" alt="Visual del Post">`;
  } else {
    imagePreview.innerHTML = `
      <div class="image-placeholder">
        <i class="ti ti-photo"></i>
        <span>Visual Académico (1080 x 1080)</span>
      </div>
    `;
  }

  // Pre-fill publication time
  const dateInput = document.getElementById('edit-post-date');
  if (post.fecha_programada) {
    const isoStr = post.fecha_programada.replace(' ', 'T');
    dateInput.value = isoStr.slice(0, 16);
  } else {
    const future = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const tzoffset = (new Date()).getTimezoneOffset() * 60000;
    const localISOTime = (new Date(future - tzoffset)).toISOString().slice(0, 16);
    dateInput.value = localISOTime;
  }

  openModal('modal-edit-post');
}

// Modal helper controls
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('active');
}

// Close Modal
function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove('active');
}

// Toast System Controller
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let icon = 'ti-info-circle';
  if (type === 'success') icon = 'ti-circle-check';
  if (type === 'warning') icon = 'ti-alert-triangle';
  if (type === 'danger') icon = 'ti-alert-circle';

  toast.innerHTML = `
    <i class="ti ${icon}"></i>
    <span>${message}</span>
  `;

  container.appendChild(toast);
  
  setTimeout(() => {
    toast.classList.add('show');
  }, 50);

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 4000);
}
