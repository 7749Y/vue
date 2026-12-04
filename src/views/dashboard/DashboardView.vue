<script setup>
import { computed, defineAsyncComponent, ref } from "vue";

// ECharts 体积较大，按需加载，避免拖慢主聊天页面
const DashboardChart = defineAsyncComponent(
  () => import("./DashboardChart.vue"),
);

const API_BASE = "http://localhost:8080";

const data = ref(null);
const loading = ref(true);
const error = ref("");
const updatedAt = ref("");
let inFlight = false;

const numberFormat = new Intl.NumberFormat("zh-CN");

function money(value) {
  return `¥${numberFormat.format(Number(value || 0))}`;
}

function compact(value) {
  const number = Number(value || 0);
  if (Math.abs(number) >= 100000000) {
    return `${(number / 100000000).toFixed(2)}亿`;
  }
  if (Math.abs(number) >= 10000) {
    return `${(number / 10000).toFixed(1)}万`;
  }
  return numberFormat.format(number);
}

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

async function loadData() {
  if (inFlight) return;
  inFlight = true;
  loading.value = true;
  error.value = "";
  try {
    const response = await fetch(`${API_BASE}/dashboard/overview`, {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    data.value = await response.json();
    updatedAt.value = new Date().toLocaleTimeString("zh-CN", {
      hour12: false,
    });
  } catch {
    error.value =
      "看板数据加载失败，请确认后端服务已启动（http://localhost:8080）。";
  } finally {
    loading.value = false;
    inFlight = false;
  }
}

loadData();

const summary = computed(
  () =>
    data.value?.summary ?? {
      totalSales: 0,
      totalOrders: 0,
      totalQuantitySold: 0,
      totalCustomers: 0,
      averageOrderValue: 0,
    },
);

const topCustomers = computed(() => data.value?.topCustomers ?? []);

const axisLabelStyle = { color: "#666666", fontSize: 12 };
const axisLineStyle = { lineStyle: { color: "#c2c2c2" } };
const splitLineStyle = { lineStyle: { color: "#e7e7e7" } };

/* ---------- 月度销售额趋势 ---------- */
const salesTrendOption = computed(() => {
  const rows = data.value?.salesTrend ?? [];
  return {
    grid: { left: 8, right: 20, top: 20, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "cross" },
      formatter(params) {
        const row = rows[params?.[0]?.dataIndex];
        if (!row) return "";
        return [
          `<strong>${escapeHtml(row.month)}</strong>`,
          `销售额：${money(row.sales)}`,
          `订单数：${numberFormat.format(row.orders)}`,
          `销量：${numberFormat.format(row.quantity)}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: rows.map((row) => row.month),
      axisLine: axisLineStyle,
      axisTick: { show: false },
      axisLabel: axisLabelStyle,
    },
    yAxis: {
      type: "value",
      splitLine: splitLineStyle,
      axisLabel: { ...axisLabelStyle, formatter: compact },
    },
    series: [
      {
        name: "销售额",
        type: "line",
        data: rows.map((row) => row.sales),
        smooth: true,
        showSymbol: false,
        symbol: "circle",
        symbolSize: 8,
        lineStyle: { width: 2, color: "#257de0" },
        itemStyle: { color: "#257de0", borderColor: "#ffffff", borderWidth: 2 },
        areaStyle: { color: "rgba(37, 125, 224, 0.12)" },
      },
    ],
  };
});

/* ---------- 品类销售额 Top 10 ---------- */
const categoryOption = computed(() => {
  // 横向条形图从下往上绘制，反转后销售额最高的在顶部
  const rows = (data.value?.categorySales ?? []).slice(0, 10).reverse();
  return {
    grid: { left: 8, right: 64, top: 12, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter(params) {
        const row = rows[params?.[0]?.dataIndex];
        if (!row) return "";
        return [
          `<strong>${escapeHtml(row.category)}</strong>`,
          `销售额：${money(row.sales)}`,
          `订单数：${numberFormat.format(row.orders)}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "value",
      splitLine: splitLineStyle,
      axisLabel: { ...axisLabelStyle, formatter: compact },
    },
    yAxis: {
      type: "category",
      data: rows.map((row) => row.category),
      axisLine: axisLineStyle,
      axisTick: { show: false },
      axisLabel: axisLabelStyle,
    },
    series: [
      {
        name: "销售额",
        type: "bar",
        data: rows.map((row) => row.sales),
        barMaxWidth: 14,
        itemStyle: { color: "#257de0", borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: "right",
          color: "#666666",
          fontSize: 11,
          formatter: (params) => compact(params.value),
        },
      },
    ],
  };
});

/* ---------- 月度订单趋势 ---------- */
const ordersTrendOption = computed(() => {
  const rows = data.value?.ordersTrend ?? [];
  return {
    grid: { left: 8, right: 20, top: 20, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter(params) {
        const row = rows[params?.[0]?.dataIndex];
        if (!row) return "";
        return [
          `<strong>${escapeHtml(row.month)}</strong>`,
          `订单数：${numberFormat.format(row.orders)}`,
          `订单金额：${money(row.amount)}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: rows.map((row) => row.month),
      axisLine: axisLineStyle,
      axisTick: { show: false },
      axisLabel: axisLabelStyle,
    },
    yAxis: {
      type: "value",
      splitLine: splitLineStyle,
      axisLabel: { ...axisLabelStyle, formatter: compact },
    },
    series: [
      {
        name: "订单数",
        type: "bar",
        data: rows.map((row) => row.orders),
        barMaxWidth: 28,
        itemStyle: { color: "#257de0", borderRadius: [4, 4, 0, 0] },
        label: {
          show: true,
          position: "top",
          color: "#666666",
          fontSize: 11,
          formatter: (params) => numberFormat.format(params.value),
        },
      },
    ],
  };
});

/* ---------- 支付方式分布 ---------- */
const paymentOption = computed(() => {
  const rows = (data.value?.paymentMethods ?? []).slice().reverse();
  return {
    grid: { left: 8, right: 48, top: 12, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter(params) {
        const row = rows[params?.[0]?.dataIndex];
        if (!row) return "";
        return [
          `<strong>${escapeHtml(row.method)}</strong>`,
          `订单数：${numberFormat.format(row.orders)}`,
          `订单金额：${money(row.amount)}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "value",
      splitLine: splitLineStyle,
      axisLabel: { ...axisLabelStyle, formatter: compact },
    },
    yAxis: {
      type: "category",
      data: rows.map((row) => row.method),
      axisLine: axisLineStyle,
      axisTick: { show: false },
      axisLabel: axisLabelStyle,
    },
    series: [
      {
        name: "订单数",
        type: "bar",
        data: rows.map((row) => row.orders),
        barMaxWidth: 16,
        itemStyle: { color: "#257de0", borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: "right",
          color: "#666666",
          fontSize: 11,
          formatter: (params) => numberFormat.format(params.value),
        },
      },
    ],
  };
});

/* ---------- 客户性别分布 ---------- */
const genderOption = computed(() => {
  const rows = (data.value?.customerGender ?? []).slice().reverse();
  return {
    grid: { left: 8, right: 48, top: 12, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      valueFormatter: (value) => numberFormat.format(value),
    },
    xAxis: {
      type: "value",
      splitLine: splitLineStyle,
      axisLabel: { ...axisLabelStyle, formatter: compact },
    },
    yAxis: {
      type: "category",
      data: rows.map((row) => row.gender),
      axisLine: axisLineStyle,
      axisTick: { show: false },
      axisLabel: axisLabelStyle,
    },
    series: [
      {
        name: "客户数",
        type: "bar",
        data: rows.map((row) => row.count),
        barMaxWidth: 20,
        itemStyle: { color: "#257de0", borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: "right",
          color: "#666666",
          fontSize: 11,
          formatter: (params) => numberFormat.format(params.value),
        },
      },
    ],
  };
});

/* ---------- 客户年龄分布 ---------- */
const ageOption = computed(() => {
  const rows = data.value?.customerAge ?? [];
  return {
    grid: { left: 8, right: 20, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      valueFormatter: (value) => numberFormat.format(value),
    },
    xAxis: {
      type: "category",
      data: rows.map((row) => row.range),
      axisLine: axisLineStyle,
      axisTick: { show: false },
      axisLabel: axisLabelStyle,
    },
    yAxis: {
      type: "value",
      splitLine: splitLineStyle,
      axisLabel: { ...axisLabelStyle, formatter: compact },
    },
    series: [
      {
        name: "客户数",
        type: "bar",
        data: rows.map((row) => row.count),
        barMaxWidth: 36,
        itemStyle: { color: "#257de0", borderRadius: [4, 4, 0, 0] },
        label: {
          show: true,
          position: "top",
          color: "#666666",
          fontSize: 11,
          formatter: (params) => numberFormat.format(params.value),
        },
      },
    ],
  };
});
</script>

<template>
  <div class="dashboard-page">
    <div class="dashboard">
      <header class="page-header">
        <div>
          <p class="eyebrow">智能办公助手</p>
          <h1>数据看板</h1>
          <p class="subtitle">销售、订单与客户数据总览</p>
        </div>
        <div class="actions">
          <span v-if="updatedAt" class="updated">更新于 {{ updatedAt }}</span>
          <button class="refresh" :disabled="loading" @click="loadData">
            {{ loading ? "加载中…" : "刷新数据" }}
          </button>
          <RouterLink class="back" to="/">返回对话</RouterLink>
        </div>
      </header>

      <div v-if="loading && !data" class="state">正在加载看板数据…</div>

      <div v-else-if="error && !data" class="state error">
        <p>{{ error }}</p>
        <button class="retry" @click="loadData">重试</button>
      </div>

      <template v-else>
        <div v-if="error" class="inline-error">
          {{ error }}
          <button class="retry-text" @click="loadData">重试</button>
        </div>

        <section class="kpi-grid" aria-label="核心指标">
          <article class="kpi-card">
            <span class="kpi-label">销售总额</span>
            <strong class="kpi-value">{{ money(summary.totalSales) }}</strong>
            <span class="kpi-hint">累计销售金额</span>
          </article>
          <article class="kpi-card">
            <span class="kpi-label">订单总数</span>
            <strong class="kpi-value">
              {{ numberFormat.format(summary.totalOrders) }}
            </strong>
            <span class="kpi-hint">
              累计销售 {{ numberFormat.format(summary.totalQuantitySold) }} 件
            </span>
          </article>
          <article class="kpi-card">
            <span class="kpi-label">客户总数</span>
            <strong class="kpi-value">
              {{ numberFormat.format(summary.totalCustomers) }}
            </strong>
            <span class="kpi-hint">注册客户数</span>
          </article>
          <article class="kpi-card">
            <span class="kpi-label">平均客单价</span>
            <strong class="kpi-value">
              {{ money(summary.averageOrderValue) }}
            </strong>
            <span class="kpi-hint">销售额 ÷ 订单数</span>
          </article>
        </section>

        <section class="chart-grid">
          <article class="card wide">
            <div class="card-head">
              <h2>月度销售额趋势</h2>
              <span>各月销售总额</span>
            </div>
            <DashboardChart
              :option="salesTrendOption"
              height="320px"
              label="月度销售额趋势折线图"
            />
          </article>

          <article class="card">
            <div class="card-head">
              <h2>品类销售额 Top 10</h2>
              <span>按销售额降序</span>
            </div>
            <DashboardChart
              :option="categoryOption"
              height="320px"
              label="品类销售额前十名条形图"
            />
          </article>

          <article class="card">
            <div class="card-head">
              <h2>月度订单趋势</h2>
              <span>各月订单量与金额</span>
            </div>
            <DashboardChart
              :option="ordersTrendOption"
              height="320px"
              label="月度订单趋势柱状图"
            />
          </article>

          <article class="card">
            <div class="card-head">
              <h2>支付方式分布</h2>
              <span>按订单笔数</span>
            </div>
            <DashboardChart
              :option="paymentOption"
              height="260px"
              label="支付方式分布条形图"
            />
          </article>

          <article class="card">
            <div class="card-head">
              <h2>客户性别分布</h2>
              <span>customer 表</span>
            </div>
            <DashboardChart
              :option="genderOption"
              height="260px"
              label="客户性别分布条形图"
            />
          </article>

          <article class="card">
            <div class="card-head">
              <h2>客户年龄分布</h2>
              <span>按年龄段统计</span>
            </div>
            <DashboardChart
              :option="ageOption"
              height="300px"
              label="客户年龄分布柱状图"
            />
          </article>

          <article class="card">
            <div class="card-head">
              <h2>消费 Top 10 客户</h2>
              <span>按累计消费金额降序</span>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th class="rank">#</th>
                    <th>客户</th>
                    <th class="num">累计消费</th>
                    <th class="num">订单数</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(customer, index) in topCustomers" :key="customer.userId">
                    <td class="rank" :class="{ top: index < 3 }">
                      {{ index + 1 }}
                    </td>
                    <td>
                      {{ customer.username }}
                      <span class="uid">ID {{ customer.userId }}</span>
                    </td>
                    <td class="num">{{ money(customer.totalSpent) }}</td>
                    <td class="num">{{ numberFormat.format(customer.orderCount) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>
        </section>

        <p class="footnote">
          数据来源：MySQL · customer / orders / sales（只读，不修改原始表）
        </p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.dashboard-page {
  min-height: 100vh;
  padding: 32px 24px 56px;
  background:
    radial-gradient(circle at 12% 0%, #e8eeff 0, transparent 38%),
    radial-gradient(circle at 88% 8%, #eef2ff 0, transparent 32%), #f7f9fc;
  color: #1f2329;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Microsoft YaHei", sans-serif;
}

.dashboard {
  max-width: 1240px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}

.eyebrow {
  margin: 0 0 6px;
  color: #4d6bfe;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

h1 {
  margin: 0;
  font-size: 30px;
  letter-spacing: -0.02em;
}

.subtitle {
  margin: 8px 0 0;
  color: #8b909a;
  font-size: 14px;
}

.actions {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.updated {
  color: #a6abb5;
  font-size: 12.5px;
}

.refresh {
  height: 38px;
  padding: 0 16px;
  border: 1px solid #dfe3ea;
  border-radius: 10px;
  background: #ffffff;
  color: #3d5afe;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.refresh:hover:not(:disabled) {
  border-color: #b9c8ff;
  background: #f5f7ff;
}

.refresh:disabled {
  color: #a6abb5;
  cursor: not-allowed;
}

.back {
  color: #55606e;
  font-size: 13.5px;
  text-decoration: none;
}

.back:hover {
  color: #3d5afe;
  text-decoration: underline;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.kpi-card {
  min-width: 0;
  padding: 20px 20px 18px;
  border: 1px solid #e6e9ef;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 8px 24px rgba(31, 35, 41, 0.05);
}

.kpi-label {
  display: block;
  color: #8b909a;
  font-size: 13px;
}

.kpi-value {
  display: block;
  margin-top: 10px;
  overflow-wrap: anywhere;
  font-size: 26px;
  line-height: 1.15;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.kpi-hint {
  display: block;
  margin-top: 8px;
  color: #a6abb5;
  font-size: 12px;
}

.chart-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.card {
  min-width: 0;
  padding: 18px 18px 12px;
  border: 1px solid #e6e9ef;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 8px 24px rgba(31, 35, 41, 0.04);
}

.card.wide {
  grid-column: 1 / -1;
}

.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}

.card-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.card-head span {
  color: #a6abb5;
  font-size: 12px;
  text-align: right;
}

.table-wrap {
  margin-top: 8px;
  overflow: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

th {
  padding: 10px 8px;
  border-bottom: 1px solid #e6e9ef;
  color: #8b909a;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}

td {
  padding: 10px 8px;
  border-bottom: 1px solid #f0f2f5;
}

tbody tr:last-child td {
  border-bottom: 0;
}

.num {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

th.num {
  text-align: right;
}

.rank {
  width: 34px;
  color: #a6abb5;
  font-variant-numeric: tabular-nums;
}

.rank.top {
  color: #4d6bfe;
  font-weight: 600;
}

.uid {
  margin-left: 6px;
  color: #a6abb5;
  font-size: 11.5px;
}

.footnote {
  margin: 20px 0 0;
  color: #a6abb5;
  font-size: 12px;
  text-align: center;
}

.state {
  padding: 80px 20px;
  border: 1px dashed #dfe3ea;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.7);
  color: #8b909a;
  font-size: 14px;
  text-align: center;
}

.state.error {
  color: #d93025;
}

.state p {
  margin: 0 0 14px;
}

.retry {
  height: 36px;
  padding: 0 18px;
  border: 0;
  border-radius: 10px;
  background: #4d6bfe;
  color: #ffffff;
  font-size: 13.5px;
  cursor: pointer;
}

.retry:hover {
  background: #3d5afe;
}

.inline-error {
  margin-bottom: 16px;
  padding: 12px 16px;
  border: 1px solid #f3c9c6;
  border-radius: 12px;
  background: #fdf2f1;
  color: #d93025;
  font-size: 13px;
}

.retry-text {
  margin-left: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: #3d5afe;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

@media (max-width: 980px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chart-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .card.wide {
    grid-column: auto;
  }
}

@media (max-width: 560px) {
  .dashboard-page {
    padding: 24px 16px 40px;
  }

  h1 {
    font-size: 25px;
  }

  .kpi-value {
    font-size: 22px;
  }
}
</style>
