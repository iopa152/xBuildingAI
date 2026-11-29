import { BaseService } from "@buildingai/base";
import { InjectRepository } from "@buildingai/db/@nestjs/typeorm";
import { DataSource, IsNull, Not, Repository } from "@buildingai/db/typeorm";
import { HttpErrorFactory } from "@buildingai/errors";
import { ExtensionBillingService } from "@buildingai/extension-sdk";
import { OpsService } from "../../ops/services/ops.service";
import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import {
    CheckinRecord,
    TaskConfig,
    TaskRecord,
    TaskType,
} from "../../../db/entities/task-entities.entity";

/**
 * 7-day checkin reward cycle (coins per day 1..7)
 */
export const CHECKIN_REWARDS = [10, 20, 30, 40, 50, 80, 150];

/**
 * Tasks bumped together when a user watches a full episode.
 * Each code has its own target, so one episode advances all of them.
 */
export const WATCH_TASK_CODES = [
    "daily_watch",
    "daily_watch_5",
    "daily_watch_10",
    "daily_watch_20",
    "daily_watch_50",
    "daily_watch_minutes",
];

/**
 * Default task catalog, mirrored by the APK rewards page.
 * `first_*` codes are bumped by the watch module; `follow_*` codes are
 * self-reported by the client (no server-side way to verify a follow).
 */
const DEFAULT_TASKS: Array<Partial<TaskConfig>> = [
    { code: "first_favorite", name: "首次收藏短剧", type: TaskType.ONCE, target: 1, reward: 50, sort: 300, description: "收藏任意一部短剧" },
    { code: "first_like", name: "首次点赞剧集", type: TaskType.ONCE, target: 1, reward: 50, sort: 290, description: "点赞任意一集" },
    { code: "first_comment", name: "首次发表评论", type: TaskType.ONCE, target: 1, reward: 50, sort: 280, description: "发表任意一条评论" },
    { code: "first_rating", name: "首次评分短剧", type: TaskType.ONCE, target: 1, reward: 50, sort: 270, description: "给任意一部短剧评分" },
    { code: "follow_tiktok", name: "关注TikTok", type: TaskType.ONCE, target: 1, reward: 50, sort: 320, description: "关注官方 TikTok 账号" },
    { code: "follow_instagram", name: "关注Instagram", type: TaskType.ONCE, target: 1, reward: 50, sort: 310, description: "关注官方 Instagram 账号" },
    { code: "daily_share", name: "分享给好友", type: TaskType.DAILY, target: 1, reward: 20, sort: 200, description: "每天分享 1 次" },
    { code: "daily_watch_minutes", name: "观看3分钟", type: TaskType.DAILY, target: 3, reward: 10, sort: 190, description: "每天观看满 3 分钟" },
    { code: "daily_watch", name: "观看3集", type: TaskType.DAILY, target: 3, reward: 10, sort: 180, description: "每天观看 3 集短剧" },
    { code: "daily_watch_5", name: "观看5集", type: TaskType.DAILY, target: 5, reward: 15, sort: 170, description: "每天观看 5 集短剧" },
    { code: "daily_watch_10", name: "观看10集", type: TaskType.DAILY, target: 10, reward: 25, sort: 160, description: "每天观看 10 集短剧" },
    { code: "daily_watch_20", name: "观看20集", type: TaskType.DAILY, target: 20, reward: 40, sort: 150, description: "每天观看 20 集短剧" },
    { code: "daily_watch_50", name: "观看50集", type: TaskType.DAILY, target: 50, reward: 80, sort: 140, description: "每天观看 50 集短剧" },
];

/**
 * Check-in + task progress + reward claiming.
 * All coin grants go through the platform billing service (account log included).
 */
@Injectable()
export class TaskService extends BaseService<TaskConfig> implements OnModuleInit {
    private readonly logger = new Logger(TaskService.name);

    constructor(
        @InjectRepository(CheckinRecord)
        private readonly checkinRepository: Repository<CheckinRecord>,
        @InjectRepository(TaskConfig)
        private readonly taskConfigRepository: Repository<TaskConfig>,
        @InjectRepository(TaskRecord)
        private readonly taskRecordRepository: Repository<TaskRecord>,
        private readonly billingService: ExtensionBillingService,
        private readonly opsService: OpsService,
        private readonly dataSource: DataSource,
    ) {
        super(taskConfigRepository);
    }

    /**
     * Ensure the default task catalog exists. Only inserts missing codes so
     * admin edits (reward / enabled / sort) are never overwritten.
     */
    async onModuleInit() {
        try {
            const existing = await this.taskConfigRepository.find({ select: ["code"] });
            const known = new Set(existing.map((c) => c.code));
            const missing = DEFAULT_TASKS.filter((t) => !known.has(t.code!));
            if (!missing.length) return;
            await this.taskConfigRepository.insert(
                missing.map((t) => this.taskConfigRepository.create({ ...t, status: true })),
            );
            this.logger.log(`task catalog seeded: ${missing.map((t) => t.code).join(", ")}`);
        } catch (err) {
            this.logger.warn(
                `task catalog seed skipped: ${err instanceof Error ? err.message : err}`,
            );
        }
    }

    // ---------------- checkin ----------------

    /**
     * Today's checkin state + calendar for the current 7-day cycle
     */
    async checkinStatus(userId: string) {
        const today = this.today();
        const cycle = await this.opsService.getCheckinConfig();

        const records = await this.checkinRepository.find({
            where: { userId },
            order: { checkinDate: "DESC" },
            take: 30,
        });
        const checkedToday = records.some((r) => r.checkinDate === today);

        // consecutive days ending today or yesterday
        const dateSet = new Set(records.map((r) => r.checkinDate));
        let consecutive = 0;
        const cursor = new Date(today + "T00:00:00Z");
        if (!checkedToday) {
            cursor.setUTCDate(cursor.getUTCDate() - 1);
        }
        while (dateSet.has(cursor.toISOString().slice(0, 10))) {
            consecutive += 1;
            cursor.setUTCDate(cursor.getUTCDate() - 1);
        }

        // position in the current cycle: total recent checkins modulo 7
        const cyclePosition = (records.length % 7) || (checkedToday ? 7 : 0);
        const nextDayNo = checkedToday
            ? (cyclePosition % 7) + 1
            : Math.max(1, cyclePosition + 1);

        return {
            checkedToday,
            consecutive,
            cyclePosition,
            rewards: cycle,
            todayReward: cycle[nextDayNo - 1],
            nextReward: cycle[(nextDayNo % 7)],
            recentDates: records.slice(0, 7).map((r) => r.checkinDate),
        };
    }

    /**
     * Do today's checkin; unique (userId, date) prevents double reward
     */
    async checkin(userId: string) {
        const today = this.today();
        const existing = await this.checkinRepository.findOneBy({ userId, checkinDate: today });
        if (existing) {
            throw HttpErrorFactory.badRequest("今日已签到");
        }

        const count = await this.checkinRepository.count({ where: { userId } });
        const dayNo = (count % 7) + 1;
        const cycleReward = await this.opsService.getCheckinConfig();
        const coins = cycleReward[dayNo - 1];

        return this.dataSource.transaction(async (em) => {
            const record = em.create(CheckinRecord, {
                userId,
                checkinDate: today,
                dayNo,
                coins,
            });
            await em.insert(CheckinRecord, record).catch((err) => {
                if ((err as { code?: string }).code === "23505") {
                    throw HttpErrorFactory.badRequest("今日已签到");
                }
                throw err;
            });
            await this.billingService.addUserPower(
                { userId, amount: coins, remark: `签到奖励 第${dayNo}天` },
                em,
            );
            return { dayNo, coins };
        });
    }

    // ---------------- tasks ----------------

    /**
     * Enabled task configs + current user's progress/claim state
     */
    async taskList(userId?: string) {
        const today = this.today();
        const configs = await this.taskConfigRepository.find({
            where: { status: true },
            order: { sort: "DESC" },
        });
        const codes = configs.map((c) => c.code);
        const records = userId && codes.length
            ? await this.taskRecordRepository
                  .createQueryBuilder("r")
                  .where("r.userId = :userId", { userId })
                  .andWhere("r.taskCode IN (:...codes)", { codes })
                  .andWhere(
                      "(r.progressDate IS NULL OR r.progressDate = :today)",
                      { today },
                  )
                  .getMany()
            : [];
        const recordMap = new Map(records.map((r) => [r.taskCode, r]));

        return configs.map((config) => {
            const record = recordMap.get(config.code);
            return {
                code: config.code,
                name: config.name,
                type: config.type,
                target: config.target,
                reward: config.reward,
                description: config.description,
                progress: record?.progress ?? 0,
                completed: Boolean(record?.completedAt),
                rewarded: Boolean(record?.rewardedAt),
            };
        });
    }

    /**
     * Internal: bump progress for a user's task (daily or once).
     * dedupeKey (e.g. episodeId) is stored in detail and skips repeat events.
     */
    async bumpProgress(userId: string, code: string, increment = 1, dedupeKey?: string) {
        const config = await this.taskConfigRepository.findOneBy({ code, status: true });
        if (!config) return;

        const dateValue = config.type === TaskType.DAILY ? this.today() : null;
        const record = await this.taskRecordRepository.findOne({
            where: { userId, taskCode: code, progressDate: dateValue as never },
        });

        if (!record) {
            const created = this.taskRecordRepository.create({
                userId,
                taskCode: code,
                progressDate: dateValue,
                progress: increment,
                detail: dedupeKey ? { episodeIds: [dedupeKey] } : undefined,
            });
            if (increment >= config.target) {
                created.completedAt = new Date();
            }
            await this.taskRecordRepository.insert(created).catch(() => undefined);
            return;
        }

        if (record.completedAt) return;

        if (dedupeKey) {
            const seen = record.detail?.episodeIds ?? [];
            if (seen.includes(dedupeKey)) return;
            seen.push(dedupeKey);
            const progress = record.progress + increment;
            await this.taskRecordRepository.update(
                { id: record.id },
                {
                    progress,
                    detail: { episodeIds: seen },
                    ...(progress >= config.target ? { completedAt: new Date() } : {}),
                },
            );
            return;
        }

        const progress = record.progress + increment;
        await this.taskRecordRepository.update(
            { id: record.id },
            {
                progress,
                ...(progress >= config.target ? { completedAt: new Date() } : {}),
            },
        );
    }

    /**
     * Claim a completed task reward; rewardedAt marks claim state
     */
    async claim(userId: string, code: string) {
        const config = await this.taskConfigRepository.findOneBy({ code, status: true });
        if (!config) {
            throw HttpErrorFactory.notFound("任务不存在");
        }
        const dateValue = config.type === TaskType.DAILY ? this.today() : null;
        const record = await this.taskRecordRepository.findOne({
            where: { userId, taskCode: code, progressDate: dateValue as never },
        });
        if (!record?.completedAt) {
            throw HttpErrorFactory.badRequest("任务尚未完成");
        }
        if (record.rewardedAt) {
            throw HttpErrorFactory.badRequest("奖励已领取");
        }

        return this.dataSource.transaction(async (em) => {
            const updated = await em
                .createQueryBuilder()
                .update(TaskRecord)
                .set({ rewardedAt: new Date() })
                .where("id = :id AND rewardedAt IS NULL", { id: record.id })
                .execute();
            if (!updated.affected) {
                throw HttpErrorFactory.badRequest("奖励已领取");
            }
            await this.billingService.addUserPower(
                { userId, amount: config.reward, remark: `任务奖励 ${config.name}` },
                em,
            );
            return { reward: config.reward };
        });
    }

    /**
     * Self-reported task (follow_*): the client cannot prove a social follow,
     * so tapping "go" completes it once and pays out in the same call.
     */
    async selfReport(userId: string, code: string) {
        if (!code.startsWith("follow_")) {
            throw HttpErrorFactory.badRequest("该任务不支持自助完成");
        }
        const config = await this.taskConfigRepository.findOneBy({ code, status: true });
        if (!config) throw HttpErrorFactory.notFound("任务不存在");

        const existing = await this.taskRecordRepository.findOne({
            where: { userId, taskCode: code, progressDate: IsNull() as never },
        });
        if (existing?.rewardedAt) {
            throw HttpErrorFactory.badRequest("奖励已领取");
        }

        return this.dataSource.transaction(async (em) => {
            if (existing) {
                await em.update(
                    TaskRecord,
                    { id: existing.id },
                    { progress: config.target, completedAt: existing.completedAt ?? new Date(), rewardedAt: new Date() },
                );
            } else {
                await em.insert(
                    TaskRecord,
                    em.create(TaskRecord, {
                        userId,
                        taskCode: code,
                        progress: config.target,
                        completedAt: new Date(),
                        rewardedAt: new Date(),
                    }),
                );
            }
            await this.billingService.addUserPower(
                { userId, amount: config.reward, remark: `任务奖励 ${config.name}` },
                em,
            );
            return { reward: config.reward };
        });
    }

    /**
     * One-time reward for enabling notification permission (+100 coins).
     * Idempotent via a task_record row with a fixed code.
     */
    async notificationReward(userId: string) {
        const code = "notification_reward";
        const existing = await this.taskRecordRepository.findOneBy({ userId, taskCode: code });
        if (existing) {
            throw HttpErrorFactory.badRequest("奖励已领取");
        }
        const record = this.taskRecordRepository.create({
            userId,
            taskCode: code,
            progress: 1,
            completedAt: new Date(),
            rewardedAt: new Date(),
        });
        await this.dataSource.transaction(async (em) => {
            await em.insert(TaskRecord, record);
            await this.billingService.addUserPower(
                { userId, amount: 100, remark: "开启通知奖励" },
                em,
            );
        });
        return { reward: 100 };
    }

    // ---------------- console ----------------

    async listConfigs() {
        return this.taskConfigRepository.find({ order: { sort: "DESC" } });
    }

    async createConfig(dto: Partial<TaskConfig>) {
        const existing = await this.taskConfigRepository.findOneBy({ code: dto.code });
        if (existing) {
            throw HttpErrorFactory.badRequest("任务编码已存在");
        }
        return this.taskConfigRepository.save(this.taskConfigRepository.create(dto));
    }

    async updateConfig(id: string, dto: Partial<TaskConfig>) {
        await this.taskConfigRepository.update({ id }, dto);
    }

    async deleteConfig(id: string) {
        await this.taskConfigRepository.delete({ id });
    }

    async listRecords(query: {
        page?: number;
        pageSize?: number;
        taskCode?: string;
        rewarded?: string;
    }) {
        const [items, total] = await this.taskRecordRepository.findAndCount({
            where: {
                ...(query.taskCode ? { taskCode: query.taskCode } : {}),
                ...(query.rewarded === "true" ? { rewardedAt: Not(IsNull()) } : {}),
            },
            order: { createdAt: "DESC" },
            skip: ((query.page ?? 1) - 1) * (query.pageSize ?? 20),
            take: query.pageSize ?? 20,
        });
        return { items, total, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
    }

    /**
     * Check-in records for the console
     */
    async listCheckins(query: { page?: number; pageSize?: number; userId?: string }) {
        const [items, total] = await this.checkinRepository.findAndCount({
            where: query.userId ? { userId: query.userId } : {},
            order: { createdAt: "DESC" },
            skip: ((query.page ?? 1) - 1) * (query.pageSize ?? 20),
            take: query.pageSize ?? 20,
        });
        return { items, total, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
    }

    private today(): string {
        return new Date().toISOString().slice(0, 10);
    }
}

/**
 * Internal helper used by watch/unlock modules to bump task progress.
 * Kept as a separate injectable so domain modules do not depend on console APIs.
 */
@Injectable()
export class TaskTriggerService {
    constructor(private readonly taskService: TaskService) {}

    async onWatched(userId: string, episodeId?: string) {
        // one finished episode advances every watch task (each has its own target)
        for (const code of WATCH_TASK_CODES) {
            await this.taskService.bumpProgress(userId, code, 1, episodeId).catch((err) => this.swallow(err));
        }
    }

    async onLiked(userId: string) {
        await this.taskService
            .bumpProgress(userId, "daily_like")
            .catch((err) => this.swallow(err));
    }

    /**
     * Generic task bump used by other domain modules
     */
    async bump(code: string, userId: string) {
        await this.taskService
            .bumpProgress(userId, code, 1)
            .catch((err) => this.swallow(err));
    }

    private swallow(err: unknown) {
        // progress tracking must never break the main flow
        new Logger(TaskTriggerService.name).warn(
            `task progress bump failed: ${err instanceof Error ? err.message : err}`,
        );
    }
}
