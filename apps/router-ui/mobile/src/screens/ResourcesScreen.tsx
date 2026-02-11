import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, StyleSheet } from 'react-native';
import api from '../services/api';

export default function ResourcesScreen() {
  const [metrics, setMetrics] = useState<any>(null);
  const [autopilot, setAutopilot] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const [m, a] = await Promise.all([api.getResourceMetrics(), api.getAutopilotStatus()]);
      setMetrics(m);
      setAutopilot(a);
    } catch (e) { console.error(e); }
  };
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const toggleAP = async () => {
    await api.toggleAutopilot(!autopilot?.enabled);
    load();
  };

  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i); }, []);

  return (
    <ScrollView style={s.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#818cf8" />}>
      <Text style={s.title}>📊 Resources</Text>

      <View style={s.card}>
        <Text style={s.cardTitle}>AI Autopilot</Text>
        <View style={s.row}>
          <View style={[s.dot, { backgroundColor: autopilot?.enabled ? '#22c55e' : '#ef4444' }]} />
          <Text style={s.status}>{autopilot?.enabled ? 'Active' : 'Inactive'}</Text>
        </View>
        {autopilot?.lastAction && <Text style={s.meta}>Last: {autopilot.lastAction}</Text>}
        <TouchableOpacity style={[s.btn, autopilot?.enabled ? s.btnDanger : s.btnSuccess]} onPress={toggleAP}>
          <Text style={s.btnText}>{autopilot?.enabled ? 'Stop Autopilot' : 'Start Autopilot'}</Text>
        </TouchableOpacity>
      </View>

      <View style={s.grid}>
        <MetricCard label="CPU" value={metrics?.cpu ? `${metrics.cpu.toFixed(0)}%` : '—'} warn={metrics?.cpu > 80} />
        <MetricCard label="RAM" value={metrics?.ram ? `${metrics.ram.toFixed(0)}%` : '—'} warn={metrics?.ram > 80} />
        <MetricCard label="GPU" value={metrics?.gpu ? `${metrics.gpu.toFixed(0)}%` : '—'} warn={metrics?.gpu > 90} />
        <MetricCard label="VRAM" value={metrics?.vram ? `${metrics.vram.toFixed(0)}%` : '—'} warn={metrics?.vram > 85} />
        <MetricCard label="Disk" value={metrics?.disk ? `${metrics.disk.toFixed(0)}%` : '—'} warn={metrics?.disk > 90} />
        <MetricCard label="Network" value={metrics?.networkLatency ? `${metrics.networkLatency}ms` : '—'} warn={metrics?.networkLatency > 200} />
      </View>

      {metrics?.localModels && (
        <View style={s.card}>
          <Text style={s.cardTitle}>Local AI Models</Text>
          {metrics.localModels.map((m: any, i: number) => (
            <View key={i} style={s.modelRow}>
              <Text style={s.modelName}>{m.name}</Text>
              <Text style={s.modelMeta}>RAM: {m.ramMb}MB | VRAM: {m.vramMb}MB</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function MetricCard({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={[s.metricCard, warn && s.metricWarn]}>
      <Text style={s.metricValue}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 16 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#f1f5f9', marginBottom: 16 },
  card: { backgroundColor: '#1e293b', borderRadius: 12, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#f1f5f9', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  status: { color: '#f1f5f9', fontSize: 14 },
  meta: { color: '#94a3b8', fontSize: 12, marginBottom: 8 },
  btn: { paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 4 },
  btnSuccess: { backgroundColor: '#166534' },
  btnDanger: { backgroundColor: '#991b1b' },
  btnText: { color: '#f1f5f9', fontWeight: 'bold' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  metricCard: { width: '31%', backgroundColor: '#1e293b', borderRadius: 10, padding: 12, marginBottom: 10, alignItems: 'center' },
  metricWarn: { borderWidth: 1, borderColor: '#f59e0b' },
  metricValue: { fontSize: 20, fontWeight: 'bold', color: '#f1f5f9' },
  metricLabel: { fontSize: 11, color: '#94a3b8', marginTop: 4 },
  modelRow: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#334155' },
  modelName: { color: '#f1f5f9', fontSize: 14, fontWeight: '600' },
  modelMeta: { color: '#94a3b8', fontSize: 11, marginTop: 2 },
});
