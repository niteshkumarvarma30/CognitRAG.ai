'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Users, Globe, Download, Cpu, CheckCircle2, XCircle } from 'lucide-react';
import { getApiUrl } from '@/lib/api';

const APP_BADGE = {
  slack: { bg: '#FCE7F3', color: '#9D174D' },
  github: { bg: '#E2E8F0', color: '#0F172A' },
  jira: { bg: '#DBEAFE', color: '#1E40AF' },
  notion: { bg: '#A7F3D0', color: '#065F46' },
};

export default function FounderSoloPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${getApiUrl()}/api/v1/founder/analytics`);
      if (res.ok) setData(await res.json());
    } catch (e) {
      console.warn('Founder solo analytics fetch failed', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const soloUsers = data?.solo_users || [];

  return (
    <div style={{
      minHeight: '100%',
      padding: '1.75rem 2rem',
      background: 'linear-gradient(180deg, #F0FDF9 0%, #F7FEFB 55%, #ECFDF5 100%)',
      color: '#111616',
    }}>
      <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '1.5rem' }}>
          <div>
            <span style={{
              display: 'inline-block',
              padding: '3px 10px',
              borderRadius: '999px',
              fontSize: '0.7rem',
              fontWeight: 800,
              background: '#A7F3D0',
              border: '1.5px solid #111616',
              marginBottom: '6px',
            }}>
              FOUNDER CONSOLE &bull; SOLO
            </span>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              Solo Users Telemetry
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '0.9rem', color: '#0A0A0A' }}>
              Registered solo accounts, connected apps, ingestion status, extension installs, and token utilization.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#FFFFFF',
              border: '2px solid #111616',
              boxShadow: '3px 3px 0 #111616',
              borderRadius: '9px',
              padding: '8px 14px',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              color: '#111616',
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {/* KPI Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginBottom: '1.75rem' }}>
          {[
            { icon: Users, label: 'SOLO USERS REGISTERED', value: data?.solo_count ?? 0, bg: '#FFFFFF' },
            { icon: Globe, label: 'COGNITRAG.COM VISITS', value: data?.website_visits?.total ?? 0, sub: `${data?.website_visits?.today ?? 0} today`, bg: '#E6F7F5' },
            { icon: Download, label: 'EXTENSION DOWNLOADS', value: data?.extension_downloads?.total ?? 0, sub: `${data?.extension_downloads?.today ?? 0} today`, bg: '#A7F3D0' },
            { icon: Cpu, label: 'TOTAL SOLO TOKENS', value: (data?.solo_total_tokens ?? 0).toLocaleString(), bg: '#FFFFFF' },
          ].map(({ icon: Icon, label, value, sub, bg }) => (
            <div key={label} style={{ background: bg, border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '14px', padding: '16px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem', fontWeight: 800, color: '#0A0A0A' }}>
                <span>{label}</span>
                <Icon size={16} color="#048F7D" />
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px', color: '#111616' }}>{value}</div>
              {sub && <div style={{ fontSize: '0.74rem', color: '#048F7D', fontWeight: 700 }}>{sub}</div>}
            </div>
          ))}
        </div>

        {/* Solo Users Table */}
        <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '5px 5px 0 #111616', borderRadius: '14px', padding: '18px 20px' }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 12px' }}>Registered Solo Accounts ({soloUsers.length})</h2>
          {loading ? (
            <p style={{ fontSize: '0.88rem', color: '#0A0A0A' }}>Loading telemetry...</p>
          ) : soloUsers.length === 0 ? (
            <p style={{ fontSize: '0.88rem', color: '#0A0A0A', margin: 0 }}>
              No solo users registered yet. Once a user signs up as Solo and connects apps, they will appear here automatically.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #111616', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>User / Email</th>
                    <th style={{ padding: '8px 10px' }}>Connected Apps</th>
                    <th style={{ padding: '8px 10px' }}>Data Ingested</th>
                    <th style={{ padding: '8px 10px' }}>Extension Installed</th>
                    <th style={{ padding: '8px 10px' }}>Queries</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>Tokens Used</th>
                  </tr>
                </thead>
                <tbody>
                  {soloUsers.map((u) => (
                    <tr key={u.tenant_id} style={{ borderBottom: '1px solid #DCE0E0' }}>
                      <td style={{ padding: '10px', fontWeight: 700 }}>{u.user_id}</td>
                      <td style={{ padding: '10px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {u.connected_apps.length === 0 ? (
                            <span style={{ fontSize: '0.74rem', color: '#64748B' }}>None</span>
                          ) : u.connected_apps.map((app) => {
                            const b = APP_BADGE[app] || { bg: '#F1F5F9', color: '#334155' };
                            return (
                              <span key={app} style={{ padding: '2px 7px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', background: b.bg, color: b.color, border: '1px solid #111616' }}>
                                {app}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td style={{ padding: '10px' }}>
                        {u.ingested ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#047857', fontWeight: 700 }}>
                            <CheckCircle2 size={14} /> Yes ({u.docs_ingested})
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#B91C1C', fontWeight: 700 }}>
                            <XCircle size={14} /> No
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px' }}>
                        {u.extension_installed ? (
                          <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, background: '#A7F3D0', border: '1px solid #111616' }}>Active</span>
                        ) : (
                          <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, background: '#F1F5F9', border: '1px solid #BBBFBF' }}>Not Yet</span>
                        )}
                      </td>
                      <td style={{ padding: '10px', fontWeight: 600 }}>{u.queries}</td>
                      <td style={{ padding: '10px', textAlign: 'right', fontWeight: 800 }}>{u.tokens.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
