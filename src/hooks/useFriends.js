import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAuth } from './useAuth.jsx';
import {
  subscribeToFriendships, fetchPublicProfile, findUserByEmail,
  sendFriendRequest, respondToRequest, deleteFriendship, otherUid, friendlyError,
} from '../db/friends.js';

/**
 * One real-time listener on friendships drives requests and the friends list.
 * Call once (in App) and pass the result down.
 */
export function useFriends() {
  const { user, isAuthenticated } = useAuth();
  const uid = user?.uid;
  const enabled = isAuthenticated && !!uid && !user.isAnonymous;

  const [records, setRecords] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [profiles, setProfiles] = useState({});
  const requested = useRef(new Set());

  useEffect(() => {
    requested.current = new Set();
    setProfiles({});
    setRecords([]);
    setError('');
    if (!enabled) { setLoaded(false); return undefined; }

    setLoaded(false);
    const unsubscribe = subscribeToFriendships(
      uid,
      (list) => { setRecords(list); setLoaded(true); setError(''); },
      (e) => { console.error(e); setError(friendlyError(e)); setLoaded(true); },
    );
    return unsubscribe;
  }, [enabled, uid]);

  // Load names/photos for anyone we don't have yet (cached for the session).
  useEffect(() => {
    if (!enabled) return;
    const missing = records
      .map((r) => otherUid(r, uid))
      .filter((id) => id && !requested.current.has(id));
    if (!missing.length) return;
    missing.forEach((id) => requested.current.add(id));
    Promise.all(missing.map(fetchPublicProfile)).then((list) => {
      setProfiles((prev) => {
        const next = { ...prev };
        list.forEach((p) => { next[p.uid] = p; });
        return next;
      });
    });
  }, [records, uid, enabled]);

  const decorate = useCallback((r) => {
    const other = otherUid(r, uid);
    const p = profiles[other];
    return {
      id: r.id,
      uid: other,
      displayName: p?.displayName || 'Loading…',
      photoURL: p?.photoURL || '',
      status: r.status,
      requesterUid: r.requesterUid,
    };
  }, [profiles, uid]);

  const { incoming, outgoing, declined, friends } = useMemo(() => ({
    incoming: records.filter((r) => r.status === 'pending' && r.receiverUid === uid).map(decorate),
    outgoing: records.filter((r) => r.status === 'pending' && r.requesterUid === uid).map(decorate),
    declined: records.filter((r) => r.status === 'rejected' && r.requesterUid === uid).map(decorate),
    friends: records
      .filter((r) => r.status === 'accepted')
      .map(decorate)
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
  }), [records, uid, decorate]);

  /** self | friend | incoming | outgoing | declined | declinedByMe | null */
  const relationFor = useCallback((targetUid) => {
    if (targetUid === uid) return 'self';
    const r = records.find((x) => x.participants.includes(targetUid));
    if (!r) return null;
    if (r.status === 'accepted') return 'friend';
    if (r.status === 'pending') return r.requesterUid === uid ? 'outgoing' : 'incoming';
    return r.requesterUid === uid ? 'declined' : 'declinedByMe';
  }, [records, uid]);

  const search = useCallback((email) => findUserByEmail(email), []);

  const sendRequest = useCallback((targetUid) => {
    if (targetUid === uid) return Promise.reject(new Error("You can't add yourself."));
    if (relationFor(targetUid)) return Promise.reject(new Error('There is already a request or friendship with this user.'));
    return sendFriendRequest(uid, targetUid);
  }, [uid, relationFor]);

  const accept = useCallback((id) => respondToRequest(id, 'accepted'), []);
  const reject = useCallback((id) => respondToRequest(id, 'rejected'), []);
  const remove = useCallback((id) => deleteFriendship(id), []); // cancel / dismiss / unfriend

  return {
    enabled, loaded, error,
    incoming, outgoing, declined, friends,
    relationFor, search, sendRequest, accept, reject, remove,
  };
}
