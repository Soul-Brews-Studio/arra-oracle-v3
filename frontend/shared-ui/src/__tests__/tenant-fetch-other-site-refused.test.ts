/**
 * #3388: the space name and its token go only where the browser really sends the request. A URL that the browser
 * resolves to another site gets neither, however it is written: leading blanks, control characters inside the scheme,
 * backslashes for slashes, a name before an @, a non-http scheme.
 */
import { expect, test } from 'bun:test';
import { ask, NOTHING, signIn } from './tenant-fetch-env';

const OTHER = 'other-site.example';
const written = [
  `https://${OTHER}/api/x`,
  `//${OTHER}/api/x`,
  ` https://${OTHER}/api/x`,
  `\thttps://${OTHER}/api/x`,
  `\nhttps://${OTHER}/api/x`,
  `ht\ntps://${OTHER}/api/x`,
  `ht\ttps://${OTHER}/api/x`,
  `HTTPS://${OTHER}/api/x`,
  `https:\\\\${OTHER}/api/x`,
  `\\\\${OTHER}/api/x`,
  `/\\${OTHER}/api/x`,
  `\\/${OTHER}/api/x`,
  `/\t/${OTHER}/api/x`,
  `/\n/${OTHER}/api/x`,
  ` //${OTHER}/api/x`,
  `https://localhost:47778@${OTHER}/api/x`,
  `https://studio.buildwithoracle.com.${OTHER}/api/x`,
  `http://localhost:47779/api/x`,
  `http://studio.buildwithoracle.com/api/x`,
];

for (const url of written) {
  test(`another site gets no space name and no token: ${JSON.stringify(url)}`, async () => {
    signIn();
    expect(await ask(url)).toEqual(NOTHING);
    expect(await ask(url, { method: 'POST', body: '{}' })).toEqual(NOTHING);
  });
}

test('a URL that is not http(s), or that cannot be read, gets neither', async () => {
  signIn();
  for (const url of ['blob:https://studio.buildwithoracle.com/api/x', 'data:text/plain,/api/x', 'javascript:/api/x', 'https://[bad/api/x']) {
    expect(await ask(url)).toEqual(NOTHING);
  }
});
