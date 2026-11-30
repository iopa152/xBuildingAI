import { Module } from "@nestjs/common";

import { WalletWebController } from "./controllers/web/wallet.web.controller";
import { WalletService } from "./services/wallet.service";

@Module({
    controllers: [WalletWebController],
    providers: [WalletService],
    exports: [WalletService],
})
export class WalletModule {}
