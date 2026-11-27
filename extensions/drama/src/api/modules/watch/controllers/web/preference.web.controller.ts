import { InjectRepository } from "@buildingai/db/@nestjs/typeorm";
import { type UserPlayground } from "@buildingai/db";
import { Playground } from "@buildingai/decorators/playground.decorator";
import { Body, Get, Put, UseInterceptors } from "@nestjs/common";
import { Repository } from "@buildingai/db/typeorm";
import { BaseController } from "@buildingai/base";
import { ExtensionWebController } from "@buildingai/core/decorators";

import { MediaUrlInterceptor } from "../../../../common/media-url.interceptor";
import { UserPreference } from "../../../../db/entities/watch-entities.entity";

const GENDERS = new Set(["female", "male"]);

@ExtensionWebController("user")
@UseInterceptors(MediaUrlInterceptor)
export class PreferenceWebController extends BaseController {
    constructor(
        @InjectRepository(UserPreference)
        private readonly prefRepository: Repository<UserPreference>,
    ) {
        super();
    }

    @Get("preference")
    async getPreference(@Playground() user: UserPlayground) {
        const row = await this.prefRepository.findOneBy({ userId: user.id });
        return {
            gender: row?.gender ?? "female",
            tags: row?.tags ?? [],
        };
    }

    @Put("preference")
    async savePreference(
        @Playground() user: UserPlayground,
        @Body() dto: { gender?: string; tags?: string[] },
    ) {
        const gender = GENDERS.has(dto?.gender ?? "") ? dto!.gender! : "female";
        const tags = Array.isArray(dto?.tags)
            ? dto!.tags.filter((t) => typeof t === "string").slice(0, 40)
            : [];
        const existing = await this.prefRepository.findOneBy({ userId: user.id });
        if (existing) {
            await this.prefRepository.update(
                { id: existing.id },
                { gender, tags, updatedAt: new Date() },
            );
        } else {
            await this.prefRepository.insert(
                this.prefRepository.create({ userId: user.id, gender, tags }),
            );
        }
        return { gender, tags };
    }
}
