'use client';

import { useState } from 'react';
import { Send, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { sendAdminMessage, type AdminMessageAudience } from '@/app/dashboard/admin/actions';

const DEFAULT_TITLE = 'Message from Daniel';

/**
 * Admin "Message from Daniel" form. With userId it messages one person;
 * without it, it shows an audience picker (pros / customers / everyone).
 * Recipients get it in-app and, with phone notifications on, on their phone.
 */
export default function SendMessageForm({ userId, recipientLabel }: { userId?: string; recipientLabel?: string }) {
  const [audience, setAudience] = useState<AdminMessageAudience>('pros');
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [message, setMessage] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const isBroadcast = !userId;
  const audienceLabel = { pros: 'all pros', customers: 'all customers', everyone: 'all pros and customers' }[audience];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBroadcast && !window.confirm(`Send this to ${audienceLabel}?`)) return;
    setBusy(true);
    setResult(null);
    const res = await sendAdminMessage({
      userId,
      audience: isBroadcast ? audience : undefined,
      title,
      message,
      actionUrl: actionUrl || undefined,
    });
    setBusy(false);
    if (res.success) {
      setResult({ ok: true, text: res.message ?? 'Sent.' });
      setMessage('');
    } else {
      setResult({ ok: false, text: res.error ?? 'Could not send.' });
    }
  };

  const input =
    'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-gold/50';

  return (
    <form onSubmit={submit} className="space-y-3">
      {isBroadcast ? (
        <div>
          <label htmlFor="msg-audience" className="block text-sm font-medium mb-1">Send to</label>
          <select
            id="msg-audience"
            value={audience}
            onChange={(e) => setAudience(e.target.value as AdminMessageAudience)}
            className={input}
          >
            <option value="pros">All pros</option>
            <option value="customers">All customers</option>
            <option value="everyone">Everyone (pros + customers)</option>
          </select>
        </div>
      ) : (
        recipientLabel && <p className="text-sm text-muted-foreground">To: {recipientLabel}</p>
      )}
      <div>
        <label htmlFor="msg-title" className="block text-sm font-medium mb-1">Title</label>
        <input id="msg-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required className={input} />
      </div>
      <div>
        <label htmlFor="msg-body" className="block text-sm font-medium mb-1">Message</label>
        <textarea
          id="msg-body"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={500}
          rows={4}
          required
          className={input}
          placeholder="Shows on their phone and in their Boss of Clean notifications."
        />
        <p className="mt-1 text-xs text-muted-foreground">{message.length}/500</p>
      </div>
      <div>
        <label htmlFor="msg-link" className="block text-sm font-medium mb-1">
          Open this page when tapped <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="msg-link"
          value={actionUrl}
          onChange={(e) => setActionUrl(e.target.value)}
          placeholder="/dashboard"
          className={input}
        />
      </div>
      <Button type="submit" disabled={busy || !message.trim()} className="min-h-[44px]">
        {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
        {isBroadcast ? `Send to ${audienceLabel}` : 'Send message'}
      </Button>
      {result && (
        <p role="status" className={`text-sm ${result.ok ? 'text-green-700' : 'text-red-600'}`}>
          {result.text}
        </p>
      )}
    </form>
  );
}
