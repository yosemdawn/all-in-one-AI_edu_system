<template>
  <div class="tool-page">
    <PageHeader
      title="工具批改记录"
      description="查看客观题批分和批量作文检查的历史任务。"
    >
      <template #actions>
        <el-button
          type="primary"
          :icon="DocumentChecked"
          @click="router.push('/teacher/tools/objective-grading')"
        >
          客观题批分
        </el-button>
        <el-button
          :icon="EditPen"
          @click="router.push('/teacher/tools/essay-batch')"
        >
          批量作文检查
        </el-button>
      </template>
    </PageHeader>

    <section class="panel">
      <div class="filters">
        <el-select
          v-model="query.type"
          clearable
          placeholder="任务类型"
          @change="loadTasks"
        >
          <el-option label="客观题批分" value="objective_grading" />
          <el-option label="批量作文检查" value="essay_batch" />
          <el-option label="综合答题卡批改" value="mixed_grading" />
        </el-select>
        <el-select
          v-model="query.status"
          clearable
          placeholder="任务状态"
          @change="loadTasks"
        >
          <el-option label="排队中" value="queued" />
          <el-option label="处理中" value="processing" />
          <el-option label="已完成" value="completed" />
          <el-option label="部分失败" value="partial_failed" />
          <el-option label="失败" value="failed" />
          <el-option label="已取消" value="cancelled" />
        </el-select>
        <el-button :icon="Refresh" @click="loadTasks">刷新</el-button>
      </div>

      <el-alert
        v-if="progressError"
        :title="progressError"
        type="warning"
        :closable="false"
      />
      <el-table :data="tasks" border v-loading="loading">
        <el-table-column prop="title" label="任务名称" min-width="220" />
        <el-table-column label="类型" width="130">
          <template #default="{ row }">{{ taskTypeText(row.type) }}</template>
        </el-table-column>
        <el-table-column prop="className" label="班级" width="150" />
        <el-table-column
          prop="assignmentTitle"
          label="关联作业"
          min-width="180"
        >
          <template #default="{ row }">{{
            row.assignmentTitle || "-"
          }}</template>
        </el-table-column>
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <el-tag :type="taskStatusType(row.status)">
              {{ taskStatusText(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="进度" width="180">
          <template #default="{ row }">
            <el-progress :percentage="progressPercent(row)" />
            <small>{{ row.processedCount }} / {{ row.totalCount }} 张</small>
          </template>
        </el-table-column>
        <el-table-column prop="successCount" label="成功" width="80" />
        <el-table-column label="已同步" width="90">
          <template #default="{ row }">
            {{ row.resultSummary?.syncedSubmissions ?? 0 }}
          </template>
        </el-table-column>
        <el-table-column prop="failureCount" label="失败" width="80" />
        <el-table-column prop="createdAt" label="创建时间" width="180">
          <template #default="{ row }">{{
            formatDate(row.createdAt)
          }}</template>
        </el-table-column>
        <el-table-column label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" @click="openDetail(row)"
              >详情</el-button
            >
            <el-button text @click="downloadResult(row.id)">导出</el-button>
            <el-button
              v-if="['queued', 'processing'].includes(row.status)"
              text
              type="danger"
              @click="handleCancel(row)"
            >
              取消
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination">
        <el-pagination
          layout="prev, pager, next, total"
          :total="total"
          :page-size="query.limit"
          v-model:current-page="query.page"
          @current-change="loadTasks"
        />
      </div>
    </section>

    <el-drawer v-model="detailVisible" size="70%" title="任务详情">
      <template v-if="selectedTask">
        <div class="detail-summary">
          <el-tag :type="taskStatusType(selectedTask.status)">
            {{ taskStatusText(selectedTask.status) }}
          </el-tag>
          <span>总数：{{ selectedTask.totalCount }}</span>
          <span>成功：{{ selectedTask.successCount }}</span>
          <span>失败：{{ selectedTask.failureCount }}</span>
          <span
            >同步：{{
              selectedTask.resultSummary?.syncedSubmissions ?? 0
            }}</span
          >
          <span
            >平均分：{{ selectedTask.resultSummary?.averageScore ?? "-" }}</span
          >
        </div>
        <ToolTaskProgress :task="selectedTask" :error="progressError" />
        <el-table
          v-if="selectedTask.type === 'mixed_grading'"
          :data="selectedTask.items"
          border
        >
          <el-table-column
            v-if="!selectedTask.config.compact"
            prop="fileName"
            label="答题卡"
            min-width="150"
          />
          <el-table-column prop="studentName" label="姓名" width="110" />
          <el-table-column
            v-for="id in Object.keys(selectedTask.config.questions || {})"
            :key="id"
            :label="`第${id}题得分`"
            min-width="110"
          >
            <template #default="{ row }">{{
              row.details?.[id]?.score ?? "—"
            }}</template>
          </el-table-column>
          <el-table-column
            v-if="!selectedTask.config.compact"
            prop="error"
            label="待复核原因"
            min-width="200"
          />
        </el-table>
        <el-table v-else :data="selectedTask.items" border>
          <el-table-column prop="fileName" label="文件" min-width="180" />
          <el-table-column prop="studentName" label="姓名" width="110" />
          <el-table-column prop="studentNumber" label="学号" width="120" />
          <el-table-column label="分数" width="90">
            <template #default="{ row }">{{
              row.totalScore ?? row.score ?? "-"
            }}</template>
          </el-table-column>
          <el-table-column label="同步" width="110">
            <template #default="{ row }">{{
              syncStatusText(row.submissionSync)
            }}</template>
          </el-table-column>
          <el-table-column
            prop="summaryComment"
            label="总评"
            min-width="240"
            show-overflow-tooltip
          />
          <el-table-column prop="error" label="错误" min-width="200" />
        </el-table>
        <template v-if="selectedTask.type === 'mixed_grading'">
          <ul v-if="selectedTask.config.compact && selectedTask.failureCount">
            <li
              v-for="(row, index) in selectedTask.items.filter(
                (item) => item.error
              )"
              :key="index"
            >
              {{ row.fileName }} · {{ row.error }}
            </li>
          </ul>
          <el-button
            :disabled="!selectedTask.processedCount"
            @click="downloadResult(selectedTask.id)"
            >导出 CSV</el-button
          >
        </template>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import ToolTaskProgress from "./ToolTaskProgress.vue";
import { createTaskPoller } from "./task-poller";
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessageBox } from "element-plus";
import { DocumentChecked, EditPen, Refresh } from "@element-plus/icons-vue";
import PageHeader from "@/components/PageHeader.vue";
import {
  cancelToolTask,
  downloadToolTask,
  getToolTask,
  getToolTasks,
  type ToolTask,
  type ToolTaskStatus,
  type ToolTaskType,
} from "@/api/teacher-tools";
import { progressPercent, taskStatusText, taskStatusType } from "./shared";

const router = useRouter();
const route = useRoute();
const loading = ref(false);
const tasks = ref<ToolTask[]>([]);
const total = ref(0);
const detailVisible = ref(false);
const selectedTask = ref<ToolTask | null>(null);

const query = reactive<{
  type?: ToolTaskType | "";
  status?: ToolTaskStatus | "";
  page: number;
  limit: number;
}>({
  type: "",
  status: "",
  page: 1,
  limit: 20,
});

const progressError = ref("");
const poller = createTaskPoller({
  interval: 5000,
  async fetchTask(_id, signal) {
    const selected =
      detailVisible.value &&
      selectedTask.value &&
      ["queued", "processing"].includes(selectedTask.value.status)
        ? selectedTask.value.id
        : "";
    const [result, detail] = await Promise.all([
      getToolTasks(
        {
          type: query.type || undefined,
          status: query.status || undefined,
          page: query.page,
          limit: query.limit,
        },
        signal
      ),
      selected ? getToolTask(selected, signal) : Promise.resolve(null),
    ]);
    return { status: "processing", result, detail };
  },
  onUpdate({ result, detail }) {
    tasks.value = result.items || [];
    total.value = result.total || 0;
    if (detail && selectedTask.value?.id === detail.id)
      selectedTask.value = detail;
    loading.value = false;
    progressError.value = "";
  },
  onError(fatal) {
    loading.value = false;
    progressError.value = fatal
      ? "无法读取任务，请重新登录或刷新页面。"
      : "进度更新暂时中断，正在自动重连。";
  },
});
onMounted(async () => {
  loadTasks();
  if (typeof route.query.task === "string") {
    try {
      selectedTask.value = await getToolTask(route.query.task);
      detailVisible.value = true;
      poller.start("task-list");
    } catch {
      progressError.value = "无法打开指定批次，可从下方批改记录查看。";
    }
  }
});
onBeforeUnmount(poller.stop);
function loadTasks() {
  loading.value = true;
  poller.start("task-list");
}

async function openDetail(task: ToolTask) {
  selectedTask.value = await getToolTask(task.id);
  detailVisible.value = true;
  poller.start("task-list");
}

async function handleCancel(task: ToolTask) {
  await ElMessageBox.confirm("确定取消这个任务吗？", "取消任务", {
    type: "warning",
  });
  await cancelToolTask(task.id);
  await loadTasks();
}

function downloadResult(id: string) {
  const task = tasks.value.find((item) => item.id === id) || selectedTask.value;
  downloadToolTask(id, `${task?.title || "工具批改记录"}-${id}.csv`);
}

function taskTypeText(type: string) {
  if (type === "mixed_grading") return "综合答题卡批改";
  return type === "objective_grading" ? "客观题批分" : "批量作文检查";
}

function syncStatusText(sync?: Record<string, any>) {
  if (!sync) return "-";
  const map: Record<string, string> = {
    created: "已创建",
    updated: "已更新",
    skipped: "已跳过",
    failed: "失败",
  };
  return map[sync.status] || sync.status || "-";
}

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString() : "-";
}
</script>

<style scoped>
.tool-page {
  padding: 16px;
}

.panel {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 16px;
}

.filters {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.filters .el-select {
  width: 180px;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.detail-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
</style>
