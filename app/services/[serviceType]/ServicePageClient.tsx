'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ServiceType, getServiceDbValue } from '@/lib/data/service-types';
import { ServiceTypeContent } from '@/components/seo/ServiceTypeContent';
import { CleanerCardProps } from '@/components/search';
import { canInstantBook } from '@/lib/booking/instant-booking';

// NOTE: business_phone intentionally omitted — PII gated behind lead acceptance (DLD-457).
interface CleanerData {
  id: string;
  business_name: string;
  business_slug?: string;
  business_description?: string;
  services?: string[];
  service_areas?: string[];
  hourly_rate?: number;
  minimum_hours?: number;
  years_experience?: number;
  average_rating?: number;
  total_reviews?: number;
  profile_image_url?: string;
  instant_booking?: boolean;
  subscription_tier?: string;
  city?: string;
  state?: string;
}

interface ServicePageClientProps {
  serviceType: ServiceType;
}

const PAGE_SIZE = 6;

export function ServicePageClient({ serviceType }: ServicePageClientProps) {
  const router = useRouter();
  const supabase = createClient();

  const [cleaners, setCleaners] = useState<CleanerCardProps[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [averagePrice, setAveragePrice] = useState<number | null>(null);

  const mapCleanerToCardProps = (cleaner: CleanerData): CleanerCardProps => ({
    id: cleaner.id,
    businessName: cleaner.business_name,
    businessSlug: cleaner.business_slug,
    businessDescription: cleaner.business_description,
    profileImageUrl: cleaner.profile_image_url,
    averageRating: cleaner.average_rating || 0,
    totalReviews: cleaner.total_reviews || 0,
    services: cleaner.services || [],
    hourlyRate: cleaner.hourly_rate || 50,
    minimumHours: cleaner.minimum_hours || 2,
    yearsExperience: cleaner.years_experience || 0,
    city: cleaner.city,
    state: cleaner.state || 'FL',
    subscriptionTier: cleaner.subscription_tier || 'free',
    insuranceVerified: false,
    licenseVerified: false,
    backgroundCheckVerified: false,
    isCertified: false,
    instantBooking: canInstantBook(cleaner.instant_booking),
  });

  const loadCleaners = useCallback(async () => {
    setIsLoading(true);

    try {
      // Find pros offering this service type. pros.services stores enum
      // dbValues (e.g. "deep_cleaning", "move_in_out"), so filter on the exact
      // dbValue in the database. The old client-side display-name fuzzy match
      // never matched underscored values and only saw the first page (DLD-603).
      const query = supabase
        .from('pros_directory')
        .select(
          `
          id, business_name, business_slug, business_description,
          services, service_areas, hourly_rate, minimum_hours,
          years_experience, average_rating, total_reviews, profile_image_url,
          instant_booking, subscription_tier,
          city, state
        `,
          { count: 'exact' }
        )
        .contains('services', [serviceType.dbValue])
        .order('subscription_tier', { ascending: false })
        .order('average_rating', { ascending: false })
        .limit(PAGE_SIZE);

      const { data, count, error } = await query;

      if (error) {
        console.error('Error loading cleaners:', error);
        setCleaners([]);
        setTotalCount(0);
        return;
      }

      const filteredData = (data || []) as CleanerData[];

      const mappedCleaners = filteredData.map(mapCleanerToCardProps);
      setCleaners(mappedCleaners);
      setTotalCount(count ?? filteredData.length);

      // Calculate average price from cleaners offering this service
      if (filteredData.length > 0) {
        const prices = filteredData
          .map((c: CleanerData) => c.hourly_rate)
          .filter((p: number | undefined): p is number => p !== null && p !== undefined && p > 0);
        if (prices.length > 0) {
          const avg = prices.reduce((sum: number, p: number) => sum + p, 0) / prices.length;
          setAveragePrice(Math.round(avg));
        }
      }
    } catch (error) {
      console.error('Error loading cleaners:', error);
      setCleaners([]);
      setTotalCount(0);
    } finally {
      setIsLoading(false);
    }
  }, [serviceType, supabase]);

  useEffect(() => {
    loadCleaners();
  }, [loadCleaners]);

  const handleRequestQuote = (cleanerId: string) => {
    const params = new URLSearchParams();
    params.set('cleaner', cleanerId);
    params.set('service', serviceType.dbValue);
    router.push(`/quote-request?${params.toString()}`);
  };

  return (
    <ServiceTypeContent
      serviceType={serviceType}
      cleaners={cleaners}
      totalCount={totalCount}
      isLoading={isLoading}
      averagePrice={averagePrice}
      onRequestQuote={handleRequestQuote}
    />
  );
}
