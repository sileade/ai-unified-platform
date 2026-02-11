import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import api from '../services/api';

interface DashboardStats {
  totalRequests: number;
  activeProviders: number;
  avgLatency: number;
  avgQuality: number;
  totalCost: number;
  cacheHitRate: number;
  haluDetectionRate: number;
  requestsToday: number;
  costToday: number;
}

export default function DashboardScreen() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadStats = async () => {
    try {
      const data = await api.getDashboardStats();
      setStats(data);
    } catch (e) {
      console.error('Failed to load stats:', e);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadStats();
    setRefreshing(false);
  };

  useEffect(() => { loadStats(); const i = setInterval(loadStats, 30000); return () => clearInterval(i); }, []);

  return (
    <ScrollView style={s.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#818cf8" />}>
      <Text style={s.title}>🧠 AI Neural Router</Text>
      <Text style={s.subtitle}>Dashboard</Text>

      <View style={s.grid}>
        <StatCard title="Requests Today" value={stats?.requestsToday ?? '—'} icon="📊" />
        <StatCard title="Active Providers" value={stats?.activeProviders ?? '—'} icon="🔌" />
        <StatCard title="Avg Latency" value={stats ? `${stats.avgLatency}ms` : '—'} icon="⚡" />
        <StatCard title="Avg Quality" value={stats ? `${stats.avgQuality.toFixed(1)}/9` : '—'} icon="✨" />
        <StatCard title="Cost Today" value={stats ? `$${stats.costToday.toFixed(2)}` : '—'} icon="💰" />
        <StatCard title="Cache Hit Rate" value={stats ? `${(stats.cacheHitRate * 100).toFixed(0)}%` : '—'} icon="🗄️" />
        <StatCard title="Halu Detection" value={stats ? `${(stats.haluDetectionRate * 100).toFixed(1)}%` : '—'} icon="🛡️" />
        <StatCard title="Total Requests" value={stats?.totalRequests ?? '—'} icon="📈" />
      </View>
    </ScrollView>
  );
}

function StatCard({ title, value, icon }: { title: string; value: string | number; icon: string }) {
  return (
    <View style={s.card}>
      <Text style={s.cardIcon}>{icon}</Text>
      <Text style={s.cardValue}>{value}</Text>
      <Text style={s.cardTitle}>{title}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 16 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#f1f5f9', textAlign: 'center', marginTop: 8 },
  subtitle: { fontSize: 16, color: '#94a3b8', textAlign: 'center', marginBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '48%', backgroundColor: '#1e293b', borderRadius: 12, padding: 16, marginBottom: 12, alignItems: 'center' },
  cardIcon: { fontSize: 24, marginBottom: 8 },
  cardValue: { fontSize: 22, fontWeight: 'bold', color: '#f1f5f9' },
  cardTitle: { fontSize: 12, color: '#94a3b8', marginTop: 4, textAlign: 'center' },
});
