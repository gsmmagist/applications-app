const API_URL = '/api/requests';

const STORAGE_KEYS = {
  serverCache: 'fieldApp_serverCache',
  localRequests: 'fieldApp_localRequests',
  syncQueue: 'fieldApp_syncQueue',
  draft: 'fieldApp_draft'
};

const form = document.getElementById('requestForm');
const titleInput = document.getElementById('title');
const addressInput = document.getElementById('address');
const descriptionInput = document.getElementById('description');
const priorityInput = document.getElementById('priority');

const clearDraftBtn = document.getElementById('clearDraftBtn');

const requestsList = document.getElementById('requestsList');
const statusFilter = document.getElementById('statusFilter');
const priorityFilter = document.getElementById('priorityFilter');
const connectionStatus = document.getElementById('connectionStatus');
const syncInfo = document.getElementById('syncInfo');
const counter = document.getElementById('counter');

let serverRequests = loadFromStorage(STORAGE_KEYS.serverCache, []);
let localRequests = loadFromStorage(STORAGE_KEYS.localRequests, []);
let syncQueue = loadFromStorage(STORAGE_KEYS.syncQueue, []);

function loadFromStorage(key, defaultValue) {
  try {
    const data = localStorage.getItem(key);

    if (!data) {
      return defaultValue;
    }

    return JSON.parse(data);
  } catch {
    return defaultValue;
  }
}

function saveToStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function createLocalId() {
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getFormData() {
  return {
    title: titleInput.value.trim(),
    address: addressInput.value.trim(),
    description: descriptionInput.value.trim(),
    priority: priorityInput.value,
    status: 'new'
  };
}

function clearForm() {
  form.reset();
  localStorage.removeItem(STORAGE_KEYS.draft);
}

function saveDraft() {
  const draft = getFormData();
  saveToStorage(STORAGE_KEYS.draft, draft);
}

function restoreDraft() {
  const draft = loadFromStorage(STORAGE_KEYS.draft, null);

  if (!draft) {
    return;
  }

  titleInput.value = draft.title || '';
  addressInput.value = draft.address || '';
  descriptionInput.value = draft.description || '';
  priorityInput.value = draft.priority || 'medium';
}

function updateConnectionStatus() {
  if (navigator.onLine) {
    connectionStatus.textContent = 'Онлайн';
    connectionStatus.className = 'connection-status online';
  } else {
    connectionStatus.textContent = 'Офлайн';
    connectionStatus.className = 'connection-status offline';
  }

  updateSyncInfo();
}

function updateSyncInfo() {
  if (syncQueue.length === 0) {
    syncInfo.textContent = 'Все изменения синхронизированы';
    return;
  }

  syncInfo.textContent = `Ожидает синхронизации: ${syncQueue.length}`;
}

function getVisibleRequests() {
  const localMap = new Map();

  localRequests.forEach((item) => {
    localMap.set(item.id, item);
  });

  const merged = serverRequests
    .map((item) => localMap.get(item.id) || item)
    .filter((item) => item.pendingAction !== 'delete');

  localRequests.forEach((item) => {
    const existsInServer = serverRequests.some((serverItem) => serverItem.id === item.id);

    if (!existsInServer && item.pendingAction !== 'delete') {
      merged.push(item);
    }
  });

  const selectedStatus = statusFilter.value;
  const selectedPriority = priorityFilter.value;

  return merged.filter((item) => {
    const statusOk = selectedStatus === 'all' || item.status === selectedStatus;
    const priorityOk = selectedPriority === 'all' || item.priority === selectedPriority;

    return statusOk && priorityOk;
  });
}

function getStatusText(status) {
  const statuses = {
    new: 'Новая',
    in_progress: 'В работе',
    done: 'Выполнена'
  };

  return statuses[status] || status;
}

function getPriorityText(priority) {
  const priorities = {
    low: 'Низкий',
    medium: 'Средний',
    high: 'Высокий'
  };

  return priorities[priority] || priority;
}

function renderRequests() {
  const requests = getVisibleRequests();

  counter.textContent = `Заявок: ${requests.length}`;
  requestsList.innerHTML = '';

  if (requests.length === 0) {
    requestsList.innerHTML = '<div class="empty">Заявок пока нет</div>';
    updateSyncInfo();
    return;
  }

  requests.forEach((request) => {
    const card = document.createElement('article');
    card.className = request.unsynced ? 'card unsynced' : 'card';

    card.innerHTML = `
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(request.title)}</h3>
      </div>

      <div class="badges">
        <span class="badge">Статус: ${getStatusText(request.status)}</span>
        <span class="badge">Приоритет: ${getPriorityText(request.priority)}</span>
        ${request.unsynced ? '<span class="badge warning">Не синхронизировано</span>' : ''}
      </div>

      <div class="card-text">
        <strong>Адрес:</strong> ${escapeHtml(request.address)}
      </div>

      <div class="card-text">
        ${escapeHtml(request.description || 'Описание не указано')}
      </div>

      <div class="card-actions">
        <label>
          Изменить статус
          <select data-action="status" data-id="${request.id}">
            <option value="new" ${request.status === 'new' ? 'selected' : ''}>Новая</option>
            <option value="in_progress" ${request.status === 'in_progress' ? 'selected' : ''}>В работе</option>
            <option value="done" ${request.status === 'done' ? 'selected' : ''}>Выполнена</option>
          </select>
        </label>

        <button class="delete-button" data-action="delete" data-id="${request.id}">
          Удалить
        </button>
      </div>
    `;

    requestsList.appendChild(card);
  });

  updateSyncInfo();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function fetchServerRequests() {
  if (!navigator.onLine) {
    renderRequests();
    return;
  }

  try {
    const response = await fetch(API_URL);

    if (!response.ok) {
      throw new Error('Не удалось получить заявки');
    }

    serverRequests = await response.json();
    saveToStorage(STORAGE_KEYS.serverCache, serverRequests);
    renderRequests();
  } catch {
    renderRequests();
  }
}

async function createRequest(data) {
  if (!data.title || !data.address) {
    alert('Заполните название заявки и адрес');
    return;
  }

  if (!navigator.onLine) {
    saveLocalCreate(data);
    clearForm();
    renderRequests();
    return;
  }

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(data)
    });

    if (!response.ok) {
      throw new Error('Сервер не принял заявку');
    }

    const createdRequest = await response.json();

    serverRequests.push(createdRequest);
    saveToStorage(STORAGE_KEYS.serverCache, serverRequests);

    clearForm();
    renderRequests();
  } catch {
    saveLocalCreate(data);
    clearForm();
    renderRequests();
  }
}

function saveLocalCreate(data) {
  const localId = createLocalId();

  const localRequest = {
    id: localId,
    ...data,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    unsynced: true,
    pendingAction: 'create'
  };

  localRequests.push(localRequest);

  syncQueue.push({
    id: createLocalId(),
    type: 'create',
    localId,
    payload: data
  });

  saveToStorage(STORAGE_KEYS.localRequests, localRequests);
  saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);
}

async function updateRequestStatus(id, status) {
  const request = findRequestById(id);

  if (!request) {
    return;
  }

  const payload = { status };

  if (request.pendingAction === 'create') {
    updateLocalCreatedRequest(id, payload);
    renderRequests();
    return;
  }

  if (!navigator.onLine) {
    saveLocalPatch(request, payload);
    renderRequests();
    return;
  }

  try {
    const response = await fetch(`${API_URL}/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error('Не удалось обновить заявку');
    }

    const updatedRequest = await response.json();
    replaceServerRequest(updatedRequest);
    renderRequests();
  } catch {
    saveLocalPatch(request, payload);
    renderRequests();
  }
}

function updateLocalCreatedRequest(id, payload) {
  localRequests = localRequests.map((item) => {
    if (item.id !== id) {
      return item;
    }

    return {
      ...item,
      ...payload,
      updatedAt: new Date().toISOString()
    };
  });

  syncQueue = syncQueue.map((operation) => {
    if (operation.type === 'create' && operation.localId === id) {
      return {
        ...operation,
        payload: {
          ...operation.payload,
          ...payload
        }
      };
    }

    return operation;
  });

  saveToStorage(STORAGE_KEYS.localRequests, localRequests);
  saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);
}

function saveLocalPatch(request, payload) {
  const patchedRequest = {
    ...request,
    ...payload,
    updatedAt: new Date().toISOString(),
    unsynced: true,
    pendingAction: 'patch'
  };

  const exists = localRequests.some((item) => item.id === request.id);

  if (exists) {
    localRequests = localRequests.map((item) => {
      if (item.id === request.id) {
        return patchedRequest;
      }

      return item;
    });
  } else {
    localRequests.push(patchedRequest);
  }

  syncQueue.push({
    id: createLocalId(),
    type: 'patch',
    requestId: request.id,
    payload
  });

  saveToStorage(STORAGE_KEYS.localRequests, localRequests);
  saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);
}

async function deleteRequest(id) {
  const request = findRequestById(id);

  if (!request) {
    return;
  }

  if (request.pendingAction === 'create') {
    localRequests = localRequests.filter((item) => item.id !== id);
    syncQueue = syncQueue.filter((operation) => operation.localId !== id);

    saveToStorage(STORAGE_KEYS.localRequests, localRequests);
    saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);

    renderRequests();
    return;
  }

  if (!navigator.onLine) {
    saveLocalDelete(request);
    renderRequests();
    return;
  }

  try {
    const response = await fetch(`${API_URL}/${id}`, {
      method: 'DELETE'
    });

    if (!response.ok && response.status !== 404) {
      throw new Error('Не удалось удалить заявку');
    }

    serverRequests = serverRequests.filter((item) => item.id !== id);
    localRequests = localRequests.filter((item) => item.id !== id);

    saveToStorage(STORAGE_KEYS.serverCache, serverRequests);
    saveToStorage(STORAGE_KEYS.localRequests, localRequests);

    renderRequests();
  } catch {
    saveLocalDelete(request);
    renderRequests();
  }
}

function saveLocalDelete(request) {
  const deletedRequest = {
    ...request,
    unsynced: true,
    pendingAction: 'delete'
  };

  localRequests = localRequests.filter((item) => item.id !== request.id);
  localRequests.push(deletedRequest);

  syncQueue.push({
    id: createLocalId(),
    type: 'delete',
    requestId: request.id
  });

  saveToStorage(STORAGE_KEYS.localRequests, localRequests);
  saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);
}

function findRequestById(id) {
  return [...localRequests, ...serverRequests].find((item) => item.id === id);
}

function replaceServerRequest(updatedRequest) {
  const exists = serverRequests.some((item) => item.id === updatedRequest.id);

  if (exists) {
    serverRequests = serverRequests.map((item) => {
      if (item.id === updatedRequest.id) {
        return updatedRequest;
      }

      return item;
    });
  } else {
    serverRequests.push(updatedRequest);
  }

  saveToStorage(STORAGE_KEYS.serverCache, serverRequests);
}

async function syncLocalChanges() {
  if (!navigator.onLine || syncQueue.length === 0) {
    updateSyncInfo();
    return;
  }

  const queueCopy = [...syncQueue];

  for (const operation of queueCopy) {
    try {
      if (operation.type === 'create') {
        await syncCreateOperation(operation);
      }

      if (operation.type === 'patch') {
        await syncPatchOperation(operation);
      }

      if (operation.type === 'delete') {
        await syncDeleteOperation(operation);
      }

      syncQueue = syncQueue.filter((item) => item.id !== operation.id);

      saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);
    } catch {
      break;
    }
  }

  await fetchServerRequests();

  saveToStorage(STORAGE_KEYS.localRequests, localRequests);
  saveToStorage(STORAGE_KEYS.syncQueue, syncQueue);

  renderRequests();
}

async function syncCreateOperation(operation) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(operation.payload)
  });

  if (!response.ok) {
    throw new Error('Ошибка синхронизации создания');
  }

  const createdRequest = await response.json();

  localRequests = localRequests.filter((item) => item.id !== operation.localId);
  replaceServerRequest(createdRequest);
}

async function syncPatchOperation(operation) {
  const response = await fetch(`${API_URL}/${operation.requestId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(operation.payload)
  });

  if (!response.ok) {
    throw new Error('Ошибка синхронизации обновления');
  }

  const updatedRequest = await response.json();

  localRequests = localRequests.filter((item) => item.id !== operation.requestId);
  replaceServerRequest(updatedRequest);
}

async function syncDeleteOperation(operation) {
  const response = await fetch(`${API_URL}/${operation.requestId}`, {
    method: 'DELETE'
  });

  if (!response.ok && response.status !== 404) {
    throw new Error('Ошибка синхронизации удаления');
  }

  localRequests = localRequests.filter((item) => item.id !== operation.requestId);
  serverRequests = serverRequests.filter((item) => item.id !== operation.requestId);

  saveToStorage(STORAGE_KEYS.serverCache, serverRequests);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();

  createRequest(getFormData());
});

clearDraftBtn.addEventListener('click', () => {
  clearForm();
});

[titleInput, addressInput, descriptionInput, priorityInput].forEach((field) => {
  field.addEventListener('input', saveDraft);
  field.addEventListener('change', saveDraft);
});

statusFilter.addEventListener('change', renderRequests);
priorityFilter.addEventListener('change', renderRequests);

requestsList.addEventListener('change', (event) => {
  const target = event.target;

  if (target.dataset.action === 'status') {
    updateRequestStatus(target.dataset.id, target.value);
  }
});

requestsList.addEventListener('click', (event) => {
  const target = event.target;

  if (target.dataset.action === 'delete') {
    deleteRequest(target.dataset.id);
  }
});

window.addEventListener('online', () => {
  updateConnectionStatus();
  syncLocalChanges();
});

window.addEventListener('offline', updateConnectionStatus);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js');
  });
}

restoreDraft();
updateConnectionStatus();
renderRequests();
fetchServerRequests();
syncLocalChanges();
