import React, { useState, useEffect, useMemo } from 'react';
import { subscribeToFriendWorkouts, friendlyError } from '../db/friends.js';
import { computeStats } from '../hooks/useWorkoutStats.js';
import WorkoutLog from './WorkoutLog.jsx';
import Avatar from './Avatar.jsx';
import '../styles/Friends.css';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { PR_EXERCISES } from '../hooks/usePersonalRecords.js';

const PAGE = 14;

function formatDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

function daysSince(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today - new Date(y, m - 1, d)) / 86400000);
  if (diff <= 0) return 'today';
  if (diff === 1) return '1 day ago';
  return `${diff} days ago`;
}

const bySortOrder = (a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity);

export default function FriendProfile({ friend, friendsApi, onBack }) {
  const current = friendsApi.friends.find((f) => f.uid === friend.uid);
  // Only treat as revoked once the friendships list has actually loaded.
  const revoked = friendsApi.loaded && !current;
  const shown = current || friend;

  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [visible, setVisible] = useState(PAGE);
  const [prs, setPrs] = useState({});

    useEffect(() => {
    if (revoked) return undefined;
    const unsubscribe = onSnapshot(
        doc(db, 'personalRecords', `${friend.uid}_prs`),
        (snap) => setPrs(snap.exists() ? snap.data().records || {} : {}),
        (e) => console.error(e),
    );
    return unsubscribe;
    }, [friend.uid, revoked]);

    const hasPrs = PR_EXERCISES.some((ex) => prs[ex]);  

  useEffect(() => {
    if (revoked) return undefined;
    setLoading(true);
    setError('');
    const unsubscribe = subscribeToFriendWorkouts(
      friend.uid,
      (list) => { setWorkouts(list); setLoading(false); },
      (e) => { console.error(e); setError(friendlyError(e)); setLoading(false); },
    );
    return unsubscribe; // detach the listener on unmount / when access is revoked
  }, [friend.uid, revoked]);

  const stats = useMemo(() => computeStats(workouts), [workouts]);

  const days = useMemo(() => {
    const map = new Map(); // workouts arrive newest-first, so insertion order is newest-first
    for (const w of workouts) {
      if (!map.has(w.date)) map.set(w.date, []);
      map.get(w.date).push(w);
    }
    return [...map.entries()].map(([date, list]) => ({
      date,
      list: [...list].sort(bySortOrder),
      groups: [...new Set(list.map((w) => w.muscleGroup).filter((g) => g && g !== 'Other'))],
    }));
  }, [workouts]);

  const header = (
    <div className="fr__header">
      <button className="fr__back" onClick={onBack} title="Back">←</button>
      <Avatar name={shown.displayName} src={shown.photoURL} size={32} />
      <span className="fr__title">{shown.displayName}</span>
    </div>
  );

  if (revoked) {
    return (
      <div className="fr">
        {header}
        <div className="fr__body">
          <div className="fr__card fr__notice">
            You're no longer friends with {shown.displayName}, so their workouts are no longer available.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fr">
      {header}
      <div className="fr__body">
        {error && <div className="fr__error">{error}</div>}
        {loading && <p className="fr__empty">Loading workouts…</p>}

        {!loading && !error && workouts.length === 0 && (
          <p className="fr__empty">{shown.displayName} hasn't logged any workouts yet.</p>
        )}

        {hasPrs && (
        <>
            <p className="fr__section-label">Personal records</p>
            <div className="fr__card">
            {PR_EXERCISES.map((ex) => (
                <div key={ex} className="fp__pr-row">
                <span className="fp__pr-name">{ex}</span>
                {prs[ex] ? (
                    <span className="fp__pr-value">
                    <b>{prs[ex].weight}kg × {prs[ex].reps}</b>
                    <span className="fr__sub">{daysSince(prs[ex].date)}</span>
                    </span>
                ) : (
                    <span className="fr__sub">—</span>
                )}
                </div>
            ))}
                </div>
            </>
)}

        {!loading && workouts.length > 0 && (
          <>

            {stats.titleSummary.length > 0 && (
              <div className="fr__card">
                <p className="fr__group-label">Sessions this month</p>
                <div className="fp__pills">
                  {stats.titleSummary.map(([name, count]) => (
                    <span key={name} className="fp__pill">{name} <b>{count}</b></span>
                  ))}
                </div>
              </div>
            )}

            <p className="fr__section-label">Workout history</p>
            {days.slice(0, visible).map((day) => {
              const open = expanded === day.date;
              return (
                <div key={day.date} className="fr__card fp__day">
                  <button className="fp__day-head" onClick={() => setExpanded(open ? null : day.date)}>
                    <span className="fp__day-main">
                      <span className="fr__name">{formatDay(day.date)}</span>
                      <span className="fr__sub">
                        {day.list.length} {day.list.length === 1 ? 'exercise' : 'exercises'}
                        {day.groups.length > 0 && ` · ${day.groups.join(', ')}`}
                      </span>
                    </span>
                    <i className={`fa-solid ${open ? 'fa-chevron-up' : 'fa-chevron-down'}`} />
                  </button>
                  {open && <WorkoutLog workouts={day.list} readOnly loading={false} />}
                </div>
              );
            })}
            {visible < days.length && (
              <button className="fr__btn fr__btn--ghost fp__more" onClick={() => setVisible((v) => v + PAGE)}>
                Show older
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
