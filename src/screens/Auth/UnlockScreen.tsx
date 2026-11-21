import { useEffect, useState, type FormEvent } from 'react';
import { APP_NAME } from '../../config/app';
import { MIN_PASSPHRASE_LENGTH, passphraseHint, passphraseLength } from '../../domain/passphrase';
import { AuthService } from '../../services/AuthService';
import styles from './UnlockScreen.module.css';

type Mode = 'loading' | 'setup' | 'unlock' | 'outdated';

const MODE_FOR_PROFILE = { none: 'setup', current: 'unlock', outdated: 'outdated' } as const;

export default function UnlockScreen() {
  const [mode, setMode] = useState<Mode>('loading');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    AuthService.profileState().then((state) => setMode(MODE_FOR_PROFILE[state]));
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (mode === 'setup') {
      if (passphraseLength(passphrase) < MIN_PASSPHRASE_LENGTH) {
        setError(`Use at least ${MIN_PASSPHRASE_LENGTH} characters.`);
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError('Passphrases do not match.');
        return;
      }
      setSubmitting(true);
      await AuthService.setUpPassphrase(passphrase);
      setSubmitting(false);
      return;
    }

    setSubmitting(true);
    const ok = await AuthService.unlock(passphrase);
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

  return (
    <div className={styles.screen}>
      <form className={styles.card} onSubmit={handleSubmit}>
        <h1 className={styles.title}>{APP_NAME}</h1>
        <p className={styles.subtitle}>
          {mode === 'setup'
            ? 'Set a passphrase to secure your data on this device.'
            : 'Enter your passphrase to continue.'}
        </p>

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
