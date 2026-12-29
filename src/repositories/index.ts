// Composition root (architecture.md §5): the one place that decides which concrete
// repository implementation backs each domain interface. Services import from here,
// never from repositories/dexie/* directly — swapping Dexie for Firestore later, or
// adding/removing the encryption decorator, changes only this file.

import { cryptoService } from '../services/CryptoService';
import { DexieFiscalYearSummaryRepository } from './dexie/DexieFiscalYearSummaryRepository';
import { DexieMetadataRepository } from './dexie/DexieMetadataRepository';
import { DexieRuleRepository } from './dexie/DexieRuleRepository';
import { DexieTransactionRepository } from './dexie/DexieTransactionRepository';
import { EncryptingFiscalYearSummaryRepository } from './dexie/encrypting/EncryptingFiscalYearSummaryRepository';
import { EncryptingCloudMergeRepository } from './dexie/encrypting/EncryptingCloudMergeRepository';
import { EncryptingDataTransferRepository } from './dexie/encrypting/EncryptingDataTransferRepository';
import { EncryptingRuleRepository } from './dexie/encrypting/EncryptingRuleRepository';
import { EncryptingTransactionRepository } from './dexie/encrypting/EncryptingTransactionRepository';
import type { DataTransferRepository } from './interfaces/DataTransferRepository';
import type { FiscalYearSummaryRepository } from './interfaces/FiscalYearSummaryRepository';
import type { MetadataRepository } from './interfaces/MetadataRepository';
import type { RuleRepository } from './interfaces/RuleRepository';
import type { TransactionRepository } from './interfaces/TransactionRepository';

const encryptingTransactionRepository = new EncryptingTransactionRepository(new DexieTransactionRepository(), cryptoService);

export const transactionRepository: TransactionRepository = encryptingTransactionRepository;

// A rule's months (completed and skipped) are committed with the rule, encrypted the same way
// as every other transaction (architecture.md §2.5 M4).
const encryptingRuleRepository = new EncryptingRuleRepository(
  new DexieRuleRepository(),
  cryptoService,
  (tx) => encryptingTransactionRepository.encode(tx),
);

export const ruleRepository: RuleRepository = encryptingRuleRepository;

export const metadataRepository: MetadataRepository = new DexieMetadataRepository();

// Export and import (Settings): whole-database reads and one-transaction replace.
export const dataTransferRepository: DataTransferRepository = new EncryptingDataTransferRepository(
  transactionRepository,
  ruleRepository,
  metadataRepository,
  encryptingTransactionRepository,
  encryptingRuleRepository,
);

// Changes pulled from the cloud (F3): merged below the domain repositories, never re-queued.
export const cloudMergeRepository = new EncryptingCloudMergeRepository(encryptingTransactionRepository, encryptingRuleRepository);

export const fiscalYearSummaryRepository: FiscalYearSummaryRepository = new EncryptingFiscalYearSummaryRepository(
  new DexieFiscalYearSummaryRepository(),
  cryptoService,
);
