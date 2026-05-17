const express = require('express');
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'requests.json');

const STATUSES = ['new', 'in_progress', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function prepareStorage() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, JSON.stringify([], null, 2));
  }
}

async function readRequests() {
  await prepareStorage();

  const data = await fs.readFile(DATA_FILE, 'utf-8');

  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

async function writeRequests(requests) {
  await fs.writeFile(DATA_FILE, JSON.stringify(requests, null, 2));
}

function createId() {
  return crypto.randomUUID();
}

function normalizeString(value) {
  if (typeof value !== 'string') {
    return '';
  }

  return value.trim();
}

function validateCreateRequest(body) {
  const title = normalizeString(body.title);
  const description = normalizeString(body.description);
  const address = normalizeString(body.address);
  const status = body.status || 'new';
  const priority = body.priority || 'medium';

  const errors = [];

  if (!title) {
    errors.push('Поле title обязательно');
  }

  if (!address) {
    errors.push('Поле address обязательно');
  }

  if (!STATUSES.includes(status)) {
    errors.push('Некорректный статус заявки');
  }

  if (!PRIORITIES.includes(priority)) {
    errors.push('Некорректный приоритет заявки');
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    value: {
      title,
      description,
      address,
      status,
      priority
    }
  };
}

function validatePatchRequest(body) {
  const allowedFields = ['title', 'description', 'address', 'status', 'priority'];
  const update = {};
  const errors = [];

  allowedFields.forEach((field) => {
    if (body[field] !== undefined) {
      update[field] = body[field];
    }
  });

  if (Object.keys(update).length === 0) {
    errors.push('Нет полей для обновления');
  }

  if (update.title !== undefined) {
    update.title = normalizeString(update.title);

    if (!update.title) {
      errors.push('Поле title не может быть пустым');
    }
  }

  if (update.description !== undefined) {
    update.description = normalizeString(update.description);
  }

  if (update.address !== undefined) {
    update.address = normalizeString(update.address);

    if (!update.address) {
      errors.push('Поле address не может быть пустым');
    }
  }

  if (update.status !== undefined && !STATUSES.includes(update.status)) {
    errors.push('Некорректный статус заявки');
  }

  if (update.priority !== undefined && !PRIORITIES.includes(update.priority)) {
    errors.push('Некорректный приоритет заявки');
  }

  if (errors.length > 0) {
    return { errors };
  }

  return { value: update };
}

app.get('/api/requests', async (req, res, next) => {
  try {
    const { status, priority } = req.query;
    let requests = await readRequests();

    if (status) {
      requests = requests.filter((item) => item.status === status);
    }

    if (priority) {
      requests = requests.filter((item) => item.priority === priority);
    }

    res.status(200).json(requests);
  } catch (error) {
    next(error);
  }
});

app.get('/api/requests/:id', async (req, res, next) => {
  try {
    const requests = await readRequests();
    const request = requests.find((item) => item.id === req.params.id);

    if (!request) {
      return res.status(404).json({ message: 'Заявка не найдена' });
    }

    res.status(200).json(request);
  } catch (error) {
    next(error);
  }
});

app.post('/api/requests', async (req, res, next) => {
  try {
    const validation = validateCreateRequest(req.body);

    if (validation.errors) {
      return res.status(400).json({
        message: 'Ошибка валидации',
        errors: validation.errors
      });
    }

    const requests = await readRequests();

    const now = new Date().toISOString();

    const newRequest = {
      id: createId(),
      ...validation.value,
      createdAt: now,
      updatedAt: now
    };

    requests.push(newRequest);

    await writeRequests(requests);

    res.status(201).json(newRequest);
  } catch (error) {
    next(error);
  }
});

app.patch('/api/requests/:id', async (req, res, next) => {
  try {
    const validation = validatePatchRequest(req.body);

    if (validation.errors) {
      return res.status(400).json({
        message: 'Ошибка валидации',
        errors: validation.errors
      });
    }

    const requests = await readRequests();
    const index = requests.findIndex((item) => item.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ message: 'Заявка не найдена' });
    }

    requests[index] = {
      ...requests[index],
      ...validation.value,
      updatedAt: new Date().toISOString()
    };

    await writeRequests(requests);

    res.status(200).json(requests[index]);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/requests/:id', async (req, res, next) => {
  try {
    const requests = await readRequests();
    const index = requests.findIndex((item) => item.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ message: 'Заявка не найдена' });
    }

    requests.splice(index, 1);

    await writeRequests(requests);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ message: 'Маршрут не найден' });
});

app.use((error, req, res, next) => {
  console.error(error);

  res.status(500).json({
    message: 'Внутренняя ошибка сервера'
  });
});

prepareStorage().then(() => {
  app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
});
