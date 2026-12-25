import { describe, expect, it } from 'vitest'
import { applyGodownReceipt, applyGodownTransfer, applyStockOut, applyStoreTransfer, totals, type InventoryState } from './inventory'

const initial: InventoryState = {
  godown: { chana: 100 },
  stores: { store1: { chana: 0 }, store2: { chana: 0 } },
  activity: [],
}

describe('inventory movement rules', () => {
  it('reconciles the required end-to-end scenario', () => {
    let state = applyGodownTransfer(initial, 'store1', 'chana', 30)
    state = applyGodownTransfer(state, 'store2', 'chana', 20)
    state = applyStoreTransfer(state, 'store1', 'store2', 'chana', 5)
    state = applyStockOut(state, 'store1', 'chana', 3)
    expect(state.godown.chana).toBe(50)
    expect(state.stores.store1.chana).toBe(22)
    expect(state.stores.store2.chana).toBe(25)
    expect(totals(state, 'chana').combined).toBe(97)
    expect(initial.godown.chana - totals(state, 'chana').combined).toBe(3)
  })

  it('preserves combined store stock during transfers', () => {
    const stocked = applyGodownTransfer(initial, 'store1', 'chana', 10)
    const before = totals(stocked, 'chana').storeStock
    const after = applyStoreTransfer(stocked, 'store1', 'store2', 'chana', 4)
    expect(after.stores.store1.chana + after.stores.store2.chana).toBe(before)
  })

  it('records godown receipts and rejects movements that could create a negative balance', () => {
    expect(applyGodownReceipt(initial, 'chana', 12).godown.chana).toBe(112)
    expect(() => applyGodownTransfer(initial, 'store1', 'chana', 101)).toThrow(/exceeds available godown stock/)
    expect(() => applyGodownReceipt(initial, 'chana', -1)).toThrow(/greater than zero/)
  })

  it('rejects invalid quantities, overselling, and same-store transfers', () => {
    expect(() => applyStockOut(initial, 'store1', 'chana', 1)).toThrow(/exceeds available/)
    expect(() => applyStockOut(initial, 'store1', 'chana', 0)).toThrow(/greater than zero/)
    expect(() => applyStoreTransfer(initial, 'store1', 'store1', 'chana', 1)).toThrow(/different/)
    expect(() => applyStoreTransfer(initial, 'store1', 'store2', 'chana', 1)).toThrow(/exceeds available/)
  })
})
