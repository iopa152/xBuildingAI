import { BaseController } from "@buildingai/base";
import { ExtensionWebController } from "@buildingai/core/decorators";
import { Public } from "@buildingai/decorators/public.decorator";
import { UUIDValidationPipe } from "@buildingai/pipe/param-validate.pipe";
import { Get, Param, Query, UseInterceptors } from "@nestjs/common";

import { MediaUrlInterceptor } from "../../../../common/media-url.interceptor";
import { QueryDramaDto } from "../../dto";
import { DramaService } from "../../services/drama.service";
import { RecommendService } from "../../services/recommend.service";

/**
 * Drama (web / H5)
 */
@ExtensionWebController("drama")
@UseInterceptors(MediaUrlInterceptor)
export class DramaWebController extends BaseController {
    constructor(
        private readonly dramaService: DramaService,
        private readonly recommendService: RecommendService,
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
}
