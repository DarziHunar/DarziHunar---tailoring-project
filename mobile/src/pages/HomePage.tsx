import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BottomNavigation from '../components/BottomNavigation';
import ChatAssistant from '../components/ChatAssistant';
import { categories, creations } from '../data/homeData';
import { tailorService } from '../services/tailorService';
import type { TailorProfile } from '../services/tailorService';
import type { MainTab } from '../types/navigation';
import { C } from '../theme/colors';
import { homeStyles as s } from './home.styles';

type CategoryItem = (typeof categories)[number];
type TailorItem = TailorProfile;
type CreationItem = (typeof creations)[number];
type Props = {
  locationLabel?:string;
  displayName?: string | null;
  onOpenCategory: (category: CategoryItem) => void;
  onViewAllTailors: () => void;
  onOpenTailor: (tailor: TailorItem) => void;
  onOpenCreation: (creation: CreationItem) => void;
  onNavigateTab: (tab: MainTab) => void;
  onNotifications: () => void;
};

export default function HomePage({ locationLabel,displayName, onOpenCategory, onViewAllTailors, onOpenTailor, onOpenCreation, onNavigateTab, onNotifications }: Props) {
  const [liveTailors, setLiveTailors] = useState<TailorItem[]>([]);
  const [tailorsLoading, setTailorsLoading] = useState(true);
  const [welcomeVisible, setWelcomeVisible] = useState(true);
  const [chatVisible, setChatVisible] = useState(false);

  useEffect(() => {
    let active = true;
    tailorService.list().then((result) => {
      if (active) setLiveTailors(Array.isArray(result) ? result : []);
    }).catch((error) => {
      console.warn('Could not load live tailors:', error);
      if (active) setLiveTailors([]);
    }).finally(() => { if (active) setTailorsLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.page}>
        <View style={s.header}>
          <View>
            <Text style={s.logo}>DarziHunar<Text style={s.dot}>.</Text></Text>
            <Text style={s.tagline}>{locationLabel||'CUSTOM TAILORING'}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable style={[s.bag, { marginRight: 0 }]} onPress={onNotifications} accessibilityLabel="Open notifications"><Text style={s.bagIcon}>♧</Text></Pressable>
            <Pressable style={s.bag} onPress={() => setChatVisible(true)} accessibilityLabel="Open DarziHunar assistant"><Text style={s.bagIcon}>✦</Text></Pressable>
          </View>
        </View>

        {welcomeVisible&&<View style={{backgroundColor:C.wine,borderRadius:24,padding:20,marginBottom:22,overflow:'hidden'}}>
          <Image source={{uri:creations[0].image}} style={{position:'absolute',right:0,top:0,width:'36%',height:'100%'}}/>
          <Pressable onPress={()=>setWelcomeVisible(false)} accessibilityLabel="Dismiss" style={{position:'absolute',top:10,right:10,backgroundColor:'#FFFFFFE0',width:30,height:30,borderRadius:16,alignItems:'center'}}><Text style={{fontSize:21}}>×</Text></Pressable>
          <View style={{width:'64%'}}>
          <Text numberOfLines={1} style={{color:'#F4D7C8',fontWeight:'600',fontSize:12}}>Welcome, {displayName?.split(' ')[0]||'there'}</Text>
          <Text style={{fontSize:25,color:'white',fontWeight:'600',marginVertical:12}}>Your measurement studio</Text>
          <Pressable onPress={()=>onNavigateTab('measurements')} style={{alignSelf:'flex-start',padding:12,borderRadius:24,backgroundColor:C.cream}}><Text style={{fontWeight:'700',color:C.wine}}>View in 360°  →</Text></Pressable>
          </View></View>}

        <View style={s.heading}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Choose Your Style</Text>
            <Text style={s.subtitle}>A perfect fit for every wardrobe</Text>
          </View>
        </View>
        <View style={s.grid}>
          {categories.map((item) => (
            <Pressable key={item.name} style={s.category} onPress={() => onOpenCategory(item)}>
              <View style={s.categoryTitleRow}><Text style={s.categoryName}>{item.name}</Text><Text style={s.arrow}>↗</Text></View>
              <Text style={s.categoryDetail}>{item.detail}</Text>
            </Pressable>
          ))}
        </View>

        <View style={s.heading}>
          <View style={{ flex: 1 }}><Text style={s.title}>Tailor Masters</Text><Text style={s.subtitle}>Meet the hands behind the craft</Text></View>
          <Pressable onPress={onViewAllTailors}><Text style={s.viewAll}>View all ↗</Text></Pressable>
        </View>
        {tailorsLoading ? <Text style={{ color: C.muted, paddingVertical: 16 }}>Loading tailor listings…</Text> : liveTailors.length === 0 ? (
          <View style={{ backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 }}>
            <Text style={{ color: C.text, fontWeight: '700' }}>No published tailor listings yet</Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 5 }}>Tailors who publish their shop profile and enable orders will appear here.</Text>
          </View>
        ) : liveTailors.slice(0, 4).map((tailor) => (
          <Pressable key={tailor.id} style={s.tailor} onPress={() => onOpenTailor(tailor)} accessibilityRole="button" accessibilityLabel={`View ${tailor.shopName}`}>
            <View style={s.tailorIcon}><Text style={{ fontSize: 26 }}>✂</Text></View>
            <View style={{ flex: 1 }}><Text style={s.tailorName}>{tailor.shopName}</Text><Text style={s.rating}>★ {Number(tailor.rating || 0).toFixed(1)} · {tailor.verified ? 'Verified' : 'Tailor'}</Text><Text style={s.tailorNote}>{tailor.specialization || (tailor.categories || []).slice(0, 2).join(', ') || 'Custom tailoring'}</Text></View>
            <Text style={s.chevron}>›</Text>
          </Pressable>
        ))}

        <View style={s.heading}><View><Text style={s.title}>Best Creations</Text><Text style={s.subtitle}>Inspiration, crafted with care</Text></View></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {creations.map((item, index) => (
            <View key={`${item.name}-${index}`} style={s.creation}>
              <Pressable onPress={() => onOpenCreation(item)} accessibilityLabel={`View ${item.name}`}><Image source={{ uri: item.image }} style={s.creationImage} resizeMode="cover" /></Pressable>
              <Text style={s.creationName}>{item.name}</Text><Text style={s.creationHint}>{item.category}</Text>
              <Pressable style={s.detailsButton} onPress={() => onOpenCreation(item)}><Text style={s.detailsButtonText}>Details →</Text></Pressable>
            </View>
          ))}
        </ScrollView>
      </ScrollView>

      <Pressable style={s.chatButton} onPress={() => setChatVisible(true)} accessibilityLabel="Chat with DarziHunar assistant"><Text style={s.chatButtonText}>💬</Text></Pressable>
      <ChatAssistant visible={chatVisible} onClose={() => setChatVisible(false)} />
      <BottomNavigation activeTab="home" onNavigate={onNavigateTab} />
    </SafeAreaView>
  );
}
