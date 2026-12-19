import {Pressable,Modal, Image, View, Text, ScrollView } from 'react-native';
import React, { useEffect, useState } from 'react';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Button } from './OrderTools';
import { apiRequest } from '../services/api';
import { mediaService } from '../services/mediaService';
import { useAuth } from '../context/AuthContext';
import { C } from '../theme/colors';
import { Alert } from '../utils/appAlert';
export function Portfolio({
  id,
  manage = false,
  reference = false,
}: {
  id: number;
  manage?: boolean;
  reference?: boolean;
}) {
  const { accessToken } = useAuth();
  const url = reference ? '/users/me/order-items/' + id + '/references' : '/tailors/' + id + '/portfolio';
  const [image,preview]=useState('');
  const [items, set] = useState<{ id: number; imageUrl: string }[]>([]),
    [revision, reload] = useState(0),
    [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    if (accessToken)
      apiRequest<typeof items>(url, { token: accessToken })
        .then((v) => {
          if (active) {
            if(!Array.isArray(v))throw Error('Invalid portfolio');
            set(v);
            fail('');
          }
        })
        .catch(() => {
          if (active) fail('Images unavailable');
        });
    return () => {
      active = false;
    };
  }, [url, revision, accessToken]);
  if (!accessToken || (!manage && !items.length && !error)) return null;
  return (
    <View style={{ marginVertical: 12 }}>
    {image&&<Modal visible transparent onRequestClose={()=>preview('')}><View style={{flex:1,backgroundColor:'#20171DEE',justifyContent:'center',padding:22}}><Image source={{uri:image}} style={{width:'100%',height:'78%'}} resizeMode="contain"/><Button title="Close image" run={()=>preview('')}/></View></Modal>}
      <Text style={{ fontSize: 16, fontWeight: '800', color: C.wine }}>
        {reference ? 'Design references' : 'Portfolio'}
      </Text>
      {!!error && <Button title={error + ' · Retry'} run={() => reload(revision + 1)} />}
      <ScrollView horizontal snapToInterval={reference?250:175} decelerationRate="fast" showsHorizontalScrollIndicator={false}>
        {items.map((item) => (
          <View key={item.id} style={{ marginRight: 10, marginTop: 10 }}>
            <Pressable accessibilityLabel="View larger image" onPress={()=>preview(item.imageUrl)}><Image
              accessibilityLabel={reference ? 'Customer reference' : 'Tailoring sample'}
              source={{ uri: item.imageUrl }}
              resizeMode={reference ? 'contain' : 'cover'}
              style={{
                width: reference ? 240 : 165,
                height: 225,
                borderRadius: 16,
                backgroundColor: C.cream,
              }}
            />
            </Pressable>{manage && (
              <Button
                title="Remove"
                run={() =>
                  Alert.alert('Delete portfolio image?', 'This cannot be undone.', [
                    { text: 'Keep', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        void apiRequest(url + '/' + item.id, { token: accessToken, method: 'DELETE' })
                          .then(() => reload(revision + 1))
                          .catch(() => Alert.alert('Unable to delete image'));
                      },
                    },
                  ])
                }
              />
            )}
          </View>
        ))}
      </ScrollView>
      {manage && (
        <Button
          title="Add a portfolio photo"
          run={async () => {
            const pick = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
            if (!pick.canceled) {
              await mediaService.addPhoto(id, pick.assets[0], accessToken);
              reload(revision + 1);
            }
          }}
        />
      )}
    </View>
  );
}
