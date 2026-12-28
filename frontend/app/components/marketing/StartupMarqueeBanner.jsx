'use client';
import React from 'react';
import { Cloud, Cpu } from 'lucide-react';

export default function StartupMarqueeBanner() {
  const badges = [
    { icon: Cpu, title: 'Sarvam AI', subtitle: 'Startup Program', bg: '#A7F3D0' },
    { icon: Cloud, title: 'Google Cloud', subtitle: 'for Startups', bg: '#E6F7F5' },
  ];

  return (
    <section style={{ padding: '28px 0', backgroundColor: 'transparent' }}>
      <div className="landing-container" style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '18px'
      }}>
        {badges.map(({ icon: Icon, title, subtitle, bg }) => (
          <div
            key={title}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '14px 22px',
              minWidth: '250px',
              borderRadius: '14px',
              backgroundColor: '#FFFFFF',
              border: '2px solid #111616',
              boxShadow: '4px 4px 0 #111616'
            }}
          >
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: bg,
              border: '1.5px solid #111616',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <Icon size={20} color="#111616" />
            </div>
            <div>
              <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#048F7D' }}>
                Part of
              </div>
              <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#111616', lineHeight: 1.2 }}>
                {title} <span style={{ fontWeight: 600, color: '#0A0A0A' }}>{subtitle}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
