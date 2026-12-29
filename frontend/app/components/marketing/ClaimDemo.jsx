'use client';
import React, { useState, useEffect } from 'react';
import { Mic, Volume2, MessageSquare, GitPullRequest, Bug, FileText, CheckCircle2, Shield, Zap, Layers, ArrowRight } from 'lucide-react';

const SOURCES = [
  { key: 'msteams', name: 'MS Teams', icon: MessageSquare, sample: 'Platform Team: release window moved to October 15' },
  { key: 'slack', name: 'Slack', icon: MessageSquare, sample: '#engineering-alerts: live keys injected in staging' },
  { key: 'github', name: 'GitHub', icon: GitPullRequest, sample: 'PR #4512: decoupled lock in TaskSchedulerImpl' },
  { key: 'jira', name: 'Jira', icon: Bug, sample: 'BILL-101: linked to PR #45 staging key rotation' },
  { key: 'notion', name: 'Notion', icon: FileText, sample: 'Q3 PRD: launch date committed for October 15' },
];

const SETUP_FLOWS = {
  solo: {
    label: 'Lead Only Flow (1 Seat)',
    subtitle: 'Complete payment, connect your apps once, and query everything from your Chrome Extension.',
    steps: [
      { num: '01', title: 'Sign up & pay as Lead Only', desc: 'Complete checkout ($4/mo) to unlock your workspace name and Chrome Extension.' },
      { num: '02', title: 'Connect 5 apps via OAuth', desc: 'Link Microsoft Teams, Slack, GitHub, Jira & Notion once — no raw app data is browsed in Cognitrag.' },
      { num: '03', title: 'Pick channels & sync', desc: 'Select only the repos, channels, projects & PRD pages you want indexed.' },
      { num: '04', title: 'Ask in Chrome Extension', desc: 'Open the Side Panel with the same email, tap Mic, and speak in English or Hinglish.' },
    ],
  },
  teams: {
    label: 'Team Flow (10 Seats)',
    subtitle: 'Admin pays & connects once for the team—members install the extension & share Q&A history.',
    steps: [
      { num: '01', title: 'Admin signs up & pays', desc: 'Complete checkout ($19/mo) to create the Team workspace and connect apps once.' },
      { num: '02', title: 'Invite bot & pick sources', desc: 'Invite @Cognitrag into public or private Slack channels and pick repos, Jira & Notion.' },
      { num: '03', title: 'Grant member access', desc: 'Approve teammates in Team Access Settings (up to 10 total seats including Admin).' },
      { num: '04', title: 'Team speaks & tracks chats', desc: 'Members ask in the extension and share ACL-safe Q&As in Chat History.' },
    ],
  },
};

export default function ClaimDemo() {
  const [pulseIdx, setPulseIdx] = useState(0);
  const [flowMode, setFlowMode] = useState('solo');

  useEffect(() => {
    const id = setInterval(() => {
      setPulseIdx((prev) => (prev + 1) % SOURCES.length);
    }, 1800);
    return () => clearInterval(id);
  }, []);

  const active = SOURCES[pulseIdx];

  return (
    <>
    <section id="demo" style={{ padding: '72px 0', backgroundColor: 'transparent' }}>
      <div className="landing-container">
        {/* Heading */}
        <div style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 24px' }}>
          <h2 style={{
            fontSize: 'clamp(1.65rem, 3vw, 2.3rem)',
            letterSpacing: '-0.03em',
            lineHeight: 1.15,
            color: '#111616',
            margin: '0 0 10px',
            fontWeight: 700
          }}>
            One spoken question. Five systems searched in parallel.
          </h2>
          <p style={{ margin: 0, fontSize: '0.96rem', color: '#0A0A0A', lineHeight: 1.55 }}>
            Your voice hits Microsoft Teams, Slack, GitHub, Jira, and Notion simultaneously—returning one verified spoken answer with clickable source links.
          </p>
        </div>

        {/* Signature Voice -> 4-Node Animated Flow (Bold Editorial Style) */}
        <div style={{ position: 'relative' }}>
          <div className="claim-flow-grid" style={{
            backgroundColor: '#FFFFFF',
            border: '2px solid #111616',
            borderRadius: '18px',
            padding: '26px 24px 36px',
            display: 'grid',
            gridTemplateColumns: 'minmax(170px, 0.8fr) auto minmax(260px, 1.3fr) auto minmax(220px, 1fr)',
            gap: '16px',
            alignItems: 'center',
            boxShadow: '6px 6px 0 #111616'
          }}>
          {/* LEFT: Pulsing Voice Node */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1.5px solid #05AD98',
            borderRadius: '14px',
            padding: '18px 14px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px',
            textAlign: 'center',
            position: 'relative',
            boxShadow: '0 8px 24px rgba(5, 173, 152, 0.12)'
          }}>
            <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span
                className="vichy-pulse-ring"
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  border: '2px solid #05AD98'
                }}
              />
              <div style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                backgroundColor: '#05AD98',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Mic size={20} />
              </div>
            </div>
            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#111616' }}>Voice Input</div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', height: 14 }}>
              {[0.5, 1, 0.7, 0.95, 0.55].map((h, i) => (
                <span key={i} className="vichy-wave-bar" style={{ height: `${Math.round(14 * h)}px` }} />
              ))}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#0A0A0A' }}>English &amp; Hinglish</div>
          </div>

          {/* Animated SVG Connector 1 */}
          <svg width="36" height="24" viewBox="0 0 36 24" aria-hidden="true" style={{ flexShrink: 0 }}>
            <line x1="0" y1="12" x2="32" y2="12" stroke="#05AD98" strokeWidth="2" className="vichy-flow-line" />
            <circle cx="32" cy="12" r="3.5" fill="#05AD98" />
          </svg>

          {/* CENTER: 5 Animated Integration Cards (2 — 1 centered — 2 layout) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {[
              [SOURCES[0], SOURCES[1]],
              [SOURCES[2]],
              [SOURCES[3], SOURCES[4]],
            ].map((row, rowIdx) => (
              <div
                key={rowIdx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: row.length === 1 ? 'minmax(140px, 58%)' : '1fr 1fr',
                  justifyContent: 'center',
                  gap: '10px',
                }}
              >
                {row.map((s) => {
                  const idx = SOURCES.indexOf(s);
                  const Icon = s.icon;
                  const isActive = idx === pulseIdx;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setPulseIdx(idx)}
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        backgroundColor: isActive ? '#E6F7F5' : '#FFFFFF',
                        border: isActive ? '1.5px solid #05AD98' : '1px solid #BBBFBF',
                        borderRadius: '11px',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        transition: 'all 0.25s ease',
                        boxShadow: isActive ? '0 6px 18px rgba(5, 173, 152, 0.16)' : 'none'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.84rem', color: '#111616' }}>
                          <Icon size={15} color={isActive ? '#05AD98' : '#878787'} />
                          {s.name}
                        </span>
                        <span style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: isActive ? '#05AD98' : '#BBBFBF'
                        }} />
                      </div>
                      <div style={{ fontSize: '0.71rem', color: isActive ? '#048F7D' : '#878787', lineHeight: 1.35 }}>
                        {isActive ? 'Matched & linked' : 'Parallel search'}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Animated SVG Connector 2 */}
          <svg width="36" height="24" viewBox="0 0 36 24" aria-hidden="true" style={{ flexShrink: 0 }}>
            <line x1="0" y1="12" x2="32" y2="12" stroke="#05AD98" strokeWidth="2" className="vichy-flow-line" />
            <circle cx="32" cy="12" r="3.5" fill="#05AD98" />
          </svg>

          {/* RIGHT: Verified Spoken Output Card */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #BBBFBF',
            borderRadius: '14px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            boxShadow: '0 4px 14px rgba(17, 22, 22, 0.05)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', fontWeight: 700, color: '#05AD98' }}>
              <Volume2 size={14} />
              Spoken Answer + Proof
            </div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#111616', lineHeight: 1.4 }}>
              {active.sample}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.71rem', color: '#0A0A0A' }}>
              <CheckCircle2 size={13} color="#05AD98" />
              Active source: <strong style={{ color: '#111616' }}>{active.name}</strong>
            </div>
          </div>
          </div>
          {/* Yellow Editorial Step 3 Badge */}
          <div style={{ position: 'relative', marginTop: '-22px', marginLeft: '24px', zIndex: 3, width: 'fit-content' }}>
            <span style={{
              display: 'inline-block',
              background: '#0d1b22',
              color: '#FFFFFF',
              fontSize: '0.7rem',
              fontWeight: 800,
              padding: '3px 10px',
              borderRadius: '7px 7px 0 0',
              border: '2px solid #111616',
              borderBottom: 'none'
            }}>Step 3</span>
            <div style={{
              background: '#A7F3D0',
              color: '#111616',
              fontSize: '0.95rem',
              fontWeight: 800,
              padding: '8px 14px',
              borderRadius: '0 9px 9px 9px',
              border: '2px solid #111616',
              boxShadow: '3px 3px 0 #111616'
            }}>
              All 5 apps searched simultaneously
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="how-to-connect" style={{ padding: '72px 0', backgroundColor: 'transparent' }}>
      <div className="landing-container">
        <div style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 30px' }}>
          <h2 style={{
            fontSize: 'clamp(1.6rem, 2.8vw, 2.2rem)',
            letterSpacing: '-0.03em',
            lineHeight: 1.15,
            color: '#111616',
            margin: '0 0 10px',
            fontWeight: 700
          }}>
            Set up once. Ask from every tab.
          </h2>
          <p style={{ margin: 0, fontSize: '0.95rem', color: '#0A0A0A', lineHeight: 1.55 }}>
            {SETUP_FLOWS[flowMode].subtitle}
          </p>
        </div>

        {/* How to Connect Flow: Solo vs Teams Admin (Bold Editorial Style) */}
        <div style={{ position: 'relative', marginBottom: '28px' }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '2px solid #111616',
            borderRadius: '18px',
            padding: '24px 24px 36px',
            boxShadow: '6px 6px 0 #111616'
          }}>
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '14px'
          }}>
            <div>
              <div style={{ fontSize: '0.84rem', color: '#0A0A0A' }}>
                {SETUP_FLOWS[flowMode].subtitle}
              </div>
            </div>
            <div style={{
              display: 'inline-flex',
              background: '#FFFFFF',
              border: '1px solid #BBBFBF',
              borderRadius: '10px',
              padding: '3px',
              gap: '4px'
            }}>
              {['solo', 'teams'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFlowMode(mode)}
                  style={{
                    border: 'none',
                    borderRadius: '7px',
                    padding: '6px 12px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    backgroundColor: flowMode === mode ? '#05AD98' : 'transparent',
                    color: flowMode === mode ? '#FFFFFF' : '#555A5A',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {mode === 'solo' ? 'Lead Only Setup' : 'Team Setup'}
                </button>
              ))}
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '12px'
          }}>
            {SETUP_FLOWS[flowMode].steps.map((st, idx) => (
              <div key={st.num} style={{
                position: 'relative',
                backgroundColor: '#FFFFFF',
                border: flowMode === 'teams' && idx === 2 ? '1.5px solid #05AD98' : '1px solid #BBBFBF',
                borderRadius: '12px',
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#05AD98' }}>{st.num}</span>
                  {idx < 3 && <ArrowRight size={13} color="#05AD98" aria-hidden="true" />}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#111616' }}>{st.title}</div>
                <div style={{ fontSize: '0.79rem', color: '#0A0A0A', lineHeight: 1.45 }}>{st.desc}</div>
              </div>
            ))}
          </div>
          </div>
          {/* Yellow Editorial Step 4 Badge */}
          <div style={{ position: 'relative', marginTop: '-22px', marginLeft: '24px', zIndex: 3, width: 'fit-content' }}>
            <span style={{
              display: 'inline-block',
              background: '#0d1b22',
              color: '#FFFFFF',
              fontSize: '0.7rem',
              fontWeight: 800,
              padding: '3px 10px',
              borderRadius: '7px 7px 0 0',
              border: '2px solid #111616',
              borderBottom: 'none'
            }}>Step 4</span>
            <div style={{
              background: '#A7F3D0',
              color: '#111616',
              fontSize: '0.95rem',
              fontWeight: 800,
              padding: '8px 14px',
              borderRadius: '0 9px 9px 9px',
              border: '2px solid #111616',
              boxShadow: '3px 3px 0 #111616'
            }}>
              Lead Only or Team live in under 3 minutes!
            </div>
          </div>
        </div>

        {/* Compact Capability Row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '14px'
        }}>
          {[
            { icon: Zap, title: 'Fast-Path Voice', desc: 'Parallel retrieval skips slow routing hops for snappy spoken replies.' },
            { icon: Layers, title: 'Cross-System Graph', desc: 'Follows links across PRs, tickets, incidents, and docs automatically.' },
            { icon: Shield, title: 'Fail-Closed ACLs', desc: 'Private channels stay restricted to authorized team members only.' },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} style={{
              backgroundColor: '#F7F9F9',
              border: '1px solid #DCE0E0',
              borderRadius: '12px',
              padding: '16px 18px',
              display: 'flex',
              gap: '12px',
              alignItems: 'flex-start'
            }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: '8px',
                backgroundColor: '#E6F7F5',
                color: '#05AD98',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Icon size={16} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#111616', marginBottom: '2px' }}>{title}</div>
                <div style={{ fontSize: '0.8rem', color: '#0A0A0A', lineHeight: 1.45 }}>{desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
    </>
  );
}
