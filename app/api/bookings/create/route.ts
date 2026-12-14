import { NextResponse } from 'next/server';

// Instant booking previously sent a customer's name and service address to a
// pro before the paid introduction flow. Keep the endpoint disabled until a
// paid-unlock implementation is ready to replace it.
export function instantBookingUnavailableResponse() {
  return NextResponse.json(
    { error: 'Instant booking is currently unavailable' },
    { status: 410 }
  );
}

export async function POST() {
  return instantBookingUnavailableResponse();
}
