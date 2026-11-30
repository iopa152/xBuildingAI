import { ExtensionEntity } from "@buildingai/core/decorators";
import { Column, CreateDateColumn, Index, PrimaryGeneratedColumn } from "typeorm";

/**
 * One row per search request. Used to rank the "hot search" list by the
 * last day's search volume; older rows are pruned by the retention query.
 */
@ExtensionEntity()
@Index("idx_search_log_keyword_time", ["keyword", "createdAt"])
@Index("idx_search_log_time", ["createdAt"])
export class SearchLog {
    @PrimaryGeneratedColumn("uuid")
    id: string;

    /**
     * Normalized keyword (trimmed, lower-cased for ranking)
     */
    @Column({ type: "varchar", length: 100, comment: "搜索关键词(已归一化)" })
    keyword: string;

    /**
     * Display form of the keyword as the user typed it
     */
    @Column({ type: "varchar", length: 100, default: "", comment: "原始关键词" })
    display: string;

    @Column({ type: "uuid", nullable: true, comment: "用户ID(游客为空)" })
    userId?: string;

    @Column({ type: "int", default: 0, comment: "结果数" })
    resultCount: number;

    @CreateDateColumn({ comment: "搜索时间" })
    createdAt: Date;
}
