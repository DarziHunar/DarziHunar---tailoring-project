import React, { useState } from 'react';
import {
  TextInput,
  KeyboardAvoidingView,
  View,
  Text,
  Pressable,
  Modal,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { bodyModel, studioHtml } from './bodyModel';
import { C } from '../theme/colors';
import type { MeasurementProfile } from '../services/measurementsService';
import { chart, example, guidance, matching, type Draft } from './fitGuide';
import { type Look, swatches } from './bodyModel';
import { useReducedMotion } from 'react-native-reanimated';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
function FitHelp({
  source,
  profile,
  fields,
  size,
  fit,
  onAdjust,
}: {
  source: Draft;
  profile?: MeasurementProfile;
  fields: string[];
  size: string;
  fit?: string | null;
  onAdjust: () => void;
}) {
  const { accessToken } = useAuth();
  const [busy, wait] = useState(false);
  const [answer, set] = useState('');
  const missing = fields.filter((k) => !(profile?.measurements[k] && profile.measurements[k] > 0));
  async function ask() {
    if (!accessToken || busy) return;
    wait(true);
    set('');
    try {
      const { suggestion } = await apiRequest<{ suggestion: string }>('/ai/fit-advice', {
        method: 'POST',
        token: accessToken,
        body: {
          audience: source.audience,
          garment: source.garmentType,
          fit: ['Slim fit', 'Relaxed fit', 'Regular fit'].includes(fit || '') ? fit : 'Custom',
          sample: size || 'UNSET',
          saved: !!profile,
          missing,
        },
      });
      if (suggestion === 'PROFILE' && profile)
        set(
          'Review ' +
            profile.name +
            ' first. It covers the required fields. Check that your fit is still current.',
        );
      else if (suggestion === 'SAMPLE' && size)
        set('Adjust sample ' + size + ' to your own measurements before using it.');
      else if (missing.includes(suggestion))
        set(
          'Check ' +
            suggestion.replace(/([A-Z])/g, ' $1').toLowerCase() +
            ' first. ' +
            (guidance[suggestion] || 'Measure the desired garment length with a flexible tape.'),
        );
      else set('Verify the garment measurements in Customized before using a sample.');
    } catch {
      set('Guidance is unavailable. You can still choose a saved profile or enter your own dimensions.');
    } finally {
      wait(false);
    }
  }
  return (
    <View>
      <Pressable disabled={busy} onPress={ask} accessibilityRole="button" style={{ paddingVertical: 6 }}>
        <Text style={{ fontWeight: '700', color: C.wine }}>
          {busy ? 'Checking fit…' : '✦  Ask Darzi about fit'}
        </Text>
      </Pressable>
      {!!answer && (
        <Pressable onPress={onAdjust} style={{ backgroundColor: C.cream, padding: 9, borderRadius: 12 }}>
          <Text style={{ color: C.text, fontSize: 12 }}>{answer} Review →</Text>
        </Pressable>
      )}
    </View>
  );
}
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
type Props = {
  profiles?: MeasurementProfile[];
  initial?: MeasurementProfile;
  draft?: Draft;
  readonly?: boolean;
  styleName?: string;
  look?: Look;
  fields?: string[];
  edit?: (p: MeasurementProfile) => void;
  apply?: (values: Record<string, string>, unit: Draft['unit'], id?: number) => void;
};
const toText = (m: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(m)
      .filter(([, v]) => v > 0 && Number.isFinite(v))
      .map(([k, v]) => [k, String(v)]),
  );
function Choice({ label, active, press }: { label: string; active: boolean; press: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={press}
      style={{
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 40,
        paddingHorizontal: 12,
        borderRadius: 15,
        backgroundColor: active ? C.wine : C.cream,
      }}
    >
      <Text style={{ color: active ? 'white' : C.wine, fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
export function Colours({ value, select }: { value?: string | null; select: (v: string) => void }) {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap', paddingVertical: 6 }}
    >
      {Object.entries(swatches).map(([name, rgb]) => (
        <Pressable
          key={name}
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityState={{ selected: value === name }}
          onPress={() => select(name)}
          style={{
            padding: 4,
            borderColor: value === name ? C.wine : 'transparent',
            borderWidth: 1.5,
            borderRadius: 24,
          }}
        >
          <View
            style={{ width: 30, height: 30, borderRadius: 16, backgroundColor: 'rgb(' + rgb.join(',') + ')' }}
          />
        </Pressable>
      ))}
    </View>
  );
}
export function Studio(props: Props) {
  const [open, set] = useState(false);
  const source = props.draft ?? props.initial;
  if (!source) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => set(true)}
        style={({ pressed }) => ({
          backgroundColor: C.wine,
          opacity: pressed ? 0.78 : 1,
          borderRadius: 16,
          marginTop: 14,
          padding: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        })}
      >
        <Icon name="rotate-3d-variant" size={25} color="white" />
        <Text style={{ fontWeight: '700', color: 'white', flex: 1 }}>
          {props.readonly ? 'View this item in 360°' : 'Open 360° fit studio'}
        </Text>
        <Icon name="arrow-top-right" size={18} color="white" />
      </Pressable>
      {open && <Session {...props} source={source} close={() => set(false)} />}
    </>
  );
}
function Session({
  source,
  initial,
  profiles = [],
  look = {},
  apply,
  edit,
  fields,
  styleName,
  readonly,
  close,
}: Props & { source: Draft; close: () => void }) {
  const reduced = useReducedMotion();
  const keys = fields ?? Object.keys(source.measurements);
  const best = matching(source, profiles, keys);
  const [mode, modeSet] = useState<'Suggested' | 'Customized'>(
    readonly || initial || Object.values(source.measurements).some((v) => v > 0) ? 'Customized' : 'Suggested',
  );
  const [picked, pick] = useState<MeasurementProfile | undefined>(initial ?? best[0]);
  const [target, setTarget] = useState(initial);
  const [size, choose] = useState(chart.includes(look.sizeLabel || '') ? look.sizeLabel! : '');
  const [unit, setUnit] = useState(source.unit);
  const [values, setValues] = useState(() => toText(source.measurements));
  const [editor, show] = useState(false);
  const [current, focus] = useState('height');
  const [sampleUsed, flag] = useState(false);
  const [details, expand] = useState(false);
  const [version, regen] = useState(0);
  const [colour, setColour] = useState(look.garmentColor || 'Burgundy');
  const suggested = mode === 'Suggested';
  const sample = suggested && !picked;
  const shown = suggested ? toText(picked?.measurements ?? example(source, size, keys)) : values;
  const shownUnit = suggested ? 'cm' : unit;
  const bad = Object.values(shown).some(
    (v) => v !== '' && (!Number.isFinite(+v) || +v <= 0 || +v * (shownUnit === 'in' ? 2.54 : 1) > 500),
  );
  const valid = !bad && Object.values(shown).some((v) => +v > 0);
  const measurements = Object.fromEntries(
    Object.entries(shown)
      .filter(([, v]) => +v > 0)
      .map(([k, v]) => [k, +v]),
  );
  const model = bodyModel(measurements, shownUnit, source.garmentType, source.audience, styleName, {
    ...look,
    garmentColor: colour,
  });
  const html = editor ? '' : studioHtml(model);
  const customize = () => {
    if (suggested && valid) {
      setValues(shown);
      setUnit(shownUnit);
      flag(sample);
      setTarget(picked ?? initial);
    }
    modeSet('Customized');
    show(true);
    expand(false);
  };
  const label = styleName || source.garmentType;
  const inputKeys = [
    ...new Set([
      ...keys,
      ...Object.keys(values),
      ...optionalBody.filter((k) => !(k === 'chest' && keys.includes('bust'))),
    ]),
  ];
  const title = source.audience ? source.audience[0] + source.audience.slice(1).toLowerCase() : 'Measurement';
  return (
    <Modal animationType={reduced ? 'none' : 'slide'} onRequestClose={() => (editor ? show(false) : close())}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ padding: 14, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.gold, fontSize: 11, letterSpacing: 1.6, fontWeight: '800' }}>
                  {title.toUpperCase()} / 360°
                </Text>
                <Text style={{ fontSize: 19, color: C.wine, fontWeight: '800' }}>{label}</Text>
              </View>
              <Pressable onPress={close} hitSlop={12}>
                <Text style={{ color: C.wine, fontWeight: '700' }}>Close</Text>
              </Pressable>
            </View>
            {!readonly && (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['Suggested', 'Customized'] as const).map((x) => (
                  <Choice
                    key={x}
                    label={x}
                    active={mode === x}
                    press={() => {
                      if (x === 'Customized' && suggested && !Object.keys(values).length && valid) {
                        customize();
                        return;
                      }
                      modeSet(x);
                      show(false);
                      expand(false);
                    }}
                  />
                ))}
              </View>
            )}
            {!suggested && sampleUsed && (
              <Text style={{ color: C.wine, fontWeight: '700', fontSize: 12 }}>
                Sample measurements · Check before applying
              </Text>
            )}
            {suggested && (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6 }}
                >
                  {best.map((q) => (
                    <Choice label={q.name} key={q.id} active={picked?.id === q.id} press={() => pick(q)} />
                  ))}
                  {!!source.audience &&
                    chart.map((x) => (
                      <Choice
                        label={x}
                        key={x}
                        active={sample && size === x}
                        press={() => {
                          choose(x);
                          pick(undefined);
                        }}
                      />
                    ))}
                </ScrollView>
                <Text style={{ color: C.muted, fontSize: 12 }}>
                  {picked
                    ? 'Matching saved profile · ' + picked.name
                    : !source.audience
                      ? 'Choose a group in your profile to unlock sample sizes.'
                      : size
                        ? 'Estimated sample ' + size + ' · Check every value before use.'
                        : 'Choose an illustrative size or enter your own dimensions.'}
                </Text>
                {!!source.audience && (
                  <FitHelp
                    key={(picked?.id ?? 'none') + '-' + size}
                    source={source}
                    fields={keys}
                    profile={picked}
                    size={sample ? size : ''}
                    fit={look.sizeLabel}
                    onAdjust={customize}
                  />
                )}
              </>
            )}
            <Text numberOfLines={2} style={{ color: C.muted, fontSize: 12 }}>
              {[look.designType, look.fabric, look.garmentColor || colour + ' preview', 'Drag to rotate']
                .filter(Boolean)
                .join('  ·  ')}
            </Text>
          </View>
          {editor ? (
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 10 }}>
              <Text style={{ color: C.wine, fontWeight: '800' }}>Adjust dimensions</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['cm', 'in'] as const).map((x) => (
                  <Choice
                    label={x}
                    key={x}
                    active={x === unit}
                    press={() => {
                      if (x !== unit && !bad) {
                        setValues(convert(values, x === 'cm' ? 2.54 : 1 / 2.54));
                        setUnit(x);
                      }
                    }}
                  />
                ))}
              </View>
              <Text style={{ color: C.muted }}>
                {guidance[current] ||
                  'Use a flexible tape. For lengths, measure from the garment’s starting seam to the hem.'}
              </Text>
              {inputKeys.map((k) => (
                <View key={k} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ flex: 1, color: C.text, textTransform: 'capitalize' }}>
                    {k.replace(/([A-Z])/g, ' $1')}
                    {!keys.includes(k) ? ' · optional' : ''}
                  </Text>
                  <TextInput
                    accessibilityLabel={k + ' in ' + unit}
                    value={values[k] ?? ''}
                    keyboardType="decimal-pad"
                    placeholder={unit}
                    onFocus={() => focus(k)}
                    onChangeText={(v) =>
                      setValues((old) => ({ ...old, [k]: v.replace(',', '.').replace(/[^.0-9]/g, '') }))
                    }
                    style={{
                      width: 112,
                      padding: 11,
                      borderWidth: 1,
                      borderColor: C.border,
                      backgroundColor: 'white',
                      borderRadius: 11,
                      color: C.text,
                    }}
                  />
                </View>
              ))}
            </ScrollView>
          ) : !valid && !readonly ? (
            <View
              style={{
                flex: 1,
                padding: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: C.cream,
                gap: 12,
              }}
            >
              <Icon name="tape-measure" size={38} color={C.wine} />
              <Text style={{ fontSize: 18, color: C.wine, fontWeight: '700', textAlign: 'center' }}>
                Start with your fit
              </Text>
              <Text style={{ color: C.muted, lineHeight: 19, textAlign: 'center' }}>
                Select a saved profile or sample size, or enter your own dimensions to see the garment.
              </Text>
            </View>
          ) : Platform.OS === 'web' ? (
            <iframe
              key={version}
              sandbox="allow-scripts"
              title="360° garment"
              srcDoc={html}
              style={{ flex: 1, border: 0 }}
            />
          ) : (
            <WebView
              key={version}
              originWhitelist={['*']}
              source={{ html }}
              scrollEnabled={false}
              startInLoadingState
              renderLoading={() => <ActivityIndicator color={C.wine} />}
              allowFileAccess={false}
            />
          )}
          <View style={{ padding: 13, gap: 7 }}>
            {bad ? (
              <Text style={{ color: '#9F2222' }}>Use positive numbers up to 500 cm.</Text>
            ) : (
              !editor && (
                <>
                  <Pressable onPress={() => expand(!details)}>
                    <Text style={{ fontWeight: '700', color: C.wine }}>
                      {details
                        ? 'Hide details −'
                        : model.limited.length
                          ? 'Check units and adjustments +'
                          : 'Measurements and estimates +'}
                    </Text>
                  </Pressable>
                  {details && (
                    <ScrollView style={{ maxHeight: 116 }}>
                      {!look.garmentColor && !readonly && <Colours value={colour} select={setColour} />}
                      <Text>
                        {Object.entries(shown)
                          .filter(([, v]) => v)
                          .map(([k, v]) => k + ' ' + v + ' ' + shownUnit)
                          .join(' · ')}
                      </Text>
                      <Text style={{ color: C.muted }}>Estimated · {model.estimated.join(', ')}</Text>
                      {!!model.limited.length && <Text>Preview limited · {model.limited.join(', ')}</Text>}
                    </ScrollView>
                  )}
                  <Text style={{ color: C.muted, fontSize: 12 }}>
                    Approximate style and fit. Missing dimensions are estimated.
                  </Text>
                </>
              )
            )}
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {readonly ? (
                <Choice label="Back to order" active press={close} />
              ) : editor ? (
                <Choice
                  label="Update preview"
                  active
                  press={() => {
                    if (!bad) {
                      regen(version + 1);
                      show(false);
                    }
                  }}
                />
              ) : (
                <>
                  <Choice
                    label={
                      suggested
                        ? picked
                          ? 'Adjust profile'
                          : valid
                            ? 'Adjust sample'
                            : 'Enter dimensions'
                        : 'Edit dimensions'
                    }
                    active={false}
                    press={customize}
                  />
                  {valid && apply && !sample && (
                    <Choice
                      label={sampleUsed && !suggested ? 'Use checked values' : 'Use in form'}
                      active
                      press={() => {
                        apply(shown, shownUnit, suggested ? picked?.id : undefined);
                        close();
                      }}
                    />
                  )}
                  {valid && edit && initial && !sample && (
                    <Choice
                      label="Review & save"
                      active
                      press={() => {
                        edit({
                          ...((suggested ? picked : target) ?? initial),
                          measurements: Object.fromEntries(
                            Object.entries(measurements).map(([k, n]) => [
                              k,
                              n * (shownUnit === 'in' ? 2.54 : 1),
                            ]),
                          ),
                        });
                        close();
                      }}
                    />
                  )}
                </>
              )}
              {!editor && (
                <Pressable
                  onPress={() => regen(version + 1)}
                  accessibilityLabel="Regenerate"
                  style={{ padding: 9 }}
                >
                  <Icon name="refresh" size={22} color={C.wine} />
                </Pressable>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
