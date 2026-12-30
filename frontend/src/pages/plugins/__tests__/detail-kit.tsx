/** The plugin page as a person opens it (/plugins/:name), drawn from the catalog the tests seeded (deps-kit). */
import { Route, Routes } from 'react-router-dom';
import { render } from '../../../plugins/__tests__/deps-kit';
import { PluginDetail } from '../PluginDetail';

export { hangUp, part, plugin, seed, text } from '../../../plugins/__tests__/deps-kit';

export const detail = (name: string): string =>
  render(<Routes><Route path="plugins/:name" element={<PluginDetail />} /></Routes>, `/plugins/${name}`);
