'use client';
import React from 'react';
import { Play } from 'lucide-react';

export default function LaunchVideoSection() {
  return (
    <section
      id="launch-video"
      style={{
        padding: '48px 0',
        backgroundColor: 'transparent',
      }}
    >
      <div
        className="landing-container launch-video-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 0.8fr) minmax(0, 1.25fr)',
          gap: '44px',
          alignItems: 'center',
        }}
      >
        {/* Left: Compact Title & Description */}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <span
            style={{
              width: 'fit-content',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '999px',
              backgroundColor: '#A7F3D0',
              border: '1.5px solid #111616',
              boxShadow: '2px 2px 0 #111616',
              fontSize: '0.72rem',
              fontWeight: 800,
              color: '#111616',
            }}
          >
            <Play size={11} fill="#111616" /> 55-Second Walkthrough
          </span>

          <h2
            style={{
              fontSize: 'clamp(1.85rem, 3.2vw, 2.55rem)',
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              color: '#111616',
              margin: 0,
              fontWeight: 800,
            }}
          >
            See Cognitrag in action.
          </h2>

          <p
            style={{
              margin: 0,
              fontSize: '0.96rem',
              color: '#0A0A0A',
              lineHeight: 1.55,
              maxWidth: '440px',
            }}
          >
            Watch how one spoken question searches Slack, GitHub, Jira, and Notion simultaneously—with verified proof and role-safe access.
          </p>

          {/* Compact Time Saved Comparison Table */}
          <div
            style={{
              marginTop: '6px',
              backgroundColor: '#FFFFFF',
              border: '2px solid #111616',
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '4px 4px 0 #111616',
              maxWidth: '440px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                backgroundColor: '#0d1b22',
                color: '#FFFFFF',
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.03em',
                textTransform: 'uppercase',
              }}
            >
              <span>Per-Search (4 Tools)</span>
              <span>Avg. Time</span>
            </div>
            {[
              { label: 'Single cross-tool lookup ("why was this PR blocked?")', time: '15–45 min' },
              { label: 'Assembling context before standup', time: '~45 min' },
              { label: 'Decision thread + PR + ticket + spec', time: '20–30 min' },
            ].map((row) => (
              <div
                key={row.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px 12px',
                  borderBottom: '1px solid #DCE0E0',
                  fontSize: '0.78rem',
                  color: '#0A0A0A',
                }}
              >
                <span>{row.label}</span>
                <strong style={{ whiteSpace: 'nowrap', color: '#111616' }}>{row.time}</strong>
              </div>
            ))}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                backgroundColor: '#A7F3D0',
                fontSize: '0.82rem',
                fontWeight: 800,
                color: '#111616',
              }}
            >
              <span>With Cognitrag Voice</span>
              <span style={{ whiteSpace: 'nowrap' }}>~2.5 sec</span>
            </div>
          </div>
        </div>

        {/* Right: Bold Editorial Video Frame */}
        <div
          style={{
            minWidth: 0,
            backgroundColor: '#0d1b22',
            border: '2px solid #111616',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '6px 6px 0 #111616',
          }}
        >
          <div
            style={{
              backgroundColor: '#E5E9E9',
              borderBottom: '1.5px solid #111616',
              padding: '8px 13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#EF4444' }} />
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#F59E0B' }} />
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#05AD98' }} />
              <span style={{ marginLeft: '8px', fontSize: '0.72rem', fontWeight: 700, color: '#111616' }}>
                Cognitrag — Official Launch Film
              </span>
            </div>
            <span
              style={{
                fontSize: '0.66rem',
                fontWeight: 800,
                color: '#065F46',
                backgroundColor: '#A7F3D0',
                border: '1px solid #111616',
                padding: '2px 8px',
                borderRadius: '999px',
              }}
            >
              HD &bull; Sound On
            </span>
          </div>

          <video
            src="/videos/Cognitrag_launch_video.mp4?v=3"
            poster="/videos/launch-poster.png"
            controls
            playsInline
            preload="metadata"
            style={{
              display: 'block',
              width: '100%',
              aspectRatio: '16 / 9',
              backgroundColor: '#0d1b22',
              objectFit: 'contain',
            }}
          />
        </div>
      </div>
    </section>
  );
}

