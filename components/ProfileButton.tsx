import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../lib/theme';
import {
  PROFILE_AVATAR,
  TAB_ICON_BOX,
  VIP_AVATAR,
  VIP_CROWN,
  VIP_CROWN_OVERHANG,
} from '../lib/tabBarMetrics';

/** Tab icon only; the navigator owns the accessible press target and label. */
export const ProfileIcon: React.FC<{
  signedIn: boolean;
  isVip: boolean;
  color: string;
}> = ({ signedIn, isVip, color }) => {
  const { colors } = useAppTheme();
  if (isVip) {
    // VIP: çember ve taç normalin 2 katı. Yerleşim kutusu 28 px kalır; çember
    // kutunun altına hizalanıp yukarı taşar (menü bu kadar yükseltilir).
    return (
      <View style={styles.vipBox} testID="profile-icon-vip">
        <View style={[styles.vipAvatar, { borderColor: colors.warning }]}>
          <Ionicons name={signedIn ? 'person' : 'person-add-outline'} size={34} color={color} />
          <View pointerEvents="none" style={styles.vipCrown}>
            <MaterialCommunityIcons name="crown" size={VIP_CROWN} color={colors.warning} />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.avatar, { borderColor: color }]}>
      <Ionicons name={signedIn ? 'person' : 'person-add-outline'} size={17} color={color} />
    </View>
  );
};

const styles = StyleSheet.create({
  avatar: {
    width: PROFILE_AVATAR,
    height: PROFILE_AVATAR,
    borderRadius: PROFILE_AVATAR / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vipBox: { width: TAB_ICON_BOX, height: TAB_ICON_BOX, overflow: 'visible' },
  vipAvatar: {
    position: 'absolute',
    bottom: 0,
    left: (TAB_ICON_BOX - VIP_AVATAR) / 2,
    width: VIP_AVATAR,
    height: VIP_AVATAR,
    borderRadius: VIP_AVATAR / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vipCrown: {
    position: 'absolute',
    top: -VIP_CROWN_OVERHANG - 2,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});
