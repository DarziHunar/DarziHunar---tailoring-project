import { useKeepDraft } from './SwipeTabs';
import React, { useEffect, useState } from 'react';
import { Text, Pressable, View, TextInput, Platform, ActivityIndicator } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { C } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { Alert } from '../utils/appAlert';

export function Button({
  title,
  run,
  disabled = false,
}: {
  title: string;
  run: () => unknown;
  disabled?: boolean;
}) {
  const [busy, set] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={async () => {
        set(true);
        try {
          await run();
        } catch (e) {
          Alert.alert('Unable to continue', e instanceof Error ? e.message : 'Please try again');
        } finally {
          set(false);
        }
      }}
      style={({ pressed }) => ({
        backgroundColor: C.cream,
        opacity: disabled || pressed ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.98 : 1 }],
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 12,
        borderRadius: 12,
        marginTop: 8,
      })}
    >
      {busy ? (
        <ActivityIndicator color={C.wine} />
      ) : (
        <Text style={{ fontWeight: '700', color: C.wine }}>{title}</Text>
      )}
    </Pressable>
  );
}
export function Field({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ color: C.muted, fontSize: 12 }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={set}
        style={{
          padding: 11,
          color: C.text,
          borderWidth: 1,
          borderColor: C.border,
          borderRadius: 10,
          backgroundColor: 'white',
          marginTop: 5,
        }}
      />
    </View>
  );
}

type Summary = import('./Dispatch').DispatchInfo & {
  supportRequest?: string | null;
  supportReply?: string | null;
  id: number;
  status: string;
  totalAmount: number;
  discount?: number;
  couponCode?: string | null;
  cancellationReason?: string | null;
  review?: { rating: number } | null;
  payments?: { id?: number; status: string; refundState?: string | null; refundId?: string | null }[];
};
export function OrderTools({ order: o, reload }: { order: Summary; reload: () => unknown }) {
  const { accessToken, user } = useAuth();
  const [help, openHelp] = useState(false),
    [message, compose] = useState('');
  const [reason, setReason] = useState(''),
    [code, setCode] = useState(''),
    [rating, rate] = useState(0),
    [comment, write] = useState(''),
    [cancel, toggle] = useState(false);
  useKeepDraft(help || cancel || !!message || !!comment || !!code);
  if (!accessToken) return null;
  const token = accessToken;
  const customer = user?.role === 'CUSTOMER',
    admin = user?.role === 'ADMIN';
  const reject = user?.role === 'TAILOR' && o.status === 'PENDING';
  const closing = reject ? 'REJECTED' : 'CANCELLED';
  const path = '/orders/' + o.id;
  async function submit(url: string, body: unknown, method: 'POST' | 'PATCH' = 'PATCH') {
    await apiRequest(url, { token, method, body });
    await reload();
  }
  async function invoice(share: boolean) {
    // The installed development client can predate the native invoice modules.
    // Check before importing either package, since both resolve native code on import.
    if (Platform.OS !== 'web' && !requireOptionalNativeModule('FileSystem')) {
      throw Error('Invoice downloads require an updated DarziHunar build. Please install the latest app.');
    }
    if (
      (share || Platform.OS === 'ios') &&
      Platform.OS !== 'web' &&
      !requireOptionalNativeModule('ExpoSharing')
    ) {
      if (Platform.OS === 'ios') throw Error('Install the updated app to use Save to Files.');
      throw Error(
        'This build can save invoices. Choose Download PDF invoice or install the updated app to share.',
      );
    }
    const { pdf } = await apiRequest<{ pdf: string }>(path + '/invoice', { token });
    if (!pdf?.startsWith('JVBERi0') || pdf.length < 64) throw Error('Invalid invoice. Please try again.');
    const name = 'DarziHunar-' + o.id + '.pdf';
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = 'data:application/pdf;base64,' + pdf;
      a.download = name;
      a.click();
      return;
    }
    if (!share && Platform.OS === 'android') {
      const { StorageAccessFramework: saf, EncodingType } = await import('expo-file-system/legacy');
      const folder = await saf.requestDirectoryPermissionsAsync();
      if (!folder.granted) return;
      let uri: string | undefined;
      try {
        uri = await saf.createFileAsync(folder.directoryUri, name.slice(0, -4), 'application/pdf');
        const options = { encoding: EncodingType.Base64 };
        await saf.writeAsStringAsync(uri, pdf, options);
        const saved = await saf.readAsStringAsync(uri, options);
        if (saved.replace(/\s/g, '') !== pdf) throw Error('Incomplete download');
      } catch {
        if (uri) await saf.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
        throw Error(
          'Could not verify the PDF. Choose a writable folder in internal storage and check free space.',
        );
      }
      const location = decodeURIComponent(uri.split('/document/').pop()!).replace(
        /^primary:/,
        'Internal storage / ',
      );
      Alert.alert('Invoice saved', location);
      return;
    }
    const { File, Paths } = await import('expo-file-system');
    const file = new File(Paths.cache, name);
    file.create({ overwrite: true });
    file.write(pdf, { encoding: 'base64' });
    if (!file.exists || !file.size) throw Error('Could not prepare the invoice.');
    const Sharing = await import('expo-sharing');
    if (!(await Sharing.isAvailableAsync())) throw Error('Sharing unavailable on this device');
    await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  }
  return (
    <View style={{ gap: 3, marginTop: 8 }}>
      {(admin || customer) && (
        <View>
          {o.supportRequest ? (
            <Text style={{ color: C.wine }}>Support request · {o.supportRequest}</Text>
          ) : (
            customer && (
              <Button title={help ? 'Close help' : 'Get help with this order'} run={() => openHelp(!help)} />
            )
          )}
          {o.supportReply ? (
            <Text>Admin reply · {o.supportReply}</Text>
          ) : (admin && o.supportRequest) || (customer && help && !o.supportRequest) ? (
            <>
              <Field
                label={admin ? 'Resolution' : 'Describe the issue for an administrator'}
                value={message}
                set={compose}
              />
              <Button
                title={admin ? 'Reply & close' : 'Send to support'}
                disabled={!message.trim()}
                run={() => submit(path + '/support', { message })}
              />
            </>
          ) : null}
        </View>
      )}
      {!!o.cancellationReason && <Text style={{ color: C.muted }}>Reason · {o.cancellationReason}</Text>}
      {o.payments?.map((p) =>
        p.refundState ? (
          <View key={p.id}>
            <Text style={{ color: C.wine }}>
              Refund · {p.refundState} {p.refundId}
            </Text>
            {admin && p.refundState !== 'PROCESSED' && (
              <Button
                title="Check with Razorpay"
                run={() => submit('/payments/' + p.id + '/refund/check', {}, 'POST')}
              />
            )}
          </View>
        ) : null,
      )}
      {!!o.discount && (
        <Text style={{ color: C.wine }}>
          Coupon {o.couponCode} · Saved ₹{o.discount.toLocaleString('en-IN')}
          {'\n'}After discount ₹{o.totalAmount.toLocaleString('en-IN')}
        </Text>
      )}
      {customer &&
        o.status === 'ACCEPTED' &&
        !o.payments?.length &&
        (o.couponCode ? (
          <Button title="Remove coupon" run={() => submit(path + '/coupon', { code: '' })} />
        ) : (
          <>
            <Field label="Coupon · apply before starting payment" value={code} set={setCode} />
            <Button
              title="Apply coupon"
              disabled={!code.trim()}
              run={() => submit(path + '/coupon', { code: code.trim().toUpperCase() })}
            />
          </>
        ))}
      {customer &&
        o.status === 'READY' &&
        (!o.deliveryPlan?.requested.drop ||
          o.deliveryJobs?.some((j) => j.leg === 'DROP' && j.stage === 'DELIVERED')) && (
          <Button title="Confirm delivery" run={() => submit(path + '/status', { status: 'COMPLETED' })} />
        )}
      {customer &&
        o.status === 'COMPLETED' &&
        (o.review ? (
          <Text>Your rating · {o.review.rating}/5</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row' }}>
              {[1, 2, 3, 4, 5].map((i) => (
                <Pressable
                  accessibilityLabel={i + ' stars'}
                  key={i}
                  onPress={() => rate(i)}
                  style={{ padding: 8 }}
                >
                  <Text style={{ fontSize: 26, color: C.gold }}>{i <= rating ? '★' : '☆'}</Text>
                </Pressable>
              ))}
            </View>
            <Field label="How was the stitching?" value={comment} set={write} />
            <Button
              disabled={!rating}
              title="Post review"
              run={() => submit('/reviews', { orderId: o.id, rating, comment }, 'POST')}
            />
          </>
        ))}
      {customer && o.payments?.some((p) => ['SUCCESS', 'REFUNDED'].includes(p.status)) && (
        <>
          {Platform.OS === 'android' && (
            <Text style={{ color: C.muted }}>
              Choose a folder such as Download/DarziHunar. Create a subfolder if Android disables the main
              folder.
            </Text>
          )}
          <Button
            title={Platform.OS === 'ios' ? 'Save to Files or share PDF' : 'Download PDF invoice'}
            run={() => invoice(false)}
          />
          {Platform.OS === 'android' && <Button title="Open or share invoice" run={() => invoice(true)} />}
        </>
      )}
      {(['PENDING', 'ACCEPTED'].includes(o.status) || (admin && o.status === 'IN_PROGRESS')) && (
        <>
          <Button
            title={cancel ? 'Keep order' : reject ? 'Reject request' : 'Cancel order'}
            run={() => toggle(!cancel)}
          />
          {cancel && (
            <>
              <Field label="Reason shared with both parties" value={reason} set={setReason} />
              <Button
                disabled={reason.trim().length < 3}
                title={reject ? 'Confirm rejection' : 'Confirm cancellation'}
                run={() => submit(path + '/status', { status: closing, reason })}
              />
            </>
          )}
        </>
      )}
    </View>
  );
}

export function Reviews({ id }: { id: number }) {
  const { accessToken } = useAuth();
  const [result, set] = useState<{
    averageRating: number;
    totalReviews: number;
    reviews: { id: number; rating: number; comment?: string }[];
  }>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    if (accessToken)
      apiRequest<NonNullable<typeof result>>('/reviews/tailor/' + id, { token: accessToken })
        .then((r) => {
          if (!Array.isArray(r?.reviews)) throw Error('Invalid review list');
          if (active) set(r);
        })
        .catch(() => {
          if (active) fail(true);
        });
    return () => {
      active = false;
    };
  }, [id, accessToken]);
  return (
    <View style={{ marginVertical: 12, padding: 15, backgroundColor: C.card, borderRadius: 18 }}>
      <Text style={{ color: C.wine, fontWeight: '800' }}>
        {result
          ? result.totalReviews
            ? result.averageRating.toFixed(1) + ' ★  ·  ' + result.totalReviews + ' reviews'
            : 'No reviews yet'
          : error
            ? 'Reviews unavailable'
            : 'Customer reviews'}
      </Text>
      {result?.reviews.map((r) => (
        <Text key={r.id} style={{ marginTop: 10, color: C.text }}>
          {r.rating}/5 {r.comment}
        </Text>
      ))}
    </View>
  );
}
