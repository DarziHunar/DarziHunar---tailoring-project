import { ShopMap } from '../components/ShopMap';
import { DispatchAdmin, OrderDelivery } from '../components/Dispatch';
import { Ask } from '../components/ChatAssistant';
import { Title, Wordmark, FilterBar, Bell, Fold } from '../components/Atelier';
import { OrderTools } from '../components/OrderTools';
import { Offers } from '../components/Offers';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { adminService, type AdminRole, type AdminSection } from '../services/adminService';
import { Alert } from '../utils/appAlert';
import { C } from '../theme/colors';

type Props = { focusId?: number; onProfile: () => void; onSignOut: () => void; onNotifications: () => void };
type AdminData = { users: any[]; orders: any[]; tailors: any[]; reviews: any[]; measurements: any[] };
const EMPTY: AdminData = { users: [], orders: [], tailors: [], reviews: [], measurements: [] };
const sections: { key: AdminSection; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'orders', label: 'Orders' },
  { key: 'dispatch', label: 'Deliveries' },
  { key: 'map', label: 'Shop map' },
  { key: 'users', label: 'Users' },
  { key: 'tailors', label: 'Tailors' },
  { key: 'offers', label: 'Offers & tools' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'measurements', label: 'Measurements' },
];
const allowedNext: Record<string, string[]> = {
  ACCEPTED: ['IN_PROGRESS'],
  IN_PROGRESS: ['READY'],
  READY: ['COMPLETED', 'IN_PROGRESS'],
};
const nice = (value: unknown) =>
  String(value ?? '—')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

function Action({
  label,
  onPress,
  danger = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        backgroundColor: danger ? '#A32D36' : C.wine,
        paddingHorizontal: 11,
        paddingVertical: 12,
        borderRadius: 10,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
function Panel({ children }: React.PropsWithChildren) {
  return (
    <View
      style={{
        backgroundColor: C.card,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 16,
        padding: 14,
        marginBottom: 11,
      }}
    >
      {children}
    </View>
  );
}
function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <View
      style={{
        backgroundColor: C.card,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 14,
        padding: 13,
        flexBasis: 139,
        flexGrow: 1,
      }}
    >
      <Text style={{ color: C.muted, fontSize: 11 }}>{label}</Text>
      <Text style={{ color: C.wine, fontSize: 24, fontWeight: '900', marginTop: 4 }}>{value}</Text>
    </View>
  );
}

export default function AdminDashboardPage({ focusId, onProfile, onSignOut, onNotifications }: Props) {
  const { accessToken, user } = useAuth();
  const [section, setSection] = useState<AdminSection>(focusId ? 'orders' : 'overview');
  const [query, search] = useState(''),
    [filter, choose] = useState('All');
  const [days, period] = useState(0);
  const [asOf, stamp] = useState(0);
  const [scope, narrow] = useState<{ label: string; ids: number[] } | null>(null);
  const change = (section: AdminSection, category = 'All') => {
    period(0);
    narrow(null);
    setSection(section);
    search('');
    choose(category);
  };
  const [data, setData] = useState<AdminData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!accessToken) return;
    stamp(Date.now());
    setError('');
    const [users, orders, tailors, reviews, measurements] = await Promise.allSettled([
      adminService.users(accessToken),
      adminService.orders(accessToken),
      adminService.tailors(accessToken),
      adminService.reviews(accessToken),
      adminService.measurements(accessToken),
    ]);
    const failures = [users, orders, tailors, reviews, measurements].filter(
      (item) => item.status === 'rejected',
    ).length;
    setData({
      users: users.status === 'fulfilled' && Array.isArray(users.value) ? users.value : [],
      orders: orders.status === 'fulfilled' && Array.isArray(orders.value) ? orders.value : [],
      tailors: tailors.status === 'fulfilled' && Array.isArray(tailors.value) ? tailors.value : [],
      reviews: reviews.status === 'fulfilled' && Array.isArray(reviews.value) ? reviews.value : [],
      measurements:
        measurements.status === 'fulfilled' && Array.isArray(measurements.value) ? measurements.value : [],
    });
    if (failures)
      setError(
        `${failures} admin section(s) could not be loaded. Check that all migrations are applied and your admin token has access.`,
      );
    setLoading(false);
    setRefreshing(false);
  }, [accessToken]);
  useEffect(() => {
    const task = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(task);
  }, [load]);

  const perform = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await load();
      Alert.alert('Saved', 'Your changes were applied.');
    } catch (err) {
      Alert.alert('Admin action failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const confirm = (title: string, message: string, action: () => Promise<unknown>) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        style: 'destructive',
        onPress: () => {
          void perform(action);
        },
      },
    ]);
  };

  const stats = useMemo(
    () => ({
      customers: data.users.filter((item) => item.role === 'CUSTOMER').length,
      tailors: data.tailors.length,
      pending: data.orders.filter((item) => item.status === 'PENDING').length,
      pendingShops: data.tailors.filter((t) => !t.verified).length,
      openRefunds: data.orders.filter((o) =>
        o.payments?.some((p: any) => p.refundState && p.refundState !== 'PROCESSED'),
      ).length,
      refunded: data.orders
        .flatMap((o) => o.payments ?? [])
        .reduce((sum, p) => sum + (p.status === 'REFUNDED' ? Number(p.amount) : 0), 0),
      grossPaid: data.orders.reduce(
        (sum, order) =>
          sum +
          (Array.isArray(order.payments)
            ? order.payments
                .filter((payment: any) => payment.status === 'SUCCESS')
                .reduce((v: number, payment: any) => v + Number(payment.amount || 0), 0)
            : 0),
        0,
      ),
    }),
    [data],
  );

  const groups: Partial<Record<AdminSection, string[]>> = {
    users: ['CUSTOMER', 'TAILOR', 'ADMIN', 'DELIVERY_PARTNER'],
    tailors: ['Unverified', 'Verified', 'Paused'],
    orders: [
      'Open refunds',
      'Paid',
      'PENDING',
      'ACCEPTED',
      'IN_PROGRESS',
      'READY',
      'COMPLETED',
      'REJECTED',
      'CANCELLED',
    ],
    reviews: ['1', '2', '3', '4', '5'],
  };
  const results =
    section === 'map' || section === 'dispatch' || section === 'offers' || section === 'overview'
      ? []
      : data[section].filter((row) => {
          if (
            section === 'orders' &&
            ((scope && !scope.ids.includes(row.id)) ||
              (days && !(Date.parse(row.createdAt) >= asOf - days * 86400000)))
          )
            return false;
          const terms = [
            row.categories?.join(' '),
            row.audiences?.join(' '),
            row.specialization,
            row.customer?.fullName,
            row.tailor?.id,
            row.items?.map((x: any) => x.garmentType).join(' '),
            row.payments?.map((x: any) => x.status).join(' '),
            '#' + row.id,
            row.name,
            row.email,
            row.fullName,
            row.phoneNumber,
            row.customer?.email,
            row.tailor?.shopName,
            row.user?.email,
            row.shopName,
            row.garmentType,
            row.comment,
            row.status,
            row.role,
          ];
          if (!terms.join(' ').toLowerCase().includes(query.trim().toLowerCase())) return false;
          if (filter === 'All') return true;
          if (section === 'tailors')
            return filter === 'Paused'
              ? !row.acceptingOrders
              : filter === 'Verified'
                ? row.verified
                : !row.verified;
          if (section === 'reviews') return String(row.rating) === filter;
          if (section === 'users') return row.role === filter;
          if (filter === 'Open refunds')
            return row.payments?.some((p: any) => p.refundState && p.refundState !== 'PROCESSED');
          if (filter === 'Paid') return row.payments?.some((p: any) => p.status === 'SUCCESS');
          return row.status === filter;
        });
  const history = (label: string, orders: any[]) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        change('orders');
        narrow({ label, ids: orders.map((o) => o.id) });
      }}
      style={{ paddingVertical: 12 }}
    >
      <Text style={{ color: C.wine, fontWeight: '700' }}>Order history · {orders.length} →</Text>
    </Pressable>
  );
  const distribution = Object.entries(
    data.orders.reduce<Record<string, number>>((r, o) => {
      r[o.status] = (r[o.status] || 0) + 1;
      return r;
    }, {}),
  );
  const renderOverview = () => (
    <>
      <View style={{ backgroundColor: C.wine, borderRadius: 22, padding: 20, marginBottom: 12 }}>
        <Text style={{ color: '#F1D7C0', fontWeight: '700', letterSpacing: 1.5, fontSize: 12 }}>
          ORDER DESK
        </Text>
        <Text style={{ fontWeight: '800', fontSize: 28, color: 'white', marginVertical: 8 }}>
          {data.orders.length} orders
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {(['PENDING', 'COMPLETED', 'CANCELLED'] as const).map((stage) => (
            <Pressable
              key={stage}
              accessibilityRole="button"
              onPress={() => change('orders', stage)}
              style={{ flexGrow: 1, paddingVertical: 6 }}
            >
              <Text style={{ color: 'white', fontSize: 21, fontWeight: '800' }}>
                {data.orders.filter((o) => o.status === stage).length}
              </Text>
              <Text style={{ color: '#FFEDE3', fontSize: 13 }}>{nice(stage)}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginBottom: 12 }}>
        <Stat label="Customers" value={stats.customers} />
        <Stat label="Tailor shops" value={stats.tailors} />
        <Stat
          label="Delivery partners"
          value={data.users.filter((u) => u.role === 'DELIVERY_PARTNER').length}
        />
        <Stat
          label="Active handoffs"
          value={
            data.orders
              .flatMap((o) => o.deliveryJobs ?? [])
              .filter((j) => ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(j.stage)).length
          }
        />
      </View>
      <Panel>
        <Text style={{ color: C.wine, fontWeight: '800', fontSize: 16 }}>Needs attention</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginVertical: 12 }}>
          <Action
            label={'Unverified shops · ' + stats.pendingShops}
            onPress={() => change('tailors', 'Unverified')}
          />
          <Action
            label={'Open refunds · ' + stats.openRefunds}
            onPress={() => change('orders', 'Open refunds')}
          />
        </View>
        <Text style={{ color: C.text }}>Confirmed refunds · ₹{stats.refunded.toLocaleString('en-IN')}</Text>
      </Panel>
      {!!distribution.length && (
        <Panel>
          <Title label="Order breakdown" caption="Choose a stage to review matching orders." />
          {distribution.map(([stage, n]) => (
            <Pressable
              key={stage}
              onPress={() => change('orders', stage)}
              accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 }}
            >
              <Text style={{ width: 96, color: C.text, fontSize: 13 }}>{nice(stage)}</Text>
              <View style={{ flex: 1, height: 9, backgroundColor: C.cream, borderRadius: 10 }}>
                <View
                  style={{
                    width: `${(100 * n) / data.orders.length}%`,
                    height: 9,
                    borderRadius: 10,
                    backgroundColor: C.wine,
                  }}
                />
              </View>
              <Text style={{ minWidth: 28, color: C.wine, textAlign: 'right', fontWeight: '800' }}>{n}</Text>
            </Pressable>
          ))}
        </Panel>
      )}
      <Panel>
        <Text style={{ color: C.wine, fontWeight: '900', fontSize: 15 }}>Payments and activity</Text>

        <Text style={{ color: C.text, fontSize: 12, marginTop: 5 }}>Reviews: {data.reviews.length}</Text>
        <Text style={{ color: C.text, fontSize: 12, marginTop: 5 }}>
          Saved measurement profiles: {data.measurements.length}
        </Text>
        <Text style={{ color: C.text, fontSize: 12, marginTop: 5 }}>
          Recorded successful payment total: ₹{stats.grossPaid.toLocaleString('en-IN')}
        </Text>
        <Text style={{ color: C.muted, fontSize: 10, lineHeight: 16, marginTop: 8 }}>
          Payment total is calculated from successful payments currently returned with orders. This is an
          operational summary, not an accounting settlement report.
        </Text>
      </Panel>
      <Panel>
        <Text style={{ color: C.wine, fontWeight: '900', fontSize: 15, marginBottom: 8 }}>Recent orders</Text>
        {data.orders.slice(0, 6).map((order) => (
          <View key={order.id} style={{ paddingVertical: 9, borderTopWidth: 1, borderColor: C.border }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 12 }}>
              Order #{order.id} · {nice(order.status)}
            </Text>
            <Text style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>
              {order.tailor?.shopName || 'Tailor'} · {order.customer?.email || 'Customer'}
            </Text>
          </View>
        ))}
        {!data.orders.length && <Text style={{ color: C.muted, fontSize: 12 }}>No orders yet.</Text>}
      </Panel>
    </>
  );

  const renderUsers = () =>
    results.map((item) => (
      <Panel key={item.id}>
        <Text style={{ color: C.wine, fontWeight: '900' }}>
          #{item.id} · {item.fullName || 'Unnamed user'}
        </Text>
        <Text style={{ color: C.text, fontSize: 12, marginTop: 4 }}>{item.email}</Text>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>
          {item.phoneNumber || 'No phone'} · {nice(item.role)}
        </Text>
        {history(
          item.fullName || item.email,
          data.orders.filter(
            (o) =>
              o.customerId === item.id ||
              o.tailor?.userId === item.id ||
              o.deliveryJobs?.some((job: any) => job.partnerId === item.id),
          ),
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 }}>
          {(['CUSTOMER', 'TAILOR', 'ADMIN'] as AdminRole[])
            .filter((role) => item.role !== 'DELIVERY_PARTNER' && role !== item.role)
            .map((role) => (
              <Action
                key={role}
                label={`Set ${nice(role)}`}
                disabled={busy}
                onPress={() =>
                  confirm('Change user role?', `Change ${item.email} from ${item.role} to ${role}?`, () =>
                    adminService.updateUserRole(item.id, role, accessToken!),
                  )
                }
              />
            ))}
          {item.role !== 'ADMIN' && (
            <Action
              label="Delete user"
              danger
              disabled={busy}
              onPress={() =>
                confirm(
                  'Delete user?',
                  `Delete ${item.email}? This may be blocked if linked orders or other records still exist.`,
                  () => adminService.deleteUser(item.id, accessToken!),
                )
              }
            />
          )}
        </View>
      </Panel>
    ));

  const renderOrders = () =>
    [...results]
      .sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId))
      .map((order) => (
        <Panel key={order.id}>
          <Text style={{ color: C.wine, fontWeight: '900' }}>
            Order #{order.id} · {nice(order.status)}
          </Text>
          <Text style={{ color: C.text, fontSize: 12, marginTop: 4 }}>
            {order.customer?.email || 'Customer'} → {order.tailor?.shopName || 'Tailor'}
          </Text>
          <Text style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>
            Quote: ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')} · Payments:{' '}
            {(order.payments || []).map((p: any) => nice(p.status)).join(', ') || 'None'}
          </Text>
          <Text style={{ color: C.muted, marginTop: 6 }}>
            {new Date(order.createdAt).toLocaleDateString()} · {order.items?.length ?? 0} garments
          </Text>
          <Fold title="Order details">
            <Text style={{ color: C.text }}>
              {(order.items ?? []).map((i: any) => i.garmentType + ' × ' + i.quantity).join(', ') ||
                'No garment details'}
            </Text>
            {!!order.updatedAt && <Text>Updated {new Date(order.updatedAt).toLocaleString()}</Text>}
            {!!order.cancellationReason && <Text>Reason · {order.cancellationReason}</Text>}
            {(order.payments ?? []).map((p: any) => (
              <Text key={p.id}>
                ₹{p.amount} · {nice(p.status)} {p.refundState ? nice(p.refundState) : ''}
              </Text>
            ))}
            {(order.deliveryJobs ?? []).map((j: any) => (
              <Text key={j.id}>
                {nice(j.leg)} · {nice(j.stage)} · {j.day}
              </Text>
            ))}
          </Fold>
          <OrderDelivery order={order} reload={load} />
          <OrderTools order={order} reload={load} />
          {Array.isArray(allowedNext[order.status]) && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 }}>
              {allowedNext[order.status].map((status) => (
                <Action
                  key={status}
                  label={nice(status)}
                  disabled={busy}
                  onPress={() =>
                    confirm('Update order status?', `Set order #${order.id} to ${nice(status)}?`, () =>
                      adminService.updateOrderStatus(order.id, status, accessToken!),
                    )
                  }
                />
              ))}
            </View>
          )}
        </Panel>
      ));

  const renderTailors = () =>
    results.map((tailor) => (
      <Panel key={tailor.id}>
        <Text style={{ color: C.wine, fontWeight: '900' }}>
          #{tailor.id} · {tailor.shopName}
        </Text>
        <Text style={{ color: C.text, fontSize: 12, marginTop: 4 }}>
          {tailor.user?.email || 'Tailor account'}
        </Text>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>
          Verified: {tailor.verified ? 'Yes' : 'No'} · Accepting orders:{' '}
          {tailor.acceptingOrders ? 'Yes' : 'No'}
        </Text>
        <Text style={{ color: C.text, marginTop: 8, lineHeight: 21 }}>
          01 Audience · {tailor.audiences?.map(nice).join(', ') || 'Unspecified'}
          {'\n'}02 Services · {tailor.categories?.join(', ') || 'Unspecified'}
          {'\n'}03 Specialization · {tailor.specialization || 'Unspecified'}
        </Text>
        {history(
          tailor.shopName,
          data.orders.filter((o) => o.tailorId === tailor.id),
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 }}>
          <Action
            label={tailor.verified ? 'Remove verification' : 'Verify tailor'}
            disabled={busy}
            onPress={() =>
              confirm(
                'Change verification?',
                `${tailor.verified ? 'Remove' : 'Grant'} verification for ${tailor.shopName}?`,
                () =>
                  adminService.updateTailorModeration(
                    tailor.id,
                    { verified: !tailor.verified },
                    accessToken!,
                  ),
              )
            }
          />
          <Action
            label={tailor.acceptingOrders ? 'Pause orders' : 'Allow orders'}
            disabled={busy}
            onPress={() =>
              confirm(
                'Change order availability?',
                `${tailor.acceptingOrders ? 'Stop' : 'Allow'} new customer requests for ${tailor.shopName}?`,
                () =>
                  adminService.updateTailorModeration(
                    tailor.id,
                    { acceptingOrders: !tailor.acceptingOrders },
                    accessToken!,
                  ),
              )
            }
          />
          <Action
            label="Delete profile"
            danger
            disabled={busy}
            onPress={() =>
              confirm(
                'Delete tailor profile?',
                `Delete ${tailor.shopName}? Existing related records can prevent deletion.`,
                () => adminService.deleteTailor(tailor.id, accessToken!),
              )
            }
          />
        </View>
      </Panel>
    ));

  const renderReviews = () =>
    results.map((review) => (
      <Panel key={review.id}>
        <Text style={{ color: C.wine, fontWeight: '900' }}>
          Review #{review.id} · {review.rating}/5
        </Text>
        <Text style={{ color: C.text, fontSize: 12, marginTop: 4 }}>
          {review.customer?.email || 'Customer'} → {review.tailor?.shopName || 'Tailor'}
        </Text>
        {!!review.comment && (
          <Text style={{ color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }}>{review.comment}</Text>
        )}
        <View style={{ marginTop: 10 }}>
          <Action
            label="Remove review"
            danger
            disabled={busy}
            onPress={() =>
              confirm('Remove review?', `Delete review #${review.id}?`, () =>
                adminService.deleteReview(review.id, accessToken!),
              )
            }
          />
        </View>
      </Panel>
    ));

  const renderMeasurements = () =>
    results.map((item) => (
      <Panel key={item.id}>
        <Text style={{ color: C.wine, fontWeight: '900' }}>
          Profile #{item.id} · {item.name}
        </Text>
        <Text style={{ color: C.text, fontSize: 12, marginTop: 4 }}>
          {item.user?.email || `User #${item.userId}`} · {nice(item.garmentType)} · {item.unit}
        </Text>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 4 }}>
          {Object.keys(item.measurements || {}).length} measurement value(s)
        </Text>
        <View style={{ marginTop: 10 }}>
          <Action
            label="Delete profile"
            danger
            disabled={busy}
            onPress={() =>
              confirm('Delete measurement profile?', `Delete ${item.name}?`, () =>
                adminService.deleteMeasurement(item.id, accessToken!),
              )
            }
          />
        </View>
      </Panel>
    ));

  if (user?.role !== 'ADMIN')
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: C.wine, fontWeight: '900', fontSize: 19 }}>Administrator access required</Text>
        <Text style={{ color: C.muted, marginTop: 8 }}>
          This workspace is available only to accounts assigned the ADMIN role.
        </Text>
        <Action label="Sign out" onPress={onSignOut} />
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View
        style={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: 1060,
          paddingHorizontal: 17,
          paddingTop: 12,
          paddingBottom: 13,
          borderBottomWidth: 1,
          borderColor: C.border,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <View style={{ flexBasis: '100%', marginBottom: 10 }}>
            <Wordmark />
            <Text style={{ color: C.muted, fontSize: 10, marginTop: 2 }}>
              CONTROL CENTRE · {user.fullName || user.email}
            </Text>
          </View>
          <Ask />
          <Bell open={onNotifications} />
          <Pressable onPress={onProfile} style={{ padding: 8 }}>
            <Text style={{ color: C.wine }}>Profile</Text>
          </Pressable>
          <Pressable onPress={onSignOut} style={{ padding: 9 }}>
            <Text style={{ color: '#A32D36', fontSize: 12, fontWeight: '900' }}>Sign out</Text>
          </Pressable>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 13 }}
          contentContainerStyle={{ gap: 7 }}
        >
          {sections.map((item) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: section === item.key }}
              key={item.key}
              onPress={() => change(item.key)}
              style={{
                paddingHorizontal: 13,
                paddingVertical: 9,
                borderRadius: 18,
                backgroundColor: section === item.key ? C.wine : C.cream,
                borderWidth: 1,
                borderColor: section === item.key ? C.wine : C.border,
              }}
            >
              <Text
                style={{ color: section === item.key ? '#FFFFFF' : C.wine, fontWeight: '800', fontSize: 13 }}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {loading ? (
        <View accessibilityLabel="Loading operations" style={{ padding: 16, gap: 12 }}>
          <ActivityIndicator color={C.wine} />
          {[145, 84, 84].map((height, i) => (
            <View key={i} style={{ height, backgroundColor: C.cream, borderRadius: 18 }} />
          ))}
        </View>
      ) : (
        <ScrollView
          key={section}
          contentContainerStyle={{
            alignSelf: 'center',
            width: '100%',
            maxWidth: 1060,
            padding: 15,
            paddingBottom: 34,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
            />
          }
        >
          {!!error && (
            <Panel>
              <Text style={{ color: '#A32D36', fontSize: 12 }}>{error}</Text>
            </Panel>
          )}
          {section !== 'map' && section !== 'dispatch' && section !== 'overview' && section !== 'offers' && (
            <FilterBar
              hint={'Search ' + section}
              query={query}
              search={search}
              options={groups[section] ?? []}
              active={filter}
              choose={choose}
            />
          )}
          {section === 'orders' && (
            <View style={{ gap: 10, marginBottom: 12 }}>
              {scope && (
                <Pressable onPress={() => narrow(null)}>
                  <Text style={{ color: C.wine }}>History · {scope.label} × Clear</Text>
                </Pressable>
              )}
              <View style={{ flexDirection: 'row', gap: 7, flexWrap: 'wrap' }}>
                {[0, 7, 30, 90].map((d) => (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    accessibilityState={{ selected: d === days }}
                    onPress={() => period(d)}
                    style={{ borderRadius: 14, padding: 11, backgroundColor: days === d ? C.wine : C.cream }}
                  >
                    <Text style={{ color: days === d ? 'white' : C.wine }}>
                      {d ? d + ' days' : 'All dates'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={{ color: C.muted }}>{results.length} matching orders · by date placed</Text>
            </View>
          )}
          {section === 'dispatch' && <DispatchAdmin />}
          {section === 'map' && <ShopMap />}
          {section === 'overview' && !error && renderOverview()}
          {section === 'offers' && accessToken && <Offers token={accessToken} />}
          {section === 'users' && renderUsers()}
          {section === 'orders' && renderOrders()}
          {section === 'tailors' && renderTailors()}
          {section === 'reviews' && renderReviews()}
          {section === 'measurements' && renderMeasurements()}
          {section !== 'map' &&
            section !== 'dispatch' &&
            section !== 'overview' &&
            section !== 'offers' &&
            !results.length && (
              <Panel>
                <Text style={{ color: C.muted, fontSize: 12 }}>No {section} records found.</Text>
              </Panel>
            )}
          <Text style={{ color: C.muted, textAlign: 'center', fontSize: 10, marginTop: 5 }}>
            Pull down to refresh admin data. Actions are validated again by the backend.
          </Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
