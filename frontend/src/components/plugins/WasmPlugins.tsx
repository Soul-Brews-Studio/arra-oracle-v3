import { useState, useEffect } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import { getPlugins, loadPlugin } from '../../api/oracle';
import type { PluginInfo } from '../../api/oracle';
import { Failed } from '../Failed';

/** WASM modules in ~/.oracle/plugins: load one and call its exports (the Plugins page's last section). */
export function WasmPlugins() {
  const t = useT();
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [active, setActive] = useState<{ name: string; instance: WebAssembly.Instance; exports: string[] } | null>(null);
  const [output, setOutput] = useState<string[]>([]);
  const [args, setArgs] = useState('');

  function load() {
    setLoading(true);
    return getPlugins().then(d => { setPlugins(d.plugins); setError(null); }).catch(setError).finally(() => setLoading(false));
  }
  useEffect(() => { void load(); }, []);

  async function loadWasm(name: string) {
    setOutput([`Loading ${name}.wasm...`]);
    try {
      const inst = await loadPlugin(name);
      const exports = Object.keys(inst.exports);
      setActive({ name, instance: inst, exports });
      setOutput(prev => [...prev, `✓ Loaded. Exports: ${exports.join(', ')}`]);
    } catch (e: any) {
      setOutput(prev => [...prev, `✗ Failed: ${e.message}`]);
    }
  }

  function callExport(fnName: string) {
    if (!active) return;
    const fn = active.instance.exports[fnName];
    if (typeof fn !== 'function') {
      setOutput(prev => [...prev, `${fnName} is not a function (${typeof fn})`]);
      return;
    }
    const parsed = args.trim() ? args.split(',').map(s => {
      const n = Number(s.trim());
      return isNaN(n) ? s.trim() : n;
    }) : [];
    try {
      const result = fn(...parsed);
      setOutput(prev => [...prev, `${fnName}(${parsed.join(', ')}) → ${result}`]);
    } catch (e: any) {
      setOutput(prev => [...prev, `${fnName}(${parsed.join(', ')}) ✗ ${e.message}`]);
    }
  }

  function readMemory() {
    if (!active) return;
    const mem = active.instance.exports.memory;
    if (!(mem instanceof WebAssembly.Memory)) {
      setOutput(prev => [...prev, 'No exported memory']);
      return;
    }
    const bytes = new Uint8Array(mem.buffer);
    // Find first null or read first 256 bytes
    let end = 0;
    while (end < 256 && bytes[end] !== 0) end++;
    const text = new TextDecoder().decode(bytes.slice(0, end));
    setOutput(prev => [...prev, `memory[0..${end}]: "${text}"`]);
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    return `${(bytes / 1024).toFixed(1)}KB`;
  }

  return (
    <section aria-labelledby="wasm-title" className="mt-10">
        <h2 id="wasm-title" className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-secondary">{t('wasm.title')} <span className="font-normal normal-case text-text-muted">{error ? '–' : plugins.length}</span></h2>
        {error ? <Failed title={t('state.loadFailed', { name: t('wasm.title') })} error={error} onRetry={load} /> : null}

        {/* Plugin cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {loading && !error && <div className="text-white/30 font-mono text-sm sm:col-span-2">{t('common.loading')}</div>}
          {plugins.map(p => (
            <button
              key={p.name}
              onClick={() => loadWasm(p.name)}
              className={`min-w-0 text-left px-5 py-4 rounded-xl border transition-all cursor-pointer ${
                active?.name === p.name
                  ? 'border-[#64b5f6]/40 bg-[#64b5f6]/10'
                  : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center gap-3 mb-1.5">
                <span className="text-base font-mono font-bold text-white">{p.name}</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-white/50 bg-white/[0.05] border border-white/[0.08]">
                  {p.version ?? '—'}
                </span>
                <span className="text-[10px] font-mono text-white/30 ml-auto">{formatSize(p.size)}</span>
              </div>
              {p.description && (
                <div className="text-xs font-mono text-white/50 line-clamp-2 mb-1">{p.description}</div>
              )}
              <div className="text-xs font-mono text-white/35 break-all">{p.file}</div>
            </button>
          ))}
          {!loading && !error && plugins.length === 0 && (
            <div className="sm:col-span-2 min-w-0 text-white/40 font-mono text-sm space-y-3">
              <div>{t('wasm.none')}</div>
              <div>{t('wasm.installSample')}</div>
              <pre className="px-4 py-3 rounded-lg bg-white/[0.03] border border-white/[0.08] text-xs text-white/60 overflow-x-auto whitespace-pre">
{`bunx --bun arra-cli@github:Soul-Brews-Studio/arra-oracle-v3 \\
  plugin install github.com/Soul-Brews-Studio/arra-wasm-hello`}
              </pre>
              <div>{t('wasm.orDrop')}</div>
            </div>
          )}
        </div>

        {/* Active plugin console */}
        {active && (
          <div className="rounded-xl border border-white/[0.08] overflow-hidden">
            {/* Header */}
            <div className="flex items-center gap-3 px-5 py-3 border-b border-white/[0.06]">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-mono font-bold text-white">{active.name}.wasm</span>
              <span className="text-xs font-mono text-white/30">
                {t('wasm.functions', { count: active.exports.filter(e => e !== 'memory').length })}
              </span>
            </div>

            {/* Export buttons */}
            <div className="flex items-center gap-2 px-5 py-3 border-b border-white/[0.06] flex-wrap">
              {active.exports.map(name => (
                <button
                  key={name}
                  onClick={() => name === 'memory' ? readMemory() : callExport(name)}
                  className={`${UI.btnXs} font-mono`}
                >
                  {name === 'memory' ? t('wasm.readMemory') : `${name}()`}
                </button>
              ))}
            </div>

            {/* Args input */}
            <div className="flex items-center gap-2 px-5 py-2.5 border-b border-white/[0.06]">
              <span className="text-xs font-mono text-white/40">{t('wasm.args')}</span>
              <input
                type="text"
                value={args}
                onChange={e => setArgs(e.target.value)}
                placeholder="7, 8"
                className="flex-1 bg-transparent border-none outline-none text-sm font-mono text-white placeholder:text-white/20 [&::-webkit-search-cancel-button]:hidden [&::-webkit-clear-button]:hidden [&::-ms-clear]:hidden"
                style={{ WebkitAppearance: 'none' } as React.CSSProperties}
                inputMode="text"
              />
            </div>

            {/* Output console */}
            <div className="px-5 py-4 max-h-[400px] overflow-auto font-mono text-sm leading-relaxed">
              {output.map((line, i) => (
                <div key={i} className={`${
                  line.startsWith('✓') ? 'text-emerald-400'
                  : line.startsWith('✗') ? 'text-red-400'
                  : line.includes('→') ? 'text-[#64b5f6]'
                  : 'text-white/50'
                }`}>
                  {line}
                </div>
              ))}
              {output.length === 0 && (
                <span className="text-white/20">{t('wasm.hint')}</span>
              )}
            </div>
          </div>
        )}
    </section>
  );
}
