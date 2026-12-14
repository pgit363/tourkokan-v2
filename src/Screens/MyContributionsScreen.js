/**
 * My contributions — the places a traveller added or confirmed, and what
 * they earned for them.
 *
 * Points are paid when an admin approves a place, not when it is sent, so
 * the top of the screen keeps the two apart: what has been paid, and what is
 * still waiting. Both numbers are the server's sums from the wallet ledger;
 * nothing here adds them up.
 *
 * Each row says where the place stands (waiting for review, live, or not
 * added and why), whether the traveller added it or confirmed someone
 * else's, how many people have confirmed it, and its points.
 */
import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {AWS_URL} from '@env';
import GlobalText from '../Components/Customs/Text';
import CachedImage from '../Components/Customs/CachedImage';
import SignInPrompt from '../Components/Common/SignInPrompt';
import {isGuestUser} from '../Components/Common/GuestGateModal';
import {C, TONE} from '../Components/Marketplace/theme';
import STRING from '../Services/Constants/STRINGS';
import {backPage, navigateTo} from '../Services/CommonMethods';
import {useMyContributions} from '../Services/community';
import {
  daysSince,
  imageUrl,
  localName,
  notAddedLine,
  pointsLine,
  roleKey,
  routeInStack,
  shortDate,
  statusPill,
} from '../Services/communityPlace';

/** "Shared yesterday" rather than a date; the date once weeks have passed. */
const sharedWhen = (iso, t, lang) => {
  const days = daysSince(iso);
  if (days == null) {
    return '';
  }
  if (days === 0) {
    return t('COMMUNITY.SHARED_TODAY');
  }
  if (days === 1) {
    return t('COMMUNITY.SHARED_YESTERDAY');
  }
  if (days < 30) {
    return t('COMMUNITY.SHARED_DAYS', {count: days});
  }
  return t('COMMUNITY.SHARED_ON', {date: shortDate(iso, lang)});
};

const Row = ({item, lang, t, onOpen}) => {
  const pill = statusPill(item);
  const tone = TONE[pill.tone] || TONE.pending;
  const points = pointsLine(item);
  const notAdded = notAddedLine(item);
  const uri = imageUrl(item.image, AWS_URL);
  // A photo that will not load shows the no-photo placeholder instead of a
  // blank square.
  const [failedUri, setFailedUri] = useState(null);
  const confirmations = Number(item.confirmations) || 0;
  const town = item.town ? localName(item.town, lang) : '';
  const kinds = (item.categories || [])
    .map(c => localName(c, lang))
    .filter(Boolean)
    .join(' · ');
  const live = item.status === 'approved';

  return (
    <TouchableOpacity
      style={s.card}
      activeOpacity={live ? 0.85 : 1}
      disabled={!live}
      accessibilityRole={live ? 'button' : undefined}
      onPress={() => onOpen(item)}>
      <View style={s.cardTop}>
        {uri && uri !== failedUri ? (
          <CachedImage
            source={{uri}}
            style={s.thumb}
            onError={() => setFailedUri(uri)}
          />
        ) : (
          <View style={[s.thumb, s.thumbEmpty]}>
            <Ionicons name="location-outline" size={22} color={C.oceanMid} />
          </View>
        )}
        <View style={s.cardText}>
          <GlobalText
            text={localName(item, lang)}
            style={s.name}
            numberOfLines={2}
          />
          {!!(town || kinds) && (
            <GlobalText
              text={[kinds, town].filter(Boolean).join(' · ')}
              style={s.meta}
              numberOfLines={1}
            />
          )}
          <View style={s.badges}>
            <View style={[s.pill, {backgroundColor: tone.bg}]}>
              <GlobalText
                text={t(pill.key)}
                style={[s.pillTxt, {color: tone.fg}]}
              />
            </View>
            <GlobalText text={t(roleKey(item))} style={s.role} />
          </View>
        </View>
        {live && (
          <Ionicons name="chevron-forward" size={18} color={C.textLight} />
        )}
      </View>

      {!!notAdded && (
        <GlobalText text={t(notAdded.key, notAdded.params)} style={s.reason} />
      )}

      <View style={s.footer}>
        <View style={s.footerLeft}>
          {confirmations > 0 && (
            <View style={s.footItem}>
              <Ionicons name="people-outline" size={14} color={C.textLight} />
              <GlobalText
                text={t('COMMUNITY.CONFIRMATIONS', {count: confirmations})}
                style={s.meta}
              />
            </View>
          )}
          {item.access === 'private' && (
            <View style={s.footItem}>
              <Ionicons
                name="lock-closed-outline"
                size={13}
                color={C.textLight}
              />
              <GlobalText text={t('COMMUNITY.ACCESS_PRIVATE')} style={s.meta} />
            </View>
          )}
          {!!item.created_at && (
            <GlobalText
              text={sharedWhen(item.created_at, t, lang)}
              style={s.meta}
            />
          )}
        </View>
        {!!points && (
          <GlobalText
            text={t(points.key, {count: points.count})}
            style={[
              s.points,
              points.key === 'COMMUNITY.POINTS_EARNED' && s.pointsPaid,
            ]}
          />
        )}
      </View>
    </TouchableOpacity>
  );
};

const MyContributionsScreen = ({navigation}) => {
  const {t, i18n} = useTranslation();
  const lang = i18n.language;
  const insets = useSafeAreaInsets();
  const {places, pointsEarned, pointsPending, loading, failed, load} =
    useMyContributions();
  const [guest, setGuest] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let on = true;
    isGuestUser()
      .then(g => on && setGuest(g))
      .catch(() => on && setGuest(false));
    return () => {
      on = false;
    };
  }, []);

  // Statuses change while the traveller is away (an admin approves), so the
  // list is read again on every visit rather than once.
  useFocusEffect(
    useCallback(() => {
      if (guest === false) {
        load(navigation).then(reason => {
          if (reason === 'sign_in_required') {
            setGuest(true);
          }
        });
      }
    }, [guest, load, navigation]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load(navigation);
    setRefreshing(false);
  };

  const openPlace = item => {
    if (item?.status !== 'approved' || !item.id) {
      return;
    }
    navigateTo(navigation, STRING.SCREEN.SITE_DETAIL, {
      city: {id: item.id, name: item.name, mr_name: item.mr_name},
    });
  };

  const header = (
    <View style={[s.header, {paddingTop: insets.top + 8}]}>
      <TouchableOpacity
        style={s.back}
        accessibilityRole="button"
        accessibilityLabel={t('COMMUNITY.BACK')}
        onPress={() => backPage(navigation)}>
        <Ionicons name="chevron-back" size={20} color={C.white} />
      </TouchableOpacity>
      <GlobalText
        text={t('COMMUNITY.MY_CONTRIBUTIONS')}
        style={s.headerTitle}
        numberOfLines={1}
      />
    </View>
  );

  if (guest !== false) {
    return (
      <View style={s.screen}>
        <SystemBars style="light" />
        {header}
        {guest === null ? (
          <ActivityIndicator style={s.loader} color={C.oceanMid} />
        ) : (
          <SignInPrompt
            navigation={navigation}
            icon="ribbon-outline"
            title={t('COMMUNITY.SIGN_IN_TITLE')}
            body={t('COMMUNITY.SIGN_IN_BODY')}
            action={t('COMMUNITY.SIGN_IN_ACTION')}
          />
        )}
      </View>
    );
  }

  // Back to the form when it is open beneath (its header link leads here),
  // rather than a second copy on top: both would share one community store,
  // and the new one's start would empty the first one's nearby list.
  const openShare = () => {
    if (routeInStack(navigation.getState(), STRING.SCREEN.SHARE_PLACE)) {
      navigation.popTo(STRING.SCREEN.SHARE_PLACE);
      return;
    }
    navigateTo(navigation, STRING.SCREEN.SHARE_PLACE);
  };

  const shareButton = (
    <TouchableOpacity
      style={s.shareBtn}
      accessibilityRole="button"
      onPress={openShare}>
      <Ionicons name="location" size={16} color={C.white} />
      <GlobalText text={t('COMMUNITY.CTA_ACTION')} style={s.shareTxt} />
    </TouchableOpacity>
  );

  const summary = (
    <View style={s.summary}>
      <View style={s.summaryCell}>
        <GlobalText text={String(pointsEarned)} style={s.summaryNum} />
        <GlobalText
          text={t('COMMUNITY.POINTS_EARNED_LABEL')}
          style={s.summaryLabel}
        />
      </View>
      <View style={s.summaryDivider} />
      <View style={s.summaryCell}>
        <GlobalText
          text={String(pointsPending)}
          style={[s.summaryNum, s.summaryNumWaiting]}
        />
        <GlobalText
          text={t('COMMUNITY.POINTS_WAITING_LABEL')}
          style={s.summaryLabel}
        />
      </View>
    </View>
  );

  const empty =
    places == null ? (
      loading ? (
        <ActivityIndicator style={s.loader} color={C.oceanMid} />
      ) : failed ? (
        <View style={s.empty}>
          <Ionicons
            name="cloud-offline-outline"
            size={34}
            color={C.textLight}
          />
          <GlobalText text={t('COMMUNITY.MINE_FAILED')} style={s.emptyBody} />
          <TouchableOpacity
            style={s.retry}
            accessibilityRole="button"
            onPress={() => load(navigation)}>
            <GlobalText text={t('COMMUNITY.TRY_AGAIN')} style={s.retryTxt} />
          </TouchableOpacity>
        </View>
      ) : null
    ) : (
      <View style={s.empty}>
        <Ionicons name="map-outline" size={36} color={C.oceanMid} />
        <GlobalText
          text={t('COMMUNITY.MINE_EMPTY_TITLE')}
          style={s.emptyTitle}
        />
        <GlobalText text={t('COMMUNITY.MINE_EMPTY_BODY')} style={s.emptyBody} />
        {shareButton}
      </View>
    );

  return (
    <View style={s.screen}>
      <SystemBars style="light" />
      {header}
      <FlatList
        data={places || []}
        keyExtractor={item => `${item.role}-${item.id}`}
        renderItem={({item}) => (
          <Row item={item} lang={lang} t={t} onOpen={openPlace} />
        )}
        ListHeaderComponent={
          <>
            {places != null && summary}
            {places != null && failed && (
              <GlobalText
                text={t('COMMUNITY.MINE_FAILED')}
                style={s.staleNote}
              />
            )}
          </>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={places?.length ? shareButton : null}
        contentContainerStyle={[s.list, {paddingBottom: insets.bottom + 24}]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[C.oceanMid]}
            tintColor={C.oceanMid}
          />
        }
      />
    </View>
  );
};

const s = StyleSheet.create({
  screen: {flex: 1, backgroundColor: C.cream},
  loader: {marginTop: 40},

  header: {
    backgroundColor: C.oceanDeep,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: C.white,
    textAlign: 'left',
  },

  list: {padding: 16, gap: 12},

  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    backgroundColor: C.oceanMid,
  },
  summaryCell: {flex: 1, alignItems: 'center', gap: 2},
  summaryDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  summaryNum: {fontSize: 26, fontWeight: '800', color: C.white},
  summaryNumWaiting: {color: C.oceanFoam},
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: C.oceanFoam,
    textAlign: 'center',
  },
  staleNote: {
    fontSize: 12,
    color: TONE.rejected.fg,
    marginTop: 8,
    textAlign: 'left',
  },

  card: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    gap: 10,
  },
  cardTop: {flexDirection: 'row', alignItems: 'center', gap: 10},
  thumb: {width: 58, height: 58, borderRadius: 12},
  thumbEmpty: {
    backgroundColor: 'rgba(27,107,123,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {flex: 1, minWidth: 0, gap: 3},
  name: {fontSize: 15, fontWeight: '800', color: C.textDark, textAlign: 'left'},
  meta: {fontSize: 12, color: C.textLight, textAlign: 'left'},
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999},
  pillTxt: {fontSize: 11, fontWeight: '700'},
  role: {fontSize: 12, fontWeight: '600', color: C.textMid},
  reason: {
    fontSize: 12.5,
    lineHeight: 17,
    color: TONE.rejected.fg,
    textAlign: 'left',
  },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  footerLeft: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  footItem: {flexDirection: 'row', alignItems: 'center', gap: 4},
  points: {fontSize: 12.5, fontWeight: '700', color: TONE.pending.fg},
  pointsPaid: {color: TONE.live.fg},

  empty: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: C.oceanDeep,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 13.5,
    lineHeight: 19,
    color: C.textMid,
    textAlign: 'center',
  },
  retry: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
  },
  retryTxt: {fontSize: 13.5, fontWeight: '700', color: C.oceanMid},

  shareBtn: {
    alignSelf: 'center',
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 20,
    height: 46,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
  },
  shareTxt: {fontSize: 14.5, fontWeight: '700', color: C.white},
});

export default MyContributionsScreen;
