import { BaseController } from "@buildingai/base";
import { ExtensionWebController } from "@buildingai/core/decorators";
import { type UserPlayground } from "@buildingai/db";
import { Playground } from "@buildingai/decorators/playground.decorator";
import { Public } from "@buildingai/decorators/public.decorator";
import { UUIDValidationPipe } from "@buildingai/pipe/param-validate.pipe";
import { Body, Get, Param, Post, Query, UseInterceptors } from "@nestjs/common";

import { MediaUrlInterceptor } from "../../../../common/media-url.interceptor";
import { QueryDramaDto } from "../../dto";
import { DramaService } from "../../services/drama.service";
import { RecommendService } from "../../services/recommend.service";
import { SearchService } from "../../services/search.service";

/**
 * Drama (web / H5)
 */
@ExtensionWebController("drama")
@UseInterceptors(MediaUrlInterceptor)
export class DramaWebController extends BaseController {
    constructor(
        private readonly dramaService: DramaService,
        private readonly recommendService: RecommendService,
        private readonly searchService: SearchService,
    ) {
        super();
    }

    /**
     * Published drama list: filters + order (heat/new/views)
     */
    @Get("list")
    @Public()
    async list(@Query() dto: QueryDramaDto) {
        return this.dramaService.list({ ...dto, status: "published" as never });
    }

    /**
     * Personalized "For You": LightFM per-user ranking (rec-service); falls
     * back to heat order when the user is unknown or the service is down.
     */
    @Get("for-you")
    @Public()
    async forYou(
        @Query("userId") userId?: string,
        @Query("pageSize") pageSize = 20,
    ) {
        const n = Math.min(Math.max(Number(pageSize) || 20, 1), 50);
        const ids = await this.recommendService.recommend(userId || "", n);
        if (ids.length) {
            const dramas = await this.dramaService.findByIdsPreservingOrder(ids);
            if (dramas.length) return { items: dramas, source: "lightfm" };
        }
        const fallback = await this.dramaService.list({
            page: 1,
            pageSize: n,
            order: "heat",
            status: "published" as never,
        });
        return { items: fallback.items, source: "heat-fallback" };
    }

    /**
     * Vertical feed of published episodes (theater)
     */
    @Get("feed")
    @Public()
    async feed(@Query("cursor") cursor?: string, @Query("pageSize") pageSize = 10) {
        return this.dramaService.feed(cursor, Number(pageSize));
    }

    /**
     * Drama detail with published episodes; counts a view
     */
    @Get("detail/:id")
    @Public()
    async detail(@Param("id", UUIDValidationPipe) id: string) {
        const drama = await this.dramaService.findDramaById(id);
        await this.dramaService.incrementViewCount(id);
        return drama;
    }

    /**
     * Keyword search (logs the query for the hot-search ranking).
     * Public: guests search too.
     */
    @Post("search")
    @Public()
    async search(
        @Body("keyword") keyword: string,
        @Body("userId") userId?: string,
        @Body("pageSize") pageSize?: number,
    ) {
        const kw = (keyword ?? "").trim();
        const result = await this.dramaService.list({
            page: 1,
            pageSize: Math.min(Math.max(Number(pageSize) || 30, 1), 50),
            title: kw,
            order: "heat" as never,
            status: "published" as never,
        });
        await this.searchService.record(kw, userId, result.items.length);
        return result;
    }

    /**
     * Hot search keywords: last 24h volume, ranked descending
     */
    @Get("hot-search")
    @Public()
    async hotSearch(@Query("limit") limit?: string) {
        return this.searchService.hot(24, Number(limit) || 10);
    }
}
