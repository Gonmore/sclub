import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export function pageToOffset({ page, pageSize }: PaginationQuery) {
  return { limit: pageSize, offset: (page - 1) * pageSize };
}

export function paged<T>(data: T[], total: number, q: PaginationQuery) {
  return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
}
