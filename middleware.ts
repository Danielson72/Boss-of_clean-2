import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import {
  rateLimitMiddleware,
  getClientIp,
  RATE_LIMITS,
} from '@/lib/middleware/rate-limit'
import { resolveDashboardRole } from '@/lib/auth/dashboard-role'

// Map DB role to dashboard path segment.
// The 'cleaner' role maps to '/dashboard/pro'; all others map to themselves.
function roleToDashboardPath(role: string): string {
  if (role === 'cleaner') return '/dashboard/pro'
  if (role === 'admin') return '/dashboard/admin'
  if (role === 'customer') return '/dashboard/customer'
  console.error(`[middleware] Unknown role "${role}", defaulting to /dashboard/customer`)
  return '/dashboard/customer'
}

// DLD-699: when the DB role can't be read, show a retry state instead of
// guessing a dashboard. Guessing 'customer' would send a pro to the wrong one.
// Session cookies refreshed on `response` are carried over.
function roleUnavailableResponse(request: NextRequest, response: NextResponse): NextResponse {
  const retryHref = request.nextUrl.pathname + request.nextUrl.search
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>We couldn't load your account</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;text-align:center"><h1 style="font-size:1.5rem">We couldn't load your account</h1><p>Something went wrong on our side. Please try again in a moment.</p><p><a href="${encodeURI(retryHref)}" style="display:inline-block;padding:.75rem 1.5rem;background:#1d4ed8;color:#fff;border-radius:.5rem;text-decoration:none">Try again</a></p></body></html>`
  const res = new NextResponse(html, {
    status: 503,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '5' },
  })
  response.cookies.getAll().forEach((cookie) => res.cookies.set(cookie))
  return res
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // The homepage is the same for every visitor (login state is rendered in the
  // browser by AuthProvider) and is cached at Netlify's edge (next.config.js).
  // Skipping the session refresh here keeps its response free of Set-Cookie,
  // so one visitor's refreshed session can never be cached and served to
  // another, and anonymous visits skip a Supabase round trip.
  if (pathname === '/') return NextResponse.next()

  // --- Rate limiting for abuse-prone API routes ---
  if (pathname === '/api/reviews/create' && request.method === 'POST') {
    const ip = getClientIp(request)
    const blocked = await rateLimitMiddleware(request, 'review-ip', ip, RATE_LIMITS.reviewCreate)
    if (blocked) return blocked
  }

  if (pathname === '/api/messages' && request.method === 'POST') {
    const ip = getClientIp(request)
    const blocked = await rateLimitMiddleware(request, 'message-ip', ip, RATE_LIMITS.messageSend)
    if (blocked) return blocked
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session if expired - required for Server Components
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError) {
    console.error('[middleware] auth.getUser() error:', authError.message)
  }

  // Protected routes
  if (pathname.startsWith('/dashboard')) {
    if (!user) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return NextResponse.redirect(url)
    }

    // Get user role from database
    const { data: userData, error: roleError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    if (roleError) {
      console.error(`[middleware] Role query FAILED for user ${user.id}:`, roleError.message)
    }

    // DLD-699: DB role only. user_metadata is user-editable and must not drive routing.
    // A failed or missing role read never falls back to a guessed dashboard.
    const userRole = roleError ? null : resolveDashboardRole(userData?.role)

    if (!userRole) {
      console.error(`[middleware] DB role unavailable for user ${user.id}, showing retry page`)
      return roleUnavailableResponse(request, response)
    }

    const dashboardPath = roleToDashboardPath(userRole)

    // Redirect /dashboard to role-specific dashboard
    if (pathname === '/dashboard' || pathname === '/dashboard/') {
      const url = request.nextUrl.clone()
      url.pathname = dashboardPath
      return NextResponse.redirect(url)
    }

    // Check role-based access: redirect users away from dashboards that aren't theirs
    if (pathname.startsWith('/dashboard/admin') && userRole !== 'admin') {
      const url = request.nextUrl.clone()
      url.pathname = dashboardPath
      return NextResponse.redirect(url)
    }

    if (pathname.startsWith('/dashboard/pro') && userRole !== 'cleaner') {
      const url = request.nextUrl.clone()
      url.pathname = dashboardPath
      return NextResponse.redirect(url)
    }

    if (pathname.startsWith('/dashboard/customer') && userRole !== 'customer') {
      const url = request.nextUrl.clone()
      url.pathname = dashboardPath
      return NextResponse.redirect(url)
    }

    // Also catch old /dashboard/cleaner paths (redirect to /dashboard/pro)
    if (pathname.startsWith('/dashboard/cleaner') && userRole === 'cleaner') {
      const url = request.nextUrl.clone()
      url.pathname = pathname.replace('/dashboard/cleaner', '/dashboard/pro')
      return NextResponse.redirect(url)
    }

    // Shared dashboard routes (e.g., /dashboard/messages) - allow for all authenticated users
  }

  // Redirect authenticated users away from auth pages
  if (user && (pathname === '/login' || pathname === '/signup')) {
    const { data: userData, error: roleError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    const userRole = roleError ? null : resolveDashboardRole(userData?.role)
    if (!userRole) {
      console.error(`[middleware] DB role unavailable for user ${user.id}, showing retry page`)
      return roleUnavailableResponse(request, response)
    }
    const url = request.nextUrl.clone()
    url.pathname = roleToDashboardPath(userRole)
    return NextResponse.redirect(url)
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|mp4|webm|woff2|webmanifest)$).*)',
  ],
}
