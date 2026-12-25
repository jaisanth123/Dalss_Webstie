import { round } from './format.js'

const GRAMS_PER_UNIT = { g: 1, kg: 1000 }

export const isWeightUnit = (unit) => Object.hasOwn(GRAMS_PER_UNIT, unit)

export function convertQuantity(value, fromUnit, toUnit) {
  if (value === '' || value === null || value === undefined) return value
  const quantity = Number(value)
  if (!Number.isFinite(quantity)) return value
  if (!isWeightUnit(fromUnit) || !isWeightUnit(toUnit)) return quantity
  return round((quantity * GRAMS_PER_UNIT[fromUnit]) / GRAMS_PER_UNIT[toUnit], 6)
}