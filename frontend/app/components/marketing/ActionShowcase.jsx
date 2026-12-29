'use client';
import React from 'react';
import Link from 'next/link';
import { ArrowRight, Mic, MousePointerClick, CheckCircle2, ExternalLink, Search } from 'lucide-react';

export default function ActionShowcase() {
  return (
    <section style={{ padding: '72px 0', backgroundColor: 'transparent' }}>
      <div className="landing-container" style={{ display: 'flex', flexDirection: 'column', gap: '84px' }}>
        {/* ROW 1: Browser Left + Copy Right */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '48px',
          alignItems: 'center',
        }}>
          {/* Animated Browser Visual */}
          <div style={{ position: 'relative' }}>
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '2px solid #111616',
              borderRadius: '18px',
              overflow: 'hidden',
              boxShadow: '0 20px 44px rgba(17, 22, 22, 0.12)',
              position: 'relative',
            }}>
              {/* Chrome Bar */}
              <div style={{
                backgroundColor: '#E5E9E9',
                borderBottom: '1.5px solid #111616',
                padding: '9px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#EF4444' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#F59E0B' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#05AD98' }} />
                <span style={{ marginLeft: '10px', fontSize: '0.7rem', color: '#0A0A0A', fontWeight: 600 }}>
                  github.com/org/cognitrag-demo/pull/12
                </span>
              </div>

              {/* Tab Body + Animated Sidebar Pull Tab */}
              <div style={{ position: 'relative', height: '270px', background: '#F4F6F6', padding: '20px' }}>
                <div style={{
                  display: 'inline-block',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  background: '#FFFFFF',
                  border: '1px solid #BBBFBF',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  marginBottom: '10px',
                }}>
                  GitHub &bull; PR #12
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#111616', maxWidth: '75%', lineHeight: 1.3 }}>
                  Fix Staging Stripe Key Rotation (Resolves BILL-201)
                </div>
                <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#0A0A0A', maxWidth: '68%', lineHeight: 1.5 }}>
                  Replaced live production keys (<code style={{ background: '#E6F7F5', padding: '1px 4px', borderRadius: '4px' }}>sk_live_</code>) with sandbox keys in AWS Secrets Manager.
                </div>

                {/* Vertical Cognitrag Sidebar Handle */}
                <div
                  className="action-sidebar-pulse"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '44%',
                    transform: 'translateY(-50%)',
                    background: '#05AD98',
                    color: '#FFFFFF',
                    padding: '12px 7px',
                    borderRadius: '10px 0 0 10px',
                    writingMode: 'vertical-rl',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    border: '1.5px solid #111616',
                    borderRight: 'none',
                    boxShadow: '-4px 6px 16px rgba(5, 173, 152, 0.35)',
                  }}
                >
                  Cognitrag
                </div>

                {/* Animated Cursor Clicking Sidebar */}
                <div
                  className="action-cursor-click"
                  style={{
                    position: 'absolute',
                    right: '26px',
                    top: '48%',
                    color: '#111616',
                    filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.28))',
                  }}
                >
                  <MousePointerClick size={28} fill="#FFFFFF" strokeWidth={2} />
                </div>
              </div>
            </div>

            {/* Bold Editorial Yellow Step Badge (Reference-Inspired!) */}
            <div style={{ position: 'relative', marginTop: '-44px', marginLeft: '18px', zIndex: 3, width: 'fit-content' }}>
              <div style={{
                display: 'inline-block',
                background: '#0d1b22',
                color: '#FFFFFF',
                fontSize: '0.75rem',
                fontWeight: 800,
                padding: '4px 12px',
                borderRadius: '8px 8px 0 0',
                border: '2px solid #111616',
                borderBottom: 'none',
              }}>
                Step 1
              </div>
              <div style={{
                background: '#A7F3D0',
                color: '#111616',
                fontSize: '1.08rem',
                fontWeight: 800,
                padding: '12px 18px',
                borderRadius: '0 10px 10px 10px',
                border: '2px solid #111616',
                boxShadow: '4px 4px 0 #111616',
              }}>
                Open Cognitrag inside any tab
              </div>
            </div>
          </div>

          {/* Copy Right */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '480px' }}>
            <span style={{
              width: 'fit-content',
              background: '#0d1b22',
              color: '#FFFFFF',
              padding: '5px 14px',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}>
              Chrome Extension
            </span>
            <h2 className="font-serif-headline" style={{ fontSize: 'clamp(1.8rem, 3.2vw, 2.5rem)', margin: 0, lineHeight: 1.15, color: '#111616' }}>
              Ask while you browse Microsoft Teams, Slack, Jira, Notion &amp; GitHub
            </h2>
            <p style={{ margin: 0, fontSize: '0.98rem', color: '#0A0A0A', lineHeight: 1.6 }}>
              No more jumping across 10 open tabs to remember who fixed an issue or where a decision was made. Tap the Side Panel handle, speak in English or Hinglish, and keep working.
            </p>
            <Link href="/sign-up?plan=teams" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#048F7D', fontWeight: 700, fontSize: '0.92rem', textDecoration: 'none' }}>
              Start free with your workspace <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        {/* ROW 2: Copy Left + Browser Right */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '48px',
          alignItems: 'center',
        }}>
          {/* Copy Left */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '480px' }}>
            <span style={{
              width: 'fit-content',
              background: '#0d1b22',
              color: '#FFFFFF',
              padding: '5px 14px',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}>
              Verified Answers
            </span>
            <h2 className="font-serif-headline" style={{ fontSize: 'clamp(1.8rem, 3.2vw, 2.5rem)', margin: 0, lineHeight: 1.15, color: '#111616' }}>
              Every spoken reply backed by clickable proof
            </h2>
            <p style={{ margin: 0, fontSize: '0.98rem', color: '#0A0A0A', lineHeight: 1.6 }}>
              Cognitrag cross-checks all 5 connected apps in parallel and only shows sources you are allowed to open. Private channels stay strictly hidden from unauthorized members.
            </p>
            <Link href="#plans" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#048F7D', fontWeight: 700, fontSize: '0.92rem', textDecoration: 'none' }}>
              Compare Solo &amp; Teams <ArrowRight size={15} />
            </Link>
          </div>

          {/* Animated Search & Proof Visual */}
          <div style={{ position: 'relative' }}>
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '2px solid #111616',
              borderRadius: '18px',
              overflow: 'hidden',
              boxShadow: '0 20px 44px rgba(17, 22, 22, 0.12)',
            }}>
              <div style={{
                backgroundColor: '#E5E9E9',
                borderBottom: '1.5px solid #111616',
                padding: '9px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#EF4444' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#F59E0B' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#05AD98' }} />
                <span style={{ marginLeft: '10px', fontSize: '0.7rem', color: '#0A0A0A', fontWeight: 600 }}>
                  Cognitrag Cross-App Search
                </span>
              </div>

              <div style={{ position: 'relative', padding: '18px', background: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: '10px', height: '270px' }}>
                {[
                  { src: 'JIRA', title: 'BILL-201 • Staging 401 fixed by Arjun Mehta', tag: 'Shared' },
                  { src: 'GITHUB', title: 'PR #12 • Rotated sk_live_ to sk_test_ (a4f92c1)', tag: 'Merged' },
                  { src: 'NOTION', title: 'Q3 Checkout Migration PRD • Launch Oct 15', tag: 'Verified' },
                ].map((row, idx) => (
                  <div
                    key={row.src}
                    className={idx === 1 ? 'action-row-highlight' : ''}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: idx === 1 ? '1.5px solid #05AD98' : '1px solid #DCE0E0',
                      background: idx === 1 ? '#E6F7F5' : '#F8FAFC',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#048F7D', background: '#FFFFFF', border: '1px solid #BBBFBF', borderRadius: '6px', padding: '2px 7px' }}>
                        {row.src}
                      </span>
                      <span style={{ fontSize: '0.8rem', fontWeight: 650, color: '#111616', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {row.title}
                      </span>
                    </div>
                    <ExternalLink size={14} color="#05AD98" style={{ flexShrink: 0 }} />
                  </div>
                ))}

                {/* Animated Magnifier / Check Badge */}
                <div
                  className="action-lens-float"
                  style={{
                    position: 'absolute',
                    right: '24px',
                    bottom: '22px',
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: '#05AD98',
                    color: '#FFFFFF',
                    border: '2px solid #111616',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '3px 3px 0 #111616',
                  }}
                >
                  <Search size={20} />
                </div>
              </div>
            </div>

            {/* Bold Editorial Yellow Step Badge */}
            <div style={{ position: 'relative', marginTop: '-44px', marginLeft: '18px', zIndex: 3, width: 'fit-content' }}>
              <div style={{
                display: 'inline-block',
                background: '#0d1b22',
                color: '#FFFFFF',
                fontSize: '0.75rem',
                fontWeight: 800,
                padding: '4px 12px',
                borderRadius: '8px 8px 0 0',
                border: '2px solid #111616',
                borderBottom: 'none',
              }}>
                Step 2
              </div>
              <div style={{
                background: '#A7F3D0',
                color: '#111616',
                fontSize: '1.08rem',
                fontWeight: 800,
                padding: '12px 18px',
                borderRadius: '0 10px 10px 10px',
                border: '2px solid #111616',
                boxShadow: '4px 4px 0 #111616',
              }}>
                Hear instant answers with proof!
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
