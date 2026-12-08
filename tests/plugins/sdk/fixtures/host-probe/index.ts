// A plugin as a plugin repo would write it: no imports from core, only what ctx.host hands over.
export async function probe(ctx: any) {
  const { host } = ctx;
  const heard: unknown[] = [];
  const off = host.events.on('ping', (payload: unknown) => { heard.push(payload); });
  const listeners = await host.events.emit('ping', { n: 1 });
  off();
  await host.events.emit('ping', { n: 2 });
  host.settings.set('visits', ((host.settings.get('visits') as number | null) ?? 0) + 1);
  const search = await host.documents.search('widget', { mode: 'fts', limit: 5 });
  return {
    ok: true,
    body: {
      members: Object.keys(host).sort(),
      sdk: host.sdk.version,
      hasLog: host.sdk.has('log'),
      hasNothing: host.sdk.has('teleport'),
      plugin: { name: host.plugin.name, version: host.plugin.version },
      dataDirExists: typeof host.plugin.dataDir === 'string',
      ctxConfig: ctx.config,
      hostConfig: host.config.get(),
      count: host.db.get('SELECT COUNT(*) AS n FROM oracle_documents').n,
      ids: host.db.all('SELECT id FROM oracle_documents ORDER BY id').map((row: any) => row.id),
      tenant: { id: host.tenant.id(), where: host.tenant.where('d') },
      visits: host.settings.get('visits'),
      listeners, heard,
      search,
      doc: await host.documents.get('doc-widget'),
      list: await host.documents.list({ limit: 10 }),
      signalAborted: ctx.signal.aborted,
    },
  };
}

export function writeCore(ctx: any) {
  try { ctx.host.db.run("DELETE FROM oracle_documents WHERE id = 'doc-widget'"); return { ok: true, body: { wrote: true } }; }
  catch (error) { return { ok: false, status: 403, error: (error as Error).message }; }
}

export async function sleep(ctx: any) {
  const ms = Number(ctx.query?.ms ?? ctx.body?.ms ?? 6000);
  await new Promise((resolve) => setTimeout(resolve, ms));
  return { ok: true, body: { slept: ms } };
}

/** Reads host.config twice with a pause between: a setting saved in the pause shows in the second read. */
export async function configTwice(ctx: any) {
  const before = ctx.host.config.get();
  await new Promise((resolve) => setTimeout(resolve, Number(ctx.body?.pauseMs ?? 50)));
  return { ok: true, body: { before, after: ctx.host.config.get() } };
}

export function whoseTenant(ctx: any) {
  return { ok: true, body: { id: ctx.host.tenant.id(), where: ctx.host.tenant.where('d'), args: ctx.args } };
}

/** The #3153 members, used the way a plugin repo would: through ctx.host only. */
export async function ports(ctx: any) {
  const { host } = ctx;
  const models = await host.vector.models();
  const hits = await host.vector.search('widget', { limit: 2 });
  const store = await host.vector.connect();
  let writeRefused = '';
  try { await store.addDocuments([{ id: 'x', document: 'x', metadata: {} }]); } catch (error) { writeRefused = (error as Error).message; }
  const signals = await host.entities.signals(['doc-widget'], 'widget');
  const bumped = await host.documents.bumpUsage(['doc-widget']);
  const audit = await host.audit.write({ what: { type: 'probe', who: 'someone' } });
  const queued = await host.indexing.enqueue(['doc-widget'], ['probe-model']);
  const answer = await host.llm.ask({ instruction: 'say hi', question: 'hi?' }, { signal: ctx.signal });
  return {
    ok: true,
    body: {
      models, hits, writeRefused, signals: [...signals], bumped, audit, queued, answer,
      llmAvailable: host.llm.available(), tenantNow: host.tenant.current() ?? null,
    },
  };
}
