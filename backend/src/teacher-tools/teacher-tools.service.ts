import {
  revisionFilter,
  unreviewedFilter,
} from '../submissions/submission-state';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { copyFile, mkdir, unlink } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { Error as MongooseError, Model, mongo, Types } from 'mongoose';
import { AppService } from '../app.service';
import {
  Assignment,
  AssignmentDocument,
} from '../assignments/schemas/assignment.schema';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface';
import {
  ClassMembership,
  ClassMembershipDocument,
} from '../classes/schemas/class-membership.schema';
import { ClassDocument, ClassEntity } from '../classes/schemas/class.schema';
import {
  TEACHER_TOOLS_QUEUE,
  TOOL_UPLOAD_DIR,
} from './teacher-tools.constants';
import { DoubaoVisionService } from './doubao-vision.service';
import {
  ObjectiveGradingService,
  QuestionScoreConfig,
  StandardAnswerMap,
} from './objective-grading.service';
import { ToolTaskQueryDto } from './dto/tool-task-query.dto';
import {
  Submission,
  SubmissionDocument,
} from '../submissions/schemas/submission.schema';
import {
  ToolTask,
  ToolTaskDocument,
  ToolTaskStatus,
  ToolTaskType,
} from './schemas/tool-task.schema';
import { TeacherToolsQueueService } from './teacher-tools-queue.service';
import type { ToolUploadedFile as UploadedFile } from './tool-upload.service';
import { runMixedGrader } from './mixed-grading';
import { decryptAiApiKey, encryptAiApiKey } from '../users/ai-api-key.crypto';

type MixedDetails = Record<string, { score: number; answer: string; reason: string }>;

type StoredFile = {
  originalName: string;
  path: string;
  mimeType: string;
  size: number;
};

@Injectable()
export class TeacherToolsService {
  constructor(
    @InjectModel(ToolTask.name)
    private readonly toolTaskModel: Model<ToolTaskDocument>,
    @InjectModel(ClassEntity.name)
    private readonly classModel: Model<ClassDocument>,
    @InjectModel(ClassMembership.name)
    private readonly membershipModel: Model<ClassMembershipDocument>,
    @InjectModel(Assignment.name)
    private readonly assignmentModel: Model<AssignmentDocument>,
    @InjectModel(Submission.name)
    private readonly submissionModel: Model<SubmissionDocument>,
    private readonly appService: AppService,
    private readonly doubaoVisionService: DoubaoVisionService,
    private readonly objectiveGradingService: ObjectiveGradingService,
    @Optional()
    private readonly queueService?: TeacherToolsQueueService,
  ) {}

  async parseStandardAnswers(currentUser: AuthenticatedUser, text: string) {
    this.assertTeacher(currentUser);
    const result = await this.doubaoVisionService.parseStandardAnswers(text, {
      teacherId: currentUser.id,
    });
    const standardAnswers =
      this.objectiveGradingService.normalizeStandardAnswers(result.data);
    return this.appService.envelope({ standardAnswers }, 'success');
  }

  async parseScoreConfig(currentUser: AuthenticatedUser, text: string) {
    this.assertTeacher(currentUser);
    const localScoreConfig = this.parseScoreConfigText(text);
    if (Object.keys(localScoreConfig).length) {
      return this.appService.envelope(
        { scoreConfig: localScoreConfig },
        'success',
      );
    }

    const result = await this.doubaoVisionService.parseScoreConfig(text, {
      teacherId: currentUser.id,
    });
    const scoreConfig = this.objectiveGradingService.normalizeScoreConfig(
      result.data,
    );
    return this.appService.envelope({ scoreConfig }, 'success');
  }

  async previewEssayRequirements(
    currentUser: AuthenticatedUser,
    body: Record<string, unknown>,
    requirementImages: UploadedFile[],
  ) {
    this.assertTeacher(currentUser);
    const storedFiles = (requirementImages || []).map((file) => ({
      path: file.path,
      mimeType: file.mimetype,
    }));
    const result = await this.doubaoVisionService.previewEssayRequirements(
      storedFiles,
      this.readString(body.requirementText),
      { teacherId: currentUser.id },
    );
    return this.appService.envelope(result.data, 'success');
  }

  async createObjectiveTask(
    currentUser: AuthenticatedUser,
    body: Record<string, unknown>,
    files: UploadedFile[],
  ) {
    this.assertTeacher(currentUser);
    if (!files?.length) {
      throw new BadRequestException(
        'At least one answer-card image is required',
      );
    }

    const standardAnswers =
      this.objectiveGradingService.normalizeStandardAnswers(
        this.parseJsonField(body.standardAnswers, {}),
      );
    if (!Object.keys(standardAnswers).length) {
      throw new BadRequestException('Standard answers are required');
    }

    const scoreConfig = this.objectiveGradingService.normalizeScoreConfig(
      this.parseJsonField(body.scoreConfig, {}),
    );
    let classInfo = await this.resolveClass(currentUser, body.classId);
    const assignmentInfo = await this.resolveAssignment(
      currentUser,
      body.assignmentId,
      classInfo?.id,
    );
    classInfo = classInfo || this.singleAssignmentClass(assignmentInfo);
    const storedFiles = await this.storeFiles(files, 'objective-grading');
    const task = await this.createTaskWithFiles(storedFiles, {
      type: 'objective_grading',
      teacherId: currentUser.id,
      teacherName: currentUser.name,
      classId: classInfo?.id || null,
      className: classInfo?.name || null,
      assignmentId: assignmentInfo?.id || null,
      assignmentTitle: assignmentInfo?.title || null,
      title:
        this.readString(body.title) ||
        `${classInfo?.name || '未关联班级'}客观题批分`,
      status: 'queued',
      totalCount: storedFiles.length,
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      config: {
        standardAnswers,
        scoreConfig,
        files: storedFiles,
        syncToSubmissions:
          !!assignmentInfo && this.readBoolean(body.syncToSubmissions, true),
        overwriteExistingSubmissions: this.readBoolean(
          body.overwriteExistingSubmissions,
          false,
        ),
      },
      items: [],
      resultSummary: {},
    });

    await this.dispatchTask(task.id);
    return this.appService.envelope(this.toTaskPayload(task), 'queued');
  }

  async createEssayTask(
    currentUser: AuthenticatedUser,
    body: Record<string, unknown>,
    files: {
      requirementImages?: UploadedFile[];
      essayImages?: UploadedFile[];
    },
  ) {
    this.assertTeacher(currentUser);
    const essayImages = files.essayImages || [];
    if (!essayImages.length) {
      throw new BadRequestException('At least one essay image is required');
    }

    let classInfo = await this.resolveClass(currentUser, body.classId);
    const assignmentInfo = await this.resolveAssignment(
      currentUser,
      body.assignmentId,
      classInfo?.id,
    );
    classInfo = classInfo || this.singleAssignmentClass(assignmentInfo);
    const allStoredFiles = await this.storeFiles(
      [...(files.requirementImages || []), ...essayImages],
      'essay-batch',
    );
    const requirementCount = files.requirementImages?.length || 0;
    const storedRequirementImages = allStoredFiles.slice(0, requirementCount);
    const storedEssayImages = allStoredFiles.slice(requirementCount);
    const task = await this.createTaskWithFiles(allStoredFiles, {
      type: 'essay_batch',
      teacherId: currentUser.id,
      teacherName: currentUser.name,
      classId: classInfo?.id || null,
      className: classInfo?.name || null,
      assignmentId: assignmentInfo?.id || null,
      assignmentTitle: assignmentInfo?.title || null,
      title:
        this.readString(body.title) ||
        `${classInfo?.name || '未关联班级'}批量作文检查`,
      status: 'queued',
      totalCount: storedEssayImages.length,
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      config: {
        requirementText: this.readString(body.requirementText) || '',
        requirementImages: storedRequirementImages,
        essayImages: storedEssayImages,
        syncToSubmissions:
          !!assignmentInfo && this.readBoolean(body.syncToSubmissions, true),
        overwriteExistingSubmissions: this.readBoolean(
          body.overwriteExistingSubmissions,
          false,
        ),
      },
      items: [],
      resultSummary: {},
    });

    await this.dispatchTask(task.id);
    return this.appService.envelope(this.toTaskPayload(task), 'queued');
  }

  async savedMixedCredentials(user: AuthenticatedUser) {
    const { apiKey, baseUrl, model } = await this.doubaoVisionService.resolveModelConfig(user.id);
    return { provider: 'saved', key: apiKey, baseUrl, model };
  }

  async createMixedTask(currentUser: AuthenticatedUser, body: Record<string, unknown>, files: UploadedFile[]) {
    this.assertTeacher(currentUser);
    const saved = body.provider === 'saved' ? await this.savedMixedCredentials(currentUser) : undefined;
    const key = saved?.key || this.readString(body.key);
    const model = saved?.model || this.readString(body.model);
    const provider = saved?.provider || this.readString(body.provider);
    const questions = this.parseJsonField(body.questions, null);
    if (!key || !model || !provider || !['豆包', 'DeepSeek', 'saved'].includes(provider)) {
      throw new BadRequestException('请填写模型服务、模型名称和 API Key');
    }
    if (!questions || typeof questions !== 'object' || Array.isArray(questions) || !Object.keys(questions).length) {
      throw new BadRequestException('请先确认逐题配置');
    }
    if (!files.length || files.some((file) => file.size > 10 * 1024 * 1024)) {
      throw new BadRequestException('请选择答题卡，每张最多 10 MB');
    }
    const stored = await this.storeFiles(files, 'mixed-grading');
    const task = await this.createTaskWithFiles(stored, {
      type: 'mixed_grading',
      teacherId: currentUser.id,
      teacherName: currentUser.name,
      title: this.readString(body.title)?.slice(0, 100) || '综合答题卡批改',
      status: 'queued',
      totalCount: stored.length,
      mixedKeyEncrypted: encryptAiApiKey(key),
      config: { files: stored, questions, provider, model, baseUrl: saved?.baseUrl, compact: this.readBoolean(body.compact) },
    });
    try {
      await this.dispatchTask(task.id);
    } catch {
      await this.toolTaskModel.updateOne({ _id: task._id, status: 'queued' }, {
        $set: { status: 'failed', completedAt: new Date(), resultSummary: { error: '提交队列失败，请重新提交批次' } },
        $unset: { mixedKeyEncrypted: 1 },
      });
      throw new BadRequestException('提交队列失败，请重新提交批次');
    }
    return this.appService.envelope(this.toTaskPayload(task), 'queued');
  }

  async listTasks(currentUser: AuthenticatedUser, query: ToolTaskQueryDto) {
    this.assertTeacher(currentUser);
    const filter: Record<string, unknown> = {};
    if (currentUser.role !== 'superadmin') {
      filter.teacherId = currentUser.id;
    }
    if (query.type) filter.type = query.type;
    if (query.status) filter.status = query.status;

    const page = Number(query.page || 1);
    const limit = Math.min(Number(query.limit || 20), 100);
    const [items, total] = await Promise.all([
      this.toolTaskModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.toolTaskModel.countDocuments(filter),
    ]);

    return this.appService.envelope(
      {
        items: items.map((item) => this.toTaskPayload(item)),
        total,
        page,
        limit,
      },
      'success',
    );
  }

  async getTask(currentUser: AuthenticatedUser, id: string) {
    const task = await this.requireTaskAccess(currentUser, id);
    return this.appService.envelope(this.toTaskPayload(task), 'success');
  }

  async cancelTask(currentUser: AuthenticatedUser, id: string) {
    const task = await this.requireTaskAccess(currentUser, id);
    if (
      ['completed', 'partial_failed', 'failed', 'cancelled'].includes(
        task.status,
      )
    ) {
      return this.appService.envelope(this.toTaskPayload(task), 'success');
    }

    task.status = 'cancelled';
    task.mixedKeyEncrypted = undefined;
    task.completedAt = new Date();
    await task.save();
    return this.appService.envelope(this.toTaskPayload(task), 'cancelled');
  }

  async exportTask(currentUser: AuthenticatedUser, id: string) {
    const task = await this.requireTaskAccess(currentUser, id);
    return {
      filename: `${task.title || task.type}-${task.id}.csv`,
      content: this.buildCsv(task),
    };
  }

  async processTask(id: string) {
    const task = await this.toolTaskModel.findById(id);
    if (
      !task ||
      ['completed', 'partial_failed', 'failed', 'cancelled'].includes(
        task.status,
      )
    ) {
      return;
    }

    task.status = 'processing';
    task.startedAt = task.startedAt || new Date();
    await task.save();
    await this.setTaskProgress(task, 'preparing');

    try {
      if (task.type === 'objective_grading') {
        await this.processObjectiveTask(task);
      } else if (task.type === 'mixed_grading') {
        await this.processMixedTask(task);
      } else {
        await this.processEssayTask(task);
      }
    } catch (error: unknown) {
      if (await this.isTaskCancelled(task.id)) return;
      task.status = task.successCount > 0 ? 'partial_failed' : 'failed';
      task.completedAt = new Date();
      task.mixedKeyEncrypted = undefined;
      task.resultSummary = {
        ...(task.resultSummary || {}),
        error: this.getErrorMessage(error),
      };
      await task.save();
    }
  }

  private async processMixedTask(task: ToolTaskDocument) {
    const { files, questions, model, provider, baseUrl } = task.config;
    const credentials = { key: decryptAiApiKey(task.mixedKeyEncrypted), model, provider, questions, baseUrl };
    const cards = files as StoredFile[];
    for (const [index, file] of cards.entries()) {
      if (task.items.some((item) => item.filePath === file.path)) continue;
      if (!(await this.setTaskProgress(task, 'recognizing', file, index + 1))) return;
      const item: Record<string, unknown> = { filePath: file.path, fileName: file.originalName };
      try {
        const card = await runMixedGrader('recognize', {
          ...credentials, path: file.path, mime: file.mimeType,
        }) as { name: string; answers: Record<string, string | null> };
        item.studentName = card.name || `姓名待核对（${file.originalName}）`;
        if (!(await this.setTaskProgress(task, 'grading', file, index + 1))) return;
        const result = await runMixedGrader('grade', { ...credentials, answers: card.answers }) as {
          score: string; details: MixedDetails;
        };
        item.score = Number(result.score);
        item.details = result.details;
      } catch (error) {
        item.error = this.getErrorMessage(error);
      }
      const updated = await this.toolTaskModel.updateOne({ _id: task._id, status: 'processing' }, {
        $push: { items: item },
        $inc: { processedCount: 1, successCount: item.error ? 0 : 1, failureCount: item.error ? 1 : 0 },
      });
      if (!updated.matchedCount) return;
      task.items.push(item);
      task.successCount += item.error ? 0 : 1;
      task.failureCount += item.error ? 1 : 0;
    }
    await this.toolTaskModel.updateOne({ _id: task._id, status: 'processing' }, {
      $set: { status: this.resolveFinalStatus(task), completedAt: new Date() },
      $unset: { mixedKeyEncrypted: 1 },
    });
  }

  private async processObjectiveTask(task: ToolTaskDocument) {
    const config = task.config as {
      files?: StoredFile[];
      standardAnswers?: StandardAnswerMap;
      scoreConfig?: Record<string, number>;
    };
    const files = config.files || [];
    const standardAnswers =
      this.objectiveGradingService.normalizeStandardAnswers(
        config.standardAnswers || {},
      );
    const scoreConfig = this.objectiveGradingService.normalizeScoreConfig(
      config.scoreConfig || {},
    );

    for (const [index, file] of files.entries()) {
      if (await this.isTaskCancelled(task.id)) return;
      const itemBase = {
        fileName: file.originalName,
        filePath: file.path,
        status: 'processing',
      };
      await this.pushOrReplaceItem(task, itemBase);
      if (
        !(await this.setTaskProgress(
          task,
          task.type === 'essay_batch' ? 'reviewing' : 'recognizing',
          file,
          index + 1,
        ))
      )
        return;

      try {
        const recognized = await this.doubaoVisionService.recognizeAnswerCard(
          file,
          { teacherId: task.teacherId },
        );
        if (await this.isTaskCancelled(task.id)) return;
        if (!(await this.setTaskProgress(task, 'grading', file, index + 1)))
          return;
        const grading = this.objectiveGradingService.gradeStudentAnswers(
          recognized.data.answers || {},
          standardAnswers,
          scoreConfig,
        );
        const totalScore =
          this.objectiveGradingService.calculateTotalScore(grading);
        const matchedStudent = await this.matchStudent(task.classId, {
          studentName: recognized.data.studentName,
          studentNumber: recognized.data.studentNumber,
        });

        const completedItem = {
          ...itemBase,
          status: 'completed',
          studentName: recognized.data.studentName || '',
          studentNumber: recognized.data.studentNumber || '',
          matchedStudent,
          answers: recognized.data.answers || {},
          grading,
          totalScore,
          rawContent: recognized.rawContent,
        };
        if (!(await this.setTaskProgress(task, 'saving', file, index + 1)))
          return;
        const syncResult = await this.syncItemToSubmission(task, completedItem);
        await this.pushOrReplaceItem(task, {
          ...completedItem,
          submissionSync: syncResult,
        });
        task.successCount += 1;
      } catch (error: unknown) {
        if (await this.isTaskCancelled(task.id)) return;
        await this.pushOrReplaceItem(task, {
          ...itemBase,
          status: 'failed',
          error: this.getErrorMessage(error),
        });
        task.failureCount += 1;
      }

      task.processedCount += 1;
      task.resultSummary = this.buildObjectiveSummary(task.items);
      await task.save();
    }

    if (await this.isTaskCancelled(task.id)) return;
    this.finishTask(task);
    await task.save();
  }

  private async processEssayTask(task: ToolTaskDocument) {
    const config = task.config as {
      requirementText?: string;
      requirementImages?: StoredFile[];
      essayImages?: StoredFile[];
    };
    let requirementsText = config.requirementText || '';
    const requirementImages = config.requirementImages || [];
    const essayImages = config.essayImages || [];

    if (!requirementsText && requirementImages.length) {
      if (!(await this.setTaskProgress(task, 'requirements'))) return;
      const preview = await this.doubaoVisionService.previewEssayRequirements(
        requirementImages,
        undefined,
        { teacherId: task.teacherId },
      );
      requirementsText = preview.data.requirements || '';
      task.config = { ...task.config, requirementText: requirementsText };
      await task.save();
    }

    for (const [index, file] of essayImages.entries()) {
      if (await this.isTaskCancelled(task.id)) return;
      const itemBase = {
        fileName: file.originalName,
        filePath: file.path,
        status: 'processing',
      };
      await this.pushOrReplaceItem(task, itemBase);
      if (
        !(await this.setTaskProgress(
          task,
          task.type === 'essay_batch' ? 'reviewing' : 'recognizing',
          file,
          index + 1,
        ))
      )
        return;

      try {
        const reviewed = await this.doubaoVisionService.reviewEssay(
          {
            requirementsText,
            requirementImages,
            essayImage: file,
          },
          {
            teacherId: task.teacherId,
          },
        );
        if (await this.isTaskCancelled(task.id)) return;
        const score = this.clampScore(reviewed.data.score);
        const matchedStudent = await this.matchStudent(task.classId, {
          studentName: reviewed.data.studentName,
          studentNumber: reviewed.data.studentNumber,
        });

        const completedItem = {
          ...itemBase,
          status: 'completed',
          studentName: reviewed.data.studentName || '',
          studentNumber: reviewed.data.studentNumber || '',
          matchedStudent,
          essayText: reviewed.data.essayText || '',
          score,
          strengths: reviewed.data.strengths || '',
          weaknesses: reviewed.data.weaknesses || '',
          suggestions: Array.isArray(reviewed.data.suggestions)
            ? reviewed.data.suggestions
            : [],
          summaryComment: reviewed.data.summary_comment || '',
          rawContent: reviewed.rawContent,
        };
        if (!(await this.setTaskProgress(task, 'saving', file, index + 1)))
          return;
        const syncResult = await this.syncItemToSubmission(task, completedItem);
        await this.pushOrReplaceItem(task, {
          ...completedItem,
          submissionSync: syncResult,
        });
        task.successCount += 1;
      } catch (error: unknown) {
        if (await this.isTaskCancelled(task.id)) return;
        await this.pushOrReplaceItem(task, {
          ...itemBase,
          status: 'failed',
          error: this.getErrorMessage(error),
        });
        task.failureCount += 1;
      }

      task.processedCount += 1;
      task.resultSummary = this.buildEssaySummary(task.items);
      await task.save();
    }

    if (await this.isTaskCancelled(task.id)) return;
    this.finishTask(task);
    await task.save();
  }

  private async dispatchTask(taskId: string) {
    if (this.queueService) {
      await this.queueService.enqueueTask(taskId);
      return;
    }

    setTimeout(() => void this.processTask(taskId), 0);
  }

  private async resolveClass(
    currentUser: AuthenticatedUser,
    rawClassId: unknown,
  ) {
    const classId = this.readString(rawClassId);
    if (!classId) return null;

    const classItem = await this.classModel.findById(classId).lean();
    if (!classItem) {
      throw new BadRequestException('Class not found');
    }
    if (
      currentUser.role !== 'superadmin' &&
      classItem.teacherId !== currentUser.id
    ) {
      throw new ForbiddenException('You can only use your own classes');
    }

    return { id: classItem._id.toString(), name: classItem.name };
  }

  private async resolveAssignment(
    currentUser: AuthenticatedUser,
    rawAssignmentId: unknown,
    classId?: string | null,
  ) {
    const assignmentId = this.readString(rawAssignmentId);
    if (!assignmentId) return null;

    const assignment = await this.assignmentModel.findById(assignmentId).lean();
    if (!assignment) {
      throw new BadRequestException('Assignment not found');
    }
    if (
      currentUser.role !== 'superadmin' &&
      assignment.teacherId !== currentUser.id
    ) {
      throw new ForbiddenException('You can only use your own assignments');
    }
    if (classId && !assignment.classes.some((item) => item.id === classId)) {
      throw new BadRequestException('Assignment does not include this class');
    }
    if (!classId && assignment.classes.length !== 1) {
      throw new BadRequestException(
        'Class is required when the selected assignment has multiple classes',
      );
    }

    return {
      id: assignment._id.toString(),
      title: assignment.title,
      classes: assignment.classes,
    };
  }

  private async matchStudent(
    classId: string | null | undefined,
    input: { studentName?: string | null; studentNumber?: string | null },
  ) {
    if (!classId) {
      return { status: 'unmatched', reason: 'no_class_selected' };
    }

    const filter = { classId, status: 'active' as const };
    if (input.studentNumber?.trim()) {
      const student = await this.membershipModel
        .findOne({
          ...filter,
          studentNumber: input.studentNumber.trim(),
        })
        .lean();
      if (student) {
        return this.toMatchedStudent(student, 'studentNumber');
      }
    }

    if (input.studentName?.trim()) {
      const students = await this.membershipModel
        .find({
          ...filter,
          studentName: input.studentName.trim(),
        })
        .lean();
      if (students.length === 1) {
        return this.toMatchedStudent(students[0], 'studentName');
      }
      if (students.length > 1) {
        return { status: 'ambiguous', reason: 'duplicate_student_name' };
      }
    }

    return { status: 'unmatched', reason: 'no_student_match' };
  }

  private singleAssignmentClass(
    assignmentInfo: Awaited<
      ReturnType<TeacherToolsService['resolveAssignment']>
    >,
  ) {
    if (!assignmentInfo || assignmentInfo.classes.length !== 1) {
      return null;
    }
    const [classItem] = assignmentInfo.classes;
    return { id: classItem.id, name: classItem.name };
  }

  private toMatchedStudent(
    student: {
      studentId: string;
      studentName: string;
      studentNumber?: string;
      classId: string;
    },
    by: string,
  ) {
    return {
      status: 'matched',
      by,
      studentId: student.studentId,
      studentName: student.studentName,
      studentNumber: student.studentNumber,
      classId: student.classId,
    };
  }

  private async syncItemToSubmission(
    task: ToolTaskDocument,
    item: Record<string, unknown>,
  ) {
    const config = task.config as {
      syncToSubmissions?: boolean;
      overwriteExistingSubmissions?: boolean;
    };
    if (!config.syncToSubmissions || !task.assignmentId) {
      return { status: 'skipped', reason: 'no_assignment' };
    }

    const matched = item.matchedStudent as Record<string, unknown> | undefined;
    if (matched?.status !== 'matched' || !matched.studentId) {
      return { status: 'skipped', reason: 'student_not_matched' };
    }

    const assignment = await this.assignmentModel
      .findById(task.assignmentId)
      .lean();
    if (!assignment) {
      return { status: 'failed', reason: 'assignment_not_found' };
    }

    const existing = await this.submissionModel.findOne({
      assignmentId: task.assignmentId,
      studentId: String(matched.studentId),
    });
    if (
      existing &&
      (existing.status === 'teacher_reviewed' ||
        existing.teacherScore != null ||
        existing.teacherReviewedAt)
    ) {
      return {
        status: 'skipped',
        reason: 'teacher_reviewed',
        submissionId: existing.id,
      };
    }
    if (existing && !this.canOverwriteSubmission(existing, task, config)) {
      return {
        status: 'skipped',
        reason: 'existing_submission',
        submissionId: existing.id,
      };
    }

    const now = new Date();
    const score = this.readScoreForTask(task, item);
    const classId = String(matched.classId || task.classId || '');
    const className =
      task.className ||
      assignment.classes.find((classItem) => classItem.id === classId)?.name ||
      '';
    const content = this.buildSubmissionContent(task, item);
    const aiReviewContent = this.buildSubmissionReview(task, item);
    const attachments = [
      {
        fileName: String(item.fileName || ''),
        fileUrl: '',
        fileSize: 0,
        fileType: task.type,
        source: 'teacher_tools',
        toolTaskId: task.id,
        localPath: item.filePath,
      },
    ];
    const aiReviewMetadata = {
      provider: 'doubao',
      queueStatus: 'completed',
      source: 'teacher_tools',
      toolTaskId: task.id,
      toolTaskType: task.type,
      fileName: item.fileName,
      rawContent: item.rawContent,
      grading: item.grading,
      recognizedAnswers: item.answers,
      completedAt: now.toISOString(),
    };

    if (existing) {
      const updated = await this.submissionModel.findOneAndUpdate(
        {
          _id: existing._id,
          ...revisionFilter(existing.revision ?? 0),
          ...unreviewedFilter,
        },
        {
          $set: {
            classId,
            className,
            content,
            attachments,
            isDraft: false,
            status: 'ai_reviewed',
            submittedAt: existing.submittedAt || now,
            submissionCount: Math.max(existing.submissionCount || 0, 1),
            aiScore: score,
            aiReviewContent,
            aiReviewMetadata,
            aiReviewedAt: now,
          },
          $inc: { revision: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
      if (!updated)
        return {
          status: 'skipped',
          reason: 'submission_changed',
          submissionId: existing.id,
        };
      await this.syncMembershipSubmissionStats(
        classId,
        String(matched.studentId),
        updated,
      );
      return { status: 'updated', submissionId: existing.id };
    }

    const created = await this.submissionModel.create({
      assignmentId: task.assignmentId,
      studentId: String(matched.studentId),
      studentName: String(matched.studentName || item.studentName || ''),
      studentNumber: String(matched.studentNumber || item.studentNumber || ''),
      classId,
      className,
      content,
      attachments,
      status: 'ai_reviewed',
      isDraft: false,
      submittedAt: now,
      submissionCount: 1,
      revision: 1,
      aiScore: score,
      aiReviewContent,
      aiReviewMetadata,
      aiReviewedAt: now,
      teacherScore: null,
      teacherReviewContent: null,
      teacherReviewedAt: null,
    });
    await this.syncMembershipSubmissionStats(
      classId,
      String(matched.studentId),
      created,
    );
    return { status: 'created', submissionId: created.id };
  }

  private async syncMembershipSubmissionStats(
    classId: string,
    studentId: string,
    submission: SubmissionDocument,
  ) {
    await this.membershipModel.findOneAndUpdate(
      { classId, studentId },
      {
        $set: {
          totalSubmissions: submission.submissionCount || 1,
          lastSubmissionTime: submission.submittedAt || new Date(),
        },
      },
    );
  }

  private canOverwriteSubmission(
    submission: SubmissionDocument,
    task: ToolTaskDocument,
    config: { overwriteExistingSubmissions?: boolean },
  ) {
    if (config.overwriteExistingSubmissions) {
      return true;
    }
    if (submission.isDraft || submission.status === 'draft') {
      return true;
    }
    const metadata = submission.aiReviewMetadata as
      | Record<string, unknown>
      | null
      | undefined;
    return (
      metadata?.source === 'teacher_tools' && metadata?.toolTaskId === task.id
    );
  }

  private readScoreForTask(
    task: ToolTaskDocument,
    item: Record<string, unknown>,
  ) {
    const rawScore =
      task.type === 'objective_grading' ? item.totalScore : item.score;
    const score = Number(rawScore);
    return Number.isFinite(score) ? score : 0;
  }

  private buildSubmissionContent(
    task: ToolTaskDocument,
    item: Record<string, unknown>,
  ) {
    if (task.type === 'essay_batch') {
      return this.plainTextToHtml(
        String(item.essayText || '作文图片已由教师工具箱识别并同步。'),
      );
    }

    const answers =
      item.answers && typeof item.answers === 'object'
        ? Object.entries(item.answers as Record<string, unknown>)
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([questionId, answer]) => `${questionId}.${answer || '空'}`)
            .join(' ')
        : '';
    return [
      '<p>由教师工具箱客观题批分任务同步。</p>',
      `<p>来源文件：${this.escapeHtml(String(item.fileName || ''))}</p>`,
      `<p>识别答案：${this.escapeHtml(answers || '无')}</p>`,
    ].join('');
  }

  private buildSubmissionReview(
    task: ToolTaskDocument,
    item: Record<string, unknown>,
  ) {
    if (task.type === 'essay_batch') {
      const suggestions = Array.isArray(item.suggestions)
        ? item.suggestions
            .map((suggestion, index) => {
              const row = suggestion as Record<string, unknown>;
              return [
                `${index + 1}. ${this.escapePlain(String(row.reason || '修改建议'))}`,
                row.original_sentence
                  ? `原句：${this.escapePlain(String(row.original_sentence))}`
                  : '',
                row.revised_sentence
                  ? `建议：${this.escapePlain(String(row.revised_sentence))}`
                  : '',
              ]
                .filter(Boolean)
                .join('\n');
            })
            .join('\n\n')
        : '';
      return [
        '**批量作文检查结果**',
        `分数：${this.readScoreForTask(task, item)}`,
        item.summaryComment
          ? `总评：${this.escapePlain(String(item.summaryComment))}`
          : '',
        item.strengths
          ? `优点：${this.escapePlain(String(item.strengths))}`
          : '',
        item.weaknesses
          ? `问题：${this.escapePlain(String(item.weaknesses))}`
          : '',
        suggestions ? `修改建议：\n${suggestions}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    const grading =
      item.grading && typeof item.grading === 'object'
        ? (item.grading as Record<string, Record<string, unknown>>)
        : {};
    const wrongItems = Object.entries(grading)
      .filter(([, result]) => !result.isCorrect)
      .map(
        ([questionId, result]) =>
          `${questionId}：学生答案 ${result.studentAnswer ?? '空'}，标准答案 ${result.standardAnswer ?? ''}`,
      );
    return [
      '**客观题批分结果**',
      `总分：${this.readScoreForTask(task, item)}`,
      wrongItems.length
        ? `错题：\n${wrongItems.map((text) => `- ${this.escapePlain(text)}`).join('\n')}`
        : '全部正确或未发现错题。',
    ].join('\n\n');
  }

  private async storeFiles(files: UploadedFile[], folder: string) {
    const baseDir = join(process.cwd(), TOOL_UPLOAD_DIR, folder);
    await mkdir(baseDir, { recursive: true });

    const stored: StoredFile[] = [];
    try {
      for (const file of files) {
        const safeName = file.originalname
          .replace(/[^a-zA-Z0-9._-]/g, '_')
          .slice(-80);
        const filePath = join(
          baseDir,
          `${Date.now()}-${randomUUID()}-${safeName}`,
        );
        stored.push({
          originalName: file.originalname,
          path: filePath,
          mimeType: file.mimetype,
          size: file.size,
        });
        await copyFile(file.path, filePath);
      }
      return stored;
    } catch (error) {
      await this.removeStoredFiles(stored);
      throw error;
    }
  }

  private async createTaskWithFiles(
    files: StoredFile[],
    data: Partial<ToolTask>,
  ) {
    const id = new Types.ObjectId();
    try {
      return await this.toolTaskModel.create({ ...data, _id: id });
    } catch (error) {
      // A lost write acknowledgement can still mean the task was saved.
      // Keep originals when the outcome is uncertain.
      const persisted = await this.toolTaskModel.findById(id).catch(() => null);
      if (persisted) return persisted;
      if (
        error instanceof MongooseError.ValidationError ||
        (error instanceof mongo.MongoServerError &&
          [11000, 121].includes(Number(error.code)))
      ) {
        await this.removeStoredFiles(files);
      }
      throw error;
    }
  }

  private async removeStoredFiles(files: StoredFile[]) {
    await Promise.all(
      files.map((file) => unlink(file.path).catch(() => undefined)),
    );
  }

  private async requireTaskAccess(currentUser: AuthenticatedUser, id: string) {
    this.assertTeacher(currentUser);
    const task = await this.toolTaskModel.findById(id);
    if (!task) {
      throw new NotFoundException('Tool task not found');
    }
    if (
      currentUser.role !== 'superadmin' &&
      task.teacherId !== currentUser.id
    ) {
      throw new ForbiddenException('Forbidden');
    }
    return task;
  }

  private assertTeacher(user: AuthenticatedUser) {
    if (!['teacher', 'superadmin'].includes(user.role)) {
      throw new ForbiddenException('Teacher privileges required');
    }
  }

  private parseJsonField(value: unknown, fallback: unknown) {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    if (typeof value !== 'string') {
      return value;
    }
    try {
      return JSON.parse(value) as unknown;
    } catch {
      throw new BadRequestException('Invalid JSON field');
    }
  }

  private readString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private readBoolean(value: unknown, fallback = false) {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      return ['true', '1', 'yes', 'on'].includes(value.toLowerCase());
    }
    return !!value;
  }

  private async setTaskProgress(
    task: ToolTaskDocument,
    stage: string,
    file?: StoredFile,
    currentIndex?: number,
  ) {
    const result = await this.toolTaskModel.updateOne(
      { _id: task._id, status: 'processing' },
      {
        $set: {
          progress: {
            stage,
            currentFileName: file?.originalName,
            currentIndex,
            stageStartedAt: new Date().toISOString(),
          },
        },
      },
    );
    return result.matchedCount > 0;
  }

  private async isTaskCancelled(id: string) {
    const task = await this.toolTaskModel.findById(id).select('status').lean();
    return task?.status === 'cancelled';
  }

  private plainTextToHtml(value: string) {
    return `<p>${this.escapeHtml(value).replace(/\n/g, '<br>')}</p>`;
  }

  private escapeHtml(value: string) {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private escapePlain(value: string) {
    return value.replace(/[<>]/g, '');
  }

  private async pushOrReplaceItem(
    task: ToolTaskDocument,
    item: Record<string, unknown>,
  ) {
    const filePath = item.filePath || item.fileName || '';
    const nextItems = (task.items || []).filter(
      (existing) => (existing.filePath || existing.fileName || '') !== filePath,
    );
    nextItems.push(item);
    task.items = nextItems;
    await task.save();
  }

  private finishTask(task: ToolTaskDocument) {
    if (task.status === 'cancelled') {
      return;
    }
    task.status = this.resolveFinalStatus(task);
    task.completedAt = new Date();
  }

  private resolveFinalStatus(task: ToolTaskDocument): ToolTaskStatus {
    if (task.successCount > 0 && task.failureCount > 0) {
      return 'partial_failed';
    }
    if (task.failureCount > 0 && task.successCount === 0) {
      return 'failed';
    }
    return 'completed';
  }

  private buildObjectiveSummary(items: Array<Record<string, unknown>>) {
    const scores = items
      .map((item) => Number(item.totalScore))
      .filter((score) => Number.isFinite(score));
    return {
      ...this.buildScoreSummary(scores),
      ...this.buildSyncSummary(items),
    };
  }

  private buildEssaySummary(items: Array<Record<string, unknown>>) {
    const scores = items
      .map((item) => Number(item.score))
      .filter((score) => Number.isFinite(score));
    return {
      ...this.buildScoreSummary(scores),
      ...this.buildSyncSummary(items),
    };
  }

  private buildScoreSummary(scores: number[]) {
    const totalScore = scores.reduce((sum, score) => sum + score, 0);
    return {
      scoredCount: scores.length,
      averageScore: scores.length
        ? Number((totalScore / scores.length).toFixed(2))
        : 0,
      maxScore: scores.length ? Math.max(...scores) : 0,
      minScore: scores.length ? Math.min(...scores) : 0,
    };
  }

  private buildSyncSummary(items: Array<Record<string, unknown>>) {
    const syncItems = items
      .map((item) => item.submissionSync as Record<string, unknown> | undefined)
      .filter((item): item is Record<string, unknown> => !!item);
    return {
      syncedSubmissions: syncItems.filter((item) =>
        ['created', 'updated'].includes(String(item.status)),
      ).length,
      skippedSubmissionSyncs: syncItems.filter(
        (item) => item.status === 'skipped',
      ).length,
      failedSubmissionSyncs: syncItems.filter(
        (item) => item.status === 'failed',
      ).length,
    };
  }

  private clampScore(score: unknown) {
    const numericScore = Number(score);
    if (!Number.isFinite(numericScore)) {
      return 0;
    }
    return Math.max(0, Math.min(100, numericScore));
  }

  private parseScoreConfigText(text: string): QuestionScoreConfig {
    const normalized = text
      .replace(/[—–－~～至到]/g, '-')
      .replace(/（/g, '(')
      .replace(/）/g, ')')
      .replace(/\s+/g, '');
    const result: QuestionScoreConfig = {};
    const consumed = new Set<string>();

    const addRange = (start: string, end: string, score: string) => {
      const startNum = Number(start);
      const endNum = Number(end);
      const scoreNum = Number(score);
      if (
        !Number.isInteger(startNum) ||
        !Number.isInteger(endNum) ||
        startNum <= 0 ||
        endNum < startNum ||
        endNum - startNum > 300 ||
        !Number.isFinite(scoreNum)
      ) {
        return;
      }
      for (let question = startNum; question <= endNum; question += 1) {
        result[String(question)] = scoreNum;
      }
    };

    const rangePattern =
      /(?:第)?(\d+)(?:题)?-(?:第)?(\d+)(?:题)?[^，,;；。]*?(?:每(?:小)?题|每题|每个|各)?(\d+(?:\.\d+)?)分/g;
    for (const match of normalized.matchAll(rangePattern)) {
      addRange(match[1], match[2], match[3]);
      consumed.add(match[0]);
    }

    const singlePattern =
      /(?:第)?(\d+)(?:题)[^，,;；。]*?(?:每(?:小)?题|每题|得|共|为)?(\d+(?:\.\d+)?)分/g;
    for (const match of normalized.matchAll(singlePattern)) {
      if (consumed.has(match[0])) {
        continue;
      }
      const score = Number(match[2]);
      if (Number.isFinite(score)) {
        result[match[1]] = score;
      }
    }

    return result;
  }

  private buildCsv(task: ToolTaskDocument) {
    if (task.type === 'mixed_grading') {
      const ids = Object.keys(task.config.questions as Record<string, unknown>);
      const compact = task.config.compact === true;
      const headers = compact ? ['姓名', ...ids.map((id) => `第${id}题得分`)] :
        ['姓名', '答题卡', '总分', '状态', ...ids.flatMap((id) => ['得分', '作答', '依据'].map((field) => `第${id}题${field}`))];
      const rows = task.items.filter((item) => !compact || item.studentName).map((item) => {
        const details = item.details as MixedDetails | undefined;
        return compact ? [item.studentName, ...ids.map((id) => details?.[id]?.score)] :
          [item.studentName, item.fileName, item.score, item.error || '已完成',
            ...ids.flatMap((id) => [details?.[id]?.score, details?.[id]?.answer, details?.[id]?.reason])];
      });
      return '\uFEFF' + [headers, ...rows].map((row) => row.map((value) =>
        this.escapeCsv(typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'" + value : value),
      ).join(',')).join('\r\n');
    }
    const headers =
      task.type === 'objective_grading'
        ? [
            '文件名',
            '学生姓名',
            '学号',
            '关联作业',
            '匹配状态',
            '总分',
            '状态',
            '同步状态',
            '提交记录ID',
            '错误',
          ]
        : [
            '文件名',
            '学生姓名',
            '学号',
            '关联作业',
            '匹配状态',
            '分数',
            '状态',
            '同步状态',
            '提交记录ID',
            '总评',
            '错误',
          ];
    const rows = (task.items || []).map((item) => {
      const matched = item.matchedStudent as
        | Record<string, unknown>
        | undefined;
      const sync = item.submissionSync as Record<string, unknown> | undefined;
      const syncText = sync
        ? [sync.status, sync.reason].filter(Boolean).join(':')
        : '';
      return task.type === 'objective_grading'
        ? [
            item.fileName,
            item.studentName,
            item.studentNumber,
            task.assignmentTitle,
            matched?.status,
            item.totalScore,
            item.status,
            syncText,
            sync?.submissionId,
            item.error,
          ]
        : [
            item.fileName,
            item.studentName,
            item.studentNumber,
            task.assignmentTitle,
            matched?.status,
            item.score,
            item.status,
            syncText,
            sync?.submissionId,
            item.summaryComment,
            item.error,
          ];
    });

    return `\uFEFF${[headers, ...rows]
      .map((row) => row.map((cell) => this.escapeCsv(cell)).join(','))
      .join('\n')}`;
  }

  private escapeCsv(value: unknown) {
    const text = value === undefined || value === null ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  }

  private toTaskPayload(
    item: ToolTaskDocument | (ToolTask & { _id?: { toString(): string } }),
  ) {
    const id = item._id?.toString?.() || '';
    return {
      id,
      _id: id,
      type: item.type,
      teacherId: item.teacherId,
      teacherName: item.teacherName,
      classId: item.classId,
      className: item.className,
      assignmentId: item.assignmentId,
      assignmentTitle: item.assignmentTitle,
      title: item.title,
      status: item.status,
      totalCount: item.totalCount,
      processedCount: item.processedCount,
      progress: item.progress,
      startedAt: item.startedAt,
      successCount: item.successCount,
      failureCount: item.failureCount,
      config: item.config,
      items: item.items || [],
      resultSummary: item.resultSummary || {},
      completedAt: item.completedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  private getErrorMessage(error: unknown) {
    return error instanceof Error ? error.message : 'Unknown error';
  }
}
