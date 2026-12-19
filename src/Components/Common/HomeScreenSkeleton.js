import React from 'react';
import {View, ScrollView, StyleSheet, Dimensions} from 'react-native';
import {Bone, Shape, SkeletonGroup} from './Skeleton';

const {width: SW} = Dimensions.get('window');

// Exact tokens from HomeScreen
const BANNER_H = Math.round(SW / 1.35);
const RADIUS = 18;
const CREAM = '#FAF7F0';
// The app's skeleton look (Skeleton.js): white cards, grey-teal shapes.
const CARD = '#FFFFFF';
const LINE = 'rgba(0,0,0,0.08)';
const DEEP = '#D3E2E5';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const Sh = ({w, h, r = 8, style}) => <Shape width={w} height={h} radius={r} style={style} />;

// ─── 1. Banner (animated shimmer wave) ───────────────────────────────────────

const BannerSkel = () => {
  return (
    <View style={sk.bannerWrap}>
      <Bone height={BANNER_H} radius={0} deep style={StyleSheet.absoluteFill} />

      {/* Grey content placeholders at bottom */}
      <View style={sk.bannerContent}>
        <View style={sk.bannerLines}>
          <Sh w={SW * 0.55} h={18} r={9} style={{marginBottom: 8}} />
          <Sh w={SW * 0.35} h={13} r={6} />
        </View>
        <View style={sk.bannerDots}>
          {[1, 2, 3].map(i => (
            <View
              key={i}
              style={[
                sk.dot,
                i === 1 && {width: 20, backgroundColor: 'rgba(0,0,0,0.25)'},
              ]}
            />
          ))}
        </View>
      </View>
    </View>
  );
};

// ─── 2. Search box ────────────────────────────────────────────────────────────
// Matches: searchSection (pH:20, pV:16) + searchBox (br:20, pH:18, pV:14, white bg)

const SearchSkel = () => (
  <View style={sk.searchSection}>
    <View style={sk.searchBox}>
      <Sh w={22} h={22} r={11} />
      <Sh w={SW * 0.48} h={15} r={8} />
    </View>
  </View>
);

// ─── 3. Section title ─────────────────────────────────────────────────────────
// Matches: sectionTitle (fontSize:20, pH:20, mb:14)

const TitleSkel = () => (
  <Sh w={180} h={22} r={9} style={{marginHorizontal: 20, marginBottom: 14}} />
);

// ─── 4. Taluka card ───────────────────────────────────────────────────────────
// Matches: talukaCard (w:180, br:18) — talukaImgWrap (h:120) — talukaInfo (p:12)
//          name (h≈15), desc (h≈11×2+gap), rating row (h≈11)

const TalukaCardSkel = () => (
  <View style={sk.talukaCard}>
    {/* image area */}
    <Bone height={120} radius={0} deep />
    {/* info area */}
    <View style={sk.talukaInfo}>
      <Sh w={120} h={14} r={6} style={{marginBottom: 6}} />
      <Sh w={140} h={10} r={5} style={{marginBottom: 4}} />
      <Sh w={100} h={10} r={5} style={{marginBottom: 6}} />
      {/* rating row: star + number */}
      <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
        <Sh w={12} h={12} r={6} />
        <Sh w={28} h={10} r={5} />
      </View>
    </View>
  </View>
);

const TalukasSkel = () => (
  <View style={sk.section}>
    <TitleSkel />
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal: 20, gap: 12, paddingBottom: 8}}>
      {[1, 2, 3, 4].map(i => <TalukaCardSkel key={i} />)}
    </ScrollView>
  </View>
);

// ─── 5. Bus timetable card ────────────────────────────────────────────────────
// Matches: sectionPad (pH:20, mb:24) + busCard (p:20, br:18, row, gap:16)
//          busIcon (54×54) + busInfo (title h≈17, subtitle h≈12)

const BusSkel = () => (
  <View style={sk.sectionPad}>
    <View style={sk.busCard}>
      <Sh w={54} h={54} r={10} />
      <View style={{flex: 1, gap: 8}}>
        <Sh w={SW * 0.38} h={17} r={7} />
        <Sh w={SW * 0.28} h={12} r={5} />
      </View>
      <Sh w={22} h={22} r={11} />
    </View>
  </View>
);

// ─── 6. Ad banner ────────────────────────────────────────────────────────────
// Matches: adBannerWrap (br:18, dashed sandMid border, sandPale bg)

const AdSkel = ({height}) => (
  <View style={sk.sectionPad}>
    <View style={[sk.adBox, {height}]}>
      {/* "Premium Ad" label badge top-right */}
      <Sh w={80} h={22} r={11} style={{position: 'absolute', top: 10, right: 10}} />
      {/* center content */}
      <Sh w={34} h={34} r={17} style={{marginBottom: 10}} />
      <Sh w={140} h={14} r={6} style={{marginBottom: 6}} />
      <Sh w={180} h={11} r={5} />
    </View>
  </View>
);

// ─── 7. Popular spots ────────────────────────────────────────────────────────
// Tab pills: paddingHorizontal:20, gap:8, paddingVertical:10 pills (br:50)
// SpotCard: w:240, imgWrap h:150, info p:13

const SpotCardSkel = () => (
  <View style={sk.spotCard}>
    <Bone height={150} radius={0} deep />
    <View style={{padding: 13, gap: 6}}>
      {/* badge positioned absolute — skip in skel, just add title line */}
      <Sh w={180} h={15} r={6} style={{marginBottom: 5}} />
      <Sh w={120} h={12} r={5} style={{marginBottom: 7}} />
      {/* meta row: star + dot + km */}
      <View style={{flexDirection: 'row', alignItems: 'center', gap: 6}}>
        <Sh w={40} h={11} r={5} />
        <Sh w={4} h={4} r={2} />
        <Sh w={40} h={11} r={5} />
      </View>
    </View>
  </View>
);

const SpotsSkel = () => (
  <View style={sk.section}>
    <TitleSkel />
    {/* Tab pills row */}
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal: 20, gap: 8, paddingBottom: 8}}>
      {[90, 60, 80, 70, 65].map((w, i) => (
        <Sh key={i} w={w} h={38} r={50} />
      ))}
    </ScrollView>
    {/* Spot cards */}
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal: 20, gap: 14, paddingBottom: 8}}>
      {[1, 2, 3].map(i => <SpotCardSkel key={i} />)}
    </ScrollView>
  </View>
);

// ─── 8. Nearby places 2×2 grid ───────────────────────────────────────────────
// NearbyCard: w:(SW-52)/2, p:16, center-aligned
//   emoji (38px circle), category badge, name (2 lines), distance

const NearbyCardSkel = () => (
  <View style={sk.nearbyCard}>
    {/* emoji circle */}
    <Sh w={52} h={52} r={26} style={{marginBottom: 8}} />
    {/* category badge */}
    <Sh w={60} h={22} r={11} style={{marginBottom: 8}} />
    {/* name */}
    <Sh w={(SW - 52) / 2 - 40} h={13} r={5} style={{marginBottom: 4}} />
    <Sh w={(SW - 52) / 2 - 60} h={13} r={5} style={{marginBottom: 4}} />
    {/* distance */}
    <Sh w={60} h={11} r={5} />
  </View>
);

const NearbySkel = () => (
  <View style={sk.section}>
    {/* header row: title + taluka selector pill */}
    <View style={sk.nearbyHeader}>
      <Sh w={160} h={22} r={9} />
      <Sh w={110} h={34} r={17} />
    </View>
    <View style={sk.nearbyGrid}>
      {[1, 2, 3, 4].map(i => <NearbyCardSkel key={i} />)}
    </View>
  </View>
);

// ─── Full HomeScreen skeleton ─────────────────────────────────────────────────

const HomeScreenSkeleton = () => (
  <ScrollView
    style={sk.scroll}
    showsVerticalScrollIndicator={false}>
    <SkeletonGroup>
    <BannerSkel />
    <SearchSkel />
    <TalukasSkel />
    <BusSkel />
    <AdSkel height={Math.round(SW / 2.5)} />
    <SpotsSkel />
    <NearbySkel />
    <View style={[sk.sectionPad, {paddingBottom: 32}]}>
      <View style={[sk.adBox, {height: Math.round(SW / 3.5)}]}>
        <Sh w={34} h={34} r={17} style={{marginBottom: 10}} />
        <Sh w={140} h={14} r={6} style={{marginBottom: 6}} />
        <Sh w={160} h={11} r={5} />
      </View>
    </View>
    </SkeletonGroup>
  </ScrollView>
);

// ─── Styles ───────────────────────────────────────────────────────────────────

const sk = StyleSheet.create({
  scroll: {flex: 1, backgroundColor: CREAM},

  // Banner — animated shimmer wrapper
  bannerWrap: {
    width: '100%',
    height: BANNER_H,
    backgroundColor: DEEP,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  bannerContent: {
    padding: 20,
    gap: 12,
  },
  bannerLines: {gap: 0},
  bannerDots: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },

  // Search — matches s.searchSection + s.searchBox
  searchSection: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: 'rgba(250,247,240,0.95)',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: CARD,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: LINE,
  },

  // Spacing — matches s.section + s.sectionPad
  section: {marginBottom: 24},
  sectionPad: {paddingHorizontal: 20, marginBottom: 24},

  // Taluka card — matches ts.talukaCard (w:180, br:18, overflow:hidden)
  talukaCard: {
    width: 180,
    backgroundColor: CARD,
    borderRadius: RADIUS,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LINE,
  },
  talukaImg: {
    width: '100%',
    height: 120,
    backgroundColor: DEEP,
  },
  talukaInfo: {
    padding: 12,           // matches ts.talukaInfo
    gap: 0,
  },

  // Bus card — matches s.busCard (p:20, br:18, row, gradient bg)
  busCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: RADIUS,
    padding: 20,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: LINE,
  },

  // Ad banner — matches ts.adBannerWrap (sandPale bg, dashed sandMid border, br:18)
  adBox: {
    backgroundColor: CARD,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: DEEP,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  // Spot card — matches ts.spotCard (w:240, br:18, overflow:hidden)
  spotCard: {
    width: 240,
    backgroundColor: CARD,
    borderRadius: RADIUS,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LINE,
  },
  spotImg: {
    width: '100%',
    height: 150,
    backgroundColor: DEEP,
  },

  // Nearby section header
  nearbyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingRight: 20,
    marginBottom: 14,
  },

  // Nearby grid — matches s.nearbyGrid (flexWrap, pH:20, gap:12)
  nearbyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    gap: 12,
  },

  // Nearby card — matches ts.nearbyCard (w:(SW-52)/2, p:16, center)
  nearbyCard: {
    width: (SW - 52) / 2,
    backgroundColor: CARD,
    borderRadius: RADIUS,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: LINE,
  },
});

export default HomeScreenSkeleton;
