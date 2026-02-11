import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import api from '../services/api';

export default function SettingsScreen() {
  const [serverUrl, setServerUrl] = useState('http://localhost:5000');
  const [apiKey, setApiKey] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [connected, setConnected] = useState(false);

  const connect = async () => {
    try {
      api.configure({ baseUrl: serverUrl, apiKey: apiKey || undefined, tenantId: tenantId || undefined });
      await api.getDashboardStats();
      setConnected(true);
      Alert.alert('Connected', 'Successfully connected to AI Neural Router');
    } catch (e: any) {
      setConnected(false);
      Alert.alert('Connection Failed', e.message);
    }
  };

  return (
    <ScrollView style={s.container}>
      <Text style={s.title}>⚙️ Settings</Text>

      <View style={s.card}>
        <Text style={s.cardTitle}>Server Connection</Text>
        <View style={s.row}>
          <View style={[s.dot, { backgroundColor: connected ? '#22c55e' : '#ef4444' }]} />
          <Text style={s.status}>{connected ? 'Connected' : 'Not connected'}</Text>
        </View>

        <Text style={s.label}>Server URL</Text>
        <TextInput style={s.input} value={serverUrl} onChangeText={setServerUrl} placeholder="http://localhost:5000" placeholderTextColor="#64748b" autoCapitalize="none" />

        <Text style={s.label}>API Key (optional)</Text>
        <TextInput style={s.input} value={apiKey} onChangeText={setApiKey} placeholder="sk-..." placeholderTextColor="#64748b" secureTextEntry autoCapitalize="none" />

        <Text style={s.label}>Tenant ID (optional)</Text>
        <TextInput style={s.input} value={tenantId} onChangeText={setTenantId} placeholder="tenant-123" placeholderTextColor="#64748b" autoCapitalize="none" />

        <TouchableOpacity style={s.btn} onPress={connect}>
          <Text style={s.btnText}>Connect</Text>
        </TouchableOpacity>
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>About</Text>
        <InfoRow label="App Version" value="3.0.0" />
        <InfoRow label="Platform" value="React Native + Expo" />
        <InfoRow label="API" value="tRPC + GraphQL" />
        <InfoRow label="License" value="MIT" />
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>Quick Actions</Text>
        <ActionButton label="🔍 Trigger Discovery Scan" onPress={() => api.triggerScan().then(() => Alert.alert('Done', 'Scan triggered'))} />
        <ActionButton label="🧠 Toggle Autopilot" onPress={() => api.toggleAutopilot(true).then(() => Alert.alert('Done', 'Autopilot toggled'))} />
      </View>
    </ScrollView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.infoRow}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value}</Text>
    </View>
  );
}

function ActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.actionBtn} onPress={onPress}>
      <Text style={s.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 16 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#f1f5f9', marginBottom: 16 },
  card: { backgroundColor: '#1e293b', borderRadius: 12, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#f1f5f9', marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  status: { color: '#f1f5f9', fontSize: 14 },
  label: { color: '#94a3b8', fontSize: 12, marginBottom: 4, marginTop: 8 },
  input: { backgroundColor: '#0f172a', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: '#f1f5f9', fontSize: 14, borderWidth: 1, borderColor: '#334155' },
  btn: { backgroundColor: '#6366f1', paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#334155' },
  infoLabel: { color: '#94a3b8', fontSize: 13 },
  infoValue: { color: '#f1f5f9', fontSize: 13, fontWeight: '600' },
  actionBtn: { backgroundColor: '#312e81', paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginBottom: 8 },
  actionText: { color: '#c7d2fe', fontWeight: '600', fontSize: 14 },
});
