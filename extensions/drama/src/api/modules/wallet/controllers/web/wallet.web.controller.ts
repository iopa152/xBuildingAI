import { BaseController } from "@buildingai/base";
import { ExtensionWebController } from "@buildingai/core/decorators";
import { type UserPlayground } from "@buildingai/db";
import { Playground } from "@buildingai/decorators/playground.decorator";
import { Get, Query } from "@nestjs/common";

import { WalletService } from "../../services/wallet.service";

/**
 * Wallet activity feed (web / H5 / APP)
 */
@ExtensionWebController("wallet")
export class WalletWebController extends BaseController {
    constructor(private readonly walletService: WalletService) {
        super();
    }

    /**
     * Coin movements or paid top-ups of the current user.
     * type=consume -> account log (earn + spend); type=recharge -> paid orders
     */
    @Get("records")
    async records(
        @Playground() user: UserPlayground,
        @Query("type") type?: string,
        @Query("page") page?: string,
        @Query("pageSize") pageSize?: string,
    ) {
        const kind = type === "recharge" ? "recharge" : "consume";
        return this.walletService.records(user.id, kind, Number(page) || 1, Number(pageSize) || 20);
    }
}
