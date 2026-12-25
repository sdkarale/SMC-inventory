export type Role = 'admin' | 'store'
export type TransactionType =
  | 'INITIAL_STOCK'
  | 'STOCK_IN'
  | 'GODOWN_TO_STORE'
  | 'STORE_TO_STORE'
  | 'STOCK_OUT'
  | 'STOCK_ADJUSTMENT'
  | 'STOCK_RETURN'

export type Store = { id: string; name: string; location: string; active: boolean }
export type Product = { id: string; name: string; sku: string; unit: 'kg'; active: boolean }
export type Activity = {
  id: string
  type: TransactionType
  productId: string
  productName: string
  quantity: number
  at: string
  source: string
  destination: string
  actor: string
  reference?: string
  notes?: string
}

export type InventoryState = {
  godown: Record<string, number>
  stores: Record<string, Record<string, number>>
  activity: Activity[]
}

export function applyGodownTransfer(state: InventoryState, storeId: string, productId: string, quantity: number): InventoryState {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.')
  const available = state.godown[productId] ?? 0
  if (quantity > available) throw new Error('Transfer exceeds available godown stock.')
  const storeAvailable = state.stores[storeId]?.[productId] ?? 0
  return {
    ...state,
    godown: { ...state.godown, [productId]: available - quantity },
    stores: { ...state.stores, [storeId]: { ...state.stores[storeId], [productId]: storeAvailable + quantity } },
  }
}

export function applyGodownReceipt(state: InventoryState, productId: string, quantity: number): InventoryState {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.')
  return { ...state, godown: { ...state.godown, [productId]: (state.godown[productId] ?? 0) + quantity } }
}

export function applyStockOut(state: InventoryState, storeId: string, productId: string, quantity: number): InventoryState {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.')
  const available = state.stores[storeId]?.[productId] ?? 0
  if (quantity > available) throw new Error('Stock-out exceeds available store stock.')
  return {
    ...state,
    stores: { ...state.stores, [storeId]: { ...state.stores[storeId], [productId]: available - quantity } },
  }
}

export function applyStoreTransfer(
  state: InventoryState,
  sourceId: string,
  destinationId: string,
  productId: string,
  quantity: number,
): InventoryState {
  if (sourceId === destinationId) throw new Error('Source and destination stores must be different.')
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.')
  const sourceQty = state.stores[sourceId]?.[productId] ?? 0
  const destinationQty = state.stores[destinationId]?.[productId] ?? 0
  if (quantity > sourceQty) throw new Error('Transfer exceeds available source stock.')
  return {
    ...state,
    stores: {
      ...state.stores,
      [sourceId]: { ...state.stores[sourceId], [productId]: sourceQty - quantity },
      [destinationId]: { ...state.stores[destinationId], [productId]: destinationQty + quantity },
    },
  }
}

export function totals(state: InventoryState, productId: string) {
  const godown = state.godown[productId] ?? 0
  const storeStock = Object.values(state.stores).reduce((sum, products) => sum + (products[productId] ?? 0), 0)
  return { godown, storeStock, combined: godown + storeStock }
}
