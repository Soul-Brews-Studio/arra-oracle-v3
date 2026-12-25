import { Component, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PageShell, loadAgain, useT } from '@ui-oracle/shared-ui';
import { Failed } from './Failed';

/** A page that throws while it is drawn becomes a card with the reason. Without this React takes all of Studio down, menu included. Going to any page tries again. */
export function PageBoundary({ children }: { children: ReactNode }) {
  return <Catch visit={useLocation().key}>{children}</Catch>;
}

interface Props { visit: string; children: ReactNode }
interface State { visit: string; error: unknown; failed: boolean }

class Catch extends Component<Props, State> {
  state: State = { visit: this.props.visit, error: null, failed: false };
  static getDerivedStateFromProps({ visit }: Props, state: State): State | null { return visit === state.visit ? null : { visit, error: null, failed: false }; }
  static getDerivedStateFromError(error: unknown): Partial<State> { return { error, failed: true }; }
  componentDidCatch(error: unknown): void { console.error('a page could not be drawn:', error); }
  render() { return this.state.failed ? <PageFailed error={this.state.error} /> : this.props.children; }
}

function PageFailed({ error }: { error: unknown }) {
  return <PageShell width="reading" className="mt-6"><Failed title={useT()('state.pageFailed')} error={error} onRetry={loadAgain} /></PageShell>;
}
