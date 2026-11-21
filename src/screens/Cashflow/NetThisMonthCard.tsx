import { formatCurrency } from '../../utils/currency';
import styles from './NetThisMonthCard.module.css';

interface NetThisMonthCardProps {
  amount: number;
}

export default function NetThisMonthCard({ amount }: NetThisMonthCardProps) {
  return (
    <div className={styles.card}>
      <div className={styles.label}>Net this month</div>
      <div className={styles.amount}>{formatCurrency(amount)}</div>
      <div className={styles.subtitle}>after all planned transactions</div>
    </div>
  );
}
