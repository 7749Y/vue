<script setup>
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { clearSession, getToken } from "@/utils/auth";

const API_BASE = "http://localhost:8080";

const router = useRouter();

const items = ref([]);
const filter = ref("all");
const loading = ref(false);
const error = ref("");
const notice = ref("");

const form = ref({
  id: null,
  title: "",
  description: "",
  dueDate: "",
});
const submitting = ref(false);

const filters = [
  { key: "all", label: "全部" },
  { key: "active", label: "未完成" },
  { key: "completed", label: "已完成" },
];

const isEditing = computed(() => form.value.id !== null);

const counts = computed(() => ({
  all: items.value.length,
  active: items.value.filter((item) => !item.completed).length,
  completed: items.value.filter((item) => item.completed).length,
}));

const visibleItems = computed(() => {
  if (filter.value === "active") {
    return items.value.filter((item) => !item.completed);
  }
  if (filter.value === "completed") {
    return items.value.filter((item) => item.completed);
  }
  return items.value;
});

const emptyText = computed(() => {
  if (loading.value) return "正在加载…";
  if (filter.value === "active") return "没有未完成的待办，休息一下吧";
  if (filter.value === "completed") return "还没有已完成的待办";
  return "还没有待办，先添加一条吧";
});

/** 统一请求：带 token、解析 JSON、401 时回登录页 */
async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      token: getToken(),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    cache: "no-store",
  });

  if (response.status === 401) {
    clearSession();
    router.replace("/login");
    throw new Error("登录已过期，请重新登录");
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // 非 JSON 响应按失败处理
  }

  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `请求失败（HTTP ${response.status}）`);
  }
  return payload;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const payload = await api("/todo/list?status=all");
    items.value = Array.isArray(payload.data) ? payload.data : [];
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

function resetForm() {
  form.value = { id: null, title: "", description: "", dueDate: "" };
}

function startEdit(item) {
  form.value = {
    id: item.id,
    title: item.title,
    description: item.description || "",
    dueDate: item.dueDate || "",
  };
  notice.value = `正在编辑：${item.title}`;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function submit() {
  const title = form.value.title.trim();
  if (!title) {
    error.value = "标题不能为空";
    return;
  }
  if (submitting.value) return;

  submitting.value = true;
  error.value = "";
  notice.value = "";

  const body = JSON.stringify({
    title,
    description: form.value.description,
    dueDate: form.value.dueDate || "",
  });

  try {
    if (isEditing.value) {
      await api(`/todo/${form.value.id}`, { method: "PUT", body });
      notice.value = "修改已保存";
    } else {
      await api("/todo", { method: "POST", body });
      notice.value = "待办已添加";
    }
    resetForm();
    await load();
  } catch (e) {
    error.value = e.message;
  } finally {
    submitting.value = false;
  }
}

async function toggle(item) {
  error.value = "";
  try {
    await api(`/todo/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({ completed: !item.completed }),
    });
    item.completed = !item.completed;
  } catch (e) {
    error.value = e.message;
  }
}

async function remove(item) {
  if (!window.confirm(`确定删除「${item.title}」吗？`)) return;
  error.value = "";
  try {
    await api(`/todo/${item.id}`, { method: "DELETE" });
    items.value = items.value.filter((todo) => todo.id !== item.id);
    if (form.value.id === item.id) resetForm();
    notice.value = "已删除";
  } catch (e) {
    error.value = e.message;
  }
}

function formatDue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isOverdue(item) {
  if (!item.dueDate || item.completed) return false;
  const date = new Date(item.dueDate);
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now();
}

onMounted(() => {
  if (!getToken()) {
    router.replace("/login");
    return;
  }
  load();
});
</script>

<template>
  <div class="page">
    <header class="topbar">
      <div class="brand">
        <span class="brand-logo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M9 6h11M9 12h11M9 18h11" stroke-linecap="round" />
            <path d="m4 6 1.5 1.5L8 5" stroke-linecap="round" stroke-linejoin="round" />
            <path d="m4 12 1.5 1.5L8 11" stroke-linecap="round" stroke-linejoin="round" />
            <path d="m4 18 1.5 1.5L8 17" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <div class="brand-text">
          <h1>待办与日程</h1>
          <p>记录今天要做的事，按截止时间提醒自己</p>
        </div>
      </div>
      <RouterLink class="back-link" to="/">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M19 12H5m6-6-6 6 6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        返回对话
      </RouterLink>
    </header>

    <main class="content">
      <section class="form-card">
        <div class="form-head">
          <h2>{{ isEditing ? "编辑待办" : "新增待办" }}</h2>
          <button v-if="isEditing" class="text-btn" type="button" @click="resetForm">
            取消编辑
          </button>
        </div>

        <form @submit.prevent="submit">
          <label class="field">
            <span>标题</span>
            <input
              v-model="form.title"
              type="text"
              maxlength="200"
              placeholder="例如：提交实训报告"
              required
            />
          </label>

          <label class="field">
            <span>描述（可选）</span>
            <textarea
              v-model="form.description"
              rows="2"
              maxlength="2000"
              placeholder="补充说明、地点或注意事项"
            ></textarea>
          </label>

          <div class="form-row">
            <label class="field">
              <span>截止时间（可选）</span>
              <input v-model="form.dueDate" type="datetime-local" />
            </label>

            <button class="primary-btn" type="submit" :disabled="submitting">
              {{ submitting ? "保存中…" : isEditing ? "保存修改" : "添加待办" }}
            </button>
          </div>
        </form>

        <p v-if="error" class="alert error">{{ error }}</p>
        <p v-else-if="notice" class="alert notice">{{ notice }}</p>
      </section>

      <section class="list-card">
        <div class="toolbar">
          <div class="tabs">
            <button
              v-for="item in filters"
              :key="item.key"
              class="tab"
              :class="{ active: filter === item.key }"
              type="button"
              @click="filter = item.key"
            >
              {{ item.label }}
              <span class="count">{{ counts[item.key] }}</span>
            </button>
          </div>
          <button class="text-btn" type="button" :disabled="loading" @click="load">
            刷新
          </button>
        </div>

        <ul v-if="visibleItems.length" class="todo-list">
          <li
            v-for="item in visibleItems"
            :key="item.id"
            class="todo-item"
            :class="{ done: item.completed }"
          >
            <button
              class="check"
              :class="{ checked: item.completed }"
              type="button"
              :aria-label="item.completed ? '标记未完成' : '标记完成'"
              @click="toggle(item)"
            >
              <svg v-if="item.completed" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                <path d="m5 12 5 5L20 7" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>

            <div class="todo-body">
              <div class="todo-title-row">
                <span class="todo-title">{{ item.title }}</span>
                <span
                  v-if="item.dueDate"
                  class="due"
                  :class="{ overdue: isOverdue(item) }"
                >
                  {{ isOverdue(item) ? "已逾期 " : "截止 " }}{{ formatDue(item.dueDate) }}
                </span>
              </div>
              <p v-if="item.description" class="todo-desc">{{ item.description }}</p>
            </div>

            <div class="todo-actions">
              <button class="icon-btn" type="button" title="编辑" @click="startEdit(item)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" stroke-linejoin="round" />
                  <path d="m13.5 6.5 4 4" stroke-linecap="round" />
                </svg>
              </button>
              <button class="icon-btn danger" type="button" title="删除" @click="remove(item)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
          </li>
        </ul>

        <p v-else class="empty">{{ emptyText }}</p>
      </section>
    </main>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  color: #1f2329;
  background: #f7f8fb;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Microsoft YaHei", sans-serif;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  max-width: 880px;
  margin: 0 auto;
  padding: 28px 24px 12px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.brand-logo {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 14px;
  color: #ffffff;
  background: linear-gradient(135deg, #5b7cff, #3d5afe);
  box-shadow: 0 8px 20px rgba(61, 90, 254, 0.25);
}

.brand-logo svg {
  width: 24px;
  height: 24px;
}

.brand-text h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.brand-text p {
  margin: 3px 0 0;
  color: #8b909a;
  font-size: 13px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid #e2e6ef;
  border-radius: 10px;
  color: #55606e;
  background: #ffffff;
  font-size: 13.5px;
  text-decoration: none;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;
}

.back-link:hover {
  border-color: #c9d4ff;
  color: #3d5afe;
}

.back-link svg {
  width: 15px;
  height: 15px;
}

.content {
  max-width: 880px;
  margin: 0 auto;
  padding: 8px 24px 48px;
}

.form-card,
.list-card {
  padding: 20px 22px;
  border: 1px solid #e8ebf0;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 6px 22px rgba(31, 35, 41, 0.05);
}

.list-card {
  margin-top: 16px;
}

.form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.form-head h2 {
  margin: 0;
  font-size: 15.5px;
  font-weight: 600;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.field > span {
  color: #6b7280;
  font-size: 12.5px;
}

.field input,
.field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #dfe3ea;
  border-radius: 10px;
  outline: 0;
  color: inherit;
  background: #ffffff;
  font: inherit;
  font-size: 14px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.field textarea {
  resize: vertical;
  min-height: 60px;
  line-height: 1.6;
}

.field input:focus,
.field textarea:focus {
  border-color: #b9c8ff;
  box-shadow: 0 0 0 3px rgba(77, 107, 254, 0.12);
}

.form-row {
  display: flex;
  align-items: flex-end;
  gap: 14px;
}

.form-row .field {
  flex: 1;
  margin-bottom: 0;
}

.primary-btn {
  height: 42px;
  padding: 0 22px;
  border: 0;
  border-radius: 10px;
  color: #ffffff;
  background: #4d6bfe;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease;
}

.primary-btn:hover:not(:disabled) {
  background: #3d5afe;
}

.primary-btn:disabled {
  background: #cbd3e6;
  cursor: not-allowed;
}

.text-btn {
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  color: #5a6bd8;
  background: transparent;
  font-size: 12.5px;
  cursor: pointer;
}

.text-btn:hover {
  background: #eef2ff;
}

.alert {
  margin: 12px 0 0;
  padding: 9px 12px;
  border-radius: 9px;
  font-size: 13px;
}

.alert.error {
  color: #b42318;
  background: #fef3f2;
}

.alert.notice {
  color: #0f7b4d;
  background: #ecfdf3;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: #f2f4f8;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border: 0;
  border-radius: 8px;
  color: #6b7280;
  background: transparent;
  font-size: 13px;
  cursor: pointer;
}

.tab.active {
  color: #3d5afe;
  background: #ffffff;
  box-shadow: 0 1px 4px rgba(31, 35, 41, 0.08);
}

.count {
  padding: 0 6px;
  border-radius: 999px;
  background: #e6e9ef;
  color: #6b7280;
  font-size: 11px;
  line-height: 17px;
}

.tab.active .count {
  background: #eef2ff;
  color: #3d5afe;
}

.todo-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.todo-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 4px;
  border-bottom: 1px solid #f0f2f6;
}

.todo-item:last-child {
  border-bottom: 0;
}

.check {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  flex-shrink: 0;
  border: 1.5px solid #c9ced8;
  border-radius: 50%;
  color: #ffffff;
  background: #ffffff;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.check:hover {
  border-color: #4d6bfe;
}

.check.checked {
  border-color: #4d6bfe;
  background: #4d6bfe;
}

.check svg {
  width: 12px;
  height: 12px;
}

.todo-body {
  flex: 1;
  min-width: 0;
}

.todo-title-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
}

.todo-title {
  font-size: 14.5px;
  font-weight: 500;
  word-break: break-word;
}

.todo-item.done .todo-title {
  color: #9aa0aa;
  text-decoration: line-through;
}

.due {
  padding: 1px 8px;
  border-radius: 999px;
  color: #5a6bd8;
  background: #eef2ff;
  font-size: 11.5px;
  white-space: nowrap;
}

.due.overdue {
  color: #b42318;
  background: #fef3f2;
}

.todo-desc {
  margin: 5px 0 0;
  color: #7c8492;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.todo-item.done .todo-desc {
  color: #b0b6c0;
}

.todo-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  color: #9aa0aa;
  background: transparent;
  cursor: pointer;
}

.icon-btn:hover {
  color: #3d5afe;
  background: #eef2ff;
}

.icon-btn.danger:hover {
  color: #d92d20;
  background: #fef3f2;
}

.icon-btn svg {
  width: 16px;
  height: 16px;
}

.empty {
  margin: 0;
  padding: 32px 0;
  color: #a6abb5;
  font-size: 13.5px;
  text-align: center;
}

@media (max-width: 720px) {
  .topbar,
  .content {
    padding-left: 14px;
    padding-right: 14px;
  }

  .brand-text p {
    display: none;
  }

  .form-row {
    flex-direction: column;
    align-items: stretch;
  }

  .form-row .field {
    margin-bottom: 12px;
  }

  .primary-btn {
    width: 100%;
  }
}
</style>
