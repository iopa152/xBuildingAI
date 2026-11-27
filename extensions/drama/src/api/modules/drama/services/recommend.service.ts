import { Injectable, Logger } from "@nestjs/common";

/**
 * LightFM rec-service client (独立 FastAPI 服务，默认 127.0.0.1:8100)。
 * 已知用户 → /v1/recommend/{userId}（个性化打分 + 排除已看）；
 * 未登录/未知用户 → /v1/cold-start（热度榜）。
 * 服务不可用或超时一律返回空数组，由 controller 降级热度排序，不阻塞首页。
 */
@Injectable()
export class RecommendService {
    private readonly logger = new Logger(RecommendService.name);

    private readonly baseUrl =
        process.env.RECOMMEND_API_URL || "http://127.0.0.1:8100";
    private readonly apiKey = process.env.RECOMMEND_API_KEY || "rec-dev-key";

    private async fetchIds(path: string, n: number): Promise<string[]> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2000);
        try {
            const res = await fetch(`${this.baseUrl}${path}`, {
                headers: { "X-Rec-Key": this.apiKey },
                signal: controller.signal,
            });
            if (!res.ok) {
                throw new Error(`rec-service ${res.status}`);
            }
            const body = (await res.json()) as { items?: { drama_id: string }[] };
            return (body.items ?? [])
                .map((it) => it.drama_id)
                .filter(Boolean)
                .slice(0, n);
        } catch (err) {
            this.logger.warn(`recommend fallback: ${(err as Error).message}`);
            return [];
        } finally {
            clearTimeout(timer);
        }
    }

    /**
     * 个性化推荐（已登录）；rec-service 未训练/未知用户时自动降级热度榜。
     */
    async recommend(userId: string, n = 20): Promise<string[]> {
        if (!userId) return this.coldStart(n);
        return this.fetchIds(
            `/v1/recommend/${encodeURIComponent(userId)}?n=${n}`,
            n,
        );
    }

    async coldStart(n = 20): Promise<string[]> {
        return this.fetchIds(`/v1/cold-start?n=${n}`, n);
    }
}
