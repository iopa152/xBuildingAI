import { InjectRepository } from "@buildingai/db/@nestjs/typeorm";
import { Repository } from "@buildingai/db/typeorm";
import { Injectable, Logger } from "@nestjs/common";

import { SearchLog } from "../../../db/entities/search-log.entity";
import { Drama } from "../../../db/entities/drama.entity";

/**
 * Search logging + hot search ranking (last 24h).
 */
@Injectable()
export class SearchService {
    private readonly logger = new Logger(SearchService.name);

    constructor(
        @InjectRepository(SearchLog)
        private readonly searchLogRepository: Repository<SearchLog>,
        @InjectRepository(Drama)
        private readonly dramaRepository: Repository<Drama>,
    ) {}

    /**
     * Record one search. Never throws: logging must not break search results.
     */
    async record(keyword: string, userId?: string, resultCount = 0) {
        const display = (keyword ?? "").trim();
        if (display.length < 2) return;
        const normalized = display.toLowerCase().slice(0, 100);
        try {
            await this.searchLogRepository.insert(
                this.searchLogRepository.create({
                    keyword: normalized,
                    display: display.slice(0, 100),
                    userId: userId || undefined,
                    resultCount,
                }),
            );
        } catch (err) {
            this.logger.warn(
                `search log skipped: ${err instanceof Error ? err.message : err}`,
            );
        }
    }

    /**
     * Top keywords of the last 24 hours, ranked by search volume.
     * Falls back to the most viewed drama titles when there is no traffic yet,
     * so the section is never empty on a fresh install.
     */
    async hot(sinceHours = 24, limit = 10) {
        const n = Math.min(Math.max(Number(limit) || 10, 1), 20);
        const since = new Date(Date.now() - Math.max(sinceHours, 1) * 3600_000);

        const rows = await this.searchLogRepository
            .createQueryBuilder("l")
            .select("l.keyword", "keyword")
            .addSelect("MIN(l.display)", "display")
            .addSelect("COUNT(*)::int", "count")
            .where("l.createdAt >= :since", { since })
            .groupBy("l.keyword")
            .orderBy("count", "DESC")
            .addOrderBy("MAX(l.createdAt)", "DESC")
            .limit(n)
            .getRawMany<{ keyword: string; display: string; count: number }>();

        if (rows.length) {
            const items = rows.map((r) => ({
                keyword: r.display || r.keyword,
                count: Number(r.count) || 0,
            }));
            // Pad with the hottest dramas so the block is never half-empty
            // while the search log is still warming up.
            if (items.length < n) {
                const seen = new Set(items.map((i) => i.keyword.toLowerCase()));
                const fill = await this.dramaRepository.find({
                    where: { status: "published" as never },
                    order: { heat: "DESC" },
                    take: n * 2,
                    select: ["id", "title", "heat"],
                });
                for (const d of fill) {
                    if (items.length >= n) break;
                    if (!d.title || seen.has(d.title.toLowerCase())) continue;
                    seen.add(d.title.toLowerCase());
                    items.push({ keyword: d.title, count: 0 });
                }
            }
            return { source: "search", sinceHours, items };
        }

        const fallback = await this.dramaRepository.find({
            where: { status: "published" as never },
            order: { heat: "DESC" },
            take: n,
            select: ["id", "title", "heat"],
        });
        return {
            source: "heat-fallback",
            sinceHours,
            items: fallback.map((d) => ({
                keyword: d.title,
                count: Number(d.heat) || 0,
            })),
        };
    }
}
