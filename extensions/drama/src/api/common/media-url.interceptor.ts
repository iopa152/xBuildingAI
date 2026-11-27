import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";

/** 后端历史数据里把媒资地址写成了 http://localhost:4090/...，换设备/换域名就全裂。
 *  这里在出参时统一改写为「当前请求的源」，并支持 DRAMA_MEDIA_BASE_URL 强制覆盖。 */
const LOOPBACK_PREFIXES = ["http://localhost:4090", "http://127.0.0.1:4090"];

function resolveOrigin(req: any): string {
    const forced = process.env.DRAMA_MEDIA_BASE_URL?.trim();
    if (forced) return forced.replace(/\/+$/, "");
    const proto = (req.headers["x-forwarded-proto"] as string) || req.protocol || "http";
    const host = (req.headers["x-forwarded-host"] as string) || (req.headers.host as string) || "";
    if (!host) return "";
    return `${proto}://${host}`;
}

function rewriteValue(value: any, origin: string, depth = 0): any {
    if (origin.length === 0 || depth > 12) return value;
    if (typeof value === "string") {
        let out = value;
        for (const prefix of LOOPBACK_PREFIXES) {
            if (out.includes(prefix)) out = out.split(prefix).join(origin);
        }
        return out;
    }
    if (value === null || typeof value !== "object") return value;
    if (value instanceof Date || Buffer.isBuffer(value)) return value;
    if (Array.isArray(value)) {
        const arr: any[] = new Array(value.length);
        for (let i = 0; i < value.length; i++) arr[i] = rewriteValue(value[i], origin, depth + 1);
        return arr;
    }
    // 复制成纯对象，避免改动 service 里可能被缓存/复用的实体
    const out: Record<string, any> = {};
    for (const key of Object.keys(value)) out[key] = rewriteValue(value[key], origin, depth + 1);
    return out;
}

@Injectable()
export class MediaUrlInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        if (context.getType() !== "http") return next.handle();
        const req = context.switchToHttp().getRequest();
        const origin = resolveOrigin(req);
        if (origin.length === 0) return next.handle();
        return next.handle().pipe(
            map((body) => rewriteValue(body, origin)),
        );
    }
}
