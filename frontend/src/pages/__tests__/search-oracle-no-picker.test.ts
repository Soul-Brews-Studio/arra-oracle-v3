// The Search page in Oracle mode is the box and the results: the model picker is Advanced only.
import '../../components/__tests__/mode-kit';
import { expect, test } from 'bun:test';
import { showModelPicker } from '../searchControls';

const OFFERED = ['bge-m3', 'gemma-ane', 'multi'];

test('Oracle mode hides the model picker even when the server offers models', () => {
  expect(showModelPicker('oracle', OFFERED)).toBe(false);
});

test('Advanced shows it when there is something to pick', () => {
  expect(showModelPicker('advanced', OFFERED)).toBe(true);
});

test('Advanced with no collections shows no picker (as before)', () => {
  expect(showModelPicker('advanced', [])).toBe(false);
});
