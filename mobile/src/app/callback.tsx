
import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { C } from '../theme/colors';

export default function CallbackScreen() {
    const router = useRouter();
    const { user, isLoading } = useAuth();

    useEffect(() => {
        if (!isLoading && user) {
            router.replace('/');
        }
    }, [user, isLoading, router]);

    return (
        <View
            style={{
                flex: 1,
                justifyContent: 'center',
                alignItems: 'center',
                backgroundColor: C.bg,
            }}
        >
            <ActivityIndicator size="large" color={C.wine} />
            <Text style={{ color: C.wine, marginTop: 16 }}>
                Completing Google sign-in...
            </Text>
        </View>
    );
}
