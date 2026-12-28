import { NextResponse } from 'next/server';

// Instant booking is switched off. Customers reach pros through quote
// requests; this endpoint answers 410 until a replacement flow ships.
export async function POST() {
  return NextResponse.json(
    { error: 'Instant booking is currently unavailable' },
    { status: 410 }
  );
}
