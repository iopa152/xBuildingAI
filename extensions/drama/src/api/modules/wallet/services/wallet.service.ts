import { DataSource } from "@buildingai/db/typeorm";
import { Injectable } from "@nestjs/common";

/**
 * Wallet activity feed shown on the wallet page.
 *
 * - consume: every coin movement of the user (earn / spend), from account_log
 * - recharge: paid top-up orders, from recharge_order
 *
 * Raw SQL keeps the extension free of platform entity/schema assumptions.
 */
@Injectable()
export class WalletService {
    constructor(private readonly dataSource: DataSource) {}

    async records(
        userId: string,
        type: "consume" | "recharge",
        page = 1,
        pageSize = 20,
    ) {
        const p = Math.max(Number(page) || 1, 1);
        const size = Math.min(Math.max(Number(pageSize) || 20, 1), 50);
        const offset = (p - 1) * size;

        if (type === "recharge") return this.rechargeRecords(userId, size, offset, p);
        return this.consumeRecords(userId, size, offset, p);
    }

    private async consumeRecords(userId: string, size: number, offset: number, page: number) {
        const items = await this.dataSource.query(
            `SELECT id, remark, change_amount, left_amount, action, created_at
               FROM public.account_log
              WHERE user_id = $1
              ORDER BY created_at DESC
              LIMIT $2 OFFSET $3`,
            [userId, size, offset],
        );
        const [{ total }] = await this.dataSource.query(
            `SELECT COUNT(*)::int AS total FROM public.account_log WHERE user_id = $1`,
            [userId],
        );
        return {
            type: "consume",
            total,
            page,
            pageSize: size,
            items: items.map((r: Record<string, unknown>) => {
                const remark = (r.remark as string) || "";
                // Split "签到奖励 第3天" / "任务奖励 首次点赞剧集" into a code the
                // client can localize, keeping the raw text as a fallback.
                let kind = "other";
                let dayNo = 0;
                let name = remark;
                if (remark.startsWith("签到奖励")) {
                    kind = "checkin";
                    const m = remark.match(/第(\d+)天/);
                    dayNo = m ? Number(m[1]) : 0;
                    name = "";
                } else if (remark.startsWith("任务奖励")) {
                    kind = "task";
                    name = remark.replace("任务奖励", "").trim();
                }
                return {
                    id: r.id,
                    kind,
                    dayNo,
                    name,
                    title: remark || (Number(r.action) === 1 ? "Coins earned" : "Coins spent"),
                    amount: Number(r.change_amount) || 0,
                    balance: Number(r.left_amount) || 0,
                    time: r.created_at,
                };
            }),
        };
    }

    private async rechargeRecords(userId: string, size: number, offset: number, page: number) {
        const items = await this.dataSource.query(
            `SELECT id, order_no, power, give_power, total_amount, pay_status, pay_time, created_at
               FROM public.recharge_order
              WHERE user_id = $1 AND pay_status = 1
              ORDER BY created_at DESC
              LIMIT $2 OFFSET $3`,
            [userId, size, offset],
        );
        const [{ total }] = await this.dataSource.query(
            `SELECT COUNT(*)::int AS total
               FROM public.recharge_order
              WHERE user_id = $1 AND pay_status = 1`,
            [userId],
        );
        return {
            type: "recharge",
            total,
            page,
            pageSize: size,
            items: items.map((r: Record<string, unknown>) => {
                const coins = (Number(r.power) || 0) + (Number(r.give_power) || 0);
                return {
                    id: r.id,
                    title: `${coins} coins`,
                    amount: coins,
                    money: Number(r.total_amount) || 0,
                    orderNo: r.order_no,
                    time: r.pay_time || r.created_at,
                };
            }),
        };
    }
}
