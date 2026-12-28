'use client';
import React, { Suspense, useEffect } from 'react';
import { SignUp } from "@clerk/nextjs";
import { useSearchParams, useRouter } from 'next/navigation';

function SignUpContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlPlan = searchParams.get('plan');
  const selectedPlan = urlPlan === 'teams' ? 'teams' : 'solo';

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (urlPlan === 'solo' || urlPlan === 'teams') {
        localStorage.setItem('cognitrag_plan', urlPlan);
      }
      localStorage.removeItem('cognitrag_tenant_id');
    }
  }, [urlPlan]);

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '100vh',
      width: '100vw',
      background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F4F4 100%)',
      padding: '24px'
    }}>
      <div style={{ marginBottom: '18px', textAlign: 'center', maxWidth: '460px' }}>
        <div style={{
          display: 'inline-flex',
          background: '#FFFFFF',
          padding: '4px',
          borderRadius: '10px',
          border: '1px solid #BBBFBF',
          gap: '4px'
        }}>
          <button
            onClick={() => router.push('/sign-up?plan=solo')}
            style={{
              padding: '6px 14px',
              fontSize: '0.82rem',
              fontWeight: selectedPlan === 'solo' ? 700 : 500,
              color: selectedPlan === 'solo' ? '#FFFFFF' : '#878787',
              backgroundColor: selectedPlan === 'solo' ? '#05AD98' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer'
            }}
          >
            Solo ($4/mo)
          </button>
          <button
            onClick={() => router.push('/sign-up?plan=teams')}
            style={{
              padding: '6px 14px',
              fontSize: '0.82rem',
              fontWeight: selectedPlan === 'teams' ? 700 : 500,
              color: selectedPlan === 'teams' ? '#FFFFFF' : '#878787',
              backgroundColor: selectedPlan === 'teams' ? '#05AD98' : 'transparent',
              border: 'none',
              borderRadius: '7px',
              cursor: 'pointer'
            }}
          >
            Teams ($19/mo)
          </button>
        </div>
      </div>

      <SignUp
        path="/sign-up"
        routing="path"
        signInUrl={`/sign-in?plan=${selectedPlan}`}
        forceRedirectUrl={`/integrations?plan=${selectedPlan}`}
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', color: '#0B1920' }}>Loading...</div>}>
      <SignUpContent />
    </Suspense>
  );
}
