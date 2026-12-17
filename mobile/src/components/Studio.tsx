import React, { useState } from 'react';
import { View, Text, Pressable, Modal, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { bodyModel, studioHtml } from './bodyModel';
import { C } from '../theme/colors';
import type { MeasurementProfile } from '../services/measurementsService';
export const optionalBody = [
  'height',
  'shoulder',
  'chest',
  'hip',
  'neck',
  'armLength',
  'bicep',
  'wrist',
  'inseam',
  'thigh',
  'legLength',
];
export function convert(values: Record<string, string>, factor: number) {
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [
      k,
      v && Number.isFinite(+v) ? String(+(+v * factor).toFixed(5)) : v,
    ]),
  );
}
export function Studio({
  profiles = [],
  initial,
  edit,
  draft,
  readonly = false,
}: {
  readonly?: boolean;
  profiles?: MeasurementProfile[];
  initial?: MeasurementProfile;
  edit?: (p: MeasurementProfile) => void;
  draft?: Pick<MeasurementProfile, 'measurements' | 'garmentType'> & { unit: 'cm' | 'in' };
}) {
  const [open, setOpen] = useState(false),
    [id, select] = useState(initial?.id),
    [key, regen] = useState(0);
  const saved = profiles.find((p) => p.id === id) ?? initial;
  const p = draft ?? saved;
  if (!p) return null;
  const valid = Object.values(p.measurements).some((v) => v > 0 && Number.isFinite(v));
  const model = open ? bodyModel(p.measurements, p.unit, p.garmentType) : null;
  const html = model ? studioHtml(model) : '';
  const revision = key + ':' + p.garmentType + ':' + p.unit + ':' + JSON.stringify(p.measurements);
  return (
    <>
      <Pressable
        disabled={!valid}
        onPress={() => {
          select(initial?.id);
          setOpen(true);
        }}
        style={{
          padding: 14,
          marginTop: 14,
          borderRadius: 12,
          backgroundColor: C.wine,
          opacity: valid ? 1 : 0.5,
        }}
      >
        <Text style={{ color: 'white', fontWeight: '700', textAlign: 'center' }}>
          Preview proportions · 360°
        </Text>
      </Pressable>
      {open && (
        <Modal animationType="slide" onRequestClose={() => setOpen(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
            <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 20, fontWeight: '800', color: C.wine }}>Measurement studio</Text>
              <Pressable hitSlop={10} onPress={() => setOpen(false)}>
                <Text>Close</Text>
              </Pressable>
            </View>
            {!!profiles.length && (
              <View style={{ height: 48 }}>
                <ScrollView horizontal>
                  {profiles.map((q) => (
                    <Pressable
                      key={q.id}
                      onPress={() => select(q.id)}
                      style={{
                        padding: 11,
                        marginHorizontal: 5,
                        borderRadius: 22,
                        backgroundColor: q.id === id ? C.cream : C.card,
                      }}
                    >
                      <Text>{q.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            <Text style={{ padding: 10, textAlign: 'center', color: C.muted }}>
              {p.garmentType} · Drag to turn or pan · Pinch to zoom
            </Text>
            {Platform.OS === 'web' ? (
              <iframe
                key={revision}
                sandbox="allow-scripts"
                title="3D proportions"
                srcDoc={html}
                style={{ flex: 1, border: 0 }}
              />
            ) : (
              <WebView
                key={revision}
                originWhitelist={['*']}
                source={{ html }}
                scrollEnabled={false}
                startInLoadingState
                renderLoading={() => <ActivityIndicator color={C.wine} />}
                allowFileAccess={false}
              />
            )}
            <View style={{ padding: 16, gap: 12 }}>
              <ScrollView style={{ maxHeight: 92 }}>
                {!!model?.limited.length && (
                  <Text style={{ fontWeight: '700', color: C.wine }}>
                    Check units · Preview adjusted {model.limited.join(', ')}. Saved values are unchanged.
                  </Text>
                )}
                {!!model?.estimated.length && (
                  <Text style={{ color: C.muted }}>
                    Estimated ·{' '}
                    {model.estimated
                      .join(', ')
                      .replace(/([A-Z])/g, ' $1')
                      .toLowerCase()}
                  </Text>
                )}
                <Text style={{ color: C.muted }}>
                  Approximate proportions only. The outline cannot predict fabric drape or final fit.
                </Text>
              </ScrollView>
              <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
                <Pressable
                  onPress={() => {
                    setOpen(false);
                    if (saved) edit?.(saved);
                  }}
                  style={{ padding: 10 }}
                >
                  <Text>{readonly ? 'Back to order' : 'Edit measurements'}</Text>
                </Pressable>
                <Pressable style={{ padding: 10 }} onPress={() => regen(key + 1)}>
                  <Text style={{ fontWeight: '800', color: C.wine }}>Regenerate</Text>
                </Pressable>
              </View>
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}
