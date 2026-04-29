(function () {
  'use strict';

  var DB_NAME = 'todo-list-pwa';
  var STORE_NAME = 'tasks';
  var NOTIFY_CHECK_INTERVAL = 60 * 1000;
  var notifiedTaskIds = new Set();

  var dbPromise = window.idb.open(DB_NAME, 1, function (upgradeDb) {
    var store = upgradeDb.createObjectStore(STORE_NAME, {
      keyPath: 'id',
      autoIncrement: true,
    });
    store.createIndex('taskTitle', 'taskTitle', { unique: false });
    store.createIndex('day', 'day', { unique: false });
    store.createIndex('month', 'month', { unique: false });
    store.createIndex('year', 'year', { unique: false });
    store.createIndex('hours', 'hours', { unique: false });
    store.createIndex('minutes', 'minutes', { unique: false });
    store.createIndex('notified', 'notified', { unique: false });
  });

  var taskForm = document.getElementById('taskForm');
  var taskTitle = document.getElementById('taskTitle');
  var taskHours = document.getElementById('taskHours');
  var taskMinutes = document.getElementById('taskMinutes');
  var taskDay = document.getElementById('taskDay');
  var taskMonth = document.getElementById('taskMonth');
  var taskYear = document.getElementById('taskYear');
  var taskList = document.getElementById('taskList');
  var emptyState = document.getElementById('emptyState');
  var toast = document.getElementById('toast');
  var permissionState = document.getElementById('permissionState');
  var enableNotificationsButton = document.getElementById(
    'enableNotifications',
  );
  var taskCount = document.getElementById('taskCount');
  var dueSoonCount = document.getElementById('dueSoonCount');
  var doneCount = document.getElementById('doneCount');

  var monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTaskDate(task) {
    var dueDate = buildTaskDate(task);
    return dueDate.toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function normalizeTaskRecord(task, preserveId) {
    if (!task) {
      return task;
    }

    if (task.taskTitle) {
      var normalizedTask = {
        taskTitle: task.taskTitle,
        day: pad(task.day),
        hours: pad(task.hours),
        minutes: pad(task.minutes),
        month: task.month,
        notified:
          task.notified === 'yes' || task.notified === true ? 'yes' : 'no',
        year: String(task.year),
      };

      if (preserveId && task.id != null) {
        normalizedTask.id = task.id;
      }

      return normalizedTask;
    }

    var dueDate = task.dueAt ? new Date(task.dueAt) : new Date();

    var legacyTask = {
      taskTitle: task.title || '',
      day: pad(dueDate.getDate()),
      hours: pad(dueDate.getHours()),
      minutes: pad(dueDate.getMinutes()),
      month: monthNames[dueDate.getMonth()],
      notified: task.notifiedAt || task.completed ? 'yes' : 'no',
      year: String(dueDate.getFullYear()),
    };

    if (preserveId && task.id != null) {
      legacyTask.id = task.id;
    }

    return legacyTask;
  }

  function buildTaskDate(task) {
    return new Date(
      Number(task.year),
      monthNames.indexOf(task.month),
      Number(task.day),
      Number(task.hours),
      Number(task.minutes),
      0,
      0,
    );
  }

  function formatRelativeTime(targetDate) {
    var diffMs = targetDate.getTime() - Date.now();
    var absMinutes = Math.round(Math.abs(diffMs) / 60000);
    var hours = Math.floor(absMinutes / 60);
    var minutes = absMinutes % 60;

    if (Math.abs(diffMs) < 60000) {
      return diffMs >= 0 ? 'Due now' : 'Just missed';
    }

    var parts = [];
    if (hours) {
      parts.push(hours + 'h');
    }
    if (minutes || !parts.length) {
      parts.push(minutes + 'm');
    }

    return diffMs >= 0
      ? 'Due in ' + parts.join(' ')
      : 'Overdue by ' + parts.join(' ');
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(showToast.hideTimer);
    showToast.hideTimer = setTimeout(function () {
      toast.classList.add('hidden');
    }, 2800);
  }

  function setPermissionState() {
    if (!('Notification' in window)) {
      permissionState.textContent = 'No notifications';
      enableNotificationsButton.disabled = true;
      enableNotificationsButton.classList.add(
        'opacity-60',
        'cursor-not-allowed',
      );
      return;
    }

    if (Notification.permission === 'granted') {
      permissionState.textContent = 'Notifications on';
      permissionState.className =
        'rounded-2xl bg-lime-100 px-3 py-2 text-sm font-bold text-lime-800';
      return;
    }

    if (Notification.permission === 'denied') {
      permissionState.textContent = 'Blocked';
      permissionState.className =
        'rounded-2xl bg-rose-100 px-3 py-2 text-sm font-bold text-rose-800';
      return;
    }

    permissionState.textContent = 'Notifications off';
    permissionState.className =
      'rounded-2xl bg-orange-100 px-3 py-2 text-sm font-bold text-orange-800';
  }

  function populateMonthOptions() {
    taskMonth.innerHTML = monthNames
      .map(function (monthName, index) {
        return '<option value="' + monthName + '">' + monthName + '</option>';
      })
      .join('');
  }

  function setDefaultDateFields() {
    var today = new Date();
    taskDay.value = pad(today.getDate());
    taskMonth.value = monthNames[today.getMonth()];
    taskYear.value = String(today.getFullYear());
    taskHours.value = pad(today.getHours());
    taskMinutes.value = pad(today.getMinutes());
  }

  function getTaskInputDate() {
    return new Date(
      Number(taskYear.value),
      monthNames.indexOf(taskMonth.value),
      Number(taskDay.value),
      Number(taskHours.value),
      Number(taskMinutes.value),
      0,
      0,
    );
  }

  function getTaskRecordFromForm() {
    var title = taskTitle.value.trim();
    var dueDate = getTaskInputDate();

    if (!title) {
      throw new Error('Task title is required.');
    }

    if (Number.isNaN(dueDate.getTime())) {
      throw new Error('Please enter a valid date and time.');
    }

    return {
      taskTitle: title,
      hours: pad(taskHours.value),
      minutes: pad(taskMinutes.value),
      day: pad(taskDay.value),
      month: taskMonth.value,
      year: String(taskYear.value),
      notified: 'no',
    };
  }

  async function getTasks() {
    var db = await dbPromise;
    var tasks = await db
      .transaction(STORE_NAME)
      .objectStore(STORE_NAME)
      .getAll();
    return tasks.map(function (task) {
      return normalizeTaskRecord(task, true);
    });
  }

  async function saveTask(task) {
    var db = await dbPromise;
    var normalizedTask = normalizeTaskRecord(task, false);
    var tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.objectStore(STORE_NAME).add(normalizedTask);
    await tx.complete;
  }

  async function updateTask(task) {
    var db = await dbPromise;
    var normalizedTask = normalizeTaskRecord(task, true);
    var tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.objectStore(STORE_NAME).put(normalizedTask);
    await tx.complete;
  }

  async function deleteTask(id) {
    var db = await dbPromise;
    var tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.objectStore(STORE_NAME).delete(id);
    await tx.complete;
  }

  function sortTasks(tasks) {
    return tasks.slice().sort(function (a, b) {
      return buildTaskDate(a) - buildTaskDate(b);
    });
  }

  function buildTaskCard(task) {
    var dueDate = buildTaskDate(task);
    var isNotified = task.notified === 'yes';
    var isOverdue = dueDate.getTime() < Date.now() && !isNotified;
    var cardClasses = isNotified
      ? 'border-emerald-300 bg-emerald-50/80 ring-1 ring-emerald-200'
      : isOverdue
        ? 'border-rose-200 bg-rose-50/80'
        : 'border-emerald-200 bg-white';
    var statusLabel = isNotified
      ? 'Notified'
      : isOverdue
        ? 'Overdue'
        : 'Upcoming';
    var statusClasses = isNotified
      ? 'bg-emerald-100 text-emerald-800'
      : isOverdue
        ? 'bg-rose-100 text-rose-800'
        : 'bg-emerald-100 text-emerald-800';
    var titleClasses = isNotified ? 'line-through opacity-70' : '';

    return (
      '<article class="rounded-[1.75rem] border p-5 shadow-sm transition hover:-translate-y-0.5 ' +
      cardClasses +
      '">' +
      '<div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">' +
      '<div class="min-w-0">' +
      '<div class="flex flex-wrap items-center gap-2">' +
      '<span class="rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.28em] ' +
      statusClasses +
      '">' +
      statusLabel +
      '</span>' +
      '<span class="text-xs font-semibold uppercase tracking-[0.25em] text-stone-500">IDB stored</span>' +
      '</div>' +
      '<h3 class="mt-3 break-words text-xl font-black text-stone-900 ' +
      titleClasses +
      '">' +
      escapeHtml(task.taskTitle) +
      '</h3>' +
      '<p class="mt-2 text-sm font-medium text-stone-600">' +
      escapeHtml(formatTaskDate(task)) +
      '</p>' +
      '<p class="mt-1 text-sm text-stone-500">' +
      escapeHtml(formatRelativeTime(dueDate)) +
      '</p>' +
      '</div>' +
      '<div class="flex flex-wrap gap-2">' +
      '<button type="button" data-action="toggle" data-id="' +
      task.id +
      '" class="rounded-2xl border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-50">' +
      (isNotified ? 'Undo' : 'Mark done') +
      '</button>' +
      '<button type="button" data-action="delete" data-id="' +
      task.id +
      '" class="rounded-2xl border border-rose-200 bg-white px-4 py-2 text-sm font-bold text-rose-700 transition hover:bg-rose-50">Delete</button>' +
      '</div>' +
      '</div>' +
      '</article>'
    );
  }

  async function renderTasks() {
    var tasks = sortTasks(await getTasks());
    var notifiedTasks = 0;
    var dueSoonTasks = 0;
    var now = Date.now();

    taskList.innerHTML = tasks
      .map(function (task) {
        var dueMs = buildTaskDate(task).getTime();
        if (task.notified === 'yes') {
          notifiedTasks += 1;
        } else if (dueMs - now <= 24 * 60 * 60 * 1000) {
          dueSoonTasks += 1;
        }
        return buildTaskCard(task);
      })
      .join('');

    emptyState.classList.toggle('hidden', tasks.length > 0);
    taskCount.textContent = String(tasks.length);
    dueSoonCount.textContent = String(dueSoonTasks);
    doneCount.textContent = String(notifiedTasks);
  }

  async function requestNotifications() {
    if (!('Notification' in window)) {
      showToast('Notifications are not supported in this browser.');
      return;
    }

    var permission = await Notification.requestPermission();
    setPermissionState();

    if (permission === 'granted') {
      showToast('Notifications enabled.');
      await maybeSendInstantNotification(
        'Notifications are ready',
        'You will get alerts when a task is due.',
      );
    } else if (permission === 'denied') {
      showToast('Notifications blocked in browser settings.');
    }
  }

  async function maybeSendInstantNotification(title, body) {
    if (Notification.permission !== 'granted') {
      return;
    }

    if ('serviceWorker' in navigator) {
      try {
        var registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
          body: body,
          icon: './icon.svg',
          badge: './icon-maskable.svg',
        });
        return;
      } catch (error) {
        new Notification(title, {
          body: body,
          icon: './icon.svg',
        });
        return;
      }
    }

    new Notification(title, {
      body: body,
      icon: './icon.svg',
    });
  }

  async function checkDueTasks() {
    if (Notification.permission !== 'granted') {
      return;
    }

    var tasks = await getTasks();
    var now = Date.now();
    var changed = false;

    for (var index = 0; index < tasks.length; index += 1) {
      var task = tasks[index];
      var dueTime = buildTaskDate(task).getTime();

      if (
        task.notified === 'yes' ||
        dueTime > now ||
        notifiedTaskIds.has(task.id)
      ) {
        continue;
      }

      notifiedTaskIds.add(task.id);
      task.notified = 'yes';
      changed = true;

      await maybeSendInstantNotification('Task due now', task.taskTitle);
    }

    if (changed) {
      for (var i = 0; i < tasks.length; i += 1) {
        if (tasks[i].notified === 'yes') {
          await updateTask(tasks[i]);
        }
      }
      await renderTasks();
    }
  }

  async function handleTaskAction(event) {
    var button = event.target.closest('button[data-action]');

    if (!button) {
      return;
    }

    var id = Number(button.dataset.id);
    var action = button.dataset.action;
    var tasks = await getTasks();
    var task = tasks.find(function (item) {
      return item.id === id;
    });

    if (!task) {
      return;
    }

    if (action === 'delete') {
      notifiedTaskIds.delete(id);
      await deleteTask(id);
      showToast('Task deleted.');
    } else if (action === 'toggle') {
      task.notified = task.notified === 'yes' ? 'no' : 'yes';
      notifiedTaskIds.delete(id);
      await updateTask(task);
      showToast(
        task.notified === 'yes' ? 'Marked as notified.' : 'Task reopened.',
      );
    }

    await renderTasks();
  }

  taskForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    try {
      var task = getTaskRecordFromForm();
      await saveTask(task);
      taskTitle.value = '';
      showToast('Task added.');
      await renderTasks();
      taskTitle.focus();
    } catch (error) {
      showToast(error.message || 'Could not save the task.');
    }
  });

  enableNotificationsButton.addEventListener('click', requestNotifications);
  taskList.addEventListener('click', function (event) {
    handleTaskAction(event).catch(function () {
      showToast('Action failed.');
    });
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {
        showToast('Service worker registration failed.');
      });
    });
  }

  populateMonthOptions();
  setDefaultDateFields();
  setPermissionState();

  renderTasks().catch(function () {
    showToast('Could not load tasks.');
  });

  window.addEventListener('focus', function () {
    checkDueTasks().catch(function () {});
  });

  setInterval(function () {
    checkDueTasks().catch(function () {});
  }, NOTIFY_CHECK_INTERVAL);

  setTimeout(function () {
    maybeSendInstantNotification(
      'To do list is ready',
      'Your tasks are saved locally and the app can work offline.',
    ).catch(function () {});
  }, 1500);
})();
