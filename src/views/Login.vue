<template>
  <div
    class="login-page min-h-screen w-full flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8"
  >
    <!-- 主登录卡片 -->
    <div class="login-main-card">
      <!-- 左侧视频背景区域 -->
      <div class="login-left-section">
        <!-- 视频背景 -->
        <video class="video-background" autoplay muted loop playsinline>
          <source src="@/assets/video/ip.mp4" type="video/mp4" />
          您的浏览器不支持视频播放
        </video>

        <!-- 视频上方的内容覆盖层 -->
        <!-- <div class="video-overlay">
          <div class="logo-content">
            <div class="logo-text-content">
              <h1 class="logo-title">AI作业批改系统</h1>
              <p class="logo-description">
                智能化作业批改平台<br>提升教学效率，优化学习体验
              </p>
            </div>
          </div>
        </div> -->
      </div>

      <!-- 右侧登录表单区域 -->
      <div class="login-right-section">
        <div class="login-form-container">
          <!-- 表单标题 -->
          <div class="form-header">
            <h3 class="form-title">
              {{ isRegister ? "注册账户" : "用户登录" }}
            </h3>
            <p class="form-subtitle">
              {{ isRegister ? "创建您的账户" : "欢迎回来" }}
            </p>
          </div>

          <el-form
            ref="formRef"
            :model="form"
            :rules="rules"
            @submit.prevent="submitForm"
            class="mt-2"
          >
            <!-- 注册表单显示用户名字段 -->
            <el-form-item
              v-if="isRegister || (!isRegister && form.loginType === 'username')"
              label="用户名"
              prop="username"
            >
              <el-input
                v-model="form.username"
                placeholder="请输入用户名"
                class="!rounded"
              ></el-input>
            </el-form-item>

            <!-- 注册身份选择 -->
            <el-form-item v-if="isRegister" label="注册身份" prop="accountRole">
              <el-segmented
                v-model="form.accountRole"
                :options="[
                  { label: '学生', value: 'student' },
                  { label: '教师', value: 'teacher' }
                ]"
                class="w-full"
              />
            </el-form-item>

            <!-- 登录方式选择 -->
            <el-form-item v-if="!isRegister" label="登录方式" prop="loginType">
              <el-segmented 
                v-model="form.loginType" 
                :options="[
                  { label: '学号登录', value: 'studentId' },
                  { label: '用户名登录', value: 'username' }
                ]"
                @change="handleLoginTypeChange"
                class="w-full"
              />
            </el-form-item>

            <!-- 学号字段 -->
            <el-form-item v-if="!isRegister && form.loginType === 'studentId'" label="学号" prop="studentId">
              <el-input
                v-model="form.studentId"
                placeholder="请输入学号"
                class="!rounded"
              ></el-input>
            </el-form-item>

            <!-- 密码字段 -->
            <el-form-item label="密码" prop="password">
              <el-input
                v-model="form.password"
                placeholder="请输入密码"
                type="password"
                show-password
                class="!rounded"
              ></el-input>
            </el-form-item>

            <!-- 注册表单显示确认密码字段 -->
            <el-form-item
              v-if="isRegister"
              label="确认密码"
              prop="confirmPassword"
            >
              <el-input
                v-model="form.confirmPassword"
                placeholder="请再次输入密码"
                type="password"
                show-password
                class="!rounded"
              ></el-input>
            </el-form-item>

            <!-- 记住我选项 -->
            <el-form-item v-if="!isRegister">
              <div class="flex justify-between items-center w-full">
                <div class="flex items-center">
                  <el-checkbox v-model="form.rememberMe">记住我</el-checkbox>
                  <el-tooltip
                    content="勾选后30天内免登录，让您的学习更便捷"
                    placement="top"
                    effect="dark"
                  >
                    <el-icon class="ml-1 text-gray-400 cursor-help">
                      <QuestionFilled />
                    </el-icon>
                  </el-tooltip>
                </div>
                <a
                  href="#"
                  @click.prevent="handleForgotPassword"
                  class="text-blue-500 hover:text-blue-700 text-sm transition-colors"
                >
                  忘记密码?
                </a>
              </div>
            </el-form-item>

            <!-- 提交按钮 -->
            <el-form-item label-width="0px">
              <el-button
                class="login-submit"
                :class="{ 'login-submit--art': !isRegister && !loading }"
                type="primary"
                native-type="submit"
                :loading="loading"
              >
                <span :class="{ 'login-submit__label--hidden': !isRegister && !loading }">
                  {{ isRegister ? "注册" : "登录" }}
                </span>
              </el-button>
            </el-form-item>

            <!-- 错误信息 -->
            <div v-if="error" class="text-red-500 text-sm mb-4 text-center">
              {{ error }}
            </div>

            <!-- 切换登录/注册表单 -->
            <div class="text-center text-sm mt-4">
              <span v-if="isRegister">
                已有账号?
                <a href="#" @click.prevent="isRegister = false" class="text-blue-500 hover:text-blue-700 transition-colors">点击登录</a>
              </span>
              <span v-else>
                没有账号?
                <a href="#" @click.prevent="isRegister = true" class="text-blue-500 hover:text-blue-700 transition-colors">点击注册</a>
              </span>
            </div>
          </el-form>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useStore } from "vuex";
import { ElMessage } from "element-plus";
import { QuestionFilled } from "@element-plus/icons-vue";
import type { FormInstance, FormRules } from "element-plus";

// 路由实例
const router = useRouter();
const route = useRoute();

// Vuex store实例
const store = useStore();

// 表单引用
const formRef = ref<FormInstance>();

// 状态管理
const isRegister = ref(false);
const loading = ref(false);
const error = ref<string | null>(null);

// 表单数据
const form = reactive({
  username: "",
  studentId: "",
  password: "",
  confirmPassword: "",
  accountRole: "student",
  rememberMe: true, // 默认勾选记住密码
  loginType: "studentId", // 默认学号登录
});

// 校验密码是否一致
const validateConfirmPassword = (rule: any, value: string, callback: any) => {
  if (value !== form.password) {
    callback(new Error("两次输入的密码不一致"));
  } else {
    callback();
  }
};

// 表单校验规则
const rules = reactive<FormRules>({
  username: [{ required: true, message: "请输入用户名", trigger: "blur" }],
  studentId: [
    { required: true, message: "请输入学号", trigger: "blur" },
    { min: 2, max: 20, message: "学号长度应在2-20个字符之间", trigger: "blur" },
  ],
  accountRole: [
    { required: true, message: "请选择注册身份", trigger: "change" },
  ],
  password: [
    { required: true, message: "请输入密码", trigger: "blur" },
    { min: 6, message: "密码长度至少为6个字符", trigger: "blur" },
  ],
  confirmPassword: [
    { required: true, message: "请确认密码", trigger: "blur" },
    { validator: validateConfirmPassword, trigger: "blur" },
  ],
});

// 处理登录方式切换
const handleLoginTypeChange = (value: string) => {
  // 清空相应字段的值和错误信息
  if (value === 'studentId') {
    form.username = '';
  } else if (value === 'username') {
    form.studentId = '';
  }
  // 清除表单验证错误
  formRef.value?.clearValidate(['studentId', 'username']);
};

// 处理忘记密码
const handleForgotPassword = () => {
  ElMessage.info({
    message: "请联系管理员重置密码",
    duration: 3000,
    showClose: true,
  });
};

// 提交表单
const submitForm = async () => {
  if (!formRef.value) return;

  await formRef.value.validate(async (valid) => {
    if (valid) {
      loading.value = true;
      error.value = null;

      try {
        if (isRegister.value) {
          // 注册逻辑
          await store.dispatch("user/register", {
            username: form.username,
            password: form.password,
            confirmPassword: form.confirmPassword,
            role: form.accountRole,
          });

          ElMessage.success("注册成功");
        } else {
          // 登录逻辑 - 根据登录类型选择不同的字段
          const loginData = {
            usernameOrStudentId:
              form.loginType === 'username' ? form.username : form.studentId,
            password: form.password,
            rememberMe: form.rememberMe,
          };
          
          const loginResponse = await store.dispatch("user/login", loginData);

          ElMessage.success("登录成功");

          // 检查是否需要强制修改密码
          if (loginResponse.mustChangePassword) {
            // 跳转到强制修改密码页面，并保存原始跳转地址
            const redirectUrl =
              (route.query.redirect as string) || "/dashboard";
            router.push(
              `/force-change-password?redirect=${encodeURIComponent(
                redirectUrl
              )}`
            );
          } else {
            // 登录成功后跳转到dashboard，由权限控制逻辑根据角色自动分配
            router.push((route.query.redirect as string) || "/dashboard");
          }
        }
      } catch (err: any) {
        console.error("登录/注册失败:", err);
        error.value =
          err.message || (isRegister.value ? "注册失败" : "登录失败");
      } finally {
        loading.value = false;
      }
    }
  });
};

</script>

<style scoped>
/* 主登录卡片 */
.login-main-card {
  width: 100%;
  max-width: 900px;
  min-height: 500px;
  background: rgba(255, 255, 255, 0.68);
  border: 1px solid rgba(255, 255, 255, 0.58);
  border-radius: 20px;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.2);
  backdrop-filter: blur(18px);
  display: flex;
  overflow: hidden;
  animation: cardSlideIn 0.6s ease-out;
}

.login-page {
  position: relative;
  background:
    linear-gradient(135deg, rgba(15, 23, 42, 0.18), rgba(59, 130, 246, 0.16)),
    url("/picture.jpg") center / cover no-repeat fixed;
}

.login-page::before {
  content: "";
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.24);
  backdrop-filter: blur(1px);
}

.login-page > * {
  position: relative;
  z-index: 1;
}

@keyframes cardSlideIn {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 左侧视频背景区域 */
.login-left-section {
  flex: 1;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.28), rgba(15, 23, 42, 0.12)),
    url("/picture.jpg") center / cover no-repeat;
}

/* 视频背景 */
.video-background {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.92;
  z-index: 1;
}

/* 视频覆盖层 */
.video-overlay {
  position: relative;
  z-index: 2;
  background: rgba(0, 0, 0, 0.4); /* 半透明黑色遮罩 */
  backdrop-filter: blur(2px);
  border-radius: 15px;
  padding: 2rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.logo-content {
  text-align: center;
  color: white;
  position: relative;
  z-index: 1;
}

/* 移除了logo-image样式，因为现在使用视频背景 */

.logo-title {
  font-size: 1.8rem;
  font-weight: 700;
  margin: 0 0 1rem 0;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.logo-description {
  font-size: 1rem;
  opacity: 0.9;
  line-height: 1.6;
  margin: 0;
}

/* 右侧登录表单区域 */
.login-right-section {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 3rem 2rem;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(16px);
}

.login-form-container {
  width: 100%;
  max-width: 350px;
}

.form-header {
  text-align: center;
  margin-bottom: 2rem;
}

.form-title {
  font-size: 1.75rem;
  font-weight: 700;
  color: #1f2937;
  margin: 0 0 0.5rem 0;
}

.form-subtitle {
  color: #6b7280;
  font-size: 0.9rem;
  margin: 0;
}

/* 表单样式 */
.el-form-item {
  margin-bottom: 1.5rem;
}

 
.el-input :deep(.el-input__wrapper) {
  border-radius: 10px;
  border: 2px solid #e5e7eb;
  box-shadow: none;
  transition: all 0.3s ease;
  height: 48px;
}

.el-input :deep(.el-input__wrapper):hover {
  border-color: #667eea;
}

.el-input :deep(.el-input__wrapper.is-focus) {
  border-color: #667eea;
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.el-input :deep(.el-input__inner) {
  height: 44px;
  font-size: 0.95rem;
}

.login-submit {
  --el-button-bg-color: #183047;
  --el-button-border-color: #183047;
  --el-button-hover-bg-color: #244663;
  --el-button-hover-border-color: #244663;
  --el-button-active-bg-color: #112438;
  --el-button-active-border-color: #112438;
  --el-button-disabled-bg-color: #456078;
  --el-button-disabled-border-color: #456078;
  --el-button-outline-color: #244663;

  width: 100%;
  min-height: 46px;
  border-radius: 6px;
  font-size: 1rem;
  font-weight: 600;
  transition: background-color 150ms ease, border-color 150ms ease;
}

.login-submit--art {
  --el-button-bg-color: #06090f;
  --el-button-hover-bg-color: #06090f;
  --el-button-active-bg-color: #06090f;
  background-image: url("@/assets/login-button.png");
  background-repeat: no-repeat;
  background-position: center;
  background-size: contain;
  border: 0;
}

.login-submit--art:hover {
  filter: brightness(1.12);
}

.login-submit--art:active {
  filter: brightness(0.92);
}

.login-submit__label--hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.login-submit:focus-visible {
  outline: 2px solid var(--el-button-outline-color);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .login-submit {
    transition: none;
  }
}

/* 链接样式 */
a {
  color: #667eea;
  text-decoration: none;
  font-weight: 500;
  transition: color 0.3s ease;
}

a:hover {
  color: #5a67d8;
}

/* 响应式设计 */
@media (max-width: 768px) {
  .login-main-card {
    flex-direction: column;
    max-width: 400px;
    min-height: auto;
    margin: 1rem;
  }

  .login-left-section {
    min-height: 200px; /* 确保视频区域有最小高度 */
  }

  .login-right-section {
    padding: 2rem 1rem;
  }

  .video-overlay {
    padding: 1.5rem 1rem; /* 小屏幕时减少内边距 */
  }

  .logo-title {
    font-size: 1.5rem;
  }

  .logo-description {
    display: none; /* 小屏幕时隐藏描述文字 */
  }

  .form-title {
    font-size: 1.5rem;
  }
}

@media (max-width: 480px) {
  .login-main-card {
    margin: 0.5rem;
    border-radius: 15px;
  }

  .login-left-section,
  .login-right-section {
    padding: 1.5rem 1rem;
  }
}

/* 渐变背景动画 */
@keyframes gradient {
  0% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0% 50%;
  }
}

.bg-gradient-to-br {
  background-size: 400% 400%;
  animation: gradient 15s ease infinite;
}
</style>
