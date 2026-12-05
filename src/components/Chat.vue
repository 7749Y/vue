<script setup>
import { computed, nextTick, reactive, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { clearSession, getEmail, getToken, logoutEmail } from "@/utils/auth";
import aiAvatar from "../../qwen.png";

const STORAGE_KEY = "qwen_chat_sessions_v1";

const input = ref("");
const inputRef = ref(null);
const scrollRef = ref(null);

const sessions = ref(loadSessions());
const activeSessionId = ref(
  [...sessions.value].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ?? null,
);
const activeSession = computed(
  () =>
    sessions.value.find((item) => item.id === activeSessionId.value) ?? null,
);
const messages = computed(() => activeSession.value?.messages ?? []);
const sortedSessions = computed(() =>
  [...sessions.value].sort((a, b) => b.updatedAt - a.updatedAt),
);

const suggestions = [
  {
    title: "写一段代码",
    desc: "用 Vue3 写一个 TodoList 组件",
    prompt: "用 Vue3 写一个 TodoList 组件",
  },
  {
    title: "解释概念",
    desc: "什么是 Spring AI 的 Tool Calling？",
    prompt: "什么是 Spring AI 的 Tool Calling？",
  },
  {
    title: "帮我润色",
    desc: "把这段话改写得更正式",
    prompt: "帮我把这段话改写得更正式：今天的实训任务完成了。",
  },
  {
    title: "制定计划",
    desc: "制定一周的 Java 学习计划",
    prompt: "帮我制定一周的 Java 学习计划",
  },
];

const canSend = computed(() => input.value.trim().length > 0);

const API_BASE = "http://localhost:8080";
const isStreaming = ref(false);
let abortController = null;

const router = useRouter();
const currentEmail = getEmail() || "未登录";
const emailInitial = currentEmail.charAt(0).toUpperCase();

async function logout() {
  try {
    await logoutEmail();
  } finally {
    clearSession();
    router.push("/login");
  }
}

/** 把模型返回的 Markdown 渲染为安全 HTML */
function renderMarkdown(content) {
  return DOMPurify.sanitize(marked.parse(content || ""));
}

/** 把输入框高度限制在 160px 以内，随内容自动增长 */
function autoResize() {
  const el = inputRef.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 160) + "px";
}

/** 清空输入框并恢复高度 */
function resetInput() {
  input.value = "";
  nextTick(() => {
    if (inputRef.value) inputRef.value.style.height = "auto";
  });
}

/** 滚动到最新消息 */
function scrollToBottom() {
  nextTick(() => {
    const el = scrollRef.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

/** 从 localStorage 读取历史会话 */
function loadSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];

    return list
      .filter(
        (item) =>
          item && typeof item.id === "string" && Array.isArray(item.messages),
      )
      .map((item) => ({
        id: item.id,
        title:
          typeof item.title === "string" && item.title ? item.title : "新对话",
        createdAt: Number(item.createdAt) || Date.now(),
        updatedAt: Number(item.updatedAt) || Date.now(),
        messages: item.messages
          .filter(
            (message) =>
              message?.role === "user" || message?.role === "assistant",
          )
          .map((message) => ({
            role: message.role,
            content: String(message.content ?? ""),
          })),
      }));
  } catch {
    return [];
  }
}

/** 把会话写入 localStorage（过滤掉临时的 streaming 状态） */
function persist() {
  try {
    const data = sessions.value.map((session) => ({
      id: session.id,
      title: session.title,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      messages: session.messages.map(({ role, content }) => ({
        role,
        content,
      })),
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // localStorage 不可用或空间不足时忽略，页面仍可正常使用
  }
}

/** 用第一条用户消息生成会话标题 */
function makeTitle(text) {
  const title = text.replace(/\s+/g, " ").trim();
  return title.length > 20 ? `${title.slice(0, 20)}…` : title || "新对话";
}

function createSession(firstMessage) {
  const now = Date.now();
  return reactive({
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    title: makeTitle(firstMessage),
    messages: [],
    createdAt: now,
    updatedAt: now,
  });
}

/** 切换会话；如果正在生成，先停止 */
function selectSession(id) {
  if (isStreaming.value) stop();
  activeSessionId.value = id;
  scrollToBottom();
}

/** 解析 SSE 文本，返回尚未处理完的剩余内容 */
function consumeEvents(buffer, reply) {
  const separator = /\r?\n\r?\n/;
  let match = separator.exec(buffer);

  while (match) {
    const rawEvent = buffer.slice(0, match.index);
    buffer = buffer.slice(match.index + match[0].length);

    const data = rawEvent
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      // 后端不会在 data: 后额外加空格，保留原样才能不破坏代码缩进
      .map((line) => line.slice(5))
      .join("\n");

    if (data === "[DONE]") {
      reply.done = true; // 后端自定义的结束标记，不显示到气泡里
    } else if (data) {
      reply.content += data;
      scrollToBottom();
    }

    match = separator.exec(buffer);
  }

  return buffer;
}

/** 通过 fetch 读取 Spring AI 的 SSE 流式响应 */
async function send(text = input.value) {
  const content = String(text).trim();
  if (!content || isStreaming.value) return;

  let session = activeSession.value;
  if (!session) {
    session = createSession(content);
    sessions.value.unshift(session);
    activeSessionId.value = session.id;
  }

  session.messages.push({ role: "user", content });
  session.updatedAt = Date.now();
  resetInput();
  persist();

  const reply = reactive({ role: "assistant", content: "", streaming: true });
  session.messages.push(reply);
  scrollToBottom();

  isStreaming.value = true;
  abortController = new AbortController();

  try {
    const response = await fetch(
      `${API_BASE}/office/chat?msg=${encodeURIComponent(content)}`,
      {
        headers: {
          Accept: "text/event-stream",
          token: getToken(),
        },
        signal: abortController.signal,
      },
    );

    if (response.status === 401) {
      clearSession();
      router.replace("/login");
      throw new Error("登录已过期，请重新登录");
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    if (!response.body) {
      throw new Error("当前浏览器不支持流式响应");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = consumeEvents(buffer, reply);
    }

    buffer += decoder.decode();
    consumeEvents(buffer + "\n\n", reply);
  } catch (error) {
    if (error.name === "AbortError") {
      if (!reply.content) reply.content = "（已停止生成）";
    } else {
      reply.content += `${reply.content ? "\n" : ""}请求失败：${error.message}`;
    }
  } finally {
    reply.streaming = false;
    isStreaming.value = false;
    abortController = null;
    session.updatedAt = Date.now();
    persist();
    scrollToBottom();
  }
}

function stop() {
  if (abortController) abortController.abort();
}

function useSuggestion(item) {
  send(item.prompt);
}

function newChat() {
  stop();
  activeSessionId.value = null;
  resetInput();
}

/** 删除本地历史对话；后端聊天记忆不在此处清理 */
function deleteSession(id) {
  const target = sessions.value.find((session) => session.id === id);
  if (!target) return;
  if (!window.confirm(`确定删除对话“${target.title}”？`)) return;

  const wasActive = id === activeSessionId.value;
  if (wasActive) stop();

  sessions.value = sessions.value.filter((session) => session.id !== id);

  if (wasActive) {
    activeSessionId.value = sortedSessions.value[0]?.id ?? null;
    scrollToBottom();
  }
  persist();
}
</script>

<template>
  <div class="app">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-logo">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
          >
            <path d="M4 12a8 8 0 1 1 8 8" stroke-linecap="round" />
            <path d="M4 12v4a4 4 0 0 0 4 4h1" stroke-linecap="round" />
            <circle cx="15" cy="9" r="1.2" fill="currentColor" stroke="none" />
          </svg>
        </span>
        <span class="brand-name">千问大小姐</span>
      </div>

      <button class="new-chat" type="button" @click="newChat">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <path d="M12 5v14M5 12h14" stroke-linecap="round" />
        </svg>
        新对话
      </button>

      <nav class="module-nav">
        <RouterLink class="module-link" to="/todo">待办与日程</RouterLink>
        <RouterLink class="module-link" to="/dashboard">数据看板</RouterLink>
      </nav>

      <div class="history">
        <p class="history-title">历史对话</p>
        <p v-if="sortedSessions.length === 0" class="history-empty">
          暂无历史对话
        </p>
        <div
          v-for="session in sortedSessions"
          :key="session.id"
          class="history-row"
        >
          <button
            class="history-item"
            :class="{ active: session.id === activeSessionId }"
            type="button"
            @click="selectSession(session.id)"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path
                d="M21 12a8 8 0 0 1-8 8H6l-3 2 1-4a8 8 0 1 1 17-6Z"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>{{ session.title }}</span>
          </button>
          <button
            class="history-delete"
            type="button"
            title="删除对话"
            aria-label="删除对话"
            @click.stop="deleteSession(session.id)"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path
                d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <path d="M10 11v5M14 11v5" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <div class="sidebar-footer">
        <span class="user-avatar">{{ emailInitial }}</span>
        <div class="user-meta">
          <span>{{ currentEmail }}</span>
          <small>已登录</small>
        </div>
        <button class="logout-btn" type="button" @click="logout">退出</button>
      </div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div class="model">
          <span>千问大小姐</span>
        </div>
        <button class="ghost-btn" type="button" title="新对话" @click="newChat">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M12 5v14M5 12h14" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <section ref="scrollRef" class="chat">
        <div v-if="messages.length === 0" class="welcome">
          <div class="welcome-logo">
            <img :src="aiAvatar" alt="千问" />
          </div>
          <h1>千问大小姐驾到！</h1>
          <p class="welcome-sub">
            本小姐可以帮你写代码、解释概念，或者随便聊聊。
          </p>

          <div class="cards">
            <button
              v-for="item in suggestions"
              :key="item.title"
              class="card"
              type="button"
              @click="useSuggestion(item)"
            >
              <span class="card-title">{{ item.title }}</span>
              <span class="card-desc">{{ item.desc }}</span>
            </button>
          </div>
        </div>

        <div v-else class="message-list">
          <div
            v-for="(message, index) in messages"
            :key="index"
            class="message"
            :class="message.role"
          >
            <span v-if="message.role === 'assistant'" class="msg-avatar ai">
              <img :src="aiAvatar" alt="千问" />
            </span>
            <div class="bubble">
              <div
                v-if="message.role === 'assistant'"
                class="markdown"
                v-html="renderMarkdown(message.content)"
              ></div>
              <span v-else>{{ message.content }}</span>
              <span v-if="message.streaming" class="cursor"></span>
            </div>
            <span v-if="message.role === 'user'" class="msg-avatar me">张</span>
          </div>
        </div>
      </section>

      <footer class="composer-wrap">
        <div class="composer">
          <textarea
            ref="inputRef"
            v-model="input"
            rows="1"
            placeholder="给千问大小姐发送消息，Enter 发送，Shift + Enter 换行"
            @input="autoResize"
            @keydown.enter.exact.prevent="send()"
          ></textarea>
          <div class="composer-actions">
            <button class="icon-btn" type="button" title="附件功能暂未开放">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
              >
                <path
                  d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7-7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
            <button
              v-if="isStreaming"
              class="send-btn stop"
              type="button"
              title="停止生成"
              @click="stop"
            >
              <svg viewBox="0 0 24 24" fill="currentColor">
                <rect x="7" y="7" width="10" height="10" rx="2" />
              </svg>
            </button>
            <button
              v-else
              class="send-btn"
              type="button"
              :disabled="!canSend"
              @click="send()"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
              >
                <path
                  d="M12 19V5M6 11l6-6 6 6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>
        <p class="disclaimer">2024407030</p>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  height: 100vh;
  min-height: 0;
  color: #1f2329;
  background: #ffffff;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Microsoft YaHei", sans-serif;
}

/* ---------- 侧边栏 ---------- */
.sidebar {
  display: flex;
  flex-direction: column;
  width: 260px;
  flex-shrink: 0;
  padding: 18px 12px 14px;
  background: #f9fafc;
  border-right: 1px solid #e8ebf0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 8px 20px;
}

.brand-logo {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  color: #ffffff;
  background: linear-gradient(135deg, #5b7cff, #3d5afe);
}

.brand-logo svg {
  width: 21px;
  height: 21px;
}

.brand-name {
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.new-chat {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 40px;
  margin: 0 2px 18px;
  border: 0;
  border-radius: 10px;
  color: #3d5afe;
  background: #eef2ff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s ease;
}

.new-chat:hover {
  background: #e3eaff;
}

.new-chat svg {
  width: 16px;
  height: 16px;
}

.module-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 2px 16px;
}

.module-link {
  padding: 9px 12px;
  border-radius: 9px;
  color: #55606e;
  font-size: 13.5px;
  text-decoration: none;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.module-link:hover {
  background: #eef1f6;
}

.module-link.router-link-active {
  color: #3355ee;
  background: #e9efff;
  font-weight: 500;
}

.history {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.history-title {
  margin: 4px 10px 8px;
  color: #9aa0aa;
  font-size: 12px;
}

.history-empty {
  margin: 0;
  padding: 8px 10px;
  color: #b0b6c0;
  font-size: 12.5px;
}

.history-row {
  position: relative;
}

.history-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 9px 34px 9px 10px;
  border: 0;
  border-radius: 8px;
  color: #55606e;
  background: transparent;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.history-item:hover {
  background: #eef1f6;
}

.history-item.active {
  color: #3355ee;
  background: #e9efff;
}

.history-item svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  opacity: 0.8;
}

.history-item span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.history-delete {
  position: absolute;
  top: 50%;
  right: 6px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  color: #9aa0aa;
  background: transparent;
  opacity: 0;
  cursor: pointer;
  transform: translateY(-50%);
  transition:
    opacity 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}

.history-row:hover .history-delete,
.history-delete:focus-visible {
  opacity: 1;
}

.history-delete:hover {
  color: #d93025;
  background: #fee2e2;
}

.history-delete svg {
  width: 15px;
  height: 15px;
}

@media (hover: none) {
  .history-delete {
    opacity: 1;
  }
}

.sidebar-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 8px 2px;
  border-top: 1px solid #eceff3;
}

.user-avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: #5b6472;
  background: #e6e9ee;
  font-size: 13px;
  font-weight: 600;
}

.user-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}

.user-meta span {
  max-width: 132px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13.5px;
  font-weight: 500;
}

.user-meta small {
  color: #9aa0aa;
  font-size: 11.5px;
}

.logout-btn {
  margin-left: auto;
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  color: #8b909a;
  background: transparent;
  font-size: 12px;
  cursor: pointer;
}

.logout-btn:hover {
  color: #3d5afe;
  background: #eef2ff;
}

/* ---------- 主区域 ---------- */
.main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  flex-shrink: 0;
  padding: 0 20px;
}

.model {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
}

.model-badge {
  padding: 2px 7px;
  border-radius: 6px;
  color: #5a6bd8;
  background: #eef2ff;
  font-size: 11px;
  font-weight: 500;
}

.ghost-btn {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 8px;
  color: #6b7280;
  background: transparent;
  cursor: pointer;
}

.ghost-btn:hover {
  background: #f2f4f7;
}

.ghost-btn svg {
  width: 18px;
  height: 18px;
}

.chat {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 24px 8px;
}

/* ---------- 欢迎页 ---------- */
.welcome {
  width: min(760px, 100%);
  margin: auto;
  padding-bottom: 32px;
  text-align: center;
}

.welcome-logo {
  width: 64px;
  height: 64px;
  margin: 0 auto 18px;
  border-radius: 20px;
  overflow: hidden;
  background: #eef2ff;
  box-shadow: 0 10px 26px rgba(61, 90, 254, 0.24);
}

.welcome-logo img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.welcome h1 {
  margin: 0;
  font-size: 26px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.welcome-sub {
  margin: 10px 0 0;
  color: #8b909a;
  font-size: 14px;
}

.cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 30px;
}

.card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  padding: 14px 16px;
  border: 1px solid #e6e9ef;
  border-radius: 14px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease;
}

.card:hover {
  border-color: #c9d4ff;
  background: #f8faff;
  box-shadow: 0 6px 18px rgba(61, 90, 254, 0.08);
}

.card-title {
  font-size: 13.5px;
  font-weight: 600;
  color: #2b3440;
}

.card-desc {
  font-size: 12.5px;
  color: #8b909a;
}

/* ---------- 消息 ---------- */
.message-list {
  width: min(760px, 100%);
  padding: 8px 0 24px;
}

.message {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 26px;
}

.message.user {
  justify-content: flex-end;
}

.msg-avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}

.msg-avatar.ai {
  overflow: hidden;
  background: #eef2ff;
}

.msg-avatar.ai img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.msg-avatar.me {
  border-radius: 50%;
  color: #5b6472;
  background: #e6e9ee;
}

.bubble {
  max-width: min(640px, calc(100% - 44px));
  padding: 10px 14px;
  border-radius: 16px 16px 16px 4px;
  color: #1f2329;
  background: #f5f7fa;
  font-size: 14.5px;
  line-height: 1.75;
  white-space: pre-wrap;
  word-break: break-word;
}

.message.assistant .bubble {
  padding: 4px 0;
  background: transparent;
  border-radius: 0;
}

.markdown {
  white-space: normal;
  overflow-x: auto;
}

.markdown :deep(p) {
  margin: 0 0 8px;
}

.markdown :deep(p:last-child) {
  margin-bottom: 0;
}

.markdown :deep(table) {
  border-collapse: collapse;
  margin: 8px 0;
}

.markdown :deep(th),
.markdown :deep(td) {
  border: 1px solid #dfe3ea;
  padding: 4px 8px;
}

.markdown :deep(a) {
  color: #3d5afe;
}

.message.user .bubble {
  color: #1f2329;
  background: #eef2ff;
  border-radius: 16px 16px 4px 16px;
}

/* ---------- 输入区 ---------- */
.composer-wrap {
  width: min(820px, calc(100% - 48px));
  flex-shrink: 0;
  margin: 0 auto;
  padding: 6px 0 16px;
}

.composer {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  padding: 10px 10px 10px 18px;
  border: 1px solid #dfe3ea;
  border-radius: 22px;
  background: #ffffff;
  box-shadow: 0 6px 22px rgba(31, 35, 41, 0.07);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.composer:focus-within {
  border-color: #b9c8ff;
  box-shadow: 0 8px 26px rgba(61, 90, 254, 0.12);
}

.composer textarea {
  flex: 1;
  max-height: 160px;
  padding: 6px 0;
  border: 0;
  outline: 0;
  resize: none;
  color: inherit;
  background: transparent;
  font: inherit;
  font-size: 14.5px;
  line-height: 1.6;
}

.composer textarea::placeholder {
  color: #a6abb5;
}

.composer-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  color: #9aa0aa;
  background: transparent;
  cursor: pointer;
}

.icon-btn:hover {
  color: #5b6472;
  background: #f2f4f7;
}

.icon-btn svg {
  width: 18px;
  height: 18px;
}

.send-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 50%;
  color: #ffffff;
  background: #4d6bfe;
  cursor: pointer;
  transition:
    background 0.15s ease,
    transform 0.1s ease;
}

.send-btn:hover:not(:disabled) {
  background: #3d5afe;
}

.send-btn:active:not(:disabled) {
  transform: scale(0.94);
}

.send-btn:disabled {
  background: #cbd3e6;
  cursor: not-allowed;
}

.send-btn svg {
  width: 18px;
  height: 18px;
}

.send-btn.stop {
  background: #1f2329;
}

.send-btn.stop:hover {
  background: #000000;
}

.send-btn.stop svg {
  width: 16px;
  height: 16px;
}

.cursor {
  display: inline-block;
  width: 7px;
  height: 15px;
  margin-left: 2px;
  vertical-align: -2px;
  background: #4d6bfe;
  animation: cursor-blink 1s steps(1) infinite;
}

@keyframes cursor-blink {
  50% {
    opacity: 0;
  }
}

.disclaimer {
  margin: 10px 0 0;
  color: #a6abb5;
  font-size: 12px;
  text-align: center;
}

@media (max-width: 860px) {
  .sidebar {
    display: none;
  }

  .composer-wrap {
    width: calc(100% - 32px);
  }

  .chat {
    padding: 12px 16px 8px;
  }
}
</style>
