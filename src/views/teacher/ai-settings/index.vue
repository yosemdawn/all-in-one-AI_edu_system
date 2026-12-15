<template>
  <div class="ai-settings-page">
    <PageHeader
      title="AI 配置"
      description="选择批改服务。使用答题卡和作文图片时，请选择支持图片输入的模型。"
    />
    <div class="settings-panel">
      <div class="status-row">
        <h2 class="panel-title">教师批改模型</h2>
        <el-tag :type="settings.configured ? 'success' : 'warning'">
          {{ settings.configured ? "已配置" : "未配置" }}
        </el-tag>
      </div>

      <el-form :disabled="loading || saving || clearing" label-width="120px" class="settings-form">
        <el-form-item label="服务商">
          <el-select
            v-model="form.provider"
            class="model-select"
            @change="changeProvider"
          >
            <el-option
              v-for="item in providers"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.provider === 'custom'" label="Base URL">
          <el-input
            v-model.trim="form.baseUrl"
            placeholder="https://example.com/v1"
            @input="resetDiscovery"
          />
          <div>填写公网 HTTPS 地址，保留服务商要求的路径（例如 /v1）。系统自动拼接 /chat/completions。</div>
        </el-form-item>
        <el-form-item label="API Key">
          <el-input
            v-model.trim="form.apiKey"
            type="password"
            show-password
            clearable
            :placeholder="
              canReuseKey
                ? `已保存 ${settings.apiKeyPreview}，留空会使用原 Key`
                : '请输入该服务的 API Key'
            "
            @input="resetDiscovery"
          />
        </el-form-item>
        <el-form-item label="Model ID">
          <el-input
            v-model="form.model"
            clearable
            placeholder="直接输入完整模型 ID，或从下方选择"
          />
          <div class="model-actions">
            <el-select
              v-model="form.model"
              filterable
              :loading="discovering"
              placeholder="选择可用模型"
              no-data-text="暂无列表，可直接输入模型 ID"
              @visible-change="onModelListOpen"
            >
              <el-option v-for="id in modelIds" :key="id" :label="id" :value="id" />
            </el-select>
            <el-button :loading="discovering" @click="discoverModels">
              刷新模型
            </el-button>
          </div>
          <div v-if="discoveryMessage" role="status">{{ discoveryMessage }}</div>
          <div v-else-if="canReuseKey">只切换模型时，API Key 可留空。修改后请保存配置。</div>
          <div v-else>切换服务商或中转地址后，请填写对应的 API Key。</div>
        </el-form-item>
        <el-form-item>
          <div class="actions">
            <el-button type="primary" :loading="saving" @click="saveSettings"
              >保存配置</el-button
            >
            <el-button
              :disabled="!canReuseKey"
              :loading="clearing"
              @click="clearSettings"
              >清除当前 Key</el-button
            >
          </div>
        </el-form-item>
      </el-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import PageHeader from "@/components/PageHeader.vue";
import { DEFAULT_DOUBAO_MODEL, DOUBAO_MODEL_OPTIONS } from "@/config/ai-config";
import {
  clearTeacherAiSettings,
  getTeacherAiSettings,
  listTeacherAiModels,
  updateTeacherAiSettings,
} from "@/api/user";
import type { TeacherAiProvider, TeacherAiSettings } from "@/types/user";

const providers: Array<{ value: TeacherAiProvider; label: string }> = [
  { value: "doubao", label: "豆包" },
  { value: "deepseek", label: "DeepSeek" },
  { value: "glm", label: "GLM（智谱）" },
  { value: "kimi", label: "Kimi（月之暗面）" },
  { value: "custom", label: "自定义中转站（OpenAI 兼容）" },
];
const settings = reactive<TeacherAiSettings>({
  provider: "doubao",
  configured: false,
  apiKeyPreview: "",
  model: DEFAULT_DOUBAO_MODEL,
});
const form = reactive({
  provider: "doubao" as TeacherAiProvider,
  model: DEFAULT_DOUBAO_MODEL,
  apiKey: "",
  baseUrl: "",
});
const modelIds = ref(DOUBAO_MODEL_OPTIONS.map(({ value }) => String(value)));
const discovering = ref(false);
const loading = ref(true);
const saving = ref(false);
const clearing = ref(false);
const discoveryMessage = ref("");
let discoveryAttempt = 0;

const canReuseKey = computed(
  () =>
    settings.configured &&
    form.provider === settings.provider &&
    (form.provider !== "custom" ||
      form.baseUrl.trim().replace(/\/+$/, "") === settings.baseUrl)
);

function applySettings(next: TeacherAiSettings, keepModels = false) {
  const previousIds = modelIds.value;
  Object.assign(settings, next, { baseUrl: next.baseUrl || "" });
  Object.assign(form, {
    provider: next.provider,
    model: next.model,
    baseUrl: next.baseUrl || "",
    apiKey: "",
  });
  resetDiscovery();
  if (keepModels) modelIds.value = previousIds;
}

function resetDiscovery() {
  discoveryAttempt += 1;
  discovering.value = false;
  discoveryMessage.value = "";
  modelIds.value =
    form.provider === "doubao"
      ? DOUBAO_MODEL_OPTIONS.map(({ value }) => value)
      : [];
}

function changeProvider() {
  form.apiKey = "";
  form.baseUrl =
    form.provider === settings.provider ? settings.baseUrl || "" : "";
  form.model =
    form.provider === settings.provider
      ? settings.model
      : form.provider === "doubao"
      ? DEFAULT_DOUBAO_MODEL
      : "";
  resetDiscovery();
}

function onModelListOpen(open: boolean) {
  if (open && !modelIds.value.length && !discovering.value) void discoverModels();
}

async function discoverModels() {
  if (form.provider === "custom" && !form.baseUrl) {
    discoveryMessage.value = "请先填写中转站 Base URL。";
    return;
  }
  if (!form.apiKey && !canReuseKey.value) {
    discoveryMessage.value = "请先填写该服务的 API Key。";
    return;
  }
  const attempt = ++discoveryAttempt;
  discoveryMessage.value = "";
  discovering.value = true;
  try {
    const ids = await listTeacherAiModels({
      provider: form.provider,
      baseUrl: form.baseUrl || undefined,
      apiKey: form.apiKey || undefined,
    });
    if (attempt !== discoveryAttempt) return;
    modelIds.value = [...new Set(ids)];
    discoveryMessage.value = ids.length
      ? `已获取 ${modelIds.value.length} 个模型，也可以直接输入模型 ID。`
      : "未返回可用模型，请直接输入模型 ID。";
  } catch {
    if (attempt === discoveryAttempt) {
      discoveryMessage.value =
        "未获取到模型列表，请检查地址和 Key，或手动输入模型 ID。";
    }
  } finally {
    if (attempt === discoveryAttempt) discovering.value = false;
  }
}

async function saveSettings() {
  if (!form.model.trim()) return ElMessage.warning("请输入模型 ID");
  if (form.provider === "custom" && !form.baseUrl)
    return ElMessage.warning("请输入 Base URL");
  if (!form.apiKey && !canReuseKey.value) return ElMessage.warning("请输入该服务的 API Key");
  saving.value = true;
  try {
    applySettings(
      await updateTeacherAiSettings({
        provider: form.provider,
        model: form.model.trim(),
        apiKey: form.apiKey || undefined,
        baseUrl: form.baseUrl || undefined,
      }),
      true
    );
    ElMessage.success("AI 配置已保存");
  } finally {
    saving.value = false;
  }
}

async function clearSettings() {
  await ElMessageBox.confirm(
    "清除后需重新配置 API Key 才能使用当前模型。",
    "清除 AI Key",
    { type: "warning" }
  );
  clearing.value = true;
  try {
    applySettings(await clearTeacherAiSettings());
    ElMessage.success("AI Key 已清除");
  } finally {
    clearing.value = false;
  }
}

onMounted(async () => {
  try {
    applySettings(await getTeacherAiSettings());
  } finally {
    loading.value = false;
  }
});
</script>
<style scoped>
.ai-settings-page {
  min-height: 100%;
}

.settings-panel {
  max-width: 860px;
  margin-top: 16px;
  padding: 24px;
  border: 1px solid var(--app-glass-border, #e5e7eb);
  border-radius: 8px;
  background: var(--app-glass-bg-strong, #fff);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08);
  backdrop-filter: blur(14px);
}

.status-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.panel-title {
  margin: 0 0 6px;
  font-size: 18px;
  font-weight: 700;
  color: #111827;
}

.settings-form {
  margin-top: 24px;
}

.actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.model-actions {
  display: flex;
  gap: 8px;
  width: 100%;
  margin-top: 8px;
}

.model-actions .el-select {
  flex: 1;
  min-width: 0;
}

.model-select {
  width: 100%;
}

@media (max-width: 640px) {
  .settings-panel {
    padding: 16px;
  }

  .status-row {
    flex-direction: column;
  }
}
</style>
