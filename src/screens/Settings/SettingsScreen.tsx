import { format } from 'date-fns';
import { useRef, useState } from 'react';
import Button from '../../components/Button';
import Card from '../../components/Card';
import { ImportError, describeSnapshot } from '../../domain/dataExport';
import type { DataSnapshot } from '../../models/DataExport';
import { DataTransferService } from '../../services/DataTransferService';
import { SyncService, type SyncStatus } from '../../services/SyncService';
import { useAnnualSummaryStore } from '../../stores/annualSummaryStore';
import { useMetadataStore } from '../../stores/metadataStore';
import { useRuleStore } from '../../stores/ruleStore';
import { useTransactionStore } from '../../stores/transactionStore';
import styles from './SettingsScreen.module.css';
import { useSyncStatus } from './useSyncStatus';

const LAST_EXPORT_KEY = 'finoPlanner.lastExport';

function readLastExport(): string | null {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

function rememberExport(when: Date): void {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, when.toISOString());
  } catch {
    /* a private window can refuse storage; the export itself still worked */
  }
}

/** On a phone the share sheet is the way to a file; elsewhere the browser's download is. */
async function deliver(fileName: string, text: string): Promise<void> {
  const file = new File([text], fileName, { type: 'application/json' });
  const phone = window.matchMedia?.('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return; // closed the sheet
      // Anything else: fall back to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What the Cloud backup card says, and whether it offers to sign in again. */
function describeBackup({ state, waiting }: SyncStatus): { headline: string; signIn: boolean } {
  switch (state) {
    case 'offline':
      return { headline: 'Offline', signIn: false };
    case 'denied':
      return { headline: 'The cloud storage refused access. The rules may not be published yet.', signIn: false };
    case 'signedOut':
      return { headline: 'Sign in to back up your data', signIn: true };
    case 'wrongAccount':
      return { headline: 'This device is linked to a different account. Sign in again with the right one.', signIn: true };
    case 'error':
      return { headline: 'Couldn’t back up. Trying again soon.', signIn: false };
    default:
      return { headline: waiting > 0 ? 'Backing up…' : 'Backed up', signIn: false };
  }
}

interface Pending {
  snapshot: DataSnapshot;
  fileName: string;
}

export default function SettingsScreen() {
  const [lastExport, setLastExport] = useState(readLastExport);
  const [exporting, setExporting] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const backup = useSyncStatus();
  const { headline, signIn } = describeBackup(backup);

  async function exportData() {
    setMessage(null);
    setExporting(true);
    try {
      const now = new Date();
      const { fileName, text } = await DataTransferService.buildExport(now);
      await deliver(fileName, text);
      rememberExport(now);
      setLastExport(now.toISOString());
    } catch {
      setMessage({ kind: 'error', text: 'Couldn’t export — please try again.' });
    } finally {
      setExporting(false);
    }
  }

  async function chooseFile(file: File | undefined) {
    setMessage(null);
    setPending(null);
    setConfirming(false);
    if (!file) return;
    try {
      setPending({ snapshot: DataTransferService.parse(await file.text()), fileName: file.name });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof ImportError ? error.message : 'Couldn’t read that file.' });
    } finally {
      if (fileInput.current) fileInput.current.value = ''; // the same file can be chosen again
    }
  }

  async function replace() {
    if (!pending) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setImporting(true);
    try {
      await DataTransferService.replaceWith(pending.snapshot);
      // Everything on screen was read before the replace: read it again.
      const { year, month } = useTransactionStore.getState();
      await Promise.all([
        useMetadataStore.getState().load(),
        useRuleStore.getState().load(),
        useTransactionStore.getState().loadMonth(year, month),
        useAnnualSummaryStore.getState().load(useAnnualSummaryStore.getState().fyStartYear),
      ]);
      setMessage({ kind: 'ok', text: `Restored ${describeSnapshot(pending.snapshot)}.` });
      setPending(null);
      setConfirming(false);
    } catch {
      setMessage({ kind: 'error', text: 'Couldn’t restore — nothing was changed. Please try again.' });
      setConfirming(false);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className={styles.screen}>
      <h1>Settings</h1>
      <p className={styles.subtitle}>Save your data, or bring it back</p>

      <Card className={styles.card}>
        <h2 className={styles.heading}>Cloud backup</h2>
        <p className={styles.text}>
          Every change you save is also kept in your account, encrypted with your passphrase: the cloud holds no
          titles, amounts or categories.
        </p>
        <p className={styles.status}>{headline}</p>
        {backup.waiting > 0 && (
          <p className={styles.note}>
            {backup.waiting} {backup.waiting === 1 ? 'change' : 'changes'} waiting
          </p>
        )}
        {backup.state === 'synced' && backup.waiting === 0 && backup.lastSyncedAt && (
          <p className={styles.note}>Last backup {format(new Date(backup.lastSyncedAt), 'd MMM yyyy, HH:mm')}</p>
        )}
        {signIn && <Button onClick={() => void SyncService.signIn()}>Sign in again</Button>}
        <Button variant="secondary" onClick={() => void SyncService.syncNow()}>
          Sync now
        </Button>
      </Card>

      <Card className={styles.card}>
        <h2 className={styles.heading}>Export data</h2>
        <p className={styles.text}>
          Saves every transaction, rule, category and payment mode into one file you can keep.
        </p>
        <p className={styles.warning}>
          The file is not encrypted: anyone who gets it can read your finances. Keep it somewhere private and delete
          copies you no longer need.
        </p>
        <Button onClick={exportData} disabled={exporting}>
          Export data
        </Button>
        <p className={styles.note}>{lastExport ? `Last exported ${format(new Date(lastExport), 'd MMM yyyy')}` : 'Never exported'}</p>
      </Card>

      <Card className={styles.card}>
        <h2 className={styles.heading}>Import data</h2>
        <p className={styles.text}>
          Replaces everything on this device with the contents of an export file, for example on a fresh set-up. It
          needs the file made by Export data.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className={styles.fileInput}
          aria-label="Export file"
          onChange={(e) => chooseFile(e.target.files?.[0])}
        />
        <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={importing}>
          Choose export file
        </Button>

        {pending && (
          <div className={styles.confirm}>
            <p className={styles.text}>
              {pending.fileName} holds {describeSnapshot(pending.snapshot)}. Importing replaces everything on this device and
              can’t be undone.
            </p>
            <Button variant="destructive" onClick={replace} disabled={importing}>
              {confirming ? 'Replace permanently' : 'Replace everything'}
            </Button>
          </div>
        )}
      </Card>

      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? styles.error : styles.ok}>
          {message.text}
        </p>
      )}
    </div>
  );
}
