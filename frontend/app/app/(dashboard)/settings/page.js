'use client';
import React, { useState, useEffect } from 'react';
import { Settings, Shield, Cpu, MessageSquare, Database, Key, Check, Copy, CreditCard, Users, ArrowUpRight } from 'lucide-react';
import { useUser } from '@clerk/nextjs';
import RazorpayUpgradeModal from '@/components/billing/RazorpayUpgradeModal';
import { getApiUrl } from '@/lib/api';

export default function SettingsPage() {
  const { user } = useUser();
  const [copied, setCopied] = useState(false);
  const [sarvamEnabled, setSarvamEnabled] = useState(true);
  const [activePlan, setActivePlan] = useState('solo');
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const p = localStorage.getItem('cognitrag_plan');
      if (p) setActivePlan(p);
    }
  }, []);

  const tenantId = user?.id || 'ws_default';

  const copyTenantId = () => {
    navigator.clipboard.writeText(tenantId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="animate-fade-in" style={{ padding: '1.5rem', maxWidth: '900px', margin: '0 auto', color: 'var(--text-primary)' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Settings size={28} style={{ color: 'var(--primary, #38bdf8)' }} /> Manage Subscription &amp; Extension
        </h1>
        <p style={{ color: 'var(--text-secondary, #94a3b8)', marginTop: '4px' }}>
          Manage your plan, install the Cognitrag Chrome Extension, and configure workspace settings.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* Cognitrag Chrome Extension Strip */}
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '14px',
          background: 'linear-gradient(135deg, #0d1b22 0%, #102a2a 100%)',
          border: '1px solid #234b4a',
          borderRadius: '14px',
          padding: '16px 20px',
        }}>
          <div style={{ maxWidth: '560px' }}>
            <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '8px' }}>
              🧩 Cognitrag Chrome Extension
              <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#5eead4', background: 'rgba(5,173,152,0.18)', border: '1px solid rgba(5,173,152,0.4)', padding: '2px 7px', borderRadius: '999px' }}>
                Manifest V3
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8', lineHeight: 1.45 }}>
              {activePlan === 'teams'
                ? 'After connecting the 5 apps, your team members only need to install the Chrome Extension and sign in with their work email — no OAuth setup required.'
                : 'After connecting your 5 apps, open the Cognitrag Side Panel in Chrome with the same email, tap Mic, and ask in English or Hinglish.'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <a
              href="/downloads/cognitrag-chrome-extension.zip"
              download="cognitrag-chrome-extension.zip"
              onClick={() => { fetch(`${getApiUrl()}/api/v1/analytics/extension-download`, { method: 'POST', keepalive: true }).catch(() => {}); }}
              style={{
                background: '#05AD98',
                color: '#FFFFFF',
                textDecoration: 'none',
                borderRadius: '8px',
                padding: '8px 14px',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            >
              Download Extension (.zip)
            </a>
          </div>
        </div>
        {/* Active Plan & Subscription Tier */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid ' + (activePlan === 'teams' ? 'rgba(129, 140, 248, 0.3)' : 'rgba(255, 255, 255, 0.08)'),
          borderRadius: '12px',
          padding: '20px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 600, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CreditCard size={18} style={{ color: activePlan === 'teams' ? '#818cf8' : '#10b981' }} /> 
              Subscription Tier: {activePlan === 'teams' ? 'Team Plan ($19/mo)' : 'Lead Only ($4/mo)'}
            </h2>
            <span style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '3px 9px',
              borderRadius: '6px',
              background: activePlan === 'teams' ? 'rgba(129, 140, 248, 0.15)' : 'rgba(16, 185, 129, 0.15)',
              color: activePlan === 'teams' ? '#a5b4fc' : '#10b981',
              border: '1px solid ' + (activePlan === 'teams' ? 'rgba(129, 140, 248, 0.3)' : 'rgba(16, 185, 129, 0.3)')
            }}>
              Active Plan
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginTop: '12px' }}>
            <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Monthly Verified Queries</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc', marginTop: '4px' }}>
                {activePlan === 'teams' ? '15,000 queries' : '2,500 queries'}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>Reset monthly &bull; Overages blocked</div>
            </div>

            <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>User Seats & Collaboration</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc', marginTop: '4px' }}>
                {activePlan === 'teams' ? '10 Included Seats' : '1 Seat (Personal)'}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                {activePlan === 'teams' ? 'Up to 10 team members (shared history)' : 'Single-seat Lead Only workspace'}
              </div>
            </div>
          </div>

          <div style={{ marginTop: '16px', display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              onClick={() => setUpgradeModalOpen(true)}
              style={{
                backgroundColor: 'var(--ind, #6366f1)',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '6px',
                padding: '8px 16px',
                fontSize: '0.85rem',
                fontWeight: 650,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              {activePlan === 'teams' ? 'Manage / Renew Subscription' : 'Upgrade Plan with Razorpay'} <ArrowUpRight size={15} />
            </button>
          </div>
        </div>
        {/* Multilingual & Embedding Engine */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '20px'
        }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Cpu size={18} style={{ color: '#a855f7' }} /> Multilingual Brain Engine
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>Hinglish Code-Switched Processing</div>
              <div style={{ fontSize: '0.8125rem', color: '#94a3b8' }}>
                Native Romanized Hindi support via Sarvam AI embedder (never translates before indexing).
              </div>
            </div>
            <input
              type="checkbox"
              checked={sarvamEnabled}
              onChange={(e) => setSarvamEnabled(e.target.checked)}
              style={{ width: '18px', height: '18px', cursor: 'pointer' }}
            />
          </div>
        </div>

        {/* Security & Audit Policies */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '20px'
        }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Shield size={18} style={{ color: '#10b981' }} /> Citation & Audit Policies
          </h2>
          <div style={{ fontSize: '0.875rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div>✓ Strict Claim-Level Auditing: Every generated sentence is mapped to verified source blocks.</div>
            <div>✓ Derivation Tiering: Structured API data receives 1.0 confidence; LLM inferences display score.</div>
            <div>✓ Contradiction Detection: Conflicting statements are never silently merged.</div>
          </div>
        </div>
      </div>

      <RazorpayUpgradeModal
        isOpen={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        tenantId={tenantId}
        userEmail={user?.primaryEmailAddress?.emailAddress}
        userName={user?.fullName || user?.firstName}
        onSuccess={(newPlan) => {
          setActivePlan(newPlan);
          setUpgradeModalOpen(false);
        }}
      />
    </div>
  );
}
