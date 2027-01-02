import React, { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { ArrowRight, Copy, Download, UsersRound } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import {
  DrawerLanguageProvider,
  ProfileButton as SharedProfileButton,
  ProfileDrawer as SharedProfileDrawer,
  setToken,
  type DrawerSection,
  type User as DrawerUser,
  fg,
} from '@saicommons/drawer';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../lib/theme';
import { useTranslation } from '../i18n';
import '../lib/saicommons';
import { mergeSingers } from '../lib/singers';
import { Text } from './AppText';

function toDrawerUser(user: ReturnType<typeof useAuth>['user']): DrawerUser | null {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email || '',
    name: user.name,
    gender: null,
    associated_centers: user.centerIds,
    is_admin: user.role === 'admin',
    editor_for: user.editorFor,
    role: user.role,
    // Only approved accounts can be signed in.
    approval_status: 'approved',
  };
}

const drawerTheme = {
  primary: colors.forest, primaryLight: colors.sage, ok: colors.forest,
  addButton: colors.forestDeep, headingText: colors.white, introText: colors.white,
};

export function ProfileButton() {
  const [visible, setVisible] = useState(false);
  const { user } = useAuth();
  const { locale } = useTranslation();
  const drawerUser = useMemo(() => toDrawerUser(user), [user]);

  return (
    <DrawerLanguageProvider locale={locale}>
      <SharedProfileButton user={drawerUser} onPress={() => setVisible(true)} theme={drawerTheme} color={colors.forestDeep} />
      <ProfileDrawerWrapper visible={visible} onClose={() => setVisible(false)} />
    </DrawerLanguageProvider>
  );
}

function ProfileDrawerWrapper({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user, setUser, refresh, signOut } = useAuth();
  const { t, language } = useTranslation();

  const drawerUser = useMemo(() => toDrawerUser(user), [user]);

  const adminSections: DrawerSection[] = useMemo(() => {
    if (drawerUser?.role !== 'admin') return [];
    const items = [
      {
        key: 'import-songs',
        label: t('profile.adminImportSongs'),
        hint: t('profile.adminImportSongsHint'),
        path: '/admin-import-songs',
        icon: <Download color="#008B8B" size={17} />,
      },
      {
        key: 'dedupe-songs',
        label: t('profile.adminDedupeSongs'),
        hint: t('profile.adminDedupeSongsHint'),
        path: '/admin-dedupe-songs',
        icon: <Copy color="#008B8B" size={17} />,
      },
      {
        key: 'import-pitches',
        label: t('profile.adminImportPitches'),
        hint: t('profile.adminImportPitchesHint'),
        path: '/admin-import-pitches',
        icon: <UsersRound color="#008B8B" size={17} />,
      },
    ];
    return [
      {
        id: 'admin-tools',
        order: 11,
        enabled: true,
        render: (ctx) => (
          <>
            {items.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                onPress={() => {
                  ctx.onClose();
                  router.push(item.path);
                }}
                style={ctx.styles.managementButton}
              >
                {item.icon}
                <View style={{ flex: 1 }}>
                  <Text style={ctx.styles.sectionTitle}>{item.label}</Text>
                  <Text style={{ color: fg(ctx.colors.muted), fontSize: 10, marginTop: 4 }}>{item.hint}</Text>
                </View>
                <ArrowRight color={fg(ctx.colors.muted)} size={16} />
              </Pressable>
            ))}
          </>
        ),
      },
    ];
  }, [drawerUser?.role, t]);

  return (
    <SharedProfileDrawer
      buildNumber={process.env.EXPO_PUBLIC_BUILD_NUMBER}
      theme={drawerTheme}
      visible={visible}
      user={drawerUser}
      onClose={onClose}
      language={language}
      signedOutDescription={t('profile.signedOutBody')}
      onSignedIn={async (sharedUser) => {
        setUser({
          id: sharedUser.id,
          name: sharedUser.name,
          email: sharedUser.email || '',
          role: sharedUser.role as 'viewer' | 'editor' | 'admin',
          centerIds: sharedUser.associated_centers || [],
          editorFor: sharedUser.editor_for || [],
        });
      }}
      onSignOut={async () => {
        await setToken(null);
        await signOut();
        onClose();
      }}
      authConfig={{
        enableReviewLogin: process.env.EXPO_PUBLIC_ENABLE_REVIEW_LOGIN === 'true',
        enableReviewLoginOnWeb: true,
      }}
      enableRegistration
      enableManagement
      onManagementChanged={refresh}
      onMergeUsers={async (targetUserId, sourceUserIds) => {
        await mergeSingers(targetUserId, sourceUserIds);
      }}
      sections={adminSections}
    />
  );
}
