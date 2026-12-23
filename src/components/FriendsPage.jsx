import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';
import { friendlyError, pairId } from '../db/friends.js';
import Avatar from './Avatar.jsx';
import '../styles/Friends.css';
import '../styles/common.css';

function PersonRow({ person, subtitle, onClick, children }) {
  return (
    <div className="fr__row">
      <button type="button" className="fr__row-main" onClick={onClick} disabled={!onClick}>
        <Avatar name={person.displayName} src={person.photoURL} />
        <span className="fr__row-text">
          <span className="fr__name">{person.displayName}</span>
          {subtitle && <span className="fr__sub">{subtitle}</span>}
        </span>
      </button>
      {children && <div className="fr__row-actions">{children}</div>}
    </div>
  );
}

export default function FriendsPage({ friendsApi, onBack, onOpenProfile }) {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [result, setResult] = useState(null);
  const [searchError, setSearchError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null);

  const run = async (key, fn) => {
    setBusy(key);
    setActionError('');
    try { await fn(); } catch (e) { setActionError(friendlyError(e)); } finally { setBusy(null); }
  };

  const handleSearch = async () => {
    setSearchError(''); setNotice(''); setResult(null); setSearched(false);
    setSearching(true);
    try {
      const profile = await friendsApi.search(email);
      setResult(profile);
      setSearched(true);
    } catch (e) {
      setSearchError(e.code === 'invalid-email' ? e.message : friendlyError(e));
    } finally {
      setSearching(false);
    }
  };

  const Header = (
    <div className="fr__header">
      <button className="fr__back" onClick={onBack} title="Back">←</button>
      <span className="fr__title">Friends</span>
    </div>
  );

  if (user?.isAnonymous) {
    return (
      <div className="fr">
        {Header}
        <div className="fr__body">
          <div className="fr__card fr__notice">
            Friends needs an account. Guests can't be found or add friends because there's no email to match.
            Sign out and sign in with Google to use this feature.
          </div>
        </div>
      </div>
    );
  }

  const relation = result ? friendsApi.relationFor(result.uid) : null;

  const resultAction = () => {
    switch (relation) {
      case 'self': return <span className="fr__tag">That's you</span>;
      case 'friend': return <span className="fr__tag fr__tag--ok">Already friends</span>;
      case 'outgoing': return <span className="fr__tag">Request pending</span>;
      case 'declined': return <span className="fr__tag">Request declined</span>;
      case 'incoming':
      case 'declinedByMe':
        return (
          <button
            className="fr__btn fr__btn--primary"
            disabled={busy === 'result'}
            onClick={() => run('result', () => friendsApi.accept(pairId(user.uid, result.uid)))}
          >
            {relation === 'incoming' ? 'Accept request' : 'Accept instead'}
          </button>
        );
      default:
        return (
          <button
            className="fr__btn fr__btn--primary"
            disabled={busy === 'add'}
            onClick={() => run('add', async () => {
              await friendsApi.sendRequest(result.uid);
              setNotice(`Friend request sent to ${result.displayName}.`);
              setResult(null); setSearched(false); setEmail('');
            })}
          >
            Add Friend
          </button>
        );
    }
  };

  return (
    <div className="fr">
      {Header}
      <div className="fr__body">

        {friendsApi.error && <div className="fr__error">{friendsApi.error}</div>}
        {actionError && <div className="fr__error">{actionError}</div>}
        {notice && <div className="fr__success">{notice}</div>}

        {/* A. Find friends */}
        <p className="fr__section-label">Find friends</p>
        <div className="fr__card">
          <div className="fr__search">
            <input
              className="fr__input"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Friend's Gmail address"
            />
            <button className="fr__btn fr__btn--primary" onClick={handleSearch} disabled={searching || !email.trim()}>
              {searching ? '…' : 'Search'}
            </button>
          </div>
          <p className="fr__hint">Your friend must have signed in to Fit Log with Google.</p>
          {searchError && <p className="fr__inline-error">{searchError}</p>}
          {searched && !result && (
            <p className="fr__inline-error">No registered user found with that email.</p>
          )}
          {result && (
            <div className="fr__result">
              <PersonRow person={result} subtitle={result.email}>
                {resultAction()}
              </PersonRow>
            </div>
          )}
        </div>

        {/* B. Requests */}
        <p className="fr__section-label">Friend requests</p>
        {!friendsApi.loaded ? (
          <p className="fr__empty">Loading…</p>
        ) : (
          <>
            {friendsApi.incoming.length === 0 && friendsApi.outgoing.length === 0 && friendsApi.declined.length === 0 && (
              <p className="fr__empty">No pending requests.</p>
            )}

            {friendsApi.incoming.length > 0 && (
              <div className="fr__card">
                <p className="fr__group-label">Received</p>
                {friendsApi.incoming.map((r) => (
                  <PersonRow key={r.id} person={r} subtitle="wants to be your friend">
                    <button className="fr__btn fr__btn--primary" disabled={busy === r.id}
                      onClick={() => run(r.id, () => friendsApi.accept(r.id))}>Accept</button>
                    <button className="fr__btn fr__btn--ghost" disabled={busy === r.id}
                      onClick={() => run(r.id, () => friendsApi.reject(r.id))}>Reject</button>
                  </PersonRow>
                ))}
              </div>
            )}

            {(friendsApi.outgoing.length > 0 || friendsApi.declined.length > 0) && (
              <div className="fr__card">
                <p className="fr__group-label">Sent</p>
                {friendsApi.outgoing.map((r) => (
                  <PersonRow key={r.id} person={r} subtitle="Pending">
                    <button className="fr__btn fr__btn--ghost" disabled={busy === r.id}
                      onClick={() => run(r.id, () => friendsApi.remove(r.id))}>Cancel</button>
                  </PersonRow>
                ))}
                {friendsApi.declined.map((r) => (
                  <PersonRow key={r.id} person={r} subtitle="Declined">
                    <button className="fr__btn fr__btn--ghost" disabled={busy === r.id}
                      onClick={() => run(r.id, () => friendsApi.remove(r.id))}>Dismiss</button>
                  </PersonRow>
                ))}
              </div>
            )}
          </>
        )}

        {/* C. My friends */}
        <p className="fr__section-label">My friends</p>
        {friendsApi.loaded && friendsApi.friends.length === 0 && (
          <p className="fr__empty">No friends yet. Search for someone by email to get started.</p>
        )}
        {friendsApi.friends.length > 0 && (
          <div className="fr__card">
            {friendsApi.friends.map((f) => (
              <PersonRow key={f.id} person={f} subtitle="View workouts" onClick={() => onOpenProfile(f)}>
                <button className="fr__btn fr__btn--danger" title="Remove friend"
                  onClick={() => setConfirmRemove(f)}>Remove</button>
              </PersonRow>
            ))}
          </div>
        )}
      </div>

      {confirmRemove && (
        <div className="modal-overlay" onClick={() => setConfirmRemove(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Remove {confirmRemove.displayName}?</h3>
            <p className="modal-message">You'll both lose access to each other's workout history.</p>
            <div className="modal-actions">
              <button className="modal-btn modal-btn--cancel" onClick={() => setConfirmRemove(null)}>Cancel</button>
              <button className="modal-btn modal-btn--confirm" onClick={() => {
                const f = confirmRemove;
                setConfirmRemove(null);
                run(f.id, () => friendsApi.remove(f.id));
              }}>Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
