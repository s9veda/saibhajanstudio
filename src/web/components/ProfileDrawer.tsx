import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import {
  ApiError,
  DrawerLanguageProvider,
  ProfileButton as SharedProfileButton,
  ProfileDrawer as SharedProfileDrawer,
  api,
  configureApi,
  createColors,
  createTranslator,
  defaultTheme,
  getDrawerStyles,
  renderDefaultAccessSection,
  setToken,
  type Center,
  type Locale,
  type User as DrawerUser,
} from '@saicommons/drawer';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Building2, ChevronDown, Layers3, MessageSquare } from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { SAICOMMONS_API_BASE, SAICOMMONS_API_KEY, setSaiCommonsToken } from '../lib/saicommons';
import { CenterBadge } from './CenterBadge';
import { FeedbackForm } from './FeedbackForm';

configureApi({
  baseUrl: SAICOMMONS_API_BASE,
  apiKey: SAICOMMONS_API_KEY,
});

const drawerStyles = getDrawerStyles(defaultTheme);
const drawerColors = createColors(defaultTheme);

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

function DrawerFeedbackSection({
  expanded,
  onToggle,
  initialEmail,
  signedIn,
}: {
  expanded: boolean;
  onToggle: () => void;
  initialEmail: string;
  signedIn: boolean;
}) {
  const { t } = useTranslation();

  return (
    <View style={[styles.feedbackCard, signedIn ? styles.feedbackCardSignedIn : styles.feedbackCardSignedOut]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('feedback.title')}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.feedbackHeader}
      >
        <View style={styles.feedbackHeaderCopy}>
          <View style={styles.feedbackTitleRow}>
            <MessageSquare color={defaultTheme.primary} size={16} />
            <Text accessibilityRole="header" style={drawerStyles.sectionTitle}>
              {t('feedback.title')}
            </Text>
          </View>
          {!expanded ? (
            <Text style={styles.feedbackHint}>{t('auth.sendFeedbackHint')}</Text>
          ) : null}
        </View>
        <ChevronDown
          color={defaultTheme.muted}
          size={16}
          style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
        />
      </Pressable>
      {expanded ? (
        <View style={styles.feedbackBody}>
          <FeedbackForm
            context="saibhajanstudio"
            initialEmail={initialEmail}
            messagePlaceholder={t('feedback.placeholder')}
          />
        </View>
      ) : null}
    </View>
  );
}

function SignedInDrawerContent({
  user,
  locale,
  visible,
  feedbackExpanded,
  onToggleFeedback,
  onOpenTemplates,
}: {
  user: DrawerUser;
  locale: Locale;
  visible: boolean;
  feedbackExpanded: boolean;
  onToggleFeedback: () => void;
  onOpenTemplates: () => void;
}) {
  const { t } = useTranslation();
  const drawerT = useMemo(() => createTranslator(locale), [locale]);
  const needsCenters = !user.is_admin && (user.editor_for.length > 0 || user.associated_centers.length > 0);
  const canManageTemplates = user.is_admin || user.editor_for.length > 0;
  const [centerState, setCenterState] = useState<{
    userId: string;
    centers: Center[];
    loading: boolean;
    error: string;
  } | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!visible || !needsCenters) return;
    let active = true;
    setCenterState({ userId: user.id, centers: [], loading: true, error: '' });
    void api
      .centers()
      .then((centers) => {
        if (active) setCenterState({ userId: user.id, centers, loading: false, error: '' });
      })
      .catch((cause: unknown) => {
        if (active) {
          setCenterState({
            userId: user.id,
            centers: [],
            loading: false,
            error: cause instanceof ApiError ? cause.message : drawerT('loadCentersError'),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [visible, needsCenters, user.id, revision, drawerT]);

  const currentCenters = needsCenters && centerState?.userId === user.id ? centerState : null;
  const centersById = useMemo(
    () => new Map((currentCenters?.centers ?? []).map((center) => [center.id, center])),
    [currentCenters?.centers],
  );
  const loadingCenters = needsCenters && (currentCenters?.loading ?? true);
  const centersError = currentCenters?.error ?? '';
  const renderCenterPills = (ids: number[]) => {
    if (!ids.length) {
      return <Text style={drawerStyles.accessValue}>{drawerT('none')}</Text>;
    }
    return (
      <View style={styles.centerBadgeList}>
        {ids.map((id) => {
          const matched = centersById.get(id);
          return (
            <CenterBadge
              key={id}
              name={matched?.name ?? drawerT('centerNumber', { id })}
              color={matched?.badge_text_color}
            />
          );
        })}
      </View>
    );
  };

  return (
    <>
      {renderDefaultAccessSection(drawerStyles, drawerColors, user, drawerT)}
      <View style={drawerStyles.section}>
        <View style={drawerStyles.sectionHeading}>
          <Building2 color={drawerColors.primary} size={16} />
          <Text style={drawerStyles.sectionTitle}>{drawerT('centerAccess')}</Text>
        </View>
        {loadingCenters ? (
          <ActivityIndicator color={drawerColors.primary} />
        ) : (
          <>
            {centersError ? (
              <View>
                <Text accessibilityRole="alert" style={{ color: drawerColors.danger }}>
                  {centersError}
                </Text>
                <Pressable accessibilityRole="button" onPress={() => setRevision((value) => value + 1)}>
                  <Text style={{ color: drawerColors.primary }}>{drawerT('retry')}</Text>
                </Pressable>
              </View>
            ) : null}
            <Text style={drawerStyles.label}>{drawerT('editorFor')}</Text>
            {user.is_admin ? <Text style={drawerStyles.accessValue}>{drawerT('allCenters')}</Text> : renderCenterPills(user.editor_for)}
            <Text style={[drawerStyles.label, { marginTop: 12 }]}>{drawerT('associatedCenters')}</Text>
            {user.is_admin ? <Text style={drawerStyles.accessValue}>{drawerT('allCenters')}</Text> : renderCenterPills(user.associated_centers)}
          </>
        )}
      </View>
      <DrawerFeedbackSection
        expanded={feedbackExpanded}
        onToggle={onToggleFeedback}
        initialEmail={user.email || ''}
        signedIn
      />
      {canManageTemplates ? (
        <Pressable accessibilityRole="button" onPress={onOpenTemplates} style={drawerStyles.managementButton}>
          <Layers3 color={drawerColors.primary} size={17} />
          <View style={{ flex: 1 }}>
            <Text style={drawerStyles.sectionTitle}>{t('templates.manageTitle')}</Text>
            <Text style={styles.managementHint}>{t('templates.manageHint')}</Text>
          </View>
          <ArrowRight color={drawerColors.muted} size={16} />
        </Pressable>
      ) : null}
    </>
  );
}

function ProfileDrawerWrapper({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user, setUser, refresh, signOut } = useAuth();
  const { t, locale, language } = useTranslation();
  const [feedbackExpanded, setFeedbackExpanded] = useState(false);

  useEffect(() => {
    if (!visible) setFeedbackExpanded(false);
  }, [visible]);

  const drawerUser = useMemo(() => toDrawerUser(user), [user]);

  return (
    <SharedProfileDrawer
      visible={visible}
      user={drawerUser}
      onClose={onClose}
      language={language}
      signedOutDescription={t('profile.signedOutBody')}
      signedInContent={
        drawerUser ? (
          <SignedInDrawerContent
            user={drawerUser}
            locale={locale}
            visible={visible}
            feedbackExpanded={feedbackExpanded}
            onToggleFeedback={() => setFeedbackExpanded((current) => !current)}
            onOpenTemplates={() => {
              onClose();
              router.push('/templates');
            }}
          />
        ) : undefined
      }
      signedOutFooter={
        <DrawerFeedbackSection
          expanded={feedbackExpanded}
          onToggle={() => setFeedbackExpanded((current) => !current)}
          initialEmail=""
          signedIn={false}
        />
      }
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

const styles = StyleSheet.create({
  feedbackCard: {
    backgroundColor: defaultTheme.surface,
    borderWidth: 1,
    borderColor: defaultTheme.border,
    borderRadius: 8,
    paddingHorizontal: 15,
  },
  feedbackCardSignedIn: {
    marginTop: 12,
  },
  feedbackCardSignedOut: {
    marginBottom: 12,
  },
  feedbackHeader: {
    minHeight: 54,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  feedbackHeaderCopy: {
    flex: 1,
  },
  feedbackTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedbackHint: {
    color: defaultTheme.muted,
    fontSize: 10,
    marginTop: 4,
  },
  feedbackBody: {
    paddingBottom: 15,
  },
  managementHint: {
    color: defaultTheme.muted,
    fontSize: 10,
    marginTop: 4,
  },
  centerBadgeList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
});
