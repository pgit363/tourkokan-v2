/**
 * Marketplace · Browse — listProducts feed with search + category grouping.
 *
 * Category chips group by the design's card families (booking_type); search is
 * server-side. Tapping a card opens ProductDetail.
 */
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import {SystemBars} from 'react-native-edge-to-edge';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import ProductCard from '../../Components/Marketplace/ProductCard';
import {C} from '../../Components/Marketplace/theme';
import {useMarketBack} from '../../Components/Marketplace/useMarketBack';
import {cardStyleFor} from '../../Services/marketplace';
import {listProducts} from '../../Services/Api/MarketplaceServices';
import {navigateTo, backPage} from '../../Services/CommonMethods';
import {useResponsive} from '../../Services/responsive';

const GROUPS = [
  {key: 'all', tkey: 'ALL'},
  {key: 'stay', tkey: 'GROUP_STAYS'},
  {key: 'food', tkey: 'GROUP_FOOD'},
  {key: 'experience', tkey: 'GROUP_EXPERIENCES'},
  {key: 'produce', tkey: 'GROUP_SHOP'},
  {key: 'service', tkey: 'GROUP_SERVICES'},
];

/**
 * What each tab asks the server for. The tabs used to filter whatever page
 * was already loaded, so "Stays" came up empty whenever the first fifteen
 * listings held none, however many stays there were.
 *
 * `group` is the tab itself, answered by the server from the whole catalogue
 * by the same rules cardStyleFor() draws with. The booking type is sent too
 * where it alone is a fair stand-in, so a server from before `group` existed
 * — which ignores it — still narrows the right way.
 */
const GROUP_BOOKING = {
  stay: 'date_range',
  produce: 'quantity',
  food: 'none',
};

// The feed's side padding and the gap between the two columns on a tablet.
const FEED_PAD = 15;
const GRID_GAP = 12;

const BrowseScreen = ({navigation}) => {
  useMarketBack(navigation);
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const {isTablet, width} = useResponsive();
  // Two cards a row on a tablet: one photo stretched across 800dp is mostly
  // sky. Sized from the window, so an odd last card keeps its width.
  const columns = isTablet ? 2 : 1;
  const cellWidth = isTablet ? (width - FEED_PAD * 2 - GRID_GAP) / 2 : null;
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const debounce = useRef(null);
  // Numbers each request, so a tab or a search that has been replaced cannot
  // land late and fill the list with the old answer.
  const seq = useRef(0);
  const typed = useRef(false);

  const fetch = useCallback(
    async (pageArg, searchArg, groupArg, append = false) => {
      const mine = ++seq.current;
      if (!append) {
        setLoading(true);
      }
      const res = await listProducts(
        {
          search: searchArg || undefined,
          page: pageArg,
          per_page: 15,
          group: groupArg === 'all' ? undefined : groupArg,
          booking_type: GROUP_BOOKING[groupArg],
        },
        navigation,
      );
      if (mine !== seq.current) {
        return;
      }
      const body = res?.data;
      if (body?.success) {
        const rows = body.data?.data ?? [];
        setProducts(prev => (append ? [...prev, ...rows] : rows));
        setPage(body.data?.current_page ?? pageArg);
        setLastPage(body.data?.last_page ?? pageArg);
      } else if (!append) {
        setProducts([]);
      }
      setLoading(false);
      setRefreshing(false);
    },
    [navigation],
  );

  // A tab is answered at once, from its own first page.
  useEffect(() => {
    setProducts([]);
    fetch(1, search, group);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  // Typing waits for a pause. Skipped on the first render: the tab effect
  // above has already asked.
  useEffect(() => {
    if (!typed.current) {
      typed.current = true;
      return undefined;
    }
    if (debounce.current) {
      clearTimeout(debounce.current);
    }
    debounce.current = setTimeout(() => fetch(1, search, group), 400);
    return () => debounce.current && clearTimeout(debounce.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const onRefresh = () => {
    setRefreshing(true);
    fetch(1, search, group);
  };

  const loadMore = () => {
    if (!loading && page < lastPage) {
      fetch(page + 1, search, group, true);
    }
  };

  const openProduct = product =>
    navigateTo(navigation, t('SCREEN.PRODUCT_DETAIL'), {id: product.id});

  // The server already answers each tab; this is the same rule again, for a
  // server from before tabs, where it narrows what the booking type let in.
  const visible =
    group === 'all' ? products : products.filter(p => cardStyleFor(p) === group);

  return (
    <View style={s.root}>
      <SystemBars style="light" />
      <LinearGradient
        colors={[C.oceanDeep, '#1A3320']}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={[s.header, {paddingTop: insets.top + 10}]}>
        <View style={s.hTop}>
          <TouchableOpacity
            onPress={() => backPage(navigation)}
            hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={s.hTitle}>{t('MARKETPLACE.EXPLORE_KOKAN')}</Text>
          <TouchableOpacity
            onPress={() => navigateTo(navigation, t('SCREEN.MARKET_FAVOURITES'))}
            hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
            <Ionicons name="heart-outline" size={23} color="#fff" />
          </TouchableOpacity>
        </View>
        <View style={s.search}>
          <Ionicons name="search" size={18} color={C.oceanMid} />
          <TextInput
            style={s.searchInput}
            placeholder={t('MARKETPLACE.SEARCH_PH')}
            placeholderTextColor={C.textLight}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
          {!!search && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={C.textLight} />
            </TouchableOpacity>
          )}
        </View>
      </LinearGradient>

      <FlatList
        data={GROUPS}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={g => g.key}
        style={s.chipsRow}
        contentContainerStyle={s.chipsContent}
        renderItem={({item}) => {
          const on = group === item.key;
          return (
            <TouchableOpacity
              style={[s.chip, on && s.chipOn]}
              onPress={() => setGroup(item.key)}
              activeOpacity={0.8}>
              <Text style={[s.chipTxt, on && s.chipTxtOn]}>{t('MARKETPLACE.' + item.tkey)}</Text>
            </TouchableOpacity>
          );
        }}
      />

      {loading && products.length === 0 ? (
        <ActivityIndicator style={{marginTop: 40}} color={C.oceanMid} />
      ) : (
        <FlatList
          // A new key when the column count changes: FlatList cannot change
          // numColumns on a mounted list.
          key={`cols-${columns}`}
          data={visible}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? s.gridRow : undefined}
          keyExtractor={(item, i) => `${item.id}_${i}`}
          contentContainerStyle={s.feed}
          renderItem={({item}) =>
            cellWidth ? (
              // Every card photo-led and stretched to its row, so a grid of
              // two columns reads as one rather than a ragged mix of shapes.
              <View style={[s.cell, {width: cellWidth}]}>
                <ProductCard
                  product={item}
                  onPress={openProduct}
                  vertical
                  style={s.cellCard}
                />
              </View>
            ) : (
              <ProductCard product={item} onPress={openProduct} />
            )
          }
          ItemSeparatorComponent={() => <View style={{height: 13}} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListFooterComponent={
            loading && products.length > 0 ? (
              <ActivityIndicator style={{paddingVertical: 16}} color={C.oceanMid} />
            ) : null
          }
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={s.emptyIcon}>🔍</Text>
              {/* The traveller's words, not the seller's: "products" is what
                  a vendor lists, not what someone looking for a room sees. A
                  search that found nothing says so, rather than reading like
                  an empty tab. */}
              <Text style={s.emptyTxt}>
                {search.trim()
                  ? t('MARKETPLACE.NO_MATCH', {query: search.trim()})
                  : t('MARKETPLACE.NO_PRODUCTS')}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
};

const s = StyleSheet.create({
  root: {flex: 1, backgroundColor: C.cream},
  header: {paddingHorizontal: 15, paddingBottom: 14},
  hTop: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  hTitle: {color: '#fff', fontSize: 19, fontWeight: '800', letterSpacing: -0.3},
  search: {
    marginTop: 12,
    backgroundColor: '#fff',
    borderRadius: 11,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 9,
  },
  searchInput: {flex: 1, fontSize: 13.5, color: C.textDark, padding: 0},
  // Sized to the chips, not capped: a 52 maxHeight cut every chip in half
  // once the text was any larger than the phone it was measured on.
  chipsRow: {flexGrow: 0},
  chipsContent: {paddingHorizontal: 15, paddingVertical: 10, gap: 7},
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.line,
  },
  chipOn: {backgroundColor: C.oceanMid, borderColor: C.oceanMid},
  chipTxt: {fontSize: 12.5, fontWeight: '600', color: C.textMid},
  chipTxtOn: {color: '#fff'},
  feed: {paddingHorizontal: FEED_PAD, paddingTop: 4, paddingBottom: 24},
  gridRow: {gap: GRID_GAP, alignItems: 'stretch'},
  cell: {flexDirection: 'column'},
  cellCard: {flex: 1},
  empty: {alignItems: 'center', paddingTop: 70},
  emptyIcon: {fontSize: 40, marginBottom: 12},
  emptyTxt: {fontSize: 14, fontWeight: '700', color: C.textLight},
});

export default BrowseScreen;
