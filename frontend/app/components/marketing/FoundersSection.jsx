'use client';
import React from 'react';
import { GraduationCap, ArrowUpRight } from 'lucide-react';

function LinkedInIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19 3A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3H19M18.5 18.5V13.2A3.26 3.26 0 0 0 15.24 9.94C14.39 9.94 13.4 10.46 12.92 11.24V10.13H10.13V18.5H12.92V13.57C12.92 12.8 13.54 12.17 14.31 12.17A1.4 1.4 0 0 1 15.71 13.57V18.5H18.5M6.88 8.56A1.68 1.68 0 0 0 8.56 6.88C8.56 5.95 7.81 5.19 6.88 5.19A1.69 1.69 0 0 0 5.19 6.88C5.19 7.81 5.95 8.56 6.88 8.56M8.27 18.5V10.13H5.5V18.5H8.27Z" />
    </svg>
  );
}

const FOUNDERS = [
  {
    role: 'Founder',
    roleBg: '#A7F3D0',
    name: 'Nitesh Kumar Varma',
    college: 'IIIT Bhagalpur',
    branch: 'Computer Science and Engineering',
    linkedin: 'https://www.linkedin.com/in/niteshkumarvarma30/',
    photo: '/images/founders/nitesh-kumar-varma.png',
  },
  {
    role: 'Co-Founder',
    roleBg: '#CCFBF1',
    name: 'Shivam Singh',
    college: 'IIT Ropar',
    branch: 'Metallurgical and Materials Engineering',
    linkedin: 'https://www.linkedin.com/in/shivam-singh-019166332/',
    photo: '/images/founders/shivam-singh.png',
  },
];

export default function FoundersSection() {
  return (
    <section
      id="founders"
      style={{
        padding: '48px 0',
        backgroundColor: 'transparent',
      }}
    >
      <div className="landing-container">
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <span
            style={{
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
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginBottom: '12px',
            }}
          >
            Built By
          </span>

          <h2
            style={{
              fontSize: 'clamp(1.7rem, 3vw, 2.25rem)',
              color: '#111616',
              margin: '0 0 8px 0',
              fontWeight: 800,
              letterSpacing: '-0.03em',
            }}
          >
            Meet the Founders
          </h2>
          <p
            style={{
              color: '#334155',
              fontSize: '0.94rem',
              maxWidth: '480px',
              margin: '0 auto',
              lineHeight: 1.5,
            }}
          >
            Engineers building Cognitrag to eliminate cross-app search fatigue for modern teams.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '22px',
            maxWidth: '820px',
            margin: '0 auto',
          }}
        >
          {FOUNDERS.map((person) => (
            <article
              key={person.name}
              style={{
                backgroundColor: '#FFFFFF',
                border: '2px solid #111616',
                borderRadius: '16px',
                boxShadow: '6px 6px 0 #111616',
                padding: '22px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: '12px',
              }}
            >
              <div
                style={{
                  width: '120px',
                  height: '120px',
                  borderRadius: '16px',
                  overflow: 'hidden',
                  border: '2px solid #111616',
                  boxShadow: '3px 3px 0 #111616',
                  backgroundColor: '#F0FDF9',
                  flexShrink: 0,
                }}
              >
                <img
                  src={person.photo}
                  alt={person.name}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    objectPosition: 'top center',
                    display: 'block',
                  }}
                />
              </div>

              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 12px',
                  borderRadius: '999px',
                  backgroundColor: person.roleBg,
                  border: '1.5px solid #111616',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#111616',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                {person.role}
              </span>

              <div>
                <h3
                  style={{
                    margin: '0 0 6px 0',
                    fontSize: '1.3rem',
                    fontWeight: 800,
                    color: '#111616',
                    letterSpacing: '-0.02em',
                    fontFamily: 'Georgia, Cambria, "Times New Roman", serif',
                  }}
                >
                  {person.name}
                </h3>

                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                    color: '#048F7D',
                    marginBottom: '3px',
                  }}
                >
                  <GraduationCap size={15} />
                  <span>{person.college}</span>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.82rem',
                    color: '#475569',
                    fontWeight: 600,
                    lineHeight: 1.4,
                  }}
                >
                  {person.branch}
                </p>
              </div>

              <a
                href={person.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  marginTop: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '8px 16px',
                  borderRadius: '999px',
                  backgroundColor: '#111616',
                  color: '#FFFFFF',
                  border: '1.5px solid #111616',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                  boxShadow: '2px 2px 0 #05AD98',
                }}
              >
                <LinkedInIcon size={14} />
                <span>LinkedIn</span>
                <ArrowUpRight size={14} />
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
