import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  FlatList,
  View,
  Linking,
  TouchableOpacity,
  ScrollView,
  Text,
  ActivityIndicator,
  RefreshControl,
  BackHandler,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import COLOR from '../Services/Constants/COLORS';
import { backPage } from '../Services/CommonMethods';
import { useConnectivityGate } from '../Components/Common/useConnectivityGate';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
// mapSiteToContact is a plain mapper, not a component, so it reads the shared instance.
import i18n from '../localization/i18n';
import { comnPost, dataSync, getFromStorage, saveToStorage } from '../Services/Api/CommonServices';
import STRING from '../Services/Constants/STRINGS';
import styles from './EmergencyStyles';
import {MediaListSkeleton} from '../Components/Common/Skeleton';

const getStaticOther = t => [
  {
    type: 'grouped',
    name: t('EMERGENCY_SCREEN.MORE_NUMBERS'),
    meta: t('EMERGENCY_SCREEN.NATIONAL_HELPLINES'),
    icon: 'ℹ️',
    // National numbers (india.gov.in helpline directory), plus 1077, the
    // district disaster control room every district answers.
    lines: [
      { label: t('EMERGENCY_SCREEN.ALL_EMERGENCIES'), number: '112' },
      { label: t('EMERGENCY_SCREEN.WOMEN_HELPLINE'), number: '1091' },
      { label: t('EMERGENCY_SCREEN.CHILD_HELPLINE'), number: '1098' },
      { label: t('EMERGENCY_SCREEN.SENIOR_CITIZENS'), number: '14567' },
      { label: t('EMERGENCY_SCREEN.TOURIST_HELPLINE'), number: '1363' },
      { label: t('EMERGENCY_SCREEN.DISASTER_MGMT'), number: '1077' },
    ],
  },
];

const ICON_MAP = {
  hospital: '🏥',
  police_station: '🚔',
  fire_station: '🚒',
  fire_brigade: '🚒',
  blood_bank: '🩸',
  ambulance: '🚑',
  disaster: '⛑️',
  rescue: '🆘',
  civil_defence: '🛡️',
  emergency_service: '📞',
  disaster_relief: '🏕️',
};

const PER_PAGE = 10;

// The tab every list ends with: national helplines, shown even when the
// server has no local contacts.
const HELPLINES = 'Other';

// Both sources (listcategories' first page, v2/sites' later pages) carry the
// phone on the site; older servers only had it on the last address.
const mapSiteToContact = (item, icon, typeName) => ({
  id: item.id,
  name: item.name,
  meta: [item.site?.name || i18n.t('CITY.SINDHUDURG'), typeName || item.categories?.[0]?.name]
    .filter(Boolean)
    .join(' · '),
  number: item.phone || (item.address?.length > 0 ? item.address[item.address.length - 1].phone : '') || '',
  icon,
  latitude: item.latitude,
  longitude: item.longitude,
});

const Emergency = ({ navigation }) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const [tabs, setTabs] = useState([]);
  const [activeTab, setActiveTab] = useState('');
  const [contacts, setContacts] = useState({ [HELPLINES]: getStaticOther(t) });
  const [paging, setPaging] = useState({});
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const tabCodesRef = useRef({});
  const tabScrollRef = useRef(null);
  const tabLayoutsRef = useRef({});
  const loadingMoreRef = useRef(false);
  const pagedTabsRef = useRef(new Set());
  const {modal: connectivityModal, ensureOnline} = useConnectivityGate();

  // 112 reaches police, fire and ambulance from any phone, so it leads.
  const allInOne = { name: t('EMERGENCY_SCREEN.ALL_EMERGENCIES'), number: '112', icon: '🆘' };
  const quickActions = [
    { name: t('EMERGENCY_SCREEN.AMBULANCE'), number: '108', icon: '🚑' },
    { name: t('EMERGENCY_SCREEN.POLICE'), number: '100', icon: '👮' },
    { name: t('EMERGENCY_SCREEN.FIRE'), number: '101', icon: '🚒' },
  ];

  const fetchInitial = useCallback(async (isRefresh = false) => {
    const storageKey = STRING.STORAGE.EMERGENCY; // 'emergency' — populated by landing page API
    if (isRefresh) pagedTabsRef.current = new Set();

    const parseSubCategories = parsed => {
      if (!parsed) return [];
      // Format from landing page API: {data: [{sub_categories: [...]}]}
      if (parsed?.data?.[0]?.sub_categories?.length > 0) return parsed.data[0].sub_categories;
      // Already a flat array of sub_categories
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      return [];
    };

    const populateTabs = subCategories => {
      if (!subCategories.length) return;
      const newContacts = { [HELPLINES]: getStaticOther(t) };
      const newPaging = {};
      const newTabCodes = {};
      const newTabs = [];

      subCategories.forEach(sc => {
        if (!sc.name) return;
        const icon = ICON_MAP[sc.code] || '📞';
        const allSites = sc.sites || [];
        // The category APIs return up to 15 sites per sub-category, but page 2
        // of v2/sites starts at record 11 — keep page 1 aligned with PER_PAGE
        // so loading the next page never re-appends records 11-15.
        const pageOne = allSites.slice(0, PER_PAGE);
        const total = typeof sc.sites_count === 'number' ? sc.sites_count : allSites.length;
        newContacts[sc.name] = pageOne.map(site => mapSiteToContact(site, icon, sc.name));
        newPaging[sc.name] = { page: 1, hasMore: total > pageOne.length };
        newTabCodes[sc.name] = sc.code;
        newTabs.push(sc.name);
      });

      newTabs.push(HELPLINES);
      tabCodesRef.current = newTabCodes;
      setTabs(newTabs);
      // The background sync re-runs this after the user may have paginated —
      // keep the contacts/paging of tabs that already loaded extra pages.
      setContacts(prev => {
        const merged = { ...newContacts };
        pagedTabsRef.current.forEach(tab => {
          if (prev[tab] && merged[tab]) merged[tab] = prev[tab];
        });
        return merged;
      });
      setPaging(prev => {
        const merged = { ...newPaging };
        pagedTabsRef.current.forEach(tab => {
          if (prev[tab] && merged[tab]) merged[tab] = prev[tab];
        });
        return merged;
      });
      setActiveTab(prev => prev && newTabs.includes(prev) ? prev : newTabs[0]);
    };

    // 1. Load local data immediately (same pattern as HomeScreen) — no spinner if data exists
    if (!isRefresh) {
      const localData = await getFromStorage(storageKey);
      if (localData) {
        try {
          const subCats = parseSubCategories(JSON.parse(localData));
          if (subCats.length > 0) {
            populateTabs(subCats);
            setInitialLoading(false);
          } else {
            setInitialLoading(true);
          }
        } catch (_) {
          setInitialLoading(true);
        }
      } else {
        setInitialLoading(true);
      }
    }

    // 2. Sync with API for fresh data (runs in background if local data was already loaded)
    try {
      const storedMode = await getFromStorage(STRING.STORAGE.MODE);
      const appMode = storedMode !== null ? JSON.parse(storedMode) : true;

      const result = await dataSync(
        storageKey,
        () => comnPost('v2/listcategories', { category: 'emergency', per_page: 10 }, navigation),
        appMode,
      );

      let subCategories = [];

      if (typeof result === 'string') {
        try {
          subCategories = parseSubCategories(JSON.parse(result));
        } catch (_) {}
      } else if (result && typeof result === 'object') {
        subCategories = result?.data?.data?.data?.[0]?.sub_categories || [];
        if (subCategories.length > 0) {
          // Save in landing-page format so future reads parse correctly
          saveToStorage(storageKey, JSON.stringify({ data: [{ sub_categories: subCategories }] }));
        }
      }

      if (subCategories.length > 0) {
        populateTabs(subCategories);
      }
    } catch (_) {
    } finally {
      // No local contacts (none on the server, or offline with nothing saved):
      // the national helplines still show.
      setTabs(prev => (prev.length ? prev : [HELPLINES]));
      setActiveTab(prev => prev || HELPLINES);
      setInitialLoading(false);
    }
  }, [navigation]);

  const fetchTabPage = useCallback(async (tab, page) => {
    const code = tabCodesRef.current[tab];
    if (!code || loadingMoreRef.current) return;

    // Set the guard before any await — onEndReached fires several times per
    // scroll and would otherwise start duplicate requests for the same page.
    loadingMoreRef.current = true;
    try {
      await ensureOnline(async () => {
        setLoadingMore(true);
        const res = await comnPost(
          `v2/sites?page=${page}`,
          { apitype: 'list', category: code, per_page: PER_PAGE },
          navigation,
        );
        const body = res?.data?.data;
        // comnPost resolves with {success:false} on failure — leave paging
        // untouched so the next end-reach retries instead of going dead.
        if (res?.data?.success === false || !Array.isArray(body?.data)) return;

        const hasMore = !!body.next_page_url;
        const icon = ICON_MAP[code] || '📞';
        const mapped = body.data.map(item => mapSiteToContact(item, icon));

        setContacts(prev => {
          const existing = prev[tab] || [];
          if (page === 1) return { ...prev, [tab]: mapped };
          // The category APIs and v2/sites order differently — drop records
          // page 1 already contains instead of appending duplicates.
          const seen = new Set(existing.map(c => c.id).filter(id => id != null));
          const fresh = mapped.filter(c => c.id == null || !seen.has(c.id));
          return fresh.length ? { ...prev, [tab]: [...existing, ...fresh] } : prev;
        });
        setPaging(prev => ({ ...prev, [tab]: { page, hasMore } }));
        if (page > 1) pagedTabsRef.current.add(tab);
      });
    } catch (_) {
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [ensureOnline, navigation]);

  const onRefresh = useCallback(() => ensureOnline(async () => {
    setRefreshing(true);
    try {
      await fetchInitial(true);
    } finally {
      setRefreshing(false);
    }
  }), [ensureOnline, fetchInitial]);

  const onEndReached = useCallback(() => {
    if (activeTab === HELPLINES || !activeTab) return;
    const pagingInfo = paging[activeTab];
    if (!pagingInfo?.hasMore || loadingMoreRef.current || initialLoading) return;
    fetchTabPage(activeTab, (pagingInfo.page || 1) + 1);
  }, [activeTab, paging, initialLoading, fetchTabPage]);

  // Run only once on mount
  useEffect(() => {
    fetchInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch when language changes
  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem('isLangChanged').then(val => {
        if (val === 'true') {
          AsyncStorage.setItem('isLangChanged', 'false');
          fetchInitial(true);
        }
      });
    }, [fetchInitial]),
  );

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        navigation.navigate(STRING.SCREEN.DASHBOARD);
        return true;
      });
      return () => sub.remove();
    }, [navigation]),
  );

  // Scroll tab strip to align active chip near left
  useEffect(() => {
    if (!activeTab || !tabScrollRef.current) return;
    const layout = tabLayoutsRef.current[activeTab];
    if (!layout) return;
    const scrollX = layout.x - 40;
    tabScrollRef.current.scrollTo({ x: Math.max(0, scrollX), animated: false });
  }, [activeTab]);

  const makeCall = number => {
    if (!number) return;
    Linking.openURL(`tel:${number}`).catch(() => {});
  };

  const openDirections = (name, latitude, longitude) => {
    const url =
      latitude && longitude
        ? `https://maps.google.com/?q=${latitude},${longitude}`
        : `https://maps.google.com/?q=${encodeURIComponent(name + ' Sindhudurg Maharashtra')}`;
    Linking.openURL(url).catch(() => {});
  };

  const renderContactCard = ({ item }) => {
    if (item.type === 'grouped') {
      return (
        <View style={styles.groupedCard}>
          <View style={styles.groupedIconContainer}>
            <Text style={styles.contactIcon}>{item.icon}</Text>
          </View>
          <View style={styles.contactInfo}>
            <Text style={styles.contactName}>{item.name}</Text>
            <Text style={styles.contactMeta}>{item.meta}</Text>
            {item.lines.map(line => (
              <TouchableOpacity
                key={line.label}
                style={styles.groupedRow}
                onPress={() => makeCall(line.number)}>
                <Text style={styles.groupedLabel}>{line.label}:</Text>
                <Text style={styles.groupedNumber}>{line.number}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      );
    }

    return (
      <View style={styles.contactCard}>
        {item.icon && (
          <View style={styles.contactIconContainer}>
            <Text style={styles.contactIcon}>{item.icon}</Text>
          </View>
        )}
        <View style={styles.contactInfo}>
          <Text style={styles.contactName}>{item.name}</Text>
          <Text style={styles.contactMeta}>{item.meta}</Text>
          {!!item.number && (
            <Text style={styles.contactNumber}>📞 {item.number}</Text>
          )}
          <View style={styles.contactActions}>
            {!!item.number && (
              <TouchableOpacity
                style={styles.btnCall}
                onPress={() => makeCall(item.number)}>
                <Text style={styles.btnCallText}>📞 {t('EMERGENCY_SCREEN.CALL_NOW')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.btnDirections}
              onPress={() => openDirections(item.name, item.latitude, item.longitude)}>
              <Text style={styles.btnDirectionsText}>📍 {t('EMERGENCY_SCREEN.DIRECTIONS')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderTab = tabName => (
    <TouchableOpacity
      key={tabName}
      style={[styles.tab, activeTab === tabName && styles.activeTab]}
      onLayout={e => {
        tabLayoutsRef.current[tabName] = {
          x: e.nativeEvent.layout.x,
          width: e.nativeEvent.layout.width,
        };
      }}
      onPress={() => setActiveTab(tabName)}>
      <Text style={[styles.tabText, activeTab === tabName && styles.activeTabText]}>
        {tabName === HELPLINES ? t('EMERGENCY_SCREEN.HELPLINES') : tabName}
      </Text>
    </TouchableOpacity>
  );

  const ListHeader = () => (
    <>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <TouchableOpacity onPress={() => backPage(navigation)} style={styles.headerBack}>
          <Ionicons name="chevron-back" size={24} color={COLOR.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('EMERGENCY_SCREEN.TITLE')}</Text>
        <Text style={styles.headerSubtitle}>{t('EMERGENCY_SCREEN.SUBTITLE')}</Text>
        <TouchableOpacity
          style={styles.quickWide}
          accessibilityRole="button"
          onPress={() => makeCall(allInOne.number)}>
          <Text style={styles.quickWideIcon}>{allInOne.icon}</Text>
          <Text style={styles.quickWideLabel}>{allInOne.name}</Text>
          <Text style={styles.quickWideNumber}>{allInOne.number}</Text>
        </TouchableOpacity>
        <View style={styles.quickActions}>
          {quickActions.map(item => (
            <TouchableOpacity
              key={item.name}
              style={styles.quickBtn}
              onPress={() => makeCall(item.number)}>
              <Text style={styles.quickIcon}>{item.icon}</Text>
              <Text style={styles.quickLabel}>{item.name}</Text>
              <Text style={styles.quickNumber}>{item.number}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={styles.curve} />
      <View style={styles.listContent}>
        <View style={styles.alertBox}>
          <Text style={styles.alertIcon}>⚠️</Text>
          <View style={styles.alertTextContainer}>
            <Text style={styles.alertText}>
              <Text style={{ fontWeight: 'bold', color: '#DC2626' }}>{t('EMERGENCY_SCREEN.ALERT_BOLD')}</Text>
              {t('EMERGENCY_SCREEN.ALERT_TEXT')}
            </Text>
          </View>
        </View>
        {tabs.length > 0 && (
          <ScrollView
            ref={tabScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabs}>
            {tabs.map(tabName => renderTab(tabName))}
          </ScrollView>
        )}
      </View>
    </>
  );

  const ListEmpty = () =>
    initialLoading ? (
      <MediaListSkeleton count={6} thumb={44} round />
    ) : (
      <View style={styles.loaderContainer}>
        <Text style={styles.emptyText}>{t('EMERGENCY_SCREEN.NO_CONTACTS')}</Text>
      </View>
    );

  const ListFooter = () =>
    loadingMore ? (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="small" color="#DC2626" />
      </View>
    ) : null;

  return (
    <>
      <FlatList
        // Remount per tab: the list otherwise keeps VirtualizedList's render
        // window from the initial empty mount (activeTab=''), which blocks
        // onEndReached from ever firing (its `last === itemCount - 1` check).
        key={activeTab || 'loading'}
        data={activeTab ? contacts[activeTab] : []}
        renderItem={renderContactCard}
        keyExtractor={(item, index) =>
          item.id != null ? `${activeTab}-${item.id}` : `${activeTab}-${index}`
        }
        contentContainerStyle={styles.contactsList}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={ListEmpty}
        ListFooterComponent={ListFooter}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        onScroll={e => {
          const {contentOffset, contentSize, layoutMeasurement} = e.nativeEvent;
          const distanceFromEnd = contentSize.height - layoutMeasurement.height - contentOffset.y;
          // Manual end-reach fallback: VirtualizedList skips onEndReached when
          // its internal render window is stale, so drive the same guarded
          // handler from the raw scroll metrics. onEndReached's hasMore and
          // in-flight checks make duplicate triggers harmless.
          if (distanceFromEnd <= layoutMeasurement.height * 0.4) {
            onEndReached();
          }
        }}
        removeClippedSubviews={true}
        maxToRenderPerBatch={10}
        windowSize={10}
        initialNumToRender={10}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#DC2626']}
            tintColor="#DC2626"
          />
        }
      />
      {connectivityModal}
    </>
  );
};

export default Emergency;
