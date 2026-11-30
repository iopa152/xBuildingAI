import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";

import { MediaUrlInterceptor } from "../common/media-url.interceptor";
import { BannerModule } from "./banner/banner.module";
import { CategoryModule } from "./category/category.module";
import { ConfigCenterModule } from "./config-center/config-center.module";
import { DistributionModule } from "./config-center/distribution.module";
import { DramaModule } from "./drama/drama.module";
import { EpisodeModule } from "./episode/episode.module";
import { HelpModule } from "./help/help.module";
import { MallModule } from "./mall/mall.module";
import { MemberModule } from "./member/member.module";
import { NovelModule } from "./novel/novel.module";
import { OpsModule } from "./ops/ops.module";
import { PayModule } from "./pay/pay.module";
import { StatsModule } from "./stats/stats.module";
import { SystemModule } from "./system/system.module";
import { VodModule } from "./vod/vod.module";
import { PromotionModule } from "./promotion/promotion.module";
import { TaskModule } from "./task/task.module";
import { UnlockModule } from "./unlock/unlock.module";
import { WalletModule } from "./wallet/wallet.module";
import { WatchModule } from "./watch/watch.module";

@Module({
    imports: [
        CategoryModule,
        ConfigCenterModule,
        DistributionModule,
        DramaModule,
        EpisodeModule,
        BannerModule,
        UnlockModule,
        WatchModule,
        WalletModule,
        TaskModule,
        PromotionModule,
        PayModule,
        HelpModule,
        MemberModule,
        MallModule,
        NovelModule,
        VodModule,
        StatsModule,
        OpsModule,
        SystemModule,
    ],
    providers: [{ provide: APP_INTERCEPTOR, useClass: MediaUrlInterceptor }],
    exports: [
        CategoryModule,
        DramaModule,
        EpisodeModule,
        BannerModule,
        UnlockModule,
        WatchModule,
        WalletModule,
        TaskModule,
        PromotionModule,
        PayModule,
        HelpModule,
        MemberModule,
        MallModule,
        NovelModule,
        VodModule,
        StatsModule,
        OpsModule,
        SystemModule,
    ],
})
export class AppModule {}
