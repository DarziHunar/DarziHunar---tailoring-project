import { DriverLocation, TrackDelivery } from './Tracking';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addNotificationReceivedListener } from 'expo-notifications';

import { C } from '../theme/colors';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../utils/appAlert';
import { Bell, Title, Wordmark, Fold } from './Atelier';
import { ownGesture, useKeepDraft } from './SwipeTabs';
import Reveal from './Reveal';

export type Schedule = {
  pickup?: string;
  drop?: string;
  priority: 'STANDARD' | 'URGENT';
  instructions?: string;
};
type Plan = {
  state: string;
  requested: Schedule;
  proposal?: Schedule;
  reason?: string;
  shopPhone?: string;
  shopAddress?: string;
};
type Stop = { name: string; phone: string; address: string };
type Job = {
  id: number;
  leg: string;
  day: string;
  slot: string;
  stage: string;
  reason?: string;
  orderId: number;
  partnerId?: number;
  order?: { status: string; tailor: { shopName: string } };
  from?: Stop;
  to?: Stop;
  shop?: string;
  area?: string;
  priority?: string;
  instructions?: string;
};
export type DispatchInfo = { deliveryPlan?: Plan | null; deliveryJobs?: Job[] };
type Partner = {
  id: number;
  fullName: string;
  phoneNumber: string;
  partnerAvailable: boolean;
  partnerApplied: boolean;
};
const slots: Record<string, string> = { AM: '9am – 1pm', PM: '1 – 5pm', EVE: '5 – 9pm' };
const nice = (s: string) => s.replaceAll('_', ' ').toLowerCase();
const ui = StyleSheet.create({
  card: {
    backgroundColor: 'white',
    borderRadius: 19,
    padding: 16,
    gap: 10,
    borderColor: C.border,
    borderWidth: 1,
    marginVertical: 7,
  },
  title: { color: C.wine, fontSize: 16, fontWeight: '800' },
  meta: { color: C.muted, lineHeight: 19, fontSize: 13 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  field: {
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    borderRadius: 12,
    padding: 12,
    minHeight: 44,
  },
});
function Btn({
  label,
  run,
  active = false,
  disabled = false,
}: {
  label: string;
  run: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={run}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed ? 0.68 : 1,
        backgroundColor: active ? C.wine : C.cream,
        borderRadius: 13,
        paddingHorizontal: 13,
        paddingVertical: 12,
        minHeight: 43,
        justifyContent: 'center',
      })}
    >
      <Text
        style={{ fontWeight: '700', color: active ? 'white' : C.wine, textAlign: 'center', fontSize: 13 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
function Entry({
  label,
  value,
  set,
  limit = 200,
}: {
  label: string;
  value?: string;
  set: (s: string) => void;
  limit?: number;
}) {
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={C.muted}
      value={value ?? ''}
      maxLength={limit}
      onChangeText={set}
      style={ui.field}
    />
  );
}
function TimeSlot({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const [day, slot = 'AM'] = value.split('/');
  return (
    <View style={{ gap: 8 }}>
      <Text style={ui.title}>{label}</Text>
      <Entry label={label + ' · YYYY-MM-DD'} value={day} limit={10} set={(s) => set(s.trim() + '/' + slot)} />
      <View style={ui.row}>
        {Object.entries(slots).map(([k, v]) => (
          <Btn key={k} label={v} active={slot === k} run={() => set(day + '/' + k)} />
        ))}
      </View>
    </View>
  );
}
export const when = (s: string) => s.split('/')[0] + ' · ' + slots[s.split('/')[1]] + ' IST';
function Times({ s }: { s: Schedule }) {
  return (
    <View style={{ gap: 5 }}>
      {!!s.pickup && <Text style={ui.meta}>Fabric pickup · {when(s.pickup)}</Text>}
      {!!s.drop && <Text style={ui.meta}>Delivery · {when(s.drop)}</Text>}
    </View>
  );
}
export function Preferences({ value, set }: { value?: Schedule; set: (s?: Schedule) => void }) {
  return (
    <View style={{ gap: 12, marginVertical: 14 }}>
      <Title
        label="Pickup & delivery"
        caption="Optional partner service. Times are preferences in India, subject to your tailor’s confirmation."
      />
      <View style={ui.row}>
        <Btn label="Arrange myself" active={!value} run={() => set(undefined)} />
        {(['pickup', 'drop'] as const).map((k) => (
          <Btn
            label={k === 'pickup' ? 'Fabric pickup' : 'Home delivery'}
            key={k}
            active={!!value?.[k]}
            run={() => {
              const s: Schedule = { priority: 'STANDARD', ...value, [k]: value?.[k] ? undefined : '/AM' };
              set(s.drop || s.pickup ? s : undefined);
            }}
          />
        ))}
      </View>
      {value && (
        <>
          {value.pickup && (
            <TimeSlot label="Pickup date" value={value.pickup} set={(pickup) => set({ ...value, pickup })} />
          )}
          {value.drop && (
            <TimeSlot label="Delivery date" value={value.drop} set={(drop) => set({ ...value, drop })} />
          )}
          <View style={ui.row}>
            {(['STANDARD', 'URGENT'] as const).map((priority) => (
              <Btn
                key={priority}
                label={priority === 'STANDARD' ? 'Standard' : 'Request urgent'}
                active={value.priority === priority}
                run={() => set({ ...value, priority })}
              />
            ))}
          </View>
          <Entry
            label="Delivery instructions (optional)"
            value={value.instructions}
            set={(instructions) => set({ ...value, instructions })}
            limit={280}
          />
          <Text style={ui.meta}>
            The same customer address below is used for both legs. Pickup follows payment. Delivery follows
            stitching.
          </Text>
        </>
      )}
    </View>
  );
}
function useAction(reload: () => unknown) {
  const { accessToken } = useAuth();
  const [busy, set] = useState(false);
  const lock = useRef(false);
  const run = async (path: string, body: unknown, method: 'PATCH' | 'POST' = 'PATCH', success?: string) => {
    if (lock.current || !accessToken) return;
    lock.current = true;
    set(true);
    try {
      await apiRequest('/dispatch/' + path, { token: accessToken, body, method });
      await reload();
      if (success) Alert.alert(success);
    } catch (e) {
      Alert.alert('Could not update', e instanceof Error ? e.message : 'Please refresh and try again.');
    } finally {
      lock.current = false;
      set(false);
    }
  };
  return { busy, run };
}
function JobHeader({ job: j }: { job: Job }) {
  const stage = j.stage === 'CANCELLED' ? 'cancelled' : nice(j.stage);
  return (
    <Reveal key={j.stage}>
      <Text style={ui.title}>
        {j.leg === 'PICKUP' ? 'Fabric pickup' : j.leg === 'DROP' ? 'Delivery' : 'Alteration pickup'} · {stage}
      </Text>
      <Text style={ui.meta}>
        {j.day} · {slots[j.slot]} IST
      </Text>
      {!!j.reason && <Text style={ui.meta}>{j.reason}</Text>}
    </Reveal>
  );
}
export function OrderDelivery({
  order,
  reload,
}: {
  order: DispatchInfo & { id: number; status: string };
  reload: () => unknown;
}) {
  const p = order.deliveryPlan;
  const { user } = useAuth();
  const tailor = user?.role === 'TAILOR';
  const [address, loc] = useState(p?.shopAddress || ''),
    [phone, tel] = useState(p?.shopPhone || user?.phoneNumber || '');
  const [reason, why] = useState(''),
    [proposing, toggle] = useState(false);
  useKeepDraft(
    proposing ||
      !!reason ||
      address !== (p?.shopAddress || '') ||
      phone !== (p?.shopPhone || user?.phoneNumber || ''),
  );
  const [pickup, pick] = useState(p?.requested.pickup),
    [drop, send] = useState(p?.requested.drop);
  const { busy, run } = useAction(reload);
  const review = (action: string) =>
    run('schedule/' + order.id, {
      action,
      reason,
      ...(tailor && action !== 'DECLINE' ? { shopPhone: phone.trim(), shopAddress: address.trim() } : {}),
      ...(action === 'PROPOSE' ? { pickup, drop } : {}),
    });
  if (!p) return null;
  const canReview =
    order.status === 'PENDING' &&
    (tailor
      ? ['REQUESTED', 'DECLINED'].includes(p.state)
      : user?.role === 'CUSTOMER' && p.state === 'PROPOSED');
  return (
    <View style={[ui.card, { backgroundColor: '#FFF9F4' }]} onTouchStart={ownGesture}>
      <Text style={ui.title}>
        {p.requested.priority === 'URGENT' ? 'Urgent · ' : ''}Schedule · {nice(p.state)}
      </Text>
      {!!p.proposal && <Text style={ui.meta}>Original request</Text>}
      <Times s={p.requested} />
      {p.proposal && (
        <>
          <Text style={ui.title}>{p.state === 'CONFIRMED' ? 'Agreed times' : 'Tailor’s alternative'}</Text>
          <Times s={p.proposal} />
        </>
      )}
      {!!p.requested.instructions && <Text style={ui.meta}>{p.requested.instructions}</Text>}
      {!!p.reason && <Text style={ui.meta}>Reason · {p.reason}</Text>}
      {canReview && (
        <>
          {tailor && (
            <>
              <Entry label="Shop street address and PIN" value={address} set={loc} limit={240} />
              <Entry label="Shop phone" value={phone} set={tel} limit={16} />
              <Btn
                label={proposing ? 'Keep original times' : 'Suggest other times'}
                run={() => toggle(!proposing)}
              />
              {proposing && pickup && <TimeSlot label="Alternate pickup" value={pickup} set={pick} />}
              {proposing && drop && <TimeSlot label="Alternate delivery" value={drop} set={send} />}
            </>
          )}
          <Btn
            active
            label={
              tailor ? (proposing ? 'Send new times' : 'Accept requested schedule') : 'Accept alternate times'
            }
            disabled={busy}
            run={() => review(tailor && proposing ? 'PROPOSE' : 'CONFIRM')}
          />
          <Entry label="Reason if declining" value={reason} set={why} />
          <Btn
            label="Decline times"
            disabled={busy || reason.trim().length < 3}
            run={() => review('DECLINE')}
          />
        </>
      )}
      {p.state === 'DECLINED' && (
        <Text style={ui.meta}>A new proposal or cancellation is needed before work starts.</Text>
      )}
      {order.deliveryJobs?.map((j) => (
        <View key={j.id}>
          <JobHeader job={j} />
          {user?.role === 'CUSTOMER' && live(j) && <TrackDelivery id={j.id} />}
        </View>
      ))}
    </View>
  );
}
export function ApplyPartner() {
  const { busy, run } = useAction(() => undefined);
  return (
    <Fold title="Apply as a delivery partner">
      <View style={ui.card}>
        <Text style={ui.meta}>
          Use a dedicated account with your name, phone and no orders. After admin approval, sign in again.
          This account becomes a partner login and can no longer place orders.
        </Text>
        <Btn
          label="Request partner approval"
          disabled={busy}
          run={() =>
            Alert.alert('Use this account for deliveries?', 'An administrator must approve this change.', [
              { text: 'Cancel' },
              { text: 'Apply', onPress: () => void run('apply', {}, 'POST', 'Application submitted') },
            ])
          }
        />
      </View>
    </Fold>
  );
}
export function useBoard<T>(path: string) {
  const { accessToken } = useAuth();
  const [data, set] = useState<T>(),
    [error, fail] = useState(''),
    [loading, wait] = useState(true);
  const serial = useRef(0);
  const load = useCallback(async () => {
    if (!accessToken) return;
    const n = ++serial.current;
    wait(true);
    try {
      const response = await apiRequest<T>('/dispatch/' + path, { token: accessToken });
      if (n === serial.current) {
        set(response);
        fail('');
      }
    } catch (e) {
      if (n === serial.current) fail(e instanceof Error ? e.message : 'Try again');
    } finally {
      if (n === serial.current) wait(false);
    }
  }, [accessToken, path]);
  useEffect(() => {
    const handle = serial;
    const task = requestAnimationFrame(() => void load());
    const listener = Platform.OS === 'web' ? undefined : addNotificationReceivedListener(() => void load());
    return () => {
      handle.current++;
      cancelAnimationFrame(task);
      listener?.remove();
    };
  }, [load]);
  return { data, error, loading, load };
}
const live = (j: Job) => ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(j.stage);
function StopCard({ label, stop }: { label: string; stop: Stop }) {
  return (
    <View>
      <Text style={ui.title}>
        {label} · {stop.name}
      </Text>
      <Text selectable style={ui.meta}>
        {stop.address} · {stop.phone}
      </Text>
    </View>
  );
}
function PartnerCard({ job: j, load }: { job: Job; load: () => unknown }) {
  const [reason, set] = useState('');
  const { busy, run } = useAction(load);
  const next: Record<string, [string, string]> = {
    ASSIGNED: ['Accept job', 'ACCEPTED'],
    ACCEPTED: ['Confirm pickup', 'PICKED_UP'],
    PICKED_UP: ['Start transit', 'IN_TRANSIT'],
    IN_TRANSIT: ['Confirm handoff', 'DELIVERED'],
  };
  const move = (stage: string) => run('jobs/' + j.id + '/stage', { stage, reason });
  const action = next[j.stage];
  return (
    <View style={ui.card}>
      <Text style={ui.meta}>
        JOB {j.id} · ORDER {j.orderId} · {j.priority}
      </Text>
      <JobHeader job={j} />
      <Text style={ui.meta}>
        {j.shop} · {j.area}
      </Text>
      {live(j) && j.stage !== 'ASSIGNED' && <DriverLocation id={j.id} />}
      {j.from && j.to && (
        <>
          <StopCard label="Collect" stop={j.from} />
          <StopCard label="Deliver" stop={j.to} />
          {!!j.instructions && <Text style={ui.meta}>{j.instructions}</Text>}
        </>
      )}
      {action && (
        <>
          <Btn
            label={action[0]}
            active
            disabled={busy}
            run={() =>
              Alert.alert(action[0] + '?', 'Update job #' + j.id + ' and notify the customer and tailor.', [
                { text: 'Cancel' },
                { text: 'Confirm', onPress: () => void move(action[1]) },
              ])
            }
          />
          <Entry label="Reason for rejection or failure" value={reason} set={set} />
          <Btn
            disabled={busy || reason.trim().length < 3}
            label={j.stage === 'ASSIGNED' ? 'Reject job' : 'Report failed delivery'}
            run={() => move(j.stage === 'ASSIGNED' ? 'CANCELLED' : 'FAILED')}
          />
        </>
      )}
    </View>
  );
}
export function PartnerPage({
  profile,
  inbox,
  focusId,
}: {
  profile: () => void;
  inbox: () => void;
  focusId?: number;
}) {
  const { data, load, loading, error } = useBoard<{ user: Partner; jobs: Job[] }>('mine');
  const { busy, run } = useAction(load);
  const available = data?.user.partnerAvailable;
  const jobs = [...(data?.jobs ?? [])].sort(
    (a, b) => Number(b.orderId === focusId) - Number(a.orderId === focusId),
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 56 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Wordmark />
          <Bell open={inbox} />
        </View>
        <Title label="Delivery partner" caption={data?.user.fullName} />
        <View style={ui.row}>
          <Btn label="Account" run={profile} />
          <Btn label="Refresh jobs" run={load} />
        </View>
        {!!error && <Text style={ui.meta}>{error}</Text>}
        {data && (
          <>
            <View style={ui.card}>
              <Text style={ui.title}>{available ? 'Available for assignment' : 'Off duty'}</Text>
              <Btn
                active
                label={available ? 'Stop new assignments' : 'Go available'}
                disabled={busy}
                run={() => run('availability', { available: !available })}
              />
            </View>
            <Title
              label="Current handoff"
              caption={jobs.some(live) ? undefined : 'No active assignment. Pull down to check again.'}
            />
            {jobs.filter(live).map((j) => (
              <PartnerCard key={j.id} job={j} load={load} />
            ))}
            <Title label="Job history" />
            {jobs
              .filter((j) => !live(j))
              .map((j) => (
                <PartnerCard key={j.id} job={j} load={load} />
              ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function AdminJob({
  job: j,
  partners,
  load,
  latest,
}: {
  job: Job;
  partners: Partner[];
  load: () => void;
  latest: boolean;
}) {
  const { busy, run } = useAction(load);
  const [reason, set] = useState(''),
    [time, schedule] = useState('/AM');
  const partner = partners.find((p) => p.id === j.partnerId);
  const available = partners.filter((p) => p.partnerAvailable && !p.partnerApplied);
  const retryable =
    latest &&
    ['FAILED', 'CANCELLED'].includes(j.stage) &&
    !['CANCELLED', 'REJECTED'].includes(j.order?.status || '');
  return (
    <View style={ui.card}>
      <Text style={ui.meta}>
        ORDER {j.orderId} · {j.order?.tailor.shopName} · {j.order?.status}
      </Text>
      <JobHeader job={j} />
      {partner && (
        <Text style={ui.meta}>
          Partner · {partner.fullName} · {partner.phoneNumber}
        </Text>
      )}
      {j.stage === 'REQUESTED' && (
        <>
          <Text style={ui.meta}>
            Assign after payment for pickup, or once the order is ready for delivery.
          </Text>
          {!available.length && <Text style={ui.meta}>No partner available.</Text>}
          {available.map((p) => (
            <Btn
              key={p.id}
              disabled={busy}
              label={'Assign ' + p.fullName + ' · #' + p.id}
              run={() => run('jobs/' + j.id + '/assign', { partnerId: p.id })}
            />
          ))}
        </>
      )}
      {['REQUESTED', 'ASSIGNED', 'ACCEPTED'].includes(j.stage) && (
        <>
          <Entry label="Reason to cancel this job" value={reason} set={set} />
          <Btn
            label="Cancel job"
            disabled={busy || reason.trim().length < 3}
            run={() => run('jobs/' + j.id + '/stage', { stage: 'CANCELLED', reason })}
          />
        </>
      )}
      {retryable && (
        <>
          <Text style={ui.meta}>Confirm the revised time with both parties before rebooking.</Text>
          <TimeSlot label="Rebook date" value={time} set={schedule} />
          <Btn
            disabled={busy}
            label="Rebook this leg"
            run={() => run('orders/' + j.orderId + '/jobs', { leg: j.leg, time }, 'POST')}
          />
        </>
      )}
    </View>
  );
}
export function DispatchAdmin() {
  const { data, load, loading, error } = useBoard<{ partners: Partner[]; jobs: Job[] }>('board');
  const { busy, run } = useAction(load);
  const [query, search] = useState(''),
    [time, schedule] = useState('/AM'),
    [order, select] = useState('');
  const [history, toggle] = useState(false);
  const jobs = data?.jobs ?? [],
    people = data?.partners ?? [];
  const partners = people.map((p) => ({
    ...p,
    partnerAvailable: p.partnerAvailable && !jobs.some((j) => live(j) && j.partnerId === p.id),
  }));
  const matches = jobs.filter(
    (j) =>
      (!history ? live(j) || j.stage === 'REQUESTED' : !live(j) && j.stage !== 'REQUESTED') &&
      [j.orderId, j.order?.tailor.shopName, j.leg, j.stage]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <View style={{ gap: 8 }}>
      <Title label="Delivery desk" caption="Coordinate handoffs and check job history." />
      <Btn label="Refresh delivery desk" run={load} />
      {loading && <ActivityIndicator color={C.wine} />}
      {!!error && <Text style={ui.meta}>{error}</Text>}
      <Fold title={'Partners & applications · ' + partners.length}>
        {partners.map((p) => (
          <View style={ui.card} key={p.id}>
            <Text style={ui.title}>
              {p.fullName} · #{p.id}
            </Text>
            <Text style={ui.meta}>{p.phoneNumber}</Text>
            {p.partnerApplied ? (
              <Btn
                label="Approve partner"
                disabled={busy}
                run={() =>
                  Alert.alert(
                    'Approve ' + p.fullName + '?',
                    'Only approve verified partners. Their existing customer session will expire.',
                    [
                      { text: 'Cancel' },
                      { text: 'Approve', onPress: () => void run('approve/' + p.id, {}, 'POST') },
                    ],
                  )
                }
              />
            ) : (
              <Text style={ui.meta}>{p.partnerAvailable ? 'Available' : 'Busy or off duty'}</Text>
            )}
          </View>
        ))}
        {!partners.length && <Text style={ui.meta}>Applications from dedicated accounts appear here.</Text>}
      </Fold>
      <Fold title="Book alteration pickup">
        <View style={ui.card}>
          <Text style={ui.meta}>
            For a completed partner order, agree on a time to collect from the customer and return the item to
            the shop.
          </Text>
          <Entry label="Completed order number" value={order} set={select} />
          <TimeSlot label="Return date" value={time} set={schedule} />
          <Btn
            label="Book pickup"
            disabled={busy || !/^\d+$/.test(order)}
            run={() => run('orders/' + order + '/jobs', { leg: 'RETURN', time }, 'POST')}
          />
        </View>
      </Fold>
      <Entry label="Search by order, shop or stage" value={query} set={search} />
      <View style={ui.row}>
        <Btn label="Open jobs" active={!history} run={() => toggle(false)} />
        <Btn label="History & retries" active={history} run={() => toggle(true)} />
      </View>
      {matches.map((j) => (
        <AdminJob
          key={j.id}
          job={j}
          partners={partners}
          load={load}
          latest={!jobs.some((k) => k.orderId === j.orderId && k.leg === j.leg && k.id > j.id)}
        />
      ))}
      {!matches.length && !loading && <Text style={ui.meta}>No matching jobs.</Text>}
    </View>
  );
}
