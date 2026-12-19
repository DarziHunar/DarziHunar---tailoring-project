import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text, View } from "react-native";
import AuthButton from "../components/AuthButton";
import AuthHeader from "../components/AuthHeader";
import { C } from "../theme/colors";

export type SignupRole = "CUSTOMER" | "TAILOR";
type Props = { onBack: () => void; onSelect: (role: SignupRole) => void };

export default function SignupRolePage({ onBack, onSelect }: Props) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ padding: 24 }}>
        <AuthHeader title="Create Account" onBack={onBack} />
        <Text style={{ fontSize: 25, fontWeight: "800", color: C.wine }}>Join DarziHunar</Text>
        <Text style={{ color: C.muted, marginTop: 8, marginBottom: 24 }}>Choose how you want to use DarziHunar.</Text>
        <AuthButton title="Find a tailor  →" onPress={() => onSelect("CUSTOMER")} />
        <AuthButton title="Open a tailoring shop  →" outline onPress={() => onSelect("TAILOR")} />
        <Text style={{ color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 22 }}>
          Customers can request quotes and save measurements. Tailors can publish their work and manage orders.
        </Text>
      </View>
    </SafeAreaView>
  );
}
