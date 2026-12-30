import { UI } from '@ui-oracle/shared-ui';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { DashboardGrowth } from '../../api/oracle';

/** The daily searches and documents line chart; nothing when the server has no growth data yet. */
export function ActivityGrowth({ growth }: { growth: DashboardGrowth | null }) {
  if (!growth || growth.data.length === 0) return null;
  return (
    <div className={`${UI.card} mb-8`}>
      <h2 className="text-lg font-semibold text-text-primary mb-0">Daily Activity</h2>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={growth.data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="date"
            stroke="#666"
            fontSize={12}
            tickFormatter={(value) => {
              const date = new Date(value);
              return date.toLocaleDateString('en-US', { weekday: 'short' });
            }}
          />
          <YAxis stroke="#666" fontSize={12} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#1a1a2e',
              border: '1px solid #2a2a3a',
              borderRadius: '8px',
              color: '#e0e0e0'
            }}
          />
          <Legend />
          <Line type="monotone" dataKey="searches" stroke="#a78bfa" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="documents" stroke="#fbbf24" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
