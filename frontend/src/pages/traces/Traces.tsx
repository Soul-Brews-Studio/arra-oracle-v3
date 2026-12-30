import { useParams } from 'react-router-dom';
import { TraceDetailPage } from './TraceDetailPage';
import { TracesList } from './TracesList';

/** /traces and /traces/:id. */
export function Traces() {
  const { id } = useParams<{ id: string }>();
  return id ? <TraceDetailPage key={id} id={id} /> : <TracesList />;
}
