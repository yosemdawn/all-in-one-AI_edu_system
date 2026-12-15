<template>
  <div class="login-page">
    <div class="bg-orb bg-orb--a" aria-hidden="true"></div>
    <div class="bg-orb bg-orb--b" aria-hidden="true"></div>
    <div class="bg-grid" aria-hidden="true"></div>

    <div class="login-card">
      <!-- 左侧品牌区 -->
      <section class="brand-panel">
        <header class="brand-head">
          <img src="@/assets/image/mini_logo.jpeg" alt="" class="brand-logo" />
          <span class="brand-name">AI作业批改系统</span>
        </header>

        <div class="hero">
          <div class="hero-glow" aria-hidden="true"></div>
          <svg class="hero-img" viewBox="0 0 200 200" role="img" aria-label="AI 智能批改">
            <defs>
              <linearGradient id="heroPaper" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#ffffff" />
                <stop offset="1" stop-color="#dbe7ff" />
              </linearGradient>
              <linearGradient id="heroGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#f5d77a" />
                <stop offset="1" stop-color="#b8860b" />
              </linearGradient>
              <linearGradient id="heroBlue" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#38bdf8" />
                <stop offset="1" stop-color="#1d4ed8" />
              </linearGradient>
            </defs>
            <g stroke="#93c5fd" stroke-width="1.5" fill="none" opacity=".7">
              <path d="M30 70h22l8 8" /><path d="M30 130h22l8-8" />
              <path d="M170 70h-22l-8 8" /><path d="M170 130h-22l-8-8" />
            </g>
            <g fill="#38bdf8"><circle cx="30" cy="70" r="3" /><circle cx="30" cy="130" r="3" /><circle cx="170" cy="70" r="3" /><circle cx="170" cy="130" r="3" /></g>
            <rect x="62" y="42" width="76" height="100" rx="10" fill="url(#heroPaper)" stroke="#bfdbfe" />
            <rect x="74" y="58" width="30" height="6" rx="3" fill="url(#heroBlue)" />
            <rect x="74" y="72" width="52" height="4" rx="2" fill="#93c5fd" />
            <rect x="74" y="82" width="44" height="4" rx="2" fill="#93c5fd" />
            <path d="M80 110l12 12 26-28" fill="none" stroke="url(#heroBlue)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
            <g transform="rotate(40 140 120)">
              <rect x="134" y="92" width="12" height="50" rx="5" fill="url(#heroGold)" />
              <path d="M134 142h12l-6 12z" fill="#1e293b" />
            </g>
            <path d="M100 156l4 8 8 2-8 2-4 8-4-8-8-2 8-2z" fill="url(#heroGold)" />
          </svg>
        </div>

        <div class="brand-copy">
          <h1 class="brand-title">智慧批改<span class="gold">·</span>因材施教</h1>
          <p class="brand-desc">以 AI 之力，让每一份作业都被认真对待</p>
          <ul class="brand-tags">
            <li>秒级批改</li>
            <li>学情洞察</li>
            <li>安全可信</li>
          </ul>
        </div>
      </section>

      <!-- 右侧表单区 -->
      <section class="form-panel">
        <div class="form-header">
          <p class="form-eyebrow">{{ isRegister ? "CREATE ACCOUNT" : "WELCOME BACK" }}</p>
          <h2 class="form-title">{{ isRegister ? "注册账户" : "欢迎登录" }}</h2>
          <p class="form-subtitle">
            {{ isRegister ? "开启您的智慧教学之旅" : "请使用您的账号登录系统" }}
          </p>
        </div>

        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          @submit.prevent="submitForm"
          class="lux-form"
        >
          <el-form-item v-if="!isRegister" label="登录方式">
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

          <el-form-item v-if="isRegister" label="注册身份" prop="accountRole">
            <el-segmented
              v-model="form.accountRole"
              :options="[
                { label: '学生', value: 'student' },
                { label: '教师', value: 'teacher' },
              ]"
              block
            />
          </el-form-item>

          <el-form-item
            v-if="isRegister || form.loginType === 'username'"
            label="用户名"
            prop="username"
          >
            <el-input v-model="form.username" placeholder="请输入用户名" size="large" />
          </el-form-item>

          <el-form-item
            v-if="!isRegister && form.loginType === 'studentId'"
            label="学号"
            prop="studentId"
          >
            <el-input v-model="form.studentId" placeholder="请输入学号" size="large" />
          </el-form-item>

          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              type="password"
              placeholder="请输入密码"
              size="large"
              show-password
            />
          </el-form-item>

          <el-form-item v-if="isRegister" label="确认密码" prop="confirmPassword">
            <el-input
              v-model="form.confirmPassword"
              type="password"
              placeholder="请再次输入密码"
              size="large"
              show-password
            />
          </el-form-item>

          <div v-if="!isRegister" class="form-row">
            <div class="remember">
              <el-checkbox v-model="form.rememberMe">记住我</el-checkbox>
              <el-tooltip content="勾选后30天内免登录，让您的学习更便捷" placement="top">
                <el-icon class="help-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </div>
            <a href="#" class="lux-link" @click.prevent="handleForgotPassword">忘记密码?</a>
          </div>

          <el-button
            class="login-submit"
            :class="{ 'login-submit--art': !isRegister && !loading }"
            native-type="submit"
            :loading="loading"
          >
            <span :class="{ 'sr-only': !isRegister && !loading }">
              {{ isRegister ? "注 册" : "登 录" }}
            </span>
          </el-button>

          <div v-if="error" class="form-error" role="alert">{{ error }}</div>

          <div class="form-switch">
            <template v-if="isRegister">
              已有账号？<a href="#" class="lux-link" @click.prevent="isRegister = false">立即登录</a>
            </template>
            <template v-else>
              还没有账号？<a href="#" class="lux-link" @click.prevent="isRegister = true">立即注册</a>
            </template>
          </div>
        </el-form>
      </section>
    </div>

    <footer class="page-foot">© AI作业批改系统 · 让教育更有温度</footer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useStore } from "vuex";
import { ElMessage } from "element-plus";
import { QuestionFilled } from "@element-plus/icons-vue";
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
    callback(new Error("两次输入的密码不一致"));
  } else {
    callback();
  }
};

const rules = reactive<FormRules>({
  username: [{ required: true, message: "请输入用户名", trigger: "blur" }],
  studentId: [
    { required: true, message: "请输入学号", trigger: "blur" },
    { min: 2, max: 20, message: "学号长度应在2-20个字符之间", trigger: "blur" },
  ],
  accountRole: [{ required: true, message: "请选择注册身份", trigger: "change" }],
  password: [
    { required: true, message: "请输入密码", trigger: "blur" },
    { min: 6, message: "密码长度至少为6个字符", trigger: "blur" },
  ],
  confirmPassword: [
    { required: true, message: "请确认密码", trigger: "blur" },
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
  ElMessage.info({ message: "请联系管理员重置密码", duration: 3000, showClose: true });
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
        ElMessage.success("注册成功");
      } else {
        const loginData = {
          usernameOrStudentId: form.loginType === "username" ? form.username : form.studentId,
          password: form.password,
          rememberMe: form.rememberMe,
        };
        const loginResponse = await store.dispatch("user/login", loginData);
        ElMessage.success("登录成功");

        if (loginResponse.mustChangePassword) {
          const redirectUrl = (route.query.redirect as string) || "/dashboard";
          router.push(`/force-change-password?redirect=${encodeURIComponent(redirectUrl)}`);
        } else {
          router.push((route.query.redirect as string) || "/dashboard");
        }
      }
    } catch (err: any) {
      console.error("登录/注册失败:", err);
      error.value = err.message || (isRegister.value ? "注册失败" : "登录失败");
    } finally {
      loading.value = false;
    }
  });
};
</script>

<style scoped>
.login-page {
  --gold: #d4b26a;
  --gold-soft: rgba(212, 178, 106, 0.35);
  --ink: #0b1220;
  --text: #e8edf6;
  --muted: #8b97ad;
  position: relative;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 16px;
  overflow: hidden;
  background: radial-gradient(1200px 700px at 15% 10%, #13284d 0%, transparent 60%),
    radial-gradient(900px 600px at 90% 90%, #2a1f0e 0%, transparent 55%),
    linear-gradient(160deg, #070b14 0%, #0b1428 55%, #05070d 100%);
  color: var(--text);
}

.bg-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  pointer-events: none;
}
.bg-orb--a { width: 420px; height: 420px; top: -120px; left: -80px; background: rgba(37, 99, 235, 0.35); }
.bg-orb--b { width: 360px; height: 360px; bottom: -120px; right: -60px; background: rgba(212, 178, 106, 0.18); }
.bg-grid {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%);
  pointer-events: none;
}

.login-card {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1.05fr 1fr;
  width: 100%;
  max-width: 1040px;
  min-height: 600px;
  border-radius: 24px;
  overflow: hidden;
  background: rgba(12, 18, 32, 0.72);
  border: 1px solid var(--gold-soft);
  box-shadow: 0 40px 90px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(20px);
  animation: rise 0.7s cubic-bezier(.2,.8,.2,1) both;
}

/* 左侧 */
.brand-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 36px 40px;
  background: linear-gradient(165deg, #0f2147 0%, #0a1630 60%, #08101f 100%);
  border-right: 1px solid var(--gold-soft);
}
.brand-head { display: flex; align-items: center; gap: 10px; }
.brand-logo { width: 32px; height: 32px; border-radius: 8px; object-fit: cover; }
.brand-name { font-size: 15px; font-weight: 700; letter-spacing: 2px; color: var(--text); }

.hero { position: relative; flex: 1; display: flex; align-items: center; justify-content: center; }
.hero-glow {
  position: absolute;
  width: 70%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(56, 189, 248, 0.35), transparent 65%);
  filter: blur(20px);
}
.hero-img {
  position: relative;
  width: 72%;
  max-width: 340px;
  aspect-ratio: 1;
  object-fit: contain;
  padding: 9%;
  box-sizing: border-box;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #ffffff 0%, #f3f7ff 55%, #dbe7ff 100%);
  border: 1px solid rgba(212, 175, 55, 0.55);
  box-shadow:
    0 0 0 10px rgba(212, 175, 55, 0.08),
    0 0 0 11px rgba(212, 175, 55, 0.35),
    0 0 60px rgba(56, 189, 248, 0.35),
    0 30px 60px rgba(0, 0, 0, 0.45),
    inset 0 -12px 30px rgba(37, 99, 235, 0.12);
  animation: float 6s ease-in-out infinite;
}

.brand-title { font-size: 28px; font-weight: 800; letter-spacing: 3px; margin: 0 0 8px; color: #fff; }
.gold { color: var(--gold); margin: 0 6px; }
.brand-desc { margin: 0 0 18px; color: var(--muted); font-size: 14px; letter-spacing: 1px; }
.brand-tags { display: flex; gap: 10px; padding: 0; margin: 0; list-style: none; }
.brand-tags li {
  padding: 5px 12px;
  font-size: 12px;
  color: var(--gold);
  border: 1px solid var(--gold-soft);
  border-radius: 999px;
  background: rgba(212, 178, 106, 0.06);
}

/* 右侧 */
.form-panel { display: flex; flex-direction: column; justify-content: center; padding: 48px 56px; }
.form-header { margin-bottom: 24px; }
.form-eyebrow { margin: 0 0 8px; font-size: 12px; letter-spacing: 4px; color: var(--gold); }
.form-title { margin: 0 0 8px; font-size: 30px; font-weight: 800; color: #fff; letter-spacing: 2px; }
.form-subtitle { margin: 0; font-size: 14px; color: var(--muted); }

.lux-form :deep(.el-form-item__label) { color: #c3cbd9; font-size: 13px; letter-spacing: 1px; }
.lux-form :deep(.el-input__wrapper) {
  height: 48px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.04);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12) inset;
  transition: box-shadow 0.2s, background 0.2s;
}
.lux-form :deep(.el-input__wrapper:hover) { box-shadow: 0 0 0 1px var(--gold-soft) inset; }
.lux-form :deep(.el-input__wrapper.is-focus) {
  background: rgba(255, 255, 255, 0.07);
  box-shadow: 0 0 0 1px var(--gold) inset, 0 0 0 4px rgba(212, 178, 106, 0.12);
}
.lux-form :deep(.el-input__inner) { color: var(--text); }
.lux-form :deep(.el-input__inner::placeholder) { color: #5f6b80; }

.lux-form :deep(.el-segmented) {
  --el-segmented-bg-color: rgba(255, 255, 255, 0.05);
  --el-segmented-item-selected-bg-color: var(--gold);
  --el-segmented-item-selected-color: #1a1306;
  --el-segmented-color: #c3cbd9;
  --el-segmented-item-hover-bg-color: rgba(255, 255, 255, 0.08);
  padding: 4px;
  border-radius: 10px;
  min-height: 42px;
}
.lux-form :deep(.el-segmented__item-selected) { border-radius: 8px; }

.form-row { display: flex; justify-content: space-between; align-items: center; margin: -4px 0 20px; }
.remember { display: flex; align-items: center; gap: 4px; }
.lux-form :deep(.el-checkbox__label) { color: #c3cbd9; }
.lux-form :deep(.el-checkbox__input.is-checked .el-checkbox__inner) { background: var(--gold); border-color: var(--gold); }
.lux-form :deep(.el-checkbox__input.is-checked + .el-checkbox__label) { color: var(--gold); }
.help-icon { color: #5f6b80; cursor: help; }

.lux-link { color: var(--gold); text-decoration: none; font-size: 13px; transition: color 0.2s; }
.lux-link:hover { color: #f1d595; }

.login-submit {
  width: 100%;
  height: 56px;
  border: 1px solid var(--gold);
  border-radius: 10px;
  font-size: 16px;
  letter-spacing: 6px;
  color: #f5e3b5;
  background: linear-gradient(180deg, #1c2333, #0d121c);
  transition: transform 0.2s, box-shadow 0.2s, filter 0.2s;
}
.login-submit:hover {
  transform: translateY(-2px);
  color: #fff;
  box-shadow: 0 12px 28px rgba(212, 178, 106, 0.25);
  background: linear-gradient(180deg, #232b3d, #10151f);
  border-color: #f1d595;
}
.login-submit--art {
  border: none;
  background: url("@/assets/login-button.png") center / 100% 100% no-repeat;
}
.login-submit--art:hover { background: url("@/assets/login-button.png") center / 100% 100% no-repeat; filter: brightness(1.12); }
.login-submit:focus-visible { outline: 2px solid var(--gold); outline-offset: 3px; }

.sr-only {
  position: absolute; width: 1px; height: 1px; overflow: hidden;
  clip: rect(0 0 0 0); white-space: nowrap;
}

.form-error { margin-top: 14px; text-align: center; font-size: 13px; color: #f87171; }
.form-switch { margin-top: 22px; text-align: center; font-size: 13px; color: var(--muted); }

.page-foot { position: relative; z-index: 1; margin-top: 24px; font-size: 12px; color: #4b5668; letter-spacing: 1px; }

@keyframes rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
@keyframes float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }

@media (max-width: 992px) {
  .form-panel { padding: 40px 36px; }
}
@media (max-width: 768px) {
  .login-card { grid-template-columns: 1fr; min-height: auto; }
  .brand-panel { border-right: none; border-bottom: 1px solid var(--gold-soft); padding: 24px; }
  .hero { padding: 12px 0; }
  .hero-img { width: 48%; }
  .brand-title { font-size: 22px; }
  .brand-tags { display: none; }
}
@media (max-width: 480px) {
  .login-page { padding: 16px 10px; }
  .form-panel { padding: 28px 20px; }
  .form-title { font-size: 24px; }
  .brand-desc { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .login-card, .hero-img { animation: none; }
  .login-submit { transition: none; }
  .login-submit:hover { transform: none; }
}
</style>
