import React, { useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import api from '../services/api';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  model?: string;
  latency?: number;
  quality?: number;
}

export default function ChatScreen() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const flatListRef = useRef<FlatList>(null);

  const send = async () => {
    if (!input.trim() || loading) return;
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: input.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const result = await api.routeRequest({ prompt: userMsg.content });
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: result.response || 'No response',
        provider: result.provider,
        model: result.model,
        latency: result.latency,
        quality: result.qualityScore,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (e: any) {
      setMessages((prev) => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: `Error: ${e.message}` }]);
    }
    setLoading(false);
    setTimeout(() => flatListRef.current?.scrollToEnd(), 100);
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Text style={s.title}>💬 AI Chat</Text>
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        style={s.list}
        renderItem={({ item }) => (
          <View style={[s.msg, item.role === 'user' ? s.userMsg : s.aiMsg]}>
            <Text style={s.msgText}>{item.content}</Text>
            {item.provider && (
              <View style={s.meta}>
                <Text style={s.metaText}>🔌 {item.provider}</Text>
                <Text style={s.metaText}>🤖 {item.model}</Text>
                {item.latency && <Text style={s.metaText}>⚡ {item.latency}ms</Text>}
                {item.quality && <Text style={s.metaText}>✨ {item.quality.toFixed(1)}</Text>}
              </View>
            )}
          </View>
        )}
      />
      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask anything..."
          placeholderTextColor="#64748b"
          multiline
          onSubmitEditing={send}
        />
        <TouchableOpacity style={[s.sendBtn, loading && s.sendBtnDisabled]} onPress={send} disabled={loading}>
          <Text style={s.sendText}>{loading ? '...' : '→'}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#f1f5f9', padding: 16 },
  list: { flex: 1, paddingHorizontal: 16 },
  msg: { maxWidth: '85%', borderRadius: 12, padding: 12, marginBottom: 8 },
  userMsg: { alignSelf: 'flex-end', backgroundColor: '#312e81' },
  aiMsg: { alignSelf: 'flex-start', backgroundColor: '#1e293b' },
  msgText: { color: '#f1f5f9', fontSize: 14, lineHeight: 20 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, gap: 8 },
  metaText: { fontSize: 10, color: '#94a3b8' },
  inputRow: { flexDirection: 'row', padding: 12, borderTopWidth: 1, borderTopColor: '#1e293b' },
  input: { flex: 1, backgroundColor: '#1e293b', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, color: '#f1f5f9', fontSize: 14, maxHeight: 100 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6366f1', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  sendBtnDisabled: { backgroundColor: '#4338ca', opacity: 0.5 },
  sendText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
});
