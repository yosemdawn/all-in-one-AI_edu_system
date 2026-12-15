import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList } from 'node:net';

export const AI_PROVIDERS = [
  'doubao',
  'deepseek',
  'glm',
  'kimi',
  'custom',
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

const presetUrls = {
  deepseek: 'https://api.deepseek.com',
  glm: 'https://open.bigmodel.cn/api/paas/v4',
  kimi: 'https://api.moonshot.cn/v1',
};

export function resolveAiBaseUrl(provider: AiProvider, customUrl?: string) {
  if (provider === 'doubao') return undefined;
  if (provider !== 'custom') return presetUrls[provider];
  const url = URL.parse(customUrl?.trim() || '');
  if (
    !url ||
    url.protocol !== 'https:' ||
    !url.hostname.includes('.') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new BadRequestException(
      '自定义 Base URL 必须是公开的 HTTPS API 地址',
    );
  }
  return url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
}

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(network, prefix);

export async function requestAiEndpoint(
  url: string,
  options: {
    apiKey: string;
    signal: AbortSignal;
    custom?: boolean;
    body?: string;
  },
): Promise<Response> {
  const headers = {
    Authorization: `Bearer ${options.apiKey}`,
    'Content-Type': 'application/json',
  };
  const method = options.body ? 'POST' : 'GET';
  if (!options.custom) {
    return fetch(url, {
      method,
      headers,
      body: options.body,
      signal: options.signal,
      redirect: 'error',
    });
  }

  // Pin the validated address for the TLS connection and never follow redirects.
  const target = new URL(url);
  const { address } = await lookup(target.hostname, { family: 4 });
  if (blocked.check(address))
    throw new BadRequestException('自定义 API 地址必须指向公网');
  options.signal.throwIfAborted();
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      target,
      {
        method,
        headers,
        signal: options.signal,
        agent: false,
        family: 4,
        lookup: (_hostname, _options, callback) => callback(null, address, 4),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 2 * 1024 * 1024)
            req.destroy(new Error('AI response is too large'));
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          const status = res.statusCode || 502;
          const body = [204, 205, 304].includes(status)
            ? null
            : Buffer.concat(chunks).toString('utf8');
          resolve(new Response(body, { status }));
        });
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}
