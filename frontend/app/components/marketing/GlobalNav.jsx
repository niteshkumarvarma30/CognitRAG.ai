'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { Menu, X, ShieldCheck, ArrowRight } from 'lucide-react';
import { getApiUrl } from '@/lib/api';

export default function GlobalNav() {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { label: 'Product', href: '#demo' },
    { label: 'Integrations', href: '#demo' },
    { label: 'Security', href: '#privacy' },
    { label: 'Pricing', href: '#plans' },
  ];

  return (
    <header style={{
      position: 'sticky',
      top: 0,
      zIndex: 100,
      backgroundColor: 'rgba(240, 253, 249, 0.92)',
      backdropFilter: 'blur(14px)',
      WebkitBackdropFilter: 'blur(14px)',
      borderBottom: '1px solid rgba(187, 191, 191, 0.45)',
      boxShadow: '0 1px 0 rgba(17, 22, 22, 0.03)'
    }}>
      <div className="landing-container" style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: '64px'
      }}>
        {/* Brand */}
        <Link href="/" style={{
          display: 'flex',
          alignItems: 'center',
          textDecoration: 'none',
          color: '#09090B'
        }}>
          <span className="nav-brand-text" style={{
            fontWeight: 800,
            fontSize: '1.9rem',
            letterSpacing: '-0.04em',
            color: '#09090B',
            lineHeight: 1
          }}>
            Cognitrag
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav style={{
          display: 'flex',
          alignItems: 'center',
          gap: '28px'
        }} className="desktop-nav">
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              style={{
                color: '#0A0A0A',
                textDecoration: 'none',
                fontSize: '0.88rem',
                fontWeight: 500,
                transition: 'color 0.15s ease'
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#09090B')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#0A0A0A')}
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className="nav-desktop-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <a
            href="/downloads/cognitrag-chrome-extension.zip"
            download="cognitrag-chrome-extension.zip"
            onClick={() => { fetch(`${getApiUrl()}/api/v1/analytics/extension-download`, { method: 'POST', keepalive: true }).catch(() => {}); }}
            style={{
              backgroundColor: '#0d1b22',
              color: '#FFFFFF',
              textDecoration: 'none',
              padding: '7px 13px',
              fontSize: '0.82rem',
              fontWeight: 700,
              borderRadius: '8px',
              border: '1.5px solid #111616',
              boxShadow: '2px 2px 0 #05AD98',
              whiteSpace: 'nowrap'
            }}
          >
            Download Extension
          </a>

          <Link
            href="/sign-in"
            style={{
              color: '#09090B',
              textDecoration: 'none',
              padding: '7px 14px',
              fontSize: '0.85rem',
              fontWeight: 600,
              borderRadius: '8px',
              border: '1px solid #D0D7DE',
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F4F6F8 100%)',
              transition: 'all 0.15s ease'
            }}
          >
            Sign In
          </Link>

          <Link
            href="/sign-up?plan=teams"
            style={{
              backgroundColor: '#05AD98',
              color: '#FFFFFF',
              textDecoration: 'none',
              borderRadius: '8px',
              padding: '8px 15px',
              fontSize: '0.85rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 8px rgba(5, 173, 152, 0.24)'
            }}
          >
            Start Free Trial <ArrowRight size={14} />
          </Link>
          </div>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
            style={{
              background: '#FFFFFF',
              border: '1px solid #D0D7DE',
              borderRadius: '8px',
              padding: '6px',
              color: '#09090B',
              display: 'none',
              cursor: 'pointer'
            }}
            className="mobile-menu-btn"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div style={{
          padding: '12px 24px 16px',
          borderTop: '1px solid #E4E7EC',
          backgroundColor: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              style={{ color: '#09090B', textDecoration: 'none', fontWeight: 600, fontSize: '0.94rem' }}
            >
              {link.label}
            </a>
          ))}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px', borderTop: '1px solid #E4E7EC' }}>
            <a
              href="/downloads/cognitrag-chrome-extension.zip"
              download="cognitrag-chrome-extension.zip"
              onClick={() => { setMobileOpen(false); fetch(`${getApiUrl()}/api/v1/analytics/extension-download`, { method: 'POST', keepalive: true }).catch(() => {}); }}
              style={{ textAlign: 'center', backgroundColor: '#0d1b22', color: '#FFFFFF', textDecoration: 'none', padding: '10px 14px', fontSize: '0.86rem', fontWeight: 700, borderRadius: '8px', border: '1.5px solid #111616' }}
            >
              Download Extension (.zip)
            </a>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <Link
                href="/sign-in"
                onClick={() => setMobileOpen(false)}
                style={{ textAlign: 'center', color: '#09090B', textDecoration: 'none', padding: '9px 12px', fontSize: '0.86rem', fontWeight: 700, borderRadius: '8px', border: '1px solid #D0D7DE', background: '#F8FAFC' }}
              >
                Sign In
              </Link>
              <Link
                href="/sign-up?plan=teams"
                onClick={() => setMobileOpen(false)}
                style={{ textAlign: 'center', backgroundColor: '#05AD98', color: '#FFFFFF', textDecoration: 'none', borderRadius: '8px', padding: '9px 12px', fontSize: '0.86rem', fontWeight: 700 }}
              >
                Start Trial
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
