import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { sendBookingConfirmationEmails } from '@/lib/email/booking-confirmation';
import { createLogger } from '@/lib/utils/logger';
import { notifyCustomerBookingConfirmed, sendSMSIfEnabled } from '@/lib/sms/notifications';
import { canCreateInstantBooking } from '@/lib/bookings/instant-booking';

const logger = createLogger({ file: 'api/bookings/create/route' });

interface CreateBookingBody {
  cleanerId: string;
  serviceType: string;
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  bookingDate: string;
  startTime: string;
  endTime: string;
  zipCode: string;
  address: string;
  specialInstructions?: string;
  estimatedPrice: number;
  estimatedHours: number;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();

  // Check auth
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: CreateBookingBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const {
    cleanerId,
    serviceType,
    propertyType,
    bedrooms,
    bathrooms,
    bookingDate,
    startTime,
    endTime,
    zipCode,
    address,
    specialInstructions,
    estimatedPrice,
    estimatedHours,
  } = body;

  // Do not allow a client to turn a directory flag into an unpaid contact
  // release. This remains server-side even though the UI can still display a
  // pro's historic instant-booking preference.
  if (!canCreateInstantBooking(false)) {
    return NextResponse.json(
      { error: 'Instant bookings are currently unavailable. Please request a quote instead.' },
      { status: 410 }
    );
  }

  // Validate required fields
  if (
    !cleanerId ||
    !serviceType ||
    !propertyType ||
    !bookingDate ||
    !startTime ||
    !endTime ||
    !zipCode ||
    !address ||
    !estimatedPrice ||
    !estimatedHours
  ) {
    return NextResponse.json(
      { error: 'Missing required fields' },
      { status: 400 }
    );
  }

  // Verify cleaner exists and has instant booking enabled
  const { data: cleaner, error: cleanerError } = await supabase
    .from('pros_directory')
    .select('id, user_id, business_name, instant_booking')
    .eq('id', cleanerId)
    .single();

  if (cleanerError || !cleaner) {
    return NextResponse.json({ error: 'Cleaner not found' }, { status: 404 });
  }

  if (!canCreateInstantBooking(cleaner.instant_booking)) {
    return NextResponse.json(
      { error: 'Instant bookings are currently unavailable. Please request a quote instead.' },
      { status: 410 }
    );
  }

  // Check for conflicting bookings
  const { data: conflicts } = await supabase
    .from('bookings')
    .select('id')
    .eq('cleaner_id', cleanerId)
    .eq('booking_date', bookingDate)
    .eq('status', 'confirmed')
    .lt('start_time', endTime)
    .gt('end_time', startTime);

  if (conflicts && conflicts.length > 0) {
    return NextResponse.json(
      { error: 'This time slot is no longer available' },
      { status: 409 }
    );
  }

  // Check blocked dates
  const { data: blocked } = await supabase
    .from('cleaner_blocked_dates')
    .select('id')
    .eq('cleaner_id', cleanerId)
    .eq('blocked_date', bookingDate);

  if (blocked && blocked.length > 0) {
    return NextResponse.json(
      { error: 'This date is not available' },
      { status: 409 }
    );
  }

  // Create the booking
  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .insert({
      cleaner_id: cleanerId,
      customer_id: user.id,
      service_type: serviceType,
      property_type: propertyType,
      bedrooms,
      bathrooms,
      booking_date: bookingDate,
      start_time: startTime,
      end_time: endTime,
      zip_code: zipCode,
      address,
      special_instructions: specialInstructions || null,
      estimated_price: estimatedPrice,
      estimated_hours: estimatedHours,
      status: 'confirmed',
    })
    .select('id')
    .single();

  if (bookingError) {
    logger.error('Booking creation error', { function: 'POST' }, bookingError);
    return NextResponse.json(
      { error: 'Failed to create booking' },
      { status: 500 }
    );
  }

  // Get customer info for email
  const { data: customer } = await supabase
    .from('users')
    .select('full_name, email, phone')
    .eq('id', user.id)
    .single();

  // Get cleaner email
  const admin = createServiceRoleClient();
  const [{ data: cleanerUser }, { data: cleanerContact }] = await Promise.all([
    admin.from('users').select('email').eq('id', cleaner.user_id).maybeSingle(),
    admin.from('pros').select('business_email').eq('id', cleaner.id).maybeSingle(),
  ]);

  // Send confirmation email + SMS in parallel (non-blocking)
  const notifications: Promise<unknown>[] = [
    sendBookingConfirmationEmails({
      bookingId: booking.id,
      customerName: customer?.full_name || 'Customer',
      customerEmail: customer?.email || user.email || '',
      cleanerEmail: cleanerContact?.business_email || cleanerUser?.email || '',
      businessName: cleaner.business_name,
      serviceType,
      propertyType,
      bedrooms,
      bathrooms,
      bookingDate,
      startTime,
      endTime,
      address,
      estimatedPrice,
      estimatedHours,
      specialInstructions: specialInstructions || undefined,
    }),
  ];

  // SMS: notify customer their booking is confirmed
  if (customer?.phone) {
    notifications.push(
      sendSMSIfEnabled(() =>
        notifyCustomerBookingConfirmed(
          user.id,
          customer.phone!,
          cleaner.business_name,
          bookingDate
        )
      )
    );
  }

  Promise.allSettled(notifications).catch((err) =>
    logger.error('Notification batch error', { function: 'POST' }, err)
  );

  return NextResponse.json({
    success: true,
    bookingId: booking.id,
  });
}
