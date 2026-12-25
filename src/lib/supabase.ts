import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase = url && anonKey ? createClient(url, anonKey) : null

export async function recordStockOut(input: {
  productId: string
  quantityKg: number
  occurredAt: string
  storeId?: string
  customerReference?: string
  notes?: string
  requestId?: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.rpc('record_stock_out', {
    p_product_id: input.productId,
    p_quantity_kg: input.quantityKg,
    p_occurred_at: input.occurredAt,
    p_reference: input.customerReference || null,
    p_notes: input.notes || null,
    p_store_id: input.storeId || null,
    p_request_id: input.requestId || crypto.randomUUID(),
  })
  if (error) throw error
  return data as string
}

export async function transferFromGodown(input: {
  storeId: string
  productId: string
  quantityKg: number
  occurredAt: string
  reference?: string
  notes?: string
  requestId?: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.rpc('transfer_godown_to_store', {
    p_store_id: input.storeId,
    p_product_id: input.productId,
    p_quantity_kg: input.quantityKg,
    p_occurred_at: input.occurredAt,
    p_reference: input.reference || null,
    p_notes: input.notes || null,
    p_request_id: input.requestId || crypto.randomUUID(),
  })
  if (error) throw error
  return data as string
}

export async function receiveGodownStock(input: {
  productId: string
  quantityKg: number
  occurredAt: string
  reference?: string
  notes?: string
  requestId?: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.rpc('receive_godown_stock', {
    p_product_id: input.productId,
    p_quantity_kg: input.quantityKg,
    p_occurred_at: input.occurredAt,
    p_reference: input.reference || null,
    p_notes: input.notes || null,
    p_request_id: input.requestId || crypto.randomUUID(),
  })
  if (error) throw error
  return data as string
}

export async function transferBetweenStores(input: {
  sourceStoreId: string
  destinationStoreId: string
  productId: string
  quantityKg: number
  transferAt: string
  reference?: string
  notes?: string
  requestId?: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.rpc('transfer_between_stores', {
    p_source_store_id: input.sourceStoreId,
    p_destination_store_id: input.destinationStoreId,
    p_product_id: input.productId,
    p_quantity_kg: input.quantityKg,
    p_occurred_at: input.transferAt,
    p_reference: input.reference || null,
    p_notes: input.notes || null,
    p_request_id: input.requestId || crypto.randomUUID(),
  })
  if (error) throw error
  return data as string
}

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string
    readonly VITE_SUPABASE_ANON_KEY?: string
  }
}
