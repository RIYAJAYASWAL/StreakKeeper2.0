import { ok, withAuth } from '@/server/lib/api';
import { markNotificationRead } from '@/server/services/notifications';

export const POST = withAuth<{ params: { id: string } }>(async (_req, { params, userId }) => {
  const result = await markNotificationRead(userId, params.id);
  return ok(result);
});
