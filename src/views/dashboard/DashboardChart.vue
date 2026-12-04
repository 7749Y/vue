<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import {
  AxisPointerComponent,
  GridComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([
  BarChart,
  LineChart,
  AxisPointerComponent,
  GridComponent,
  TooltipComponent,
  CanvasRenderer,
]);

const props = defineProps({
  option: { type: Object, required: true },
  height: { type: String, default: "300px" },
  label: { type: String, default: "" },
});

const el = ref(null);
let chart = null;
let observer = null;

function render() {
  if (!el.value) return;
  if (!chart) {
    chart = echarts.init(el.value);
  }
  // notMerge = true：每次数据刷新整体替换，避免旧系列残留
  chart.setOption(props.option, true);
}

onMounted(() => {
  render();
  // 卡片宽度随窗口变化时同步调整画布
  observer = new ResizeObserver(() => chart?.resize());
  observer.observe(el.value);
});

watch(
  () => props.option,
  () => render(),
  { deep: true },
);

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  chart?.dispose();
  chart = null;
});
</script>

<template>
  <div
    ref="el"
    class="chart"
    role="img"
    :aria-label="label"
    :style="{ height }"
  ></div>
</template>

<style scoped>
.chart {
  width: 100%;
  min-width: 0;
}
</style>
