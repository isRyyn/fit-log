import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from './hooks/useAuth.jsx';
import { useWorkouts } from './hooks/useWorkouts.js';
import DatePicker from './components/DatePicker.jsx';
import StatsBar from './components/StatsBar.jsx';
import WorkoutForm from './components/WorkoutForm.jsx';
import WorkoutLog from './components/WorkoutLog.jsx';
import LoginPage from './components/LoginPage.jsx';
import WorkoutStats from './components/WorkoutStats.jsx';
import WeightTracker from './components/WeightTracker.jsx';
import SleepTracker from './components/SleepTracker.jsx';
import DayTitle from './components/DayTitle.jsx';
import PRToast from './components/PRToast.jsx';
import { usePersonalRecords, PR_EXERCISES } from './hooks/usePersonalRecords.js';
import ExerciseHistory from './components/ExerciseHistory.jsx';
import WorkoutSearch from './components/WorkoutSearch.jsx';
import FriendsPage from './components/FriendsPage.jsx';
import FriendProfile from './components/FriendProfile.jsx';
import { useFriends } from './hooks/useFriends.js';
import './styles/App.css';
import './styles/common.css';
import { quantum } from 'ldrs';

quantum.register();

const TAB = { LOG: 'log', ADD: 'add', PROFILE: 'profile', HISTORY: 'history', SEARCH: 'search', FRIENDS: 'friends', FRIEND_PROFILE: 'friend-profile' };

export default function App() {
  const { user, logout, isAuthenticated, loading: authLoading } = useAuth();
  const { date, setDate, workouts, stats, loading, error, addWorkout, removeWorkout, updateWorkout, reorderWorkouts } = useWorkouts();
  const [tab, setTab] = useState(TAB.LOG);
  const [historyExercise, setHistoryExercise] = useState(null);
  const [pendingPR, setPendingPR] = useState(null);
  const [weightOpen, setWeightOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const { records, saveRecord } = usePersonalRecords();
  const friendsApi = useFriends();
  const [activeFriend, setActiveFriend] = useState(null);
  const [editingWorkout, setEditingWorkout] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const [confirmLogout, setConfirmLogout] = useState(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (authLoading) {
    return (
      <div className="app">
        <header className="app__header">
          <img src="/header-logo.png" alt="Fit Log" className="app__header-logo" />
        </header>
        <div className="app__content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <l-quantum
            size="40"
            stroke="4"
            bg-opacity="0"
            speed="2"
            color="#b8f53c"
          />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const handleLogout = async () => {
    if (user?.isAnonymous) return setConfirmLogout(true);
    await logout();
  };

  const handleConfirmLogout = async () => {
    setConfirmLogout(false);
    await logout();
  }

  return (
    <div className="app">

      {/* Header */}
      <header className="app__header">
        <img src="/header-logo.png" alt="Fit Log" className="app__header-logo" />
        <button onClick={() => setTab(TAB.SEARCH)} className="app__header-search-btn" title="Search">
          <i className="fa-solid fa-magnifying-glass" />
        </button>
        <button onClick={() => setTab(TAB.FRIENDS)} className="app__header-search-btn friends-header-btn" title="Friends">
            <i className="fa-solid fa-user-group" />
            {friendsApi.incoming.length > 0 && <span className="friends-badge">{friendsApi.incoming.length}</span>}
        </button>
        <div className="app__header-menu-wrapper" ref={menuRef}>
          <button onClick={() => setShowMenu(!showMenu)} className="app__header-menu-btn" title="Menu">
            ⋯
          </button>
          {showMenu && (
            <div className="app__header-menu">
              <button onClick={() => {
                handleLogout();
                setShowMenu(false);
              }} className="app__header-menu-item">
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Scrollable content */}
      <div className="app__content">

        {tab === TAB.LOG && (
          <>
            <DatePicker date={date} onChange={setDate} />
            <StatsBar stats={stats} workouts={workouts}/>
            {error && (
              <div className="app__error-banner">
                ⚠ {error}
              </div>
            )}
            <DayTitle workouts={workouts} />
            <div className="app__section-header">
              <span className="app__section-title">Today's log</span>
            </div>
            <WorkoutLog workouts={workouts} onDelete={removeWorkout} onEdit={(w) => { setEditingWorkout(w); setTab(TAB.ADD); }} onReorder={reorderWorkouts} loading={loading} />
          </>
        )}

        {tab === TAB.ADD && (
          <WorkoutForm date={date} onAdd={async (body) => {
            await addWorkout(body);
            setTab(TAB.LOG);
                  // PR detection — only for tracked exercises
            if (PR_EXERCISES.includes(body.exercise) && Array.isArray(body.sets)) {
              const best = body.sets.reduce((top, s) => {
                const w = parseFloat(s.weight) || 0;
                const r = parseInt(s.reps) || 0;
                if (!top) return { weight: w, reps: r };
                if (w > top.weight) return { weight: w, reps: r };
                if (w === top.weight && r > top.reps) return { weight: w, reps: r };
                return top;
              }, null);
              if (best && best.weight > 0) {
                const current = records[body.exercise];
                const isNewPR = !current
                  || best.weight > current.weight
                  || (best.weight === current.weight && best.reps > current.reps);
                if (isNewPR) {
                  setPendingPR({ exercise: body.exercise, weight: best.weight, reps: best.reps });
                }
              }
            }
          }} editingWorkout={editingWorkout} onUpdate={async (id, body) => { await updateWorkout(id, body); setEditingWorkout(null); setTab(TAB.LOG); }} onViewHistory={(ex) => { setHistoryExercise(ex); setTab(TAB.HISTORY); }} />
        )}

        {tab === TAB.PROFILE && (
          <div style={{ padding:'8px 0' }}>
            <div style={{ padding:'16px 16px 0' }}>
              <p style={{ fontSize:11, letterSpacing:'0.1em', textTransform:'uppercase', color:'var(--c-muted)', fontWeight:600, marginBottom:10 }}>Account</p>
              <div style={{ background:'var(--c-surface)', border:'1px solid var(--c-border)', borderRadius:'var(--radius-lg)', padding:'14px 16px', marginBottom:16 }}>
                <p style={{ fontSize:14, color:'var(--c-text)', fontWeight:500, marginBottom:4 }}>Signed in as</p>
                <p style={{ fontSize:13, color:'var(--c-muted)' }}>{user?.displayName ?? 'Anonymous'}</p>
              </div>
              <p style={{ fontSize:11, letterSpacing:'0.1em', textTransform:'uppercase', color:'var(--c-muted)', fontWeight:600, marginBottom:10 }}>Storage</p>
              <div style={{ background:'var(--c-surface)', border:'1px solid var(--c-border)', borderRadius:'var(--radius-lg)', padding:'14px 16px' }}>
                <p style={{ fontSize:14, color:'var(--c-text)', fontWeight:500, marginBottom:4 }}>Firestore — Cloud</p>
                <p style={{ fontSize:13, color:'var(--c-muted)' }}>
                  {user?.isAnonymous ?
                    'Guest data will be lost if you sign out. Please sign in to save your data.' :
                    'All workouts are synced to the cloud in real-time. Access them from any device.'}
                </p>
              </div>
              {/* Body Weight — collapsible */}
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', margin:'20px 0 10px' }}>
                <p style={{ fontSize:14, letterSpacing:'0.1em', textTransform:'uppercase', color:'var(--c-muted)', fontWeight:600, margin:0 }}>Body Weight</p>
                <button onClick={() => setWeightOpen(o => !o)} style={{ background:'none', border:'none', cursor:'pointer', color:'var(--c-accent)', fontSize:18, padding:0, display:'flex', alignItems:'center' }}>
                  <i className={`fa-solid ${weightOpen ? 'fa-circle-chevron-up' : 'fa-circle-chevron-down'}`} />
                </button>
              </div>
              <div className={`pr-collapse ${weightOpen ? 'pr-collapse--open' : ''}`}>
                <WeightTracker />
              </div>
              {/* Sleep — collapsible */}
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', margin:'20px 0 10px' }}>
                <p style={{ fontSize:14, letterSpacing:'0.1em', textTransform:'uppercase', color:'var(--c-muted)', fontWeight:600, margin:0 }}>Sleep</p>
                <button onClick={() => setSleepOpen(o => !o)} style={{ background:'none', border:'none', cursor:'pointer', color:'var(--c-accent)', fontSize:18, padding:0, display:'flex', alignItems:'center' }}>
                  <i className={`fa-solid ${sleepOpen ? 'fa-circle-chevron-up' : 'fa-circle-chevron-down'}`} />
                </button>
              </div>
              <div className={`pr-collapse ${sleepOpen ? 'pr-collapse--open' : ''}`}>
                <SleepTracker />
              </div>
              <WorkoutStats />
            </div>
          </div>
        )}
      </div>

      {tab === TAB.SEARCH && (
        <WorkoutSearch onBack={() => setTab(TAB.LOG)} onNavigate={(date) => { setDate(date); setTab(TAB.LOG); }} />
      )}

      {tab === TAB.FRIENDS && (
        <FriendsPage
            friendsApi={friendsApi}
            onBack={() => setTab(TAB.LOG)}
            onOpenProfile={(f) => { setActiveFriend(f); setTab(TAB.FRIEND_PROFILE); }}
        />
      )}

      {tab === TAB.FRIEND_PROFILE && activeFriend && (
        <FriendProfile friend={activeFriend} friendsApi={friendsApi} onBack={() => setTab(TAB.FRIENDS)} />
      )}


      {tab === TAB.HISTORY && (
        <ExerciseHistory exerciseName={historyExercise} onBack={() => { setTab(TAB.ADD); }} />
      )}

      {pendingPR && (
        <PRToast
          pr={pendingPR}
          onSave={async () => {
            const today = new Date().toISOString().split('T')[0];
            await saveRecord(pendingPR.exercise, pendingPR.weight, pendingPR.reps, today);
            setPendingPR(null);
          }}
          onDismiss={() => setPendingPR(null)}
        />
      )}

      {/* Bottom tab bar */}
      <nav className="app__nav">
        {[
          { key: TAB.LOG,  label: 'Log',  icon: '○' },
          { key: TAB.ADD,  label: 'Add',  icon: '+' },
          { key: TAB.PROFILE, label: 'Profile', icon: '@' },
        ].map(({ key, label, icon }) => (
          <button key={key} onClick={() => setTab(key)} className={`app__nav-btn ${tab === key ? 'app__nav-btn--active' : ''}`}>
            <span className={`app__nav-icon ${key === TAB.ADD ? 'app__nav-icon--add' : ''}`}>{icon}</span>
            <span className="app__nav-label">{label}</span>
          </button>
        ))}
      </nav>

      {confirmLogout && (
        <div className="modal-overlay" onClick={() => setConfirmLogout(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Confirm logout?</h3>
            <p className="modal-message">You'll lose your data if you sign out.</p>
            <div className="modal-actions">
              <button className="modal-btn modal-btn--cancel" onClick={() => setConfirmLogout(false)}>Cancel</button>
              <button className="modal-btn modal-btn--confirm" onClick={handleConfirmLogout}>Logout</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}