'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Shield, Users, Download, Cpu, Globe } from 'lucide-react';
import { getApiUrl } from '@/lib/api';

const APP_BADGE = {
  slack: { bg: '#FCE7F3', color: '#9D174D' },
  github: { bg: '#E2E8F0', color: '#0F172A' },
  jira: { bg: '#DBEAFE', color: '#1E40AF' },
  notion: { bg: '#A7F3D0', color: '#065F46' },
};

export default function FounderTeamsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${getApiUrl()}/api/v1/founder/analytics`);
      if (res.ok) setData(await res.json());
    } catch (e) {
      console.warn('Founder teams analytics fetch failed', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const teams = data?.team_admins || [];
  const totalMembers = teams.reduce((sum, t) => sum + (t.members_count || 0), 0);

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
              FOUNDER CONSOLE &bull; TEAMS
            </span>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              Team Admins &amp; Member Usage
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '0.9rem', color: '#0A0A0A' }}>
              Track every Team Admin, approved members, Chrome Extension installs, and token split (Admin vs Members vs Combined).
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '1.75rem' }}>
          {[
            { icon: Shield, label: 'TEAM ADMINS', value: data?.teams_count ?? 0, bg: '#FFFFFF' },
            { icon: Users, label: 'TOTAL MEMBERS', value: totalMembers, bg: '#E6F7F5' },
            { icon: Globe, label: 'COGNITRAG.COM VISITS', value: data?.website_visits?.total ?? 0, sub: `${data?.website_visits?.today ?? 0} today`, bg: '#FFFFFF' },
            { icon: Download, label: 'EXTENSION DOWNLOADS', value: data?.extension_downloads?.total ?? 0, sub: `${data?.extension_downloads?.today ?? 0} today`, bg: '#A7F3D0' },
            { icon: Cpu, label: 'COMBINED TEAM TOKENS', value: (data?.teams_combined_tokens ?? 0).toLocaleString(), bg: '#FFFFFF' },
          ].map(({ icon: Icon, label, value, sub, bg }) => (
            <div key={label} style={{ background: bg, border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '14px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.68rem', fontWeight: 800, color: '#0A0A0A' }}>
                <span>{label}</span>
                <Icon size={15} color="#048F7D" />
              </div>
              <div style={{ fontSize: '1.65rem', fontWeight: 800, marginTop: '4px', color: '#111616' }}>{value}</div>
              {sub && <div style={{ fontSize: '0.72rem', color: '#048F7D', fontWeight: 700 }}>{sub}</div>}
            </div>
          ))}
        </div>

        {/* Team Admin Cards */}
        {loading ? (
          <p style={{ fontSize: '0.9rem' }}>Loading teams telemetry...</p>
        ) : teams.length === 0 ? (
          <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '5px 5px 0 #111616', borderRadius: '14px', padding: '24px' }}>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#0A0A0A' }}>
              No Team Admin accounts registered yet. Once a Team Admin signs up under the Teams plan, their workspace, member count, extension usage, and token breakdown will appear here.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {teams.map((t) => (
              <div key={t.tenant_id} style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '5px 5px 0 #111616', borderRadius: '14px', padding: '20px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
                  <div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{t.admin_user_id}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                      {t.connected_apps.map((app) => {
                        const b = APP_BADGE[app] || { bg: '#F1F5F9', color: '#334155' };
                        return (
                          <span key={app} style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', background: b.bg, color: b.color, border: '1px solid #111616' }}>
                            {app}
                          </span>
                        );
                      })}
                      <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700, background: '#F4F6F6', border: '1px solid #111616' }}>
                        {t.docs_ingested} docs ingested
                      </span>
                      <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700, background: '#E6F7F5', border: '1px solid #111616' }}>
                        {t.extension_installed_count}/{t.members_count} using extension
                      </span>
                    </div>
                  </div>

                  {/* Token Breakdown Pills */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ background: '#F4F6F6', border: '1.5px solid #111616', borderRadius: '9px', padding: '6px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800 }}>ADMIN TOKENS</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 800 }}>{t.admin_tokens.toLocaleString()}</div>
                    </div>
                    <div style={{ background: '#E6F7F5', border: '1.5px solid #111616', borderRadius: '9px', padding: '6px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800 }}>MEMBERS TOKENS</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 800 }}>{t.members_tokens.toLocaleString()}</div>
                    </div>
                    <div style={{ background: '#A7F3D0', border: '1.5px solid #111616', borderRadius: '9px', padding: '6px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800 }}>COMBINED</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 800 }}>{t.combined_tokens.toLocaleString()}</div>
                    </div>
                  </div>
                </div>

                {/* Per-Member Table */}
                {t.members.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: '#0A0A0A', margin: 0 }}>No members approved yet.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '1.5px solid #111616', textAlign: 'left' }}>
                          <th style={{ padding: '7px 8px' }}>Member / Email</th>
                          <th style={{ padding: '7px 8px' }}>Role</th>
                          <th style={{ padding: '7px 8px' }}>Extension</th>
                          <th style={{ padding: '7px 8px' }}>Queries</th>
                          <th style={{ padding: '7px 8px', textAlign: 'right' }}>Tokens Used</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.members.map((m) => (
                          <tr key={m.user_id} style={{ borderBottom: '1px solid #DCE0E0' }}>
                            <td style={{ padding: '8px', fontWeight: 700 }}>{m.user_id}</td>
                            <td style={{ padding: '8px', textTransform: 'uppercase', fontWeight: 700, fontSize: '0.72rem' }}>{m.role}</td>
                            <td style={{ padding: '8px' }}>
                              {m.extension_installed ? (
                                <span style={{ padding: '2px 7px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 800, background: '#A7F3D0', border: '1px solid #111616' }}>Active</span>
                              ) : (
                                <span style={{ padding: '2px 7px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700, background: '#F1F5F9', border: '1px solid #BBBFBF' }}>Pending</span>
                              )}
                            </td>
                            <td style={{ padding: '8px' }}>{m.queries}</td>
                            <td style={{ padding: '8px', textAlign: 'right', fontWeight: 800 }}>{m.tokens.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
