const API_BASE = "http://localhost:8080";

const TOKEN_KEY = "auth_token";
const EMAIL_KEY = "auth_email";
const USER_ID_KEY = "auth_user_id";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function getEmail() {
  return localStorage.getItem(EMAIL_KEY) || "";
}

export function getUserId() {
  return localStorage.getItem(USER_ID_KEY) || "";
}

export function saveSession({ token, email, userId }) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EMAIL_KEY, email);
  localStorage.setItem(USER_ID_KEY, userId);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMAIL_KEY);
  localStorage.removeItem(USER_ID_KEY);
}

async function postForm(path, params) {
  const url = new URL(API_BASE + path);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, value);
    }
  });
  const resp = await fetch(url, { method: "POST", cache: "no-store" });
  return resp.json();
}

export function sendEmailCode(email, scene) {
  return postForm("/auth/email/send-code", { email, scene });
}

export function registerByEmail(email, code) {
  return postForm("/auth/email/register", { email, code });
}

export function loginByEmail(email, code) {
  return postForm("/auth/email/login", { email, code });
}

export async function logoutEmail() {
  const token = getToken();
  if (!token) return;
  try {
    await fetch(`${API_BASE}/auth/email/logout`, {
      method: "POST",
      headers: { token },
      cache: "no-store",
    });
  } catch {
    // 退出接口失败也继续清理本地登录态
  }
}
