'use strict';

const IST_OFFSET_MS = 330 * 60 * 1000;
const MAX_RETRY_DELAY_MS = 6 * 60 * 60 * 1000;

function isLowStock(item) {
  return item.active !== false && Number(item.stock || 0) < Number(item.reorderLevel || 0);
}

function findLowStockTransitions(beforeItems, afterItems) {
  const beforeById = new Map(beforeItems.map((item) => [String(item._id), item]));
  return afterItems.filter((item) => {
    const before = beforeById.get(String(item._id));
    return isLowStock(item) && (!before || !isLowStock(before));
  });
}

function istDayAndTime(date = new Date()) {
  const local = new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString();
  return { day: local.slice(0, 10), time: local.slice(11, 16) };
}

function isDigestDue(date, configuredTime) {
  return istDayAndTime(date).time >= configuredTime;
}

function retryDelayMs(attempt) {
  return Math.min(30_000 * 2 ** Math.max(0, attempt - 1), MAX_RETRY_DELAY_MS);
}

function buildEmail(notification) {
  const { kind, item, items = [] } = notification.payload;
  if (kind === 'low_stock') {
    const name = item.name?.en || item.name || 'Item';
    return {
      subject: `Low stock: ${name}`,
      text: `${name} is below its reorder level.\nCurrent stock: ${item.stock} ${item.unit}\nReorder level: ${item.reorderLevel} ${item.unit}`,
    };
  }

  const lines = items.map((entry) => {
    const name = entry.name?.en || entry.name || 'Item';
    return `- ${name}: ${entry.stock} ${entry.unit} (reorder at ${entry.reorderLevel} ${entry.unit})`;
  });
  return {
    subject: `Low-stock summary: ${items.length} item${items.length === 1 ? '' : 's'}`,
    text: `Items below reorder level:\n\n${lines.join('\n')}`,
  };
}

module.exports = { buildEmail, findLowStockTransitions, isDigestDue, isLowStock, istDayAndTime, retryDelayMs };