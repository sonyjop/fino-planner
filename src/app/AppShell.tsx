import { useEffect, useState } from 'react';
import AnnualSummaryScreen from '../screens/AnnualSummary/AnnualSummaryScreen';
import CashflowScreen from '../screens/Cashflow/CashflowScreen';
import MasterDataScreen from '../screens/MasterData/MasterDataScreen';
import RulesScreen from '../screens/Rules/RulesScreen';
import SettingsScreen from '../screens/Settings/SettingsScreen';
import { SyncService, type PrepareResult } from '../services/SyncService';
import { refreshAllStores } from '../stores/refreshAll';
import { useMetadataStore } from '../stores/metadataStore';
import { useUiStore, type AppTab } from '../stores/uiStore';
import styles from './AppShell.module.css';
import SheetHost from './SheetHost';

const TABS: { id: AppTab; label: string }[] = [
  { id: 'cashflow', label: 'Cashflow' },
  { id: 'rules', label: 'Rules' },
  { id: 'masterData', label: 'Master Data' },
  { id: 'annualSummary', label: 'Summary' },
  { id: 'settings', label: 'Settings' },
];

export default function AppShell() {
  const activeTab = useUiStore((s) => s.activeTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const loadMetadata = useMetadataStore((s) => s.load);
  const notice = useUiStore((s) => s.notice);
  const setNotice = useUiStore((s) => s.setNotice);
  const [gate, setGate] = useState<'loading' | PrepareResult>('loading');
  const [attempt, setAttempt] = useState(0);

  // Opening the app: a device with nothing on it downloads the account's data first, so the
  // starter Master Data isn't created over it. Then Master Data loads (seeding on first run) and
  // cloud sync runs for as long as the app is unlocked, which is exactly while the shell is mounted.
  useEffect(() => {
    let current = true;
    setGate('loading');
    void SyncService.prepare().then((result) => {
      if (!current) return;
      setGate(result);
      if (result !== 'ready') return;
      void loadMetadata();
      SyncService.start();
    });
    return () => {
      current = false;
      SyncService.stop();
    };
  }, [loadMetadata, attempt]);

  // Another device's changes arrived: show them, and say so.
  useEffect(
    () =>
      SyncService.onRemoteChange(() => {
        void refreshAllStores();
        setNotice('Updated from another device');
      }),
    [setNotice],
  );
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4_000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  if (gate !== 'ready') {
    return (
      <div className={styles.shell}>
        <main className={styles.content}>
          <div className={styles.gate} role="status">
            {gate === 'loading' ? (
              <p>Loading your data…</p>
            ) : (
              <>
                <p>
                  {gate === 'offline'
                    ? 'Couldn’t load your data from your account — you appear to be offline.'
                    : 'Couldn’t load your data from your account.'}
                </p>
                <button className={styles.gateButton} onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </button>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <main className={styles.content}>
        {activeTab === 'cashflow' && <CashflowScreen />}
        {activeTab === 'rules' && <RulesScreen />}
        {activeTab === 'annualSummary' && <AnnualSummaryScreen />}
        {activeTab === 'masterData' && <MasterDataScreen />}
        {activeTab === 'settings' && <SettingsScreen />}
      </main>

      <nav className={styles.bottomNav}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={activeTab === tab.id ? styles.navItemActive : styles.navItem}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {notice && (
        <div className={styles.notice} role="status">
          {notice}
        </div>
      )}

      <SheetHost />
    </div>
  );
}
