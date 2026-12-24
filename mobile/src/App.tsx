import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Crosshair, History, Lock, LogOut, Mic, MicOff, Radio, Shield, Trophy, Upload, Volume2, VolumeX, Wifi } from 'lucide-react';
import { apiFetch, getToken, setToken, uploadAvatar } from './api';
import { startGpsWatch, stopGpsWatch } from './services/gps';
import { joinVoiceChannel, leaveVoiceChannel, setMicMuted } from './services/voice';
import { playSound, setSoundEnabled } from './services/sound';
import { LiveMap, MapRewardItem, RadarBlip } from './components/LiveMap';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'https://backend-nine-kappa-20.vercel.app';

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getOperativeTitle(avgKmh: number, totalMeters: number): { label: string; color: string } {
  if (avgKmh >= 6.5) return { label: 'RUNNER', color: '#D5FF39' };
  if (totalMeters >= 600 && avgKmh >= 3.2) return { label: 'BOLD', color: '#FF334B' };
  if (avgKmh < 2.0 && totalMeters >= 50) return { label: 'STEALTHY', color: '#00E5FF' };
  if (totalMeters < 50) return { label: 'GHOST', color: '#36BFA1' };
  return { label: 'SCOUT', color: '#FFB020' };
}

interface MatchSummary {
  id: string;
  code: string;
  title: string;
  status: string;
  map_name: string;
  center_lat: number;
  center_lng: number;
  radius_m?: number | null;
  meeting_point_lat: number;
  meeting_point_lng: number;
  player_count: number;
}

interface SessionUser {
  id: string;
  username: string;
  email: string;
  total_matches: number;
  total_wins: number;
  total_score: number;
}

interface LeaderboardEntry {
  id: string;
  username: string;
  total_matches: number;
  total_wins: number;
  total_score: number;
}

export function App() {
  const [token, setAuthToken] = useState<string | null>(getToken());
  const [user, setUser] = useState<SessionUser | null>(null);
  const [verifying, setVerifying] = useState<boolean>(!!getToken());
  const [bootStage, setBootStage] = useState<string[]>([]);
  const [booting, setBooting] = useState(false);

  const [tab, setTab] = useState<'play' | 'leaderboard' | 'history'>('play');
  const [email, setEmail] = useState('alex@manhunter.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [avatarStatus, setAvatarStatus] = useState('');

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatch, setActiveMatch] = useState<MatchSummary | null>(null);
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracyM: number } | null>(null);
  const [atMeeting, setAtMeeting] = useState<boolean | null>(null);
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const [items] = useState<MapRewardItem[]>([]);
  const [radarSurvivors, setRadarSurvivors] = useState<RadarBlip[]>([]);
  const [ghostUntil, setGhostUntil] = useState<number>(0);

  const [alertMsg, setAlertMsg] = useState<string>('');
  const [tickData, setTickData] = useState<{ remainingSec: number; currentShrinkStage: number; players: any[] } | null>(null);
  const [voiceActive, setVoiceActive] = useState<string | null>(null);
  const [micMuted, setMicMutedState] = useState<boolean>(false);
  const [sfxOn, setSfxOn] = useState<boolean>(true);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [totalDistanceM, setTotalDistanceM] = useState<number>(0);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const lastGpsRef = useRef<{ lat: number; lng: number } | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const watchIdRef = useRef<string>('');

  useEffect(() => {
    if (!token) {
      setVerifying(false);
      return;
    }
    setVerifying(true);
    apiFetch<{ user: SessionUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => {
        setToken(null);
        setAuthToken(null);
        setUser(null);
        setError('SESSION EXPIRED // Reconnect required.');
      })
      .finally(() => setVerifying(false));
  }, [token]);

  async function loadMatches() {
    try {
      const res = await apiFetch<{ matches: MatchSummary[] }>('/matches');
      setMatches(res.matches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load matches');
    }
  }

  useEffect(() => {
    if (!token || !user) return;
    loadMatches();
    const s = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    s.on('match:started', (data) => {
      playSound('matchStart');
      setAlertMsg(`MATCH LIVE // HUNTER: ${data.hunter.username.toUpperCase()}`);
    });
    s.on('zone:shrunk', (data) => {
      playSound('zoneShrink');
      setAlertMsg(`ZONE SHRINK ${data.stage}/${data.totalStages} // MOVE INSIDE SAFE ZONE`);
    });
    s.on('match:tick', (data) => setTickData(data));
    s.on('alert:hunter_proximity', (data) => {
      playSound('proximity');
      setAlertMsg(`PROXIMITY ALERT // HUNTER WITHIN ${data.distanceM}m`);
    });
    s.on('alert:gps_lost', () => {
      playSound('gpsLost');
      setAlertMsg('SIGNAL LOST // RESTORE GPS IMMEDIATELY');
    });
    s.on('match:ended', (data) => {
      playSound('matchEnd');
      setAlertMsg(`OP COMPLETE // WINNER: ${data.winnerTeam.toUpperCase()}`);
    });
    s.on('hunter:radar_ping', (data: { survivors: RadarBlip[] }) => {
      setRadarSurvivors(data.survivors ?? []);
    });
    s.on('player:ghost_activated', (data: { ghostUntil: number }) => {
      setGhostUntil(data.ghostUntil);
      playSound('click');
      setAlertMsg('👻 GHOST ACTIVE // INVISIBLE TO HUNTER RADAR FOR 5:00');
    });
    socketRef.current = s;

    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [token, user]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBooting(true);
    setBootStage(['[DEDSEC] Opening encrypted relay...']);
    try {
      const res = await apiFetch<{ token: string; user: SessionUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      setBootStage((s) => [...s, `[ID] Operative verified: ${res.user.username.toUpperCase()}`]);
      await new Promise((r) => setTimeout(r, 300));
      setBootStage((s) => [...s, '[GPS] Ready to lock physical coordinates.']);
      await new Promise((r) => setTimeout(r, 250));
      setToken(res.token);
      setUser(res.user);
      setAuthToken(res.token);
    } catch (err) {
      setBootStage([]);
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBooting(false);
    }
  }

  function handleLogout() {
    stopGpsWatch(watchIdRef.current);
    leaveVoiceChannel().catch(() => {});
    setToken(null);
    setAuthToken(null);
    setUser(null);
    setActiveMatch(null);
    setBootStage([]);
    setPassword('');
  }

  async function handleJoinMatch(m: MatchSummary) {
    setError('');
    try {
      await apiFetch(`/matches/${m.id}/join`, { method: 'POST' });
      setActiveMatch(m);
      setTotalDistanceM(0);
      setSessionStartMs(Date.now());
      lastGpsRef.current = null;
      socketRef.current?.emit('match:join_room', m.id);

      watchIdRef.current = await startGpsWatch(
        async (fix) => {
          setGps(fix);
          if (lastGpsRef.current) {
            const delta = haversineM(lastGpsRef.current.lat, lastGpsRef.current.lng, fix.lat, fix.lng);
            // Ignore GPS jitter (<2m) and impossible jumps (>80m/tick)
            if (delta >= 2 && delta <= 80) {
              setTotalDistanceM((prev) => prev + delta);
            }
          }
          lastGpsRef.current = { lat: fix.lat, lng: fix.lng };
          socketRef.current?.emit('gps:update', { matchId: m.id, ...fix });
          try {
            const r = await apiFetch<{ atMeetingPoint: boolean; distanceToMeetingM: number }>(`/matches/${m.id}/gps`, {
              method: 'POST',
              body: JSON.stringify(fix)
            });
            setAtMeeting(r.atMeetingPoint);
            setDistanceM(r.distanceToMeetingM);
          } catch {
            // ignore transient network errors during watch
          }
        },
        (msg) => setError(msg)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join match');
    }
  }

  async function toggleVoice(channel: 'team' | 'proximity') {
    if (!activeMatch) return;
    if (voiceActive === channel) {
      await leaveVoiceChannel();
      setVoiceActive(null);
    } else {
      try {
        await joinVoiceChannel(activeMatch.id, channel);
        setVoiceActive(channel);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Voice connection failed');
      }
    }
  }

  async function loadLeaderboard() {
    const res = await apiFetch<{ leaderboard: LeaderboardEntry[] }>('/matches/leaderboard');
    setLeaderboard(res.leaderboard);
  }

  async function loadHistory() {
    const res = await apiFetch<{ history: any[] }>('/matches/history/me');
    setHistory(res.history);
  }

  if (verifying) {
    return (
      <div className="ctos-scanlines" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div className="ctos-panel" style={{ padding: 24, textAlign: 'center', width: 320 }}>
          <Shield size={28} color="var(--cyan)" />
          <div className="mono" style={{ fontSize: 12, color: 'var(--cyan)', marginTop: 10, letterSpacing: 1.5 }}>
            SYNCING OPERATIVE LINK...
          </div>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <div className="ctos-scanlines" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'fixed', width: 420, height: 420, borderRadius: '50%', border: '1px solid rgba(0,229,255,0.1)', pointerEvents: 'none' }}>
          <div className="radar-sweep" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'conic-gradient(from 0deg, rgba(0,229,255,0.14), transparent 70deg)' }} />
        </div>

        <div className="ctos-panel" style={{ width: '100%', maxWidth: 390, padding: 28, zIndex: 2, borderColor: 'rgba(0,229,255,0.4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Shield size={26} color="var(--lime)" />
              <div>
                <h2 style={{ margin: 0, fontSize: 21, letterSpacing: 2, lineHeight: 1 }}>MAN HUNTER</h2>
                <div className="mono" style={{ fontSize: 9, color: 'var(--cyan)', marginTop: 3, letterSpacing: 1.2 }}>
                  OPERATIVE FIELD TERMINAL
                </div>
              </div>
            </div>
            <Wifi size={16} color="var(--teal)" />
          </div>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Operative Email" style={inputStyle} required />
            <div style={{ position: 'relative' }}>
              <Lock size={14} color="var(--cyan)" style={{ position: 'absolute', left: 11, top: 13 }} />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Access Passkey" style={{ ...inputStyle, width: '100%', paddingLeft: 34 }} required />
            </div>
            <button type="submit" disabled={booting} className="ctos-btn" style={{ ...btnStyle, padding: '12px' }}>
              {booting ? 'CONNECTING...' : 'CONNECT TO GRID'}
            </button>
          </form>

          {bootStage.length > 0 && (
            <div className="mono" style={{ marginTop: 12, padding: 10, background: 'rgba(0,0,0,0.45)', border: '1px solid var(--border-subtle)', fontSize: 10, color: 'var(--teal)', lineHeight: 1.6 }}>
              {bootStage.map((b, i) => <div key={i}>{b}</div>)}
            </div>
          )}

          {error && <div className="mono" style={{ marginTop: 12, color: 'var(--red)', fontSize: 12 }}>{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="ctos-scanlines" style={{ maxWidth: 480, margin: '0 auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '100vh' }}>
      <header className="ctos-panel" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Shield size={18} color="var(--lime)" />
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, letterSpacing: 1.2, lineHeight: 1 }}>MAN HUNTER</div>
            <div className="mono" style={{ fontSize: 9, color: 'var(--cyan)', marginTop: 2 }}>{user.username.toUpperCase()}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            title={sfxOn ? 'Mute Alerts' : 'Enable Alerts'}
            onClick={() => {
              const next = !sfxOn;
              setSfxOn(next);
              setSoundEnabled(next);
              if (next) playSound('proximity');
            }}
            style={tabBtn(sfxOn)}
          >
            {sfxOn ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>
          <button onClick={() => setTab('play')} style={tabBtn(tab === 'play')}><Crosshair size={12} /> OPS</button>
          <button onClick={() => { setTab('leaderboard'); loadLeaderboard(); }} style={tabBtn(tab === 'leaderboard')}><Trophy size={12} /> RANKS</button>
          <button onClick={() => { setTab('history'); loadHistory(); }} style={tabBtn(tab === 'history')}><History size={12} /> LOGS</button>
          <button onClick={handleLogout} style={tabBtn(false)}><LogOut size={12} /></button>
        </div>
      </header>

      {error && <div className="mono" style={{ background: 'rgba(255,51,75,0.14)', borderLeft: '3px solid var(--red)', padding: 10, fontSize: 12, color: '#ff9aa6' }}>{error}</div>}
      {alertMsg && <div className="mono" style={{ background: 'rgba(255,51,75,0.2)', border: '1px solid var(--red)', padding: 10, fontWeight: 700, fontSize: 12 }}>{alertMsg}</div>}

      {tab === 'play' && !activeMatch && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="ctos-panel" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>OPERATIVE AVATAR</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{avatarStatus || 'Upload field photo'}</div>
            </div>
            <label className="ctos-btn" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 11px', background: 'var(--bg-elevated)', border: '1px solid var(--cyan)', color: 'var(--cyan)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
              <Upload size={13} /> UPLOAD
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    await uploadAvatar(file);
                    setAvatarStatus('Photo synced!');
                  } catch {
                    setAvatarStatus('Upload failed');
                  }
                }}
              />
            </label>
          </div>

          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, marginTop: 4 }}>
            AVAILABLE OPERATIONS ({matches.length})
          </div>

          {matches.map((m) => (
            <div key={m.id} className="ctos-panel" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{m.title}</div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--cyan)', marginTop: 2 }}>
                  {m.code} · {m.map_name} · {m.player_count}P
                </div>
              </div>
              <button onClick={() => handleJoinMatch(m)} className="ctos-btn" style={{ ...btnStyle, padding: '8px 14px', fontSize: 12 }}>
                DEPLOY
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'play' && activeMatch && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="ctos-panel" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{activeMatch.title}</div>
              <div className="mono" style={{ fontSize: 11, color: atMeeting ? 'var(--lime)' : 'var(--text-muted)' }}>
                {distanceM != null ? `${distanceM}m TO PIN` : 'ACQUIRING GPS...'}
                {gps ? ` · ±${Math.round(gps.accuracyM)}m` : ''}
                {atMeeting ? ' · READY' : ''}
              </div>
            </div>
            {tickData ? (
              <div style={{ textAlign: 'right' }}>
                <div className="mono" style={{ fontWeight: 700, color: 'var(--lime)', fontSize: 15 }}>
                  {Math.floor(tickData.remainingSec / 60)}:{String(tickData.remainingSec % 60).padStart(2, '0')}
                </div>
                <div className="mono" style={{ fontSize: 10, color: 'var(--red)' }}>SHRINK {tickData.currentShrinkStage}/4</div>
              </div>
            ) : (
              <span className="mono" style={{ fontSize: 10, color: 'var(--teal)' }}>STANDBY</span>
            )}
          </div>

          <LiveMap
            centerLat={activeMatch.center_lat}
            centerLng={activeMatch.center_lng}
            playerLat={gps?.lat ?? null}
            playerLng={gps?.lng ?? null}
            meetingLat={activeMatch.meeting_point_lat}
            meetingLng={activeMatch.meeting_point_lng}
            radiusM={activeMatch.radius_m ?? null}
            items={items}
            radarSurvivors={radarSurvivors}
          />

          {ghostUntil > Date.now() && (
            <div className="mono" style={{ background: 'rgba(192,132,252,0.16)', border: '1px solid #C084FC', color: '#E9D5FF', padding: '8px 12px', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
              👻 GHOST CLOAK ACTIVE — INVISIBLE TO HUNTER RADAR
            </div>
          )}

          {(() => {
            const elapsedHours = sessionStartMs ? Math.max((Date.now() - sessionStartMs) / 3600000, 1 / 3600) : 1 / 3600;
            const avgKmh = totalDistanceM / 1000 / elapsedHours;
            const steps = Math.round(totalDistanceM / 0.76);
            const areaSqM = Math.round(Math.PI * (activeMatch.radius_m ?? 500) ** 2);
            const title = getOperativeTitle(avgKmh, totalDistanceM);
            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                <div className="ctos-panel" style={{ padding: '8px 6px', textAlign: 'center' }}>
                  <div className="mono" style={{ fontSize: 8, color: 'var(--text-muted)' }}>AREA</div>
                  <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--cyan)' }}>{Math.round(areaSqM / 1000)}k m²</div>
                </div>
                <div className="ctos-panel" style={{ padding: '8px 6px', textAlign: 'center' }}>
                  <div className="mono" style={{ fontSize: 8, color: 'var(--text-muted)' }}>STEPS</div>
                  <div className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--lime)' }}>{steps}</div>
                </div>
                <div className="ctos-panel" style={{ padding: '8px 6px', textAlign: 'center' }}>
                  <div className="mono" style={{ fontSize: 8, color: 'var(--text-muted)' }}>AVG SPD</div>
                  <div className="mono" style={{ fontSize: 11, fontWeight: 700 }}>{avgKmh.toFixed(1)} km/h</div>
                </div>
                <div className="ctos-panel" style={{ padding: '8px 6px', textAlign: 'center', borderColor: title.color }}>
                  <div className="mono" style={{ fontSize: 8, color: 'var(--text-muted)' }}>TITLE</div>
                  <div className="mono" style={{ fontSize: 10, fontWeight: 700, color: title.color }}>{title.label}</div>
                </div>
              </div>
            );
          })()}

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', padding: '0 4px' }} className="mono">
            <span><strong style={{ color: '#36BFA1' }}>+</strong> HP</span>
            <span><strong style={{ color: '#D5FF39' }}>★</strong> DROP</span>
            <span><strong style={{ color: '#C084FC' }}>👻</strong> GHOST (5m)</span>
            <span><strong style={{ color: '#FF334B' }}>◎</strong> RADAR</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: voiceActive ? '1fr 1fr auto' : '1fr 1fr', gap: 8 }}>
            <button onClick={() => toggleVoice('team')} className="ctos-btn" style={{ ...btnStyle, background: voiceActive === 'team' ? 'var(--teal)' : 'var(--bg-elevated)', color: voiceActive === 'team' ? '#070a0d' : 'var(--text-main)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              {voiceActive === 'team' ? <Mic size={14} /> : <MicOff size={14} />}
              {voiceActive === 'team' ? 'TEAM LIVE' : 'TEAM VOICE'}
            </button>
            <button onClick={() => toggleVoice('proximity')} className="ctos-btn" style={{ ...btnStyle, background: voiceActive === 'proximity' ? 'var(--amber)' : 'var(--bg-elevated)', color: voiceActive === 'proximity' ? '#070a0d' : 'var(--text-main)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Radio size={14} />
              {voiceActive === 'proximity' ? 'RADIO LIVE' : 'HUNTER RADIO'}
            </button>
            {voiceActive && (
              <button
                title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
                onClick={async () => {
                  const next = !micMuted;
                  setMicMutedState(next);
                  await setMicMuted(next);
                }}
                className="ctos-btn"
                style={{ ...btnStyle, padding: '10px 12px', background: micMuted ? 'var(--red)' : 'var(--bg-elevated)', color: '#fff', border: '1px solid var(--border-subtle)' }}
              >
                {micMuted ? <MicOff size={14} /> : <Mic size={14} />}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'leaderboard' && (
        <div className="ctos-panel" style={{ padding: 14 }}>
          <h3 style={{ marginTop: 0, fontSize: 14, letterSpacing: 1 }}>GLOBAL LEADERBOARD</h3>
          {leaderboard.map((u, idx) => (
            <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
              <span><span className="mono" style={{ color: idx === 0 ? 'var(--lime)' : 'var(--text-muted)', marginRight: 6 }}>#{idx + 1}</span>{u.username}</span>
              <span className="mono" style={{ color: 'var(--teal)' }}>{u.total_score} PTS ({u.total_wins}W)</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'history' && (
        <div className="ctos-panel" style={{ padding: 14 }}>
          <h3 style={{ marginTop: 0, fontSize: 14, letterSpacing: 1 }}>MATCH LOGS</h3>
          {history.length === 0 ? (
            <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>No completed operations recorded yet.</div>
          ) : (
            history.map((h) => (
              <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                <span>{h.title} ({h.role ?? 'player'})</span>
                <span className="mono" style={{ color: 'var(--lime)' }}>{h.score} PTS {h.is_mvp ? '★ MVP' : ''}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '11px 12px',
  border: '1px solid var(--border-subtle)',
  background: 'rgba(7, 10, 13, 0.9)',
  color: 'var(--text-main)',
  fontFamily: 'JetBrains Mono, monospace',
  fontSize: 13
};

const btnStyle: React.CSSProperties = {
  padding: '10px 14px',
  border: 'none',
  background: 'var(--lime)',
  color: '#070a0d',
  fontWeight: 700,
  cursor: 'pointer'
};

const tabBtn = (active: boolean): React.CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 9px',
  border: active ? '1px solid var(--lime)' : '1px solid var(--border-subtle)',
  background: active ? 'rgba(213, 255, 57, 0.14)' : 'var(--bg-elevated)',
  color: active ? 'var(--lime)' : 'var(--text-muted)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  fontFamily: 'Chakra Petch, sans-serif'
});
