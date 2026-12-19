import React, { useMemo, useState } from 'react';
import {
  DrawerLanguageProvider,
  ProfileButton as SharedProfileButton,
  ProfileDrawer as SharedProfileDrawer,
  configureApi,
  setToken,
  type User as DrawerUser,
} from '@saicommons/drawer';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { SAICOMMONS_API_BASE, SAICOMMONS_API_KEY, setSaiCommonsToken } from '../lib/saicommons';

configureApi({
  baseUrl: SAICOMMONS_API_BASE,
  apiKey: SAICOMMONS_API_KEY,
});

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
  };
}

export function ProfileButton() {
  const [visible, setVisible] = useState(false);
  const { user } = useAuth();
  const { locale } = useTranslation();
  const drawerUser = useMemo(() => toDrawerUser(user), [user]);

  return (
    <DrawerLanguageProvider locale={locale}>
      <SharedProfileButton user={drawerUser} onPress={() => setVisible(true)} />
      <ProfileDrawerWrapper visible={visible} onClose={() => setVisible(false)} />
    </DrawerLanguageProvider>
  );
}

function ProfileDrawerWrapper({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user, setUser, refresh, signOut } = useAuth();
  const { t, language } = useTranslation();

  const drawerUser = useMemo(() => toDrawerUser(user), [user]);

  return (
    <SharedProfileDrawer
      visible={visible}
      user={drawerUser}
      onClose={onClose}
      language={language}
      signedOutDescription={t('profile.signedOutBody')}
      onSignedIn={async (sharedUser, token) => {
        setSaiCommonsToken(token);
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
        setSaiCommonsToken(null);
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
    />
  );
}
