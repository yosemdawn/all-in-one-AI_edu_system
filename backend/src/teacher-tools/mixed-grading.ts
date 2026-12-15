import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { join } from 'node:path';

export function runMixedGrader(action: 'configure' | 'recognize' | 'grade', data: Record<string, unknown>) {
  if (!['DeepSeek', '豆包', 'saved'].includes(String(data.provider)) ||
      typeof data.key !== 'string' || !data.key.trim() ||
      typeof data.model !== 'string' || !data.model.trim()) {
    throw new BadRequestException('请填写模型服务、模型名称和 API Key');
  }
  return new Promise((resolve, reject) => {
    const child = execFile(process.platform === 'win32' ? 'python' : 'python3',
      ['-X', 'utf8', '-B', join(process.cwd(), 'scripts/mixed_grader/worker.py'), action],
      { timeout: action === 'configure' ? 110000 : action === 'recognize' ? 390000 : 200000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error) {
          const stage = { configure: '规则解析', recognize: '答题卡识别', grade: '评分' }[action];
          const message = error.killed ? '模型响应超时，请稍后重试' : '批改进程异常，请联系管理员';
          return reject(new ServiceUnavailableException(`${stage}失败：${message}`));
        }
        try {
          const reply = JSON.parse(stdout);
          if ('error' in reply) return reject(new BadRequestException(reply.error));
          resolve(reply.result);
        } catch {
          reject(new ServiceUnavailableException('批改服务返回格式异常，请重试'));
        }
      });
    child.stdin?.on('error', () => { /* execFile reports startup and timeout errors */ });
    child.stdin?.end(JSON.stringify(data));
  });
}
