import { createRouter, createWebHistory } from "vue-router";
import Chat from "@/components/Chat.vue";
import AuthView from "@/views/AuthView.vue";
import TodoView from "@/views/todo/TodoView.vue";
import DashboardView from "@/views/dashboard/DashboardView.vue";
import { getToken } from "@/utils/auth";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: "/", component: Chat, meta: { requiresAuth: true } },
    { path: "/todo", component: TodoView, meta: { requiresAuth: true } },
    {
      path: "/dashboard",
      component: DashboardView,
      meta: { requiresAuth: true },
    },
    { path: "/login", component: AuthView, props: { mode: "login" } },
    { path: "/register", component: AuthView, props: { mode: "register" } },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

router.beforeEach((to) => {
  const loggedIn = Boolean(getToken());
  if (to.meta.requiresAuth && !loggedIn) {
    return { path: "/login" };
  }
  if ((to.path === "/login" || to.path === "/register") && loggedIn) {
    return { path: "/" };
  }
  return true;
});

export default router;
