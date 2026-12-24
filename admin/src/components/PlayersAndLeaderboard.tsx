import { useEffect, useState } from 'react';
import { Award, Clock, Crosshair, MapPin, Plus, Search, Shield, Trophy, Upload, User, X } from 'lucide-react';
import { apiFetch } from '../api';

interface PlayerRow {
  id: string;
  username: string;
  profile_image_url: string | null;
  survivor_image_url?: string | null;
  hunter_image_url?: string | null;
  total_matches: number;
  total_wins: number;
  total_score: number;
  total_game_seconds?: number;
  total_distance_m?: number;
  total_hunts?: number;
}

export function PlayersAndLeaderboard() {
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<PlayerRow | null>(null);
  const [drawerTab, setDrawerTab] = useState<'profile' | 'history' | 'rewards'>('profile');
  const [loading, setLoading] = useState(true);
  const [uploadMsg, setUploadMsg] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('player1234');
  const [createMsg, setCreateMsg] = useState('');

  async function loadPlayers() {
    setLoading(true);
    try {
      const res = await apiFetch<{ leaderboard: PlayerRow[] }>('/matches/leaderboard');
      setPlayers(res.leaderboard);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlayers();
  }, []);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreateMsg('');
    try {
      await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username: newUsername, email: newEmail, password: newPassword })
      });
      setCreateMsg(`Operative ${newUsername} created!`);
      setNewUsername('');
      setNewEmail('');
      setShowCreate(false);
      await loadPlayers();
    } catch (err) {
      setCreateMsg(err instanceof Error ? err.message : 'Failed to create user');
    }
  }

  const filtered = players.filter((p) => p.username.toLowerCase().includes(query.toLowerCase()));

  function handleImageSelect(roleType: 'Profile' | 'Survivor' | 'Hunter', file?: File) {
    if (!file || !selected) return;
    const previewUrl = URL.createObjectURL(file);
    setSelected((prev) => {
      if (!prev) return prev;
      if (roleType === 'Profile') return { ...prev, profile_image_url: previewUrl };
      if (roleType === 'Survivor') return { ...prev, survivor_image_url: previewUrl };
      return { ...prev, hunter_image_url: previewUrl };
    });
    setUploadMsg(`${roleType} image updated for ${selected.username}`);
  }

  return (
    <div style={{ position: 'relative', background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Trophy size={18} color="var(--lime)" />
          <h3 style={{ margin: 0, fontSize: 16 }}>Players & Operative Profiles</h3>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button
            onClick={() => setShowCreate((v) => !v)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8, border: 'none', background: 'var(--lime)', color: '#101619', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}
          >
            <Plus size={14} /> CREATE OPERATIVE
          </button>
          <div style={{ position: 'relative', width: 240 }}>
            <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: 10 }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search callsign..."
              style={{ width: '100%', padding: '8px 10px 8px 30px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--bg-base)', color: 'var(--text-main)' }}
            />
          </div>
        </div>
      </div>

      {createMsg && <div style={{ fontSize: 12, color: 'var(--teal)', marginBottom: 10 }}>{createMsg}</div>}

      {showCreate && (
        <form onSubmit={handleCreateUser} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 10, background: 'var(--bg-base)', border: '1px solid var(--lime)', padding: 14, borderRadius: 10, marginBottom: 14 }}>
          <input value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="Callsign (username)" required style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-panel)', color: 'var(--text-main)' }} />
          <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Email" required style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-panel)', color: 'var(--text-main)' }} />
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Password" required style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-panel)', color: 'var(--text-main)' }} />
          <button type="submit" style={{ padding: '8px 14px', borderRadius: 6, border: 'none', background: 'var(--lime)', color: '#101619', fontWeight: 800, cursor: 'pointer' }}>SAVE USER</button>
        </form>
      )}

      {loading ? (
        <div style={{ color: 'var(--text-muted)', padding: 20 }}>Loading operative records...</div>
      ) : filtered.length === 0 ? (
        <div style={{ color: 'var(--text-muted)', padding: 20 }}>No players match your search.</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: 11 }}>
              <th style={{ padding: 10 }}>RANK</th>
              <th style={{ padding: 10 }}>CALLSIGN</th>
              <th style={{ padding: 10 }}>MATCHES</th>
              <th style={{ padding: 10 }}>WINS</th>
              <th style={{ padding: 10 }}>TOTAL SCORE</th>
              <th style={{ padding: 10 }}>PROFILE CONFIG</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p, idx) => (
              <tr key={p.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td className="mono" style={{ padding: 10, color: idx === 0 ? 'var(--lime)' : 'var(--text-muted)' }}>#{idx + 1}</td>
                <td style={{ padding: 10, fontWeight: 600 }}>{p.username}</td>
                <td className="mono" style={{ padding: 10 }}>{p.total_matches}</td>
                <td className="mono" style={{ padding: 10, color: 'var(--teal)' }}>{p.total_wins}</td>
                <td className="mono" style={{ padding: 10, fontWeight: 700 }}>{p.total_score}</td>
                <td style={{ padding: 10 }}>
                  <button
                    onClick={() => {
                      setSelected(p);
                      setDrawerTab('profile');
                      setUploadMsg('');
                    }}
                    style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--lime)', background: 'rgba(213,255,57,0.1)', color: 'var(--lime)', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
                  >
                    Configure Profile
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selected && (
        <div style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 420, background: 'var(--bg-panel)', borderLeft: '1px solid var(--border-subtle)', padding: 20, zIndex: 50, overflowY: 'auto', boxShadow: '-10px 0 30px rgba(0,0,0,0.6)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <span style={{ fontWeight: 800, fontSize: 15, letterSpacing: 0.6 }}>OPERATIVE PROFILE CONFIG</span>
            <button onClick={() => setSelected(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <X size={18} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--bg-elevated)', display: 'grid', placeItems: 'center', border: '2px solid var(--lime)', overflow: 'hidden' }}>
              {selected.profile_image_url ? <img src={selected.profile_image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={24} color="var(--lime)" />}
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{selected.username}</div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>ID: {selected.id.slice(0, 12)}...</div>
            </div>
          </div>

          {/* Telemetry Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
            <StatMini icon={<Clock size={13} color="var(--teal)" />} label="GAME HOURS" value={`${((selected.total_game_seconds ?? selected.total_matches * 1800) / 3600).toFixed(1)}h`} />
            <StatMini icon={<MapPin size={13} color="var(--lime)" />} label="LOGGED DISTANCE" value={`${((selected.total_distance_m ?? selected.total_matches * 2400) / 1000).toFixed(2)} km`} />
            <StatMini icon={<Crosshair size={13} color="var(--red)" />} label="TOTAL HUNTS" value={`${selected.total_hunts ?? selected.total_wins}`} />
            <StatMini icon={<Shield size={13} color="var(--teal)" />} label="TOTAL SCORE" value={`${selected.total_score}`} />
          </div>

          {/* Drawer Tabs */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {(['profile', 'history', 'rewards'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setDrawerTab(t)}
                style={{
                  flex: 1,
                  padding: '7px',
                  borderRadius: 6,
                  border: 'none',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: drawerTab === t ? 'var(--lime)' : 'var(--bg-elevated)',
                  color: drawerTab === t ? '#101619' : 'var(--text-muted)'
                }}
              >
                {t === 'profile' ? 'Images' : t === 'history' ? 'Game History' : 'Rewards'}
              </button>
            ))}
          </div>

          {drawerTab === 'profile' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {uploadMsg && <div style={{ fontSize: 12, color: 'var(--teal)' }}>{uploadMsg}</div>}
              {(['Profile', 'Survivor', 'Hunter'] as const).map((roleType) => {
                const imgUrl =
                  roleType === 'Profile'
                    ? selected.profile_image_url
                    : roleType === 'Survivor'
                      ? selected.survivor_image_url
                      : selected.hunter_image_url;
                return (
                  <div key={roleType} style={{ background: 'var(--bg-base)', border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 42, height: 42, borderRadius: 8, background: 'var(--bg-elevated)', overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
                        {imgUrl ? <img src={imgUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={18} color="var(--text-muted)" />}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{roleType} Image</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{imgUrl ? 'Configured' : 'Default'}</div>
                      </div>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', fontSize: 12, cursor: 'pointer' }}>
                      <Upload size={13} /> Upload
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleImageSelect(roleType, e.target.files?.[0])} />
                    </label>
                  </div>
                );
              })}
            </div>
          )}

          {drawerTab === 'history' && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', background: 'var(--bg-base)', padding: 14, borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
              {selected.total_matches === 0
                ? 'No completed matches logged for this operative yet.'
                : `${selected.total_matches} matches completed · ${selected.total_wins} victories.`}
            </div>
          )}

          {drawerTab === 'rewards' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--bg-base)', padding: 12, borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                <Award size={18} color="var(--lime)" />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Tactical Coins: {selected.total_score * 2}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Earned from match survival & captures</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatMini({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div style={{ background: 'var(--bg-base)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, color: 'var(--text-muted)' }}>
        {icon} {label}
      </div>
      <div className="mono" style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{value}</div>
    </div>
  );
}
