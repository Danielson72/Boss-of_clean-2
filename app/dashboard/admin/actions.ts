'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { isSameSitePath } from '@/lib/admin/message-link'
import { revalidatePath } from 'next/cache'
import { createLogger } from '@/lib/utils/logger'
import { sendResendEmail, wrapEmailTemplate, generateButton, escapeHtml } from '@/lib/email/resend'

const logger = createLogger({ file: 'app/dashboard/admin/actions' })
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://bossofclean.com'

export interface ActionResult {
  success: boolean
  error?: string
  data?: Record<string, unknown>
}

// Helper to verify admin access
async function verifyAdmin(): Promise<{ isAdmin: boolean; userId?: string; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return { isAdmin: false, error: 'Not authenticated' }
  }

  const { data: userData } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single()

  if (userData?.role !== 'admin') {
    return { isAdmin: false, error: 'Admin access required' }
  }

  return { isAdmin: true, userId: user.id }
}

// Fetch pro contact info + user_id for notifications
async function getProContact(cleanerId: string): Promise<{ email: string; business_name: string; user_id: string } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('pros')
    .select('business_name, user_id, user:users(email)')
    .eq('id', cleanerId)
    .single()
  const email = (data?.user as Record<string, unknown>)?.email as string | undefined
  if (!email || !data?.business_name || !data?.user_id) return null
  return { email, business_name: data.business_name, user_id: data.user_id }
}

// Insert a notification record for a pro
async function createNotification(
  userId: string,
  type: string,
  title: string,
  message: string,
  actionUrl?: string
): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('notifications').insert({
    user_id: userId,
    type,
    title,
    message,
    action_url: actionUrl || null,
  })
  if (error) {
    logger.error('Failed to create notification', { function: 'createNotification', type }, error)
  }
}

export async function approveCleaner(cleanerId: string, notes?: string): Promise<ActionResult> {
  console.log('[approveCleaner] start', { cleanerId })
  try {
    const { isAdmin, error: authError } = await verifyAdmin()
    if (!isAdmin) {
      return { success: false, error: authError }
    }

    const supabase = await createClient()

    // Call the database function
    const { data, error } = await supabase.rpc('approve_cleaner', {
      p_cleaner_id: cleanerId
    })

    if (error) {
      logger.error('Error approving cleaner', { function: 'approveCleaner' }, error)
      return { success: false, error: error.message }
    }

    if (!data?.success) {
      return { success: false, error: data?.error || 'RPC returned unsuccessful' }
    }

    // Get contact info for notification + email
    let contact: { email: string; business_name: string; user_id: string } | null = null
    try {
      contact = (data.email && data.business_name && data.user_id)
        ? { email: data.email, business_name: data.business_name, user_id: data.user_id }
        : await getProContact(cleanerId)
    } catch (contactErr) {
      logger.error('Failed to get pro contact', { function: 'approveCleaner' }, contactErr)
    }

    if (contact) {
      // Create in-app notification (non-blocking)
      try {
        await createNotification(
          contact.user_id,
          'approval',
          'Application Approved!',
          `Congratulations! Your business "${contact.business_name}" has been approved. You can now receive quote requests and start earning.`,
          '/dashboard/pro'
        )
      } catch (notifErr) {
        logger.error('Failed to create approval notification', { function: 'approveCleaner' }, notifErr)
      }

      // Send email (fire-and-forget)
      try {
        await sendStatusEmail(contact.email, contact.business_name, 'approved')
      } catch (emailErr) {
        logger.error('Failed to send approval email', { function: 'approveCleaner' }, emailErr)
      }
    }

    revalidatePath('/dashboard/admin')
    console.log('[approveCleaner] success', { cleanerId })
    return { success: true, data }
  } catch (err) {
    logger.error('Unexpected error in approveCleaner', { function: 'approveCleaner', cleanerId }, err)
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

export async function rejectCleaner(cleanerId: string, reason: string): Promise<ActionResult> {
  console.log('[rejectCleaner] start', { cleanerId })
  if (!reason || reason.trim() === '') {
    return { success: false, error: 'Rejection reason is required' }
  }

  try {
    const { isAdmin, error: authError } = await verifyAdmin()
    if (!isAdmin) {
      return { success: false, error: authError }
    }

    const supabase = await createClient()

    const { data, error } = await supabase.rpc('reject_cleaner', {
      p_cleaner_id: cleanerId,
      p_reason: reason
    })

    if (error) {
      logger.error('Error rejecting cleaner', { function: 'rejectCleaner' }, error)
      return { success: false, error: error.message }
    }

    if (!data?.success) {
      return { success: false, error: data?.error || 'RPC returned unsuccessful' }
    }

    // Get contact info for notification + email
    let contact: { email: string; business_name: string; user_id: string } | null = null
    try {
      contact = (data.email && data.business_name && data.user_id)
        ? { email: data.email, business_name: data.business_name, user_id: data.user_id }
        : await getProContact(cleanerId)
    } catch (contactErr) {
      logger.error('Failed to get pro contact', { function: 'rejectCleaner' }, contactErr)
    }

    if (contact) {
      // Create in-app notification (non-blocking)
      try {
        await createNotification(
          contact.user_id,
          'rejection',
          'Application Update',
          `Your application for "${contact.business_name}" was not approved. Reason: ${reason}`,
          '/dashboard/pro/profile'
        )
      } catch (notifErr) {
        logger.error('Failed to create rejection notification', { function: 'rejectCleaner' }, notifErr)
      }

      // Send email (fire-and-forget)
      try {
        await sendStatusEmail(contact.email, contact.business_name, 'rejected', reason)
      } catch (emailErr) {
        logger.error('Failed to send rejection email', { function: 'rejectCleaner' }, emailErr)
      }
    }

    revalidatePath('/dashboard/admin')
    console.log('[rejectCleaner] success', { cleanerId })
    return { success: true, data }
  } catch (err) {
    logger.error('Unexpected error in rejectCleaner', { function: 'rejectCleaner', cleanerId }, err)
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

export async function requestCleanerInfo(cleanerId: string, requestNotes: string): Promise<ActionResult> {
  console.log('[requestCleanerInfo] start', { cleanerId })
  if (!requestNotes || requestNotes.trim() === '') {
    return { success: false, error: 'Request notes are required' }
  }

  try {
    const { isAdmin, error: authError } = await verifyAdmin()
    if (!isAdmin) {
      return { success: false, error: authError }
    }

    const supabase = await createClient()

    const { data, error } = await supabase.rpc('request_cleaner_info', {
      p_cleaner_id: cleanerId,
      p_message: requestNotes
    })

    if (error) {
      logger.error('Error requesting info', { function: 'requestCleanerInfo' }, error)
      return { success: false, error: error.message }
    }

    if (!data?.success) {
      return { success: false, error: data?.error || 'RPC returned unsuccessful' }
    }

    // Get contact info for notification + email
    let contact: { email: string; business_name: string; user_id: string } | null = null
    try {
      contact = (data.email && data.business_name && data.user_id)
        ? { email: data.email, business_name: data.business_name, user_id: data.user_id }
        : await getProContact(cleanerId)
    } catch (contactErr) {
      logger.error('Failed to get pro contact', { function: 'requestCleanerInfo' }, contactErr)
    }

    if (contact) {
      // Create in-app notification (non-blocking)
      try {
        await createNotification(
          contact.user_id,
          'info_request',
          'Additional Information Needed',
          `We need more information about your application for "${contact.business_name}": ${requestNotes}`,
          '/dashboard/pro/profile'
        )
      } catch (notifErr) {
        logger.error('Failed to create info request notification', { function: 'requestCleanerInfo' }, notifErr)
      }

      // Send email (fire-and-forget)
      try {
        await sendStatusEmail(contact.email, contact.business_name, 'info_requested', requestNotes)
      } catch (emailErr) {
        logger.error('Failed to send info request email', { function: 'requestCleanerInfo' }, emailErr)
      }
    }

    revalidatePath('/dashboard/admin')
    console.log('[requestCleanerInfo] success', { cleanerId })
    return { success: true, data }
  } catch (err) {
    logger.error('Unexpected error in requestCleanerInfo', { function: 'requestCleanerInfo', cleanerId }, err)
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

export async function verifyDocument(
  documentId: string,
  status: 'verified' | 'rejected',
  notes?: string
): Promise<ActionResult> {
  const { isAdmin, error: authError } = await verifyAdmin()
  if (!isAdmin) {
    return { success: false, error: authError }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('verify_document', {
    p_document_id: documentId,
    p_status: status,
    p_notes: notes ?? null
  })

  if (error) {
    logger.error('Error verifying document', { function: 'verifyDocument' }, error)
    return { success: false, error: error.message }
  }

  if (!data?.success) {
    return { success: false, error: data?.error || 'RPC returned unsuccessful' }
  }

  revalidatePath('/dashboard/admin')
  return { success: true, data }
}

export async function getCleanerDetails(cleanerId: string): Promise<ActionResult> {
  const { isAdmin, error: authError } = await verifyAdmin()
  if (!isAdmin) {
    return { success: false, error: authError }
  }

  const supabase = await createClient()

  // Get cleaner with user info and documents
  const { data: cleaner, error: cleanerError } = await supabase
    .from('pros')
    .select(`
      *,
      user:users(
        id,
        email,
        full_name,
        phone,
        city,
        state,
        zip_code,
        created_at
      )
    `)
    .eq('id', cleanerId)
    .single()

  if (cleanerError) {
    return { success: false, error: cleanerError.message }
  }

  // Get documents
  const { data: documents, error: docsError } = await supabase
    .from('cleaner_documents')
    .select('*')
    .eq('cleaner_id', cleanerId)
    .order('created_at', { ascending: false })

  if (docsError) {
    logger.error('Error fetching documents', { function: 'getCleanerDetails' }, docsError)
  }

  // Get review history
  const { data: reviews, error: reviewsError } = await supabase
    .from('cleaner_reviews')
    .select(`
      *,
      admin:users!cleaner_reviews_admin_user_id_fkey(
        email,
        full_name
      )
    `)
    .eq('cleaner_id', cleanerId)
    .order('created_at', { ascending: false })

  if (reviewsError) {
    logger.error('Error fetching reviews', { function: 'getCleanerDetails' }, reviewsError)
  }

  return {
    success: true,
    data: {
      cleaner,
      documents: documents || [],
      reviews: reviews || []
    }
  }
}

// Email notification helper
async function sendStatusEmail(
  email: string,
  businessName: string,
  status: 'approved' | 'rejected' | 'info_requested',
  reason?: string
): Promise<void> {
  const escapedBusinessName = escapeHtml(businessName)
  const escapedReason = escapeHtml(reason)
  const subjects = {
    approved: 'Your Application Has Been Approved!',
    rejected: 'Application Status Update',
    info_requested: 'Additional Information Required'
  }

  let content: string

  if (status === 'approved') {
    content = `
      <h2 style="color: #16a34a; font-size: 24px; margin: 0 0 8px 0;">Congratulations!</h2>
      <p style="color: #6b7280; font-size: 16px; margin-bottom: 24px;">
        Your business <strong>"${escapedBusinessName}"</strong> has been approved on Boss of Clean.
      </p>

      <div style="background: #ecfdf5; border-radius: 8px; padding: 16px; margin: 20px 0; border-left: 4px solid #16a34a;">
        <p style="margin: 0 0 12px 0; color: #065f46; font-weight: 600;">You can now:</p>
        <ul style="color: #047857; margin: 0; padding-left: 20px;">
          <li>Receive quote requests from customers</li>
          <li>Update your business profile</li>
          <li>Manage your service areas</li>
          <li>Start earning with Boss of Clean!</li>
        </ul>
      </div>

      ${generateButton('Go to Your Dashboard', `${BASE_URL}/dashboard/pro`, 'success')}
    `
  } else if (status === 'rejected') {
    content = `
      <h2 style="color: #111827; font-size: 24px; margin: 0 0 8px 0;">Application Update</h2>
      <p style="color: #6b7280; font-size: 16px; margin-bottom: 24px;">
        Thank you for your interest in Boss of Clean.
      </p>

      <p style="color: #374151; font-size: 16px; margin-bottom: 24px;">
        Unfortunately, we are unable to approve your application for <strong>"${escapedBusinessName}"</strong> at this time.
      </p>

      <div style="background: #fef2f2; border-radius: 8px; padding: 16px; margin: 20px 0; border-left: 4px solid #dc2626;">
        <p style="margin: 0; color: #991b1b; font-weight: 600;">Reason:</p>
        <p style="margin: 8px 0 0 0; color: #b91c1c;">${escapedReason || 'Please contact support for more information.'}</p>
      </div>

      <p style="color: #6b7280; font-size: 14px;">
        If you believe this was in error or would like to reapply with updated information, please contact our support team.
      </p>
    `
  } else {
    content = `
      <h2 style="color: #f59e0b; font-size: 24px; margin: 0 0 8px 0;">Additional Information Needed</h2>
      <p style="color: #6b7280; font-size: 16px; margin-bottom: 24px;">
        We're reviewing your application for <strong>"${escapedBusinessName}"</strong> and need a bit more information.
      </p>

      <div style="background: #fef3c7; border-radius: 8px; padding: 16px; margin: 20px 0; border-left: 4px solid #f59e0b;">
        <p style="margin: 0; color: #92400e; font-weight: 600;">What we need:</p>
        <p style="margin: 8px 0 0 0; color: #78350f;">${escapedReason || 'Please check your dashboard for details.'}</p>
      </div>

      ${generateButton('Update Your Application', `${BASE_URL}/dashboard/pro/onboarding`, 'warning')}

      <p style="color: #6b7280; font-size: 14px; margin-top: 24px;">
        Once you've provided the requested information, we'll continue reviewing your application.
      </p>
    `
  }

  logger.info('Sending status email', {
    function: 'sendStatusEmail',
    to: email,
    status,
  })

  await sendResendEmail({
    to: email,
    subject: subjects[status],
    html: wrapEmailTemplate(content),
  })
}

export async function bulkApprovecleaners(cleanerIds: string[]): Promise<ActionResult> {
  const { isAdmin, error: authError } = await verifyAdmin()
  if (!isAdmin) {
    return { success: false, error: authError }
  }

  const results: { id: string; success: boolean; error?: string }[] = []

  for (const cleanerId of cleanerIds) {
    const result = await approveCleaner(cleanerId)
    results.push({ id: cleanerId, ...result })
  }

  const allSuccess = results.every(r => r.success)
  const successCount = results.filter(r => r.success).length

  revalidatePath('/dashboard/admin')

  return {
    success: allSuccess,
    data: {
      results,
      message: `Approved ${successCount} of ${cleanerIds.length} applications`
    }
  }
}


// ---------------------------------------------------------------------------
// Message from Daniel: admin sends a note to one pro or to all pros.
// Each recipient gets an in-app notification (type 'admin_message'); the
// notifications_dispatch_push trigger (web push PR) also sends it to their
// phone when they have phone notifications on.
// Pros only for now: the customer dashboard has no notification list yet, so
// a customer would never see the text.
// ---------------------------------------------------------------------------

export type AdminMessageAudience = 'pros'

export interface AdminMessageInput {
  /** One recipient (users.id), who must be a pro. Omit and pass audience for a broadcast. */
  userId?: string
  audience?: AdminMessageAudience
  title: string
  message: string
  /** Optional same-site path to open, e.g. /dashboard/pro/leads. Defaults to /dashboard. */
  actionUrl?: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A resend of the same title and text within this window skips people who already have it. */
const RESEND_WINDOW_MS = 24 * 60 * 60 * 1000

export async function sendAdminMessage(input: AdminMessageInput): Promise<ActionResult & { sent?: number; message?: string }> {
  const { isAdmin, userId: adminId, error: authError } = await verifyAdmin()
  if (!isAdmin) return { success: false, error: authError }

  const title = (input.title ?? '').trim()
  const message = (input.message ?? '').trim()
  const actionUrl = (input.actionUrl ?? '').trim() || '/dashboard'
  if (!title || title.length > 80) return { success: false, error: 'Title is required (80 characters max).' }
  if (!message || message.length > 500) return { success: false, error: 'Message is required (500 characters max).' }
  if (!isSameSitePath(actionUrl)) {
    return { success: false, error: 'Link must be a page on this site, starting with /.' }
  }

  const admin = createServiceRoleClient()
  const recipientIds: string[] = []

  if (input.userId) {
    if (!UUID_RE.test(input.userId)) return { success: false, error: 'Invalid user.' }
    const { data: target, error } = await admin.from('users').select('role').eq('id', input.userId).maybeSingle()
    if (error) {
      logger.error('Admin message recipient lookup failed', { function: 'sendAdminMessage' }, error)
      return { success: false, error: 'Could not load the recipient.' }
    }
    if (!target) return { success: false, error: 'Invalid user.' }
    if ((target as { role: string | null }).role !== 'cleaner') {
      return { success: false, error: 'Messages can go to pros only for now. Customers have no notification list yet.' }
    }
    recipientIds.push(input.userId)
  } else if (input.audience === 'pros') {
    // Page through users: a single select stops at the API's row limit.
    const PAGE = 1000
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from('users')
        .select('id')
        .eq('role', 'cleaner')
        .order('id')
        .range(from, from + PAGE - 1)
      if (error) {
        logger.error('Admin message audience lookup failed', { function: 'sendAdminMessage' }, error)
        return { success: false, error: 'Could not load recipients.' }
      }
      const page = (data ?? []) as { id: string }[]
      recipientIds.push(...page.map((r) => r.id).filter((id) => id !== adminId))
      if (page.length < PAGE) break
    }
  } else {
    return { success: false, error: 'Choose a pro or send to all pros.' }
  }

  if (recipientIds.length === 0) return { success: false, error: 'No recipients found.' }

  // Resend guard: after a partial failure, sending again reaches only the
  // people who did not get it the first time.
  const since = new Date(Date.now() - RESEND_WINDOW_MS).toISOString()
  const already = new Set<string>()
  for (let i = 0; i < recipientIds.length; i += 200) {
    const { data, error } = await admin
      .from('notifications')
      .select('user_id')
      .eq('type', 'admin_message')
      .eq('title', title)
      .eq('message', message)
      .gte('created_at', since)
      .in('user_id', recipientIds.slice(i, i + 200))
    if (error) {
      logger.error('Admin message resend check failed', { function: 'sendAdminMessage' }, error)
      return { success: false, error: 'Could not send.' }
    }
    for (const r of (data ?? []) as { user_id: string }[]) already.add(r.user_id)
  }
  const pending = recipientIds.filter((id) => !already.has(id))
  if (pending.length === 0) {
    return { success: true, message: 'Everyone already has this message.', sent: 0 }
  }

  const rows = pending.map((id) => ({
    user_id: id,
    type: 'admin_message',
    title,
    message,
    action_url: actionUrl,
  }))

  // Insert in chunks so a large broadcast stays well under request limits.
  let sent = 0
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const { error } = await admin.from('notifications').insert(chunk)
    if (error) {
      logger.error('Admin message insert failed', { function: 'sendAdminMessage', sent }, error)
      return {
        success: false,
        error: sent ? `Sent to ${sent}, then failed. Sending again reaches only the rest.` : 'Could not send.',
        sent,
      }
    }
    sent += chunk.length
  }

  const skipped = already.size
  logger.info('Admin message sent', { function: 'sendAdminMessage', recipients: sent, skipped, broadcast: !input.userId })
  const base = `Sent to ${sent} ${sent === 1 ? 'pro' : 'pros'}.`
  return { success: true, message: skipped ? `${base} ${skipped} already had it.` : base, sent }
}
