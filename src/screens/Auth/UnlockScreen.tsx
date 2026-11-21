import { useEffect, useState, type FormEvent } from 'react';
import { APP_NAME } from '../../config/app';
import { MIN_PASSPHRASE_LENGTH, passphraseHint, passphraseLength } from '../../domain/passphrase';
import type { KeyProfile } from '../../models/KeyProfile';
import { AuthService, type EntryStep } from '../../services/AuthService';
import { IdentityError, SIGN_IN_PROVIDERS, type SignedInUser } from '../../services/identity';
import styles from './UnlockScreen.module.css';

type Mode = 'loading' | 'signin' | 'setup' | 'join' | 'unlock' | 'outdated';

/** Why sign-in or the account lookup failed; nothing when the person simply closed the window. */
function signInMessage(error: unknown): string | null {
  if (error instanceof IdentityError) {
    if (error.code === 'cancelled') return null;
    if (error.code === 'offline') return 'Sign-in needs an internet connection.';
    if (error.code === 'denied') return 'Signed in, but the cloud storage refused access. The rules may not be published yet.';
  }
  return 'Couldn’t sign in — please try again.';
}

export default function UnlockScreen() {
  const [mode, setMode] = useState<Mode>('loading');
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [cloudProfile, setCloudProfile] = useState<KeyProfile | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function apply(entry: EntryStep) {
    setPassphrase('');
    setConfirmPassphrase('');
    setMode(entry.step);
    setUser('user' in entry ? entry.user : null);
    setCloudProfile(entry.step === 'join' ? entry.profile : null);
  }

  useEffect(() => {
    AuthService.resolveEntry()
      .then(apply)
      .catch((e) => {
        setError(signInMessage(e));
        setMode('signin');
      });
  }, []);

  async function handleSignIn(providerId: string) {
    setError(null);
    setSubmitting(true);
    try {
      apply(await AuthService.signIn(providerId));
    } catch (e) {
      setError(signInMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUseAnotherAccount() {
    setError(null);
    await AuthService.signOut();
    apply({ step: 'signin' });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (mode === 'setup' && user) {
      if (passphraseLength(passphrase) < MIN_PASSPHRASE_LENGTH) {
        setError(`Use at least ${MIN_PASSPHRASE_LENGTH} characters.`);
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError('Passphrases do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const result = await AuthService.setUpPassphrase(passphrase, user.uid);
        if (result.outcome === 'exists') {
          apply({ step: 'join', user, profile: result.profile });
          setError('This account already has a passphrase. Enter it to continue.');
        }
      } catch {
        setError('Couldn’t save — try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    const ok =
      mode === 'join' && user && cloudProfile
        ? await AuthService.joinWithPassphrase(passphrase, cloudProfile, user.uid)
        : await AuthService.unlock(passphrase);
    setSubmitting(false);
    if (!ok) {
      setError('Incorrect passphrase.');
      setPassphrase('');
    }
  }

  if (mode === 'loading') return null;

  if (mode === 'outdated') {
    return (
      <div className={styles.screen}>
        <div className={styles.card}>
          <h1 className={styles.title}>{APP_NAME}</h1>
          <p className={styles.subtitle}>
            This device holds data from an older version of {APP_NAME}. Clear this site's data to start again.
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'signin') {
    return (
      <div className={styles.screen}>
        <div className={styles.card}>
          <h1 className={styles.title}>{APP_NAME}</h1>
          <p className={styles.subtitle}>Sign in to set up {APP_NAME} on this device.</p>
          {SIGN_IN_PROVIDERS.map((provider) => (
            <button
              key={provider.id}
              className={styles.button}
              type="button"
              disabled={submitting}
              onClick={() => handleSignIn(provider.id)}
            >
              {provider.label}
            </button>
          ))}
          {error && <p className={styles.error}>{error}</p>}
        </div>
      </div>
    );
  }

  const subtitle = {
    setup: 'Set a passphrase to secure your data on this device.',
    join: 'Enter the passphrase you set on your other device.',
    unlock: 'Enter your passphrase to continue.',
  }[mode];

  return (
    <div className={styles.screen}>
      <form className={styles.card} onSubmit={handleSubmit}>
        <h1 className={styles.title}>{APP_NAME}</h1>
        <p className={styles.subtitle}>{subtitle}</p>

        {user && (
          <p className={styles.account}>
            <span>Signed in as {user.email ?? user.providerName}</span> ·{' '}
            <button type="button" className={styles.linkButton} onClick={handleUseAnotherAccount}>
              Use a different account
            </button>
          </p>
        )}

        {/* Password managers save a password together with an account name; this fixed, visually
            hidden one keeps the saved entry easy to find. */}
        <input
          className={styles.accountName}
          type="text"
          autoComplete="username"
          value={APP_NAME}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />

        <input
          className={styles.input}
          type="password"
          placeholder="Passphrase"
          autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
          autoFocus
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
        />

        {mode === 'setup' && (
          <p className={styles.strength} role="status">
            {passphraseHint(passphrase)}
          </p>
        )}

        {mode === 'setup' && (
          <input
            className={styles.input}
            type="password"
            placeholder="Confirm passphrase"
            autoComplete="new-password"
            value={confirmPassphrase}
            onChange={(e) => setConfirmPassphrase(e.target.value)}
          />
        )}

        {error && <p className={styles.error}>{error}</p>}

        <button className={styles.button} type="submit" disabled={submitting || !passphrase}>
          {mode === 'setup' ? 'Create passphrase' : 'Unlock'}
        </button>

        {mode === 'setup' && (
          <>
            <p className={styles.hint}>
              There is no recovery for this passphrase — losing it means losing locally stored data.
            </p>
            <p className={styles.hint}>
              Save this passphrase in your password manager — it's the only way back in if you forget it.
            </p>
          </>
        )}
      </form>
    </div>
  );
}
