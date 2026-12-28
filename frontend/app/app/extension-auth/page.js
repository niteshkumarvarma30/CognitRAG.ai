'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { SignIn, SignUp, SignOutButton, useAuth, useUser } from '@clerk/nextjs';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, ShieldCheck, LogOut, RefreshCw } from 'lucide-react';

function ExtensionAuthContent() {
  const searchParams = useSearchParams();
  const flow = searchParams.get('flow') || 'solo'; // solo | team_admin | team_member
  const action = searchParams.get('action') === 'signup' && flow === 'team_member' ? 'signup' : 'login';

  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const [sent, setSent] = useState(false);

  const sendTokenToExtension = useCallback(async () => {
    if (!isSignedIn || !user) return;
    try {
      const token = await getToken();
      if (!token) return;
      const email = (user.primaryEmailAddress?.emailAddress || '').toLowerCase();
      window.postMessage(
        {
          type: 'COGNITRAG_EXTENSION_AUTH',
          token,
          email,
          userId: user.id,
          flow,
          action,
        },
        window.location.origin
      );
      setSent(true);
    } catch (err) {
      console.warn('Could not send Clerk token to extension:', err);
    }
  }, [isSignedIn, user, getToken, flow, action]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    sendTokenToExtension();
  }, [isLoaded, isSignedIn, sendTokenToExtension]);

  const titleMap = {
    solo: 'Solo — Log In for Chrome Extension',
    team_admin: 'Team Admin — Log In for Chrome Extension',
    team_member: action === 'signup' ? 'Team Member — Sign Up for Chrome Extension' : 'Team Member — Log In for Chrome Extension',
  };

  if (!isLoaded) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F0FDF9', color: '#111616', fontWeight: 700 }}>
        Loading Clerk...
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: 'linear-gradient(180deg, #F0FDF9 0%, #ECFDF5 100%)',
      color: '#111616',
    }}>
      <div style={{ marginBottom: '16px', textAlign: 'center', maxWidth: '460px' }}>
        <div style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: '6px' }}>
          Cognitrag
        </div>
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '4px 12px',
          borderRadius: '999px',
          background: '#A7F3D0',
          border: '1.5px solid #111616',
          fontSize: '0.72rem',
          fontWeight: 800,
          marginBottom: '8px',
        }}>
          <ShieldCheck size={13} /> SECURED BY CLERK
        </div>
        <h1 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '4px 0 0' }}>
          {titleMap[flow] || titleMap.solo}
        </h1>
      </div>

      {isSignedIn ? (
        <div style={{
          width: '100%',
          maxWidth: '440px',
          background: '#FFFFFF',
          border: '2px solid #111616',
          boxShadow: '6px 6px 0 #111616',
          borderRadius: '16px',
          padding: '26px',
          textAlign: 'center',
        }}>
          <CheckCircle2 size={38} color="#05AD98" style={{ marginBottom: '10px' }} />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 6px' }}>
            {sent ? 'Connected to Chrome Extension!' : 'Syncing with Chrome Extension...'}
          </h2>
          <p style={{ fontSize: '0.88rem', color: '#334155', margin: '0 0 18px', lineHeight: 1.5 }}>
            Verified as <strong>{user?.primaryEmailAddress?.emailAddress}</strong>.<br />
            You can now return to the <strong>Cognitrag</strong> side panel and close this tab.
          </p>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={sendTokenToExtension}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                borderRadius: '9px',
                border: '1.5px solid #111616',
                boxShadow: '2px 2px 0 #111616',
                background: '#05AD98',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} /> Re-send to Extension
            </button>
            <SignOutButton redirectUrl={`/extension-auth?flow=${flow}&action=${action}`}>
              <button
                type="button"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 16px',
                  borderRadius: '9px',
                  border: '1.5px solid #111616',
                  background: '#FFFFFF',
                  color: '#111616',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                }}
              >
                <LogOut size={14} /> Switch Account
              </button>
            </SignOutButton>
          </div>
        </div>
      ) : action === 'signup' ? (
        <SignUp
          routing="hash"
          signInUrl={`/extension-auth?flow=team_member&action=login`}
          forceRedirectUrl={`/extension-auth?flow=${flow}&action=${action}`}
        />
      ) : (
        <SignIn
          routing="hash"
          signUpUrl={flow === 'team_member' ? `/extension-auth?flow=team_member&action=signup` : `/sign-up?plan=${flow === 'team_admin' ? 'teams' : 'solo'}`}
          forceRedirectUrl={`/extension-auth?flow=${flow}&action=${action}`}
        />
      )}
    </div>
  );
}

export default function ExtensionAuthPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F0FDF9' }}>Loading...</div>}>
      <ExtensionAuthContent />
    </Suspense>
  );
}
