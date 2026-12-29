'use client';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  GlobalNav,
  HeroSection,
  ClaimDemo,
  PrivacySection,
  PricingSection,
  FAQSection,
  Footer,
  EarlyAccessModal,
  StartupMarqueeBanner
} from '@/components/marketing';
import ActionShowcase from '@/components/marketing/ActionShowcase';
import LaunchVideoSection from '@/components/marketing/LaunchVideoSection';
import FoundersSection from '@/components/marketing/FoundersSection';
import { useAuth } from '@clerk/nextjs';
import { getApiUrl } from '@/lib/api';

export default function LandingPage() {
  const [earlyAccessOpen, setEarlyAccessOpen] = useState(false);
  const { isSignedIn, isLoaded } = useAuth();
  const router = useRouter();

  // Redirect signed-in users straight to their plan-specific workspace
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace('/integrations');
    }
  }, [isLoaded, isSignedIn, router]);

  // Track unique landing page visit once per browser session
  useEffect(() => {
    if (typeof window === 'undefined' || sessionStorage.getItem('cognitrag_visited')) return;
    sessionStorage.setItem('cognitrag_visited', '1');
    fetch(`${getApiUrl()}/api/v1/analytics/visit`, { method: 'POST', keepalive: true }).catch(() => {});
  }, []);

  if (!isLoaded || isSignedIn) return null;

  return (
    <div style={{
      minHeight: '100vh',
      width: '100%',
      overflowX: 'hidden',
      background: 'linear-gradient(180deg, #F0FDF9 0%, #F7FEFB 40%, #ECFDF5 75%, #F4FDF9 100%)',
      color: 'var(--ink)',
      position: 'relative'
    }}>
      <GlobalNav onOpenEarlyAccess={() => setEarlyAccessOpen(true)} />
      <main>
        <HeroSection onOpenEarlyAccess={() => setEarlyAccessOpen(true)} />
        <LaunchVideoSection />
        <ActionShowcase />
        <ClaimDemo />
        <PrivacySection />
        <PricingSection onOpenEarlyAccess={() => setEarlyAccessOpen(true)} />
        <StartupMarqueeBanner />
        <FoundersSection />
        <FAQSection />
      </main>
      <Footer />
      <EarlyAccessModal
        isOpen={earlyAccessOpen}
        onClose={() => setEarlyAccessOpen(false)}
      />
    </div>
  );
}
