import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_DOUBAO_BASE_URL, DEFAULT_DOUBAO_MODEL } from '../common/doubao-models';

@Injectable()
export class AiReviewConfigService {
  constructor(private readonly configService: ConfigService) {}

  get requestTimeoutMs() {
    const value = Number(
      this.configService.get('AI_REQUEST_TIMEOUT_MS') || 60000,
    );
    return Number.isFinite(value) && value > 0
      ? Math.min(value, 120000)
      : 60000;
  }

  get isProduction() {
    return this.configService.get<string>('NODE_ENV') === 'production';
  }

  get aiReviewRequired() {
    const configuredValue =
      this.configService.get<string>('AI_REVIEW_REQUIRED');
    if (configuredValue === 'true') {
      return true;
    }
    if (configuredValue === 'false') {
      return false;
    }

    return this.isProduction;
  }

  get redisUrl() {
    return (
      this.configService.get<string>('REDIS_URL') || 'redis://127.0.0.1:6379'
    );
  }

  get doubaoApiKey() {
    return this.configService.get<string>('DOUBAO_API_KEY') || '';
  }

  get doubaoBaseUrl() {
    return (
      this.configService.get<string>('DOUBAO_BASE_URL') ||
      DEFAULT_DOUBAO_BASE_URL
    );
  }

  get doubaoModel() {
    return (
      this.configService.get<string>('DOUBAO_MODEL') || DEFAULT_DOUBAO_MODEL
    );
  }
}
