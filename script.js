function enterApp() {
    const welcome = document.getElementById('welcomeScreen');
    const app     = document.getElementById('appShell');

    welcome.classList.add('fade-out');

    setTimeout(() => {
        welcome.style.display = 'none';   
        app.style.display = 'flex';       
        app.classList.add('fade-in');     
    }, 500); 
}

let timer = null;
let startTime = 0;
let elapsedTime = 0;
let remainingAtStop = 0;
let running = false;
let pomodoroMode = false;
let isWorkSession = true;
let pomodoroCount = 0;
let currentTask = localStorage.getItem("currentTask") || "";
let calendarOffset = 0;
let taskFilter = "all";
let subtaskOpenIndex = -1;
let audioCtx = null;
let ambientNodes = {};
let activeAmbient = null;
let dailyGoalMinutes = parseInt(localStorage.getItem("dailyGoal") || "60");

const display = document.getElementById("timerDisplay");
const taskDisplay = document.getElementById("currentTaskDisplay");
const circle = document.getElementById("progressCircle");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const alertSound = document.getElementById("alertSound");
const workInput = document.getElementById("workInput");
const breakInput = document.getElementById("breakInput");
const longBreakInput = document.getElementById("longBreakInput");
const sessionBadge = document.getElementById("sessionBadge");

const radius = circle.r.baseVal.value;
const circumference = radius * 2 * Math.PI;
circle.style.strokeDasharray = `${circumference} ${circumference}`;
circle.style.strokeDashoffset = 0;

const quotes = [
    "The secret of getting ahead is getting started.",
    "Focus is not about saying yes. It's about saying no to everything else.",
    "Small steps every day lead to big results.",
    "You don't have to be great to start, but you have to start to be great.",
    "Concentrate all your thoughts upon the work at hand.",
    "The successful warrior is the average person with laser-like focus.",
    "Deep work is the superpower of the 21st century.",
    "One task at a time. One session at a time.",
    "Progress, not perfection.",
    "Your future self will thank you for starting today.",
    "Discipline is choosing between what you want now and what you want most.",
    "Energy flows where attention goes.",
    "Don't watch the clock. Do what it does — keep going.",
    "The mind is sharper when you eliminate distraction.",
    "Done is better than perfect.",
];

function showRandomQuote() {
    const el = document.getElementById("quoteText");
    el.style.opacity = 0;
    setTimeout(() => {
        el.textContent = `"${quotes[Math.floor(Math.random() * quotes.length)]}"`;
        el.style.opacity = 1;
    }, 300);
}

function showToast(msg, type) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.className = "toast show" + (type ? " toast-" + type : "");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toast.classList.remove("show"), 3500);
}

window.switchTab = function(tabName, btn) {
    document.querySelectorAll(".section").forEach(el => el.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach(el => el.classList.remove("active"));
    const sec = document.getElementById(tabName + "-section");
    if (sec) sec.classList.add("active");
    if (btn) btn.classList.add("active");
    if (tabName === "stats") renderStats();
    if (tabName === "calendar") { renderCalendar(); renderPomodoroHistory(); }
    if (tabName === "tasks") renderTasks();
    if (tabName === "heatmap") renderHeatmap();
};

function getTasks() { return JSON.parse(localStorage.getItem("tasks") || "[]"); }
function setTasks(t) { localStorage.setItem("tasks", JSON.stringify(t)); }
function getSessions() { return JSON.parse(localStorage.getItem("sessionLogs") || "[]"); }
function setSessions(s) { localStorage.setItem("sessionLogs", JSON.stringify(s)); }

function updateDailyGoal() {
    const sessions = getSessions().filter(s => s.type === "Focus");
    const today = new Date().toDateString();
    const todayMin = Math.floor(sessions.filter(s => new Date(s.date).toDateString() === today).reduce((a, s) => a + s.duration, 0) / 60000);
    const pct = Math.min(100, (todayMin / dailyGoalMinutes) * 100);
    document.getElementById("dgLabel").textContent = `${todayMin} / ${dailyGoalMinutes} min`;
    document.getElementById("dgBarFill").style.width = pct + "%";
    document.getElementById("dgBarFill").style.background = pct >= 100 ? "var(--green)" : "var(--purple)";
}

window.updateDailyGoalTarget = function(val) {
    dailyGoalMinutes = parseInt(val);
    localStorage.setItem("dailyGoal", val);
    updateDailyGoal();
};

window.setFilter = function(f, btn) {
    taskFilter = f;
    document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderTasks();
};

function addTask() {
    const input = document.getElementById("newTaskInput");
    const name = input.value.trim();
    if (!name) return;
    const tasks = getTasks();
    if (tasks.find(t => t.name === name)) { showToast("Task already exists!", "warn"); return; }
    const priority = document.getElementById("taskPriority").value;
    const due = document.getElementById("taskDueDate").value;
    tasks.push({ name, priority, due, subtasks: [], done: false });
    setTasks(tasks);
    input.value = "";
    document.getElementById("taskDueDate").value = "";
    renderTasks();
}

function renderTasks() {
    const list = document.getElementById("taskList");
    list.innerHTML = "";
    const tasks = getTasks();
    const filtered = taskFilter === "all" ? tasks : tasks.filter(t => t.priority === taskFilter);
    if (filtered.length === 0) {
        list.innerHTML = `<li class="empty-state">No tasks here. Add one above!</li>`;
        return;
    }
    const order = { high: 0, medium: 1, low: 2 };
    [...filtered].sort((a, b) => (order[a.priority] || 1) - (order[b.priority] || 1)).forEach(task => {
        const realIndex = tasks.indexOf(task);
        const isActive = task.name === currentTask;
        const subs = task.subtasks || [];
        const doneSubs = subs.filter(s => s.done).length;
        const pct = subs.length > 0 ? Math.round((doneSubs / subs.length) * 100) : 0;
        const isOverdue = task.due && new Date(task.due + "T00:00:00") < new Date() && !task.done;
        const dueStr = task.due ? formatDueDate(task.due) : "";
        const pColors = { high: "#ff6b6b", medium: "#ffc832", low: "#5effa3" };
        const pc = pColors[task.priority] || "#fff";
        const li = document.createElement("li");
        li.className = `task-item ${isActive ? "active-task" : ""} ${task.done ? "task-done" : ""}`;
        li.innerHTML = `
            <div class="task-main-row">
                <div class="task-left" onclick="selectTask(${realIndex})">
                    <div class="priority-pip" style="background:${pc}"></div>
                    <div class="task-info">
                        <span class="task-name">${task.name}</span>
                        <div class="task-meta">
                            ${dueStr ? `<span class="task-due ${isOverdue ? "overdue" : ""}">${isOverdue ? "⚠ " : ""}${dueStr}</span>` : ""}
                            ${subs.length > 0 ? `<span class="subtask-count">${doneSubs}/${subs.length} subtasks</span>` : ""}
                        </div>
                    </div>
                </div>
                <div class="task-actions">
                    ${isActive ? `<span class="active-tag">▶ Active</span>` : ""}
                    <button class="task-action-btn" onclick="openSubtaskModal(${realIndex})" title="Subtasks">⊞</button>
                    <button class="task-action-btn done-btn" onclick="toggleTaskDone(${realIndex})">${task.done ? "↩" : "✓"}</button>
                    <button class="task-action-btn del-btn" onclick="deleteTask(${realIndex})">✕</button>
                </div>
            </div>
            ${subs.length > 0 ? `<div class="subtask-mini-bar"><div class="subtask-mini-fill" style="width:${pct}%;background:${pc}"></div></div>` : ""}
        `;
        list.appendChild(li);
    });
}

window.selectTask = function(index) {
    const task = getTasks()[index];
    currentTask = task.name;
    localStorage.setItem("currentTask", task.name);
    taskDisplay.textContent = task.name;
    renderTasks();
    switchTab("timer", document.querySelector('[data-tab="timer"]'));
};

window.deleteTask = function(index) {
    const tasks = getTasks();
    if (tasks[index].name === currentTask) {
        currentTask = "";
        localStorage.removeItem("currentTask");
        taskDisplay.textContent = "Select a Task";
    }
    tasks.splice(index, 1);
    setTasks(tasks);
    renderTasks();
};

window.toggleTaskDone = function(index) {
    const tasks = getTasks();
    tasks[index].done = !tasks[index].done;
    setTasks(tasks);
    renderTasks();
};

function formatDueDate(dateStr) {
    const d = new Date(dateStr + "T00:00:00");
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return "Due today";
    if (diff === 1) return "Due tomorrow";
    if (diff < 0) return `${Math.abs(diff)}d overdue`;
    if (diff < 7) return `Due in ${diff}d`;
    return `Due ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

window.openSubtaskModal = function(index) {
    subtaskOpenIndex = index;
    const task = getTasks()[index];
    document.getElementById("modalTaskTitle").textContent = task.name;
    renderSubtasks();
    document.getElementById("subtaskModal").style.display = "flex";
};

window.closeSubtaskModal = function() {
    document.getElementById("subtaskModal").style.display = "none";
    subtaskOpenIndex = -1;
    renderTasks();
};

window.addSubtask = function() {
    const input = document.getElementById("subtaskInput");
    const name = input.value.trim();
    if (!name || subtaskOpenIndex === -1) return;
    const tasks = getTasks();
    if (!tasks[subtaskOpenIndex].subtasks) tasks[subtaskOpenIndex].subtasks = [];
    tasks[subtaskOpenIndex].subtasks.push({ name, done: false });
    setTasks(tasks);
    input.value = "";
    renderSubtasks();
};

function renderSubtasks() {
    if (subtaskOpenIndex === -1) return;
    const task = getTasks()[subtaskOpenIndex];
    const subs = task.subtasks || [];
    const list = document.getElementById("subtaskList");
    list.innerHTML = "";
    subs.forEach((sub, i) => {
        const li = document.createElement("li");
        li.className = `subtask-item ${sub.done ? "sub-done" : ""}`;
        li.innerHTML = `
            <label class="sub-check-wrap">
                <input type="checkbox" ${sub.done ? "checked" : ""} onchange="toggleSubtask(${i})">
                <span>${sub.name}</span>
            </label>
            <button class="sub-del" onclick="deleteSubtask(${i})">✕</button>
        `;
        list.appendChild(li);
    });
    const done = subs.filter(s => s.done).length;
    const pct = subs.length > 0 ? (done / subs.length) * 100 : 0;
    document.getElementById("subtaskBarFill").style.width = pct + "%";
    document.getElementById("subtaskCount").textContent = subs.length > 0 ? `${done} of ${subs.length} done` : "No subtasks yet";
}

window.toggleSubtask = function(i) {
    const tasks = getTasks();
    tasks[subtaskOpenIndex].subtasks[i].done = !tasks[subtaskOpenIndex].subtasks[i].done;
    setTasks(tasks);
    renderSubtasks();
};

window.deleteSubtask = function(i) {
    const tasks = getTasks();
    tasks[subtaskOpenIndex].subtasks.splice(i, 1);
    setTasks(tasks);
    renderSubtasks();
};

function updatePomodoroCountUI() {
    if (!pomodoroMode) return;
    for (let i = 1; i <= 4; i++) {
        const dot = document.getElementById("pd" + i);
        if (dot) dot.classList.toggle("filled", i <= pomodoroCount);
    }
}

function formatTime(ms) {
    if (ms < 0) ms = 0;
    const s = Math.floor((ms / 1000) % 60).toString().padStart(2, "0");
    const m = Math.floor((ms / 60000) % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
}

function updateCircle(percent, color) {
    percent = Math.max(0, Math.min(1, percent));
    circle.style.strokeDashoffset = circumference - percent * circumference;
    circle.style.stroke = color;
}

function setBadge(text, bg, color) {
    sessionBadge.textContent = text;
    sessionBadge.style.display = "block";
    sessionBadge.style.background = bg;
    sessionBadge.style.color = color;
}

function startTimer() {
    if (running) return;
    running = true;
    startBtn.textContent = "FOCUSING...";
    startBtn.disabled = true;
    stopBtn.disabled = false;
    showRandomQuote();

    if (pomodoroMode) {
        const isLongBreak = !isWorkSession && pomodoroCount >= 4;
        const mins = isWorkSession ? parseInt(workInput.value) : (isLongBreak ? parseInt(longBreakInput.value) : parseInt(breakInput.value));
        const total = mins * 60 * 1000;
        const duration = remainingAtStop > 0 ? remainingAtStop : total;
        startTime = Date.now();
        const color = isWorkSession ? "#ff6b6b" : "#5effa3";
        const label = isWorkSession ? "FOCUS" : (isLongBreak ? "LONG BREAK" : "BREAK");
        setBadge(label, isWorkSession ? "rgba(255,107,107,0.18)" : "rgba(94,255,163,0.18)", color);
        updateCircle(duration / total, color);
        timer = setInterval(() => {
            const timeLeft = duration - (Date.now() - startTime);
            display.textContent = formatTime(timeLeft);
            updateCircle(timeLeft / total, color);
            if (timeLeft <= 0) finishSession();
        }, 100);
    } else {
        startTime = Date.now() - elapsedTime;
        setBadge("TRACKING", "rgba(255,255,255,0.08)", "#ffffff");
        timer = setInterval(() => {
            elapsedTime = Date.now() - startTime;
            display.textContent = formatTime(elapsedTime);
            updateCircle(1 - (elapsedTime % (3600000)) / 3600000, "#a78bfa");
        }, 500);
    }
}

function stopTimer() {
    clearInterval(timer);
    running = false;
    startBtn.textContent = "RESUME";
    startBtn.disabled = false;
    stopBtn.disabled = true;
    setBadge("PAUSED", "rgba(255,200,50,0.15)", "#ffc832");
    if (pomodoroMode) {
        const isLongBreak = !isWorkSession && pomodoroCount >= 4;
        const mins = isWorkSession ? parseInt(workInput.value) : (isLongBreak ? parseInt(longBreakInput.value) : parseInt(breakInput.value));
        remainingAtStop = Math.max(0, (remainingAtStop > 0 ? remainingAtStop : mins * 60000) - (Date.now() - startTime));
    }
    if (elapsedTime > 5000) { saveData(); updateDailyGoal(); }
}

function finishSession() {
    clearInterval(timer);
    running = false;
    alertSound.play().catch(() => {});
    saveData();
    updateDailyGoal();
    if (isWorkSession) {
        pomodoroCount++;
        updatePomodoroCountUI();
        isWorkSession = false;
        const isLongBreak = pomodoroCount >= 4;
        showToast(isLongBreak ? "4 Pomodoros done! Long break time 🎉" : "Work done! Take a break ☕", "success");
        if (isLongBreak) pomodoroCount = 0;
    } else {
        isWorkSession = true;
        showToast("Break over! Back to work 💪", "info");
    }
    remainingAtStop = 0;
    resetTimer();
}

function resetTimer() {
    clearInterval(timer);
    running = false;
    elapsedTime = 0;
    remainingAtStop = 0;
    display.textContent = pomodoroMode ? formatTime(parseInt(workInput.value) * 60 * 1000) : "00:00";
    updateCircle(pomodoroMode ? 1 : 0, "#a78bfa");
    startBtn.textContent = "START";
    startBtn.disabled = false;
    stopBtn.disabled = true;
    sessionBadge.style.display = "none";
}

function saveData() {
    const sessions = getSessions();
    const isLongBreak = !isWorkSession && pomodoroCount >= 4;
    const duration = pomodoroMode
        ? (isWorkSession ? parseInt(workInput.value) : (isLongBreak ? parseInt(longBreakInput.value) : parseInt(breakInput.value))) * 60000
        : elapsedTime;
    if (duration < 5000) return;
    sessions.push({ task: currentTask || "No Task", duration, date: new Date().toISOString(), type: isWorkSession ? "Focus" : "Break" });
    setSessions(sessions);
}

function calcStreak() {
    const days = new Set(getSessions().filter(s => s.type === "Focus").map(s => new Date(s.date).toDateString()));
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        if (days.has(d.toDateString())) streak++;
        else if (i > 0) break;
    }
    return streak;
}

function drawBarChart(canvasId, labels, values, color, todayIndex) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    canvas.width = canvas.parentElement.clientWidth || 500;
    const H = canvas.height;
    const W = canvas.width;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, W, H);
    const pL = 38, pR = 10, pT = 14, pB = 24;
    const cW = W - pL - pR, cH = H - pT - pB;
    const maxVal = Math.max(...values, 10);
    const barW = (cW / labels.length) * 0.52;
    const gap = cW / labels.length;

    for (let r = 0; r <= 3; r++) {
        const y = pT + cH - (r / 3) * cH;
        ctx.beginPath();
        ctx.strokeStyle = "rgba(255,255,255,0.05)";
        ctx.lineWidth = 1;
        ctx.moveTo(pL, y);
        ctx.lineTo(W - pR, y);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.font = "10px DM Sans";
        ctx.textAlign = "right";
        ctx.fillText(Math.round((r / 3) * maxVal), pL - 4, y + 3);
    }

    values.forEach((v, i) => {
        const x = pL + i * gap + (gap - barW) / 2;
        const bH = Math.max(2, (v / maxVal) * cH);
        const y = pT + cH - bH;
        const isHighlight = i === todayIndex;
        const grad = ctx.createLinearGradient(0, y, 0, y + bH);
        if (isHighlight) {
            grad.addColorStop(0, "rgba(167,139,250,1)");
            grad.addColorStop(1, "rgba(167,139,250,0.25)");
        } else {
            grad.addColorStop(0, color + "cc");
            grad.addColorStop(1, color + "22");
        }
        const rad = 3;
        ctx.beginPath();
        ctx.moveTo(x + rad, y); ctx.lineTo(x + barW - rad, y);
        ctx.quadraticCurveTo(x + barW, y, x + barW, y + rad);
        ctx.lineTo(x + barW, y + bH); ctx.lineTo(x, y + bH);
        ctx.lineTo(x, y + rad); ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        if (v > 0) {
            ctx.fillStyle = isHighlight ? "#a78bfa" : color;
            ctx.font = "bold 9px DM Sans";
            ctx.textAlign = "center";
            ctx.fillText(v, x + barW / 2, y - 3);
        }
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.font = "9.5px DM Sans";
        ctx.textAlign = "center";
        ctx.fillText(labels[i], x + barW / 2, H - 5);
    });
}

function renderStats() {
    const focusSessions = getSessions().filter(s => s.type === "Focus");
    const allSessions = getSessions();

    document.getElementById("statTotalSessions").textContent = focusSessions.length;
    const totalMs = focusSessions.reduce((a, s) => a + (s.duration || 0), 0);
    document.getElementById("statTotalTime").textContent = Math.floor(totalMs / 60000) + " min";
    const today = new Date().toDateString();
    const todayMs = focusSessions.filter(s => new Date(s.date).toDateString() === today).reduce((a, s) => a + s.duration, 0);
    document.getElementById("statToday").textContent = Math.floor(todayMs / 60000) + " min";
    document.getElementById("statStreak").textContent = calcStreak() + " 🔥";

    const taskTimes = {};
    focusSessions.forEach(s => { taskTimes[s.task] = (taskTimes[s.task] || 0) + s.duration; });
    const top = Object.entries(taskTimes).sort((a, b) => b[1] - a[1])[0];
    if (top) {
        document.getElementById("topTaskRow").style.display = "flex";
        document.getElementById("topTaskName").textContent = top[0];
        document.getElementById("topTaskTime").textContent = Math.floor(top[1] / 60000) + " min";
    }

    const weekLabels = [], weekVals = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
        const d = new Date(now); d.setDate(now.getDate() - i);
        weekLabels.push(d.toLocaleDateString("en-IN", { weekday: "short" }));
        weekVals.push(Math.round(focusSessions.filter(s => new Date(s.date).toDateString() === d.toDateString()).reduce((a, s) => a + s.duration / 60000, 0)));
    }
    drawBarChart("weekChart", weekLabels, weekVals, "#5effa3", 6);

    const hourBuckets = new Array(24).fill(0);
    focusSessions.forEach(s => { hourBuckets[new Date(s.date).getHours()] += s.duration / 60000; });
    const peakLabels = [], peakVals = [];
    for (let h = 6; h <= 23; h++) {
        peakLabels.push(h === 12 ? "12p" : h > 12 ? (h - 12) + "p" : h + "a");
        peakVals.push(Math.round(hourBuckets[h]));
    }
    drawBarChart("peakChart", peakLabels, peakVals, "#ff6b6b", -1);

    const historyList = document.getElementById("historyList");
    historyList.innerHTML = "";
    if (allSessions.length === 0) {
        historyList.innerHTML = `<li class="empty-state">No sessions yet.</li>`;
        return;
    }
    [...allSessions].reverse().slice(0, 30).forEach((s, i) => {
        const realIndex = allSessions.length - 1 - i;
        const li = document.createElement("li");
        const min = Math.floor((s.duration || 0) / 60000);
        const dateStr = new Date(s.date).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        li.innerHTML = `
            <div class="history-left">
                <span class="type-badge ${s.type === "Focus" ? "badge-focus" : "badge-break"}">${s.type}</span>
                <div class="history-info">
                    <span class="history-task">${s.task}</span>
                    <span class="history-date">${dateStr}</span>
                </div>
            </div>
            <div class="history-right">
                <span class="history-duration">${min}m</span>
                <button class="del-btn-sm" onclick="deleteSession(${realIndex})">✕</button>
            </div>
        `;
        historyList.appendChild(li);
    });

    updateDailyGoal();
}

window.deleteSession = function(index) {
    const sessions = getSessions();
    sessions.splice(index, 1);
    setSessions(sessions);
    renderStats();
    if (document.getElementById("calendar-section").classList.contains("active")) renderCalendar();
};

window.exportCSV = function() {
    const sessions = getSessions();
    if (!sessions.length) { showToast("No data to export", "warn"); return; }
    const rows = [["Date", "Task", "Type", "Duration (min)"]];
    sessions.forEach(s => rows.push([new Date(s.date).toLocaleString(), s.task, s.type, Math.floor(s.duration / 60000)]));
    const csv = rows.map(r => r.map(v => `"${v}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "focuspro_sessions.csv";
    a.click();
    showToast("CSV downloaded! 📥", "success");
};

window.changeCalendarMonth = function(dir) { calendarOffset += dir; renderCalendar(); };

function renderCalendar() {
    const grid = document.getElementById("calendarGrid");
    const monthLabel = document.getElementById("calMonthName");
    grid.innerHTML = "";
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() + calendarOffset, 1);
    const month = target.getMonth(), year = target.getFullYear();
    const monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    monthLabel.textContent = `${monthNames[month]} ${year}`;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();
    const sessions = getSessions();
    const activeDays = new Set(sessions.map(s => new Date(s.date)).filter(d => d.getMonth() === month && d.getFullYear() === year).map(d => d.getDate()));
    for (let i = 0; i < firstDay; i++) { const b = document.createElement("div"); b.classList.add("cal-blank"); grid.appendChild(b); }
    for (let i = 1; i <= daysInMonth; i++) {
        const div = document.createElement("div");
        div.textContent = i;
        if (calendarOffset === 0 && i === now.getDate()) div.classList.add("today-date");
        if (activeDays.has(i)) div.classList.add("active-date");
        grid.appendChild(div);
    }
}

function renderPomodoroHistory() {
    const container = document.getElementById("pomodoroHistory");
    container.innerHTML = "";
    const sessions = getSessions().filter(s => s.type === "Focus");
    const taskMap = {};
    sessions.forEach(s => {
        if (!taskMap[s.task]) taskMap[s.task] = { total: 0, count: 0, last: s.date };
        taskMap[s.task].total += s.duration;
        taskMap[s.task].count++;
        if (new Date(s.date) > new Date(taskMap[s.task].last)) taskMap[s.task].last = s.date;
    });
    if (!Object.keys(taskMap).length) {
        container.innerHTML = `<div class="empty-state">No sessions recorded yet.</div>`;
        return;
    }
    Object.entries(taskMap).sort((a, b) => b[1].total - a[1].total).forEach(([task, data]) => {
        const mins = Math.floor(data.total / 60000);
        const lastDate = new Date(data.last).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        const div = document.createElement("div");
        div.className = "pomo-history-item";
        div.innerHTML = `
            <div class="ph-left">
                <span class="ph-task">${task}</span>
                <span class="ph-meta">${data.count} sessions · Last: ${lastDate}</span>
            </div>
            <div class="ph-right">
                <span class="ph-time">${mins} min</span>
                <div class="ph-dots">${Array(Math.min(data.count, 8)).fill('<span class="ph-dot"></span>').join("")}</div>
            </div>
        `;
        container.appendChild(div);
    });
}

function renderHeatmap() {
    const grid = document.getElementById("heatmapGrid");
    const monthLabels = document.getElementById("heatmapMonthLabels");
    grid.innerHTML = "";
    monthLabels.innerHTML = "";

    const sessions = getSessions().filter(s => s.type === "Focus");
    const dayMap = {};
    sessions.forEach(s => {
        const key = new Date(s.date).toISOString().split("T")[0];
        dayMap[key] = (dayMap[key] || 0) + s.duration / 60000;
    });

    const maxMins = Math.max(...Object.values(dayMap), 60);
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    const startDate = new Date(today);
    startDate.setDate(today.getDate() - 364);
    while (startDate.getDay() !== 0) startDate.setDate(startDate.getDate() - 1);

    const weeks = [];
    let currentWeek = [];
    let d = new Date(startDate);

    while (d <= today) {
        if (d.getDay() === 0 && currentWeek.length) { weeks.push(currentWeek); currentWeek = []; }
        currentWeek.push(new Date(d));
        d.setDate(d.getDate() + 1);
    }
    if (currentWeek.length) weeks.push(currentWeek);

    const usedMonths = new Set();
    weeks.forEach((week, wi) => {
        const firstDayOfMonth = week.find(day => day.getDate() === 1);
        const label = document.createElement("div");
        if (firstDayOfMonth) {
            const mName = firstDayOfMonth.toLocaleDateString("en-IN", { month: "short" });
            if (!usedMonths.has(mName)) {
                label.textContent = mName;
                usedMonths.add(mName);
            }
        }
        monthLabels.appendChild(label);
    });

    weeks.forEach(week => {
        const col = document.createElement("div");
        col.className = "heatmap-col";
        for (let row = 0; row < 7; row++) {
            const cell = document.createElement("div");
            cell.className = "heatmap-cell";
            const day = week[row];
            if (day) {
                const key = day.toISOString().split("T")[0];
                const mins = dayMap[key] || 0;
                const intensity = mins > 0 ? Math.min(1, 0.15 + (mins / maxMins) * 0.85) : 0;
                if (mins > 0) {
                    cell.style.background = `rgba(94,255,163,${intensity.toFixed(2)})`;
                    cell.title = `${day.toDateString()}: ${Math.round(mins)} min`;
                } else {
                    cell.style.background = "rgba(255,255,255,0.04)";
                    cell.title = day.toDateString();
                }
                const isToday = day.toDateString() === new Date().toDateString();
                if (isToday) { cell.style.outline = "1.5px solid rgba(167,139,250,0.8)"; cell.style.outlineOffset = "1px"; }
            } else {
                cell.style.background = "transparent";
            }
            col.appendChild(cell);
        }
        grid.appendChild(col);
    });
}

function getAudioContext() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
}

function stopAllAmbient() {
    Object.keys(ambientNodes).forEach(type => {
        if (ambientNodes[type]) {
            try {
                ambientNodes[type].gainNode.gain.setTargetAtTime(0, audioCtx.currentTime, 0.3);
                setTimeout(() => { try { ambientNodes[type].source.stop(); } catch(e) {} delete ambientNodes[type]; }, 400);
            } catch(e) { delete ambientNodes[type]; }
        }
    });
    document.querySelectorAll(".amb-btn").forEach(b => b.classList.remove("amb-active"));
    activeAmbient = null;
}

function startRain(ctx, vol) {
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 1200;

    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 300;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    source.connect(lowpass);
    lowpass.connect(highpass);
    highpass.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    gain.gain.setTargetAtTime(vol * 0.6, ctx.currentTime, 0.5);
    return { source, gainNode: gain };
}

function startWhiteNoise(ctx, vol) {
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    gain.gain.setTargetAtTime(vol * 0.15, ctx.currentTime, 0.5);
    return { source, gainNode: gain };
}

function startLofi(ctx, vol) {
    const notes = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25];
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    const rLen = ctx.sampleRate * 1.5;
    const rBuf = ctx.createBuffer(2, rLen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
        const d = rBuf.getChannelData(c);
        for (let i = 0; i < rLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rLen, 2);
    }
    reverb.buffer = rBuf;
    reverb.connect(masterGain);

    const oscillators = [];
    const chords = [[0, 2, 4], [0, 3, 5], [1, 3, 5], [0, 2, 6]];
    let chordIndex = 0;

    function playChord() {
        const chord = chords[chordIndex % chords.length];
        chord.forEach(ni => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = notes[ni] * 0.5;
            g.gain.value = 0.08;
            g.gain.setTargetAtTime(0, ctx.currentTime + 1.5, 0.4);
            osc.connect(g);
            g.connect(reverb);
            osc.start();
            osc.stop(ctx.currentTime + 2.5);
            oscillators.push(osc);
        });
        chordIndex++;
    }

    playChord();
    const intervalId = setInterval(playChord, 3000);
    masterGain.gain.setTargetAtTime(vol * 0.7, ctx.currentTime, 0.5);

    const fakeSource = ctx.createOscillator();
    fakeSource.frequency.value = 0;
    fakeSource.start();

    return {
        source: fakeSource,
        gainNode: masterGain,
        cleanup: () => clearInterval(intervalId)
    };
}

window.toggleAmbient = function(type) {
    const ctx = getAudioContext();
    const vol = parseFloat(document.getElementById("ambVolume").value);
    const btnId = "amb" + type.charAt(0).toUpperCase() + type.slice(1);

    if (activeAmbient === type) {
        stopAllAmbient();
        return;
    }

    stopAllAmbient();

    let nodes;
    if (type === "rain") nodes = startRain(ctx, vol);
    else if (type === "noise") nodes = startWhiteNoise(ctx, vol);
    else if (type === "lofi") nodes = startLofi(ctx, vol);

    ambientNodes[type] = nodes;
    activeAmbient = type;
    document.getElementById(btnId).classList.add("amb-active");
    showToast(`${type === "rain" ? "Rain 🌧" : type === "noise" ? "White noise 🌫" : "Lo-fi 🎵"} playing`, "info");
};

window.setAmbientVolume = function(vol) {
    vol = parseFloat(vol);
    if (activeAmbient && ambientNodes[activeAmbient]) {
        const target = activeAmbient === "noise" ? vol * 0.15 : vol * (activeAmbient === "rain" ? 0.6 : 0.7);
        try { ambientNodes[activeAmbient].gainNode.gain.setTargetAtTime(target, audioCtx.currentTime, 0.1); } catch(e) {}
    }
};

startBtn.onclick = startTimer;
stopBtn.onclick = stopTimer;
document.getElementById("resetBtn").onclick = resetTimer;

document.getElementById("normalModeBtn").onclick = () => {
    pomodoroMode = false;
    document.getElementById("settingsPanel").style.display = "none";
    document.getElementById("pomodoroDots").style.display = "none";
    document.getElementById("normalModeBtn").classList.add("active");
    document.getElementById("pomodoroModeBtn").classList.remove("active");
    isWorkSession = true; pomodoroCount = 0;
    resetTimer();
};

document.getElementById("pomodoroModeBtn").onclick = () => {
    pomodoroMode = true;
    document.getElementById("settingsPanel").style.display = "flex";
    document.getElementById("pomodoroDots").style.display = "flex";
    document.getElementById("pomodoroModeBtn").classList.add("active");
    document.getElementById("normalModeBtn").classList.remove("active");
    isWorkSession = true; pomodoroCount = 0;
    updatePomodoroCountUI();
    resetTimer();
};

document.getElementById("subtaskModal").addEventListener("click", function(e) { if (e.target === this) closeSubtaskModal(); });

document.addEventListener("keydown", e => {
    if (!document.getElementById("timer-section").classList.contains("active")) return;
    if (document.activeElement.tagName === "INPUT") return;
    if (e.code === "Space") { e.preventDefault(); running ? stopTimer() : startTimer(); }
    if (e.code === "KeyR") resetTimer();
});

document.getElementById("dgGoalInput").value = dailyGoalMinutes;

currentTask = localStorage.getItem("currentTask") || "";
if (currentTask) taskDisplay.textContent = currentTask;

showRandomQuote();
renderTasks();
renderStats();