import { useParams } from 'react-router-dom';
import { TraceDetail } from './traces/TraceDetail';
import { TraceList } from './traces/TraceList';

/** /traces lists the traces of the space, /traces/:id shows one. The views live in ./traces/. */
export function Traces() {
  const { id } = useParams<{ id: string }>();
  return id ? <TraceDetail id={id} /> : <TraceList />;
}
