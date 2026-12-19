import { Preferences, when, type Schedule } from '../components/Dispatch';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Reveal from '../components/Reveal';
import { Portfolio } from '../components/Portfolio';
import { Button, Reviews } from '../components/OrderTools';
import { Fold } from '../components/Atelier';
import { family, matching } from '../components/fitGuide';
import { Studio, Colours, optionalBody, convert } from '../components/Studio';

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import SelectField from '../components/SelectField';
import { getCurrentCoordinates } from '../services/locationService';
import BottomNavigation from '../components/BottomNavigation';
import { useAuth } from '../context/AuthContext';
import { mediaService } from '../services/mediaService';
import { ordersService, type CreateCustomerOrderPayload } from '../services/ordersService';
import { measurementsService, type MeasurementProfile } from '../services/measurementsService';
import { stylesService, type Audience, type GarmentStyle } from '../services/stylesService';
import { tailorService, type TailorProfile } from '../services/tailorService';
import { C } from '../theme/colors';
import type { MainTab } from '../types/navigation';

type PageProps = { onBack: () => void; onNavigate: (tab: MainTab) => void };

function PageFrame({
  title,
  subtitle,
  onBack,
  onNavigate,
  children,
}: React.PropsWithChildren<PageProps & { title: string; subtitle?: string }>) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 18,
          paddingTop: 7,
          paddingBottom: 13,
        }}
      >
        <Pressable onPress={onBack} accessibilityRole="button" style={{ padding: 8, marginRight: 6 }}>
          <Text style={{ color: C.wine, fontSize: 30 }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.wine, fontSize: 21, fontWeight: '900' }}>{title}</Text>
          {!!subtitle && <Text style={{ color: C.muted, fontSize: 12, marginTop: 3 }}>{subtitle}</Text>}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 30 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <BottomNavigation activeTab="explore" onNavigate={onNavigate} />
    </SafeAreaView>
  );
}

function Card({ children }: React.PropsWithChildren) {
  return (
    <View
      style={{
        backgroundColor: C.card,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 18,
        padding: 16,
        marginTop: 11,
      }}
    >
      {children}
    </View>
  );
}

function ActionButton({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        backgroundColor: C.wine,
        borderRadius: 14,
        padding: 15,
        alignItems: 'center',
        marginTop: 16,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{title}</Text>
    </Pressable>
  );
}

const audienceLabel: Record<Audience, string> = {
  WOMEN: 'Women',
  MEN: 'Men',
  TEENAGERS: 'Teenagers',
  CHILDREN: 'Children',
};

const options: Record<string, string[]> = {
  SHIRT: ['Mandarin collar', 'French cuffs', 'Camp collar', 'Concealed placket'],
  TROUSERS: ['Flat front', 'Double pleat', 'Tapered leg', 'Wide leg'],
  KURTA: ['Angrakha', 'Side slit', 'Band collar', 'Asymmetric hem'],
  DRESS: ['Wrap bodice', 'Empire waist', 'Fit and flare', 'Panelled skirt'],
  BLOUSE: ['Princess seam', 'Boat neck', 'Tie back', 'Puff sleeves'],
  SHERWANI: ['Achkan', 'Bandhgala', 'Asymmetric buttons'],
};
const designTypes = [
  'Classic',
  'Modern',
  'Traditional',
  'Contemporary',
  'Minimal',
  'Embroidered',
  'Printed',
  'Floral',
  'A-line',
  'Straight cut',
  'Anarkali',
  'Fusion',
  'Casual',
  'Formal',
  'Festive',
  'Bridal / Occasion',
  'Party wear',
  'Layered',
  'Pleated',
];
const fabricOptions = [
  'Cotton',
  'Linen',
  'Silk',
  'Rayon',
  'Georgette',
  'Chiffon',
  'Velvet',
  'Denim',
  'Wool',
  'Other',
];
const sizeFitOptions = [
  'Made to measure',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'Slim fit',
  'Regular fit',
  'Relaxed fit',
  'Other / Custom',
];

export function CustomerStylesPage({
  audience,
  onBack,
  onNavigate,
  onSelect,
}: PageProps & { audience: Audience; onSelect: (style: GarmentStyle) => void }) {
  const [query, search] = useState('');
  const [group, filter] = useState('');
  const [styles, setStyles] = useState<GarmentStyle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    stylesService
      .list(audience)
      .then((items) => {
        if (active) setStyles(items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load styles.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [audience]);
  const results = styles.filter(
    (item) =>
      (!group || item.garmentType === group) &&
      [item.name, item.description, item.garmentType]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return (
    <PageFrame
      title={`${audienceLabel[audience]} styles`}
      subtitle={`Garments designed for ${audienceLabel[audience].toLowerCase()}`}
      onBack={onBack}
      onNavigate={onNavigate}
    >
      <TextInput
        placeholder="Search garments and services"
        accessibilityLabel="Search garments"
        value={query}
        onChangeText={search}
        style={fieldStyle}
        placeholderTextColor={C.muted}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
        {['', ...new Set(styles.map((x) => x.garmentType))].map((g) => (
          <Pressable
            key={g || 'all'}
            onPress={() => filter(g)}
            style={{
              padding: 11,
              borderRadius: 20,
              marginRight: 7,
              backgroundColor: g === group ? C.wine : C.cream,
            }}
          >
            <Text style={{ color: g === group ? 'white' : C.wine }}>{g || 'All services'}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {!loading && !!styles.length && !results.length && (
        <Button
          title="No matches · Clear filters"
          run={() => {
            filter('');
            search('');
          }}
        />
      )}
      {loading ? (
        <ActivityIndicator color={C.wine} size="large" style={{ marginTop: 35 }} />
      ) : error ? (
        <Card>
          <Text style={{ color: '#B42318' }}>{error}</Text>
        </Card>
      ) : styles.length === 0 ? (
        <Card>
          <Text style={{ color: C.wine, fontWeight: '800' }}>No styles available</Text>
          <Text style={{ color: C.muted, marginTop: 5 }}>Please check again later.</Text>
        </Card>
      ) : (
        results.map((style) => (
          <Pressable
            key={style.id}
            onPress={() => onSelect(style)}
            style={{
              backgroundColor: C.card,
              borderColor: C.border,
              borderWidth: 1,
              borderRadius: 17,
              padding: 17,
              marginTop: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 15,
                backgroundColor: C.cream,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 12,
              }}
            >
              <Icon
                size={25}
                color={C.wine}
                name={
                  style.garmentType === 'SHIRT'
                    ? 'tshirt-crew-outline'
                    : style.garmentType === 'TROUSERS'
                      ? 'tape-measure'
                      : 'hanger'
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '900' }}>{style.name}</Text>
              <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>{style.description}</Text>
            </View>
            <Text style={{ color: C.wine, fontSize: 24 }}>›</Text>
          </Pressable>
        ))
      )}
    </PageFrame>
  );
}

export function CustomerTailorsPage({
  audience,
  style,
  onBack,
  onNavigate,
  onSelect,
}: PageProps & { audience: Audience; style: GarmentStyle; onSelect: (tailor: TailorProfile) => void }) {
  const [tailors, setTailors] = useState<TailorProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNearby = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const coordinates = await getCurrentCoordinates();
      const response = await tailorService.findNearby(
        coordinates.latitude,
        coordinates.longitude,
        4000,
        audience,
      );
      // Category eligibility is enforced by the backend against Tailor.audiences.
      setTailors(response.data.filter((tailor) => tailor.acceptingOrders && tailor.verified));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to find nearby tailors.');
      setTailors([]);
    } finally {
      setLoading(false);
    }
  }, [audience]);

  useEffect(() => {
    const task = requestAnimationFrame(() => {
      void loadNearby();
    });
    return () => cancelAnimationFrame(task);
  }, [loadNearby]);

  return (
    <PageFrame
      title="Choose a tailor"
      subtitle={`${style.name} · ${audienceLabel[audience]}`}
      onBack={onBack}
      onNavigate={onNavigate}
    >
      <Card>
        <Text style={{ color: C.wine, fontWeight: '900' }}>Your selected category</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 }}>
          {(['WOMEN', 'MEN', 'TEENAGERS', 'CHILDREN'] as Audience[]).map((item) => (
            <View
              key={item}
              style={{
                borderRadius: 20,
                paddingHorizontal: 11,
                paddingVertical: 7,
                backgroundColor: item === audience ? C.wine : C.cream,
              }}
            >
              <Text
                style={{ color: item === audience ? '#FFFFFF' : C.wine, fontSize: 11, fontWeight: '800' }}
              >
                {audienceLabel[item]}
              </Text>
            </View>
          ))}
        </View>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 9 }}>
          Showing accepting tailors within 4 km who have selected the {audienceLabel[audience]} audience in
          their business profile.
        </Text>
        <Pressable
          onPress={() => {
            void loadNearby();
          }}
          style={{
            alignSelf: 'flex-start',
            marginTop: 11,
            paddingHorizontal: 13,
            paddingVertical: 9,
            borderRadius: 20,
            backgroundColor: C.cream,
          }}
        >
          <Text style={{ color: C.wine, fontWeight: '800', fontSize: 12 }}>Refresh nearby tailors</Text>
        </Pressable>
      </Card>
      {/* Loading indicator */}
      {loading ? (
        <ActivityIndicator color={C.wine} size="large" style={{ marginTop: 35 }} />
      ) : error ? (
        <Card>
          <Text style={{ color: '#B42318' }}>{error}</Text>
          <ActionButton
            title="Try again"
            onPress={() => {
              void loadNearby();
            }}
          />
        </Card>
      ) : tailors.length === 0 ? (
        <Card>
          <Text style={{ color: C.wine, fontWeight: '800' }}>No matching tailors within 4 km</Text>
          <Text style={{ color: C.muted, marginTop: 5 }}>
            Try again later, or choose another style. Tailors must save their shop location and select this
            audience in their business profile to appear here.
          </Text>
        </Card>
      ) : (
        tailors.map((tailor) => (
          <Pressable
            key={tailor.id}
            onPress={() => onSelect(tailor)}
            style={{
              backgroundColor: C.card,
              borderColor: C.border,
              borderWidth: 1,
              borderRadius: 17,
              padding: 15,
              marginTop: 11,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                backgroundColor: C.cream,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 12,
              }}
            >
              <Text style={{ color: C.wine, fontSize: 25 }}>✂</Text>
            </View>

            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontWeight: '900', fontSize: 15 }}>{tailor.shopName}</Text>

              <Text style={{ color: C.muted, fontSize: 11, marginTop: 4 }}>
                {tailor.specialization || (tailor.categories || []).join(', ') || 'Custom tailoring'}
              </Text>

              <Text style={{ color: C.wine, fontWeight: '800', fontSize: 12, marginTop: 5 }}>
                ★ {Number(tailor.rating || 0).toFixed(1)}
                {' · '}
                {tailor.distanceMeters != null
                  ? `${(tailor.distanceMeters / 1000).toFixed(1)} km away`
                  : 'Nearby'}
              </Text>
            </View>

            <Text style={{ color: C.wine, fontSize: 24 }}>›</Text>
          </Pressable>
        ))
      )}
    </PageFrame>
  );
}

export function CustomerTailorDetailPage({
  audience,
  style,
  tailor,
  onBack,
  onNavigate,
  onContinue,
}: PageProps & { audience: Audience; style: GarmentStyle; tailor: TailorProfile; onContinue: () => void }) {
  return (
    <PageFrame
      title="Tailor profile"
      subtitle="Review the tailor before continuing"
      onBack={onBack}
      onNavigate={onNavigate}
    >
      <Card>
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 78,
              height: 78,
              borderRadius: 24,
              backgroundColor: C.cream,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 36, color: C.wine }}>✂</Text>
          </View>
          <Text style={{ color: C.wine, fontWeight: '900', fontSize: 21, marginTop: 12 }}>
            {tailor.shopName}
          </Text>
          <Text style={{ color: C.muted, marginTop: 5 }}>
            ★ {Number(tailor.rating || 0).toFixed(1)} · {tailor.verified ? 'Verified tailor' : 'New tailor'}
          </Text>
        </View>
        <Text style={{ color: C.text, fontWeight: '900', marginTop: 20 }}>
          Categories this tailor supports
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 9 }}>
          {(tailor.categories || []).map((category) => (
            <View
              key={category}
              style={{
                backgroundColor: C.cream,
                borderRadius: 18,
                paddingHorizontal: 11,
                paddingVertical: 7,
              }}
            >
              <Text style={{ color: C.wine, fontSize: 11, fontWeight: '800' }}>{category}</Text>
            </View>
          ))}
          {!(tailor.categories || []).length && <Text style={{ color: C.muted }}>Custom tailoring</Text>}
        </View>
        {!!tailor.specialization && (
          <Text style={{ color: C.muted, marginTop: 9 }}>{tailor.specialization}</Text>
        )}
        <Text style={{ color: C.text, fontWeight: '900', marginTop: 15 }}>Order category</Text>
        <Text style={{ color: C.wine, fontWeight: '800', marginTop: 5 }}>
          {audienceLabel[audience]} · {style.name}
        </Text>
        {!!tailor.bio && <Text style={{ color: C.muted, lineHeight: 20, marginTop: 14 }}>{tailor.bio}</Text>}
      </Card>
      <Portfolio id={tailor.id} />
      <Reviews id={tailor.id} />
      <ActionButton title="Continue to fabric & measurements" onPress={onContinue} />
    </PageFrame>
  );
}

export function CustomerOrderDetailsPage({
  audience,
  style: initialStyle,
  tailor,
  onBack,
  onNavigate,
  onOrderPlaced,
}: PageProps & {
  audience: Audience;
  style: GarmentStyle;
  tailor: TailorProfile;
  onOrderPlaced: () => void;
}) {
  const { accessToken, user } = useAuth();
  type Cart = CreateCustomerOrderPayload['items'];
  const [cart, setCart] = useState<Cart>([]);
  const [style, choose] = useState(initialStyle);
  const [catalogue, setCatalogue] = useState<GarmentStyle[]>([initialStyle]);
  const [showBody, expandBody] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const dirty = React.useRef(false);
  useEffect(() => {
    let active = true;
    stylesService
      .list(audience)
      .then((v) => {
        if (active) setCatalogue(v);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [audience]);
  const [schedule, setSchedule] = useState<Schedule>();
  const [delivery, setDelivery] = useState({
    fullName: user?.fullName || '',
    phone: user?.phoneNumber || '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
  });
  const updateDelivery = (key: keyof typeof delivery, value: string) =>
    setDelivery((current) => ({ ...current, [key]: value }));
  const [fabric, setFabric] = useState('');
  const [customFabric, setCustomFabric] = useState('');
  const [sizeLabel, setSizeLabel] = useState('Made to measure');
  const [customSizeLabel, setCustomSizeLabel] = useState('');
  const [colour, dye] = useState('');
  const [designType, setDesignType] = useState('Classic');
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [selectedMeasurementProfileId, setSelectedMeasurementProfileId] = useState<number | null>(null);
  const effectiveFabric = fabric === 'Other' ? customFabric.trim() : fabric;
  const effectiveSizeLabel = sizeLabel === 'Other / Custom' ? customSizeLabel.trim() : sizeLabel;
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const [method, setMethod] = useState<'MANUAL' | 'CAMERA_ASSISTED'>('MANUAL');
  const [measurementValues, setMeasurementValues] = useState<Record<string, string>>({});
  const [fitName, nameFit] = useState('');
  const [notes, setNotes] = useState('');
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dialog, setDialog] = useState<{
    kind: 'confirm' | 'success' | 'error' | 'info';
    title: string;
    message: string;
    orderId?: number;
  } | null>(null);
  const [savedMeasurementProfiles, setSavedMeasurementProfiles] = useState<MeasurementProfile[]>([]);
  const measurementRecord = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(measurementValues)
          .filter(([, v]) => v.trim())
          .map(([k, v]) => [k, Number(v)]),
      ),
    [measurementValues],
  );
  const matchingMeasurementProfiles = savedMeasurementProfiles.filter(
    (profile) =>
      profile.garmentType === style.garmentType && (!profile.audience || profile.audience === audience),
  );

  const populateAddressFromLocation = async (askPermission: boolean) => {
    setResolvingAddress(true);
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted && askPermission)
        permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted)
        throw new Error('Location permission is not enabled. You can enter your delivery address manually.');
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const result = (
        await Location.reverseGeocodeAsync({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        })
      )[0];
      if (!result)
        throw new Error('Could not resolve an address from these coordinates. Please enter it manually.');
      const streetLine = [result.streetNumber, result.street || result.name].filter(Boolean).join(' ').trim();
      setDelivery((current) => ({
        ...current,
        addressLine1: current.addressLine1.trim() ? current.addressLine1 : streetLine,
        addressLine2: current.addressLine2.trim()
          ? current.addressLine2
          : result.district || result.subregion || '',
        city: current.city.trim() ? current.city : result.city || result.subregion || '',
        state: current.state.trim() ? current.state : result.region || '',
        postalCode: current.postalCode.trim() ? current.postalCode : result.postalCode || '',
        country: current.country.trim() ? current.country : result.country || 'India',
      }));
      setDialog({
        kind: 'info',
        title: 'Address suggested',
        message:
          'We filled the address using your current location. Please verify the house number, street and PIN code before sending your request.',
      });
    } catch (error) {
      setDialog({
        kind: 'error',
        title: 'Could not get delivery address',
        message: error instanceof Error ? error.message : 'Please enter your address manually.',
      });
    } finally {
      setResolvingAddress(false);
    }
  };

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    measurementsService
      .list(accessToken)
      .then((profiles) => {
        if (!active) return;
        setSavedMeasurementProfiles(profiles);
        const best = matching(
          {
            garmentType: style.garmentType as MeasurementProfile['garmentType'],
            audience,
            measurements: {},
            unit: 'cm',
          },
          profiles,
          style.measurementFields.map((f) => f.key),
        )[0];
        if (best && !dirty.current) {
          setSelectedMeasurementProfileId(best.id);
          setMeasurementValues((current) =>
            Object.keys(current).length
              ? current
              : Object.fromEntries(Object.entries(best.measurements).map(([k, v]) => [k, String(v)])),
          );
          setUnit(best.unit || 'cm');
        }
      })
      .catch(() => {
        if (active) setSavedMeasurementProfiles([]);
      });
    return () => {
      active = false;
    };
  }, [accessToken, audience, style.garmentType, style.measurementFields]);

  useEffect(() => {
    let active = true;
    Location.getForegroundPermissionsAsync()
      .then((permission) => {
        if (active && permission.granted) void populateAddressFromLocation(false);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const applyMeasurementProfile = (profile: MeasurementProfile) => {
    dirty.current = true;
    setSelectedMeasurementProfileId(profile.id);
    const missing = style.measurementFields.filter((field) => profile.measurements[field.key] === undefined);
    if (missing.length) {
      setDialog({
        kind: 'info',
        title: 'Measurement profile needs review',
        message: `This saved profile is missing: ${missing.map((field) => field.label).join(', ')}. Fill those fields manually before sending the request.`,
      });
    }
    setMeasurementValues(
      Object.fromEntries(Object.entries(profile.measurements).map(([k, v]) => [k, String(v)])),
    );
    setUnit('cm');
  };

  const [previews, preview] = useState<Record<string, string>>({});
  const addPhoto = async (camera = false, replace?: number) => {
    if (!accessToken || uploadingPhoto || (replace === undefined && referenceImages.length >= 10)) return;
    setUploadingPhoto(true);
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted)
        throw Error('Allow camera access or choose a photo from your gallery.');
      const pick = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const result = await pick({ mediaTypes: ['images'], quality: 0.8 });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (
        (asset.fileSize ?? 0) > 10000000 ||
        (asset.mimeType && !['image/png', 'image/jpeg', 'image/webp'].includes(asset.mimeType))
      )
        throw Error('Choose a JPEG, PNG or WebP up to 10 MB.');
      const key = await mediaService.uploadOrderReference(asset, accessToken);
      preview((old) => ({ ...old, [key]: asset.uri }));
      setReferenceImages((old) =>
        replace === undefined ? [...old, key] : old.map((k, i) => (i === replace ? key : k)),
      );
      if (camera) setMethod('CAMERA_ASSISTED');
    } catch (error) {
      setDialog({
        kind: 'error',
        title: 'Photo upload failed',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const addToCart = () => {
    if (cart.length >= 10) return;
    if (!effectiveFabric) {
      setDialog({
        kind: 'error',
        title: 'Choose a fabric',
        message: 'Select a fabric or enter the fabric name under Other.',
      });
      return;
    }
    if (!effectiveSizeLabel) {
      setDialog({
        kind: 'error',
        title: 'Choose a size or fit',
        message: 'Select a size/fit or enter your custom details.',
      });
      return;
    }
    const missing = style.measurementFields.filter(
      (field) =>
        !measurementValues[field.key]?.trim() ||
        !Number.isFinite(Number(measurementValues[field.key])) ||
        Number(measurementValues[field.key]) <= 0,
    );
    if (missing.length) {
      setDialog({
        kind: 'error',
        title: 'Measurements incomplete',
        message: `Please enter valid ${missing.map((field) => field.label).join(', ')} measurements before sending your request.`,
      });
      return;
    }
    if (method === 'CAMERA_ASSISTED' && referenceImages.length === 0) {
      setDialog({
        kind: 'error',
        title: 'Add a reference photo',
        message: 'Capture a reference photo or switch to manual measurement entry before continuing.',
      });
      return;
    }
    if (Object.values(measurementRecord).some((n) => !(n > 0) || n * (unit === 'in' ? 2.54 : 1) > 500)) {
      setDialog({
        kind: 'error',
        title: 'Check measurements',
        message: 'Enter positive values up to 500 cm or leave optional fields blank.',
      });
      return;
    }
    setCart([
      ...cart,
      {
        garmentType: style.name,
        audience,
        fabric: effectiveFabric,
        sizeLabel: effectiveSizeLabel,
        designType,
        garmentColor: colour || undefined,
        measurementMethod: method,
        measurementUnit: unit,
        measurements: measurementRecord,
        notes: notes.trim() || undefined,
        referenceImages,
        quantity,
        measurementProfileId: selectedMeasurementProfileId ?? undefined,
      },
    ]);
    setReferenceImages([]);
    setMethod('MANUAL');
    setNotes('');
    setQuantity(1);
  };
  const submitOrder = () => {
    if (!cart.length) return;
    if (
      schedule &&
      [schedule.pickup, schedule.drop].some((v) => v !== undefined && !/^\d{4}-\d{2}-\d{2}\//.test(v))
    ) {
      setDialog({
        kind: 'error',
        title: 'Check handoff dates',
        message: 'Use YYYY-MM-DD for each selected date.',
      });
      return;
    }
    if (
      !delivery.fullName.trim() ||
      !/^\+?[0-9][0-9\s-]{7,15}$/.test(delivery.phone.trim()) ||
      !delivery.addressLine1.trim() ||
      !delivery.city.trim() ||
      !delivery.state.trim() ||
      !/^[A-Za-z0-9 -]{3,12}$/.test(delivery.postalCode.trim())
    ) {
      setDialog({
        kind: 'error',
        title: 'Delivery details needed',
        message:
          'Please add a valid name, phone number and complete delivery address so the tailor can review your request.',
      });
      return;
    }
    const summary = cart
      .map(
        (item) =>
          item.quantity +
          ' × ' +
          item.garmentType +
          ' · ' +
          [item.fabric, item.garmentColor].filter(Boolean).join(' / ') +
          ' · ' +
          item.designType +
          ' · ' +
          item.sizeLabel +
          '\n' +
          Object.entries(item.measurements)
            .map(([k, v]) => k + ' ' + v + ' ' + item.measurementUnit)
            .join(', '),
      )
      .join('\n\n');
    setDialog({
      kind: 'confirm',
      title: 'Review your cart',
      message: [
        tailor.shopName,
        delivery.fullName + ' · ' + delivery.phone,
        [
          delivery.addressLine1,
          delivery.addressLine2,
          delivery.city,
          delivery.state,
          delivery.postalCode,
          delivery.country,
        ]
          .filter(Boolean)
          .join(', '),
        ...(schedule
          ? [
              [
                schedule.priority + ' · Requested, subject to approval',
                schedule.pickup && 'Pickup ' + when(schedule.pickup),
                schedule.drop && 'Delivery ' + when(schedule.drop),
                schedule.instructions,
              ]
                .filter(Boolean)
                .join('\n'),
            ]
          : []),
        summary,
        'You will receive one quote. Apply a coupon before payment.',
      ].join('\n\n'),
    });
  };

  const confirmOrder = async () => {
    if (!accessToken || submitting) return;
    setSubmitting(true);
    setDialog(null);
    try {
      const order = await ordersService.create(
        {
          tailorId: tailor.id,
          schedule,
          deliveryDetails: { ...delivery, addressLine2: delivery.addressLine2.trim() || undefined },
          items: cart,
        },
        accessToken,
      );
      setCart([]);
      setSchedule(undefined);
      const notificationBody = `Your request #${order.id} has been sent to ${tailor.shopName}. The tailor will review it and send a final quote.`;

      setDialog({
        kind: 'success',
        title: 'Order request placed',
        message: notificationBody + ' You can follow updates in Notifications and My Orders.',
        orderId: order.id,
      });
    } catch (error) {
      setDialog({
        kind: 'error',
        title: 'Could not send your request',
        message: error instanceof Error ? error.message : 'Please check your connection and try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageFrame
        title="Order details"
        subtitle={`${style.name} · ${tailor.shopName}`}
        onBack={onBack}
        onNavigate={onNavigate}
      >
        <Card>
          <Text style={{ color: C.wine, fontWeight: '900', fontSize: 16 }}>01 Design direction</Text>
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 5 }}>
            Select the style direction that best matches what you have in mind. You can add more specific
            instructions below.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {[...(options[style.garmentType] ?? []), ...designTypes].map((item) => (
              <Pressable
                key={item}
                onPress={() => setDesignType(item)}
                disabled={submitting}
                style={{
                  borderWidth: 1,
                  borderColor: designType === item ? C.wine : C.border,
                  backgroundColor: designType === item ? C.cream : '#FFFFFF',
                  paddingHorizontal: 13,
                  paddingVertical: 9,
                  borderRadius: 22,
                }}
              >
                <Text style={{ color: C.wine, fontWeight: '800', fontSize: 12 }}>{item}</Text>
              </Pressable>
            ))}
          </View>
          <Button
            title={uploadingPhoto ? 'Uploading…' : 'Choose design photo · ' + referenceImages.length + '/10'}
            disabled={uploadingPhoto || submitting || referenceImages.length >= 10}
            run={() => addPhoto()}
          />
          <Text style={{ color: C.muted, marginTop: 8 }}>
            Attach only photos you want to share with the tailor. Removing a photo detaches it from this
            draft.
          </Text>
          {referenceImages.map((ref, i) => (
            <View key={ref} style={{ marginTop: 12 }}>
              <Image
                accessibilityLabel={'Reference ' + (i + 1)}
                source={{ uri: previews[ref] }}
                style={{ width: '100%', height: 190, borderRadius: 14, backgroundColor: C.bg }}
                resizeMode="contain"
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-evenly' }}>
                <Button
                  title="Replace"
                  disabled={uploadingPhoto || submitting}
                  run={() => addPhoto(false, i)}
                />
                <Button
                  title="Remove"
                  disabled={uploadingPhoto || submitting}
                  run={() => setReferenceImages(referenceImages.filter((k) => k !== ref))}
                />
              </View>
            </View>
          ))}
        </Card>
        <Card>
          <Text style={{ color: C.wine, fontWeight: '900', fontSize: 16 }}>02 Fabric & fit</Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 16,
            }}
          >
            <Text style={{ color: C.text, fontWeight: '700' }}>Colour · {colour || 'Decide later'}</Text>
            {!!colour && (
              <Pressable onPress={() => dye('')} hitSlop={10}>
                <Text style={{ color: C.wine }}>Clear</Text>
              </Pressable>
            )}
          </View>
          <Colours value={colour} select={dye} />
          <SelectField
            label="Fabric"
            value={fabric}
            options={fabricOptions}
            onChange={setFabric}
            disabled={submitting}
          />
          {fabric === 'Other' && (
            <TextInput
              value={customFabric}
              onChangeText={setCustomFabric}
              editable={!submitting}
              placeholder="Enter fabric name"
              placeholderTextColor={C.muted}
              style={fieldStyle}
            />
          )}
          <SelectField
            label="Size / fit"
            value={sizeLabel}
            options={sizeFitOptions}
            onChange={setSizeLabel}
            disabled={submitting}
          />
          {sizeLabel === 'Other / Custom' && (
            <TextInput
              value={customSizeLabel}
              onChangeText={setCustomSizeLabel}
              editable={!submitting}
              placeholder="Enter size or fit details"
              placeholderTextColor={C.muted}
              style={fieldStyle}
            />
          )}
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 13 }}>MEASUREMENT UNIT</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {(['cm', 'in'] as const).map((value) => (
              <Pressable
                key={value}
                onPress={() => {
                  if (unit !== value) {
                    dirty.current = true;
                    setMeasurementValues(convert(measurementValues, value === 'cm' ? 2.54 : 1 / 2.54));
                    setUnit(value);
                  }
                }}
                disabled={submitting}
                style={{
                  backgroundColor: unit === value ? C.wine : C.cream,
                  borderRadius: 20,
                  paddingHorizontal: 18,
                  paddingVertical: 9,
                }}
              >
                <Text style={{ color: unit === value ? '#FFFFFF' : C.wine, fontWeight: '800' }}>{value}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
        <Card>
          <Text style={{ color: C.wine, fontWeight: '900', fontSize: 16 }}>
            03 Measurements · {audienceLabel[audience]}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 13 }}>
            {(
              [
                { value: 'MANUAL', label: 'Enter manually' },
                { value: 'CAMERA_ASSISTED', label: 'Use camera' },
              ] as const
            ).map((item) => (
              <Pressable
                key={item.value}
                onPress={() => {
                  setMethod(item.value);
                }}
                disabled={submitting}
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: method === item.value ? C.wine : C.border,
                  backgroundColor: method === item.value ? C.cream : '#FFFFFF',
                  borderRadius: 12,
                  padding: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: C.wine, fontWeight: '800', fontSize: 12 }}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          {method === 'CAMERA_ASSISTED' && (
            <View style={{ backgroundColor: '#FFF7E8', borderRadius: 12, padding: 12, marginTop: 12 }}>
              <Text style={{ color: C.text, fontWeight: '800' }}>Camera-assisted reference</Text>
              <Text style={{ color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }}>
                Capture a reference photo for your tailor. This camera flow does not calculate body dimensions
                yet; enter and verify every measurement manually with a measuring tape. Do not rely on a photo
                as a measurement.
              </Text>
              <Pressable
                onPress={() => void addPhoto(true)}
                disabled={uploadingPhoto || submitting || referenceImages.length >= 10}
                style={{
                  backgroundColor: C.wine,
                  borderRadius: 10,
                  padding: 12,
                  alignItems: 'center',
                  marginTop: 10,
                  opacity: uploadingPhoto ? 0.6 : 1,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                  {uploadingPhoto ? 'Uploading…' : 'Open camera & add reference photo'}
                </Text>
              </Pressable>
              <Text style={{ color: C.muted, fontSize: 11, marginTop: 7 }}>
                {referenceImages.length} reference photo(s) added
              </Text>
            </View>
          )}
          {matchingMeasurementProfiles.length > 0 && (
            <View style={{ marginTop: 16, padding: 12, borderRadius: 12, backgroundColor: C.cream }}>
              <Text style={{ color: C.wine, fontWeight: '900' }}>Use a saved measurement profile</Text>
              <Text style={{ color: C.muted, fontSize: 11, marginTop: 4 }}>
                Only profiles for {style.garmentType} are shown. Review each value before confirming.
              </Text>
              {matchingMeasurementProfiles.map((profile) => (
                <Pressable
                  key={profile.id}
                  onPress={() => applyMeasurementProfile(profile)}
                  disabled={submitting}
                  style={{
                    padding: 10,
                    marginTop: 8,
                    backgroundColor: '#FFFFFF',
                    borderRadius: 9,
                    borderWidth: selectedMeasurementProfileId === profile.id ? 1 : 0,
                    borderColor: C.wine,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ color: C.wine, fontWeight: '800' }}>{profile.name}</Text>
                    <Text style={{ color: C.wine, fontSize: 11, fontWeight: '800' }}>
                      {selectedMeasurementProfileId === profile.id ? 'Selected ✓' : 'Use profile'}
                    </Text>
                  </View>
                  <Text style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>
                    {Object.keys(profile.measurements).length} saved values · {profile.unit}
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 }}>
                    {style.measurementFields
                      .filter((field) => profile.measurements[field.key] !== undefined)
                      .map((field) => (
                        <Text key={field.key} style={{ color: C.text, fontSize: 10 }}>
                          {field.label}: {profile.measurements[field.key]} {profile.unit}
                        </Text>
                      ))}
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          <Studio
            styleName={style.name}
            profiles={matchingMeasurementProfiles}
            fields={style.measurementFields.map((f) => f.key)}
            look={{
              designType,
              fabric: effectiveFabric,
              garmentColor: colour || undefined,
              sizeLabel: effectiveSizeLabel,
            }}
            apply={(vals, u, id) => {
              dirty.current = true;
              setMeasurementValues(vals);
              setUnit(u);
              setSelectedMeasurementProfileId(id ?? null);
              expandBody(true);
            }}
            draft={{
              audience,
              garmentType: style.garmentType as MeasurementProfile['garmentType'],
              unit,
              measurements: measurementRecord,
            }}
          />
          <Text style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>
            Preview a saved fit or adjust a sample. Verify the numbers with a tape before ordering.
          </Text>
          <Text style={{ color: C.wine, fontWeight: '900', marginTop: 17 }}>Enter measurements ({unit})</Text>
          {[
            ...style.measurementFields,
            ...(showBody ? optionalBody : [])
              .filter(
                (k) =>
                  !style.measurementFields.some((f) => f.key === k) &&
                  !(k === 'chest' && style.measurementFields.some((f) => f.key === 'bust')),
              )
              .map((key) => ({ key, label: key.replace(/([A-Z])/g, ' $1') + ' · optional' })),
          ].map((field) => (
            <View key={field.key} style={{ marginTop: 12 }}>
              <Text style={{ color: C.muted, fontSize: 12 }}>{field.label.toUpperCase()}</Text>
              <TextInput
                value={measurementValues[field.key] || ''}
                onChangeText={(value) => {
                  dirty.current = true;
                  setMeasurementValues((current) => ({
                    ...current,
                    [field.key]: value.replace(/[^0-9.]/g, ''),
                  }));
                }}
                editable={!submitting}
                keyboardType="decimal-pad"
                placeholder={`Enter ${field.label.toLowerCase()}`}
                placeholderTextColor={C.muted}
                style={fieldStyle}
              />
            </View>
          ))}
          <Button
            title={showBody ? 'Hide extra measurements' : 'Personalise the mannequin · Optional measurements'}
            run={() => expandBody(!showBody)}
          />

          <Fold title="Save a copy to My fit">
            <Text style={{ color: C.muted, marginVertical: 8 }}>
              Save these values as a new {style.garmentType.toLowerCase()} profile after checking your
              measurements.
            </Text>
            <TextInput
              placeholder="Profile name"
              placeholderTextColor={C.muted}
              style={fieldStyle}
              maxLength={100}
              value={fitName}
              onChangeText={nameFit}
            />
            <Button
              title="Save new fit profile"
              disabled={!accessToken || !fitName.trim() || submitting}
              run={async () => {
                const cm = Object.fromEntries(
                  Object.entries(measurementRecord).map(([k, n]) => [k, n * (unit === 'in' ? 2.54 : 1)]),
                );
                if (
                  style.measurementFields.some((f) => !(cm[f.key] > 0)) ||
                  Object.values(cm).some((v) => !(v > 0 && v <= 500))
                )
                  throw Error('Complete all required dimensions and check your units.');
                const saved = await measurementsService.create(
                  {
                    name: fitName.trim(),
                    audience,
                    unit: 'cm',
                    garmentType: style.garmentType as MeasurementProfile['garmentType'],
                    measurements: cm,
                  },
                  accessToken!,
                );
                setSavedMeasurementProfiles((old) => [saved, ...old]);
                nameFit('');
                setDialog({
                  kind: 'info',
                  title: 'Profile saved',
                  message: saved.name + ' is available in My fit.',
                });
              }}
            />
          </Fold>
        </Card>
        <Card>
          <Text style={{ color: C.wine, fontWeight: '900', fontSize: 16 }}>Additional instructions</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            editable={!submitting}
            multiline
            placeholder="Preferred fit, design details, lining, buttons, or anything else the tailor should know"
            placeholderTextColor={C.muted}
            style={[fieldStyle, { minHeight: 90, textAlignVertical: 'top' }]}
          />
        </Card>
        <View style={{ backgroundColor: C.cream, borderRadius: 15, padding: 15, marginTop: 14 }}>
          <Text style={{ color: C.wine, fontWeight: '900' }}>What happens next?</Text>
          <Text style={{ color: C.muted, fontSize: 12, lineHeight: 19, marginTop: 6 }}>
            Your request goes to {tailor.shopName}. The tailor reviews your fabric choice, design and
            measurements, then sends a final quote. Razorpay payment becomes available in My Orders after the
            quote is shared.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' }}>
          <Button title="   −   " disabled={quantity === 1} run={() => setQuantity(quantity - 1)} />
          <Text>Quantity · {quantity}</Text>
          <Button title="   +   " disabled={quantity === 20} run={() => setQuantity(quantity + 1)} />
        </View>
        <ActionButton
          title="Add to cart"
          disabled={cart.length >= 10 || submitting || uploadingPhoto}
          onPress={addToCart}
        />
        <Card>
          <Text style={{ color: C.wine, fontWeight: '900', fontSize: 16 }}>04 Delivery details</Text>
          <Preferences value={schedule} set={setSchedule} />
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 10 }}>FULL NAME</Text>
          <TextInput
            value={delivery.fullName}
            onChangeText={(v) => updateDelivery('fullName', v)}
            editable={!submitting}
            placeholder="Recipient full name"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>PHONE NUMBER</Text>
          <TextInput
            value={delivery.phone}
            onChangeText={(v) => updateDelivery('phone', v)}
            editable={!submitting}
            keyboardType="phone-pad"
            placeholder="+91 98765 43210"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>ADDRESS</Text>
          <Pressable
            disabled={submitting || resolvingAddress}
            onPress={() => {
              void populateAddressFromLocation(true);
            }}
            style={{
              alignSelf: 'flex-start',
              backgroundColor: C.cream,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 18,
              marginTop: 8,
              opacity: resolvingAddress ? 0.6 : 1,
            }}
          >
            <Text style={{ color: C.wine, fontSize: 11, fontWeight: '800' }}>
              {resolvingAddress ? 'Finding address…' : 'Use my current location'}
            </Text>
          </Pressable>
          <Text style={{ color: C.muted, fontSize: 10, marginTop: 5 }}>
            Address is suggested from your coordinates. Verify and edit it before confirming.
          </Text>
          <TextInput
            value={delivery.addressLine1}
            onChangeText={(v) => updateDelivery('addressLine1', v)}
            editable={!submitting}
            placeholder="House / flat, street, building"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
          <TextInput
            value={delivery.addressLine2}
            onChangeText={(v) => updateDelivery('addressLine2', v)}
            editable={!submitting}
            placeholder="Landmark / area (optional)"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>CITY</Text>
          <TextInput
            value={delivery.city}
            onChangeText={(v) => updateDelivery('city', v)}
            editable={!submitting}
            placeholder="City"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>STATE</Text>
          <TextInput
            value={delivery.state}
            onChangeText={(v) => updateDelivery('state', v)}
            editable={!submitting}
            placeholder="State"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>PIN / POSTAL CODE</Text>
          <TextInput
            value={delivery.postalCode}
            onChangeText={(v) => updateDelivery('postalCode', v)}
            editable={!submitting}
            keyboardType="number-pad"
            placeholder="PIN code"
            placeholderTextColor={C.muted}
            style={fieldStyle}
          />
        </Card>
        {!!cart.length && (
          <Card>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.wine }}>Cart · {tailor.shopName}</Text>
            <Text style={{ marginTop: 6, color: C.muted }}>
              Only items below will be sent. Leaving this screen clears the cart.
            </Text>
            {cart.map((item, i) => (
              <View key={i} style={{ borderBottomWidth: 1, borderColor: C.border, paddingVertical: 10 }}>
                <Text>
                  {item.quantity} × {item.garmentType} ·{' '}
                  {[item.fabric, item.garmentColor].filter(Boolean).join(' / ')} · {item.designType} ·{' '}
                  {item.sizeLabel}
                </Text>
                <Studio
                  readonly
                  look={item}
                  styleName={item.garmentType}
                  draft={{
                    audience: item.audience,
                    garmentType: family(item.garmentType),
                    unit: item.measurementUnit,
                    measurements: item.measurements,
                  }}
                />
                <ScrollView horizontal>
                  {item.referenceImages?.map((k) => (
                    <Image
                      key={k}
                      source={{ uri: previews[k] }}
                      style={{ width: 72, height: 72, borderRadius: 9, margin: 5 }}
                    />
                  ))}
                </ScrollView>
                <Pressable
                  disabled={submitting}
                  onPress={() => setCart(cart.filter((_, j) => i !== j))}
                  style={{ paddingVertical: 9 }}
                >
                  <Text style={{ color: C.wine }}>Remove</Text>
                </Pressable>
              </View>
            ))}
            <Text style={{ marginVertical: 10, color: C.muted }}>
              Choose another style to customise above
            </Text>
            <ScrollView horizontal>
              {catalogue.map((next) => (
                <Pressable
                  key={next.id}
                  disabled={submitting || uploadingPhoto}
                  style={{
                    padding: 12,
                    marginRight: 5,
                    backgroundColor: next.id === style.id ? C.cream : C.bg,
                    borderRadius: 14,
                  }}
                  onPress={() => {
                    if (next.id !== style.id) {
                      dirty.current = false;
                      choose(next);
                      dye('');
                      setDesignType('Classic');
                      setUnit('cm');
                      setMeasurementValues({});
                      setSelectedMeasurementProfileId(null);
                      setNotes('');
                      setReferenceImages([]);
                      setMethod('MANUAL');
                      setQuantity(1);
                    }
                  }}
                >
                  <Text>{next.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <ActionButton
              title={submitting ? 'Sending request…' : 'Review cart & request quote'}
              onPress={submitOrder}
              disabled={submitting || uploadingPhoto}
            />
          </Card>
        )}
      </PageFrame>
      <Modal
        transparent
        visible={dialog !== null}
        animationType="fade"
        onRequestClose={() => {
          if (!submitting) setDialog(null);
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(28, 16, 20, 0.55)',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View
            style={{
              backgroundColor: C.card,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: C.border,
              padding: 20,
              maxHeight: '82%',
            }}
          >
            <View
              style={{ width: 42, height: 4, borderRadius: 4, backgroundColor: C.gold, marginBottom: 15 }}
            />
            {dialog?.kind === 'success' && (
              <Reveal>
                <Text style={{ color: C.wine, fontWeight: '800', fontSize: 26, marginBottom: 8 }}>✓</Text>
              </Reveal>
            )}
            <Text style={{ color: C.wine, fontSize: 19, fontWeight: '900' }}>{dialog?.title || ''}</Text>
            <ScrollView style={{ marginTop: 10 }} showsVerticalScrollIndicator={false}>
              <Text style={{ color: C.text, fontSize: 13, lineHeight: 21 }}>{dialog?.message || ''}</Text>
            </ScrollView>
            <Pressable
              disabled={submitting}
              onPress={() => {
                if (dialog?.kind === 'confirm') {
                  void confirmOrder();
                  return;
                }
                if (dialog?.kind === 'success') {
                  setDialog(null);
                  onOrderPlaced();
                  return;
                }
                setDialog(null);
              }}
              style={{
                backgroundColor: C.wine,
                borderRadius: 13,
                padding: 14,
                alignItems: 'center',
                marginTop: 17,
                opacity: submitting ? 0.6 : 1,
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>
                {dialog?.kind === 'confirm'
                  ? 'Confirm request'
                  : dialog?.kind === 'success'
                    ? 'Go to My Orders'
                    : 'Understood'}
              </Text>
            </Pressable>
            {dialog?.kind === 'confirm' && (
              <Pressable
                onPress={() => setDialog(null)}
                disabled={submitting}
                style={{ padding: 12, alignItems: 'center', marginTop: 4 }}
              >
                <Text style={{ color: C.muted, fontWeight: '700' }}>Review details again</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const fieldStyle = {
  backgroundColor: '#FFFFFF',
  borderColor: C.border,
  borderWidth: 1,
  borderRadius: 12,
  paddingHorizontal: 13,
  paddingVertical: 12,
  color: C.text,
  marginTop: 7,
};
