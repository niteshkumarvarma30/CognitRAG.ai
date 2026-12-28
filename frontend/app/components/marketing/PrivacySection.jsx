'use client';
import React from 'react';
import { ShieldCheck, EyeOff, FileText, Lock, AlertCircle } from 'lucide-react';

export default function PrivacySection() {
  const privacyPillars = [
    {
      title: 'Private by default',
      desc: 'Cognitrag uses only sources the asking user can already open. Queries never synthesize information across unauthorized boundaries.',
      icon: <Lock size={20} style={{ color: 'var(--em)' }} />
    },
    {
      title: 'Withheld sources are counted, not described',
      desc: 'If relevant information exists in a document you cannot view, the system reports the count of withheld sources without exposing titles, authors, or snippets.',
      icon: <EyeOff size={20} style={{ color: 'var(--cy)' }} />
    },
    {
      title: 'Audience-mirrored access',
      desc: 'Slack and GitHub membership is copied directly from the source. For Jira and Notion, an administrator sets the exact audience visibility.',
      icon: <ShieldCheck size={20} style={{ color: 'var(--ind)' }} />
    },
    {
      title: 'Every answer is logged',
      desc: 'All queries and generated citations are recorded in structured audit logs, ensuring complete traceability and compliance oversight.',
      icon: <FileText size={20} style={{ color: 'var(--am)' }} />
    }
  ];

  return (
    <section id="privacy" style={{
      padding: '64px 0',
      backgroundColor: 'transparent'
    }}>
      <div className="landing-container">
        <div style={{ textAlign: 'center', marginBottom: '44px' }}>
          <h2 className="font-serif-headline" style={{
            fontSize: 'clamp(1.8rem, 3.5vw, 2.5rem)',
            color: 'var(--ink)',
            margin: '0 0 10px 0',
            fontWeight: 400
          }}>
            Private by design. Verifiable in code.
          </h2>
          <p style={{
            color: 'var(--mute)',
            fontSize: '1rem',
            maxWidth: '560px',
            margin: '0 auto'
          }}>
            Engineered so that team permissions are strictly inherited, not bypassed.
          </p>
        </div>

        <div className="privacy-4col-grid">
          {privacyPillars.map((p, idx) => (
            <div
              key={p.title}
              className={idx === 0 ? 'action-row-highlight' : ''}
              style={{
                backgroundColor: '#FFFFFF',
                border: '2px solid #111616',
                borderRadius: '14px',
                padding: '20px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                boxShadow: '4px 4px 0 #111616'
              }}
            >
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: '9px',
                backgroundColor: idx % 2 === 0 ? '#E6F7F5' : '#A7F3D0',
                border: '1.5px solid #111616',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {p.icon}
              </div>

              <h3 style={{
                fontSize: '1rem',
                fontWeight: 700,
                color: '#111616',
                margin: 0
              }}>
                {p.title}
              </h3>

              <p style={{
                fontSize: '0.85rem',
                lineHeight: 1.5,
                color: '#0A0A0A',
                margin: 0
              }}>
                {p.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Security Certification Transparency Notice per Claims Register */}
        <div style={{
          backgroundColor: 'var(--bg2)',
          border: '1px dashed var(--line)',
          borderRadius: '8px',
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          color: 'var(--mute)',
          fontSize: '0.86rem'
        }}>
          <AlertCircle size={18} style={{ color: 'var(--ind)', flexShrink: 0 }} />
          <span>
            <strong>Certification transparency:</strong> We will list security certifications here only once we hold them.
          </span>
        </div>
      </div>

      <style jsx>{`
        .privacy-4col-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 16px;
          margin-bottom: 32px;
        }
        @media (max-width: 960px) {
          .privacy-4col-grid {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 540px) {
          .privacy-4col-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </section>
  );
}
