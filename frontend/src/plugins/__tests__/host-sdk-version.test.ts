/** The browser half reports the same SDK number as the server half (#3133): one number for the whole SDK. */
import { expect, test } from 'bun:test';
import { createHost, SDK_VERSION } from '../host';
import { SDK_VERSION as SERVER_SDK_VERSION } from '../../../../src/plugins/sdk/version';

test('window.arraHost.sdk.version is the server SDK version', () => {
  expect(SDK_VERSION).toBe(SERVER_SDK_VERSION);
  expect(createHost('p', { setTitle: () => {}, controls: null }).sdk).toEqual({ version: SERVER_SDK_VERSION });
});
