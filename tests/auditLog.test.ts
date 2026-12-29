import { test, expect } from 'bun:test';
import { MemoryAuditStorage, appendAuditEntry, listAuditEntries, clearAuditLog } from '../src/services/auditLog';

test('append and list audit entries', () => {
  const storage = new MemoryAuditStorage();
  const e = appendAuditEntry(storage, { actor: 'admin', action: 'sync.completed', details: { n: 1 }, reversible: true });
  expect(e.id).toBeTruthy();
  const list = listAuditEntries(storage);
  expect(list).toHaveLength(1);
  expect(list[0].action).toBe('sync.completed');
});

test('filter by provider and action', () => {
  const storage = new MemoryAuditStorage();
  appendAuditEntry(storage, { actor: 's', action: 'a', providerKey: 'eporner', details: {}, reversible: false });
  appendAuditEntry(storage, { actor: 's', action: 'b', providerKey: 'xxxtv', details: {}, reversible: false });
  expect(listAuditEntries(storage, { providerKey: 'eporner' })).toHaveLength(1);
  expect(listAuditEntries(storage, { action: 'b' })).toHaveLength(1);
});

test('clear empties log', () => {
  const storage = new MemoryAuditStorage();
  appendAuditEntry(storage, { actor: 's', action: 'a', details: {}, reversible: false });
  clearAuditLog(storage);
  expect(listAuditEntries(storage)).toHaveLength(0);
});