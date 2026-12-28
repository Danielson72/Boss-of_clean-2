import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

// Instant booking is switched off (lib/booking/instant-booking.ts), and the
// API route answers 410. This page needs no sign-in and looks nothing up:
// every visitor gets the same notice and a link to request a quote.
export default function BookCleanerPage() {
  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-xl shadow-sm border p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-3">
          Instant booking is currently unavailable
        </h1>
        <p className="text-gray-600 mb-6">
          Tell us what you need and local pros will send you quotes.
        </p>
        <Link
          href="/quote-request"
          className="inline-block w-full bg-[#FF5F1F] text-white px-6 py-3 rounded-lg font-semibold hover:opacity-90 transition"
        >
          Request a quote
        </Link>
        <Link
          href="/search"
          className="mt-4 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to search
        </Link>
      </div>
    </main>
  );
}
