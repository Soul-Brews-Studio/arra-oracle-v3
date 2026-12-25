// A program of its own for count-worker.test.ts: what it was started with is wrong, it sets it right, and then it starts the worker. <database> <data dir>
const [database, dataDir] = process.argv.slice(2) as [string, string];
process.env.ARRA_TEST_PRELOAD = '1';
process.env.ORACLE_DATA_DIR = dataDir;
const { startCountWorker } = await import('@/db/background-count.ts');
const worker = startCountWorker(), say = (answer: unknown, code: number) => { console.log(JSON.stringify(answer)); process.exit(code); };
worker.onmessage = (event) => say(event.data, 0);
worker.onerror = (event) => say({ refused: String(event.message).split('\n')[0] }, 1);
worker.postMessage({ id: 1, kind: 'documentStats', path: database, tenantId: 'default', spaces: '' });
export {};
