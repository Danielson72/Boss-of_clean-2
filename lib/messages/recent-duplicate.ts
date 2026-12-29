import type { SupabaseClient } from '@supabase/supabase-js';

// A retried send (double tap, network retry after the message was saved) must
// not save the same message twice or notify twice. If the same sender posted
// the same text in the same conversation a moment ago, the route returns that
// message instead of inserting a new one.

export const DUPLICATE_MESSAGE_WINDOW_MS = 30_000;

export async function findRecentDuplicateMessage(
  client: SupabaseClient,
  args: { conversationId: string; senderId: string; content: string; now?: () => Date; windowMs?: number }
): Promise<{ id: string; created_at: string } | null> {
  const now = args.now ?? (() => new Date());
  const since = new Date(now().getTime() - (args.windowMs ?? DUPLICATE_MESSAGE_WINDOW_MS)).toISOString();
  try {
    const { data, error } = await client
      .from('messages')
      .select('id, created_at')
      .eq('conversation_id', args.conversationId)
      .eq('sender_id', args.senderId)
      .eq('content', args.content)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return data[0] as { id: string; created_at: string };
  } catch {
    return null;
  }
}
