import { BaseController } from "@buildingai/base";
import { ExtensionWebController } from "@buildingai/core/decorators";
import { type UserPlayground } from "@buildingai/db";
import { Playground } from "@buildingai/decorators/playground.decorator";
import { Public } from "@buildingai/decorators/public.decorator";
import { Body, Get, Post, UseInterceptors } from "@nestjs/common";

import { MediaUrlInterceptor } from "../../../../common/media-url.interceptor";
import { TaskService } from "../../services/task.service";

/**
 * Check-in & tasks (web / H5)
 */
@ExtensionWebController("task")
@UseInterceptors(MediaUrlInterceptor)
export class TaskWebController extends BaseController {
    constructor(private readonly taskService: TaskService) {
        super();
    }

    @Get("checkin/status")
    async checkinStatus(@Playground() user: UserPlayground) {
        return this.taskService.checkinStatus(user.id);
    }

    @Post("checkin/do")
    async checkin(@Playground() user: UserPlayground) {
        return this.taskService.checkin(user.id);
    }

    /**
     * Task list with the caller's progress (requires login)
     */
    @Get("list")
    async list(@Playground() user: UserPlayground) {
        return this.taskService.taskList(user.id);
    }

    /**
     * Public task catalog (guest view, zero progress)
     */
    @Get("configs")
    @Public()
    async configs() {
        return this.taskService.taskList();
    }

    @Post("claim")
    async claim(@Playground() user: UserPlayground, @Body("code") code: string) {
        return this.taskService.claim(user.id, code);
    }

    /**
     * Self-reported follow tasks (client cannot verify a social follow)
     */
    @Post("report")
    async report(@Playground() user: UserPlayground, @Body("code") code: string) {
        return this.taskService.selfReport(user.id, code);
    }

    /**
     * One-time reward for enabling notification permission (+100 coins)
     */
    @Post("notify-reward")
    async notifyReward(@Playground() user: UserPlayground) {
        return this.taskService.notificationReward(user.id);
    }
}
