(() => {
  "use strict";

  const STORAGE_KEY = "report_tracker_items_v1";
  const SYNC_STORAGE_KEY = "report_tracker_supabase_v1";
  const TG_STORAGE_KEY = "report_tracker_telegram_v1";
  const TG_LAST_SENT_KEY = "report_tracker_tg_last_sent";
  const SOON_THRESHOLD_DAYS = 3;

  const CYCLE_LABELS = {
    once: "Một lần",
    daily: "Hàng ngày",
    weekly: "Hàng tuần",
    monthly: "Hàng tháng",
    quarterly: "Hàng quý",
    semiannual: "Nửa năm",
    yearly: "Hàng năm",
  };

  const CYCLE_FROM_LABEL = Object.entries(CYCLE_LABELS).reduce((acc, [key, label]) => {
    acc[label.toLowerCase()] = key;
    acc[key.toLowerCase()] = key;
    return acc;
  }, {});
  CYCLE_FROM_LABEL["6 tháng"] = "semiannual";
  CYCLE_FROM_LABEL["hàng nửa năm"] = "semiannual";
  CYCLE_FROM_LABEL["bán niên"] = "semiannual";
  CYCLE_FROM_LABEL["semi-annual"] = "semiannual";

  // State
  let reports = [];
  let tgConfig = {
    botToken: "",
    chatId: "",
    daysBefore: 3,
    includeOverdue: true,
    autoSend: false,
  };
  let syncConfig = {
    url: "",
    anonKey: "",
  };
  let isSyncing = false;
  let statusFilter = "all"; // all | pending | done | overdue | dueSoon
  let cycleFilter = "all";
  let sortBy = "deadlineAsc";
  let searchQuery = "";
  let undoState = null;
  let toastTimer = null;

  // DOM References
  const el = {
    todayLabel: document.getElementById("todayLabel"),
    dataMenuBtn: document.getElementById("dataMenuBtn"),
    dataMenu: document.getElementById("dataMenu"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    importCsvBtn: document.getElementById("importCsvBtn"),
    downloadTemplateBtn: document.getElementById("downloadTemplateBtn"),
    exportJsonBtn: document.getElementById("exportJsonBtn"),
    importJsonBtn: document.getElementById("importJsonBtn"),
    clearAllBtn: document.getElementById("clearAllBtn"),
    csvFileInput: document.getElementById("csvFileInput"),
    jsonFileInput: document.getElementById("jsonFileInput"),

    openAddModalBtn: document.getElementById("openAddModalBtn"),
    quickAddForm: document.getElementById("quickAddForm"),
    quickTitle: document.getElementById("quickTitle"),
    quickCycle: document.getElementById("quickCycle"),
    quickDeadline: document.getElementById("quickDeadline"),
    quickDeadlineDisplay: document.getElementById("quickDeadlineDisplay"),

    statTotal: document.getElementById("statTotal"),
    statPending: document.getElementById("statPending"),
    statDone: document.getElementById("statDone"),
    statOverdue: document.getElementById("statOverdue"),
    statDueSoon: document.getElementById("statDueSoon"),
    progressPercent: document.getElementById("progressPercent"),
    progressFill: document.getElementById("progressFill"),
    progressBarTrack: document.getElementById("progressBarTrack"),
    statPills: document.querySelectorAll(".stat-pill"),

    searchInput: document.getElementById("searchInput"),
    cycleFilter: document.getElementById("cycleFilter"),
    sortSelect: document.getElementById("sortSelect"),

    tableBody: document.getElementById("reportTableBody"),
    emptyState: document.getElementById("emptyState"),
    emptyTitle: document.getElementById("emptyTitle"),
    emptySubtitle: document.getElementById("emptySubtitle"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    footerCount: document.getElementById("footerCount"),

    modal: document.getElementById("reportModal"),
    modalTitle: document.getElementById("modalTitle"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    cancelModalBtn: document.getElementById("cancelModalBtn"),
    reportForm: document.getElementById("reportForm"),
    reportId: document.getElementById("reportId"),
    reportTitle: document.getElementById("reportTitle"),
    reportCycle: document.getElementById("reportCycle"),
    reportDeadline: document.getElementById("reportDeadline"),
    reportDeadlineDisplay: document.getElementById("reportDeadlineDisplay"),
    reportNote: document.getElementById("reportNote"),
    reportDone: document.getElementById("reportDone"),

    toast: document.getElementById("toast"),
    toastMessage: document.getElementById("toastMessage"),
    toastUndoBtn: document.getElementById("toastUndoBtn"),

    openTelegramBtn: document.getElementById("openTelegramBtn"),
    tgStatusDot: document.getElementById("tgStatusDot"),
    telegramModal: document.getElementById("telegramModal"),
    closeTgModalBtn: document.getElementById("closeTgModalBtn"),
    telegramForm: document.getElementById("telegramForm"),
    tgBotToken: document.getElementById("tgBotToken"),
    tgChatId: document.getElementById("tgChatId"),
    tgDaysBefore: document.getElementById("tgDaysBefore"),
    tgIncludeOverdue: document.getElementById("tgIncludeOverdue"),
    tgAutoSend: document.getElementById("tgAutoSend"),
    toggleTokenBtn: document.getElementById("toggleTokenBtn"),
    tgFeedback: document.getElementById("tgFeedback"),
    tgTestBtn: document.getElementById("tgTestBtn"),
    tgSendNowBtn: document.getElementById("tgSendNowBtn"),
    tgSaveBtn: document.getElementById("tgSaveBtn"),

    openSyncBtn: document.getElementById("openSyncBtn"),
    syncStatusDot: document.getElementById("syncStatusDot"),
    syncModal: document.getElementById("syncModal"),
    closeSyncModalBtn: document.getElementById("closeSyncModalBtn"),
    syncForm: document.getElementById("syncForm"),
    syncUrl: document.getElementById("syncUrl"),
    syncAnonKey: document.getElementById("syncAnonKey"),
    toggleSyncKeyBtn: document.getElementById("toggleSyncKeyBtn"),
    syncTestBtn: document.getElementById("syncTestBtn"),
    syncPullBtn: document.getElementById("syncPullBtn"),
    syncPushBtn: document.getElementById("syncPushBtn"),
    syncDisconnectBtn: document.getElementById("syncDisconnectBtn"),
    syncFeedback: document.getElementById("syncFeedback"),
  };

  // Date Helpers (local timezone, YYYY-MM-DD)
  function getTodayStr() {
    return toDateStr(new Date());
  }

  function toDateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDateStr(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, days) {
    const d = parseDateStr(dateStr) || new Date();
    d.setDate(d.getDate() + days);
    return toDateStr(d);
  }

  function formatDateVN(dateStr) {
    const d = parseDateStr(dateStr);
    if (!d) return "—";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function syncDateDisplay(inputEl, displayEl) {
    if (!inputEl || !displayEl) return;
    displayEl.textContent = inputEl.value ? formatDateVN(inputEl.value) : "dd/mm/yyyy";
  }

  function setDatePickerValue(inputEl, displayEl, dateStr) {
    inputEl.value = dateStr || "";
    syncDateDisplay(inputEl, displayEl);
  }

  function diffDaysFromToday(deadlineStr) {
    const target = parseDateStr(deadlineStr);
    if (!target) return 9999;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  function computeNextDeadline(deadlineStr, cycle) {
    const base = parseDateStr(deadlineStr) || new Date();
    const next = new Date(base.getTime());
    switch (cycle) {
      case "daily":
        next.setDate(next.getDate() + 1);
        break;
      case "weekly":
        next.setDate(next.getDate() + 7);
        break;
      case "monthly": {
        const day = base.getDate();
        next.setMonth(next.getMonth() + 1, 1);
        const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(day, lastDay));
        break;
      }
      case "quarterly": {
        const day = base.getDate();
        next.setMonth(next.getMonth() + 3, 1);
        const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(day, lastDay));
        break;
      }
      case "semiannual": {
        const day = base.getDate();
        next.setMonth(next.getMonth() + 6, 1);
        const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(day, lastDay));
        break;
      }
      case "yearly": {
        const day = base.getDate();
        const month = base.getMonth();
        next.setFullYear(next.getFullYear() + 1, month, 1);
        const lastDay = new Date(next.getFullYear(), month + 1, 0).getDate();
        next.setDate(Math.min(day, lastDay));
        break;
      }
      default:
        return deadlineStr;
    }
    return toDateStr(next);
  }

  function isValidDateParts(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2199) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  // Convert DDMMYYYY, DD/MM/YYYY, or YYYY-MM-DD to YYYY-MM-DD
  function normalizeInputDate(raw) {
    if (!raw) return null;
    const s = String(raw).trim();
    const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      return isValidDateParts(y, m, d) ? s : null;
    }
    const compactMatch = s.match(/^(\d{2})(\d{2})(\d{4})$/);
    if (compactMatch) {
      const d = Number(compactMatch[1]);
      const m = Number(compactMatch[2]);
      const y = Number(compactMatch[3]);
      if (!isValidDateParts(y, m, d)) return null;
      return `${compactMatch[3]}-${compactMatch[2]}-${compactMatch[1]}`;
    }
    const vnMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (vnMatch) {
      const dd = vnMatch[1].padStart(2, "0");
      const mm = vnMatch[2].padStart(2, "0");
      const yyyy = vnMatch[3];
      if (!isValidDateParts(Number(yyyy), Number(mm), Number(dd))) return null;
      return `${yyyy}-${mm}-${dd}`;
    }
    return null;
  }

  function generateId() {
    return "rpt_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  // Storage & Sample Data
  function createSampleReports() {
    const today = getTodayStr();
    return [
      {
        id: generateId(),
        title: "Báo cáo doanh thu tuần",
        cycle: "weekly",
        deadline: addDays(today, -2),
        note: "Đối chiếu số liệu bán hàng với bộ phận kế toán",
        done: false,
        completedAt: null,
        createdAt: Date.now() - 400000,
      },
      {
        id: generateId(),
        title: "Báo cáo tiến độ dự án cuối tháng",
        cycle: "monthly",
        deadline: addDays(today, 1),
        note: "Tổng hợp từ file Google Sheet chung",
        done: false,
        completedAt: null,
        createdAt: Date.now() - 300000,
      },
      {
        id: generateId(),
        title: "Báo cáo tồn kho định kỳ",
        cycle: "weekly",
        deadline: addDays(today, 3),
        note: "",
        done: false,
        completedAt: null,
        createdAt: Date.now() - 250000,
      },
      {
        id: generateId(),
        title: "Báo cáo tài chính quý",
        cycle: "quarterly",
        deadline: addDays(today, 14),
        note: "Trình ban giám đốc duyệt trước hạn 2 ngày",
        done: false,
        completedAt: null,
        createdAt: Date.now() - 200000,
      },
      {
        id: generateId(),
        title: "Báo cáo công việc hàng ngày",
        cycle: "daily",
        deadline: today,
        note: "",
        done: true,
        completedAt: today,
        createdAt: Date.now() - 100000,
      },
    ];
  }

  function loadReports() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        reports = createSampleReports();
        saveReports();
      } else {
        const parsed = JSON.parse(raw);
        reports = Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      reports = [];
    }
  }

  function saveReports() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    } catch {
      showToast("Không thể lưu dữ liệu vào trình duyệt.", false);
    }
  }

  function snapshotForUndo() {
    return JSON.parse(JSON.stringify(reports));
  }

  // Status evaluation
  function getStatusInfo(item) {
    if (item.done) {
      const late =
        item.completedAt && item.deadline && item.completedAt > item.deadline;
      return {
        category: "done",
        badgeClass: "badge-done",
        label: late ? "Hoàn thành (trễ)" : "Hoàn thành",
        diff: 0,
      };
    }

    const diff = diffDaysFromToday(item.deadline);
    if (diff < 0) {
      return {
        category: "overdue",
        badgeClass: "badge-overdue",
        label: `Quá hạn ${Math.abs(diff)} ngày`,
        diff,
      };
    }
    if (diff === 0) {
      return {
        category: "dueSoon",
        badgeClass: "badge-soon",
        label: "Hạn hôm nay",
        diff,
      };
    }
    if (diff <= SOON_THRESHOLD_DAYS) {
      return {
        category: "dueSoon",
        badgeClass: "badge-soon",
        label: `Còn ${diff} ngày`,
        diff,
      };
    }
    return {
      category: "ontrack",
      badgeClass: "badge-ontrack",
      label: `Còn ${diff} ngày`,
      diff,
    };
  }

  // Rendering
  function updateHeaderDate() {
    const now = new Date();
    const formatted = now.toLocaleDateString("vi-VN", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    el.todayLabel.textContent = `Hôm nay: ${formatted}`;
  }

  function updateSummary() {
    const total = reports.length;
    let done = 0;
    let pending = 0;
    let overdue = 0;
    let dueSoon = 0;

    for (const item of reports) {
      const info = getStatusInfo(item);
      if (item.done) {
        done++;
      } else {
        pending++;
        if (info.category === "overdue") overdue++;
        if (info.category === "dueSoon") dueSoon++;
      }
    }

    const percent = total === 0 ? 0 : Math.round((done / total) * 100);

    el.statTotal.textContent = total;
    el.statPending.textContent = pending;
    el.statDone.textContent = done;
    el.statOverdue.textContent = overdue;
    el.statDueSoon.textContent = dueSoon;
    el.progressPercent.textContent = `${percent}%`;
    el.progressFill.style.width = `${percent}%`;
    el.progressBarTrack.setAttribute("aria-valuenow", String(percent));

    el.statPills.forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.quickFilter === statusFilter);
    });
  }

  function getFilteredAndSorted() {
    const q = searchQuery.trim().toLowerCase();

    const filtered = reports.filter((item) => {
      if (cycleFilter !== "all" && item.cycle !== cycleFilter) return false;

      if (statusFilter === "pending" && item.done) return false;
      if (statusFilter === "done" && !item.done) return false;
      if (statusFilter === "overdue") {
        if (item.done || getStatusInfo(item).category !== "overdue") return false;
      }
      if (statusFilter === "dueSoon") {
        if (item.done || getStatusInfo(item).category !== "dueSoon") return false;
      }

      if (q) {
        const hay = `${item.title} ${item.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case "deadlineAsc":
          if (a.deadline !== b.deadline) return a.deadline.localeCompare(b.deadline);
          return Number(a.done) - Number(b.done);
        case "deadlineDesc":
          return b.deadline.localeCompare(a.deadline);
        case "pendingFirst":
          if (a.done !== b.done) return Number(a.done) - Number(b.done);
          return a.deadline.localeCompare(b.deadline);
        case "titleAsc":
          return a.title.localeCompare(b.title, "vi");
        case "newest":
          return (b.createdAt || 0) - (a.createdAt || 0);
        default:
          return 0;
      }
    });

    return filtered;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function render() {
    updateSummary();
    const list = getFilteredAndSorted();

    if (list.length === 0) {
      el.tableBody.innerHTML = "";
      el.emptyState.hidden = false;

      const hasFilters =
        statusFilter !== "all" || cycleFilter !== "all" || searchQuery.trim() !== "";
      if (reports.length === 0) {
        el.emptyTitle.textContent = "Chưa có báo cáo nào";
        el.emptySubtitle.textContent =
          "Hãy thêm báo cáo đầu tiên ở ô phía trên hoặc nhập từ file CSV.";
        el.resetFiltersBtn.hidden = true;
      } else if (hasFilters) {
        el.emptyTitle.textContent = "Không tìm thấy báo cáo phù hợp";
        el.emptySubtitle.textContent = "Thử đổi từ khóa tìm kiếm hoặc bỏ bớt bộ lọc.";
        el.resetFiltersBtn.hidden = false;
      }
    } else {
      el.emptyState.hidden = true;
      el.tableBody.innerHTML = list
        .map((item) => {
          const info = getStatusInfo(item);
          const rowClass = item.done
            ? "row-done"
            : info.category === "overdue"
              ? "row-overdue"
              : "";
          const cycleLabel = CYCLE_LABELS[item.cycle] || CYCLE_LABELS.once;
          const canRenew = item.cycle && item.cycle !== "once";

          return `
            <tr class="${rowClass}" data-id="${escapeHtml(item.id)}">
              <td class="col-check">
                <button
                  type="button"
                  class="check-btn ${item.done ? "checked" : ""}"
                  data-action="toggle"
                  title="${item.done ? "Đánh dấu chưa hoàn thành" : "Đánh dấu hoàn thành"}"
                  aria-label="${item.done ? "Đánh dấu chưa hoàn thành" : "Đánh dấu hoàn thành"}"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </button>
              </td>
              <td class="col-name">
                <div class="report-title">${escapeHtml(item.title)}</div>
                ${item.note ? `<div class="report-note">${escapeHtml(item.note)}</div>` : ""}
                ${
                  item.done && item.completedAt
                    ? `<div class="completed-meta">Xong ngày ${formatDateVN(item.completedAt)}</div>`
                    : ""
                }
              </td>
              <td class="col-cycle">
                <span class="badge badge-cycle">${escapeHtml(cycleLabel)}</span>
              </td>
              <td class="col-deadline">
                <span class="deadline-date">${formatDateVN(item.deadline)}</span>
              </td>
              <td class="col-status">
                <span class="badge ${info.badgeClass}">${escapeHtml(info.label)}</span>
              </td>
              <td class="col-actions">
                <div class="row-actions">
                  ${
                    canRenew
                      ? `<button type="button" class="icon-btn renew" data-action="renew" title="Tạo kỳ tiếp theo (${escapeHtml(cycleLabel)})" aria-label="Tạo kỳ tiếp theo">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="23 4 23 10 17 10"></polyline>
                            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                          </svg>
                        </button>`
                      : ""
                  }
                  <button type="button" class="icon-btn" data-action="edit" title="Chỉnh sửa" aria-label="Chỉnh sửa">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                    </svg>
                  </button>
                  <button type="button" class="icon-btn danger" data-action="delete" title="Xóa" aria-label="Xóa">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                      <path d="M10 11v6"></path>
                      <path d="M14 11v6"></path>
                    </svg>
                  </button>
                </div>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    el.footerCount.textContent = `Hiển thị ${list.length} / ${reports.length} báo cáo`;
  }

  // Toast
  function showToast(message, canUndo = false) {
    el.toastMessage.textContent = message;
    el.toastUndoBtn.hidden = !canUndo;
    el.toast.hidden = false;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
      undoState = null;
    }, canUndo ? 5000 : 2800);
  }

  // Actions
  function toggleReport(id) {
    const item = reports.find((r) => r.id === id);
    if (!item) return;

    item.done = !item.done;
    item.completedAt = item.done ? getTodayStr() : null;
    saveReports();
    render();
    cloudUpsertReports([item]);
    showToast(
      item.done
        ? `Đã hoàn thành "${item.title}"`
        : `Đã mở lại "${item.title}"`,
      false
    );
  }

  function renewReport(id) {
    const item = reports.find((r) => r.id === id);
    if (!item || item.cycle === "once") return;

    const nextDeadline = computeNextDeadline(item.deadline, item.cycle);
    const duplicate = {
      id: generateId(),
      title: item.title,
      cycle: item.cycle,
      deadline: nextDeadline,
      note: item.note || "",
      done: false,
      completedAt: null,
      createdAt: Date.now(),
    };

    reports.unshift(duplicate);
    saveReports();
    render();
    cloudUpsertReports([duplicate]);
    showToast(`Đã tạo kỳ tiếp theo hạn ${formatDateVN(nextDeadline)}`, false);
  }

  function deleteReport(id) {
    const item = reports.find((r) => r.id === id);
    if (!item) return;

    undoState = snapshotForUndo();
    reports = reports.filter((r) => r.id !== id);
    saveReports();
    render();
    cloudDeleteReport(id);
    showToast(`Đã xóa "${item.title}"`, true);
  }

  // Modal
  function openModal(item = null) {
    if (item) {
      el.modalTitle.textContent = "Chỉnh sửa báo cáo";
      el.reportId.value = item.id;
      el.reportTitle.value = item.title;
      el.reportCycle.value = item.cycle || "once";
      setDatePickerValue(
        el.reportDeadline,
        el.reportDeadlineDisplay,
        item.deadline || getTodayStr()
      );
      el.reportNote.value = item.note || "";
      el.reportDone.checked = Boolean(item.done);
    } else {
      el.modalTitle.textContent = "Thêm báo cáo mới";
      el.reportId.value = "";
      el.reportTitle.value = "";
      el.reportCycle.value = "monthly";
      setDatePickerValue(el.reportDeadline, el.reportDeadlineDisplay, getTodayStr());
      el.reportNote.value = "";
      el.reportDone.checked = false;
    }

    el.modal.hidden = false;
    setTimeout(() => el.reportTitle.focus(), 20);
  }

  function closeModal() {
    el.modal.hidden = true;
  }

  // CSV Helpers (UTF-8 BOM so Microsoft Excel opens Vietnamese properly)
  function csvCell(val) {
    const s = String(val ?? "");
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const headers = [
      "Tên báo cáo",
      "Chu kỳ",
      "Hạn nộp",
      "Trạng thái",
      "Cảnh báo",
      "Ngày hoàn thành",
      "Ghi chú",
    ];
    const rows = reports.map((item) => {
      const info = getStatusInfo(item);
      return [
        item.title,
        CYCLE_LABELS[item.cycle] || CYCLE_LABELS.once,
        formatDateVN(item.deadline),
        item.done ? "Hoàn thành" : "Chưa hoàn thành",
        info.label,
        item.completedAt ? formatDateVN(item.completedAt) : "",
        item.note || "",
      ];
    });

    const csv =
      "\uFEFF" +
      [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");

    downloadFile(csv, `bao-cao-${getTodayStr()}.csv`, "text/csv;charset=utf-8;");
    showToast("Đã xuất file CSV (mở được trực tiếp bằng Excel)", false);
  }

  function downloadTemplateCsv() {
    const headers = ["Tên báo cáo", "Chu kỳ", "Hạn nộp", "Trạng thái", "Ghi chú"];
    const samples = [
      ["Báo cáo doanh thu tháng", "Hàng tháng", formatDateVN(addDays(getTodayStr(), 5)), "Chưa hoàn thành", "Gửi phòng kế toán"],
      ["Báo cáo công việc tuần", "Hàng tuần", formatDateVN(getTodayStr()), "Hoàn thành", ""],
    ];
    const csv =
      "\uFEFF" +
      [headers, ...samples].map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadFile(csv, "mau-theo-doi-bao-cao.csv", "text/csv;charset=utf-8;");
    showToast("Đã tải file mẫu CSV", false);
  }

  function parseCsvText(text) {
    const clean = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  }

  function handleImportCsv(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsvText(String(reader.result || ""));
        if (rows.length < 2) {
          showToast("File CSV không có dữ liệu hợp lệ.", false);
          return;
        }

        const header = rows[0].map((h) => h.trim().toLowerCase());
        const idxTitle = header.findIndex((h) => h.includes("tên") || h.includes("title"));
        const idxCycle = header.findIndex((h) => h.includes("chu kỳ") || h.includes("cycle"));
        const idxDeadline = header.findIndex((h) => h.includes("hạn") || h.includes("deadline"));
        const idxStatus = header.findIndex((h) => h.includes("trạng thái") || h.includes("status"));
        const idxCompleted = header.findIndex((h) => h.includes("ngày hoàn thành") || h.includes("completed"));
        const idxNote = header.findIndex((h) => h.includes("ghi chú") || h.includes("note"));

        if (idxTitle === -1) {
          showToast("Không tìm thấy cột 'Tên báo cáo' trong file CSV.", false);
          return;
        }

        const imported = [];
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          const title = (r[idxTitle] || "").trim();
          if (!title) continue;

          const cycleRaw = idxCycle >= 0 ? (r[idxCycle] || "").trim().toLowerCase() : "";
          const cycle = CYCLE_FROM_LABEL[cycleRaw] || "once";

          const deadlineRaw = idxDeadline >= 0 ? r[idxDeadline] : "";
          const deadline = normalizeInputDate(deadlineRaw) || getTodayStr();

          const statusRaw = idxStatus >= 0 ? (r[idxStatus] || "").trim().toLowerCase() : "";
          const done =
            statusRaw === "hoàn thành" ||
            statusRaw === "done" ||
            statusRaw === "true" ||
            statusRaw === "1" ||
            statusRaw === "đã hoàn thành" ||
            statusRaw === "x";

          const completedRaw = idxCompleted >= 0 ? r[idxCompleted] : "";
          const completedAt = done
            ? normalizeInputDate(completedRaw) || getTodayStr()
            : null;

          const note = idxNote >= 0 ? (r[idxNote] || "").trim() : "";

          imported.push({
            id: generateId(),
            title,
            cycle,
            deadline,
            note,
            done,
            completedAt,
            createdAt: Date.now() + i,
          });
        }

        if (imported.length === 0) {
          showToast("Không có dòng báo cáo hợp lệ nào để nhập.", false);
          return;
        }

        undoState = snapshotForUndo();
        reports = [...imported, ...reports];
        saveReports();
        render();
        cloudUpsertReports(imported);
        showToast(`Đã nhập ${imported.length} báo cáo từ file CSV`, true);
      } catch {
        showToast("Lỗi khi đọc file CSV.", false);
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function exportJson() {
    const json = JSON.stringify(reports, null, 2);
    downloadFile(json, `sao-luu-bao-cao-${getTodayStr()}.json`, "application/json");
    showToast("Đã xuất file sao lưu JSON", false);
  }

  function handleImportJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        if (!Array.isArray(parsed)) {
          showToast("File JSON không đúng định dạng.", false);
          return;
        }
        undoState = snapshotForUndo();
        reports = parsed
          .filter((item) => item && typeof item.title === "string")
          .map((item) => ({
            id: item.id || generateId(),
            title: item.title.trim(),
            cycle: CYCLE_LABELS[item.cycle] ? item.cycle : "once",
            deadline: normalizeInputDate(item.deadline) || getTodayStr(),
            note: item.note ? String(item.note) : "",
            done: Boolean(item.done),
            completedAt: item.done ? normalizeInputDate(item.completedAt) || getTodayStr() : null,
            createdAt: item.createdAt || Date.now(),
          }));
        saveReports();
        render();
        cloudReplaceAllReports(reports);
        showToast(`Đã khôi phục ${reports.length} báo cáo từ JSON`, true);
      } catch {
        showToast("Lỗi khi đọc file JSON.", false);
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function loadTelegramConfig() {
    try {
      const raw = localStorage.getItem(TG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          tgConfig = {
            botToken: String(parsed.botToken || "").trim(),
            chatId: String(parsed.chatId || "").trim(),
            daysBefore: Number.isFinite(Number(parsed.daysBefore))
              ? Math.max(0, Math.min(60, Number(parsed.daysBefore)))
              : 3,
            includeOverdue: parsed.includeOverdue !== false,
            autoSend: Boolean(parsed.autoSend),
          };
        }
      }
    } catch {
      // ignore corrupted config
    }
    updateTelegramIndicator();
  }

  function saveTelegramConfig() {
    try {
      localStorage.setItem(TG_STORAGE_KEY, JSON.stringify(tgConfig));
    } catch {
      showToast("Không thể lưu cài đặt Telegram.", false);
    }
    updateTelegramIndicator();
  }

  function updateTelegramIndicator() {
    const configured = Boolean(tgConfig.botToken && tgConfig.chatId);
    el.tgStatusDot.hidden = !configured;
  }

  function readTelegramFormValues() {
    const rawDays = Number(el.tgDaysBefore.value);
    return {
      botToken: el.tgBotToken.value.trim(),
      chatId: el.tgChatId.value.trim(),
      daysBefore: Number.isFinite(rawDays)
        ? Math.max(0, Math.min(60, Math.round(rawDays)))
        : 3,
      includeOverdue: el.tgIncludeOverdue.checked,
      autoSend: el.tgAutoSend.checked,
    };
  }

  function showTgFeedback(message, type = "info") {
    el.tgFeedback.textContent = message;
    el.tgFeedback.className = `tg-feedback ${type}`;
    el.tgFeedback.hidden = false;
  }

  function openTelegramModal() {
    el.tgBotToken.value = tgConfig.botToken;
    el.tgChatId.value = tgConfig.chatId;
    el.tgDaysBefore.value = String(tgConfig.daysBefore);
    el.tgIncludeOverdue.checked = tgConfig.includeOverdue;
    el.tgAutoSend.checked = tgConfig.autoSend;
    el.tgBotToken.type = "password";
    el.toggleTokenBtn.textContent = "Hiện";
    el.tgFeedback.hidden = true;
    el.telegramModal.hidden = false;
    setTimeout(() => el.tgBotToken.focus(), 20);
  }

  function closeTelegramModal() {
    el.telegramModal.hidden = true;
  }

  function buildDueNotificationMessage(config) {
    const overdue = [];
    const dueSoon = [];

    for (const item of reports) {
      if (item.done) continue;
      const diff = diffDaysFromToday(item.deadline);
      if (diff < 0) {
        if (config.includeOverdue) overdue.push({ item, diff });
      } else if (diff <= config.daysBefore) {
        dueSoon.push({ item, diff });
      }
    }

    overdue.sort((a, b) => a.diff - b.diff);
    dueSoon.sort((a, b) => a.diff - b.diff);

    if (overdue.length === 0 && dueSoon.length === 0) {
      return { text: null, count: 0 };
    }

    const lines = [
      `🔔 <b>Nhắc lịch báo cáo (${formatDateVN(getTodayStr())})</b>`,
      "",
    ];

    if (overdue.length > 0) {
      lines.push(`🚨 <b>Quá hạn (${overdue.length}):</b>`);
      for (const { item, diff } of overdue) {
        const cycle = CYCLE_LABELS[item.cycle] || CYCLE_LABELS.once;
        lines.push(
          `• <b>${escapeHtml(item.title)}</b> — Hạn ${formatDateVN(item.deadline)} (Quá hạn ${Math.abs(diff)} ngày) [${escapeHtml(cycle)}]`
        );
      }
      lines.push("");
    }

    if (dueSoon.length > 0) {
      lines.push(`⏳ <b>Sắp đến hạn trong ${config.daysBefore} ngày (${dueSoon.length}):</b>`);
      for (const { item, diff } of dueSoon) {
        const cycle = CYCLE_LABELS[item.cycle] || CYCLE_LABELS.once;
        const when = diff === 0 ? "Hạn hôm nay" : `Còn ${diff} ngày`;
        lines.push(
          `• <b>${escapeHtml(item.title)}</b> — Hạn ${formatDateVN(item.deadline)} (${when}) [${escapeHtml(cycle)}]`
        );
      }
      lines.push("");
    }

    lines.push("— <i>Gửi từ phần mềm Theo dõi báo cáo</i>");
    return { text: lines.join("\n"), count: overdue.length + dueSoon.length };
  }

  async function sendTelegramRawMessage(botToken, chatId, htmlText) {
    const cleanToken = String(botToken || "").trim();
    const url = `https://api.telegram.org/bot${cleanToken}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      throw new Error(data.description || `Lỗi HTTP ${response.status}`);
    }
    return data;
  }

  async function maybeAutoSendTelegram() {
    if (!tgConfig.autoSend || !tgConfig.botToken || !tgConfig.chatId) return;
    const today = getTodayStr();
    try {
      if (localStorage.getItem(TG_LAST_SENT_KEY) === today) return;
    } catch {
      return;
    }

    const { text, count } = buildDueNotificationMessage(tgConfig);
    if (!text) return;

    try {
      await sendTelegramRawMessage(tgConfig.botToken, tgConfig.chatId, text);
      localStorage.setItem(TG_LAST_SENT_KEY, today);
      showToast(`Đã tự động gửi ${count} báo cáo nhắc hạn qua Telegram`, false);
    } catch {
      showToast("Không thể tự động gửi thông báo Telegram. Vui lòng kiểm tra cài đặt.", false);
    }
  }

  // Cloud Sync (Supabase REST API)
  function isSyncConfigured(cfg = syncConfig) {
    return Boolean(cfg && cfg.url && cfg.anonKey);
  }

  function setSyncDot(state) {
    if (!isSyncConfigured()) {
      el.syncStatusDot.hidden = true;
      return;
    }
    el.syncStatusDot.hidden = false;
    el.syncStatusDot.className = "sync-status-dot";
    if (state === "syncing") el.syncStatusDot.classList.add("syncing");
    if (state === "error") el.syncStatusDot.classList.add("error");
  }

  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          syncConfig = {
            url: String(parsed.url || "").trim().replace(/\/+$/, ""),
            anonKey: String(parsed.anonKey || "").trim(),
          };
        }
      }
    } catch {
      // ignore corrupted config
    }
    setSyncDot("ok");
  }

  function saveSyncConfig() {
    try {
      localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(syncConfig));
    } catch {
      showToast("Không thể lưu cài đặt đồng bộ.", false);
    }
    setSyncDot("ok");
  }

  function toDbRow(item) {
    return {
      id: item.id,
      title: item.title,
      cycle: CYCLE_LABELS[item.cycle] ? item.cycle : "once",
      deadline: item.deadline || getTodayStr(),
      note: item.note || "",
      done: Boolean(item.done),
      completed_at: item.done ? item.completedAt || getTodayStr() : null,
      created_at: Number(item.createdAt) || Date.now(),
    };
  }

  function fromDbRow(row) {
    return {
      id: String(row.id),
      title: String(row.title || ""),
      cycle: CYCLE_LABELS[row.cycle] ? row.cycle : "once",
      deadline: normalizeInputDate(row.deadline) || getTodayStr(),
      note: row.note ? String(row.note) : "",
      done: Boolean(row.done),
      completedAt: row.completed_at ? normalizeInputDate(row.completed_at) : null,
      createdAt: Number(row.created_at) || Date.now(),
    };
  }

  async function supabaseRequest(path, options = {}, cfg = syncConfig) {
    const cleanUrl = String(cfg.url || "").trim().replace(/\/+$/, "");
    const cleanKey = String(cfg.anonKey || "").trim();
    if (!cleanUrl || !cleanKey) {
      throw new Error("Thiếu Supabase Project URL hoặc Anon Key.");
    }

    const res = await fetch(`${cleanUrl}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers: {
        apikey: cleanKey,
        Authorization: `Bearer ${cleanKey}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Supabase (${res.status}): ${errText || "Lỗi kết nối"}`);
    }

    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function pullFromCloud({ silent = true } = {}) {
    if (!isSyncConfigured() || isSyncing) return false;
    isSyncing = true;
    setSyncDot("syncing");
    try {
      const rows = await supabaseRequest(
        "reports?select=id,title,cycle,deadline,note,done,completed_at,created_at&order=deadline.asc"
      );
      if (Array.isArray(rows)) {
        reports = rows.map(fromDbRow);
        saveReports();
        render();
      }
      setSyncDot("ok");
      if (!silent) showToast(`Đã đồng bộ ${reports.length} báo cáo từ Cloud`, false);
      return true;
    } catch (err) {
      setSyncDot("error");
      if (!silent) showToast(`Lỗi tải từ Cloud: ${err.message}`, false);
      return false;
    } finally {
      isSyncing = false;
    }
  }

  async function cloudUpsertReports(items) {
    if (!isSyncConfigured() || !items || items.length === 0) return;
    setSyncDot("syncing");
    try {
      await supabaseRequest("reports?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: items.map(toDbRow),
      });
      setSyncDot("ok");
    } catch {
      setSyncDot("error");
      showToast("Không thể đồng bộ thay đổi lên Cloud (đã lưu tạm trên máy).", false);
    }
  }

  async function cloudDeleteReport(id) {
    if (!isSyncConfigured() || !id) return;
    setSyncDot("syncing");
    try {
      await supabaseRequest(`reports?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setSyncDot("ok");
    } catch {
      setSyncDot("error");
      showToast("Không thể xóa trên Cloud (đã xóa tạm trên máy).", false);
    }
  }

  async function cloudReplaceAllReports(allItems) {
    if (!isSyncConfigured()) return;
    setSyncDot("syncing");
    try {
      await supabaseRequest("reports?id=neq.__none__", {
        method: "DELETE",
      });
      if (allItems.length > 0) {
        await supabaseRequest("reports?on_conflict=id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: allItems.map(toDbRow),
        });
      }
      setSyncDot("ok");
    } catch {
      setSyncDot("error");
      showToast("Không thể cập nhật toàn bộ dữ liệu lên Cloud.", false);
    }
  }

  function showSyncFeedback(message, type = "info") {
    el.syncFeedback.textContent = message;
    el.syncFeedback.className = `tg-feedback ${type}`;
    el.syncFeedback.hidden = false;
  }

  function readSyncFormValues() {
    return {
      url: el.syncUrl.value.trim().replace(/\/+$/, ""),
      anonKey: el.syncAnonKey.value.trim(),
    };
  }

  function openSyncModal() {
    el.syncUrl.value = syncConfig.url;
    el.syncAnonKey.value = syncConfig.anonKey;
    el.syncAnonKey.type = "password";
    el.toggleSyncKeyBtn.textContent = "Hiện";
    el.syncFeedback.hidden = true;
    el.syncDisconnectBtn.hidden = !isSyncConfigured();
    el.syncModal.hidden = false;
    setTimeout(() => el.syncUrl.focus(), 20);
  }

  function closeSyncModal() {
    el.syncModal.hidden = true;
  }

  // Event Binding
  function bindEvents() {
    // Dropdown menu
    el.dataMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = el.dataMenu.classList.toggle("open");
      el.dataMenuBtn.setAttribute("aria-expanded", String(isOpen));
    });

    document.addEventListener("click", () => {
      el.dataMenu.classList.remove("open");
      el.dataMenuBtn.setAttribute("aria-expanded", "false");
    });

    el.exportCsvBtn.addEventListener("click", exportCsv);
    el.downloadTemplateBtn.addEventListener("click", downloadTemplateCsv);
    el.exportJsonBtn.addEventListener("click", exportJson);

    el.importCsvBtn.addEventListener("click", () => {
      el.csvFileInput.value = "";
      el.csvFileInput.click();
    });
    el.csvFileInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) handleImportCsv(file);
    });

    el.importJsonBtn.addEventListener("click", () => {
      el.jsonFileInput.value = "";
      el.jsonFileInput.click();
    });
    el.jsonFileInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) handleImportJson(file);
    });

    el.clearAllBtn.addEventListener("click", () => {
      if (reports.length === 0) return;
      if (!confirm("Bạn có chắc muốn xóa toàn bộ danh sách báo cáo?")) return;
      undoState = snapshotForUndo();
      reports = [];
      saveReports();
      render();
      cloudReplaceAllReports([]);
      showToast("Đã xóa toàn bộ dữ liệu", true);
    });

    // Date picker dd/mm/yyyy display sync
    [
      [el.quickDeadline, el.quickDeadlineDisplay],
      [el.reportDeadline, el.reportDeadlineDisplay],
    ].forEach(([inputEl, displayEl]) => {
      inputEl.addEventListener("change", () => syncDateDisplay(inputEl, displayEl));
      inputEl.addEventListener("input", () => syncDateDisplay(inputEl, displayEl));
      inputEl.parentElement.addEventListener("click", () => {
        if (typeof inputEl.showPicker === "function") {
          try {
            inputEl.showPicker();
          } catch {
            // fallback to native click handling
          }
        }
      });
    });

    // Quick add
    el.quickAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = el.quickTitle.value.trim();
      const deadline = el.quickDeadline.value || getTodayStr();
      if (!title) return;

      const newReport = {
        id: generateId(),
        title,
        cycle: el.quickCycle.value,
        deadline,
        note: "",
        done: false,
        completedAt: null,
        createdAt: Date.now(),
      };
      reports.unshift(newReport);

      saveReports();
      render();
      cloudUpsertReports([newReport]);
      el.quickTitle.value = "";
      el.quickTitle.focus();
      showToast(`Đã thêm "${title}"`, false);
    });

    // Summary quick filters
    el.statPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        statusFilter = pill.dataset.quickFilter || "all";
        render();
      });
    });

    // Search & filter controls
    el.searchInput.addEventListener("input", () => {
      searchQuery = el.searchInput.value;
      render();
    });

    el.cycleFilter.addEventListener("change", () => {
      cycleFilter = el.cycleFilter.value;
      render();
    });

    el.sortSelect.addEventListener("change", () => {
      sortBy = el.sortSelect.value;
      render();
    });

    el.resetFiltersBtn.addEventListener("click", () => {
      statusFilter = "all";
      cycleFilter = "all";
      searchQuery = "";
      el.searchInput.value = "";
      el.cycleFilter.value = "all";
      render();
    });

    // Table delegated actions
    el.tableBody.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const row = btn.closest("tr[data-id]");
      if (!row) return;
      const id = row.dataset.id;
      const action = btn.dataset.action;

      if (action === "toggle") toggleReport(id);
      if (action === "edit") {
        const item = reports.find((r) => r.id === id);
        if (item) openModal(item);
      }
      if (action === "delete") deleteReport(id);
      if (action === "renew") renewReport(id);
    });

    // Modal events
    el.openAddModalBtn.addEventListener("click", () => openModal(null));
    el.closeModalBtn.addEventListener("click", closeModal);
    el.cancelModalBtn.addEventListener("click", closeModal);
    el.modal.addEventListener("click", (e) => {
      if (e.target === el.modal) closeModal();
    });

    el.reportForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = el.reportId.value;
      const title = el.reportTitle.value.trim();
      const cycle = el.reportCycle.value;
      const deadline = el.reportDeadline.value || getTodayStr();
      const note = el.reportNote.value.trim();
      const done = el.reportDone.checked;

      if (!title) return;

      let savedItem = null;
      if (id) {
        const item = reports.find((r) => r.id === id);
        if (item) {
          item.title = title;
          item.cycle = cycle;
          item.deadline = deadline;
          item.note = note;
          if (item.done !== done) {
            item.done = done;
            item.completedAt = done ? getTodayStr() : null;
          }
          savedItem = item;
          showToast("Đã cập nhật báo cáo", false);
        }
      } else {
        savedItem = {
          id: generateId(),
          title,
          cycle,
          deadline,
          note,
          done,
          completedAt: done ? getTodayStr() : null,
          createdAt: Date.now(),
        };
        reports.unshift(savedItem);
        showToast(`Đã thêm "${title}"`, false);
      }

      saveReports();
      closeModal();
      render();
      if (savedItem) cloudUpsertReports([savedItem]);
    });

    // Undo toast
    el.toastUndoBtn.addEventListener("click", () => {
      if (!undoState) return;
      reports = undoState;
      undoState = null;
      saveReports();
      render();
      cloudReplaceAllReports(reports);
      el.toast.hidden = true;
    });

    // Telegram modal events
    el.openTelegramBtn.addEventListener("click", openTelegramModal);
    el.closeTgModalBtn.addEventListener("click", closeTelegramModal);
    el.telegramModal.addEventListener("click", (e) => {
      if (e.target === el.telegramModal) closeTelegramModal();
    });

    el.toggleTokenBtn.addEventListener("click", () => {
      const showing = el.tgBotToken.type === "text";
      el.tgBotToken.type = showing ? "password" : "text";
      el.toggleTokenBtn.textContent = showing ? "Hiện" : "Ẩn";
    });

    el.telegramForm.addEventListener("submit", (e) => {
      e.preventDefault();
      tgConfig = readTelegramFormValues();
      saveTelegramConfig();
      showTgFeedback("Đã lưu cài đặt Telegram.", "success");
    });

    el.tgTestBtn.addEventListener("click", async () => {
      const cfg = readTelegramFormValues();
      if (!cfg.botToken || !cfg.chatId) {
        showTgFeedback("Vui lòng nhập đầy đủ Bot Token và Chat ID.", "error");
        return;
      }
      el.tgTestBtn.disabled = true;
      showTgFeedback("Đang gửi tin nhắn thử...", "info");
      try {
        await sendTelegramRawMessage(
          cfg.botToken,
          cfg.chatId,
          `✅ <b>Kết nối thành công!</b>\nPhần mềm <i>Theo dõi báo cáo</i> đã sẵn sàng gửi nhắc hạn vào kênh này.`
        );
        showTgFeedback("Đã gửi tin nhắn thử thành công! Hãy kiểm tra Telegram của bạn.", "success");
      } catch (err) {
        showTgFeedback(`Gửi thất bại: ${err.message}`, "error");
      } finally {
        el.tgTestBtn.disabled = false;
      }
    });

    el.tgSendNowBtn.addEventListener("click", async () => {
      const cfg = readTelegramFormValues();
      if (!cfg.botToken || !cfg.chatId) {
        showTgFeedback("Vui lòng nhập đầy đủ Bot Token và Chat ID.", "error");
        return;
      }
      const { text, count } = buildDueNotificationMessage(cfg);
      if (!text) {
        showTgFeedback(
          `Không có báo cáo nào sắp đến hạn trong ${cfg.daysBefore} ngày tới${cfg.includeOverdue ? " hoặc quá hạn" : ""}.`,
          "info"
        );
        return;
      }
      el.tgSendNowBtn.disabled = true;
      showTgFeedback(`Đang gửi danh sách ${count} báo cáo...`, "info");
      try {
        await sendTelegramRawMessage(cfg.botToken, cfg.chatId, text);
        try {
          localStorage.setItem(TG_LAST_SENT_KEY, getTodayStr());
        } catch {
          // ignore
        }
        showTgFeedback(`Đã gửi thông báo ${count} báo cáo về Telegram thành công!`, "success");
      } catch (err) {
        showTgFeedback(`Gửi thất bại: ${err.message}`, "error");
      } finally {
        el.tgSendNowBtn.disabled = false;
      }
    });

    // Sync (Supabase) modal events
    el.openSyncBtn.addEventListener("click", openSyncModal);
    el.closeSyncModalBtn.addEventListener("click", closeSyncModal);
    el.syncModal.addEventListener("click", (e) => {
      if (e.target === el.syncModal) closeSyncModal();
    });

    el.toggleSyncKeyBtn.addEventListener("click", () => {
      const showing = el.syncAnonKey.type === "text";
      el.syncAnonKey.type = showing ? "password" : "text";
      el.toggleSyncKeyBtn.textContent = showing ? "Hiện" : "Ẩn";
    });

    el.syncTestBtn.addEventListener("click", async () => {
      const cfg = readSyncFormValues();
      if (!isSyncConfigured(cfg)) {
        showSyncFeedback("Vui lòng nhập đầy đủ Project URL và Anon Public Key.", "error");
        return;
      }
      el.syncTestBtn.disabled = true;
      showSyncFeedback("Đang kiểm tra kết nối Supabase...", "info");
      try {
        await supabaseRequest("reports?select=id&limit=1", {}, cfg);
        showSyncFeedback("Kết nối thành công! Bảng reports đã sẵn sàng.", "success");
      } catch (err) {
        showSyncFeedback(`Kết nối thất bại: ${err.message}`, "error");
      } finally {
        el.syncTestBtn.disabled = false;
      }
    });

    el.syncPullBtn.addEventListener("click", async () => {
      const cfg = readSyncFormValues();
      if (!isSyncConfigured(cfg)) {
        showSyncFeedback("Vui lòng nhập đầy đủ Project URL và Anon Public Key.", "error");
        return;
      }
      el.syncPullBtn.disabled = true;
      showSyncFeedback("Đang tải dữ liệu từ Cloud...", "info");
      try {
        const rows = await supabaseRequest(
          "reports?select=id,title,cycle,deadline,note,done,completed_at,created_at&order=deadline.asc",
          {},
          cfg
        );
        syncConfig = cfg;
        saveSyncConfig();
        reports = Array.isArray(rows) ? rows.map(fromDbRow) : [];
        saveReports();
        render();
        el.syncDisconnectBtn.hidden = false;
        showSyncFeedback(`Đã tải ${reports.length} báo cáo từ Cloud.`, "success");
      } catch (err) {
        showSyncFeedback(`Tải thất bại: ${err.message}`, "error");
      } finally {
        el.syncPullBtn.disabled = false;
      }
    });

    el.syncPushBtn.addEventListener("click", async () => {
      const cfg = readSyncFormValues();
      if (!isSyncConfigured(cfg)) {
        showSyncFeedback("Vui lòng nhập đầy đủ Project URL và Anon Public Key.", "error");
        return;
      }
      el.syncPushBtn.disabled = true;
      showSyncFeedback("Đang đẩy dữ liệu hiện có lên Cloud...", "info");
      try {
        if (reports.length > 0) {
          await supabaseRequest(
            "reports?on_conflict=id",
            {
              method: "POST",
              headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
              body: reports.map(toDbRow),
            },
            cfg
          );
        }
        syncConfig = cfg;
        saveSyncConfig();
        el.syncDisconnectBtn.hidden = false;
        showSyncFeedback(`Đã đẩy ${reports.length} báo cáo lên Cloud thành công!`, "success");
      } catch (err) {
        showSyncFeedback(`Đẩy dữ liệu thất bại: ${err.message}`, "error");
      } finally {
        el.syncPushBtn.disabled = false;
      }
    });

    el.syncDisconnectBtn.addEventListener("click", () => {
      syncConfig = { url: "", anonKey: "" };
      try {
        localStorage.removeItem(SYNC_STORAGE_KEY);
      } catch {
        // ignore
      }
      setSyncDot("ok");
      el.syncUrl.value = "";
      el.syncAnonKey.value = "";
      el.syncDisconnectBtn.hidden = true;
      showSyncFeedback("Đã ngắt kết nối Cloud. App đang dùng dữ liệu cục bộ trên máy.", "info");
    });

    el.syncForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const cfg = readSyncFormValues();
      if (!isSyncConfigured(cfg)) {
        showSyncFeedback("Vui lòng nhập đầy đủ Project URL và Anon Public Key.", "error");
        return;
      }
      syncConfig = cfg;
      saveSyncConfig();
      el.syncDisconnectBtn.hidden = false;
      showSyncFeedback("Đã lưu cài đặt. Đang đồng bộ dữ liệu...", "info");
      const ok = await pullFromCloud({ silent: true });
      if (ok) {
        showSyncFeedback(`Đã bật đồng bộ! Hiện có ${reports.length} báo cáo từ Cloud.`, "success");
      } else {
        showSyncFeedback("Đã lưu nhưng chưa tải được từ Cloud. Kiểm tra URL/Key và bảng reports.", "error");
      }
    });

    // Refresh silently when returning to tab (keeps PC <-> phone fresh)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && isSyncConfigured()) {
        pullFromCloud({ silent: true });
      }
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!el.modal.hidden) closeModal();
        if (!el.telegramModal.hidden) closeTelegramModal();
        if (!el.syncModal.hidden) closeSyncModal();
        return;
      }
      if (
        e.key === "/" &&
        document.activeElement.tagName !== "INPUT" &&
        document.activeElement.tagName !== "TEXTAREA" &&
        el.modal.hidden &&
        el.telegramModal.hidden &&
        el.syncModal.hidden
      ) {
        e.preventDefault();
        el.searchInput.focus();
      }
    });
  }

  // Init
  async function init() {
    updateHeaderDate();
    setDatePickerValue(el.quickDeadline, el.quickDeadlineDisplay, getTodayStr());
    loadReports();
    loadSyncConfig();
    loadTelegramConfig();
    bindEvents();
    render();
    if (isSyncConfigured()) {
      await pullFromCloud({ silent: true });
    }
    maybeAutoSendTelegram();
  }

  init();
})();
