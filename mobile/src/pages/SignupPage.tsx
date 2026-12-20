import { ShopFields, servicesFrom, type Audience } from '../components/ShopFields';
import type { GoogleDraft } from '../services/authService';
import { Alert } from '../utils/appAlert';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AuthButton from '../components/AuthButton';
import AuthHeader from '../components/AuthHeader';
import AuthInput from '../components/AuthInput';
import { useAuth } from '../context/AuthContext';
import { C } from '../theme/colors';
import type { SignupRole } from './SignupRolePage';

type Props = { role: SignupRole; onBack: () => void; onLogin: () => void };

function normalizeIndianPhoneNumber(value: string): string | null {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (trimmed.startsWith('+') && /^\+[1-9]\d{7,14}$/.test(`+${digits}`)) return `+${digits}`;
  return null;
}

export default function SignupPage({ role, onBack, onLogin }: Props) {
  const { signUp, previewGoogle, registerGoogle } = useAuth();
  const [google, setGoogle] = useState<GoogleDraft | null>(null);
  const beginGoogle = async () => {
    setSubmitting(true);
    try {
      const draft = await previewGoogle(role === 'TAILOR' ? 'TAILOR' : 'CUSTOMER');
      setGoogle(draft);
      if (draft.fullName) setFullName(draft.fullName);
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      Alert.alert('Google sign-up failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setSubmitting(false);
    }
  };
  const [fullName, setFullName] = useState('');
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [services, setServices] = useState('');
  const [shopName, setShopName] = useState('');
  const [experience, setExperience] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isTailor = role === 'TAILOR';

  const handleSignup = async () => {
    const normalizedEmail = google?.email || email.trim().toLowerCase();
    const normalizedPhone = normalizeIndianPhoneNumber(phoneNumber);
    if (
      !fullName.trim() ||
      !normalizedEmail ||
      !phoneNumber.trim() ||
      (!google && (!password || !confirmPassword))
    ) {
      Alert.alert('Missing details', 'Please complete all required fields.');
      return;
    }
    if (!normalizedPhone) {
      Alert.alert('Invalid phone number', 'Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (isTailor && (!audiences.length || !servicesFrom(services).length)) {
      Alert.alert('Shop details', 'Select your audience and enter a service.');
      return;
    }
    if (isTailor && (!shopName.trim() || !experience.trim() || !specialization.trim())) {
      Alert.alert('Missing tailor details', 'Enter your shop name, experience and specialization.');
      return;
    }
    if (
      isTailor &&
      (!Number.isInteger(Number(experience)) || Number(experience) < 0 || Number(experience) > 80)
    ) {
      Alert.alert('Invalid experience', 'Enter a whole number between 0 and 80.');
      return;
    }
    if (!google && password.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }
    if (!google && password !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Please enter matching passwords.');
      return;
    }

    setSubmitting(true);
    try {
      const details = {
        fullName: fullName.trim(),

        phoneNumber: normalizedPhone,

        role,
        ...(isTailor
          ? {
              shopName: shopName.trim(),
              audiences,
              categories: servicesFrom(services),
              experience: Number(experience),
              specialization: specialization.trim(),
            }
          : {}),
      };
      if (google) await registerGoogle(google, details);
      else await signUp({ ...details, password, email: normalizedEmail });
    } catch (error) {
      Alert.alert('Registration failed', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={{ padding: 24, paddingBottom: 48, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <AuthHeader title={`${isTailor ? 'Tailor' : 'Customer'} Registration`} onBack={onBack} />
          <Text style={{ fontSize: 24, fontWeight: '800', color: C.wine }}>Create your account</Text>
          <Text style={{ color: C.muted, marginTop: 8, marginBottom: 22 }}>
            {isTailor
              ? 'Tell us about yourself and your tailoring business.'
              : 'Create your customer account to get started.'}
          </Text>
          {google ? (
            <View style={{ marginBottom: 18 }}>
              <Text style={{ fontWeight: '700', color: C.wine }}>Google account · {google.email}</Text>
              <Text style={{ color: C.muted, marginTop: 6 }}>
                Confirm your details below. No password needed.
              </Text>
              <AuthButton
                title="Change sign-up method"
                outline
                disabled={submitting}
                onPress={() => {
                  setGoogle(null);
                  setFullName('');
                }}
              />
            </View>
          ) : (
            <View style={{ marginBottom: 18 }}>
              <AuthButton title="Sign up with Google" outline onPress={beginGoogle} disabled={submitting} />
              <Text style={{ textAlign: 'center', marginTop: 18, color: C.muted }}>
                or register with email
              </Text>
            </View>
          )}
          <View>
            {google?.fullName ? (
              <Text style={{ marginBottom: 16, color: C.wine }}>Full name · {google.fullName}</Text>
            ) : (
              <AuthInput
                placeholder="Full Name"
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
                autoComplete="name"
              />
            )}
            {isTailor && (
              <>
                <AuthInput
                  placeholder="Shop / Business Name"
                  value={shopName}
                  onChangeText={setShopName}
                  autoCapitalize="words"
                />
                <ShopFields
                  audiences={audiences}
                  setAudiences={setAudiences}
                  services={services}
                  setServices={setServices}
                  specialty={specialization}
                  setSpecialty={setSpecialization}
                  required
                />
                <AuthInput
                  placeholder="Years of Experience"
                  value={experience}
                  onChangeText={setExperience}
                  keyboardType="number-pad"
                />
              </>
            )}
            {!google && (
              <AuthInput
                placeholder="Email Address"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />
            )}
            <AuthInput
              placeholder="Phone Number"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              keyboardType="phone-pad"
              autoComplete="tel"
            />
            {!google && (
              <>
                <AuthInput
                  placeholder="Password (minimum 8 characters)"
                  value={password}
                  onChangeText={setPassword}
                  secure
                  autoComplete="new-password"
                />
                <AuthInput
                  placeholder="Confirm Password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secure
                  autoComplete="new-password"
                />
              </>
            )}
            <AuthButton
              title={google && isTailor ? 'Complete shop registration' : 'Create Account'}
              onPress={handleSignup}
              loading={submitting}
              disabled={submitting}
            />
          </View>
          <Pressable onPress={onLogin} style={{ marginTop: 22, alignItems: 'center' }}>
            <Text style={{ color: C.wine }}>Already have an account? Login</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
