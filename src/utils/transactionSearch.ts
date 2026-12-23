import type { MetadataGroup } from '../models/MetadataGroup';
import type { Transaction } from '../models/Transaction';
import { describePaidWith, resolveLeaf } from './metadata';

/** What a Cashflow search looks at: the title, notes, category › sub-category and how it was paid. */
export function transactionSearchText(groups: MetadataGroup[], tx: Transaction): string {
  const leaf = resolveLeaf(groups, tx.subCategoryId);
  const category = leaf?.group.key === 'category' ? leaf.group.name : '';
  return [tx.title, tx.notes, category, leaf?.item.label, describePaidWith(groups, tx)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

/** Every word typed must appear somewhere in the row's text; an empty search keeps everything. */
export function matchesSearch(text: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((word) => text.includes(word));
}
