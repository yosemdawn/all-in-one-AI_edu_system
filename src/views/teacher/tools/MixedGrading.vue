<template>
  <main class="mixed">
    <h1>综合答题卡批改</h1>
    <section v-if="step === 1">
      <h2>1 · 配置评分规则</h2>
      <div class="settings">
        <label
          >模型服务<select v-model="provider" @change="switchProvider">
            <option>豆包</option>
            <option>DeepSeek</option>
            <option value="saved">使用教师 AI 配置</option>
          </select></label
        >
        <label v-if="provider !== 'saved'">模型或接入点 ID<input v-model.trim="model" /></label>
        <label v-if="provider !== 'saved'"
          >API Key<input v-model.trim="key" type="password" autocomplete="off"
        /></label>
      </div>
      <p>答题卡和评分规则将发送给所选模型服务。<router-link v-if="provider === 'saved'" to="/teacher/ai-settings">查看教师 AI 配置</router-link></p>
      <label
        >题型与分值<textarea
          v-model="layout"
          rows="4"
          placeholder="第1–5题选择题，每题2分，第6题作文10分。"
        />
      </label>
      <label
        >标准答案与主观题评分要求<textarea
          v-model="answers"
          rows="5"
          placeholder="1-5: AABCC。第6题介绍自己的校园，内容6分，表达4分。"
        />
      </label>
      <label>
        批阅备注（选填）
        <textarea
          v-model.trim="remark"
          rows="3"
          maxlength="2000"
          placeholder="例如：只批第七题作文，只输出学生姓名和作文分数。"
        />
      </label>
      <el-button type="primary" :loading="busy" @click="configure"
        >解析评分规则</el-button
      >
    </section>
    <section v-else-if="step === 2">
      <h2>2 · 核对逐题配置</h2>
      <p>共 {{ Object.keys(questions).length }} 题，满分 {{ maximum }} 分</p>
      <p v-if="parsedRemark">
        成绩列为{{
          compact ? ["姓名", ...scoreHeaders].join("、") : "常规成绩与逐题详情"
        }}
      </p>
      <table>
        <thead>
          <tr>
            <th>题号</th>
            <th>题型</th>
            <th>满分</th>
            <th>答案或评分要求</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(q, id) in questions" :key="id">
            <td>{{ id }}</td>
            <td>{{ q.type }}</td>
            <td>{{ q.max }}</td>
            <td>{{ q.answer || [q.prompt, q.rubric].join(" · ") }}</td>
          </tr>
        </tbody>
      </table>
      <el-button @click="step = 1">返回修改</el-button
      ><el-button type="primary" @click="step = 3">确认并添加答题卡</el-button>
    </section>
    <section v-else>
      <h2>3 · 批改与成绩</h2>
      <p>
        每张图是一名学生的完整答卷。提交成功后，可离开页面并从工具批改记录查看进度。
      </p>
      <label>
        批次名称（选填）<input v-model.trim="title" maxlength="100" />
      </label>
      <label
        >批量添加答题卡（JPG、PNG）
        <input
          type="file"
          accept="image/png,image/jpeg"
          multiple
          :disabled="busy"
          @change="add"
        />
      </label>
      <p>
        已选择 {{ rows.length }} 张。每张最多 10 MB，单批最多 100 张、合计 40
        MB。
      </p>
      <ul>
        <li v-for="r in rows" :key="r.id">
          {{ r.file.name }}
          <el-button link :disabled="busy" @click="remove(r.id)"
            >移除</el-button
          >
        </li>
      </ul>
      <el-button
        type="primary"
        :loading="busy"
        :disabled="!rows.length"
        @click="run"
        >提交后台批改</el-button
      >
      <el-button :disabled="busy" @click="step = 2">返回核对</el-button>
      <el-button :disabled="busy" @click="router.push('/teacher/tools/tasks')"
        >工具批改记录</el-button
      >
    </section>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </main>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import request from "@/utils/request";
import { useRouter } from "vue-router";
const router = useRouter();
type Question = {
  type: string;
  max: number;
  answer?: string;
  prompt?: string;
  rubric?: string;
};
type Questions = Record<string, Question>;
type Row = { id: string; file: File };
const provider = ref("豆包"),
  model = ref("doubao-seed-2-0-lite-260428"),
  key = ref("");
const step = ref(1),
  busy = ref(false),
  error = ref(""),
  layout = ref(""),
  answers = ref(""),
  remark = ref("");
const compact = ref(false);
const title = ref("");
const parsedRemark = ref("");
const questions = ref<Questions>({}),
  rows = ref<Row[]>([]);
const questionIds = computed(() => Object.keys(questions.value));
const scoreHeaders = computed(() =>
  questionIds.value.map((id) => `第${id}题得分`)
);
const maximum = computed(() =>
  Object.values(questions.value).reduce((s, q) => s + q.max, 0)
);
function switchProvider() {
  model.value =
    provider.value === "豆包"
      ? "doubao-seed-2-0-lite-260428"
      : "deepseek-flash";
  key.value = "";
}
function credentials() {
  if (provider.value === "saved") return { provider: "saved", model: "", key: "" };
  return { provider: provider.value, model: model.value, key: key.value };
}
function failure(e: any) {
  return String(e?.response?.data?.message || e?.message || "请求失败，请重试");
}
function post<T>(action: string, data: unknown) {
  return request<T>({
    url: "/teacher/tools/mixed/" + action,
    method: "post",
    data,
    timeout: 120000,
    ...(data instanceof FormData
      ? { headers: { "Content-Type": "multipart/form-data" } }
      : {}),
  });
}
async function configure() {
  error.value = "";
  if (
    !layout.value.trim() ||
    !answers.value.trim() ||
    (provider.value !== "saved" && (!model.value || !key.value))
  ) {
    error.value = "请填写模型、密钥、题型分值和标准答案。";
    return;
  }
  busy.value = true;
  try {
    const note = remark.value;
    const data = {
      ...credentials(),
      layout: layout.value,
      answers: answers.value,
    };
    if (note) {
      const result = await post<{ questions: Questions; compact: boolean }>(
        "configure",
        { ...data, remark: note }
      );
      questions.value = result.questions;
      compact.value = result.compact;
    } else {
      questions.value = await post<Questions>("configure", data);
      compact.value = false;
    }
    parsedRemark.value = note;
    step.value = 2;
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
function add(event: Event) {
  const input = event.target as HTMLInputElement;
  for (const file of Array.from(input.files || [])) {
    const id = [file.name, file.size, file.lastModified].join("/");
    if (!rows.value.some((r) => r.id === id)) rows.value.push({ id, file });
  }
  input.value = "";
}
function remove(id: string) {
  rows.value = rows.value.filter((row) => row.id !== id);
}
async function run() {
  const mib = 1024 * 1024;
  error.value = "";
  if (rows.value.some((row) => row.file.size > 10 * mib)) {
    error.value = "有答题卡超过 10 MB，请移除或压缩后重新添加。";
    return;
  }
  if (
    rows.value.length > 100 ||
    rows.value.reduce((sum, row) => sum + row.file.size, 0) > 40 * mib
  ) {
    error.value = "本批超过 100 张或 40 MB，请分批提交。";
    return;
  }
  const form = new FormData();
  for (const [field, value] of Object.entries(credentials()))
    form.append(field, value);
  form.append("questions", JSON.stringify(questions.value));
  form.append("compact", String(compact.value));
  form.append("title", title.value);
  for (const row of rows.value) form.append("answerCards", row.file);
  busy.value = true;
  try {
    const task = await post<{ id: string }>("tasks", form);
    rows.value = [];
    await router.push({
      path: "/teacher/tools/tasks",
      query: { task: task.id },
    });
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.mixed {
  max-width: 1080px;
  margin: auto;
  padding: 24px;
  color: var(--el-text-color-primary);
}
section {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 12px;
  padding: 24px;
  overflow: auto;
}
h1 {
  font-size: 24px;
}
h2 {
  font-size: 18px;
  margin-top: 0;
}
.settings {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
label {
  display: grid;
  gap: 6px;
  margin: 12px 0;
  font-weight: 600;
}
input,
select,
textarea {
  padding: 9px;
  border: 1px solid var(--el-border-color);
  border-radius: 5px;
  font: inherit;
  color: inherit;
  background: var(--el-bg-color);
}
textarea {
  resize: vertical;
}
table {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0;
}
td,
th {
  text-align: left;
  padding: 10px;
  border-bottom: 1px solid var(--el-border-color);
  vertical-align: top;
}
td,
.error {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.error {
  color: var(--el-color-danger);
}
summary {
  cursor: pointer;
}
</style>
