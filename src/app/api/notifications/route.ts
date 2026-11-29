import { z } from 'zod';
import { ok, parseQuery, withAuth } from '@/server/lib/api';
import { listUserNotifications, markAllNotificationsRead } from '@/server/services/notifications';

const listNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const GET = withAuth(async (req, { userId }) => {
  const query = parseQuery(req, listNotificationsQuerySchema);
  const result = await listUserNotifications(userId, { limit: query.limit });
  return ok(result);
});

export const PATCH = withAuth(async (_req, { userId }) => {
  const result = await markAllNotificationsRead(userId);
  return ok(result);
});
