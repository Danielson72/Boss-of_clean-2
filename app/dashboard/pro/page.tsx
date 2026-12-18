'use client';

import { useState, useEffect, useRef } from 'react';
import GetTheAppCard from '@/components/pwa/GetTheAppCard';
import { useAuth } from '@/lib/context/AuthContext';
import { ProtectedRoute } from '@/lib/auth/protected-route';
import { createClient } from '@/lib/supabase/client';
import {
  Settings, FileText, Clock, CheckCircle, Star, TrendingUp,
  DollarSign, MapPin, Calendar, User, Phone, MessageSquare,
  Camera, Shield, Award, Zap, Crown, Gift, Inbox, CreditCard, Images
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createLogger } from '@/lib/utils/logger';

const logger = createLogger({ file: 'app/dashboard/pro/page.tsx' });

interface CleanerProfile {
  id: string;
  business_name: string;
  business_description: string;
  business_phone: string;
  business_email: string;
  services: string[];
  service_areas: string[];
  hourly_rate: number;
  minimum_hours: number;
  years_experience: number;
  insurance_verified: boolean;
  license_verified: boolean;
  subscription_tier: 'free' | 'pro' | 'enterprise';
  average_rating: number;
  total_reviews: number;
  total_jobs: number;
  approval_status: string;
  onboarding_step?: number;
  onboarding_completed_at?: string | null;
}

interface QuoteRequest {
  id: string;
  service_type: string;
  service_date: string;
  service_time: string;
  city: string;
  zip_code: string;
  description: string;
  status: string;
  quoted_price?: number;
  created_at: string;
  // First name only — quote_requests_pro_view never exposes email, phone,
  // or street address. Full contact is unlocked on /dashboard/pro/customers
  // after the lead fee is captured (lib/lead-pii.ts).
  customer_first_name: string | null;
}

const subscriptionPlans = [
  {
    tier: 'free',
    name: 'Free',
    price: '$0',
    icon: Gift,
    color: 'green',
    features: ['Basic business listing', '1 photo only', 'Contact information display', 'Basic customer reviews', 'Email support']
  },
  {
    tier: 'pro',
    name: 'Professional',
    price: '$79',
    icon: Zap,
    color: 'purple',
    features: ['Premium business listing', 'Unlimited photos', 'Priority in search results', 'Advanced review management', 'Lead contact information', 'Business analytics', 'Phone & email support']
  },
  {
    tier: 'enterprise',
    name: 'Enterprise',
    price: '$149',
    icon: Crown,
    color: 'yellow',
    features: ['Featured business listing', 'Unlimited photos & videos', 'Top placement in search', 'Full review management suite', 'Direct customer messaging', 'Advanced analytics & insights', 'Multiple location support', 'Dedicated account manager', 'Priority support']
  }
];

export default function CleanerDashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<CleanerProfile | null>(null);
  const [quotes, setQuotes] = useState<QuoteRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const hasFetched = useRef(false);
  const supabase = createClient();

  useEffect(() => {
    if (user && !hasFetched.current) {
      hasFetched.current = true;
      loadCleanerProfile();
      loadQuotes();
    }
  }, [user]);

  const loadCleanerProfile = async () => {
    try {
      const { data, error } = await supabase
        .from('pros')
        .select('*')
        .eq('user_id', user?.id)
        .single();

      if (error && error.code === 'PGRST116') {
        // No cleaner profile exists, redirect to onboarding wizard
        router.push('/dashboard/pro/onboarding');
        return;
      }

      if (error) throw error;

      // Check if onboarding is incomplete
      if (!data.onboarding_completed_at && data.onboarding_step && data.onboarding_step < 6) {
        router.push('/dashboard/pro/onboarding');
        return;
      }

      setProfile(data);
    } catch (error) {
      logger.error('Error loading profile', { function: 'loadCleanerProfile', error });
    }
  };

  const loadQuotes = async () => {
    try {
      const { data: cleanerData } = await supabase
        .from('pros')
        .select('id')
        .eq('user_id', user?.id)
        .single();

      if (!cleanerData) return;

      // Read through the pro-safe view (no customer contact, no address)
      // instead of the base quote_requests table + users embed.
      const { data, error } = await supabase
        .from('quote_requests_pro_view')
        .select(
          'id, service_type, service_date, service_time, city, zip_code, description, status, quoted_price, created_at, customer_first_name'
        )
        .eq('cleaner_id', cleanerData.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setQuotes(data || []);
    } catch (error) {
      logger.error('Error loading quotes', { function: 'loadQuotes', error });
    } finally {
      setLoading(false);
    }
  };

  const getCurrentPlan = () => {
    return subscriptionPlans.find(plan => plan.tier === profile?.subscription_tier) || subscriptionPlans[0];
  };

  const handleRespondToQuote = (quoteId: string) => {
    // Navigate to quote response page
    router.push(`/dashboard/pro/quotes/${quoteId}`);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <ProtectedRoute requireRole="cleaner">
      <div className="min-h-screen bg-brand-cream">
        {/* Header — branded, mobile-responsive (DLD-519, matches customer template) */}
        <div className="bg-brand-dark border-b border-brand-gold/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:py-6">
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-brand-cream truncate">
                  {profile?.business_name || 'Pro Dashboard'}
                </h1>
                <div className="mt-2 h-[3px] w-10 rounded-full bg-brand-gold" />
                {profile?.approval_status === 'pending' && (
                  <p className="text-sm text-brand-gold mt-2">
                    Your profile is pending approval
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <Link
                  href="/dashboard/pro/profile"
                  className="flex items-center gap-2 px-2 py-2.5 text-brand-cream/80 transition hover:text-brand-cream"
                >
                  <Settings className="h-5 w-5 text-brand-gold" />
                  <span className="sm:hidden lg:inline">Settings</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-6">
            <GetTheAppCard role="pro" notificationsHref="/dashboard/pro/notifications" />
          </div>
          {/* Onboarding / Approval Status Banners */}
          {!profile?.onboarding_completed_at && (
            <div className="mb-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 rounded-full">
                    <User className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-blue-900">Complete your profile to start receiving leads</h3>
                    <p className="text-sm text-blue-700 mt-0.5">
                      Step {profile?.onboarding_step || 1} of 6 completed
                    </p>
                    <div className="w-48 h-2 bg-blue-200 rounded-full mt-2">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${((profile?.onboarding_step || 1) / 6) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
                <Link
                  href="/dashboard/pro/onboarding"
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                >
                  Continue Setup
                </Link>
              </div>
            </div>
          )}

          {profile?.onboarding_completed_at && profile?.approval_status === 'pending' && (
            <div className="mb-6 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-yellow-100 rounded-full">
                  <Clock className="h-5 w-5 text-yellow-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-yellow-900">Your profile is under review</h3>
                  <p className="text-sm text-yellow-700 mt-0.5">
                    Our team is reviewing your application. This usually takes 1-2 business days.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Current Plan Card */}
          <div className="bg-white rounded-lg shadow-sm p-6 mb-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                {(() => {
                  const plan = getCurrentPlan();
                  const IconComponent = plan.icon;
                  return (
                    <div className={`p-3 rounded-lg ${
                      plan.tier === 'free' ? 'bg-green-100' :
                      plan.tier === 'pro' ? 'bg-purple-100' :
                      'bg-yellow-100'
                    }`}>
                      <IconComponent className={`h-8 w-8 ${
                        plan.tier === 'free' ? 'text-green-600' :
                        plan.tier === 'pro' ? 'text-purple-600' :
                        'text-yellow-600'
                      }`} />
                    </div>
                  );
                })()}
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    Current Plan: {getCurrentPlan().name}
                  </h2>
                  <p className="text-gray-600">
                    {getCurrentPlan().price}/month
                  </p>
                </div>
              </div>
{profile?.subscription_tier === 'free' ? (
                <Link
                  href="/pricing"
                  className="text-blue-600 hover:text-blue-700 font-medium"
                >
                  Upgrade Plan →
                </Link>
              ) : (
                <button
                  onClick={() => {
                    import('@/lib/stripe/client').then(({ redirectToBillingPortal }) => {
                      redirectToBillingPortal().catch(error => {
                        logger.error('Failed to open billing portal', { function: 'onClick', error });
                        alert('Failed to open billing portal. Please try again.');
                      });
                    });
                  }}
                  className="text-blue-600 hover:text-blue-700 font-medium"
                >
                  Manage Billing →
                </button>
              )}
            </div>
          </div>

          {/* Stats Overview — branded cards (DLD-519) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="bg-white rounded-xl shadow-sm border border-brand-dark/5 border-t-[3px] border-t-brand-gold p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Total Quotes</p>
                  <p className="font-display text-2xl sm:text-3xl font-bold text-brand-dark">{quotes.length}</p>
                </div>
                <FileText className="h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0 text-brand-gold" />
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-brand-dark/5 border-t-[3px] border-t-brand-navy p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Pending Quotes</p>
                  <p className="font-display text-2xl sm:text-3xl font-bold text-brand-navy">
                    {quotes.filter(q => q.status === 'pending').length}
                  </p>
                </div>
                <Clock className="h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0 text-brand-navy" />
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-brand-dark/5 border-t-[3px] border-t-brand-gold p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Average Rating</p>
                  <p className="font-display text-2xl sm:text-3xl font-bold text-brand-dark">
                    {profile?.average_rating.toFixed(1) || '0.0'}
                  </p>
                </div>
                <Star className="h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0 text-brand-gold" />
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-brand-dark/5 border-t-[3px] border-t-brand-navy p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm text-gray-500">Total Jobs</p>
                  <p className="font-display text-2xl sm:text-3xl font-bold text-brand-navy">
                    {profile?.total_jobs || 0}
                  </p>
                </div>
                <TrendingUp className="h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0 text-brand-gold" />
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="bg-white rounded-lg shadow-sm">
            <div className="border-b">
              <nav className="flex">
                <button
                  onClick={() => setActiveTab('overview')}
                  className={`px-6 py-3 font-medium border-b-2 transition duration-300 ${
                    activeTab === 'overview'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setActiveTab('quotes')}
                  className={`px-6 py-3 font-medium border-b-2 transition duration-300 ${
                    activeTab === 'quotes'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Quote Requests
                </button>
                <button
                  onClick={() => setActiveTab('services')}
                  className={`px-6 py-3 font-medium border-b-2 transition duration-300 ${
                    activeTab === 'services'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Services & Areas
                </button>
              </nav>
            </div>

            {/* Tab Content */}
            <div className="p-6">
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Business Info */}
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 mb-4">Business Information</h3>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-sm">
                          <Phone className="h-4 w-4 text-gray-400" />
                          <span>{profile?.business_phone || 'No phone set'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <DollarSign className="h-4 w-4 text-gray-400" />
                          <span>${profile?.hourly_rate}/hr ({profile?.minimum_hours}hr minimum)</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <Award className="h-4 w-4 text-gray-400" />
                          <span>{profile?.years_experience} years experience</span>
                        </div>
                      </div>
                    </div>
                    
                    {/* Documents */}
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 mb-4">Documents</h3>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Shield className={`h-4 w-4 ${profile?.insurance_verified ? 'text-green-600' : 'text-gray-400'}`} />
                          <span className="text-sm">
                            Insurance {profile?.insurance_verified ? 'on file' : 'not provided'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle className={`h-4 w-4 ${profile?.license_verified ? 'text-green-600' : 'text-gray-400'}`} />
                          <span className="text-sm">
                            License {profile?.license_verified ? 'on file' : 'not provided'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  {/* Quick Actions */}
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h3>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <Link
                        href="/dashboard/messages"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center border-blue-200 bg-blue-50"
                      >
                        <MessageSquare className="h-8 w-8 text-blue-600 mx-auto mb-2" />
                        <p className="font-medium">Messages</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/quote-requests"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <Inbox className="h-8 w-8 text-blue-600 mx-auto mb-2" />
                        <p className="font-medium">Quote Requests</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/profile"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <Camera className="h-8 w-8 text-blue-600 mx-auto mb-2" />
                        <p className="font-medium">Update Profile</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/portfolio"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center border-purple-200 bg-purple-50"
                      >
                        <Images className="h-8 w-8 text-purple-600 mx-auto mb-2" />
                        <p className="font-medium">Portfolio Gallery</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/availability"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <Calendar className="h-8 w-8 text-orange-600 mx-auto mb-2" />
                        <p className="font-medium">Availability</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/service-areas"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <MapPin className="h-8 w-8 text-green-600 mx-auto mb-2" />
                        <p className="font-medium">Manage Service Areas</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/earnings"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center border-green-200 bg-green-50"
                      >
                        <DollarSign className="h-8 w-8 text-green-600 mx-auto mb-2" />
                        <p className="font-medium">Earnings</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/billing"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <CreditCard className="h-8 w-8 text-indigo-600 mx-auto mb-2" />
                        <p className="font-medium">Billing</p>
                      </Link>
                      <Link
                        href="/dashboard/pro/reviews"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <Star className="h-8 w-8 text-yellow-500 mx-auto mb-2" />
                        <p className="font-medium">Reviews</p>
                      </Link>
                      <Link
                        href="/pricing"
                        className="p-4 border rounded-lg hover:shadow-md transition duration-300 text-center"
                      >
                        <Star className="h-8 w-8 text-purple-600 mx-auto mb-2" />
                        <p className="font-medium">Upgrade Plan</p>
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'quotes' && (
                <div>
                  {quotes.length === 0 ? (
                    <div className="text-center py-12">
                      <FileText className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                      <h3 className="text-lg font-medium text-gray-900 mb-2">No quote requests yet</h3>
                      <p className="text-gray-600">
                        Quote requests from customers will appear here
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {quotes.map((quote) => (
                        <div key={quote.id} className="border rounded-lg p-6 hover:shadow-md transition duration-300">
                          <div className="flex justify-between items-start">
                            <div className="flex-1">
                              <div className="flex items-center gap-4 mb-3">
                                <h3 className="text-lg font-semibold text-gray-900">
                                  {quote.customer_first_name || 'Customer'}
                                </h3>
                                <span className={`px-3 py-1 rounded-full text-sm ${
                                  quote.status === 'pending' 
                                    ? 'bg-yellow-100 text-yellow-600' 
                                    : 'bg-gray-100 text-gray-600'
                                }`}>
                                  {quote.status}
                                </span>
                              </div>
                              
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-gray-600">
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2">
                                    <Calendar className="h-4 w-4" />
                                    <span>Service Date: {new Date(quote.service_date).toLocaleDateString()}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <MapPin className="h-4 w-4" />
                                    <span>{quote.city}, {quote.zip_code}</span>
                                  </div>
                                </div>
                                
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2">
                                    <User className="h-4 w-4" />
                                    <span>
                                      Contact details are available after the customer accepts your quote and your $30 lead payment is captured.{' '}
                                      <Link href="/dashboard/pro/customers" className="text-blue-600 hover:underline">
                                        View unlocked leads
                                      </Link>
                                    </span>
                                  </div>
                                </div>
                              </div>
                              
                              <p className="mt-3 text-sm text-gray-700">
                                {quote.description}
                              </p>
                            </div>
                            
                            {quote.status === 'pending' && (
                              <button
                                onClick={() => handleRespondToQuote(quote.id)}
                                className="ml-4 bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition duration-300"
                              >
                                Respond
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'services' && (
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Services Offered</h3>
                  <div className="flex flex-wrap gap-2 mb-6">
                    {profile?.services && profile.services.length > 0 ? (
                      profile.services.map((service) => (
                        <span key={service} className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm">
                          {service}
                        </span>
                      ))
                    ) : (
                      <span className="text-gray-500 text-sm">No services configured</span>
                    )}
                  </div>
                  
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Service Areas</h3>
                  <div className="flex flex-wrap gap-2">
                    {profile?.service_areas && profile.service_areas.length > 0 ? (
                      profile.service_areas.map((area) => (
                        <span key={area} className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm">
                          {area}
                        </span>
                      ))
                    ) : (
                      <span className="text-gray-500 text-sm">No service areas configured</span>
                    )}
                  </div>
                  
                  <div className="mt-6">
                    <Link
                      href="/dashboard/pro/service-areas"
                      className="text-blue-600 hover:text-blue-700 font-medium"
                    >
                      Manage Services & Areas →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}