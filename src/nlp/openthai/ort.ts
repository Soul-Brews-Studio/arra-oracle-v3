// onnxruntime-node, loaded from the model folder (not an arra dependency). Only the surface the model uses.
import { createRequire } from 'node:module';
import { join } from 'node:path';

export type OrtTensor = { data: Float32Array | BigInt64Array; dims: readonly number[] };
export type OrtSession = {
  inputNames: readonly string[]; outputNames: readonly string[];
  run(feeds: Record<string, OrtTensor>, fetches?: string[]): Promise<Record<string, OrtTensor>>;
  release?(): Promise<void>;
};
export type Ort = {
  Tensor: new (type: 'float32' | 'int64', data: Float32Array | BigInt64Array, dims: number[]) => OrtTensor;
  InferenceSession: { create(path: string, opts?: Record<string, unknown>): Promise<OrtSession> };
};

let cached: Ort | null = null;

export function loadOrt(dir: string): Ort {
  if (!cached) cached = createRequire(join(dir, 'package.json'))('onnxruntime-node') as Ort;
  return cached;
}

export const SESSION_OPTIONS = { intraOpNumThreads: 1, interOpNumThreads: 1, executionMode: 'sequential', executionProviders: ['cpu'] };

export function f32(ort: Ort, data: Float32Array, dims: number[]): OrtTensor { return new ort.Tensor('float32', data, dims); }
export function i64(ort: Ort, data: ArrayLike<number> | BigInt64Array, dims: number[]): OrtTensor {
  const out = data instanceof BigInt64Array ? data : BigInt64Array.from(Array.from(data as ArrayLike<number>, (x) => BigInt(x)));
  return new ort.Tensor('int64', out, dims);
}
