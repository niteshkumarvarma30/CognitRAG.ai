'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { UserButton, SignOutButton, useUser, useAuth } from '@clerk/nextjs';
import { 
  LayoutDashboard, MessageSquare, Plug, Network, 
  Database, Shield, Settings, Bell, ChevronDown, 
  ChevronsUpDown, Brain, Plus, LogOut, Loader2, Code2, Activity,
  Building2, FileText, Menu, X, History, CreditCard, Lock
} from 'lucide-react';
import { getApiUrl } from '@/lib/api';
import RazorpayUpgradeModal from '@/components/billing/RazorpayUpgradeModal';

export default function AppShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { isSignedIn } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currentPlan, setCurrentPlan] = useState('solo');
  const [profileOpen, setProfileOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [showPaymentGate, setShowPaymentGate] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [wsInput, setWsInput] = useState('');
  const [wsSaving, setWsSaving] = useState(false);
  const [wsError, setWsError] = useState('');

  // Sync plan from URL query or localStorage on every route change
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlPlan = params.get('plan');
      if (urlPlan === 'solo' || urlPlan === 'teams') {
        localStorage.setItem('cognitrag_plan', urlPlan);
        setCurrentPlan(urlPlan);
      } else {
        const p = localStorage.getItem('cognitrag_plan');
        setCurrentPlan(p === 'teams' ? 'teams' : 'solo');
      }
    }
  }, [pathname]);

  // Close mobile sidebar on route navigation
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Auth guard — redirect unauthenticated users to sign-in
  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      router.replace('/sign-in');
    }
  }, [isLoaded, isSignedIn, router]);

  const allEmails = [
    user?.primaryEmailAddress?.emailAddress,
    ...(user?.emailAddresses?.map(e => e.emailAddress) || [])
  ].filter(Boolean).map(e => e.toLowerCase().trim());
  const SUPERADMIN_EMAIL = 'niteshkumarvarma5722@gmail.com';
  const PAYMENT_BYPASS_EMAILS = [SUPERADMIN_EMAIL, 'varnityakumar5722@gmail.com'];
  const isSuperAdmin = allEmails.includes(SUPERADMIN_EMAIL.toLowerCase().trim());
  const isPaymentBypass = allEmails.some(e => PAYMENT_BYPASS_EMAILS.includes(e));

  // Check payment status FIRST, then one-time Workspace Name modal (Lead Only & Team Admin)
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user?.id || isSuperAdmin) return;
    const primaryEmail = (user?.primaryEmailAddress?.emailAddress || '').toLowerCase().trim();
    const storageKey = `cognitrag_workspace_name_${user.id}`;
    const cached = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : '';
    let cancelled = false;
    const checkProfile = async () => {
      try {
        const apiBase = getApiUrl();
        const res = await fetch(
          `${apiBase}/api/v1/workspace/profile?tenant_id=${encodeURIComponent(user.id)}&user_email=${encodeURIComponent(primaryEmail)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (data.payment_required && !isPaymentBypass) {
          setShowPaymentGate(true);
          setShowWorkspaceModal(false);
          return;
        }
        setShowPaymentGate(false);
        if (data.is_configured && data.workspace_name) {
          setWorkspaceName(data.workspace_name);
          setShowWorkspaceModal(false);
          if (typeof window !== 'undefined') {
            localStorage.setItem('cognitrag_workspace_name', data.workspace_name);
            localStorage.setItem(storageKey, data.workspace_name);
          }
        } else if (!cached) {
          setShowWorkspaceModal(true);
        }
      } catch (_) {}
    };
    checkProfile();
    return () => { cancelled = true; };
  }, [isLoaded, isSignedIn, user?.id, user?.primaryEmailAddress?.emailAddress, isSuperAdmin]);

  const handleSaveWorkspaceName = async (e) => {
    e?.preventDefault();
    const cleaned = wsInput.trim();
    if (cleaned.length < 2) {
      setWsError('Please enter at least 2 characters.');
      return;
    }
    setWsSaving(true);
    setWsError('');
    try {
      const apiBase = getApiUrl();
      const primaryEmail = (user?.primaryEmailAddress?.emailAddress || '').toLowerCase().trim();
      const res = await fetch(`${apiBase}/api/v1/workspace/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: user.id,
          workspace_name: cleaned,
          plan: currentPlan,
          user_email: primaryEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWsError(data.detail || 'Could not save workspace name.');
        return;
      }
      setWorkspaceName(data.workspace_name);
      setShowWorkspaceModal(false);
      if (typeof window !== 'undefined') {
        localStorage.setItem('cognitrag_workspace_name', data.workspace_name);
        localStorage.setItem(`cognitrag_workspace_name_${user.id}`, data.workspace_name);
      }
    } catch (err) {
      setWsError(err.message || 'Connection error.');
    } finally {
      setWsSaving(false);
    }
  };
  const currentPersonaInfo = {
    name: 'Cognitrag',
    tag: 'Voice Copilot AI',
    icon: Brain,
    color: '#818cf8',
    bg: 'rgba(129, 140, 248, 0.15)',
    badgeColor: '#818cf8'
  };

  const navGroups = isSuperAdmin
    ? [
        {
          title: 'Founder Console',
          links: [
            { name: 'Lead Only Users', href: '/founder/solo', icon: LayoutDashboard },
            { name: 'Team Admins', href: '/founder/teams', icon: Shield },
            { name: 'Testing & Latency', href: '/founder/testing', icon: Activity },
          ],
        },
      ]
    : [
        {
          title: 'Workspace',
          links: [
            { name: 'Workspace Integrations', href: '/integrations', icon: Plug },
            { name: 'Chat History', href: '/history', icon: History },
          ],
        },
        {
          title: 'Subscription & Org',
          links: [
            { name: 'Manage Subscription', href: '/settings', icon: Settings },
            ...(currentPlan === 'teams'
              ? [{ name: 'Team Access Settings', href: '/team-access', icon: Shield }]
              : []),
          ],
        },
      ];

  if (!isLoaded) {
    return (
      <div style={{ display: 'flex', height: '100vh', width: '100vw', justifyContent: 'center', alignItems: 'center', background: 'var(--bg)' }}>
        <Loader2 size={32} className="animate-spin" style={{ color: 'var(--primary)' }} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden', background: 'var(--bg)', position: 'relative' }}>
      
      {/* Mobile Backdrop Overlay */}
      {mobileMenuOpen && (
        <div 
          onClick={() => setMobileMenuOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(4px)',
            zIndex: 90
          }}
          className="mobile-only"
        />
      )}

      {/* Sidebar Navigation */}
      <aside 
        className={`app-sidebar ${mobileMenuOpen ? 'open' : ''}`}
        style={{ 
          width: '260px', flexShrink: 0, borderRight: '1.5px solid #BBBFBF', 
          background: 'linear-gradient(180deg, #E6F9F2 0%, #F2FCF8 100%)', display: 'flex', flexDirection: 'column',
          zIndex: 100
        }}
      >
        
        {/* Top-Left Clickable User Profile Card (with Log Out dropdown) */}
        <div style={{ padding: '14px', borderBottom: '1px solid rgba(17, 22, 22, 0.1)', position: 'relative' }}>
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '9px 11px',
              background: '#FFFFFF',
              border: '1.5px solid #111616',
              boxShadow: '2px 2px 0 #111616',
              borderRadius: '11px',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div onClick={(e) => e.stopPropagation()} style={{ flexShrink: 0, display: 'flex' }}>
              <UserButton afterSignOutUrl="/" appearance={{ elements: { avatarBox: { width: 32, height: 32 } } }} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#111616', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.fullName || 'User'}
              </div>
              <span style={{
                display: 'inline-block',
                marginTop: '2px',
                fontSize: '0.62rem',
                fontWeight: 800,
                letterSpacing: '0.03em',
                textTransform: 'uppercase',
                background: '#A7F3D0',
                color: '#111616',
                padding: '1px 7px',
                borderRadius: '999px',
                border: '1px solid #111616',
              }}>
                {isSuperAdmin ? 'Founder' : currentPlan === 'teams' ? 'Team Plan' : 'Lead Only'}
              </span>
            </div>
            <ChevronDown size={15} color="#111616" style={{ flexShrink: 0, transform: profileOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.15s ease' }} />
          </button>

          {profileOpen && (
            <div style={{
              marginTop: '8px',
              padding: '10px',
              background: '#FFFFFF',
              border: '1.5px solid #111616',
              boxShadow: '3px 3px 0 #111616',
              borderRadius: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ fontSize: '0.72rem', color: '#0A0A0A', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.primaryEmailAddress?.emailAddress}
              </div>
              <SignOutButton redirectUrl="/">
                <button
                  type="button"
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1.5px solid #dc2626',
                    background: '#FEF2F2',
                    color: '#dc2626',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <LogOut size={14} /> Log Out
                </button>
              </SignOutButton>
            </div>
          )}

          {/* Mobile Close Button */}
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="mobile-only"
            style={{
              position: 'absolute',
              right: '6px',
              top: '6px',
              background: 'transparent',
              border: 'none',
              color: '#111616',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
            }}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>


        {/* Navigation Links */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-4) var(--space-3)' }}>
          {navGroups.map((group, groupIdx) => (
            <div key={groupIdx} style={{ marginBottom: 'var(--space-6)' }}>
              <div style={{ 
                fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', 
                textTransform: 'uppercase', letterSpacing: '0.05em', padding: '0 var(--space-3) var(--space-2)' 
              }}>
                {group.title}
              </div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {group.links.map((link) => {
                  const Icon = link.icon;
                  const isActive = pathname === link.href;
                  return (
                    <li key={link.href}>
                      <Link 
                        href={link.href}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 'var(--space-3)',
                          padding: '9px 12px', borderRadius: '10px',
                          fontSize: '0.875rem', fontWeight: isActive ? 700 : 600,
                          color: isActive ? '#111616' : '#0A0A0A',
                          background: isActive ? '#A7F3D0' : 'transparent',
                          border: isActive ? '1.5px solid #111616' : '1.5px solid transparent',
                          boxShadow: isActive ? '2px 2px 0 #111616' : 'none',
                          textDecoration: 'none', transition: 'all 0.15s ease'
                        }}
                        onMouseOver={(e) => {
                          if (!isActive) {
                            e.currentTarget.style.background = 'rgba(167, 243, 208, 0.45)';
                          }
                        }}
                        onMouseOut={(e) => {
                          if (!isActive) {
                            e.currentTarget.style.background = 'transparent';
                          }
                        }}
                      >
                        <Icon size={18} style={{ color: isActive ? '#111616' : '#048F7D' }} />
                        <span>{link.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

      </aside>

      {/* Main Content Area */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
        
        {/* Top Header */}
        <header style={{ 
          height: '64px', flexShrink: 0, borderBottom: '1px solid rgba(17, 22, 22, 0.1)', 
          background: '#F0FDF9', display: 'flex', alignItems: 'center', 
          justifyContent: 'space-between', padding: '0 clamp(12px, 3vw, 24px)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Mobile Hamburger Drawer Trigger */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="mobile-only"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-primary)',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: '6px',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              aria-label="Open navigation menu"
            >
              <Menu size={22} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', minWidth: 0, overflow: 'hidden' }}>
              <span style={{ color: '#048F7D', fontWeight: 800, whiteSpace: 'nowrap' }}>
                {!isSuperAdmin && workspaceName ? workspaceName : currentPersonaInfo.name}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>/</span>
              <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {pathname === '/dashboard' ? 'Founder Command Center' : 
                 pathname === '/integrations' ? 'Workspace Integrations' :
                 pathname === '/knowledge' ? 'Knowledge Vault' :
                 pathname === '/knowledge/graph' ? 'Knowledge Graph' :
                 pathname === '/metrics' ? 'Citation Audit' :
                 pathname === '/history' ? 'Chat History' :
                 pathname === '/settings' ? 'Manage Subscription' :
                 pathname === '/team-access' ? 'Team Access Settings' :
                 pathname === '/founder/solo' ? 'Founder • Lead Only Users' :
                 pathname === '/founder/teams' ? 'Founder • Team Admins' :
                 pathname === '/founder/testing' ? 'Founder • Testing & Latency' :
                 pathname.split('/').pop().charAt(0).toUpperCase() + pathname.split('/').pop().slice(1)}
              </span>
            </div>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
            <button style={{ 
              background: 'transparent', border: 'none', color: 'var(--text-secondary)', 
              cursor: 'pointer', display: 'flex', position: 'relative' 
            }}>
              <Bell size={20} />
              <span style={{ 
                position: 'absolute', top: -2, right: -2, width: 8, height: 8, 
                background: 'var(--error)', borderRadius: '50%', border: '2px solid var(--surface)' 
              }} />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <div style={{ 
          flex: 1, 
          overflow: (pathname === '/dev-studio' || pathname === '/knowledge/graph') ? 'hidden' : 'auto', 
          padding: (pathname === '/dev-studio' || pathname === '/knowledge/graph') ? '0' : 'clamp(12px, 3vw, 24px)',
          display: (pathname === '/dev-studio' || pathname === '/knowledge/graph') ? 'flex' : 'block',
          flexDirection: 'column',
          height: (pathname === '/dev-studio' || pathname === '/knowledge/graph') ? 'calc(100vh - 64px)' : 'auto'
        }}>
          {children}
        </div>
      </main>

      {/* Mandatory Payment Gate (Shown BEFORE Workspace Creation & Extension Access) */}
      {showPaymentGate && !isSuperAdmin && !isPaymentBypass && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1000,
          background: 'rgba(17, 22, 22, 0.7)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}>
          <div style={{
            width: '100%',
            maxWidth: '460px',
            background: '#FFFFFF',
            border: '2px solid #111616',
            boxShadow: '6px 6px 0 #111616',
            borderRadius: '16px',
            padding: '26px',
            color: '#111616',
          }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#FEF3C7',
              border: '1.5px solid #111616',
              borderRadius: '999px',
              padding: '3px 10px',
              fontSize: '0.7rem',
              fontWeight: 800,
              marginBottom: '12px',
            }}>
              <Lock size={12} /> STEP 1 OF 2 &bull; SUBSCRIPTION REQUIRED
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.38rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
              Activate your {currentPlan === 'teams' ? 'Team' : 'Lead Only'} plan
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: '0.88rem', color: '#334155', lineHeight: 1.55 }}>
              {currentPlan === 'teams'
                ? 'Complete payment ($19/mo, 10 seats) to create your Team workspace, grant access to members, and unlock the Chrome Extension.'
                : 'Complete payment ($4/mo, 1 seat) to create your Lead Only workspace and unlock the Cognitrag Chrome Extension.'}
            </p>
            <button
              type="button"
              onClick={() => setPaymentModalOpen(true)}
              style={{
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '2px solid #111616',
                boxShadow: '3px 3px 0 #111616',
                background: '#05AD98',
                color: '#FFFFFF',
                fontSize: '0.94rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <CreditCard size={16} /> Complete Payment with Razorpay →
            </button>
          </div>
        </div>
      )}

      <RazorpayUpgradeModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        tenantId={user?.id}
        userEmail={user?.primaryEmailAddress?.emailAddress || ''}
        userName={user?.fullName || ''}
        onSuccess={(paidPlan) => {
          setCurrentPlan(paidPlan === 'teams' ? 'teams' : 'solo');
          setShowPaymentGate(false);
          setPaymentModalOpen(false);
          setShowWorkspaceModal(true);
        }}
      />

      {/* One-time Workspace Name Setup Modal (Unlocked ONLY after payment — never shown again once saved) */}
      {showWorkspaceModal && !showPaymentGate && !isSuperAdmin && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1000,
          background: 'rgba(17, 22, 22, 0.55)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}>
          <form
            onSubmit={handleSaveWorkspaceName}
            style={{
              width: '100%',
              maxWidth: '430px',
              background: '#FFFFFF',
              border: '2px solid #111616',
              boxShadow: '6px 6px 0 #111616',
              borderRadius: '16px',
              padding: '26px',
              color: '#111616',
            }}
          >
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#A7F3D0',
              border: '1.5px solid #111616',
              borderRadius: '999px',
              padding: '3px 10px',
              fontSize: '0.7rem',
              fontWeight: 800,
              marginBottom: '12px',
            }}>
              <Building2 size={12} /> ONE-TIME SETUP
            </div>
            <h2 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
              Name your Workspace
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem', color: '#334155', lineHeight: 1.5 }}>
              {currentPlan === 'teams'
                ? 'Your approved team members will see this workspace name in the Cognitrag Chrome Extension.'
                : 'This name identifies your personal Cognitrag workspace in the Chrome Extension.'}
            </p>
            <input
              type="text"
              autoFocus
              value={wsInput}
              onChange={(e) => setWsInput(e.target.value)}
              placeholder={currentPlan === 'teams' ? 'e.g. Acme Engineering' : 'e.g. Nitesh Workspace'}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '11px 13px',
                borderRadius: '10px',
                border: '1.5px solid #111616',
                fontSize: '0.94rem',
                fontWeight: 600,
                color: '#111616',
                background: '#F0FDF9',
                marginBottom: '10px',
              }}
            />
            {wsError && (
              <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: '#dc2626', fontWeight: 600 }}>{wsError}</p>
            )}
            <button
              type="submit"
              disabled={wsSaving}
              style={{
                width: '100%',
                padding: '11px 16px',
                borderRadius: '10px',
                border: '2px solid #111616',
                boxShadow: '3px 3px 0 #111616',
                background: '#05AD98',
                color: '#FFFFFF',
                fontSize: '0.92rem',
                fontWeight: 800,
                cursor: wsSaving ? 'not-allowed' : 'pointer',
              }}
            >
              {wsSaving ? 'Saving...' : 'Save Workspace Name →'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
