import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import api from '../services/api';

export default function ProvidersScreen() {
  const [providers, setProviders] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try { setProviders(await api.getProviders()); } catch (e) { console.error(e); }
  };
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const toggle = async (id: number, active: boolean) => {
    await api.toggleProvider(id, !active); load();
  };

  useEffect(() => { load(); }, []);

  return (
    <View style={s.container}>
      <Text style={s.title}>🔌 Providers</Text>
      <FlatList
        data={providers}
        keyExtractor={(item) => String(item.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#818cf8" />}
        renderItem={({ item }) => (
          <View style={s.card}>
            <View style={s.row}>
              <View style={[s.dot, { backgroundColor: item.isActive ? '#22c55e' : '#ef4444' }]} />
              <Text style={s.name}>{item.name}</Text>
              <Text style={s.type}>{item.type}</Text>
            </View>
            <View style={s.row}>
              <Text style={s.stat}>⚡ {item.avgLatency || 0}ms</Text>
              <Text style={s.stat}>✨ {(item.healthScore || 0).toFixed(1)}</Text>
              <Text style={s.stat}>📊 {item.totalRequests || 0}</Text>
            </View>
            <View style={s.models}>
              {(item.models || []).slice(0, 3).map((m: string) => (
                <Text key={m} style={s.model}>{m}</Text>
              ))}
            </View>
            <TouchableOpacity style={[s.btn, item.isActive ? s.btnDanger : s.btnSuccess]} onPress={() => toggle(item.id, item.isActive)}>
              <Text style={s.btnText}>{item.isActive ? 'Disable' : 'Enable'}</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 16 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#f1f5f9', marginBottom: 16 },
  card: { backgroundColor: '#1e293b', borderRadius: 12, padding: 16, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  name: { fontSize: 16, fontWeight: 'bold', color: '#f1f5f9', flex: 1 },
  type: { fontSize: 12, color: '#818cf8', backgroundColor: '#312e81', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  stat: { fontSize: 12, color: '#94a3b8', marginRight: 12 },
  models: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  model: { fontSize: 11, color: '#67e8f9', backgroundColor: '#164e63', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginRight: 4, marginBottom: 4 },
  btn: { paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  btnSuccess: { backgroundColor: '#166534' },
  btnDanger: { backgroundColor: '#991b1b' },
  btnText: { color: '#f1f5f9', fontWeight: 'bold' },
});
