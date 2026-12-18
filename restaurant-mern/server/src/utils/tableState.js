import Table from '../models/Table.js';

/**
 * Transitions a table to dirty and clears its active order reference.
 */
export async function markDirty(tableId) {
  if (!tableId) return null;
  return Table.findByIdAndUpdate(
    tableId,
    {
      $set: {
        status: 'dirty',
        currentOrder: null,
        statusChangedAt: new Date(),
      },
    },
    { new: true }
  );
}
