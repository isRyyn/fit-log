import {
  collection, doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch,
  query, where, orderBy, onSnapshot, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase.js';

const EMAIL_RE = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;

export const normalizeEmail = (email) => (email || '').trim().toLowerCase();
export const isValidEmail = (email) => EMAIL_RE.test(normalizeEmail(email));

// One friendship doc per pair of users. The ID is the two UIDs sorted, so a
// duplicate or crossed request can never exist. Must match pairId() in the rules.
export const pairId = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
export const otherUid = (friendship, myUid) => friendship.participants.find((p) => p !== myUid);

export function friendlyError(e) {
  const code = e?.code || '';
  if (code.includes('permission-denied')) {
    return "That action isn't allowed right now. The request may have changed, so please try again.";
  }
  if (code.includes('unavailable') || code.includes('network')) {
    return 'Network problem. Check your connection and try again.';
  }
  return e?.message || 'Something went wrong. Please try again.';
}

/**
 * Creates/updates the signed-in user's profile docs. Skips anonymous users.
 *  - users/{uid}          private profile (owner only)
 *  - publicProfiles/{uid} name + photo only (no email)
 *  - emailLookup/{email}  only for VERIFIED emails, so nobody can be found
 *                         under an address they don't own
 * Only writes when something changed, so normal app loads cost one read.
 */
export async function ensureUserProfile(user) {
  if (!user || user.isAnonymous) return;

  const emailLower = normalizeEmail(user.email);
  const indexable = !!emailLower && user.emailVerified === true;
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  const existing = snap.exists() ? snap.data() : null;

  const next = {
    displayName: user.displayName || (emailLower ? emailLower.split('@')[0] : 'Athlete'),
    email: emailLower,
    photoURL: user.photoURL || '',
    emailVerified: indexable,
  };

  const unchanged = existing
    && existing.displayName === next.displayName
    && existing.email === next.email
    && existing.photoURL === next.photoURL
    && existing.emailVerified === next.emailVerified;
  if (unchanged) return;

  const batch = writeBatch(db);
  const base = { ...next, uid: user.uid, updatedAt: serverTimestamp() };
  batch.set(userRef, existing ? base : { ...base, createdAt: serverTimestamp() }, { merge: true });
  batch.set(doc(db, 'publicProfiles', user.uid), {
    displayName: next.displayName,
    photoURL: next.photoURL,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  // Separate write so a problem here can never block profile creation.
  if (indexable) {
    try {
      await setDoc(doc(db, 'emailLookup', emailLower), { uid: user.uid, updatedAt: serverTimestamp() });
    } catch (e) {
      console.warn('Could not index email for friend search:', e);
    }
  }
}

export async function fetchPublicProfile(uid) {
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (snap.exists()) {
      const d = snap.data();
      return { uid, displayName: d.displayName || 'Fit Log user', photoURL: d.photoURL || '' };
    }
  } catch (e) {
    console.error(e);
  }
  return { uid, displayName: 'Fit Log user', photoURL: '' };
}

/** Exact-match lookup. Returns the minimal public profile, or null if nobody matches. */
export async function findUserByEmail(email) {
  const key = normalizeEmail(email);
  if (!isValidEmail(key)) {
    const err = new Error('Enter a valid email address.');
    err.code = 'invalid-email';
    throw err;
  }
  const snap = await getDoc(doc(db, 'emailLookup', key));
  if (!snap.exists()) return null;
  const profile = await fetchPublicProfile(snap.data().uid);
  return { ...profile, email: key };
}

export function sendFriendRequest(myUid, targetUid) {
  return setDoc(doc(db, 'friendships', pairId(myUid, targetUid)), {
    participants: [myUid, targetUid],
    requesterUid: myUid,
    receiverUid: targetUid,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function respondToRequest(friendshipId, status) {
  return updateDoc(doc(db, 'friendships', friendshipId), { status, updatedAt: serverTimestamp() });
}

// Cancel, dismiss and remove-friend are all just deleting the pair doc.
export function deleteFriendship(friendshipId) {
  return deleteDoc(doc(db, 'friendships', friendshipId));
}

export function subscribeToFriendships(uid, onData, onError) {
  const q = query(collection(db, 'friendships'), where('participants', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

// Read-only live feed of one user's workouts. Same query shape as WorkoutDB.getAll,
// so it uses the composite index you already have.
export function subscribeToFriendWorkouts(friendUid, onData, onError) {
  const q = query(
    collection(db, 'workouts'),
    where('userId', '==', friendUid),
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}
