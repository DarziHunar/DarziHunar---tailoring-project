import React, { useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { C } from '../theme/colors';

// Collection is a locally bundled 2×2 catalogue. Crop a panel with a fixed-aspect viewport.
export function LookPhoto({
  tile,
  label,
  detail = false,
}: {
  tile: number;
  label: string;
  detail?: boolean;
}) {
  const [state, set] = useState<'loading' | 'ready' | 'error'>('loading');
  return (
    <View
      style={{
        width: '100%',
        maxWidth: detail ? 365 : 165,
        alignSelf: 'center',
        aspectRatio: 4 / 5,
        overflow: 'hidden',
        borderRadius: 18,
        backgroundColor: '#efd6b7',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {state === 'loading' && <ActivityIndicator color={C.wine} />}
      {state === 'error' ? (
        <Text style={{ color: C.wine, fontWeight: '700', padding: 16 }}>{label} · Photo unavailable</Text>
      ) : (
        <Image
          accessibilityLabel={label}
          onLoad={() => set('ready')}
          onError={() => set('error')}
          source={
            tile < 0
              ? require('../../assets/images/atelier.png')
              : require('../../assets/images/collection.png')
          }
          resizeMode="cover"
          style={
            tile < 0
              ? { position: 'absolute', height: '100%', width: '100%' }
              : {
                  position: 'absolute',
                  width: '200%',
                  height: '200%',
                  left: tile % 2 ? '-100%' : '0%',
                  top: tile >= 2 ? '-100%' : '0%',
                }
          }
        />
      )}
    </View>
  );
}
