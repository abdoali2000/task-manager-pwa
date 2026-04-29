(function () {
  "use strict";

  // ============================================
  // DATABASE CONFIGURATION
  // ============================================
  const DATABASE_NAME = "taskmaster-db";
  const STORE_NAME = "tasks";
  const NOTIFICATION_CHECK_INTERVAL = 60 * 1000;
  const TOAST_DISPLAY_TIME = 2500;

  let databaseConnection = window.idb.open(
    DATABASE_NAME,
    1,
    function (upgradeDb) {
      const store = upgradeDb.createObjectStore(STORE_NAME, {
        keyPath: "id",
        autoIncrement: true,
      });
      store.createIndex("taskTitle", "taskTitle", { unique: false });
      store.createIndex("dueDate", "dueDate", { unique: false });
      store.createIndex("priority", "priority", { unique: false });
      store.createIndex("isCompleted", "isCompleted", { unique: false });
      store.createIndex("notifiedFlag", "notifiedFlag", { unique: false });
    },
  );

  // ============================================
  // DOM ELEMENTS
  // ============================================
  const UI = {
    // Header
    notificationToggleBtn: document.getElementById("notificationToggleBtn"),
    notificationStatus: document.getElementById("notificationStatus"),

    // Stats
    statTotal: document.getElementById("statTotal"),
    statDueSoon: document.getElementById("statDueSoon"),
    statCompleted: document.getElementById("statCompleted"),

    // Task List
    taskContainer: document.getElementById("taskContainer"),

    // FAB
    addTaskFab: document.getElementById("addTaskFab"),

    // Modal
    addTaskModal: document.getElementById("addTaskModal"),
    taskFormModal: document.getElementById("taskFormModal"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    cancelModalBtn: document.getElementById("cancelModalBtn"),

    // Form Inputs
    inputTaskTitle: document.getElementById("inputTaskTitle"),
    inputTaskPriority: document.getElementById("inputTaskPriority"),
    inputTaskDate: document.getElementById("inputTaskDate"),
    inputTaskTime: document.getElementById("inputTaskTime"),

    // Toast
    notificationToast: document.getElementById("notificationToast"),
  };

  let notifiedTaskIds = new Set();

  // ============================================
  // UTILITY FUNCTIONS
  // ============================================

  function sanitizeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToastMessage(message) {
    UI.notificationToast.textContent = message;
    UI.notificationToast.classList.add("show");

    setTimeout(function () {
      UI.notificationToast.classList.remove("show");
    }, TOAST_DISPLAY_TIME);
  }

  function openAddTaskModal() {
    UI.addTaskModal.classList.add("active");
    UI.inputTaskTitle.focus();
  }

  function closeAddTaskModal() {
    UI.addTaskModal.classList.remove("active");
    UI.taskFormModal.reset();
  }

  function setDefaultFormValues() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const date = String(now.getDate()).padStart(2, "0");
    const hours = String(now.getHours()).padStart(2, "0");
    const minutes = String(now.getMinutes()).padStart(2, "0");

    UI.inputTaskDate.value = `${year}-${month}-${date}`;
    UI.inputTaskTime.value = `${hours}:${minutes}`;
    UI.inputTaskPriority.value = "medium";
  }

  function getPriorityIcon(priority) {
    const icons = {
      high: "🔴",
      medium: "🟠",
      low: "🔵",
    };
    return icons[priority] || "🟠";
  }

  function formatDateTimeDisplay(dateString, timeString) {
    const [year, month, day] = dateString.split("-");
    const [hours, minutes] = timeString.split(":");
    const date = new Date(year, month - 1, day, hours, minutes);

    return date.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }

  function calculateTimeUntilDue(dateString, timeString) {
    const [year, month, day] = dateString.split("-");
    const [hours, minutes] = timeString.split(":");
    const dueDate = new Date(year, month - 1, day, hours, minutes);
    const diffMs = dueDate.getTime() - Date.now();

    const absMins = Math.round(Math.abs(diffMs) / 60000);
    const hrs = Math.floor(absMins / 60);
    const mins = absMins % 60;

    if (Math.abs(diffMs) < 60000) {
      return diffMs >= 0 ? "Due now" : "Just missed";
    }

    const parts = [];
    if (hrs) parts.push(hrs + "h");
    if (mins || !parts.length) parts.push(mins + "m");

    return diffMs >= 0
      ? "Due in " + parts.join(" ")
      : "Overdue by " + parts.join(" ");
  }

  // ============================================
  // DATABASE OPERATIONS
  // ============================================

  async function retrieveAllTasks() {
    const db = await databaseConnection;
    const tasks = await db
      .transaction(STORE_NAME)
      .objectStore(STORE_NAME)
      .getAll();
    return tasks;
  }

  async function createNewTask(taskData) {
    const db = await databaseConnection;
    const tx = db.transaction(STORE_NAME, "readwrite");
    await tx.objectStore(STORE_NAME).add(taskData);
    await tx.complete;
  }

  async function updateExistingTask(taskData) {
    const db = await databaseConnection;
    const tx = db.transaction(STORE_NAME, "readwrite");
    await tx.objectStore(STORE_NAME).put(taskData);
    await tx.complete;
  }

  async function removeTask(taskId) {
    const db = await databaseConnection;
    const tx = db.transaction(STORE_NAME, "readwrite");
    await tx.objectStore(STORE_NAME).delete(taskId);
    await tx.complete;
  }

  // ============================================
  // TASK RENDERING
  // ============================================

  function generateTaskElement(task) {
    const isCompleted = task.isCompleted === true;
    const dueDate = new Date(task.dueDate);
    const isOverdue = dueDate.getTime() < Date.now() && !isCompleted;
    const priorityClass = `priority-${task.priority || "medium"}`;
    const priorityBadgeClass = `priority-badge-${task.priority || "medium"}`;
    const icon = getPriorityIcon(task.priority);

    const statusDisplay = isCompleted
      ? "Completed"
      : isOverdue
        ? "Overdue"
        : "Upcoming";
    const relativeTime = calculateTimeUntilDue(task.dueDate, task.dueTime);

    return `
      <div class="task-item ${priorityClass} ${isCompleted ? "completed" : ""} bg-slate-800/50 border border-slate-700 rounded-lg p-4 flex items-start gap-3">
        <button
          class="flex-shrink-0 w-6 h-6 mt-1 rounded border-2 transition"
          data-action="toggle-complete"
          data-id="${task.id}"
          style="border-color: ${isCompleted ? "#10b981" : "#64748b"}; background-color: ${isCompleted ? "#10b981" : "transparent"};"
          title="${isCompleted ? "Mark as pending" : "Mark as completed"}"
        >
          ${isCompleted ? "✓" : ""}
        </button>
        
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="${priorityBadgeClass} text-xs font-bold px-2 py-1 rounded-full">
              ${icon} ${task.priority.toUpperCase()}
            </span>
            <span class="text-xs text-slate-500 font-medium">${statusDisplay}</span>
          </div>
          
          <h3 class="text-sm font-semibold text-slate-200 mt-2 break-words ${isCompleted ? "line-through opacity-60" : ""}">
            ${sanitizeHtml(task.taskTitle)}
          </h3>
          
          <p class="text-xs text-slate-400 mt-1">
            ${sanitizeHtml(formatDateTimeDisplay(task.dueDate, task.dueTime))}
          </p>
          
          <p class="text-xs text-slate-500 mt-1">
            ${sanitizeHtml(relativeTime)}
          </p>
        </div>
        
        <button
          class="flex-shrink-0 px-3 py-1 text-xs font-semibold bg-red-950/30 text-red-400 rounded hover:bg-red-950/50 transition"
          data-action="delete"
          data-id="${task.id}"
          title="Delete task"
        >
          ✕
        </button>
      </div>
    `;
  }

  async function refreshTaskDisplay() {
    const tasks = await retrieveAllTasks();
    const sortedTasks = tasks.sort((a, b) => {
      const dateA = new Date(a.dueDate + "T" + a.dueTime);
      const dateB = new Date(b.dueDate + "T" + b.dueTime);
      return dateA - dateB;
    });

    // Calculate stats
    const totalCount = sortedTasks.length;
    const completedCount = sortedTasks.filter(
      (t) => t.isCompleted === true,
    ).length;
    const now = Date.now();
    const dueSoonCount = sortedTasks.filter((t) => {
      if (t.isCompleted) return false;
      const dueTime = new Date(t.dueDate + "T" + t.dueTime).getTime();
      return dueTime - now <= 24 * 60 * 60 * 1000 && dueTime >= now;
    }).length;

    // Update stats
    UI.statTotal.textContent = totalCount;
    UI.statDueSoon.textContent = dueSoonCount;
    UI.statCompleted.textContent = completedCount;

    // Render tasks
    if (sortedTasks.length === 0) {
      UI.taskContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">📋</div>
          <p class="text-slate-400">No tasks yet. Create one to get started!</p>
        </div>
      `;
    } else {
      UI.taskContainer.innerHTML = sortedTasks
        .map((task) => generateTaskElement(task))
        .join("");
    }
  }

  // ============================================
  // NOTIFICATION SYSTEM
  // ============================================

  async function checkAndNotifyDueTasks() {
    if (Notification.permission !== "granted") {
      return;
    }

    const tasks = await retrieveAllTasks();
    const now = Date.now();
    let hasChanges = false;

    for (const task of tasks) {
      const dueTime = new Date(task.dueDate + "T" + task.dueTime).getTime();

      if (task.isCompleted || dueTime > now || notifiedTaskIds.has(task.id)) {
        continue;
      }

      notifiedTaskIds.add(task.id);
      task.isCompleted = true;
      hasChanges = true;

      await sendNotification("Task is Due! ⏰", task.taskTitle);
    }

    if (hasChanges) {
      const changedTasks = tasks.filter(
        (t) => t.isCompleted && notifiedTaskIds.has(t.id),
      );
      for (const task of changedTasks) {
        await updateExistingTask(task);
      }
      await refreshTaskDisplay();
    }
  }

  async function sendNotification(title, body) {
    if (Notification.permission !== "granted") {
      return;
    }

    if ("serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
          body: body,
          icon: "./icon.svg",
          badge: "./icon-maskable.svg",
        });
        return;
      } catch (error) {
        new Notification(title, { body: body, icon: "./icon.svg" });
        return;
      }
    }

    new Notification(title, { body: body, icon: "./icon.svg" });
  }

  function setupNotificationState() {
    if (!("Notification" in window)) {
      UI.notificationToggleBtn.disabled = true;
      UI.notificationStatus.textContent = "Not Supported";
      return;
    }

    if (Notification.permission === "granted") {
      UI.notificationStatus.textContent = "🔔 On";
    } else if (Notification.permission === "denied") {
      UI.notificationStatus.textContent = "🔇 Blocked";
    } else {
      UI.notificationStatus.textContent = "🔕 Off";
    }
  }

  async function requestNotificationPermission() {
    if (!("Notification" in window)) {
      showToastMessage("Notifications not supported in this browser.");
      return;
    }

    const permission = await Notification.requestPermission();
    setupNotificationState();

    if (permission === "granted") {
      showToastMessage("Notifications enabled!");
      await sendNotification(
        "Good to go! ✓",
        "You'll be alerted when tasks are due.",
      );
    } else if (permission === "denied") {
      showToastMessage("Notifications are blocked. Check browser settings.");
    }
  }

  // ============================================
  // EVENT HANDLERS
  // ============================================

  async function handleTaskAction(event) {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const taskId = Number(button.dataset.id);
    const action = button.dataset.action;
    const tasks = await retrieveAllTasks();
    const task = tasks.find((t) => t.id === taskId);

    if (!task) return;

    if (action === "delete") {
      notifiedTaskIds.delete(taskId);
      await removeTask(taskId);
      showToastMessage("Task deleted.");
    } else if (action === "toggle-complete") {
      task.isCompleted = !task.isCompleted;
      notifiedTaskIds.delete(taskId);
      await updateExistingTask(task);
      showToastMessage(
        task.isCompleted ? "Task completed! 🎉" : "Task reopened.",
      );
    }

    await refreshTaskDisplay();
  }

  async function handleFormSubmit(event) {
    event.preventDefault();

    try {
      const title = UI.inputTaskTitle.value.trim();
      if (!title) {
        throw new Error("Task title is required.");
      }

      const dateStr = UI.inputTaskDate.value;
      const timeStr = UI.inputTaskTime.value;

      if (!dateStr || !timeStr) {
        throw new Error("Date and time are required.");
      }

      const newTask = {
        taskTitle: title,
        dueDate: dateStr,
        dueTime: timeStr,
        priority: UI.inputTaskPriority.value,
        isCompleted: false,
        createdAt: new Date().toISOString(),
      };

      await createNewTask(newTask);
      showToastMessage("Task created! 📝");

      closeAddTaskModal();
      setDefaultFormValues();
      await refreshTaskDisplay();
    } catch (error) {
      showToastMessage(error.message || "Failed to create task.");
    }
  }

  // ============================================
  // INITIALIZATION
  // ============================================

  function initializeEventListeners() {
    // FAB
    UI.addTaskFab.addEventListener("click", openAddTaskModal);

    // Modal
    UI.closeModalBtn.addEventListener("click", closeAddTaskModal);
    UI.cancelModalBtn.addEventListener("click", closeAddTaskModal);
    UI.addTaskModal.addEventListener("click", function (e) {
      if (e.target === UI.addTaskModal) closeAddTaskModal();
    });

    // Form
    UI.taskFormModal.addEventListener("submit", handleFormSubmit);

    // Tasks
    UI.taskContainer.addEventListener("click", function (event) {
      handleTaskAction(event).catch(function () {
        showToastMessage("Action failed. Please try again.");
      });
    });

    // Notifications
    UI.notificationToggleBtn.addEventListener(
      "click",
      requestNotificationPermission,
    );

    // Window focus
    window.addEventListener("focus", function () {
      checkAndNotifyDueTasks().catch(function () {});
    });
  }

  async function initializeApp() {
    try {
      // Setup UI
      setDefaultFormValues();
      setupNotificationState();

      // Load initial tasks
      await refreshTaskDisplay();

      // Setup event listeners
      initializeEventListeners();

      // Start notification checks
      setInterval(function () {
        checkAndNotifyDueTasks().catch(function () {});
      }, NOTIFICATION_CHECK_INTERVAL);

      // Register service worker
      if ("serviceWorker" in navigator) {
        window.addEventListener("load", function () {
          navigator.serviceWorker.register("./sw.js").catch(function () {
            showToastMessage("Service worker registration failed.");
          });
        });
      }

      // Welcome notification
      setTimeout(function () {
        sendNotification(
          "Welcome to Task Master! 👋",
          "Your tasks are safe offline.",
        ).catch(function () {});
      }, 1500);
    } catch (error) {
      showToastMessage("Failed to initialize app.");
      console.error(error);
    }
  }

  // Start the application
  initializeApp();
})();
