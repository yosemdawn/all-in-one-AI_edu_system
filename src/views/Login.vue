<template>
  <div class="vip-portal">
    <!-- 黑曜石建筑空间实景背景图 -->
    <div class="arch-bg-image" aria-hidden="true"></div>
    <!-- 边缘暗角与光影融合遮罩，保证卡片文字清晰度 -->
    <div class="arch-vignette" aria-hidden="true"></div>

    <!-- CNC 倒角拉丝黑钛实体卡 -->
    <div class="titanium-shell">
      <div class="titanium-card">
        <!-- 侧边微雕巴黎钉纹装饰条 -->
        <div class="guilloche-edge guilloche-edge--left" aria-hidden="true"></div>
        <div class="guilloche-edge guilloche-edge--right" aria-hidden="true"></div>

        <!-- 顶部内嵌细线装饰框 -->
        <div class="inner-frame" aria-hidden="true"></div>

        <!-- 极简几何金属徽记 -->
        <header class="crest-header">
          <div class="crest-seal" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none" class="crest-svg">
              <defs>
                <linearGradient id="champagneGold" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#f3deb3" />
                  <stop offset="50%" stop-color="#c6a363" />
                  <stop offset="100%" stop-color="#7c602e" />
                </linearGradient>
              </defs>
              <polygon
                points="32,4 52,12 60,32 52,52 32,60 12,52 4,32 12,12"
                stroke="url(#champagneGold)"
                stroke-width="1.2"
              />
              <polygon
                points="32,12 52,32 32,52 12,32"
                stroke="url(#champagneGold)"
                stroke-width="1"
                stroke-opacity="0.7"
              />
              <path
                d="M32 20L34.2 29.8L44 32L34.2 34.2L32 44L29.8 34.2L20 32L29.8 29.8L32 20Z"
                fill="url(#champagneGold)"
              />
            </svg>
          </div>

          <h1 class="system-title">AI作业批改系统</h1>
          <p class="system-subtitle">PRIVATE CLIENT PORTAL · 专属授权通道</p>
          <div class="auth-badge">
            <span class="auth-line"></span>
            <span class="auth-text">{{ isRegister ? "MEMBER ENROLLMENT" : "AUTHORIZED ACCESS ONLY" }}</span>
            <span class="auth-line"></span>
          </div>
        </header>

        <!-- 表单交互区 -->
        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          @submit.prevent="submitForm"
          class="bespoke-form"
        >
          <el-form-item v-if="!isRegister" class="seg-item">
            <el-segmented
              v-model="form.loginType"
              :options="[
                { label: '学号登录', value: 'studentId' },
                { label: '用户名登录', value: 'username' },
              ]"
              block
              @change="handleLoginTypeChange"
            />
          </el-form-item>

          <el-form-item v-if="isRegister" label="席位身份" prop="accountRole">
            <el-segmented
              v-model="form.accountRole"
              :options="[
                { label: '学生席位', value: 'student' },
                { label: '教师席位', value: 'teacher' },
              ]"
              block
            />
          </el-form-item>

          <el-form-item
            v-if="isRegister || form.loginType === 'username'"
            label="专属用户名"
            prop="username"
          >
            <el-input v-model="form.username" placeholder="请输入专属授权用户名" size="large">
              <template #prefix>
                <el-icon class="field-icon"><Key /></el-icon>
              </template>
            </el-input>
          </el-form-item>

          <el-form-item
            v-if="!isRegister && form.loginType === 'studentId'"
            label="学号 / 专属凭证"
            prop="studentId"
          >
            <el-input v-model="form.studentId" placeholder="请输入专属授权凭证" size="large">
              <template #prefix>
                <el-icon class="field-icon"><Key /></el-icon>
              </template>
            </el-input>
          </el-form-item>

          <el-form-item label="访问密钥" prop="password">
            <el-input
              v-model="form.password"
              type="password"
              placeholder="请输入访问密码"
              size="large"
              show-password
            />
          </el-form-item>

          <el-form-item v-if="isRegister" label="确认访问密钥" prop="confirmPassword">
            <el-input
              v-model="form.confirmPassword"
              type="password"
              placeholder="请再次输入访问密码"
              size="large"
              show-password
            />
          </el-form-item>

          <div v-if="!isRegister" class="form-meta">
            <div class="remember-wrap">
              <el-checkbox v-model="form.rememberMe">保持专属会话 (30天)</el-checkbox>
              <el-tooltip content="勾选后 30 天内免重复验证身份" placement="top">
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </div>
            <a href="#" class="gold-link" @click.prevent="handleForgotPassword">重置凭证</a>
          </div>

          <el-button
            class="titanium-btn"
            native-type="submit"
            :loading="loading"
          >
            <span class="btn-corner btn-corner--tl" aria-hidden="true"></span>
            <span class="btn-corner btn-corner--tr" aria-hidden="true"></span>
            <span class="btn-corner btn-corner--bl" aria-hidden="true"></span>
            <span class="btn-corner btn-corner--br" aria-hidden="true"></span>
            <span class="btn-label">{{ isRegister ? "确认开通专属席位" : "验证并进入工作台" }}</span>
          </el-button>

          <div v-if="error" class="form-error" role="alert">{{ error }}</div>

          <div class="form-footer-link">
            <template v-if="isRegister">
              已有授权席位？<a href="#" class="gold-link underline" @click.prevent="isRegister = false">返回验证通道</a>
            </template>
            <template v-else>
              <a href="#" class="gold-link underline" @click.prevent="isRegister = true">联系专属顾问开通席位</a>
            </template>
          </div>
        </el-form>
      </div>
    </div>

    <footer class="portal-copyright">
      © AI作业批改系统 · 专属授权通道 · AUTHORIZED PRIVATE ACCESS ONLY
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useStore } from "vuex";
import { ElMessage } from "element-plus";
import { QuestionFilled, Key } from "@element-plus/icons-vue";
import type { FormInstance, FormRules } from "element-plus";

const router = useRouter();
const route = useRoute();
const store = useStore();

const formRef = ref<FormInstance>();

const isRegister = ref(false);
const loading = ref(false);
const error = ref<string | null>(null);

const form = reactive({
  username: "",
  studentId: "",
  password: "",
  confirmPassword: "",
  accountRole: "student",
  rememberMe: true,
  loginType: "studentId",
});

const validateConfirmPassword = (_rule: any, value: string, callback: any) => {
  if (value !== form.password) {
    callback(new Error("两次输入的访问密钥不一致"));
  } else {
    callback();
  }
};

const rules = reactive<FormRules>({
  username: [{ required: true, message: "请输入专属授权用户名", trigger: "blur" }],
  studentId: [
    { required: true, message: "请输入专属授权凭证", trigger: "blur" },
    { min: 2, max: 20, message: "凭证长度应在 2-20 个字符之间", trigger: "blur" },
  ],
  accountRole: [{ required: true, message: "请选择席位身份", trigger: "change" }],
  password: [
    { required: true, message: "请输入访问密码", trigger: "blur" },
    { min: 6, message: "访问密钥长度至少为 6 个字符", trigger: "blur" },
  ],
  confirmPassword: [
    { required: true, message: "请确认访问密钥", trigger: "blur" },
    { validator: validateConfirmPassword, trigger: "blur" },
  ],
});

const handleLoginTypeChange = (value: string) => {
  if (value === "studentId") {
    form.username = "";
  } else if (value === "username") {
    form.studentId = "";
  }
  formRef.value?.clearValidate(["studentId", "username"]);
};

const handleForgotPassword = () => {
  ElMessage.info({ message: "请联系专属顾问或管理员重置访问密钥", duration: 3000, showClose: true });
};

const submitForm = async () => {
  if (!formRef.value) return;

  await formRef.value.validate(async (valid) => {
    if (!valid) return;
    loading.value = true;
    error.value = null;

    try {
      if (isRegister.value) {
        await store.dispatch("user/register", {
          username: form.username,
          password: form.password,
          confirmPassword: form.confirmPassword,
          role: form.accountRole,
        });
        ElMessage.success("专属席位开通成功");
      } else {
        const loginData = {
          usernameOrStudentId: form.loginType === "username" ? form.username : form.studentId,
          password: form.password,
          rememberMe: form.rememberMe,
        };
        const loginResponse = await store.dispatch("user/login", loginData);
        ElMessage.success("身份验证通过");

        if (loginResponse.mustChangePassword) {
          const redirectUrl = (route.query.redirect as string) || "/dashboard";
          router.push(`/force-change-password?redirect=${encodeURIComponent(redirectUrl)}`);
        } else {
          router.push((route.query.redirect as string) || "/dashboard");
        }
      }
    } catch (err: any) {
      console.error("登录/注册失败:", err);
      error.value = err.message || (isRegister.value ? "开通失败" : "身份验证失败");
    } finally {
      loading.value = false;
    }
  });
};
</script>

<style scoped>
.vip-portal {
  --champagne: #d4b679;
  --champagne-light: #f0dcb0;
  --text-main: #f2efe9;
  --text-sub: #9a958c;

  position: relative;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 36px 16px;
  overflow: hidden;
  background-color: #08090b;
  color: var(--text-main);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}

/* 黑曜石建筑大理石背景图 */
.arch-bg-image {
  position: absolute;
  inset: 0;
  background-image: url("@/assets/image/Gemini_Generated_Image_0ed180728f1b56a6.jpeg");
  background-size: cover;
  background-position: center center;
  background-repeat: no-repeat;
  pointer-events: none;
}

/* 轻微四周暗角与底部地面过渡，增强空间纵深 */
.arch-vignette {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 45%, transparent 32%, rgba(5, 6, 8, 0.55) 100%),
    linear-gradient(180deg, rgba(6, 7, 9, 0.18) 0%, transparent 30%, rgba(5, 6, 8, 0.62) 100%);
  pointer-events: none;
}

/* 外层金属切角边框壳 */
.titanium-shell {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 470px;
  padding: 2px;
  background: linear-gradient(
    145deg,
    #f0dcb0 0%,
    #9c7d44 25%,
    #3d3528 50%,
    #b69456 78%,
    #e8d09e 100%
  );
  clip-path: polygon(
    18px 0%,
    calc(100% - 18px) 0%,
    100% 18px,
    100% calc(100% - 18px),
    calc(100% - 18px) 100%,
    18px 100%,
    0% calc(100% - 18px),
    0% 18px
  );
  filter: drop-shadow(0 38px 70px rgba(0, 0, 0, 0.92));
  animation: cardReveal 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
}

/* 黑钛主体卡片 */
.titanium-card {
  position: relative;
  padding: 42px 44px 36px;
  background:
    radial-gradient(circle at 50% 0%, rgba(212, 182, 121, 0.12) 0%, transparent 55%),
    repeating-linear-gradient(
      0deg,
      rgba(255, 255, 255, 0.012) 0px,
      rgba(255, 255, 255, 0.012) 1px,
      transparent 1px,
      transparent 3px
    ),
    linear-gradient(175deg, rgba(27, 29, 34, 0.96) 0%, rgba(18, 19, 22, 0.97) 48%, rgba(13, 14, 17, 0.98) 100%);
  backdrop-filter: blur(12px);
  clip-path: polygon(
    17px 0%,
    calc(100% - 17px) 0%,
    100% 17px,
    100% calc(100% - 17px),
    calc(100% - 17px) 100%,
    17px 100%,
    0% calc(100% - 17px),
    0% 17px
  );
}

.inner-frame {
  position: absolute;
  inset: 10px;
  border: 1px solid rgba(212, 182, 121, 0.24);
  pointer-events: none;
}

.guilloche-edge {
  position: absolute;
  top: 28px;
  bottom: 28px;
  width: 5px;
  background-image: radial-gradient(rgba(212, 182, 121, 0.35) 1px, transparent 1px);
  background-size: 3px 3px;
  opacity: 0.65;
  pointer-events: none;
}
.guilloche-edge--left {
  left: 3px;
}
.guilloche-edge--right {
  right: 3px;
}

.crest-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: 26px;
}

.crest-seal {
  width: 52px;
  height: 52px;
  margin-bottom: 14px;
  filter: drop-shadow(0 0 14px rgba(212, 182, 121, 0.28));
}
.crest-svg {
  width: 100%;
  height: 100%;
}

.system-title {
  margin: 0 0 8px;
  font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
  font-size: 29px;
  font-weight: 600;
  letter-spacing: 3px;
  background: linear-gradient(180deg, #fff5dc 0%, #d4b679 65%, #a88746 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.system-subtitle {
  margin: 0 0 10px;
  font-size: 11px;
  letter-spacing: 2.2px;
  color: #c7bba4;
}

.auth-badge {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  justify-content: center;
}
.auth-line {
  height: 1px;
  width: 42px;
  background: linear-gradient(90deg, transparent, rgba(212, 182, 121, 0.45), transparent);
}
.auth-text {
  font-size: 9px;
  letter-spacing: 2.8px;
  color: var(--text-sub);
}

.bespoke-form :deep(.el-form-item) {
  margin-bottom: 18px;
}
.bespoke-form :deep(.el-form-item__label) {
  padding-bottom: 6px;
  font-size: 12px;
  letter-spacing: 1.2px;
  color: #cec5b4;
}

.bespoke-form :deep(.el-segmented) {
  --el-segmented-bg-color: rgba(8, 9, 11, 0.85);
  --el-segmented-item-selected-bg-color: linear-gradient(180deg, #2b2720 0%, #181613 100%);
  --el-segmented-item-selected-color: #f3deb3;
  --el-segmented-color: #8f897e;
  --el-segmented-item-hover-bg-color: rgba(255, 255, 255, 0.04);
  width: 100%;
  padding: 3px;
  border-radius: 999px;
  border: 1px solid rgba(212, 182, 121, 0.25);
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.65);
  min-height: 40px;
}
.bespoke-form :deep(.el-segmented__item-selected) {
  border-radius: 999px;
  border: 1px solid rgba(212, 182, 121, 0.65);
  box-shadow: 0 2px 10px rgba(212, 182, 121, 0.18);
  font-weight: 500;
}

.bespoke-form :deep(.el-input__wrapper) {
  height: 46px;
  border-radius: 4px;
  background: rgba(9, 10, 13, 0.78);
  box-shadow:
    0 0 0 1px rgba(212, 182, 121, 0.26) inset,
    inset 0 2px 6px rgba(0, 0, 0, 0.55);
  transition: box-shadow 0.2s ease, background-color 0.2s ease;
}
.bespoke-form :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px rgba(212, 182, 121, 0.55) inset;
}
.bespoke-form :deep(.el-input__wrapper.is-focus) {
  background: rgba(14, 16, 20, 0.95);
  box-shadow:
    0 0 0 1px var(--champagne) inset,
    0 0 0 3px rgba(212, 182, 121, 0.12);
}
.bespoke-form :deep(.el-input__inner) {
  color: var(--text-main);
  font-size: 13.5px;
  letter-spacing: 0.5px;
}
.bespoke-form :deep(.el-input__inner::placeholder) {
  color: #656159;
}
.field-icon {
  color: var(--champagne);
  font-size: 15px;
}

.form-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 2px 0 22px;
}
.remember-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
}
.bespoke-form :deep(.el-checkbox__label) {
  font-size: 12px;
  color: #a8a194;
}
.bespoke-form :deep(.el-checkbox__inner) {
  background: rgba(10, 11, 14, 0.8);
  border-color: rgba(212, 182, 121, 0.4);
}
.bespoke-form :deep(.el-checkbox__input.is-checked .el-checkbox__inner) {
  background: var(--champagne);
  border-color: var(--champagne);
}
.bespoke-form :deep(.el-checkbox__input.is-checked + .el-checkbox__label) {
  color: var(--champagne-light);
}
.tip-icon {
  color: #6e695f;
  font-size: 13px;
  cursor: help;
}

.gold-link {
  color: #c9b282;
  text-decoration: none;
  font-size: 12px;
  letter-spacing: 0.5px;
  transition: color 0.2s ease;
}
.gold-link:hover {
  color: var(--champagne-light);
}
.gold-link.underline {
  border-bottom: 1px solid rgba(212, 182, 121, 0.45);
  padding-bottom: 2px;
}

.titanium-btn {
  position: relative;
  width: 100%;
  height: 50px;
  border-radius: 5px;
  border: 1px solid rgba(212, 182, 121, 0.72);
  background: linear-gradient(180deg, #2a2c32 0%, #17181c 52%, #101114 100%);
  box-shadow:
    0 10px 24px rgba(0, 0, 0, 0.65),
    inset 0 1px 0 rgba(240, 220, 176, 0.32);
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}
.titanium-btn:hover {
  transform: translateY(-1px);
  border-color: var(--champagne-light);
  background: linear-gradient(180deg, #32343b 0%, #1c1d22 52%, #131418 100%);
  box-shadow:
    0 14px 30px rgba(0, 0, 0, 0.75),
    0 0 18px rgba(212, 182, 121, 0.16),
    inset 0 1px 0 rgba(240, 220, 176, 0.48);
}
.titanium-btn:active {
  transform: translateY(0);
}
.btn-label {
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 3px;
  color: #f3e4c3;
}

.btn-corner {
  position: absolute;
  width: 6px;
  height: 6px;
  border-color: var(--champagne);
  border-style: solid;
  opacity: 0.75;
}
.btn-corner--tl {
  top: 3px;
  left: 3px;
  border-width: 1px 0 0 1px;
}
.btn-corner--tr {
  top: 3px;
  right: 3px;
  border-width: 1px 1px 0 0;
}
.btn-corner--bl {
  bottom: 3px;
  left: 3px;
  border-width: 0 0 1px 1px;
}
.btn-corner--br {
  bottom: 3px;
  right: 3px;
  border-width: 0 1px 1px 0;
}

.form-error {
  margin-top: 14px;
  text-align: center;
  font-size: 12px;
  color: #f87171;
}

.form-footer-link {
  margin-top: 20px;
  text-align: center;
  font-size: 12px;
  color: var(--text-sub);
}

.portal-copyright {
  position: relative;
  z-index: 2;
  margin-top: 24px;
  font-size: 11px;
  letter-spacing: 1.8px;
  color: #9e9688;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
  text-align: center;
}

@keyframes cardReveal {
  from {
    opacity: 0;
    transform: translateY(16px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (max-width: 520px) {
  .titanium-card {
    padding: 34px 24px 28px;
  }
  .system-title {
    font-size: 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .titanium-shell {
    animation: none;
  }
}
</style>
