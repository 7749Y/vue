<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  loginByEmail,
  registerByEmail,
  saveSession,
  sendEmailCode,
} from "@/utils/auth";
import aiAvatar from "../../qwen.png";


const props = defineProps({
  mode: { type: String, default: "login" },
});

const router = useRouter();

const email = ref("");
const code = ref("");
const message = ref("");
const messageType = ref("error");
const sending = ref(false);
const submitting = ref(false);
const countdown = ref(0);
const codeRef = ref(null);
let timer = null;


const isRegister = computed(() => props.mode === "register");
const scene = computed(() => (isRegister.value ? "register" : "login"));

function showMessage(text, type = "error") {
  message.value = text;
  messageType.value = type;
}

function validEmail() {
  return /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+$/.test(email.value.trim());
}

function stopCountdown() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  countdown.value = 0;
}

function startCountdown(seconds) {
  stopCountdown();
  countdown.value = seconds;
  timer = setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0) stopCountdown();
  }, 1000);
}

async function sendCode() {
  if (sending.value || countdown.value > 0) return;
  if (!validEmail()) {
    showMessage("请输入正确的邮箱地址");
    return;
  }

  sending.value = true;
  showMessage("正在发送验证码…", "success");
  try {
    const res = await sendEmailCode(email.value, scene.value);
    if (res.success) {
      showMessage(res.message || "验证码已发送", "success");
      startCountdown(60);
      await nextTick();
      codeRef.value?.focus();
    } else {
      showMessage(res.message || "发送失败");
    }
  } catch {
    showMessage("网络异常，请稍后重试");
  } finally {
    sending.value = false;
  }
}

async function submit() {
  if (submitting.value) return;
  if (!validEmail()) {
    showMessage("请输入正确的邮箱地址");
    return;
  }
  if (!/^\d{6}$/.test(code.value)) {
    showMessage("请输入 6 位数字验证码");
    return;
  }

  submitting.value = true;
  try {
    const res = isRegister.value
      ? await registerByEmail(email.value, code.value)
      : await loginByEmail(email.value, code.value);

    if (res.success && res.token) {
      saveSession({
        token: res.token,
        email: res.email,
        userId: res.userId,
      });
      router.push("/");
    } else {
      showMessage(res.message || "操作失败");
    }
  } catch {
    showMessage("网络异常，请稍后重试");
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.mode,
  () => {
    message.value = "";
    code.value = "";
    stopCountdown();
  },
);

onBeforeUnmount(stopCountdown);
</script>

<template>
  <div class="auth-page">
    <div class="auth-card">
      <div class="brand">
        <img :src="aiAvatar" alt="千问" />
        <span>千问大小姐</span>
      </div>

      <h1>{{ isRegister ? "注册账号" : "登录" }}</h1>
      <p class="subtitle">
        使用邮箱验证码{{ isRegister ? "注册" : "登录" }}智能办公助手
      </p>

      <form @submit.prevent="submit">
        <label class="field">
          <span>邮箱</span>
          <input
            v-model.trim="email"
            type="email"
            placeholder="请输入邮箱地址"
            autocomplete="email"
          />
        </label>

        <div class="field">
          <span>验证码</span>
          <div class="code-row">
            <input
              ref="codeRef"
              v-model.trim="code"
              type="text"
              inputmode="numeric"
              maxlength="6"
              placeholder="6 位验证码"
              autocomplete="one-time-code"
            />
            <button
              type="button"
              class="code-btn"
              :disabled="sending || countdown > 0"
              @click="sendCode"
            >
              {{
                countdown > 0
                  ? `${countdown}s 后重试`
                  : sending
                    ? "发送中…"
                    : "获取验证码"
              }}
            </button>
          </div>
        </div>

        <button class="submit-btn" type="submit" :disabled="submitting">
          {{ submitting ? "处理中…" : isRegister ? "注册并登录" : "登录" }}
        </button>
      </form>

      <p v-if="message" class="message" :class="messageType">{{ message }}</p>

      <p class="switch">
        {{ isRegister ? "已有账号？" : "还没有账号？" }}
        <RouterLink :to="isRegister ? '/login' : '/register'">
          {{ isRegister ? "去登录" : "去注册" }}
        </RouterLink>
      </p>

      <p class="hint">
        验证码会发送到你的邮箱，5 分钟内有效；没有收到请检查垃圾邮件。
      </p>
    </div>
  </div>
</template>

<style scoped>
.auth-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    radial-gradient(circle at 20% 10%, #e4ebff 0, transparent 45%),
    radial-gradient(circle at 80% 90%, #eef2ff 0, transparent 40%), #f7f9fc;
  color: #1f2329;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Microsoft YaHei", sans-serif;
}

.auth-card {
  width: min(420px, 100%);
  padding: 34px 32px 26px;
  border: 1px solid #e6e9ef;
  border-radius: 22px;
  background: #ffffff;
  box-shadow: 0 24px 60px rgba(31, 35, 41, 0.1);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 600;
}

.brand img {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  object-fit: cover;
  background: #eef2ff;
}

h1 {
  margin: 24px 0 6px;
  font-size: 25px;
}

.subtitle {
  margin: 0 0 24px;
  color: #8b909a;
  font-size: 13.5px;
}

.field {
  display: block;
  margin-bottom: 16px;
}

.field > span {
  display: block;
  margin-bottom: 7px;
  color: #55606e;
  font-size: 13px;
  font-weight: 500;
}

.field input {
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: 1px solid #dfe3ea;
  border-radius: 10px;
  outline: 0;
  color: #1f2329;
  font-size: 14px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.field input:focus {
  border-color: #b9c8ff;
  box-shadow: 0 0 0 3px rgba(77, 107, 254, 0.12);
}

.code-row {
  display: flex;
  gap: 10px;
}

.code-row input {
  flex: 1;
  min-width: 0;
}

.code-btn {
  flex-shrink: 0;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  color: #3d5afe;
  background: #eef2ff;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}

.code-btn:hover:not(:disabled) {
  background: #e3eaff;
}

.code-btn:disabled {
  color: #a6abb5;
  background: #f3f5f8;
  cursor: not-allowed;
}

.submit-btn {
  width: 100%;
  height: 46px;
  margin-top: 4px;
  border: 0;
  border-radius: 12px;
  color: #ffffff;
  background: #4d6bfe;
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s ease;
}

.submit-btn:hover:not(:disabled) {
  background: #3d5afe;
}

.submit-btn:disabled {
  background: #cbd3e6;
  cursor: not-allowed;
}

.message {
  min-height: 20px;
  margin: 14px 0 0;
  font-size: 13px;
  line-height: 1.5;
}

.message.error {
  color: #d93025;
}

.message.success {
  color: #1a7f37;
}

.switch {
  margin: 16px 0 0;
  text-align: center;
  color: #8b909a;
  font-size: 13.5px;
}

.switch a {
  color: #3d5afe;
  font-weight: 500;
  text-decoration: none;
}

.switch a:hover {
  text-decoration: underline;
}

.hint {
  margin: 20px 0 0;
  color: #a6abb5;
  font-size: 12px;
  line-height: 1.6;
}
</style>
