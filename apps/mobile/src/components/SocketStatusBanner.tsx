import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { forceCycleChaosSocket, getChaosSocket } from '../lib/socket';
import { colors } from '../theme/colors';

export function SocketStatusBanner() {
  const insets = useSafeAreaInsets();
  const [disconnected, setDisconnected] = useState(false);

  useEffect(() => {
    const socket = getChaosSocket();
    let hadConnected = socket.connected;

    const onConnect = () => {
      hadConnected = true;
      setDisconnected(false);
    };
    const onDisconnect = () => {
      if (hadConnected) {
        setDisconnected(true);
      }
    };
    const onError = () => {
      if (hadConnected) {
        setDisconnected(true);
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onError);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onError);
    };
  }, []);

  if (!disconnected) return null;

  return (
    <Pressable
      onPress={() => forceCycleChaosSocket()}
      style={[styles.bar, { top: Math.max(insets.top + 6, 12) }]}
    >
      <Ionicons name="cloud-offline-outline" size={16} color="#101014" />
      <Text style={styles.text}>Reconnecting to CHAOS Server… Tap to retry</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 995,
    backgroundColor: '#F59E0B',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FDE047',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 10,
  },
  text: {
    color: '#101014',
    fontSize: 12,
    fontWeight: '900',
  },
});
