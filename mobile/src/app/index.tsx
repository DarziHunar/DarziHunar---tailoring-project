import { PartnerPage } from '../components/Dispatch';
import { SwipeTabs } from '../components/SwipeTabs';
import '../utils/localNotification';
import { Wordmark } from '../components/Atelier';
import Reveal from '../components/Reveal';

import { tailorService } from '../services/tailorService';
import { notificationsService, type AppNotification } from '../services/notificationService';
import {
  getLastNotificationResponse,
  clearLastNotificationResponse,
  addNotificationResponseReceivedListener,
  type NotificationResponse,
} from 'expo-notifications';
import React, { useEffect, useState } from 'react';
import { Platform, ActivityIndicator, BackHandler, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { categories, creations } from '../data/homeData';
import HomePage from '../pages/HomePage';
import LoginPage from '../pages/LoginPage';
import ProfilePage from '../pages/ProfilePage';
import SignupPage from '../pages/SignupPage';
import SignupRolePage from '../pages/SignupRolePage';
import type { SignupRole } from '../pages/SignupRolePage';
import WelcomePage from '../pages/WelcomePage';
import {
  FavoritesPage,
  MeasurementsPage,
  OrdersPage,
  ExplorePage,
  SearchPage,
  LocationPage,
  CreationDetailPage,
} from '../pages/ExplorePages';
import {
  BackendAllTailorsPage,
  BackendCategoriesPage,
  BackendTailorDetailPage,
  BackendTailorsPage,
} from '../pages/BackendBrowsePages';
import TailorDashboardPage from '../pages/TailorDashboardPage';
import TailorBusinessProfilePage from '../pages/TailorBusinessProfilePage';
import TailorOrdersPage from '../pages/TailorOrdersPage';
import type { MainTab } from '../types/navigation';
import type { TailorProfile } from '../services/tailorService';
import {
  CustomerStylesPage,
  CustomerTailorsPage,
  CustomerTailorDetailPage,
  CustomerOrderDetailsPage,
} from '../pages/CustomerOrderPages';
import type { Audience, GarmentStyle } from '../services/stylesService';
import { C } from '../theme/colors';
import NotificationsPage from '../pages/NotificationsPage';
import AdminDashboardPage from '../pages/AdminDashboardPage';
import { AppAlertProvider } from '../utils/appAlert';

type PublicPage = 'welcome' | 'login' | 'signup-role' | 'signup';
type Category = (typeof categories)[number];
type Creation = (typeof creations)[number];
type AppRoute =
  | { name: 'delivery'; focusId?: number }
  | { name: 'home' }
  | { name: 'tailor-home' }
  | { name: 'profile' }
  | { name: 'tailor-business' }
  | { name: 'tailor-orders'; focusId?: number }
  | { name: 'category'; category: Category }
  | { name: 'category-tailors'; category: string }
  | { name: 'customer-styles'; audience: Audience }
  | { name: 'customer-tailors'; audience: Audience; style: GarmentStyle }
  | { name: 'customer-tailor-detail'; audience: Audience; style: GarmentStyle; tailor: TailorProfile }
  | { name: 'customer-order-details'; audience: Audience; style: GarmentStyle; tailor: TailorProfile }
  | { name: 'tailors' }
  | { name: 'tailor-detail'; tailor: TailorProfile }
  | { name: 'creation'; creation: Creation }
  | { name: 'favorites' }
  | { name: 'orders'; focusId?: number }
  | { name: 'explore' }
  | { name: 'measurements' }
  | { name: 'search'; query: string }
  | { name: 'location' }
  | { name: 'notifications' }
  | { name: 'admin'; focusId?: number };

const customerTabs = ['home', 'explore', 'orders', 'measurements', 'profile'] as const;
function AppNavigator() {
  const { user, isLoading, signOut, accessToken } = useAuth();
  const [publicPage, setPublicPage] = useState<PublicPage>('welcome');
  const [signupRole, setSignupRole] = useState<SignupRole>('CUSTOMER');
  const [routes, setRoutes] = useState<AppRoute[]>([
    {
      name:
        user?.role === 'DELIVERY_PARTNER'
          ? 'delivery'
          : user?.role === 'ADMIN'
            ? 'admin'
            : user?.role === 'TAILOR'
              ? 'tailor-home'
              : 'home',
    },
  ]);
  const [locationLabel, setLocationLabel] = useState('');
  const route = routes[routes.length - 1] ?? { name: 'home' as const };

  const push = (next: AppRoute) => setRoutes((current) => [...current, next]);
  const goBack = () => setRoutes((current) => (current.length > 1 ? current.slice(0, -1) : current));

  const [direction, animate] = useState(1);
  const navigateTab = (tab: MainTab) => {
    const nextRoutes: Record<MainTab, AppRoute> = {
      home: { name: 'home' },
      favorites: { name: 'favorites' },
      orders: { name: 'orders' },
      explore: { name: 'explore' },
      measurements: { name: 'measurements' },
      profile: { name: 'profile' },
    };
    if (route.name === nextRoutes[tab].name) return;
    animate(customerTabs.findIndex((t) => t === tab) - customerTabs.findIndex((t) => t === route.name));
    if (
      user?.role === 'CUSTOMER' &&
      ['home', 'explore', 'orders', 'measurements', 'profile'].includes(route.name)
    ) {
      setRoutes(tab === 'home' ? [nextRoutes.home] : [nextRoutes.home, nextRoutes[tab]]);
    } else push(nextRoutes[tab]);
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!user) {
        if (publicPage === 'signup') setPublicPage('signup-role');
        else if (publicPage === 'signup-role' || publicPage === 'login') setPublicPage('welcome');
        else return false;
        return true;
      }
      if (routes.length > 1) {
        setRoutes((current) => current.slice(0, -1));
        return true;
      }
      // At the root page, retain normal Android behaviour (the app may exit).
      return false;
    });
    return () => subscription.remove();
  }, [user, publicPage, routes.length]);

  const [directory, saveDirectory] = useState<TailorProfile[]>([]);
  useEffect(() => {
    let active = true;
    if (user?.role === 'CUSTOMER' && ['explore', 'search'].includes(route.name) && directory.length === 0) {
      void tailorService
        .list()
        .then((items) => {
          if (active) saveDirectory(items);
        })
        .catch(() => {
          if (active) saveDirectory([]);
        });
    }
    return () => {
      active = false;
    };
  }, [route.name, user?.role, directory.length]);
  const live = directory
    .filter((t) => t.acceptingOrders && t.audiences?.length)
    .map((t) => ({
      ...t,
      name: t.shopName,
      distance: t.specialization || t.categories.join(' · ') || 'Custom tailoring',
    }));
  const follow = React.useCallback(
    (item: AppNotification) => {
      const focusId = Number(item.data?.orderId);
      if (!Number.isSafeInteger(focusId) || focusId <= 0) return;
      const next: AppRoute =
        user?.role === 'DELIVERY_PARTNER'
          ? { name: 'delivery', focusId }
          : user?.role === 'ADMIN'
            ? { name: 'admin', focusId }
            : user?.role === 'TAILOR'
              ? { name: 'tailor-orders', focusId }
              : { name: 'orders', focusId };
      setRoutes((old) => [...old, next]);
    },
    [user?.role],
  );
  useEffect(() => {
    if (!user || !accessToken || Platform.OS === 'web') return;
    let active = true,
      last = '';
    async function open(response: NotificationResponse) {
      const { identifier, content } = response.notification.request;
      if (last === identifier) return;
      last = identifier;
      clearLastNotificationResponse();
      const id = Number(content.data?.notificationId);
      if (id) {
        // Resolve against the signed-in account rather than trusting the payload.
        const list = await notificationsService.list(accessToken!).catch(() => []);
        if (!active) return;
        const item = list.find((n) => n.id === id);
        if (item) {
          void notificationsService.markRead(id, accessToken!).catch(() => undefined);
          if (item.data?.orderId) {
            follow(item);
            return;
          }
        }
      }
      if (active) setRoutes((old) => [...old, { name: 'notifications' }]);
    }
    const listener = addNotificationResponseReceivedListener((event) => void open(event));
    const initial = getLastNotificationResponse();
    if (initial) void open(initial);
    return () => {
      active = false;
      listener.remove();
    };
  }, [user, accessToken, follow]);
  const screen = () => {
    if (isLoading) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.bg }}>
          <StatusBar barStyle="dark-content" />
          <View style={{ marginBottom: 24 }}>
            <Wordmark large />
          </View>
          <ActivityIndicator size="large" color={C.wine} />
          <Text style={{ color: C.muted, marginTop: 12 }}>Loading DarziHunar...</Text>
        </View>
      );
    }

    if (!user) {
      if (publicPage === 'login')
        return (
          <LoginPage onBack={() => setPublicPage('welcome')} onSignup={() => setPublicPage('signup-role')} />
        );
      if (publicPage === 'signup-role')
        return (
          <SignupRolePage
            onBack={() => setPublicPage('welcome')}
            onSelect={(role) => {
              setSignupRole(role);
              setPublicPage('signup');
            }}
          />
        );
      if (publicPage === 'signup')
        return (
          <SignupPage
            role={signupRole}
            onBack={() => setPublicPage('signup-role')}
            onLogin={() => setPublicPage('login')}
          />
        );
      return (
        <WelcomePage onLogin={() => setPublicPage('login')} onSignup={() => setPublicPage('signup-role')} />
      );
    }

    if (user.role === 'DELIVERY_PARTNER' && route.name !== 'profile' && route.name !== 'notifications')
      return (
        <PartnerPage
          profile={() => push({ name: 'profile' })}
          inbox={() => push({ name: 'notifications' })}
          focusId={route.name === 'delivery' ? route.focusId : undefined}
        />
      );
    if (route.name === 'admin')
      return (
        <AdminDashboardPage
          focusId={route.focusId}
          onProfile={() => push({ name: 'profile' })}
          onNotifications={() => push({ name: 'notifications' })}
          onSignOut={() => {
            void signOut();
          }}
        />
      );
    if (route.name === 'notifications') return <NotificationsPage onItem={follow} onBack={goBack} />;
    if (route.name === 'tailor-home') {
      return (
        <TailorDashboardPage
          onProfile={() => push({ name: 'profile' })}
          onBusinessProfile={() => push({ name: 'tailor-business' })}
          onOrders={() => push({ name: 'tailor-orders' })}
          onNotifications={() => push({ name: 'notifications' })}
          onSignOut={() => {
            void signOut();
          }}
        />
      );
    }
    if (route.name === 'tailor-business')
      return <TailorBusinessProfilePage onBack={goBack} onSaved={goBack} />;
    if (route.name === 'tailor-orders') return <TailorOrdersPage focusId={route.focusId} onBack={goBack} />;
    if (route.name === 'profile')
      return (
        <ProfilePage
          onNotifications={() => push({ name: 'notifications' })}
          onBack={goBack}
          onEditBusiness={() => push({ name: 'tailor-business' })}
          onNavigate={navigateTab}
        />
      );

    if (route.name === 'home')
      return (
        <HomePage
          locationLabel={locationLabel}
          displayName={user.fullName}
          onOpenCategory={(category) =>
            push({ name: 'customer-styles', audience: category.name.toUpperCase() as Audience })
          }
          onViewAllTailors={() => push({ name: 'tailors' })}
          onOpenTailor={(tailor) => push({ name: 'tailor-detail', tailor })}
          onOpenCreation={(creation) => push({ name: 'creation', creation })}
          onNavigateTab={navigateTab}
          onNotifications={() => push({ name: 'notifications' })}
        />
      );
    if (route.name === 'customer-styles')
      return (
        <CustomerStylesPage
          audience={route.audience}
          onBack={goBack}
          onNavigate={navigateTab}
          onSelect={(style) => push({ name: 'customer-tailors', audience: route.audience, style })}
        />
      );
    if (route.name === 'customer-tailors')
      return (
        <CustomerTailorsPage
          audience={route.audience}
          style={route.style}
          onBack={goBack}
          onNavigate={navigateTab}
          onSelect={(tailor) =>
            push({ name: 'customer-tailor-detail', audience: route.audience, style: route.style, tailor })
          }
        />
      );
    if (route.name === 'customer-tailor-detail')
      return (
        <CustomerTailorDetailPage
          audience={route.audience}
          style={route.style}
          tailor={route.tailor}
          onBack={goBack}
          onNavigate={navigateTab}
          onContinue={() =>
            push({
              name: 'customer-order-details',
              audience: route.audience,
              style: route.style,
              tailor: route.tailor,
            })
          }
        />
      );
    if (route.name === 'customer-order-details')
      return (
        <CustomerOrderDetailsPage
          audience={route.audience}
          style={route.style}
          tailor={route.tailor}
          onBack={goBack}
          onNavigate={navigateTab}
          onOrderPlaced={() => push({ name: 'orders' })}
        />
      );
    if (route.name === 'category')
      return (
        <BackendCategoriesPage
          styleCategory={route.category}
          onBack={goBack}
          onSelect={(category) => push({ name: 'category-tailors', category })}
          onNavigate={navigateTab}
        />
      );
    if (route.name === 'category-tailors')
      return (
        <BackendTailorsPage
          category={route.category}
          onBack={goBack}
          onSelect={(tailor) => push({ name: 'tailor-detail', tailor })}
          onNavigate={navigateTab}
        />
      );
    if (route.name === 'tailors')
      return (
        <BackendAllTailorsPage
          onBack={goBack}
          onSelect={(tailor) => push({ name: 'tailor-detail', tailor })}
          onNavigate={navigateTab}
        />
      );
    if (route.name === 'tailor-detail')
      return (
        <BackendTailorDetailPage
          onOrder={(style) =>
            push({ name: 'customer-order-details', audience: style.audience, style, tailor: route.tailor })
          }
          tailor={route.tailor}
          onBack={goBack}
          onNavigate={navigateTab}
        />
      );
    if (route.name === 'creation')
      return (
        <CreationDetailPage
          creation={route.creation}
          onBack={goBack}
          onFindTailor={() =>
            push({ name: 'customer-styles', audience: route.creation.category.toUpperCase() as Audience })
          }
          onNavigate={navigateTab}
        />
      );
    if (route.name === 'favorites') return <FavoritesPage onBack={goBack} onNavigate={navigateTab} />;
    if (route.name === 'orders')
      return <OrdersPage focusId={route.focusId} onBack={goBack} onNavigate={navigateTab} />;
    if (route.name === 'measurements') return <MeasurementsPage onBack={goBack} onNavigate={navigateTab} />;
    if (route.name === 'location')
      return (
        <LocationPage
          onBack={goBack}
          onNavigate={navigateTab}
          onSave={(location) => {
            setLocationLabel(location);
            goBack();
          }}
        />
      );
    if (route.name === 'search')
      return (
        <SearchPage
          initialQuery={route.query}
          categories={categories}
          tailors={live}
          onBack={goBack}
          onOpenCategory={(category) =>
            push({ name: 'customer-styles', audience: category.name.toUpperCase() as Audience })
          }
          onSelectTailor={(tailor: any) => push({ name: 'tailor-detail', tailor })}
          onNavigate={navigateTab}
        />
      );
    return (
      <ExplorePage
        onSearch={() => push({ name: 'search', query: '' })}
        categories={categories}
        tailors={live}
        onBack={goBack}
        onOpenCategory={(category) =>
          push({ name: 'customer-styles', audience: category.name.toUpperCase() as Audience })
        }
        onViewAllTailors={() => push({ name: 'tailors' })}
        onSelectTailor={(tailor: any) => push({ name: 'tailor-detail', tailor })}
        onNavigate={navigateTab}
      />
    );
  };

  const tab = customerTabs.findIndex((t) => t === route.name);
  const tailor = user?.role === 'TAILOR';
  const canSwipe =
    !!user &&
    !isLoading &&
    ((user.role === 'CUSTOMER' && tab >= 0) ||
      (tailor && ['tailor-home', 'tailor-orders'].includes(route.name)));
  const move = (step: number) => {
    if (tailor) {
      animate(step);
      if (step === 1 && route.name === 'tailor-home') push({ name: 'tailor-orders' });
      else if (step === -1 && route.name === 'tailor-orders') goBack();
      return;
    }
    const target = customerTabs[tab + step];
    if (target) navigateTab(target);
  };
  const key = user ? routes.length + '-' + route.name : publicPage;
  return canSwipe ? (
    <SwipeTabs key={key} step={move} enabled direction={direction}>
      {screen()}
    </SwipeTabs>
  ) : (
    <Reveal key={key} style={{ flex: 1, backgroundColor: C.bg }}>
      {screen()}
    </Reveal>
  );
}

function SessionNavigator() {
  const { user } = useAuth();
  return <AppNavigator key={String(user?.id) + '-' + user?.role} />;
}
export default function App() {
  return (
    <SafeAreaProvider>
      <AppAlertProvider>
        <AuthProvider>
          <SessionNavigator />
        </AuthProvider>
      </AppAlertProvider>
    </SafeAreaProvider>
  );
}
