import React from 'react';
import {type ViewStyle} from 'react-native';
import Animated,{FadeInDown,FadeOut,ReduceMotion} from 'react-native-reanimated';
export default function Reveal({children,style,delay=0}:React.PropsWithChildren<{style?:ViewStyle;delay?:number}>){
 return <Animated.View entering={FadeInDown.duration(280).delay(delay).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(105).reduceMotion(ReduceMotion.System)} style={style}>{children}</Animated.View>
}
