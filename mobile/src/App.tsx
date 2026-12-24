import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Crosshair, History, Lock, LogOut, Mic, MicOff, Radio, Shield, Trophy, Upload, Volume2, VolumeX, Wifi } from 'lucide-react';
import { apiFetch, getToken, setToken, uploadAvatar } from './api';
import { startGpsWatch, stopGpsWatch } from './services/gps';
import { joinVoiceChannel, leaveVoiceChannel, setMicMuted } from './services/voice';
import { announceVoice, playSound, setSoundEnabled, setStaticLevel } from './services/sound';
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
  const [gpsError, setGpsError] = useState<string>('');
  const [atMeeting, setAtMeeting] = useState<boolean | null>(null);
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const [items] = useState<MapRewardItem[]>([]);
  const [radarSurvivors, setRadarSurvivors] = useState<RadarBlip[]>([]);
  const [ghostUntil, setGhostUntil] = useState<number>(0);
  const [fakePinUntil, setFakePinUntil] = useState<number>(0);
  const [myRole, setMyRole] = useState<'hunter' | 'survivor' | null>(null);
  const [myHp, setMyHp] = useState<number>(100);
  const [myMaxHp, setMyMaxHp] = useState<number>(100);
  const [isHunterLocked, setIsHunterLocked] = useState<boolean>(false);
  const [hunterReveal, setHunterReveal] = useState<{ username: string; profileImageUrl?: string | null } | null>(null);
  const [outOfZone, setOutOfZone] = useState<{ outsideSec: number; damaging: boolean } | null>(null);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(() => localStorage.getItem('mh_consent_v1') === '1');
  const [consentGps, setConsentGps] = useState(false);
  const [consentMic, setConsentMic] = useState(false);
  const [consentSteps, setConsentSteps] = useState(false);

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
      const role: 'hunter' | 'survivor' = data.hunter?.userId === user.id ? 'hunter' : 'survivor';
      setMyRole(role);
      setIsHunterLocked(true);
      setHunterReveal({ username: data.hunter.username, profileImageUrl: data.hunter.profileImageUrl });
      announceVoice(
        role === 'hunter'
          ? `You are the Hunter. Systems locked for two minutes.`
          : `Match started. ${data.hunter.username} is the Hunter. You have two minutes to run.`
      );
      setAlertMsg(`MATCH LIVE // HUNTER: ${data.hunter.username.toUpperCase()}`);
      setTimeout(() => setHunterReveal(null), 6500);
    });
    s.on('match:hunter_released', () => {
      playSound('zoneShrink');
      setIsHunterLocked(false);
      announceVoice('Warning. The Hunter has been released. Rewards are now active.');
      setAlertMsg('HUNTER RELEASED // REWARDS NOW ACTIVE ON MAP');
    });
    s.on('match:time_milestone', (data: { remainingMin: number }) => {
      announceVoice(`${data.remainingMin} minutes remaining.`);
      setAlertMsg(`TIME CHECK // ${data.remainingMin} MINUTES REMAINING`);
    });
    s.on('player:infected', (data: { userId: string; username: string }) => {
      playSound('proximity');
      if (data.userId === user.id) {
        setMyRole('hunter');
        announceVoice('You have been eliminated. You are now a Hunter.');
      } else {
        announceVoice(`${data.username} has been eliminated and turned into a Hunter.`);
      }
      setAlertMsg(`INFECTED // ${data.username.toUpperCase()} IS NOW A HUNTER`);
    });
    s.on('alert:out_of_zone', (data: { outsideSec: number; damaging: boolean; hp: number; maxHp: number }) => {
      setOutOfZone({ outsideSec: data.outsideSec, damaging: data.damaging });
      setMyHp(data.hp);
      setMyMaxHp(data.maxHp);
      if (data.outsideSec === 1) {
        announceVoice('Warning. You have left the playable zone. Return within one minute.');
      }
    });
    s.on('zone:shrunk', (data) => {
      playSound('zoneShrink');
      announceVoice(`Zone shrink stage ${data.stage} initiated.`);
      setAlertMsg(`ZONE SHRINK ${data.stage}/${data.totalStages} // MOVE INSIDE SAFE ZONE`);
    });
    s.on('match:tick', (data) => {
      setTickData(data);
      setIsHunterLocked(!!data.isHunterLocked);
      const me = (data.players ?? []).find((p: any) => p.userId === user.id);
      if (me) {
        setMyRole(me.role);
        setMyHp(me.hp);
        setMyMaxHp(me.maxHp);
      }
    });
    s.on('alert:hunter_proximity', (data: { distanceM: number; staticIntensity?: number; radioIntercepted?: boolean }) => {
      playSound('proximity');
      setStaticLevel(data.staticIntensity ?? Math.max(0, (100 - data.distanceM) / 90));
      setAlertMsg(
        data.radioIntercepted
          ? `RADIO INTERCEPTED // HUNTER WITHIN ${data.distanceM}m!`
          : `STATIC INTERFERENCE // HUNTER WITHIN ${data.distanceM}m`
      );
    });
    s.on('alert:gps_lost', () => {
      playSound('gpsLost');
      announceVoice('GPS signal lost. Reconnect immediately.');
      setAlertMsg('SIGNAL LOST // RESTORE GPS IMMEDIATELY');
    });
    s.on('match:ended', (data) => {
      playSound('matchEnd');
      setStaticLevel(0);
      announceVoice(`Game over. ${data.winnerTeam} team wins.`);
      setAlertMsg(`OP COMPLETE // WINNER: ${data.winnerTeam.toUpperCase()}`);
    });
    s.on('hunter:radar_ping', (data: { survivors: RadarBlip[] }) => {
      setRadarSurvivors(data.survivors ?? []);
    });
    s.on('player:ghost_activated', (data: { ghostUntil: number }) => {
      setGhostUntil(data.ghostUntil);
      playSound('click');
      announceVoice('Ghost cloak active. You are invisible to Hunter radar for five minutes.');
      setAlertMsg('👻 GHOST ACTIVE // INVISIBLE TO HUNTER RADAR FOR 5:00');
    });
    s.on('player:fake_pin_activated', (data: { fakePinUntil: number }) => {
      setFakePinUntil(data.fakePinUntil);
      playSound('click');
      announceVoice('Fake pin deployed. Decoy active for thirty seconds.');
      setAlertMsg('⌖ FAKE PIN ACTIVE // DECOY BROADCASTING FOR 30s');
    });
    socketRef.current = s;

    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [token, user]);

  // Auto-connect GPS as soon as the player is signed in and consent is accepted
  useEffect(() => {
    if (!token || !user || !consentAccepted) return;
    let cancelled = false;
    setGpsError('');

    startGpsWatch(
      (fix) => {
        if (cancelled) return;
        setGps(fix);
        setGpsError('');
        if (lastGpsRef.current) {
          const delta = haversineM(lastGpsRef.current.lat, lastGpsRef.current.lng, fix.lat, fix.lng);
          if (delta >= 2 && delta <= 80) {
            setTotalDistanceM((prev) => prev + delta);
          }
        }
        lastGpsRef.current = { lat: fix.lat, lng: fix.lng };
        if (activeMatch) {
          socketRef.current?.emit('gps:update', { matchId: activeMatch.id, ...fix });
          apiFetch<{ atMeetingPoint: boolean; distanceToMeetingM: number }>(`/matches/${activeMatch.id}/gps`, {
            method: 'POST',
            body: JSON.stringify(fix)
          })
            .then((r) => {
              if (!cancelled) {
                setAtMeeting(r.atMeetingPoint);
                setDistanceM(r.distanceToMeetingM);
              }
            })
            .catch(() => {});
        }
      },
      (msg) => {
        if (!cancelled) setGpsError(msg);
      }
    ).then((id) => {
      if (cancelled) stopGpsWatch(id);
      else watchIdRef.current = id;
    });

    return () => {
      cancelled = true;
      stopGpsWatch(watchIdRef.current);
      watchIdRef.current = '';
    };
  }, [token, user, consentAccepted, activeMatch?.id]);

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

  // Privacy Policy & Device Access Consent Gate
  if (!consentAccepted) {
    const canContinue = consentGps && consentMic && consentSteps;
    return (
      <div className="ctos-scanlines" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18 }}>
        <div className="ctos-panel" style={{ width: '100%', maxWidth: 420, padding: 24, borderColor: 'rgba(0,229,255,0.4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Shield size={24} color="var(--lime)" />
            <div>
              <h2 style={{ margin: 0, fontSize: 18, letterSpacing: 1.5 }}>PRIVACY & CONSENT</h2>
              <div className="mono" style={{ fontSize: 9, color: 'var(--cyan)' }}>DEVICE ACCESS AUTHORIZATION</div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            MAN HUNTER is a real-world outdoor GPS survival game. Before deploying, please review and consent to device data used during active matches:
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '14px 0', fontSize: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input type="checkbox" checked={consentGps} onChange={(e) => setConsentGps(e.target.checked)} />
              <span><strong>GPS Location:</strong> Live coordinates for arena boundaries, meeting point checks, and Hunter radar.</span>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input type="checkbox" checked={consentMic} onChange={(e) => setConsentMic(e.target.checked)} />
              <span><strong>Microphone Access:</strong> Team voice communication and 50m Hunter proximity radio.</span>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input type="checkbox" checked={consentSteps} onChange={(e) => setConsentSteps(e.target.checked)} />
              <span><strong>Steps & Telemetry:</strong> Distance, step count, average speed, and operative titles stored in your profile.</span>
            </label>
          </div>
          <button
            disabled={!canContinue}
            onClick={() => {
              localStorage.setItem('mh_consent_v1', '1');
              setConsentAccepted(true);
              announceVoice('Consent accepted. Welcome to Man Hunter.');
            }}
            className="ctos-btn"
            style={{ ...btnStyle, width: '100%', padding: 12, opacity: canContinue ? 1 : 0.45 }}
          >
            ACCEPT & ENTER TERMINAL
          </button>
        </div>
      </div>
    );
  }

  const isHunterTheme = myRole === 'hunter';
  const hpRedOpacity = Math.max(0, Math.min(0.65, (1 - myHp / Math.max(1, myMaxHp)) * 0.7));

  return (
    <div
      className="ctos-scanlines"
      style={{
        maxWidth: 480,
        margin: '0 auto',
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        minHeight: '100vh',
        background: isHunterTheme ? 'radial-gradient(circle at top, #2a0309 0%, #090002 65%)' : undefined,
        position: 'relative'
      }}
    >
      {/* Progressive Red Vignette based on HP reduction */}
      {hpRedOpacity > 0.05 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 90,
            boxShadow: `inset 0 0 120px rgba(255, 30, 60, ${hpRedOpacity})`
          }}
        />
      )}

      {/* Geometric Hunter Reveal Popup */}
      {hunterReveal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(10,0,3,0.9)', zIndex: 200, display: 'grid', placeItems: 'center', padding: 20 }}>
          <div
            style={{
              width: '100%',
              maxWidth: 360,
              padding: 28,
              background: 'linear-gradient(145deg, #1f0308, #0b0103)',
              border: '2px solid #FF1E3C',
              clipPath: 'polygon(18px 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%, 0 18px)',
              textAlign: 'center',
              boxShadow: '0 0 40px rgba(255,30,60,0.45)'
            }}
          >
            <div className="mono" style={{ fontSize: 11, color: '#FF1E3C', letterSpacing: 2 }}>
              {isHunterTheme ? 'ULTRON PROTOCOL ENGAGED' : 'HUNTER IDENTIFIED'}
            </div>
            <h2 style={{ margin: '10px 0 6px', fontSize: 28, letterSpacing: 2, color: '#fff' }}>
              {hunterReveal.username.toUpperCase()}
            </h2>
            <p className="mono" style={{ fontSize: 12, color: '#fca5a5' }}>
              {isHunterTheme ? 'SCREEN LOCKED FOR 2:00 — TARGETS SCATTERING' : 'RUN FOR YOUR LIFE — 2:00 HEAD START'}
            </p>
          </div>
        </div>
      )}

      {/* Ultron Hunter Locked Overlay (First 2 Minutes) */}
      {isHunterTheme && isHunterLocked && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(20,0,4,0.88)', zIndex: 150, display: 'grid', placeItems: 'center', padding: 20 }}>
          <div style={{ border: '2px solid #FF1E3C', padding: 28, textAlign: 'center', background: '#0e0104', maxWidth: 340 }}>
            <Lock size={34} color="#FF1E3C" />
            <h2 style={{ color: '#FF1E3C', letterSpacing: 2, margin: '10px 0 6px' }}>HUNTER LOCKED</h2>
            <div className="mono" style={{ fontSize: 12, color: '#fca5a5' }}>
              HOLD POSITION AT MEETING POINT. RADAR & RELEASE UNLOCK AFTER 2:00.
            </div>
          </div>
        </div>
      )}

      {/* Out-of-Bounds Warning Banner */}
      {outOfZone && (
        <div className="mono" style={{ background: 'rgba(255,30,60,0.28)', border: '1px solid #FF1E3C', padding: 10, fontSize: 12, fontWeight: 700, color: '#fff', textAlign: 'center' }}>
          {outOfZone.damaging
            ? `OUT OF BOUNDS — TAKING DAMAGE! HP: ${myHp}/${myMaxHp}`
            : `WARNING: OUTSIDE ARENA (${outOfZone.outsideSec}s / 60s) — RETURN IMMEDIATELY`}
        </div>
      )}
      <header className="ctos-panel" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Shield size={18} color={isHunterTheme ? '#FF1E3C' : 'var(--lime)'} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, letterSpacing: 1.2, lineHeight: 1 }}>MAN HUNTER</div>
            <div className="mono" style={{ fontSize: 9, color: gps ? 'var(--teal)' : gpsError ? 'var(--red)' : 'var(--amber)', marginTop: 2 }}>
              {gps ? `GPS ±${Math.round(gps.accuracyM)}m` : gpsError ? 'GPS BLOCKED' : 'GPS CONNECTING...'}
            </div>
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

      {gpsError && (
        <div className="mono" style={{ background: 'rgba(255,176,32,0.14)', borderLeft: '3px solid var(--amber)', padding: '8px 10px', fontSize: 11, color: '#fde68a' }}>
          GPS ERROR: {gpsError} — Allow location permission in your browser/device settings.
        </div>
      )}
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
            items={isHunterLocked ? [] : items}
            radarSurvivors={isHunterTheme && !isHunterLocked ? radarSurvivors : []}
          />

          {!tickData && (
            <button
              onClick={() => {
                setIsReady(true);
                announceVoice('Ready confirmed. Waiting for all operatives.');
                playSound('click');
              }}
              className="ctos-btn"
              style={{
                ...btnStyle,
                background: isReady ? 'var(--teal)' : 'var(--lime)',
                color: '#070a0d'
              }}
            >
              {isReady ? '✓ READY — STANDING BY' : 'PRESS READY AT MEETING POINT'}
            </button>
          )}

          {fakePinUntil > Date.now() && (
            <div className="mono" style={{ background: 'rgba(244,114,182,0.16)', border: '1px solid #F472B6', color: '#FBCFE8', padding: '8px 12px', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
              ⌖ FAKE PIN ACTIVE — DECOY LOCATION BROADCASTING (30s)
            </div>
          )}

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

          <div style={{ display: 'grid', gridTemplateColumns: isHunterTheme ? (voiceActive ? '1fr 1fr auto' : '1fr 1fr') : (voiceActive ? '1fr auto' : '1fr'), gap: 8 }}>
            <button onClick={() => toggleVoice('team')} className="ctos-btn" style={{ ...btnStyle, background: voiceActive === 'team' ? 'var(--teal)' : 'var(--bg-elevated)', color: voiceActive === 'team' ? '#070a0d' : 'var(--text-main)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              {voiceActive === 'team' ? <Mic size={14} /> : <MicOff size={14} />}
              {voiceActive === 'team' ? 'TEAM LIVE' : 'TEAM VOICE'}
            </button>
            {isHunterTheme && (
              <button onClick={() => toggleVoice('proximity')} className="ctos-btn" style={{ ...btnStyle, background: voiceActive === 'proximity' ? 'var(--amber)' : 'var(--bg-elevated)', color: voiceActive === 'proximity' ? '#070a0d' : 'var(--text-main)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Radio size={14} />
                {voiceActive === 'proximity' ? 'RADIO LIVE' : 'HUNTER RADIO'}
              </button>
            )}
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
