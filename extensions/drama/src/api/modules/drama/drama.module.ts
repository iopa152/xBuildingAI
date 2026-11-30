import { TypeOrmModule } from "@buildingai/db/@nestjs/typeorm";
import { Module } from "@nestjs/common";

import { Drama } from "../../db/entities/drama.entity";
import { DramaCategory } from "../../db/entities/drama-category.entity";
import { Episode } from "../../db/entities/episode.entity";
import { SearchLog } from "../../db/entities/search-log.entity";
import { DramaController } from "./controllers/console/drama.controller";
import { DramaWebController } from "./controllers/web/drama.web.controller";
import { DramaService } from "./services/drama.service";
import { RecommendService } from "./services/recommend.service";
import { SearchService } from "./services/search.service";

@Module({
    imports: [TypeOrmModule.forFeature([Drama, DramaCategory, Episode, SearchLog])],
    controllers: [DramaController, DramaWebController],
    providers: [DramaService, RecommendService, SearchService],
    exports: [DramaService],
})
export class DramaModule {}
