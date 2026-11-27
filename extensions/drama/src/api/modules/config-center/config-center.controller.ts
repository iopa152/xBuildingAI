import { BaseController } from "@buildingai/base";
import { ExtensionConsoleController, ExtensionWebController } from "@buildingai/core/decorators";
import { Public } from "@buildingai/decorators/public.decorator";
import { Body, Get, Param, Post, Put, Query } from "@nestjs/common";
import { IsArray, IsBoolean, IsObject, IsOptional, IsString, MaxLength } from "class-validator";

import { ConfigCenterService } from "./config-center.service";

export class SaveProviderConfigDto {
    @IsBoolean()
    @IsOptional()
    enabled?: boolean;

    @IsObject()
    @IsOptional()
    config?: Record<string, unknown>;

    @IsString()
    @MaxLength(300)
    @IsOptional()
    remark?: string;
}

export class ImportConfigsDto {
    @IsArray()
    rows!: {
        category: string;
        provider: string;
        enabled?: boolean;
        config?: Record<string, unknown>;
        remark?: string;
    }[];
}

/**
 * 配置中心 (console)
 */
@ExtensionConsoleController("config-center", "配置中心")
export class ConfigCenterConsoleController extends BaseController {
    constructor(private readonly service: ConfigCenterService) {
        super();
    }

    /** hub cards */
    @Get()
    summary() {
        return this.service.summary();
    }

    /** provider rows of one category */
    @Get(":category")
    listByCategory(@Param("category") category: string) {
        return this.service.listByCategory(category);
    }

    @Put(":category/:provider")
    saveProvider(
        @Param("category") category: string,
        @Param("provider") provider: string,
        @Body() dto: SaveProviderConfigDto,
    ) {
        return this.service.saveProvider(category, provider, dto);
    }

    @Post(":category/:provider/test")
    testConnection(
        @Param("category") category: string,
        @Param("provider") provider: string,
    ) {
        return this.service.testConnection(category, provider);
    }

    @Post("email/smtp/send-test")
    sendTestEmail(@Body() dto: { to: string }) {
        return this.service.sendTestEmail(dto.to);
    }

    @Post("push/send-test")
    sendTestPush(@Body() dto: { title?: string; body?: string; target?: string }) {
        return this.service.sendPush(dto.title ?? "测试推送", dto.body ?? "HelloDrama 测试推送", dto.target);
    }

    @Post("sms/send-test")
    sendTestSms(@Body() dto: { to: string; message?: string }) {
        return this.service.sendSms(dto.to, dto.message ?? "HelloDrama 测试短信");
    }

    @Post("heat/compute")
    computeHeat() {
        return this.service.computeHeat();
    }

    @Get("export/all")
    exportAll() {
        return this.service.exportAll();
    }

    @Post("import/all")
    importAll(@Body() dto: ImportConfigsDto) {
        return this.service.importAll(dto.rows);
    }
}

/**
 * Public endpoints for the H5 side
 */
@ExtensionWebController("config-center")
export class ConfigCenterWebController extends BaseController {
    constructor(private readonly service: ConfigCenterService) {
        super();
    }

    /** customer-service entry (first enabled provider of customer_service) */
    @Get("customer-service")
    @Public()
    customerService() {
        return this.service.customerService();
    }

    /**
     * 短剧内容源开关（客户端启动读取）
     * GET /drama/api/config-center/content-source
     * → { provider: "csj", enabled: boolean, configured: boolean, appId, sdkVersion }
     */
    @Get("content-source")
    @Public()
    contentSource() {
        return this.service.contentSource();
    }

    /**
     * 激励视频策略（客户端读取）
     * GET /drama/api/config-center/ad-policy
     * → { enabled, everyN, randomMax, codeId, rewardName }
     */
    @Get("ad-policy")
    @Public()
    adPolicy() {
        return this.service.adPolicy();
    }
}
