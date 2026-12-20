import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text,Image,ScrollView } from 'react-native';
import AuthButton from '../components/AuthButton';
import {Wordmark} from '../components/Atelier';
import Reveal from '../components/Reveal';
import { C } from '../theme/colors';
export default function WelcomePage({onLogin,onSignup}:{onLogin:()=>void;onSignup:()=>void}){
 return <SafeAreaView style={{flex:1,backgroundColor:C.bg}}><ScrollView contentContainerStyle={{flexGrow:1,padding:22,width:'100%',maxWidth:540,alignSelf:'center',justifyContent:'center'}}>
 <Wordmark large/>
 <Reveal delay={90} style={{marginVertical:22,backgroundColor:'#E8B181',height:305,borderRadius:26,overflow:'hidden'}}>
 <Image source={require('../../assets/images/bespoke.png')} style={{height:'100%',width:'100%'}} resizeMode="cover" accessibilityLabel="Burgundy embroidery on a dress form in a tailoring studio"/>
 </Reveal>
 <Text style={{fontSize:31,fontWeight:'800',letterSpacing:-1,color:C.wine}}>Made to fit you.</Text>
 <Text style={{fontSize:15,color:C.muted,lineHeight:22,marginTop:7,marginBottom:14}}>Meet local tailors, explore designs and keep your measurements ready for your next piece.</Text>
 <AuthButton title="Sign in" onPress={onLogin}/><AuthButton title="Create an account" outline onPress={onSignup}/>
 </ScrollView></SafeAreaView>
}
