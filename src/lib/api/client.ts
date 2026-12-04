// Runs one RPC and returns a result instead of throwing. The transport is
// passed in, so tests can run the same calls without a browser.
import { toAppError } from './errors.ts'
import type { AppError } from './errors.ts'

export type RpcResponse = { data: unknown; error: unknown; status: number }
export type Transport = (name: string, args: Record<string, unknown>, signal?: AbortSignal) => PromiseLike<RpcResponse>
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }
export type Call = <T>(name: string, args?: Record<string, unknown>, signal?: AbortSignal) => Promise<Result<T>>

export function createCall(transport: Transport): Call {
  return async <T>(name: string, args: Record<string, unknown> = {}, signal?: AbortSignal): Promise<Result<T>> => {
    try {
      const { data, error, status } = await transport(name, args, signal)
      return error ? { ok: false, error: toAppError(error, status) } : { ok: true, data: data as T }
    } catch (thrown) {
      return { ok: false, error: toAppError(thrown) }
    }
  }
}
