import { randomBytes } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthContextService } from '../auth/auth-context.service';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface';
import { PasswordService } from '../auth/auth.helpers';
import {
  ClassMembership,
  ClassMembershipDocument,
} from '../classes/schemas/class-membership.schema';
import { ClassDocument, ClassEntity } from '../classes/schemas/class.schema';
import {
  Submission,
  SubmissionDocument,
} from '../submissions/schemas/submission.schema';
import { DEFAULT_DOUBAO_BASE_URL, resolveDoubaoGradingModel } from '../common/doubao-models';
import { AdminUpdateUserPasswordDto } from './dto/admin-update-user-password.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { ImportUserRowDto } from './dto/import-user-row.dto';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';
import { UpdateUserPasswordDto } from './dto/update-user-password.dto';
import { UpdateUserProfileDto } from './dto/update-user-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { User, UserDocument } from './schemas/user.schema';
import { decryptAiApiKey, encryptAiApiKey, maskAiApiKey } from './ai-api-key.crypto';
import { requestAiEndpoint, resolveAiBaseUrl } from '../common/ai-providers';

type AllowedRole = 'superadmin' | 'teacher' | 'student';
const ALLOWED_USER_SORT_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'username',
  'name',
  'role',
  'status',
  'studentId',
]);

type UserPayloadSource = {
  _id?: { toString(): string };
  id?: string;
  username?: string;
  name?: string;
  role?: string;
  status?: string;
  studentId?: string;
  phone?: string;
  avatar?: string;
  meta?: Record<string, unknown>;
  classId?: string;
  className?: string;
  createdAt?: Date;
  updatedAt?: Date;
  lastLoginAt?: Date;
};

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(ClassEntity.name)
    private readonly classModel: Model<ClassDocument>,
    @InjectModel(ClassMembership.name)
    private readonly membershipModel: Model<ClassMembershipDocument>,
    @InjectModel(Submission.name)
    private readonly submissionModel: Model<SubmissionDocument>,
    private readonly authContextService: AuthContextService,
    private readonly passwordService: PasswordService,
  ) {}

  async getUsers(query: UserListQueryDto) {
    const filter: Record<string, unknown> = {};

    if (query?.role) {
      filter.role = query.role;
    }
    if (query?.status) {
      filter.status = query.status;
    }
    const keyword = query?.keyword || query?.search;
    if (keyword) {
      const normalizedKeyword = String(keyword).trim();
      filter.$or = [
        { username: { $regex: normalizedKeyword, $options: 'i' } },
        { name: { $regex: normalizedKeyword, $options: 'i' } },
        { studentId: { $regex: normalizedKeyword, $options: 'i' } },
        { phone: { $regex: normalizedKeyword, $options: 'i' } },
      ];
    }

    const page = Number(query?.page || 1);
    const limit = Number(query?.limit || 10);
    const skip = (page - 1) * limit;
    const normalizedSortField = query?.sortField || query?.sort;
    const sortField = ALLOWED_USER_SORT_FIELDS.has(normalizedSortField || '')
      ? normalizedSortField!
      : 'createdAt';
    const sortOrder = (query?.sortOrder || query?.order) === 'asc' ? 1 : -1;

    const [items, total] = await Promise.all([
      this.userModel
        .find(filter)
        .sort({ [sortField]: sortOrder })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(filter),
    ]);

    return {
      items: items.map((item) => this.toUserPayload(item)),
      total,
      page,
      limit,
    };
  }

  async getUser(id: string) {
    const user = await this.userModel.findById(id).lean();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.toUserPayload(user);
  }

  async getCurrentUserProfile(currentUser: AuthenticatedUser) {
    const user = await this.getCurrentUserDocument(currentUser);
    return this.toUserPayload(user, true);
  }

  async updateCurrentUserProfile(
    currentUser: AuthenticatedUser,
    body: UpdateUserProfileDto,
  ) {
    const user = await this.getCurrentUserDocument(currentUser);

    user.name = body.name ?? user.name;
    user.phone = body.phone ?? user.phone;
    user.avatar = body.avatar ?? user.avatar;
    user.meta = body.meta ?? user.meta;
    await user.save();

    return this.toUserPayload(user, true);
  }

  async updateCurrentUserPassword(
    currentUser: AuthenticatedUser,
    body: UpdateUserPasswordDto,
  ) {
    const user = await this.getCurrentUserDocument(currentUser);
    const { currentPassword, newPassword } = body;
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'New password must differ from the current password',
      );
    }

    if (!currentPassword) {
      throw new BadRequestException('Current password is required');
    }

    const passwordMatched = await this.comparePassword(
      currentPassword,
      user.passwordHash,
    );

    if (!passwordMatched) {
      throw new BadRequestException('Current password is incorrect');
    }

    if (!newPassword || String(newPassword).length < 6) {
      throw new BadRequestException(
        'New password must be at least 6 characters',
      );
    }

    user.passwordHash = await this.hashPassword(newPassword);
    user.passwordChangedAt = new Date();
    user.mustChangePassword = false;
    user.lastLogoutAt = new Date();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return { success: true };
  }

  async getCurrentUserAiSettings(currentUser: AuthenticatedUser) {
    const user = await this.getCurrentUserDocument(currentUser);
    return this.toAiSettingsPayload(user);
  }

  async updateCurrentUserAiSettings(
    currentUser: AuthenticatedUser,
    body: UpdateAiSettingsDto,
  ) {
    const user = await this.getCurrentUserDocument(currentUser);
    const apiKey = body.apiKey?.trim();
    const provider = body.provider || 'doubao';
    if (provider !== 'doubao') {
      const baseUrl = resolveAiBaseUrl(provider, body.baseUrl)!;
      const model = body.model?.trim();
      if (!model) throw new BadRequestException('请输入模型 ID');
      if (!apiKey && !this.canReuseGradingKey(user, provider, baseUrl)) {
        throw new BadRequestException('请输入该服务的 API Key');
      }
      user.aiSettings = {
        ...user.aiSettings,
        gradingProvider: provider,
        gradingBaseUrl: baseUrl,
        gradingModel: model,
        ...(apiKey ? {
          gradingApiKeyEncrypted: encryptAiApiKey(apiKey),
          gradingApiKeyPreview: maskAiApiKey(apiKey),
          gradingApiKeyUpdatedAt: new Date(),
        } : {}),
      };
      await user.save();
      return this.toAiSettingsPayload(user);
    }
    const model = resolveDoubaoGradingModel(body.model ?? user.aiSettings?.doubaoModel);

    if (!apiKey && !user.aiSettings?.doubaoApiKeyEncrypted) {
      throw new BadRequestException('API key is required');
    }

    const updatedAt = new Date();
    user.aiSettings = {
      ...(user.aiSettings || {}),
      doubaoModel: model,
      gradingProvider: 'doubao',
    };
    if (apiKey) {
      user.aiSettings.doubaoApiKeyEncrypted = encryptAiApiKey(apiKey);
      user.aiSettings.doubaoApiKeyPreview = maskAiApiKey(apiKey);
      user.aiSettings.doubaoApiKeyUpdatedAt = updatedAt;
    }
    await user.save();

    return this.toAiSettingsPayload(user);
  }

  async clearCurrentUserAiSettings(currentUser: AuthenticatedUser) {
    const user = await this.getCurrentUserDocument(currentUser);
    if (user.aiSettings?.gradingProvider && user.aiSettings.gradingProvider !== 'doubao') {
      user.aiSettings.gradingApiKeyEncrypted = undefined;
      user.aiSettings.gradingApiKeyPreview = undefined;
      user.aiSettings.gradingApiKeyUpdatedAt = undefined;
      await user.save();
      return this.toAiSettingsPayload(user);
    }
    user.aiSettings = {
      ...(user.aiSettings || {}),
      doubaoApiKeyEncrypted: null,
      doubaoApiKeyPreview: '',
      doubaoApiKeyUpdatedAt: null,
      doubaoModel: resolveDoubaoGradingModel(user.aiSettings?.doubaoModel),
    };
    await user.save();

    return this.toAiSettingsPayload(user);
  }

  async listCurrentUserAiModels(currentUser: AuthenticatedUser, body: UpdateAiSettingsDto) {
    const provider = body.provider || 'doubao';
    const baseUrl = resolveAiBaseUrl(provider, body.baseUrl) ||
      (process.env.DOUBAO_BASE_URL?.trim() || DEFAULT_DOUBAO_BASE_URL).replace(/\/+$/, '');
    const user = await this.getCurrentUserDocument(currentUser);
    const savedKey = provider === 'doubao' ? user.aiSettings?.doubaoApiKeyEncrypted
      : this.canReuseGradingKey(user, provider, baseUrl) ? user.aiSettings?.gradingApiKeyEncrypted : undefined;
    const apiKey = body.apiKey?.trim() || decryptAiApiKey(savedKey);
    if (!apiKey) throw new BadRequestException('请输入该服务的 API Key');
    try {
      const response = await requestAiEndpoint(`${baseUrl}/models`, {
        apiKey, signal: AbortSignal.timeout(8000), custom: provider === 'custom',
      });
      if (!response.ok) throw new Error('Model list request failed');
      const result = await response.json() as { data?: Array<{ id?: unknown; domain?: string }> };
      const models = Array.isArray(result?.data) ? result.data.flatMap((item) =>
        typeof item?.id === 'string' && item.id.trim() && item.id.length <= 200 &&
        (provider !== 'doubao' || !item.domain || ['LLM', 'VLM'].includes(item.domain)) ? [item.id] : [],
      ) : [];
      if (!models.length) throw new Error('Model list is empty');
      return [...new Set(models)].sort();
    } catch {
      throw new BadRequestException('无法读取模型列表，请检查服务地址和 Key，或手动填写模型 ID');
    }
  }

  private canReuseGradingKey(user: UserDocument, provider: string, baseUrl: string) {
    return !!user.aiSettings?.gradingApiKeyEncrypted &&
      user.aiSettings.gradingProvider === provider && user.aiSettings.gradingBaseUrl === baseUrl;
  }

  async createUser(body: CreateUserDto) {
    if (!body.username || !body.password || !body.name) {
      throw new BadRequestException(
        'username, name, and password are required',
      );
    }

    const normalizedRole = (body.role || 'student') as AllowedRole;
    await this.assertUniqueUserFields({
      username: body.username,
      studentId: normalizedRole === 'student' ? body.studentId : undefined,
    });

    const passwordHash = await this.hashPassword(body.password);
    const user = await this.userModel.create({
      username: body.username,
      name: body.name,
      role: normalizedRole,
      status: body.status || 'active',
      studentId:
        normalizedRole === 'student'
          ? body.studentId ||
            `${Math.floor(10000000 + Math.random() * 90000000)}`
          : undefined,
      phone: body.phone,
      avatar: body.avatar,
      meta: body.meta,
      passwordHash,
      mustChangePassword: true,
    });

    return this.getUser(user.id);
  }

  async updateUser(id: string, body: UpdateUserDto) {
    const user = await this.userModel.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const nextRole = (body.role || user.role) as AllowedRole;
    await this.assertUniqueUserFields(
      {
        username: body.username,
        studentId:
          nextRole === 'student'
            ? (body.studentId ?? user.studentId)
            : undefined,
      },
      id,
    );

    if (body.username !== undefined) user.username = body.username;
    if (body.name !== undefined) user.name = body.name;
    if (body.role !== undefined) user.role = nextRole;
    if (body.status !== undefined) user.status = body.status;
    user.studentId =
      nextRole === 'student' ? (body.studentId ?? user.studentId) : undefined;
    if (body.phone !== undefined) user.phone = body.phone;
    if (body.avatar !== undefined) user.avatar = body.avatar;
    if (body.meta !== undefined) user.meta = body.meta;

    await user.save();
    return this.getUser(id);
  }

  async updateUserPassword(id: string, body: AdminUpdateUserPasswordDto) {
    const user = await this.userModel.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { newPassword } = body;
    if (!newPassword || String(newPassword).length < 6) {
      throw new BadRequestException(
        'New password must be at least 6 characters',
      );
    }

    user.passwordHash = await this.hashPassword(newPassword);
    user.passwordChangedAt = new Date();
    user.mustChangePassword = true;
    user.lastLogoutAt = new Date();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return { success: true, message: 'password updated' };
  }

  async resetUserPassword(id: string, body?: ResetUserPasswordDto) {
    const user = await this.userModel.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const newPassword =
      body?.newPassword || randomBytes(18).toString('base64url');
    if (String(newPassword).length < 6) {
      throw new BadRequestException(
        'New password must be at least 6 characters',
      );
    }

    user.passwordHash = await this.hashPassword(newPassword);
    user.passwordChangedAt = new Date();
    user.mustChangePassword = true;
    user.lastLogoutAt = new Date();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    return { success: true, message: 'password reset', id, newPassword };
  }

  async deleteUser(id: string) {
    const user = await this.userModel.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role === 'superadmin') {
      throw new BadRequestException('Cannot delete superadmin');
    }

    const memberships = await this.membershipModel
      .find({ studentId: user.id })
      .lean();

    if (memberships.length > 0) {
      const classIds = memberships.map((item) => item.classId);
      await this.classModel.updateMany(
        { _id: { $in: classIds } },
        { $inc: { studentCount: -1 } },
      );
      await this.membershipModel.deleteMany({ studentId: user.id });
      await this.submissionModel.deleteMany({ studentId: user.id });
    }

    await this.userModel.findByIdAndDelete(id);
    return { success: true, id };
  }

  async importUsers(items: ImportUserRowDto[]) {
    const rows = Array.isArray(items) ? items : [];
    const failures: Array<{ index: number; reason: string }> = [];
    let successCount = 0;
    const initialCredentials: Array<{ username: string; password: string }> =
      [];

    for (let index = 0; index < rows.length; index += 1) {
      const item = rows[index];
      try {
        const username =
          item.username?.trim() ||
          item.name?.trim() ||
          `user${Date.now()}${index}`;

        const password = item.password || randomBytes(18).toString('base64url');
        await this.createUser({
          username,
          password,
          name: item.name || username,
          role: item.role || 'student',
          studentId: item.studentId,
          phone: item.phone,
          status: item.status || 'active',
        });
        successCount += 1;
        if (!item.password) initialCredentials.push({ username, password });
      } catch (error: unknown) {
        failures.push({
          index,
          reason: this.getErrorMessage(error, 'import failed'),
        });
      }
    }

    return {
      success: failures.length === 0,
      total: rows.length,
      successCount,
      failureCount: failures.length,
      failures,
      initialCredentials,
    };
  }

  async deleteUsers(body: { userIds?: string[] }) {
    const userIds = Array.isArray(body?.userIds) ? body.userIds : [];
    const failures: Array<{ userId: string; reason: string }> = [];
    let successCount = 0;

    for (const userId of userIds) {
      try {
        await this.deleteUser(userId);
        successCount += 1;
      } catch (error: unknown) {
        failures.push({
          userId,
          reason: this.getErrorMessage(error, 'delete failed'),
        });
      }
    }

    return {
      success: failures.length === 0,
      total: userIds.length,
      successCount,
      failureCount: failures.length,
      failures,
    };
  }

  private async getCurrentUserDocument(currentUser: AuthenticatedUser) {
    return this.authContextService.requireUser(currentUser.id);
  }

  private async hashPassword(password: string): Promise<string> {
    const hashedPassword = await this.passwordService.hash(password);
    return hashedPassword;
  }

  private async comparePassword(
    password: string,
    passwordHash: string,
  ): Promise<boolean> {
    const isMatched = await this.passwordService.compare(
      password,
      passwordHash,
    );
    return isMatched;
  }

  private async assertUniqueUserFields(
    payload: { username?: string; studentId?: string },
    excludeId?: string,
  ) {
    if (payload.username) {
      const existing = await this.userModel.exists({
        _id: { $ne: excludeId },
        username: payload.username,
      });
      if (existing) {
        throw new BadRequestException('Username already exists');
      }
    }

    if (payload.studentId) {
      const existing = await this.userModel.exists({
        _id: { $ne: excludeId },
        studentId: payload.studentId,
      });
      if (existing) {
        throw new BadRequestException('Student ID already exists');
      }
    }
  }

  private getErrorMessage(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  private toUserPayload(user: UserPayloadSource, includeAuthDates = false) {
    return {
      _id: user._id?.toString?.() || user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      status: user.status === 'locked' ? 'inactive' : user.status,
      studentId: user.studentId,
      phone: user.phone,
      avatar: user.avatar,
      meta: user.meta,
      classId: user.classId,
      className: user.className,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLogin: includeAuthDates ? user.lastLoginAt : undefined,
    };
  }

  private toAiSettingsPayload(user: UserDocument) {
    const settings = user.aiSettings;
    if (settings?.gradingProvider && settings.gradingProvider !== 'doubao') {
      return {
        provider: settings.gradingProvider,
        baseUrl: settings.gradingBaseUrl || '',
        configured: !!settings.gradingApiKeyEncrypted,
        apiKeyPreview: settings.gradingApiKeyPreview || '',
        updatedAt: settings.gradingApiKeyUpdatedAt || null,
        model: settings.gradingModel || '',
      };
    }
    return {
      provider: 'doubao',
      configured: !!user.aiSettings?.doubaoApiKeyEncrypted,
      apiKeyPreview: user.aiSettings?.doubaoApiKeyPreview || '',
      updatedAt: user.aiSettings?.doubaoApiKeyUpdatedAt || null,
      model: resolveDoubaoGradingModel(user.aiSettings?.doubaoModel),
    };
  }
}
