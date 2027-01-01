/* eslint-disable react-hooks/exhaustive-deps */
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import MapView, {Marker} from 'react-native-maps';
import Ionicons from 'react-native-vector-icons/Ionicons';
import styles from './Styles';
import {
  comnPost,
  dataSync,
  getFromStorage,
  saveToStorage,
} from '../Services/Api/CommonServices';
import {cornersOf, regionFor} from '../Services/mapBounds';
import {connect} from 'react-redux';
import {setLoader} from '../Reducers/CommonActions';
import {backPage, checkLogin, useGoBackHandler} from '../Services/CommonMethods';
import NetInfo from '@react-native-community/netinfo';
import {useTranslation} from 'react-i18next';
import CheckNet from '../Components/Common/CheckNet';
import GlobalText from '../Components/Customs/Text';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {createLogger} from '../Services/Logger';

const log = createLogger('MapScreen');

const MapScreen = ({navigation, ...props}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);

  const [cities, setCities] = useState([]);
  const [offline, setOffline] = useState(false);
  /** Whether the map now on screen has said it is ready to be moved. */
  const mapReady = useRef(false);
  /** The box the map was last fitted to, so the same cities are not fitted twice. */
  const fittedTo = useRef('');

  useGoBackHandler(navigation);

  useEffect(() => {
    let unsubscribe;
    checkLogin(navigation);

    // The map is already up, on the district: the cities the phone has kept
    // (the landing page's, or this screen's last answer) go on it at once,
    // and the server is asked in the background.
    const init = async () => {
      const localData = await getFromStorage(t('STORAGE.CITIES_RESPONSE'));
      if (localData) {
        try {
          const kept = JSON.parse(localData);
          if (Array.isArray(kept)) {
            setCities(kept);
          }
        } catch (e) { log.warn('[caught]', e); }
      }

      // Fetch only on the first connected event or a genuine offline→online
      // reconnect — NetInfo fires on every detail change.
      let wasConnected = null;
      unsubscribe = NetInfo.addEventListener(state => {
        const connected = !!state.isConnected;
        setOffline(!connected);
        const changed = wasConnected !== connected;
        wasConnected = connected;
        if (!connected || !changed) return;

        dataSync(t('STORAGE.CITIES_RESPONSE'), () => getCities(), props.mode).then(
          resp => {
            if (resp && typeof resp === 'string') {
              try {
                setCities(JSON.parse(resp));
              } catch (e) { log.warn('[caught]', e); }
            }
          },
        );
      });
    };

    init();

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, []);

  /**
   * Frame the cities once the map is ready, and again only if a new answer
   * spans a different box: the kept cities and the server's are usually the
   * same, and fitting them twice (each behind a timer) only delayed the map.
   */
  const fitMap = useCallback(() => {
    const corners = cornersOf(cities);
    if (!mapReady.current || !mapRef.current || corners.length === 0) {
      return;
    }
    const box = corners.map(c => `${c.latitude},${c.longitude}`).join('|');
    if (box === fittedTo.current) {
      return;
    }
    fittedTo.current = box;
    if (corners.length === 1) {
      mapRef.current.animateToRegion(
        {...corners[0], latitudeDelta: 0.2, longitudeDelta: 0.2},
        0,
      );
      return;
    }
    mapRef.current.fitToCoordinates(corners, {
      edgePadding: {
        top: 50,
        right: 50,
        bottom: 50,
        left: 50,
      },
      animated: false,
    });
  }, [cities]);

  useEffect(() => {
    fitMap();
  }, [fitMap]);

  // Offline, the map gives way to a notice; the one that comes back with the
  // connection is a new map, to be fitted afresh.
  useEffect(() => {
    if (offline) {
      mapReady.current = false;
      fittedTo.current = '';
    }
  }, [offline]);

  const getCities = () => {
    if (props.mode) {
      let data = {
        apitype: 'list',
        category: 'City',
      };
      return comnPost('v2/sites', data, navigation)
        .then(async res => {
          if (res && res.data.data) {
            const fresh = res.data.data.data;
            setCities(fresh);
            // Kept for the next visit, which then opens with them at once.
            if (Array.isArray(fresh) && fresh.length > 0) {
              saveToStorage(t('STORAGE.CITIES_RESPONSE'), JSON.stringify(fresh));
            }
            return fresh;
          }
        })
        .catch(error => {
          log.error('Error fetching cities:', error);
        });
    }
  };

  return (
    <View style={mapStyles.screen}>
      {/* Themed header — matches Settings / Emergency pattern */}
      <View style={[mapStyles.header, {paddingTop: insets.top + 8}]}>
        <TouchableOpacity
          style={mapStyles.backBtn}
          onPress={() => backPage(navigation)}
          activeOpacity={0.8}
          hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
          <Ionicons name="chevron-back" size={18} color="#FFFFFF" />
        </TouchableOpacity>
        {/* <Text style={mapStyles.headerTitle}>{t('MAP')}</Text> */}
      </View>
      <View style={mapStyles.headerCurve} />

      <CheckNet isOff={offline} />

      {offline ? (
        <View style={styles.offlineContainer}>
          <GlobalText style={styles.offlineText} text={t('NO_INTERNET_MAP')} />
        </View>
      ) : (
        // Up straight away, on Sindhudurg: it used to wait, blank, for the
        // cities before there was a map at all.
        <View style={mapStyles.mapWrapper}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFillObject}
            initialRegion={regionFor(cities)}
            onMapReady={() => {
              mapReady.current = true;
              // A new map has been fitted to nothing yet.
              fittedTo.current = '';
              fitMap();
            }}
            scrollEnabled={false}
            zoomEnabled={false}
            pitchEnabled={false}
            rotateEnabled={false}
            zoomTapEnabled={false}
            zoomControlEnabled={false}>
            {cities.map(marker => {
              const lat = parseFloat(marker.latitude);
              const lng = parseFloat(marker.longitude);
              if (isNaN(lat) || isNaN(lng)) return null;
              return (
                <Marker
                  key={marker.id}
                  coordinate={{latitude: lat, longitude: lng}}
                  title={marker.name}
                  description={marker.name}
                />
              );
            })}
          </MapView>
        </View>
      )}
    </View>
  );
};

const mapStateToProps = state => {
  return {
    access_token: state.commonState.access_token,
    mode: state.commonState.mode,
    isLoading: state.commonState.isLoading,
  };
};

const mapDispatchToProps = dispatch => {
  return {
    setLoader: data => {
      dispatch(setLoader(data));
    },
  };
};

export default connect(mapStateToProps, mapDispatchToProps)(MapScreen);

const C = {
  oceanDeep: '#0D3D4A',
  cream: '#FAF7F0',
  white: '#FFFFFF',
};

const mapStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.cream,
  },
  header: {
    backgroundColor: C.oceanDeep,
    paddingHorizontal: 20,
    paddingBottom: 36,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: C.white,
    letterSpacing: 0.2,
  },
  headerCurve: {
    height: 36,
    backgroundColor: C.cream,
    borderTopLeftRadius: 9999,
    borderTopRightRadius: 9999,
    marginTop: -36,
    zIndex: 1,
  },
  mapWrapper: {
    flex: 1,
    marginTop: -1,
  },
});
